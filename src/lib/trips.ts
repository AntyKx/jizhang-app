import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { accounts, categories, sharedExpenses, transactions, trips } from "@/db/schema";

// 旅程 — a label on transactions (see schema.ts). Tagged spending still
// counts everywhere else; this only adds a per-trip view.

export { FREE_TRIP_LIMIT, TRIP_COLORS, TRIPS_FOR_EVERYONE, tripCovering, tripDays, tripTint } from "@/lib/trip-utils";
export type { TripColor, TripLite } from "@/lib/trip-utils";
import { tripCovering, type TripLite } from "@/lib/trip-utils";
import { costDate, settlementOrigins, type SplitEvent } from "@/lib/trip-splits";

export async function listTripsLite(userId: string): Promise<TripLite[]> {
  return db
    .select({ id: trips.id, name: trips.name, startDate: trips.startDate, endDate: trips.endDate, color: trips.color })
    .from(trips)
    .where(eq(trips.userId, userId))
    .orderBy(desc(trips.startDate));
}

export async function countTrips(userId: string): Promise<number> {
  const [row] = await db.select({ n: sql<number>`count(*)::int` }).from(trips).where(eq(trips.userId, userId));
  return row?.n ?? 0;
}

export type TripSummary = TripLite & { place: string | null; budget: number | null; total: number; count: number };

// Every trip with its spending total and number of records. Total =
// expenses minus any income filed under the trip — income on a trip is
// almost always money coming back (a refunded booking, a friend paying
// their share), so it comes off what the trip cost.
export async function listTripSummaries(userId: string): Promise<TripSummary[]> {
  const [rows, totals] = await Promise.all([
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
      .where(eq(trips.userId, userId))
      .orderBy(desc(trips.startDate), desc(trips.createdAt)),
    db
      .select({
        tripId: transactions.tripId,
        total: sql<string>`coalesce(sum(case when ${transactions.type} = 'expense' then 1 else -1 end * ${transactions.amount} * ${transactions.exchangeRate}), 0)`,
        count: sql<number>`count(*)::int`,
      })
      .from(transactions)
      .where(and(eq(transactions.userId, userId), inArray(transactions.type, ["expense", "income"])))
      .groupBy(transactions.tripId),
  ]);
  const byTrip = new Map(totals.filter((t) => t.tripId).map((t) => [t.tripId!, t]));
  return rows.map((r) => ({
    ...r,
    budget: r.budget === null ? null : Number(r.budget),
    total: Number(byTrip.get(r.id)?.total ?? 0),
    count: byTrip.get(r.id)?.count ?? 0,
  }));
}

export async function getTrip(userId: string, id: string) {
  const [row] = await db
    .select()
    .from(trips)
    .where(and(eq(trips.id, id), eq(trips.userId, userId)));
  return row ?? null;
}

export type TripTx = {
  id: string;
  type: "income" | "expense";
  amount: number; // in TWD, signed as stored (a refund is a negative expense)
  occurredAt: string;
  // The day it counts on: the split expense's day for a 分帳 repayment (see
  // lib/trip-splits.ts), otherwise occurredAt.
  costDate: string;
  isRepayment: boolean;
  merchant: string | null;
  note: string | null;
  categoryName: string | null;
  categoryIcon: string | null;
  categoryColor: string | null;
  accountName: string;
};

// Every split of this user's with the trip its expense belongs to. A split a
// friend paid for has no transaction of mine, so it goes by its date.
export async function listSplitEvents(userId: string): Promise<SplitEvent[]> {
  const [rows, tripList] = await Promise.all([
    db
      .select({
        expenseId: transactions.id,
        expenseDate: transactions.occurredAt,
        expenseTripId: transactions.tripId,
        exchangeRate: transactions.exchangeRate,
        occurredAt: sharedExpenses.occurredAt,
        participants: sharedExpenses.participants,
      })
      .from(sharedExpenses)
      .leftJoin(transactions, eq(transactions.id, sharedExpenses.linkedTransactionId))
      .where(eq(sharedExpenses.userId, userId)),
    listTripsLite(userId),
  ]);
  return rows.map((r) => ({
    expenseId: r.expenseId,
    date: r.expenseDate ?? r.occurredAt,
    tripId: r.expenseId ? r.expenseTripId : (tripCovering(tripList, r.occurredAt)?.id ?? null),
    rate: r.exchangeRate === null ? 1 : Number(r.exchangeRate),
    participants: r.participants,
  }));
}

// Repayments of this trip's splits that aren't filed under any trip — settled
// before repayments followed their expense.
export async function countUnfiledRepayments(userId: string, tripId: string, events: SplitEvent[]): Promise<number> {
  const ids = [...settlementOrigins(events)].filter(([, from]) => from.every((e) => e.tripId === tripId)).map(([id]) => id);
  if (ids.length === 0) return 0;
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(transactions)
    .where(and(eq(transactions.userId, userId), inArray(transactions.id, ids), isNull(transactions.tripId)));
  return row?.n ?? 0;
}

// Oldest first, by the day each one counts on.
export async function getTripTransactions(userId: string, tripId: string, events?: SplitEvent[]): Promise<TripTx[]> {
  const origins = settlementOrigins(events ?? (await listSplitEvents(userId)));
  const rows = await db
    .select({
      id: transactions.id,
      type: transactions.type,
      amount: transactions.amount,
      exchangeRate: transactions.exchangeRate,
      occurredAt: transactions.occurredAt,
      merchant: transactions.merchant,
      note: transactions.note,
      categoryName: categories.name,
      categoryIcon: categories.icon,
      categoryColor: categories.color,
      accountName: accounts.name,
    })
    .from(transactions)
    .innerJoin(accounts, eq(transactions.accountId, accounts.id))
    .leftJoin(categories, eq(transactions.categoryId, categories.id))
    .where(
      and(
        eq(transactions.userId, userId),
        eq(transactions.tripId, tripId),
        inArray(transactions.type, ["expense", "income"]),
      ),
    )
    .orderBy(asc(transactions.occurredAt), asc(transactions.createdAt));
  return rows
    .map((r) => ({
      ...r,
      type: r.type as "income" | "expense",
      amount: Number(r.amount) * Number(r.exchangeRate),
      costDate: costDate(r.occurredAt, origins.get(r.id), tripId),
      isRepayment: origins.has(r.id),
    }))
    .sort((a, b) => (a.costDate < b.costDate ? -1 : a.costDate > b.costDate ? 1 : 0));
}
