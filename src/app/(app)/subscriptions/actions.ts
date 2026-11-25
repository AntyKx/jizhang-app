"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { and, eq, lte, ne } from "drizzle-orm";
import { db } from "@/db";
import { accounts, recurringRules, transactions } from "@/db/schema";
import { requireUserId } from "@/lib/auth";
import { getDefaultAccountId } from "@/lib/account";
import { ownedCategoryId } from "@/lib/category";
import { advanceOccurrence, anchorDayOf } from "@/lib/recurrence";
import { createTransaction } from "@/app/(app)/transactions/actions";
import { deleteTransactionUnchecked } from "@/lib/transactions/delete-row";
import { fail, isFail, type Fail } from "@/lib/action-result";
import { todayInTaipeiString } from "@/lib/date";

// Shared ownership check for a user-supplied accountId — the create/edit
// dialogs now let the user pick which account a rule draws from, so a
// malicious/stale FormData value needs verifying against this user's own
// accounts before trusting it, same as createTransaction/updateTransaction
// already do for regular transactions.
async function requireOwnedAccountId(userId: string, accountId: string): Promise<string | Fail> {
  const [owned] = await db
    .select({ id: accounts.id })
    .from(accounts)
    .where(and(eq(accounts.id, accountId), eq(accounts.userId, userId)));
  if (!owned) return fail("找不到指定的帳戶");
  return owned.id;
}

function revalidateSubscriptionPaths() {
  revalidatePath("/subscriptions");
  revalidatePath("/stats");
}

function revalidateOccurrencePaths() {
  revalidateSubscriptionPaths();
  revalidatePath("/record");
  revalidatePath("/calendar");
  revalidatePath("/transactions");
  revalidatePath("/accounts");
}

// Advances `nextOccurrence` by one interval, and deactivates the rule if
// that pushes it past `endDate` — otherwise a finished rule would keep
// nagging forever with an occurrence date beyond when it was meant to stop.
// Guarded on nextOccurrence still being what the caller read, so a
// double-tapped 一鍵入帳/略過 advances the rule only once; returns whether
// this call was the one that advanced it.
async function advanceRule(userId: string, rule: typeof recurringRules.$inferSelect): Promise<boolean> {
  const nextOccurrence = advanceOccurrence(rule.nextOccurrence, rule.frequency, rule.interval, rule.anchorDay);
  const isActive = rule.endDate ? nextOccurrence <= rule.endDate : true;

  const updated = await db
    .update(recurringRules)
    .set({ nextOccurrence, isActive })
    .where(
      and(
        eq(recurringRules.id, rule.id),
        eq(recurringRules.userId, userId),
        eq(recurringRules.nextOccurrence, rule.nextOccurrence),
      ),
    )
    .returning({ id: recurringRules.id });
  return updated.length > 0;
}

const paymentMethodSchema = z
  .enum(["cash", "credit_card", "debit_card", "mobile_payment", "auto_debit", "other"])
  .default("cash");

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const END_BEFORE_START = "結束日期不能早於下次日期";

const createRuleSchema = z.object({
  categoryId: z.string().uuid().optional(),
  accountId: z.string().uuid().optional(),
  name: z.string().min(1).max(50),
  amount: z.coerce.number().positive(),
  type: z.enum(["income", "expense"]),
  paymentMethod: paymentMethodSchema,
  frequency: z.enum(["daily", "weekly", "monthly", "yearly"]),
  interval: z.coerce.number().int().positive().default(1),
  nextOccurrence: z.string().regex(DATE_RE),
  endDate: z.string().regex(DATE_RE).optional(),
});

export async function createRecurringRule(formData: FormData) {
  const userId = await requireUserId();
  const categoryIdRaw = formData.get("categoryId");
  const accountIdRaw = formData.get("accountId");
  const parsed = createRuleSchema.parse({
    categoryId: categoryIdRaw ? String(categoryIdRaw) : undefined,
    accountId: accountIdRaw ? String(accountIdRaw) : undefined,
    name: formData.get("name"),
    amount: formData.get("amount"),
    type: formData.get("type"),
    paymentMethod: formData.get("paymentMethod") || undefined,
    frequency: formData.get("frequency"),
    interval: formData.get("interval") || 1,
    nextOccurrence: formData.get("nextOccurrence"),
    endDate: formData.get("endDate") || undefined,
  });
  if (parsed.endDate && parsed.endDate < parsed.nextOccurrence) return fail(END_BEFORE_START);
  // Falls back to the default account only if the form somehow didn't send
  // one (the dialog always does once at least one account exists) — never
  // silently overrides an explicit user choice.
  const accountIdResult = parsed.accountId
    ? await requireOwnedAccountId(userId, parsed.accountId)
    : await getDefaultAccountId(userId);
  if (isFail(accountIdResult)) return accountIdResult;
  const accountId = accountIdResult;

  await db.insert(recurringRules).values({
    userId,
    accountId,
    categoryId: await ownedCategoryId(userId, parsed.categoryId),
    name: parsed.name,
    amount: parsed.amount.toString(),
    type: parsed.type,
    paymentMethod: parsed.paymentMethod,
    frequency: parsed.frequency,
    interval: parsed.interval,
    nextOccurrence: parsed.nextOccurrence,
    anchorDay: anchorDayOf(parsed.nextOccurrence),
    endDate: parsed.endDate ?? null,
    // Every recurring expense counts toward the "monthly subscription cost"
    // estimate; only expenses make sense as a "subscription" (you don't
    // subscribe to income), so this needs no separate user input.
    isSubscription: parsed.type === "expense",
  });

  revalidateSubscriptionPaths();
}

const updateRuleSchema = z.object({
  id: z.string().uuid(),
  categoryId: z.string().uuid().optional(),
  accountId: z.string().uuid(),
  name: z.string().min(1).max(50),
  amount: z.coerce.number().positive(),
  type: z.enum(["income", "expense"]),
  paymentMethod: paymentMethodSchema,
  frequency: z.enum(["daily", "weekly", "monthly", "yearly"]),
  interval: z.coerce.number().int().positive().default(1),
  nextOccurrence: z.string().regex(DATE_RE),
  endDate: z.string().regex(DATE_RE).optional(),
});

export async function updateRecurringRule(formData: FormData) {
  const userId = await requireUserId();
  const categoryIdRaw = formData.get("categoryId");
  const parsed = updateRuleSchema.parse({
    id: formData.get("id"),
    categoryId: categoryIdRaw ? String(categoryIdRaw) : undefined,
    accountId: formData.get("accountId"),
    name: formData.get("name"),
    amount: formData.get("amount"),
    type: formData.get("type"),
    paymentMethod: formData.get("paymentMethod") || undefined,
    frequency: formData.get("frequency"),
    interval: formData.get("interval") || 1,
    nextOccurrence: formData.get("nextOccurrence"),
    endDate: formData.get("endDate") || undefined,
  });
  if (parsed.endDate && parsed.endDate < parsed.nextOccurrence) return fail(END_BEFORE_START);
  const accountId = await requireOwnedAccountId(userId, parsed.accountId);
  if (isFail(accountId)) return accountId;

  await db
    .update(recurringRules)
    .set({
      categoryId: await ownedCategoryId(userId, parsed.categoryId),
      accountId,
      name: parsed.name,
      amount: parsed.amount.toString(),
      type: parsed.type,
      paymentMethod: parsed.paymentMethod,
      frequency: parsed.frequency,
      interval: parsed.interval,
      nextOccurrence: parsed.nextOccurrence,
      // Re-anchored on every save: editing 下次日期 is how the user says
      // which day of the month this lands on.
      anchorDay: anchorDayOf(parsed.nextOccurrence),
      endDate: parsed.endDate ?? null,
      isSubscription: parsed.type === "expense",
    })
    .where(and(eq(recurringRules.id, parsed.id), eq(recurringRules.userId, userId)));

  revalidateSubscriptionPaths();
}

export async function cancelRecurringRule(ruleId: string) {
  const userId = await requireUserId();

  await db
    .update(recurringRules)
    .set({ isActive: false })
    .where(and(eq(recurringRules.id, ruleId), eq(recurringRules.userId, userId)));

  revalidateSubscriptionPaths();
}

// "一鍵入帳" — turns a due occurrence into a real transaction (dated on the
// occurrence itself, not today, so stats reflect when it was actually meant
// to happen) and advances the rule past it.
export async function postRecurringOccurrence(ruleId: string) {
  const userId = await requireUserId();

  const [rule] = await db
    .select()
    .from(recurringRules)
    .where(and(eq(recurringRules.id, ruleId), eq(recurringRules.userId, userId)));
  if (!rule || !rule.isActive) return fail("找不到指定的定期收支項目");
  if (rule.type === "transfer") return fail("轉帳類型的定期項目尚不支援一鍵入帳");
  // Rules share transactions' type enum; "adjustment" can't be created
  // through any rule form, but narrow it out for createTransaction.
  if (rule.type === "adjustment") return fail("這個定期項目的類型不支援一鍵入帳");
  const [ruleAccount] = await db
    .select({ isArchived: accounts.isArchived })
    .from(accounts)
    .where(and(eq(accounts.id, rule.accountId), eq(accounts.userId, userId)));
  if (ruleAccount?.isArchived) {
    return fail("這個項目綁定的帳戶已封存，請到「訂閱 / 定期收支」改綁其他帳戶");
  }

  const created = await createTransaction({
    categoryId: rule.categoryId ?? undefined,
    type: rule.type,
    amount: Number(rule.amount),
    paymentMethod: rule.paymentMethod,
    accountId: rule.accountId,
    note: rule.name,
    occurredAt: rule.nextOccurrence,
    // A subscription that comes due mid-trip isn't trip spending.
    tripId: null,
  });
  if (isFail(created)) return created;

  // If advancing fails after the transaction is already in, the rule stays
  // due and the next "一鍵入帳" tap would post a *second* copy of the same
  // charge. Undo the transaction instead so the whole action is all-or-
  // nothing and the user can simply retry.
  let advanced: boolean;
  try {
    // Link the row back to its rule — /stats' 固定支出 split counts exactly
    // the expenses carrying a recurringRuleId. Set here rather than through
    // createTransaction's input, since that action is client-callable and
    // the rule's ownership was only checked above.
    await db
      .update(transactions)
      .set({ recurringRuleId: rule.id })
      .where(and(eq(transactions.id, created.id), eq(transactions.userId, userId)));
    advanced = await advanceRule(userId, rule);
  } catch {
    await deleteTransactionUnchecked(userId, created.id);
    return fail("入帳失敗，請稍後再試");
  }
  if (!advanced) {
    // Another request (a double tap, a second device) already posted this
    // same occurrence — drop the duplicate this call just created.
    await deleteTransactionUnchecked(userId, created.id);
    revalidateOccurrencePaths();
    return fail("這筆已經入帳過了");
  }

  revalidateOccurrencePaths();

  return created;
}

// "全部入帳" — posts every occurrence that's already due, for every rule,
// until each rule's next date is in the future. A rule left alone for three
// months would otherwise take three separate taps (the card shows a rule
// once; after posting it reappears with the next overdue date). Stops at a
// rule's first failure (an archived account, say) and reports how many went
// in, so one stuck rule doesn't block the rest.
export async function postAllDueOccurrences() {
  const userId = await requireUserId();
  const today = todayInTaipeiString();

  const dueRules = await db
    .select({ id: recurringRules.id, name: recurringRules.name })
    .from(recurringRules)
    .where(
      and(
        eq(recurringRules.userId, userId),
        eq(recurringRules.isActive, true),
        ne(recurringRules.type, "transfer"),
        lte(recurringRules.nextOccurrence, today),
      ),
    )
    .orderBy(recurringRules.nextOccurrence);

  let posted = 0;
  const errors: string[] = [];
  for (const due of dueRules) {
    // Capped: a daily rule neglected for a year is 365 rows, which is past
    // "catch up" and into "this rule is probably dead" — the rest stay due.
    for (let i = 0; i < 36; i++) {
      const [rule] = await db
        .select({ nextOccurrence: recurringRules.nextOccurrence, isActive: recurringRules.isActive })
        .from(recurringRules)
        .where(and(eq(recurringRules.id, due.id), eq(recurringRules.userId, userId)));
      if (!rule || !rule.isActive || rule.nextOccurrence > today) break;
      const result = await postRecurringOccurrence(due.id);
      if (isFail(result)) {
        errors.push(`${due.name}：${result.error}`);
        break;
      }
      posted++;
    }
  }

  return { posted, errors };
}

// Marks a due occurrence as "not happening" without recording a
// transaction — otherwise a subscription you cancelled elsewhere would nag
// on the home screen forever with no way to clear it.
export async function skipRecurringOccurrence(ruleId: string) {
  const userId = await requireUserId();

  const [rule] = await db
    .select()
    .from(recurringRules)
    .where(and(eq(recurringRules.id, ruleId), eq(recurringRules.userId, userId)));
  if (!rule || !rule.isActive) return;

  await advanceRule(userId, rule);

  revalidateOccurrencePaths();
}
