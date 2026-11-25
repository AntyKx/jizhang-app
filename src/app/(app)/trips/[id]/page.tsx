import { notFound } from "next/navigation";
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
  if (!trip) notFound();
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
      }}
      transactions={txs}
      today={todayInTaipeiString()}
    />
  );
}
