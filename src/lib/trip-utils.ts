import { differenceInCalendarDays, parseISO } from "date-fns";

// Pure 旅程 helpers, safe for client components (lib/trips.ts holds the
// database queries).

// Dev account only until tested; flip to open to everyone (/trips, the 更多
// row, the home card, the record-form field, /upgrade and /guide all follow it).
export const TRIPS_FOR_EVERYONE = false;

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

