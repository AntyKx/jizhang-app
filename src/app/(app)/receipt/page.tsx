import { notFound } from "next/navigation";
import { format } from "date-fns";
import { requireUserId } from "@/lib/auth";
import { hasCoreAccess, isDevAdmin } from "@/lib/entitlements";
import { getTodayInTaipei } from "@/lib/date";
import { RECEIPT_FOR_EVERYONE } from "@/lib/receipt";
import { PageHeader } from "@/components/page-header";
import { ReceiptViewer } from "@/components/receipt/receipt-viewer";

// Locked users get a sample receipt plus the unlock card instead of a
// redirect, so they can see what it looks like. ?previewLocked=1 shows that
// view to the dev account.
export default async function ReceiptPage({ searchParams }: { searchParams: Promise<{ previewLocked?: string }> }) {
  const userId = await requireUserId();
  const dev = isDevAdmin(userId);
  if (!RECEIPT_FOR_EVERYONE && !dev) notFound();
  const { previewLocked } = await searchParams;
  const locked = !(await hasCoreAccess(userId)) || (dev && previewLocked === "1");

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-4">
      <PageHeader title="收支收據" back="/more" />
      <ReceiptViewer today={format(getTodayInTaipei(), "yyyy-MM-dd")} locked={locked} />
    </div>
  );
}
