import { eq } from "drizzle-orm";
import { db } from "@/db";
import { userSettings } from "@/db/schema";
import { requireUserId } from "@/lib/auth";
import { isDevAdmin, isTrialActive, trialDaysRemaining } from "@/lib/entitlements";
import { RECEIPT_FOR_EVERYONE } from "@/lib/receipt";
import { TRIPS_FOR_EVERYONE } from "@/lib/trips";
import { Button, buttonVariants } from "@/components/ui/button";
import { CoreUnlockCta } from "@/components/upgrade/core-unlock-cta";
import { cn } from "@/lib/utils";
import { Check, Mic, Minus, Palette, Receipt, TrendingUp, Wallet } from "lucide-react";
import { createAllInOneCheckoutSession, createBillingPortalSession } from "./actions";
import { TRIAL_DAYS } from "@/lib/trial";
import { PageHeader } from "@/components/page-header";

const featureFromLabel: Record<string, string> = {
  "stats-advanced": "進階統計",
  "stats-budgets-goals": "預算與目標統計",
  "data-export": "資料匯出",
  shared: "新增分帳",
  accounts: "多個帳戶",
  "monthly-report": "小熊月報分析",
  receipt: "收支收據",
  trips: "建立更多旅程",
  themes: "主題配色",
};

// The things the unlock changes day to day — shown above the
// comparison table, which stays as the full reference.
const highlights = [
  { icon: Wallet, title: "帳戶分開記", body: "現金、銀行、信用卡各自算餘額，淨資產一眼看清" },
  { icon: TrendingUp, title: "看懂長期變化", body: "趨勢、儲蓄率、預算目標統計，每月還有小熊月報幫你分析" },
  { icon: Mic, title: "一句話記帳更夠用", body: "打字、用說的每月 120 次，拍收據每月 30 張" },
  { icon: Palette, title: "6 款小熊主題", body: "整個 App 換配色，首頁小熊也跟著換裝" },
  { icon: Receipt, title: "收支收據", body: "每月、每年的收支整理成一張圖，存到相簿或分享" },
];

// What the free tier vs the NT$120 unlock actually gets — keep in sync with
// the real gates: src/lib/entitlements.ts (AI quotas), accounts/actions.ts
// (account limit), shared/actions.ts + transactions/actions.ts (split
// creation), the requireCoreAccess pages, and lib/backup-snapshots.ts.
const comparisonRows: { label: string; free: string | boolean; unlocked: string | boolean }[] = [
  { label: "記帳、日曆、預算、目標", free: true, unlocked: true },
  { label: "統計總覽、日常分析", free: true, unlocked: true },
  { label: "帳戶數量", free: "1 個", unlocked: "不限" },
  { label: "進階統計、預算目標統計", free: false, unlocked: true },
  { label: "新增／編輯分帳", free: "僅查看結清", unlocked: true },
  { label: "每月小熊月報（AI 分析）", free: "只看數字", unlocked: true },
  { label: "匯出 CSV／Excel／月報", free: false, unlocked: true },
  // Gate: /receipt (sample only when locked) + /api/export/receipt.
  { label: "收支收據（月／年存成圖片）", free: "只看範例", unlocked: true },
  // Gate: FREE_TRIP_LIMIT in lib/trips.ts, enforced by trips/actions.ts createTrip.
  { label: "旅程記帳", free: "1 個旅程", unlocked: "不限" },
  { label: "一句話記帳（文字／語音）", free: "每月 20 次", unlocked: "每月 120 次" },
  { label: "收據辨識", free: "每月 5 張", unlocked: "每月 30 張" },
  { label: "雲端備份還原", free: "近 7 天", unlocked: "近 30 天" },
  // Gate: useCoreUnlocked in components/theme-palette.tsx (client-only, per device).
  { label: "主題配色（6 款小熊主題）", free: "預設焦糖", unlocked: true },
];

function ComparisonCell({ value }: { value: string | boolean }) {
  if (value === true) return <Check className="mx-auto size-4 text-income" strokeWidth={2.5} aria-label="有" />;
  if (value === false) return <Minus className="mx-auto size-4 text-muted-foreground/60" strokeWidth={2} aria-label="無" />;
  return <span>{value}</span>;
}

export default async function UpgradePage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; status?: string }>;
}) {
  const userId = await requireUserId();
  const { from, status } = await searchParams;
  // 收支收據 is still dev-account-only; don't advertise it to everyone yet.
  const showReceipt = RECEIPT_FOR_EVERYONE || isDevAdmin(userId);
  const visibleHighlights = highlights.filter((h) => showReceipt || h.title !== "收支收據");
  const showTrips = TRIPS_FOR_EVERYONE || isDevAdmin(userId);
  const visibleRows = comparisonRows.filter(
    (r) => (showReceipt || !r.label.startsWith("收支收據")) && (showTrips || r.label !== "旅程記帳"),
  );

  const [settings] = await db
    .select({
      hasPurchasedCore: userSettings.hasPurchasedCore,
      aiSubscriptionStatus: userSettings.aiSubscriptionStatus,
      aiSubscriptionPlatform: userSettings.aiSubscriptionPlatform,
      trialEndsAt: userSettings.trialEndsAt,
    })
    .from(userSettings)
    .where(eq(userSettings.userId, userId));

  const unlocked = settings?.hasPurchasedCore ?? false;
  const trialEndsAt = settings?.trialEndsAt ?? null;
  const trialActive = !unlocked && isTrialActive(trialEndsAt);
  const trialDaysLeft = trialDaysRemaining(trialEndsAt);
  const isSubscribed = settings?.aiSubscriptionStatus === "active";
  // Null covers every row predating this column — those subscribers all
  // have a real stripeCustomerId, so treat null the same as "stripe".
  const aiSubscriptionPlatform = settings?.aiSubscriptionPlatform ?? "stripe";

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-6">
      <PageHeader title="升級" back="history" />

      {status === "success" && (
        <div className="rounded-2xl border border-income/50 bg-income/10 p-4 text-sm text-income">
          付款成功！若功能還沒立即解鎖，重新整理頁面看看。
        </div>
      )}
      {from && featureFromLabel[from] && (
        <div className="rounded-2xl bg-muted/40 p-4 text-sm text-muted-foreground">
          「{featureFromLabel[from]}」需要解鎖。一次付 NT$120，之後就一直能用。
        </div>
      )}

      <div className="flex flex-col divide-y">
        <section className="flex flex-col gap-3 py-4 first:pt-0">
          <h2 className="text-sm font-semibold text-muted-foreground">全部解鎖</h2>
          <p className="flex items-baseline gap-2">
            <span className="text-2xl font-semibold tabular-nums">NT$120</span>
            <span className="text-sm text-muted-foreground">一次買斷，永久解鎖全部功能</span>
          </p>
          <div className="flex flex-wrap gap-1.5">
            {["沒有月費", "不會自動續訂", "換手機可恢復購買"].map((t) => (
              <span key={t} className="flex items-center gap-1 rounded-full bg-income/10 px-2.5 py-1 text-xs font-medium text-income">
                <Check className="size-3" strokeWidth={3} />
                {t}
              </span>
            ))}
          </div>
          <ul className="flex flex-col gap-2">
            {visibleHighlights.map(({ icon: Icon, title, body }) => (
              <li key={title} className="flex gap-3 rounded-xl bg-muted/40 p-3">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                  <Icon className="size-4" />
                </span>
                <span className="flex flex-col gap-0.5">
                  <span className="text-sm font-medium">{title}</span>
                  <span className="text-xs text-pretty text-muted-foreground">{body}</span>
                </span>
              </li>
            ))}
          </ul>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-xs text-muted-foreground">
                <th className="py-2 text-left font-normal">功能</th>
                <th className="w-20 py-2 text-center font-normal">免費</th>
                <th className="w-20 py-2 text-center font-semibold text-foreground">解鎖</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {visibleRows.map((row) => (
                <tr key={row.label}>
                  <td className="py-2 pr-2 text-pretty">{row.label}</td>
                  <td className="whitespace-nowrap py-2 text-center text-xs text-muted-foreground tabular-nums">
                    <ComparisonCell value={row.free} />
                  </td>
                  <td className="whitespace-nowrap py-2 text-center text-xs font-medium tabular-nums">
                    <ComparisonCell value={row.unlocked} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-xs text-muted-foreground">
            新帳號有 {TRIAL_DAYS} 天全功能試用。
            <br />
            試用結束後，已記錄的資料都會保留。
          </p>
          {unlocked ? (
            <div className="rounded-lg bg-muted px-3 py-2 text-center text-sm font-medium text-muted-foreground">
              已解鎖
            </div>
          ) : (
            <>
              {trialActive && (
                <div className="rounded-lg bg-warning/10 px-3 py-2 text-center text-sm font-medium text-warning">
                  試用中，還剩 {trialDaysLeft} 天
                </div>
              )}
              <CoreUnlockCta purchaseCoreAction={createAllInOneCheckoutSession} />
            </>
          )}
        </section>

        {/* Only ever shown to someone who already has a real recurring AI
            subscription from before this pricing change — new purchases no
            longer offer a standalone AI subscription at all, so this
            section can't appear for a first-time buyer. */}
        {isSubscribed && (
          <section className="flex flex-col gap-3 py-4">
            <h2 className="text-sm font-semibold text-muted-foreground">AI 訂閱</h2>
            <p className="text-sm text-muted-foreground">每月訂閱，解鎖一句話記帳與收據辨識的高額度使用。</p>
            <p className="text-2xl font-semibold tabular-nums">
              NT$30<span className="text-sm font-normal text-muted-foreground">/月</span>
            </p>
            {aiSubscriptionPlatform === "app_store" ? (
              <a
                href="itms-apps://apps.apple.com/account/subscriptions"
                className={cn(buttonVariants({ variant: "outline" }), "w-full")}
              >
                前往 App Store 管理訂閱
              </a>
            ) : aiSubscriptionPlatform === "play_store" ? (
              <a
                href="https://play.google.com/store/account/subscriptions"
                className={cn(buttonVariants({ variant: "outline" }), "w-full")}
              >
                前往 Google Play 管理訂閱
              </a>
            ) : (
              <form action={createBillingPortalSession}>
                <Button type="submit" variant="outline" className="w-full">
                  管理訂閱
                </Button>
              </form>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
