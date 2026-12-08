import Link from "next/link";
import { and, eq, inArray } from "drizzle-orm";
import { ChevronRight, Plane } from "lucide-react";
import { db } from "@/db";
import { transactions } from "@/db/schema";
import { isDevAdmin } from "@/lib/entitlements";
import { todayInTaipeiString } from "@/lib/date";
import { getTrip, listTripsLite, tripCovering, tripDays, tripTint, TRIPS_FOR_EVERYONE } from "@/lib/trips";
import { Reveal } from "@/components/motion/reveal";
import { cn } from "@/lib/utils";

const money = (n: number) => `NT$${Math.round(n).toLocaleString("en-US")}`;

// Home card while a trip is on: which day it is, what the trip has cost on
// the road so far and today. Content only — never a sales card. Gone the
// day after the trip ends.
export async function TripTodaySection({ userId }: { userId: string }) {
  if (!TRIPS_FOR_EVERYONE && !isDevAdmin(userId)) return null;
  const today = todayInTaipeiString();
  const trip = tripCovering(await listTripsLite(userId), today);
  if (!trip) return null;

  const [rows, full] = await Promise.all([
    db
    .select({
      type: transactions.type,
      amount: transactions.amount,
      exchangeRate: transactions.exchangeRate,
      occurredAt: transactions.occurredAt,
    })
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, userId),
        eq(transactions.tripId, trip.id),
        inArray(transactions.type, ["expense", "income"]),
      ),
    ),
    getTrip(userId, trip.id),
  ]);
  // 旅途中 = dated inside the trip; the budget covers the whole trip,
  // 出發前 bookings included.
  let during = 0;
  let wholeTrip = 0;
  let todaySpent = 0;
  for (const r of rows) {
    const v = (r.type === "expense" ? 1 : -1) * Number(r.amount) * Number(r.exchangeRate);
    wholeTrip += v;
    if (r.occurredAt >= trip.startDate && r.occurredAt <= trip.endDate) during += v;
    if (r.occurredAt === today) todaySpent += v;
  }
  const budget = full?.budget ? Number(full.budget) : null;
  const total = tripDays(trip);
  const day = tripDays({ startDate: trip.startDate, endDate: today });

  return (
    <Reveal>
      <Link href={`/trips/${trip.id}`} className="flex flex-col gap-3 rounded-2xl border bg-card p-4">
        <div className="flex items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-xl" style={{ background: tripTint(trip.color) }}>
            <Plane className="size-5 text-[#5b4a3f]" strokeWidth={1.75} />
          </span>
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="truncate font-semibold">{trip.name}</span>
            <span className="text-xs text-muted-foreground">
              第 {day} 天 / 共 {total} 天
            </span>
          </div>
          <ChevronRight className="size-4 text-muted-foreground" />
        </div>
        {total <= 31 && (
          <div className="flex gap-1">
            {Array.from({ length: total }, (_, i) => (
              <div key={i} className={cn("h-1.5 flex-1 rounded-full", i < day ? "bg-primary" : "bg-muted")} />
            ))}
          </div>
        )}
        <div className="flex items-end justify-between">
          <div className="flex flex-col">
            <span className="text-xs text-muted-foreground">旅途中已花</span>
            <span className="text-xl font-bold tabular-nums">{money(during)}</span>
          </div>
          <div className="flex flex-col items-end">
            <span className="text-xs text-muted-foreground">今天</span>
            <span className="font-semibold tabular-nums">{money(todaySpent)}</span>
          </div>
        </div>
        {budget !== null && budget > 0 && (
          <span className={cn("text-xs tabular-nums", wholeTrip > budget ? "text-destructive" : "text-muted-foreground")}>
            預算 {money(budget)} ·{" "}
            {wholeTrip > budget ? `超出 ${money(wholeTrip - budget)}` : `還能花 ${money(budget - wholeTrip)}`}
          </span>
        )}
      </Link>
    </Reveal>
  );
}
