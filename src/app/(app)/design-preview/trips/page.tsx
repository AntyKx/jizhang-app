import { notFound } from "next/navigation";
import { requireUserId } from "@/lib/auth";
import { isDevAdmin } from "@/lib/entitlements";
import { TripsPreview } from "@/components/design-preview/trips-preview";

// PREVIEW ONLY — dev account, reached by URL; made-up data.
export default async function TripsPreviewPage() {
  const userId = await requireUserId();
  if (!isDevAdmin(userId)) notFound();
  return <TripsPreview />;
}
