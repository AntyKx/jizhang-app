import { Suspense } from "react";
import { requireUserId } from "@/lib/auth";
import { hasCoreAccess, isDevAdmin } from "@/lib/entitlements";
import { getQuickAddContext } from "@/lib/quick-add-context";
import { getOnboardingState } from "@/lib/onboarding";
import { QuickAddSection } from "@/components/record/quick-add-section";
import { HomeSummarySection } from "@/components/record/home-summary-section";
import { DueSubscriptionsSection } from "@/components/record/due-subscriptions-section";
import { TrialReminderSection } from "@/components/record/trial-reminder-section";
import { MonthlyReportSection } from "@/components/record/monthly-report-section";
import { TodayTransactionsSection } from "@/components/record/today-transactions-section";
import { TripTodaySection } from "@/components/trips/trip-today-section";
import { Reveal } from "@/components/motion/reveal";
import { Skeleton } from "@/components/ui/skeleton";

// Each section below is its own Suspense island rather than one big
// Promise.all blocking the whole page — see docs/changelog for the
// discussion. QuickAddSection is the one exception: its data
// (categories/accounts/frequentSplitNames) is already resolved by
// (app)/layout.tsx before this page starts rendering (getQuickAddContext
// is wrapped in React's cache(), so this call is a free re-read, not a
// second DB round trip), so it renders synchronously instead of behind its
// own boundary — it's the part of the home page a user opens it to
// actually use, and was never the slow part to begin with.
export default async function RecordPage({
  searchParams,
}: {
  searchParams: Promise<{ previewReport?: string; previewTip?: string }>;
}) {
  const userId = await requireUserId();
  // Admin-only: ?previewReport=1 (or =locked / =trial) shows the home report
  // card outside its normal window, for checking it before it goes out.
  // ?previewTip=voice likewise shows the 「語音記帳修好了」 tip on any device.
  const { previewReport, previewTip } = await searchParams;
  const previewVoiceFixedTip = previewTip === "voice" && isDevAdmin(userId);
  const reportPreview =
    previewReport && isDevAdmin(userId)
      ? previewReport === "locked" || previewReport === "trial"
        ? previewReport
        : "unlocked"
      : undefined;
  const [quickAddContext, unlocked, onboarding] = await Promise.all([
    getQuickAddContext(userId),
    hasCoreAccess(userId),
    getOnboardingState(userId),
  ]);

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-6">
      <Suspense fallback={<Skeleton className="-mx-4 -mt-6 h-52 rounded-b-[28px]" />}>
        <Reveal>
          <HomeSummarySection userId={userId} />
        </Reveal>
      </Suspense>

      {/* No skeleton reserved here — this card is null most of the time
          (no subscriptions due today), so a placeholder that usually just
          collapses to nothing would cause more layout jitter than it
          prevents. Reveal now lives inside DueSubscriptionsSection itself
          (only rendered when there's actually something due) rather than
          wrapping it here — a Reveal wrapping a null child still renders an
          empty div, which the surrounding flex gap-6 still puts a full gap
          on both sides of, showing up as a large dead gap between the
          banner and the AI quick-add row whenever nothing's due. */}
      <Suspense fallback={null}>
        <TrialReminderSection userId={userId} />
      </Suspense>

      <Suspense fallback={null}>
        <MonthlyReportSection userId={userId} preview={reportPreview} />
      </Suspense>

      <Suspense fallback={null}>
        <DueSubscriptionsSection userId={userId} />
      </Suspense>

      <Suspense fallback={null}>
        <TripTodaySection userId={userId} />
      </Suspense>

      <Reveal>
        <QuickAddSection
          categories={quickAddContext.categories}
          accounts={quickAddContext.accounts}
          transferAccounts={quickAddContext.transferAccounts}
          frequentSplitNames={quickAddContext.frequentSplitNames}
          sharedLocked={!unlocked}
          showAiTip={onboarding.neverUsedAi}
          showVoiceFixedTip={onboarding.neverUsedVoice}
          previewVoiceFixedTip={previewVoiceFixedTip}
        />
      </Reveal>

      <Suspense
        fallback={
          <div className="flex flex-col gap-2">
            <Skeleton className="h-5 w-28" />
            <div className="flex flex-col divide-y">
              <Skeleton className="h-16 w-full rounded-none" />
              <Skeleton className="h-16 w-full rounded-none" />
            </div>
          </div>
        }
      >
        <Reveal>
          <TodayTransactionsSection
            userId={userId}
            categories={quickAddContext.categories}
            accounts={quickAddContext.accounts}
            frequentSplitNames={quickAddContext.frequentSplitNames}
          />
        </Reveal>
      </Suspense>
    </div>
  );
}
