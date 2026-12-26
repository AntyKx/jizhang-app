// How 分帳 repayments relate to 旅程. Pure, safe for client components
// (lib/trips.ts loads the rows).
//
// Settling a split books its own transaction, often days after the trip, so
// a repayment takes its trip and its date-within-the-trip from the expense
// that was split, not from the day the money moved.

export type SplitEvent = {
  // The expense I fronted; null when the friend paid (no transaction of mine).
  expenseId: string | null;
  // The day and trip of the expense that was split.
  date: string;
  tripId: string | null;
  // To TWD.
  rate: number;
  participants: { amount: string; iOwe: boolean; isSettled: boolean; settlementTransactionId: string | null }[];
};

// settlement transaction id → the split events it paid off. More than one for
// a 一鍵結清 that netted several.
export function settlementOrigins(events: SplitEvent[]): Map<string, SplitEvent[]> {
  const map = new Map<string, SplitEvent[]>();
  for (const e of events) {
    for (const p of e.participants) {
      if (!p.isSettled || !p.settlementTransactionId) continue;
      const list = map.get(p.settlementTransactionId) ?? [];
      if (!list.includes(e)) list.push(e);
      map.set(p.settlementTransactionId, list);
    }
  }
  return map;
}

// The day a trip's transaction counts on: the split expense's own day for a
// repayment, otherwise its own date.
export function costDate(occurredAt: string, origins: SplitEvent[] | undefined, tripId: string): string {
  const dates = (origins ?? []).filter((e) => e.tripId === tripId).map((e) => e.date);
  return dates.length > 0 ? dates.reduce((a, b) => (b > a ? b : a)) : occurredAt;
}

export type TripPhase = "before" | "during" | "after";

export function tripPhase(trip: { startDate: string; endDate: string }, date: string): TripPhase {
  return date < trip.startDate ? "before" : date > trip.endDate ? "after" : "during";
}

// What friends still owe me for this trip's expenses, in TWD.
export function owedByFriends(events: SplitEvent[], tripId: string): number {
  let sum = 0;
  for (const e of events) {
    if (e.tripId !== tripId) continue;
    for (const p of e.participants) if (!p.isSettled && !p.iOwe) sum += Number(p.amount) * e.rate;
  }
  return sum;
}

// A row on the 加入以前的交易 screen. `repays` is set on a settlement: the
// listed expenses it pays back (expenseIds), and whether whatever else it pays
// back — a friend paid, or too old to be listed — is in this trip (restInTrip).
export type PickRow = {
  id: string;
  occurredAt: string;
  tripId: string | null;
  repays: { expenseIds: string[]; restInTrip: boolean } | null;
};

// A repayment goes with its expenses, but only when all of them are in the
// trip — an old 一鍵結清 can mix in money from everyday splits.
const follows = (r: PickRow, picked: Set<string>) =>
  r.repays !== null && r.repays.restInTrip && r.repays.expenseIds.every((id) => picked.has(id));

export function initialPicks(rows: PickRow[], trip: { id: string; startDate: string; endDate: string }): Set<string> {
  const picked = new Set(
    rows
      .filter(
        (r) =>
          r.tripId === trip.id ||
          (!r.repays && !r.tripId && r.occurredAt >= trip.startDate && r.occurredAt <= trip.endDate),
      )
      .map((r) => r.id),
  );
  for (const r of rows) if (!r.tripId && follows(r, picked)) picked.add(r.id);
  return picked;
}

export function togglePick(rows: PickRow[], picked: Set<string>, id: string): Set<string> {
  const next = new Set(picked);
  const on = !next.has(id);
  if (on) next.add(id);
  else next.delete(id);
  for (const r of rows) {
    if (!r.repays?.expenseIds.includes(id)) continue;
    if (!on) next.delete(r.id);
    else if (follows(r, next)) next.add(r.id);
  }
  return next;
}
