"use client";

import { createContext, useContext } from "react";
import type { TripLite } from "@/lib/trip-utils";

// The user's trips, resolved once by the (app) layout, so the record form,
// the edit dialog and transaction rows can show/pick a trip without every
// list threading a prop through. Empty while the feature is off for them.
const TripsContext = createContext<TripLite[]>([]);

export function TripsProvider({ trips, children }: { trips: TripLite[]; children: React.ReactNode }) {
  return <TripsContext.Provider value={trips}>{children}</TripsContext.Provider>;
}

export function useTrips(): TripLite[] {
  return useContext(TripsContext);
}
