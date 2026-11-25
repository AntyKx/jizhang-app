import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { trips } from "@/db/schema";
import { isDevAdmin } from "@/lib/entitlements";
import { listTripsLite, tripCovering, TRIPS_FOR_EVERYONE } from "@/lib/trips";

// Which trip a created/edited transaction is filed under.
// - an id: kept only if it is one of this user's own trips (the actions are
//   client-callable, so a foreign id is dropped, not trusted);
// - null: explicitly not part of any trip;
// - undefined: whichever trip covers `date` — so one-sentence/voice/receipt
//   records made during a trip land in it without a field to fill.
export async function resolveTripId(userId: string, tripId: string | null | undefined, date: string) {
  if (tripId === null) return null;
  // Feature still dev-only: nobody else has trips, so skip the lookup.
  if (!TRIPS_FOR_EVERYONE && !isDevAdmin(userId)) return null;
  if (tripId === undefined) return tripCovering(await listTripsLite(userId), date)?.id ?? null;
  const [own] = await db
    .select({ id: trips.id })
    .from(trips)
    .where(and(eq(trips.id, tripId), eq(trips.userId, userId)));
  return own?.id ?? null;
}
