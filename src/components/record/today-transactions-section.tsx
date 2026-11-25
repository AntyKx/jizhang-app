import { signedAmount } from "@/lib/transactions/signed-amount";
import { format } from "date-fns";
import { and, desc, eq, notInArray } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { accounts, categories, sharedExpenses, transactions } from "@/db/schema";
import { getTodayInTaipei } from "@/lib/date";
import { deriveSplitFields } from "@/lib/shared-expenses";
import { TodayTransactionRow, type TodayTransaction } from "@/components/record/today-transaction-row";
import { SettlementGroupRow } from "@/components/transactions/settlement-group-row";
import { groupSettlements, isSettlementGroup } from "@/lib/transactions/group-settlements";
import { BearIllustration } from "@/components/bear-illustration";
import { Reveal } from "@/components/motion/reveal";
import { StaggerList } from "@/components/motion/stagger-list";
import type { QuickAddAccount, QuickAddCategory } from "@/lib/quick-add-context";
import { getOnboardingState } from "@/lib/onboarding";
import { FirstRecordPrompt } from "@/components/onboarding/first-record-prompt";
import { OneTimeHint } from "@/components/onboarding/gesture-hint";
import Link from "next/link";
import { ArrowLeft, ChevronRight } from "lucide-react";

function AllTransactionsLink({ label }: { label: string }) {
  return (
    <Link
      href="/transactions"
      className="flex items-center gap-0.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
    >
      {label}
      <ChevronRight className="size-3.5" strokeWidth={2} />
    </Link>
  );
}

// Independent Suspense island on /record — deliberately fetches its own
// full transaction row list rather than reusing anything from
// HomeSummarySection (which only sums today's expense, doesn't need full
// rows), so the two never have to coordinate or dedupe a shared query.
export async function TodayTransactionsSection({
  userId,
  categories: categoryList,
  accounts: accountList,
  frequentSplitNames,
}: {
  userId: string;
  categories: QuickAddCategory[];
  accounts: QuickAddAccount[];
  frequentSplitNames: string[];
}) {
  const today = format(getTodayInTaipei(), "yyyy-MM-dd");

  // Aliased second join against the same table — the first join (above)
  // pulls a transaction's OWN split-participant data (the 分帳 toggle on the
  // transaction itself); this one pulls the split EVENT a settlement
  // transaction was created to reimburse, the opposite direction, so
  // multiple settlements of one event can be collapsed into one display
  // group (see group-settlements.ts).
  const originExpense = alias(sharedExpenses, "originExpense");

  const rows = await db
    .select({
      id: transactions.id,
      amount: transactions.amount,
      exchangeRate: transactions.exchangeRate,
      type: transactions.type,
      merchant: transactions.merchant,
      note: transactions.note,
      categoryId: transactions.categoryId,
      categoryName: categories.name,
      categoryIcon: categories.icon,
      categoryColor: categories.color,
      paymentMethod: transactions.paymentMethod,
      accountId: transactions.accountId,
      accountName: accounts.name,
      occurredAt: transactions.occurredAt,
      createdAt: transactions.createdAt,
      sharedExpenseParticipants: sharedExpenses.participants,
      linkedSharedExpenseId: transactions.linkedSharedExpenseId,
        tripId: transactions.tripId,
      settlementGroupLabel: originExpense.name,
    })
    .from(transactions)
    .leftJoin(categories, eq(transactions.categoryId, categories.id))
    .innerJoin(accounts, eq(transactions.accountId, accounts.id))
    .leftJoin(sharedExpenses, eq(sharedExpenses.linkedTransactionId, transactions.id))
    .leftJoin(originExpense, eq(originExpense.id, transactions.linkedSharedExpenseId))
    .where(
      and(eq(transactions.userId, userId), eq(transactions.occurredAt, today), notInArray(transactions.type, ["transfer", "adjustment"])),
    )
    .orderBy(desc(transactions.createdAt));

  // The query already excludes "transfer" rows — narrow the type here for
  // the same reason as dueRules above.
  const todayTransactions: TodayTransaction[] = rows.map((t) => {
    const { sharedExpenseParticipants, ...rest } = t;
    return {
      ...rest,
      type: t.type as "income" | "expense",
      ...deriveSplitFields(sharedExpenseParticipants),
    };
  });

  if (todayTransactions.length === 0) {
    const { hasAnyTransaction } = await getOnboardingState(userId);
    if (!hasAnyTransaction) {
      return (
        <Reveal>
          <FirstRecordPrompt />
        </Reveal>
      );
    }
    return (
      <Reveal className="flex flex-col items-center gap-3 py-8 text-center">
        <BearIllustration name="record" size={64} />
        <span className="text-sm text-muted-foreground">今天還沒有記帳，來記第一筆吧！</span>
        {/* The home page only ever lists today, so yesterday's entries had
            no way in from here short of the calendar or 更多 → 所有交易. */}
        <AllTransactionsLink label="查看之前的紀錄" />
      </Reveal>
    );
  }

  const nodes = groupSettlements(todayTransactions);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium text-muted-foreground">今天記了 {todayTransactions.length} 筆</span>
        <AllTransactionsLink label="查看全部" />
      </div>
      {/* A card (same as the calendar's day list) so the rows read as one
          block over a color theme's page pattern. */}
      <StaggerList className="flex flex-col divide-y overflow-hidden rounded-2xl border bg-card">
        {nodes.map((node) =>
          isSettlementGroup(node) ? (
            <SettlementGroupRow
              key={node.groupId}
              label={node.label}
              total={node.items.reduce((sum, t) => sum + signedAmount(t), 0)}
              count={node.items.length}
              categoryIcon={node.items[0].categoryIcon}
              categoryColor={node.items[0].categoryColor}
            >
              {node.items.map((t) => (
                <TodayTransactionRow
                  key={t.id}
                  transaction={t}
                  categories={categoryList}
                  accounts={accountList}
                  showAccount={accountList.length > 1}
                  frequentSplitNames={frequentSplitNames}
                />
              ))}
            </SettlementGroupRow>
          ) : (
            <TodayTransactionRow
              key={node.id}
              transaction={node}
              categories={categoryList}
              accounts={accountList}
              showAccount={accountList.length > 1}
              frequentSplitNames={frequentSplitNames}
            />
          ),
        )}
      </StaggerList>
      <OneTimeHint id="today-row" icon={<ArrowLeft className="size-4" />}>
        左滑複製或刪除，長按換分類
      </OneTimeHint>
    </div>
  );
}
