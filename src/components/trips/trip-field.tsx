"use client";

import { addDays, format, parseISO, subDays } from "date-fns";
import { Check, Plane } from "lucide-react";
import { useTrips } from "@/components/trips/trips-context";
import { tripCovering } from "@/lib/trip-utils";
import { cn } from "@/lib/utils";

// "auto" = whichever trip covers the record's date (re-evaluated when the
// date changes, until the user picks something themselves).
export type TripChoice = string | null | "auto";

// What to send to createTransaction/updateTransaction for a choice.
export function useEffectiveTripId(choice: TripChoice, date: string): string | null {
  const trips = useTrips();
  if (choice === "auto") return tripCovering(trips, date)?.id ?? null;
  return choice;
}

// 旅程 chips on the record/edit forms. Only trips near the record's date are
// offered (on now, starting within 120 days — tickets get bought early —
// or ended in the last 30), plus whatever is already picked. Renders nothing
// when there's no such trip, so people who never travel never see it.
export function TripField({
  date,
  choice,
  onChoice,
}: {
  date: string;
  choice: TripChoice;
  onChoice: (choice: TripChoice) => void;
}) {
  const trips = useTrips();
  const effective = choice === "auto" ? (tripCovering(trips, date)?.id ?? null) : choice;
  const d = parseISO(date);
  const near = trips.filter(
    (t) =>
      t.id === effective ||
      (t.startDate <= format(addDays(d, 120), "yyyy-MM-dd") && t.endDate >= format(subDays(d, 30), "yyyy-MM-dd")),
  );
  if (near.length === 0) return null;
  near.sort((a, b) => (a.startDate < b.startDate ? -1 : 1));

  const chip = (selected: boolean) =>
    cn(
      "flex items-center gap-1 rounded-full border px-3 py-1.5 text-sm transition-colors",
      selected ? "border-primary bg-primary/10 font-medium text-primary" : "text-muted-foreground",
    );

  return (
    <div className="flex flex-col gap-1.5">
      <span className="flex items-center gap-1.5 text-sm font-medium">
        <Plane className="size-3.5 text-muted-foreground" />
        旅程
      </span>
      <div className="flex flex-wrap gap-1.5">
        {near.map((t) => {
          const on = effective === t.id;
          const during = t.startDate <= date && date <= t.endDate;
          return (
            <button key={t.id} type="button" onClick={() => onChoice(t.id)} className={chip(on)}>
              {on && <Check className="size-3.5" strokeWidth={2.5} />}
              {t.name}
              {during && <span className="text-[10px] opacity-70">旅途中</span>}
              {date < t.startDate && <span className="text-[10px] opacity-70">出發前</span>}
            </button>
          );
        })}
        <button type="button" onClick={() => onChoice(null)} className={chip(effective === null)}>
          不加入
        </button>
      </div>
    </div>
  );
}

// Small trip label for a transaction row.
export function TripTag({ tripId }: { tripId: string | null }) {
  const trips = useTrips();
  const trip = tripId ? trips.find((t) => t.id === tripId) : null;
  if (!trip) return null;
  return (
    <span className="inline-flex max-w-32 shrink-0 items-center gap-0.5 truncate rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
      <Plane className="size-2.5 shrink-0" />
      <span className="truncate">{trip.name}</span>
    </span>
  );
}
