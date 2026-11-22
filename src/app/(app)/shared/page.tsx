import { and, desc, eq, gte, lte } from "drizzle-orm";
import { db } from "@/db";
import { categories, sharedExpenses, transactions } from "@/db/schema";
import { requireUserId } from "@/lib/auth";
import { listAccounts } from "@/lib/account";
import { getMonthlySharedExpenseTrend } from "@/lib/shared-trend";
import { flattenSharedExpenseRows } from "@/lib/shared-expenses";
import { SharedLedgerDashboard } from "@/components/shared/dashboard";

export default async function SharedLedgerPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string }>;
}) {
  const userId = await requireUserId();
  // Not gated: viewing, settling and deleting existing split records stay
  // free, so a lapsed trial never hides who still owes whom. Only creating
  // and editing are core-unlock (see shared/actions.ts and the dashboard's
  // locked state).
  const { from, to } = await searchParams;

  const dateConditions = [];
  if (from) dateConditions.push(gte(sharedExpenses.occurredAt, from));
  if (to) dateConditions.push(lte(sharedExpenses.occurredAt, to));

  const [rows, expenseCategories, accounts, monthlyTrend] = await Promise.all([
    db
      .select({
        id: sharedExpenses.id,
        name: sharedExpenses.name,
        categoryId: sharedExpenses.categoryId,
        categoryName: categories.name,
        categoryIcon: categories.icon,
        categoryColor: categories.color,
        occurredAt: sharedExpenses.occurredAt,
        linkedTransactionId: sharedExpenses.linkedTransactionId,
        linkedAccountId: transactions.accountId,
        participants: sharedExpenses.participants,
      })
      .from(sharedExpenses)
      .leftJoin(categories, eq(sharedExpenses.categoryId, categories.id))
      .leftJoin(transactions, eq(sharedExpenses.linkedTransactionId, transactions.id))
      .where(and(eq(sharedExpenses.userId, userId), ...dateConditions))
      .orderBy(desc(sharedExpenses.occurredAt), desc(sharedExpenses.createdAt)),
    db
      .select({ id: categories.id, name: categories.name, icon: categories.icon, color: categories.color })
      .from(categories)
      .where(and(eq(categories.type, "expense"), eq(categories.userId, userId)))
      .orderBy(categories.sortOrder),
    listAccounts(userId),
    getMonthlySharedExpenseTrend(userId),
  ]);

  const items = flattenSharedExpenseRows(rows);

  // Mirrors getDefaultAccountId (earliest non-excluded account) so the settle
  // sheet can preselect the same account the server would auto-pick.
  const defaultAccount = accounts
    .filter((a) => !a.excludeFromNetWorth)
    .reduce<(typeof accounts)[number] | undefined>(
      (best, a) => (!best || a.createdAt < best.createdAt ? a : best),
      undefined,
    );
  const settleAccounts = accounts.map((a) => ({
    id: a.id,
    name: a.name,
    type: a.type,
    isDefault: a.id === defaultAccount?.id,
  }));

  return (
    <SharedLedgerDashboard
      items={items}
      categories={expenseCategories}
      accounts={settleAccounts}
      dateFrom={from}
      dateTo={to}
      monthlyTrend={monthlyTrend}
    />
  );
}
