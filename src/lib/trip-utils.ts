import { differenceInCalendarDays, parseISO } from "date-fns";

// Pure 旅程 helpers, safe for client components (lib/trips.ts holds the
// database queries).

// Dev account only until tested; flip to open to everyone (/trips, the 更多
// row, the home card, the record-form field, /upgrade and /guide all follow it).
export const TRIPS_FOR_EVERYONE = true;

// Free plan: one trip to try it; the NT$120 unlock lifts the limit.
export const FREE_TRIP_LIMIT = 1;

export const TRIP_COLORS = {
  sky: "#DCEEF3",
  lilac: "#E9E1F6",
  mint: "#DFF0DD",
  peach: "#F6E7D3",
  rose: "#F8E1E7",
  sand: "#ECE8DF",
} as const;
export type TripColor = keyof typeof TRIP_COLORS;

export function tripTint(color: string): string {
  return TRIP_COLORS[color as TripColor] ?? TRIP_COLORS.sky;
}

export type TripLite = { id: string; name: string; startDate: string; endDate: string; color: string };

export function tripDays(t: Pick<TripLite, "startDate" | "endDate">): number {
  return differenceInCalendarDays(parseISO(t.endDate), parseISO(t.startDate)) + 1;
}

// The trip a transaction dated `date` belongs to by default: the one whose
// dates cover it (the most recently started, if two overlap).
export function tripCovering<T extends TripLite>(list: T[], date: string): T | null {
  let best: T | null = null;
  for (const t of list) {
    if (t.startDate <= date && date <= t.endDate && (!best || t.startDate > best.startDate)) best = t;
  }
  return best;
}

// How many ended trips the record form offers before 更早的旅程.
const RECENT_TRIPS = 3;

// The record form's trip choices for a record dated `date`. current = on that
// day, or already picked (always visible); the rest only once it's opened.
export function tripPickList<T extends TripLite>(list: T[], date: string, pickedId: string | null) {
  const isCurrent = (t: T) => t.id === pickedId || (t.startDate <= date && date <= t.endDate);
  const byStart = (a: T, b: T) => (a.startDate < b.startDate ? -1 : a.startDate > b.startDate ? 1 : 0);
  const rest = list.filter((t) => !isCurrent(t));
  const ended = rest.filter((t) => t.endDate < date).sort((a, b) => (a.endDate > b.endDate ? -1 : a.endDate < b.endDate ? 1 : 0));
  return {
    current: list.filter(isCurrent).sort(byStart),
    upcoming: rest.filter((t) => t.startDate > date).sort(byStart),
    recent: ended.slice(0, RECENT_TRIPS),
    older: ended.slice(RECENT_TRIPS),
  };
}
