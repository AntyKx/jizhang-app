import { notFound, redirect } from "next/navigation";
import { format } from "date-fns";
import { requireUserId } from "@/lib/auth";
import { hasCoreAccess, isDevAdmin } from "@/lib/entitlements";
import { getTodayInTaipei } from "@/lib/date";
import { getTrip, TRIPS_FOR_EVERYONE } from "@/lib/trips";
import { PageHeader } from "@/components/page-header";
import { ReceiptViewer } from "@/components/receipt/receipt-viewer";

// 旅程收據: the whole trip as one receipt picture. Locked users see a sample
// (same rule as /receipt).
export default async function TripReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const userId = await requireUserId();
  if (!TRIPS_FOR_EVERYONE && !isDevAdmin(userId)) notFound();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const trip = await getTrip(userId, id);
  if (!trip) redirect("/trips");
  const locked = !(await hasCoreAccess(userId));

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-4">
      <PageHeader title="旅程收據" subtitle={trip.name} back={`/trips/${trip.id}`} />
      <ReceiptViewer
        today={format(getTodayInTaipei(), "yyyy-MM-dd")}
        locked={locked}
        trip={{ id: trip.id, name: trip.name, startDate: trip.startDate }}
      />
    </div>
  );
}
