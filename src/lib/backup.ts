import { eq } from "drizzle-orm";
import { db } from "@/db";
import {
  accounts,
  budgets,
  categories,
  recurringRules,
  savingsGoals,
  sharedExpenses,
  transactions,
  trips,
  userSettings,
} from "@/db/schema";

// Single source of truth for what a backup contains, shared by the manual
// download (/api/export/backup) and the nightly snapshot the cron job
// writes to Blob. Keeping one builder is the point: a snapshot that drifts
// from what restoreBackup() expects is worse than no snapshot at all,
// since it only fails at the moment someone is actually trying to recover.
export async function buildBackup(userId: string) {
  const [
    userCategories,
    userAccounts,
    userRecurringRules,
    userTransactions,
    userBudgets,
    userSavingsGoals,
    userSharedExpenses,
    settingsRows,
    userTrips,
  ] = await Promise.all([
    db
      .select({
        id: categories.id,
        name: categories.name,
        type: categories.type,
        icon: categories.icon,
        color: categories.color,
        sortOrder: categories.sortOrder,
        isFixed: categories.isFixed,
      })
      .from(categories)
      .where(eq(categories.userId, userId)),
    db
      .select({
        id: accounts.id,
        name: accounts.name,
        type: accounts.type,
        currency: accounts.currency,
        initialBalance: accounts.initialBalance,
        initialExchangeRate: accounts.initialExchangeRate,
        currentBalance: accounts.currentBalance,
        color: accounts.color,
        icon: accounts.icon,
        isArchived: accounts.isArchived,
        excludeFromNetWorth: accounts.excludeFromNetWorth,
        statementDay: accounts.statementDay,
        sortOrder: accounts.sortOrder,
        // The net-worth trend counts an account from this day on, and the
        // default account is the oldest one.
        createdAt: accounts.createdAt,
      })
      .from(accounts)
      .where(eq(accounts.userId, userId)),
    db
      .select({
        id: recurringRules.id,
        accountId: recurringRules.accountId,
        categoryId: recurringRules.categoryId,
        name: recurringRules.name,
        amount: recurringRules.amount,
        type: recurringRules.type,
        paymentMethod: recurringRules.paymentMethod,
        frequency: recurringRules.frequency,
        interval: recurringRules.interval,
        nextOccurrence: recurringRules.nextOccurrence,
        anchorDay: recurringRules.anchorDay,
        endDate: recurringRules.endDate,
        isSubscription: recurringRules.isSubscription,
        isActive: recurringRules.isActive,
      })
      .from(recurringRules)
      .where(eq(recurringRules.userId, userId)),
    db
      .select({
        id: transactions.id,
        accountId: transactions.accountId,
        toAccountId: transactions.toAccountId,
        categoryId: transactions.categoryId,
        type: transactions.type,
        amount: transactions.amount,
        exchangeRate: transactions.exchangeRate,
        feeAmount: transactions.feeAmount,
        paymentMethod: transactions.paymentMethod,
        note: transactions.note,
        merchant: transactions.merchant,
        occurredAt: transactions.occurredAt,
        recurringRuleId: transactions.recurringRuleId,
        invoiceNumber: transactions.invoiceNumber,
        // Which split event a settlement reimbursed (keeps settlements
        // grouped in lists after a restore), and when the row was entered
        // (same-day ordering, and the paging tiebreaker).
        linkedSharedExpenseId: transactions.linkedSharedExpenseId,
        tripId: transactions.tripId,
        createdAt: transactions.createdAt,
      })
      .from(transactions)
      .where(eq(transactions.userId, userId)),
    db
      .select({
        id: budgets.id,
        categoryId: budgets.categoryId,
        month: budgets.month,
        limitAmount: budgets.limitAmount,
      })
      .from(budgets)
      .where(eq(budgets.userId, userId)),
    db
      .select({
        id: savingsGoals.id,
        name: savingsGoals.name,
        targetAmount: savingsGoals.targetAmount,
        currentAmount: savingsGoals.currentAmount,
        targetDate: savingsGoals.targetDate,
        icon: savingsGoals.icon,
        color: savingsGoals.color,
        isCompleted: savingsGoals.isCompleted,
      })
      .from(savingsGoals)
      .where(eq(savingsGoals.userId, userId)),
    db
      .select({
        id: sharedExpenses.id,
        categoryId: sharedExpenses.categoryId,
        name: sharedExpenses.name,
        note: sharedExpenses.note,
        occurredAt: sharedExpenses.occurredAt,
        linkedTransactionId: sharedExpenses.linkedTransactionId,
        participants: sharedExpenses.participants,
      })
      .from(sharedExpenses)
      .where(eq(sharedExpenses.userId, userId)),
    db
      .select({
        baseCurrency: userSettings.baseCurrency,
        monthStartDay: userSettings.monthStartDay,
        defaultAccountId: userSettings.defaultAccountId,
      })
      .from(userSettings)
      .where(eq(userSettings.userId, userId)),
    db
      .select({
        id: trips.id,
        name: trips.name,
        place: trips.place,
        startDate: trips.startDate,
        endDate: trips.endDate,
        color: trips.color,
        budget: trips.budget,
      })
      .from(trips)
      .where(eq(trips.userId, userId)),
  ]);

  const backup = {
    version: 1 as const,
    exportedAt: new Date().toISOString(),
    categories: userCategories,
    accounts: userAccounts,
    recurringRules: userRecurringRules,
    transactions: userTransactions,
    budgets: userBudgets,
    savingsGoals: userSavingsGoals,
    sharedExpenses: userSharedExpenses,
    trips: userTrips,
    settings: settingsRows[0] ?? null,
  };

  return backup;
}
