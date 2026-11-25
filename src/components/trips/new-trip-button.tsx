"use client";

import { useState } from "react";
import Link from "next/link";
import { Lock, Plus } from "lucide-react";
import { TripFormSheet } from "@/components/trips/trip-form-sheet";

// Opens the new-trip sheet — or, once a free account has used its one
// trip, goes to /upgrade instead (createTrip enforces the same limit).
export function NewTripButton({ atFreeLimit }: { atFreeLimit: boolean }) {
  const [open, setOpen] = useState(false);
  const cls = "flex items-center gap-1 rounded-full bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground";
  if (atFreeLimit) {
    return (
      <Link href="/upgrade?from=trips" className={cls}>
        <Lock className="size-3.5" />
        新增旅程
      </Link>
    );
  }
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={cls}>
        <Plus className="size-4" />
        新增旅程
      </button>
      {open && <TripFormSheet open={open} onOpenChange={setOpen} />}
    </>
  );
}
