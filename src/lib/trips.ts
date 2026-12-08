import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { accounts, categories, transactions, trips } from "@/db/schema";

// 旅程 — a label on transactions (see schema.ts). Tagged spending still
// counts everywhere else; this only adds a per-trip view.

export { FREE_TRIP_LIMIT, TRIP_COLORS, TRIPS_FOR_EVERYONE, tripCovering, tripDays, tripTint } from "@/lib/trip-utils";
export type { TripColor, TripLite } from "@/lib/trip-utils";
import type { TripLite } from "@/lib/trip-utils";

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
  merchant: string | null;
  note: string | null;
  categoryName: string | null;
  categoryIcon: string | null;
  categoryColor: string | null;
  accountName: string;
};

export async function getTripTransactions(userId: string, tripId: string): Promise<TripTx[]> {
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
  return rows.map((r) => ({
    ...r,
    type: r.type as "income" | "expense",
    amount: Number(r.amount) * Number(r.exchangeRate),
  }));
}
