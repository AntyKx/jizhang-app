"use client";

import { useState } from "react";
import { Check, Plane, Plus } from "lucide-react";
import { useTrips } from "@/components/trips/trips-context";
import { tripCovering, tripPickList } from "@/lib/trip-utils";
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

// 旅程 on the record/edit forms. Takes one quiet line ("加入旅程") unless the
// record's date falls inside a trip or one is already picked, so trips piling
// up over the years never crowd the form. Opening it lists upcoming trips
// (tickets get bought early), then the last few that ended; older ones are
// behind 更早的旅程. Renders nothing for people with no trips.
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
  const [open, setOpen] = useState(false);
  const [showOlder, setShowOlder] = useState(false);
  if (trips.length === 0) return null;

  const effective = choice === "auto" ? (tripCovering(trips, date)?.id ?? null) : choice;
  const { current, upcoming, recent, older } = tripPickList(trips, date, effective);

  if (!open && current.length === 0) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex items-center gap-1 self-start py-1 text-sm text-muted-foreground"
      >
        <Plus className="size-3.5" />
        加入旅程
      </button>
    );
  }

  const chip = (selected: boolean) =>
    cn(
      "flex items-center gap-1 rounded-full border px-3 py-1.5 text-sm transition-colors",
      selected ? "border-primary bg-primary/10 font-medium text-primary" : "text-muted-foreground",
    );
  const pick = (id: string | null) => {
    onChoice(id);
    setOpen(false);
    setShowOlder(false);
  };
  const shown = open ? [...current, ...upcoming, ...recent, ...(showOlder ? older : [])] : current;
  const hidden = upcoming.length + recent.length + older.length;

  return (
    <div className="flex flex-col gap-1.5">
      <span className="flex items-center gap-1.5 text-sm font-medium">
        <Plane className="size-3.5 text-muted-foreground" />
        旅程
      </span>
      <div className="flex flex-wrap gap-1.5">
        {shown.map((t) => {
          const on = effective === t.id;
          const during = t.startDate <= date && date <= t.endDate;
          return (
            <button key={t.id} type="button" aria-pressed={on} onClick={() => pick(t.id)} className={chip(on)}>
              {on && <Check className="size-3.5" strokeWidth={2.5} />}
              {t.name}
              {during && <span className="text-[10px] opacity-70">旅途中</span>}
              {date < t.startDate && <span className="text-[10px] opacity-70">出發前</span>}
            </button>
          );
        })}
        <button type="button" aria-pressed={effective === null} onClick={() => pick(null)} className={chip(effective === null)}>
          不加入
        </button>
        {!open && hidden > 0 && (
          <button type="button" onClick={() => setOpen(true)} className="px-2 py-1.5 text-sm text-muted-foreground">
            其他旅程
          </button>
        )}
        {open && !showOlder && older.length > 0 && (
          <button type="button" onClick={() => setShowOlder(true)} className="px-2 py-1.5 text-sm text-muted-foreground">
            更早的旅程（{older.length}）
          </button>
        )}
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
