import { notFound, redirect } from "next/navigation";
import { and, desc, eq, gte, inArray, lte, or } from "drizzle-orm";
import { addDays, format, parseISO, subDays } from "date-fns";
import { db } from "@/db";
import { accounts, categories, transactions } from "@/db/schema";
import { requireUserId } from "@/lib/auth";
import { isDevAdmin } from "@/lib/entitlements";
import { getTrip, listSplitEvents, TRIPS_FOR_EVERYONE } from "@/lib/trips";
import { settlementOrigins } from "@/lib/trip-splits";
import { PageHeader } from "@/components/page-header";
import { TripAddExisting } from "@/components/trips/trip-add-existing";

// How far around the trip to list records: bookings are often made months
// ahead; a few days after covers late card charges.
const DAYS_BEFORE = 120;
const DAYS_AFTER = 7;

export default async function TripAddPage({ params }: { params: Promise<{ id: string }> }) {
  const userId = await requireUserId();
  if (!TRIPS_FOR_EVERYONE && !isDevAdmin(userId)) notFound();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const trip = await getTrip(userId, id);
  if (!trip) redirect("/trips");

  const from = format(subDays(parseISO(trip.startDate), DAYS_BEFORE), "yyyy-MM-dd");
  const to = format(addDays(parseISO(trip.endDate), DAYS_AFTER), "yyyy-MM-dd");
  // Repayments of splits from this window (or already in this trip) are listed
  // however late they came.
  const origins = settlementOrigins(await listSplitEvents(userId));
  const repaymentIds = [...origins].filter(([, es]) => es.some((e) => e.tripId === id || (e.date >= from && e.date <= to))).map(([rid]) => rid);
  const inWindow = and(gte(transactions.occurredAt, from), lte(transactions.occurredAt, to));
  const rows = await db
    .select({
      id: transactions.id,
      type: transactions.type,
      amount: transactions.amount,
      exchangeRate: transactions.exchangeRate,
      occurredAt: transactions.occurredAt,
      merchant: transactions.merchant,
      note: transactions.note,
      tripId: transactions.tripId,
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
        inArray(transactions.type, ["expense", "income"]),
        repaymentIds.length > 0 ? or(inWindow, inArray(transactions.id, repaymentIds)) : inWindow,
      ),
    )
    .orderBy(desc(transactions.occurredAt), desc(transactions.createdAt))
    .limit(1000);

  const listed = new Set(rows.map((r) => r.id));

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-4">
      <PageHeader title="加入以前的交易" subtitle={trip.name} back={`/trips/${trip.id}`} />
      <TripAddExisting
        trip={{ id: trip.id, name: trip.name, startDate: trip.startDate, endDate: trip.endDate }}
        rows={rows.map((r) => {
          const es = origins.get(r.id);
          return {
            ...r,
            type: r.type as "income" | "expense",
            amount: Number(r.amount) * Number(r.exchangeRate),
            repays: es
              ? {
                  expenseIds: es.flatMap((e) => (e.expenseId && listed.has(e.expenseId) ? [e.expenseId] : [])),
                  restInTrip: es.every((e) => (e.expenseId && listed.has(e.expenseId)) || e.tripId === trip.id),
                }
              : null,
          };
        })}
        range={{ from, to }}
      />
    </div>
  );
}
