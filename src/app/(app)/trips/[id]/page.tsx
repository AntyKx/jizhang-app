import { notFound, redirect } from "next/navigation";
import { requireUserId } from "@/lib/auth";
import { isDevAdmin } from "@/lib/entitlements";
import { getTrip, getTripTransactions, TRIPS_FOR_EVERYONE } from "@/lib/trips";
import { todayInTaipeiString } from "@/lib/date";
import { TripDetail } from "@/components/trips/trip-detail";

export default async function TripPage({ params }: { params: Promise<{ id: string }> }) {
  const userId = await requireUserId();
  if (!TRIPS_FOR_EVERYONE && !isDevAdmin(userId)) notFound();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const trip = await getTrip(userId, id);
  // Just deleted (this page re-renders before the sheet moves on) or a
  // stale link: back to the list rather than a 404.
  if (!trip) redirect("/trips");
  const txs = await getTripTransactions(userId, id);

  return (
    <TripDetail
      trip={{
        id: trip.id,
        name: trip.name,
        place: trip.place,
        startDate: trip.startDate,
        endDate: trip.endDate,
        color: trip.color,
        budget: trip.budget === null ? null : Number(trip.budget),
      }}
      transactions={txs}
      today={todayInTaipeiString()}
    />
  );
}
