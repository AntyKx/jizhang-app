import { notFound } from "next/navigation";
import { format } from "date-fns";
import { requireUserId } from "@/lib/auth";
import { isDevAdmin, requireCoreAccess } from "@/lib/entitlements";
import { getTodayInTaipei } from "@/lib/date";
import { RECEIPT_FOR_EVERYONE } from "@/lib/receipt";
import { PageHeader } from "@/components/page-header";
import { ReceiptViewer } from "@/components/receipt/receipt-viewer";

export default async function ReceiptPage() {
  const userId = await requireUserId();
  if (!RECEIPT_FOR_EVERYONE && !isDevAdmin(userId)) notFound();
  await requireCoreAccess(userId, "receipt");

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-4">
      <PageHeader title="收支收據" back="/data-export" />
      <ReceiptViewer today={format(getTodayInTaipei(), "yyyy-MM-dd")} />
    </div>
  );
}
