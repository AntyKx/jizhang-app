"use server";

import { z } from "zod";
import { eq, and, inArray, notInArray, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { accounts, categories, sharedExpenses, transactions } from "@/db/schema";
import { resolveTripId } from "@/lib/trip-assign";
import { requireUserId } from "@/lib/auth";
import { hasCoreAccess } from "@/lib/entitlements";
import { ownedCategoryId } from "@/lib/category";
import { getExchangeRateToTwd } from "@/lib/fx";
import { deriveSplitFields } from "@/lib/shared-expenses";
import {
  TRANSACTIONS_PAGE_SIZE,
  compareListRows,
  transferKind,
  type ListItemRow,
  type TransactionsCursor,
  type TransactionsFilter,
} from "@/lib/transactions/list-types";
import {
  beforeTransactionsCursor,
  listStreamsFor,
  transactionsFilterConditions,
  transactionsListOrder,
} from "@/lib/transactions/filter";
import { fail, isFail, type Fail } from "@/lib/action-result";
import {
  deleteTransactionRow,
  isSettlementTransaction,
  revalidateTransactionPaths,
} from "@/lib/transactions/delete-row";

// getExchangeRateToTwd throws its own user-facing message (unreachable FX
// API, unsupported currency) — converted to the same fail() shape as this
// file's own validation checks, without changing fx.ts's own signature
// (it's also called from accounts/page.tsx, a plain render path where
// throwing is the correct/existing behavior).
async function tryExchangeRate(currency: string, date: string): Promise<number | Fail> {
  try {
    return await getExchangeRateToTwd(currency, date);
  } catch (err) {
    return fail(err instanceof Error ? err.message : "無法取得匯率，請稍後再試");
  }
}

const splitParticipantInputSchema = z.object({
  name: z.string().min(1).max(30),
  amount: z.coerce.number().positive(),
});

const SPLIT_LOCKED_MESSAGE = "分帳需要先解鎖核心功能";

const createTransactionSchema = z.object({
  categoryId: z.string().uuid().optional(),
  type: z.enum(["income", "expense"]),
  amount: z.coerce.number().positive(),
  paymentMethod: z
    .enum(["cash", "credit_card", "debit_card", "mobile_payment", "auto_debit", "other"])
    .default("cash"),
  accountId: z.string().uuid(),
  note: z.string().max(200).optional(),
  merchant: z.string().max(100).optional(),
  occurredAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  splitParticipants: z.array(splitParticipantInputSchema).max(20).optional(),
  // Internal only — never set by any user-facing form. Written by
  // shared/actions.ts's createSettlementTransaction to mark a transaction as
  // the reimbursement for one particular split event, so transaction lists
  // can collapse multiple settlements of the same event into one display
  // group (see src/lib/transactions/group-settlements.ts).
  linkedSharedExpenseId: z.string().uuid().optional(),
  invoiceNumber: z.string().regex(/^[A-Z]{2}\d{8}$/).optional(),
  tripId: z.string().uuid().nullable().optional(),
});

export async function createTransaction(input: {
  categoryId?: string;
  type: "income" | "expense";
  amount: number;
  paymentMethod?: "cash" | "credit_card" | "debit_card" | "mobile_payment" | "auto_debit" | "other";
  accountId: string;
  note?: string;
  merchant?: string;
  occurredAt: string;
  // People who owe me their share of this expense — I paid the full
  // `amount` myself, so the transaction is always recorded in full; this
  // just also creates a linked split-ledger entry for the shares I'm owed.
  // The reverse ("someone else paid, I owe them") never touches any of my
  // accounts, so it doesn't belong here — see shared/actions.ts's
  // createSplitExpense for that standalone case instead.
  splitParticipants?: { name: string; amount: number }[];
  linkedSharedExpenseId?: string;
  // From a scanned e-invoice QR code; the same invoice can't be recorded twice.
  invoiceNumber?: string;
  // 旅程: an id, null for "not part of a trip", or left out to file it
  // under whichever trip covers occurredAt (see resolveTripId).
  tripId?: string | null;
}) {
  const userId = await requireUserId();
  const parsed = createTransactionSchema.parse(input);
  if (parsed.invoiceNumber && (await findRecordedInvoices([parsed.invoiceNumber])).length > 0) {
    return fail(`發票 ${parsed.invoiceNumber} 已經記過了`);
  }
  const { accountId } = parsed;
  const categoryId = await ownedCategoryId(userId, parsed.categoryId);

  const [ownedAccount] = await db
    .select({ id: accounts.id, currency: accounts.currency })
    .from(accounts)
    .where(and(eq(accounts.id, accountId), eq(accounts.userId, userId)));
  if (!ownedAccount) return fail("找不到指定的帳戶");

  // createTransaction is itself a client-callable server action, so this
  // "internal only" field can still arrive from a crafted request — drop it
  // unless it names one of this user's own split events (otherwise the list
  // queries' join would surface another user's event name on this row).
  let linkedSharedExpenseId: string | undefined;
  if (parsed.linkedSharedExpenseId) {
    const [ownedShared] = await db
      .select({ id: sharedExpenses.id })
      .from(sharedExpenses)
      .where(and(eq(sharedExpenses.id, parsed.linkedSharedExpenseId), eq(sharedExpenses.userId, userId)));
    linkedSharedExpenseId = ownedShared?.id;
  }

  const exchangeRate = await tryExchangeRate(ownedAccount.currency, parsed.occurredAt);
  if (isFail(exchangeRate)) return exchangeRate;
  const tripId = await resolveTripId(userId, parsed.tripId, parsed.occurredAt);

  const delta = parsed.type === "expense" ? -parsed.amount : parsed.amount;
  // Generated up front (instead of relying on the DB default) so the shared-
  // ledger insert below can reference it in the same atomic batch.
  const transactionId = crypto.randomUUID();

  const insertTransaction = db
    .insert(transactions)
    .values({
      id: transactionId,
      userId,
      accountId,
      categoryId,
      type: parsed.type,
      amount: parsed.amount.toString(),
      exchangeRate: exchangeRate.toString(),
      paymentMethod: parsed.paymentMethod,
      note: parsed.note,
      merchant: parsed.merchant,
      occurredAt: parsed.occurredAt,
      linkedSharedExpenseId,
      invoiceNumber: parsed.invoiceNumber,
      tripId,
    })
    .returning({ id: transactions.id });
  const updateAccountBalance = db
    .update(accounts)
    .set({ currentBalance: sql`${accounts.currentBalance} + ${delta}` })
    .where(and(eq(accounts.id, accountId), eq(accounts.userId, userId)));

  // Linked so deleting this transaction cascades to remove the split-ledger
  // copy (see schema.ts). Everything below runs as a single atomic batch so
  // the transaction, balance update, and split-ledger copy can never
  // partially fail.
  const hasSplit = parsed.type === "expense" && parsed.splitParticipants && parsed.splitParticipants.length > 0;
  // Starting a split is a core-unlock feature — checked here, not just
  // hidden in SplitExpenseField, since this action is client-callable.
  if (hasSplit && !(await hasCoreAccess(userId))) return fail(SPLIT_LOCKED_MESSAGE);
  if (hasSplit) {
    await db.batch([
      insertTransaction,
      updateAccountBalance,
      db.insert(sharedExpenses).values({
        userId,
        categoryId,
        name: parsed.merchant || parsed.note || "分帳支出",
        occurredAt: parsed.occurredAt,
        linkedTransactionId: transactionId,
        participants: parsed.splitParticipants!.map((p) => ({
          name: p.name,
          amount: p.amount.toString(),
          iOwe: false,
          isSettled: false,
          settledAt: null,
          settlementTransactionId: null,
          settlementBatchId: null,
        })),
      }),
    ]);
  } else {
    await db.batch([insertTransaction, updateAccountBalance]);
  }

  revalidateTransactionPaths();

  return { id: transactionId };
}

const createTransferSchema = z.object({
  fromAccountId: z.string().uuid(),
  toAccountId: z.string().uuid(),
  amount: z.coerce.number().positive(),
  fee: z.coerce.number().min(0).default(0),
  note: z.string().max(200).optional(),
  occurredAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export async function createTransfer(input: {
  fromAccountId: string;
  toAccountId: string;
  amount: number;
  fee?: number;
  note?: string;
  occurredAt: string;
}) {
  const userId = await requireUserId();
  const parsed = createTransferSchema.parse(input);
  if (parsed.fromAccountId === parsed.toAccountId) {
    return fail("轉出與轉入帳戶不能相同");
  }

  const ownedAccounts = await db
    .select({ id: accounts.id, currency: accounts.currency })
    .from(accounts)
    .where(
      and(
        inArray(accounts.id, [parsed.fromAccountId, parsed.toAccountId]),
        eq(accounts.userId, userId),
      ),
    );
  if (ownedAccounts.length !== 2) return fail("找不到指定的帳戶");
  // Converting between currencies mid-transfer needs its own rate-entry UI
  // (which side does the amount refer to?) that doesn't exist yet — block it
  // rather than silently transferring the same number across currencies.
  if (ownedAccounts[0].currency !== ownedAccounts[1].currency) {
    return fail("目前只支援同幣別帳戶之間轉帳");
  }

  // Needed so a non-TWD transfer fee (see below) converts correctly in net
  // worth — the transferred amount itself always nets to zero across the
  // portfolio regardless of this rate, but the fee doesn't.
  const fromAccountCurrency = ownedAccounts.find((a) => a.id === parsed.fromAccountId)!.currency;
  const exchangeRate = await tryExchangeRate(fromAccountCurrency, parsed.occurredAt);
  if (isFail(exchangeRate)) return exchangeRate;

  // The fee is money that leaves the source account but never arrives at
  // the destination (paid to the bank/service, not to either account), so
  // only the source side is debited by amount + fee.
  const [insertedRows] = await db.batch([
    db
      .insert(transactions)
      .values({
        userId,
        accountId: parsed.fromAccountId,
        toAccountId: parsed.toAccountId,
        type: "transfer",
        amount: parsed.amount.toString(),
        feeAmount: parsed.fee.toString(),
        exchangeRate: exchangeRate.toString(),
        note: parsed.note,
        occurredAt: parsed.occurredAt,
      })
      .returning({ id: transactions.id }),
    db
      .update(accounts)
      .set({ currentBalance: sql`${accounts.currentBalance} - ${parsed.amount + parsed.fee}` })
      .where(and(eq(accounts.id, parsed.fromAccountId), eq(accounts.userId, userId))),
    db
      .update(accounts)
      .set({ currentBalance: sql`${accounts.currentBalance} + ${parsed.amount}` })
      .where(and(eq(accounts.id, parsed.toAccountId), eq(accounts.userId, userId))),
  ]);

  revalidateTransactionPaths();

  return { id: insertedRows[0].id };
}

const updateTransferSchema = createTransferSchema.extend({ id: z.string().uuid() });

// Edit a transfer in place: undo the old legs and apply the new ones in one
// batch, so balances are never left half-moved. Same rules as createTransfer
// (owned, different, same-currency accounts).
export async function updateTransfer(input: {
  id: string;
  fromAccountId: string;
  toAccountId: string;
  amount: number;
  fee?: number;
  note?: string;
  occurredAt: string;
}) {
  const userId = await requireUserId();
  const parsed = updateTransferSchema.parse(input);
  if (parsed.fromAccountId === parsed.toAccountId) return fail("轉出與轉入帳戶不能相同");

  const [existing] = await db
    .select()
    .from(transactions)
    .where(and(eq(transactions.id, parsed.id), eq(transactions.userId, userId)));
  if (!existing || existing.type !== "transfer") return fail("找不到這筆轉帳");

  const ownedAccounts = await db
    .select({ id: accounts.id, currency: accounts.currency })
    .from(accounts)
    .where(and(inArray(accounts.id, [parsed.fromAccountId, parsed.toAccountId]), eq(accounts.userId, userId)));
  if (ownedAccounts.length !== 2) return fail("找不到指定的帳戶");
  if (ownedAccounts[0].currency !== ownedAccounts[1].currency) return fail("目前只支援同幣別帳戶之間轉帳");

  const fromAccountCurrency = ownedAccounts.find((a) => a.id === parsed.fromAccountId)!.currency;
  const exchangeRate = await tryExchangeRate(fromAccountCurrency, parsed.occurredAt);
  if (isFail(exchangeRate)) return exchangeRate;

  const oldOut = Number(existing.amount) + Number(existing.feeAmount);
  const ops = [
    db
      .update(transactions)
      .set({
        accountId: parsed.fromAccountId,
        toAccountId: parsed.toAccountId,
        amount: parsed.amount.toString(),
        feeAmount: parsed.fee.toString(),
        exchangeRate: exchangeRate.toString(),
        note: parsed.note || null,
        occurredAt: parsed.occurredAt,
      })
      .where(and(eq(transactions.id, parsed.id), eq(transactions.userId, userId))),
    // Undo the old legs…
    db
      .update(accounts)
      .set({ currentBalance: sql`${accounts.currentBalance} + ${oldOut}` })
      .where(and(eq(accounts.id, existing.accountId), eq(accounts.userId, userId))),
    ...(existing.toAccountId
      ? [
          db
            .update(accounts)
            .set({ currentBalance: sql`${accounts.currentBalance} - ${existing.amount}` })
            .where(and(eq(accounts.id, existing.toAccountId), eq(accounts.userId, userId))),
        ]
      : []),
    // …then apply the new ones.
    db
      .update(accounts)
      .set({ currentBalance: sql`${accounts.currentBalance} - ${parsed.amount + parsed.fee}` })
      .where(and(eq(accounts.id, parsed.fromAccountId), eq(accounts.userId, userId))),
    db
      .update(accounts)
      .set({ currentBalance: sql`${accounts.currentBalance} + ${parsed.amount}` })
      .where(and(eq(accounts.id, parsed.toAccountId), eq(accounts.userId, userId))),
  ];
  await db.batch(ops as [(typeof ops)[number], ...(typeof ops)[number][]]);

  revalidateTransactionPaths();
}

const updateAdjustmentSchema = z.object({
  id: z.string().uuid(),
  // Signed: + raises the balance, − lowers it.
  amount: z.coerce.number().refine((n) => Number.isFinite(n) && Math.round(n * 100) !== 0, "校正金額不能是 0"),
  note: z.string().max(200).optional(),
  occurredAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

// Edit a 餘額校正 row: its signed amount, date and note. The account's
// balance moves by the difference.
export async function updateAdjustment(input: { id: string; amount: number; note?: string; occurredAt: string }) {
  const userId = await requireUserId();
  const parsed = updateAdjustmentSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "資料有誤");
  const { id, note, occurredAt } = parsed.data;
  const amount = Math.round(parsed.data.amount * 100) / 100;

  const [existing] = await db
    .select()
    .from(transactions)
    .where(and(eq(transactions.id, id), eq(transactions.userId, userId)));
  if (!existing || existing.type !== "adjustment") return fail("找不到這筆餘額校正");

  const [account] = await db
    .select({ currency: accounts.currency })
    .from(accounts)
    .where(and(eq(accounts.id, existing.accountId), eq(accounts.userId, userId)));
  if (!account) return fail("找不到指定的帳戶");
  const exchangeRate = await tryExchangeRate(account.currency, occurredAt);
  if (isFail(exchangeRate)) return exchangeRate;

  const diff = Math.round((amount - Number(existing.amount)) * 100) / 100;
  await db.batch([
    db
      .update(transactions)
      .set({ amount: amount.toString(), exchangeRate: exchangeRate.toString(), note: note || null, occurredAt })
      .where(and(eq(transactions.id, id), eq(transactions.userId, userId))),
    db
      .update(accounts)
      .set({ currentBalance: sql`${accounts.currentBalance} + ${diff}` })
      .where(and(eq(accounts.id, existing.accountId), eq(accounts.userId, userId))),
  ]);

  revalidateTransactionPaths();
}

const updateTransactionSchema = z.object({
  id: z.string().uuid(),
  categoryId: z.string().uuid().nullable(),
  type: z.enum(["income", "expense"]),
  amount: z.coerce.number().positive(),
  paymentMethod: z
    .enum(["cash", "credit_card", "debit_card", "mobile_payment", "auto_debit", "other"])
    .default("cash"),
  accountId: z.string().uuid(),
  note: z.string().max(200).nullable(),
  merchant: z.string().max(100).nullable(),
  occurredAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  splitParticipants: z.array(splitParticipantInputSchema).max(20).optional(),
  tripId: z.string().uuid().nullable().optional(),
});

export async function updateTransaction(input: {
  id: string;
  categoryId: string | null;
  type: "income" | "expense";
  amount: number;
  paymentMethod?: "cash" | "credit_card" | "debit_card" | "mobile_payment" | "auto_debit" | "other";
  accountId: string;
  note: string | null;
  merchant: string | null;
  occurredAt: string;
  splitParticipants?: { name: string; amount: number }[];
  // Left out = keep the row's current trip.
  tripId?: string | null;
}) {
  const userId = await requireUserId();
  const parsed = updateTransactionSchema.parse(input);

  const [existing] = await db
    .select()
    .from(transactions)
    .where(and(eq(transactions.id, parsed.id), eq(transactions.userId, userId)));
  if (!existing) return fail("找不到指定的交易");
  // A transfer debits its source by amount + fee and credits a second
  // account — the income/expense reversal math below can't express that, so
  // running it against one would corrupt both accounts' balances. The UI
  // never opens this dialog for a transfer row; this is the same guard
  // duplicateTransaction already has, for anything that calls in directly.
  if (existing.type === "transfer") return fail("轉帳紀錄請用刪除後重新建立的方式修改");
  if (existing.type === "adjustment") return fail("餘額校正紀錄請刪除後重新校正");
  // Same guard deleteTransaction has — editing a settlement's amount/type
  // would desync it from the split participant it settled.
  if (await isSettlementTransaction(userId, existing.id)) {
    return fail("這是分帳結算交易，請到分帳頁面用「回復結清」處理");
  }

  const [ownedAccount] = await db
    .select({ id: accounts.id, currency: accounts.currency })
    .from(accounts)
    .where(and(eq(accounts.id, parsed.accountId), eq(accounts.userId, userId)));
  if (!ownedAccount) return fail("找不到指定的帳戶");

  const categoryId = await ownedCategoryId(userId, parsed.categoryId);

  const exchangeRate = await tryExchangeRate(ownedAccount.currency, parsed.occurredAt);
  if (isFail(exchangeRate)) return exchangeRate;
  const tripId = parsed.tripId === undefined ? existing.tripId : await resolveTripId(userId, parsed.tripId, parsed.occurredAt);

  // A settled split-ledger entry already has a reimbursement transaction
  // recorded against the original amount/category — letting the source
  // transaction change out from under it would silently desync the two
  // (see the matching guard in shared/actions.ts's updateSplitExpense).
  const [linkedShared] = await db
    .select({ id: sharedExpenses.id, participants: sharedExpenses.participants })
    .from(sharedExpenses)
    .where(and(eq(sharedExpenses.linkedTransactionId, parsed.id), eq(sharedExpenses.userId, userId)));
  if (linkedShared?.participants.some((p) => p.isSettled)) {
    return fail("這筆交易已建立分帳結算紀錄，請先到分帳頁面處理再編輯");
  }

  const oldDelta = existing.type === "expense" ? -Number(existing.amount) : Number(existing.amount);
  const newDelta = parsed.type === "expense" ? -parsed.amount : parsed.amount;

  const updateTx = db
    .update(transactions)
    .set({
      accountId: parsed.accountId,
      categoryId,
      type: parsed.type,
      amount: parsed.amount.toString(),
      exchangeRate: exchangeRate.toString(),
      paymentMethod: parsed.paymentMethod,
      note: parsed.note,
      merchant: parsed.merchant,
      occurredAt: parsed.occurredAt,
      tripId,
    })
    .where(and(eq(transactions.id, parsed.id), eq(transactions.userId, userId)));
  const updateOldAccountBalance = db
    .update(accounts)
    .set({ currentBalance: sql`${accounts.currentBalance} - ${oldDelta}` })
    .where(and(eq(accounts.id, existing.accountId), eq(accounts.userId, userId)));
  const updateNewAccountBalance = db
    .update(accounts)
    .set({ currentBalance: sql`${accounts.currentBalance} + ${newDelta}` })
    .where(and(eq(accounts.id, parsed.accountId), eq(accounts.userId, userId)));

  const wantsSplit = parsed.type === "expense" && !!parsed.splitParticipants?.length;
  // Only a brand-new split is gated: editing or removing one that already
  // exists stays free, so a lapsed trial never strands existing data.
  if (wantsSplit && !linkedShared && !(await hasCoreAccess(userId))) return fail(SPLIT_LOCKED_MESSAGE);

  // Everything runs as one atomic batch so the transaction edit, the balance
  // adjustments on both accounts, and the split-ledger sync can never
  // partially apply.
  if (linkedShared && wantsSplit) {
    // Keep the split-ledger copy in sync with the transaction it was created
    // from — otherwise the split balance silently drifts from what the
    // personal transaction actually says.
    await db.batch([
      updateTx,
      updateOldAccountBalance,
      updateNewAccountBalance,
      db
        .update(sharedExpenses)
        .set({
          name: parsed.merchant || parsed.note || "分帳支出",
          categoryId,
          occurredAt: parsed.occurredAt,
          participants: parsed.splitParticipants!.map((p) => ({
            name: p.name,
            amount: p.amount.toString(),
            iOwe: false,
            isSettled: false,
            settledAt: null,
            settlementTransactionId: null,
            settlementBatchId: null,
          })),
        })
        .where(eq(sharedExpenses.id, linkedShared.id)),
    ]);
  } else if (linkedShared) {
    // No longer wanted as a split (type changed away from expense, or the
    // user unchecked the toggle) — drop the split-ledger copy.
    await db.batch([
      updateTx,
      updateOldAccountBalance,
      updateNewAccountBalance,
      db.delete(sharedExpenses).where(eq(sharedExpenses.id, linkedShared.id)),
    ]);
  } else if (wantsSplit) {
    // Was not split before, now toggled on — create the split-ledger copy,
    // same shape as the one createTransaction inserts.
    await db.batch([
      updateTx,
      updateOldAccountBalance,
      updateNewAccountBalance,
      db.insert(sharedExpenses).values({
        userId,
        categoryId,
        name: parsed.merchant || parsed.note || "分帳支出",
        occurredAt: parsed.occurredAt,
        linkedTransactionId: parsed.id,
        participants: parsed.splitParticipants!.map((p) => ({
          name: p.name,
          amount: p.amount.toString(),
          iOwe: false,
          isSettled: false,
          settledAt: null,
          settlementTransactionId: null,
          settlementBatchId: null,
        })),
      }),
    ]);
  } else {
    await db.batch([updateTx, updateOldAccountBalance, updateNewAccountBalance]);
  }

  revalidateTransactionPaths();
}

export async function updateTransactionCategory(transactionId: string, categoryId: string | null) {
  const userId = await requireUserId();

  const [existing] = await db
    .select({ id: transactions.id })
    .from(transactions)
    .where(and(eq(transactions.id, transactionId), eq(transactions.userId, userId)));
  if (!existing) return fail("找不到指定的交易");
  // Same guards updateTransaction has — a settlement's category is the split
  // event's own, and a split with someone already settled has a refund
  // booked against the category as it was.
  if (await isSettlementTransaction(userId, transactionId)) {
    return fail("這是分帳結算交易，請到分帳頁面用「回復結清」處理");
  }
  const [linkedShared] = await db
    .select({ id: sharedExpenses.id, participants: sharedExpenses.participants })
    .from(sharedExpenses)
    .where(and(eq(sharedExpenses.linkedTransactionId, transactionId), eq(sharedExpenses.userId, userId)));
  if (linkedShared?.participants.some((p) => p.isSettled)) {
    return fail("這筆交易已建立分帳結算紀錄，請先到分帳頁面處理再編輯");
  }

  const ownedId = await ownedCategoryId(userId, categoryId);
  const updateTx = db
    .update(transactions)
    .set({ categoryId: ownedId })
    .where(and(eq(transactions.id, transactionId), eq(transactions.userId, userId)));
  if (linkedShared) {
    // The split-ledger copy carries its own categoryId, which is where a
    // later settlement books the refund — leaving it behind sent that
    // refund to the old category.
    await db.batch([
      updateTx,
      db.update(sharedExpenses).set({ categoryId: ownedId }).where(eq(sharedExpenses.id, linkedShared.id)),
    ]);
  } else {
    await updateTx;
  }

  revalidateTransactionPaths();
}

export async function duplicateTransaction(transactionId: string) {
  const userId = await requireUserId();

  const [existing] = await db
    .select()
    .from(transactions)
    .where(and(eq(transactions.id, transactionId), eq(transactions.userId, userId)));
  if (!existing) return fail("找不到指定的交易");
  if (existing.type === "transfer" || existing.type === "adjustment") return fail("轉帳或餘額校正紀錄不能複製");
  // A settlement is tied to the split participants it settled (and a refund
  // carries a negative amount) — a copy would be money with no split behind it.
  if (await isSettlementTransaction(userId, existing.id)) return fail("分帳結算交易不能複製");

  // Duplicate means duplicate — the copy keeps the source transaction's own
  // date (and the exchange rate for that date, not today's), not just
  // whatever day happens to be "today" for the account making the copy.
  // This button is reachable from the calendar's day-detail view for any
  // past day, not only from the home page's today-list — pinning the date
  // to today there silently relocated a backfilled entry onto today instead
  // of the day being backfilled.
  const [account] = await db
    .select({ currency: accounts.currency })
    .from(accounts)
    .where(and(eq(accounts.id, existing.accountId), eq(accounts.userId, userId)));
  const exchangeRate = account ? await tryExchangeRate(account.currency, existing.occurredAt) : 1;
  if (isFail(exchangeRate)) return exchangeRate;

  const delta = existing.type === "expense" ? -Number(existing.amount) : Number(existing.amount);

  const [insertedRows] = await db.batch([
    db
      .insert(transactions)
      .values({
        userId,
        accountId: existing.accountId,
        categoryId: existing.categoryId,
        type: existing.type,
        amount: existing.amount,
        exchangeRate: exchangeRate.toString(),
        paymentMethod: existing.paymentMethod,
        note: existing.note,
        merchant: existing.merchant,
        occurredAt: existing.occurredAt,
        tripId: existing.tripId,
      })
      .returning({ id: transactions.id }),
    db
      .update(accounts)
      .set({ currentBalance: sql`${accounts.currentBalance} + ${delta}` })
      .where(and(eq(accounts.id, existing.accountId), eq(accounts.userId, userId))),
  ]);

  revalidateTransactionPaths();

  return { id: insertedRows[0].id };
}

export async function deleteTransaction(transactionId: string) {
  const userId = await requireUserId();

  const [tx] = await db
    .select()
    .from(transactions)
    .where(and(eq(transactions.id, transactionId), eq(transactions.userId, userId)));

  if (!tx) return;

  // Deleting cascades (see schema.ts) to remove any linked split-ledger
  // copy — fine when nobody's settled yet, but a settled participant already
  // has a real reimbursement transaction recorded against it, and losing
  // that record silently would leave the reimbursement looking unexplained.
  const [linkedShared] = await db
    .select({ participants: sharedExpenses.participants })
    .from(sharedExpenses)
    .where(and(eq(sharedExpenses.linkedTransactionId, transactionId), eq(sharedExpenses.userId, userId)));
  if (linkedShared?.participants.some((p) => p.isSettled)) {
    return fail("這筆交易已建立分帳結算紀錄，請先到分帳頁面處理再刪除");
  }

  // This transaction might instead *be* a settlement reimbursement (see
  // shared/actions.ts's settleParticipant) — deleting it out from under its
  // split-ledger participant would leave that participant stuck showing "已
  // 結清" with no reimbursement to back it up. Revert the settlement from
  // /shared instead, which removes this transaction the same way but also
  // resets the participant.
  if (await isSettlementTransaction(userId, transactionId)) {
    return fail("這是分帳結算交易，請到分帳頁面用「回復結清」處理");
  }

  await deleteTransactionRow(userId, tx);
  revalidateTransactionPaths();
}

// `cursor` null fetches the first page — used by the list's search box,
// which re-queries from the top with `filter.search` set.
export async function loadMoreTransactions(cursor: TransactionsCursor | null, filter?: TransactionsFilter) {
  const userId = await requireUserId();

  // Keyset pagination on the same (occurredAt, createdAt, id) sort the list
  // renders by — a `before` predicate for whichever row the client last saw.
  const beforeCursor = beforeTransactionsCursor(cursor);

  // Same category/date-range narrowing as the initial page (see
  // /transactions's page.tsx) — keeps "load more" paging through the same
  // filtered set instead of falling back to the unfiltered timeline once
  // scrolled past what the server sent on first load.
  const filterConditions = transactionsFilterConditions(filter);
  const streams = listStreamsFor(filter);

  // Aliased second join against the same table — the first join (below)
  // pulls a transaction's OWN split-participant data (the 分帳 toggle on the
  // transaction itself); this one pulls the split EVENT a settlement
  // transaction was created to reimburse, the opposite direction, so
  // multiple settlements of one event can be collapsed into one display
  // group (see group-settlements.ts). Must stay consistent with the initial
  // page's query in /transactions's page.tsx so "load more" doesn't drift.
  const originExpense = alias(sharedExpenses, "originExpense");

  const [regularRows, transferRows] = await Promise.all([
    !streams.regular
      ? Promise.resolve([])
      : db
      .select({
        id: transactions.id,
        type: transactions.type,
        amount: transactions.amount,
        note: transactions.note,
        merchant: transactions.merchant,
        occurredAt: transactions.occurredAt,
        createdAt: transactions.createdAt,
        categoryId: transactions.categoryId,
        categoryName: categories.name,
        categoryIcon: categories.icon,
        categoryColor: categories.color,
        paymentMethod: transactions.paymentMethod,
        accountId: transactions.accountId,
        sharedExpenseParticipants: sharedExpenses.participants,
        linkedSharedExpenseId: transactions.linkedSharedExpenseId,
        tripId: transactions.tripId,
        settlementGroupLabel: originExpense.name,
      })
      .from(transactions)
      .leftJoin(categories, eq(transactions.categoryId, categories.id))
      .leftJoin(sharedExpenses, eq(sharedExpenses.linkedTransactionId, transactions.id))
      .leftJoin(originExpense, eq(originExpense.id, transactions.linkedSharedExpenseId))
      .where(
        and(
          eq(transactions.userId, userId),
          notInArray(transactions.type, ["transfer", "adjustment"]),
          beforeCursor,
          ...filterConditions,
        ),
      )
      .orderBy(...transactionsListOrder)
      .limit(TRANSACTIONS_PAGE_SIZE),
    !streams.transfers
      ? Promise.resolve([])
      : db
          .select({
            id: transactions.id,
            amount: transactions.amount,
            feeAmount: transactions.feeAmount,
            note: transactions.note,
            occurredAt: transactions.occurredAt,
            createdAt: transactions.createdAt,
            fromAccountId: transactions.accountId,
            toAccountId: transactions.toAccountId,
            type: transactions.type,
          })
          .from(transactions)
          .where(
            and(
              eq(transactions.userId, userId),
              inArray(transactions.type, ["transfer", "adjustment"]),
              beforeCursor,
              ...filterConditions,
            ),
          )
          .orderBy(...transactionsListOrder)
          .limit(TRANSACTIONS_PAGE_SIZE),
  ]);

  const merged: ListItemRow[] = [
    ...regularRows.map((t) => {
      const { sharedExpenseParticipants, ...rest } = t;
      return {
        ...rest,
        kind: "transaction" as const,
        type: t.type as "income" | "expense",
        ...deriveSplitFields(sharedExpenseParticipants),
      };
    }),
    ...transferRows.map((t) => ({ ...t, ...transferKind(t.type), linkedSharedExpenseId: null, settlementGroupLabel: null })),
  ].sort(compareListRows);

  // Either stream hitting the page size means there could be more of that
  // type beyond this fetch, even if the merged/sorted page below is shorter.
  const mightHaveMore =
    merged.length > TRANSACTIONS_PAGE_SIZE ||
    regularRows.length === TRANSACTIONS_PAGE_SIZE ||
    transferRows.length === TRANSACTIONS_PAGE_SIZE;

  const page = merged.slice(0, TRANSACTIONS_PAGE_SIZE);
  const last = page[page.length - 1];

  return {
    items: page,
    nextCursor:
      mightHaveMore && last ? { occurredAt: last.occurredAt, createdAt: last.createdAt, id: last.id } : null,
  };
}

// Which of these e-invoice numbers this user has already recorded — for
// flagging repeats in the receipt/invoice scan review before saving.
export async function findRecordedInvoices(invoiceNumbers: string[]) {
  const userId = await requireUserId();
  const numbers = z.array(z.string().regex(/^[A-Z]{2}\d{8}$/)).max(100).parse(invoiceNumbers);
  if (numbers.length === 0) return [];
  return db
    .select({ invoiceNumber: transactions.invoiceNumber, occurredAt: transactions.occurredAt })
    .from(transactions)
    .where(and(eq(transactions.userId, userId), inArray(transactions.invoiceNumber, numbers)));
}
