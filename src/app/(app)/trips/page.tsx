import Link from "next/link";
import { notFound } from "next/navigation";
import { differenceInCalendarDays, format, parseISO } from "date-fns";
import { ChevronRight, Plane } from "lucide-react";
import { requireUserId } from "@/lib/auth";
import { hasCoreAccess, isDevAdmin } from "@/lib/entitlements";
import { FREE_TRIP_LIMIT, listTripSummaries, tripDays, tripTint, TRIPS_FOR_EVERYONE } from "@/lib/trips";
import { todayInTaipeiString } from "@/lib/date";
import { PageHeader } from "@/components/page-header";
import { BearIllustration } from "@/components/bear-illustration";
import { NewTripButton } from "@/components/trips/new-trip-button";

const money = (n: number) => `NT$${Math.round(n).toLocaleString("en-US")}`;

export default async function TripsPage() {
  const userId = await requireUserId();
  if (!TRIPS_FOR_EVERYONE && !isDevAdmin(userId)) notFound();
  const [list, unlocked] = await Promise.all([listTripSummaries(userId), hasCoreAccess(userId)]);
  const today = todayInTaipeiString();
  const atFreeLimit = !unlocked && list.length >= FREE_TRIP_LIMIT;

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-4">
      <PageHeader title="旅程" back="/more" actions={<NewTripButton atFreeLimit={atFreeLimit} />} />

      {list.length === 0 ? (
        <div className="flex flex-col items-center gap-2 py-10 text-center">
          <BearIllustration name="empty" size={96} />
          <p className="font-medium">還沒有旅程</p>
          <p className="text-sm text-pretty text-muted-foreground">
            建一個旅程，旅行期間記的帳會自動加進去，之後一眼就知道這趟花了多少。
          </p>
        </div>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            共 {list.length} 趟 · {money(list.reduce((s, t) => s + t.total, 0))}
          </p>
          {list.map((t) => {
            const until = differenceInCalendarDays(parseISO(t.startDate), parseISO(today));
            const during = t.startDate <= today && today <= t.endDate;
            return (
              <Link
                key={t.id}
                href={`/trips/${t.id}`}
                className="relative flex flex-col gap-3 rounded-3xl p-5 text-[#2b2420]"
                style={{ background: tripTint(t.color) }}
              >
                {(until > 0 || during) && (
                  <span className="absolute top-4 right-4 rounded-full bg-white/80 px-2.5 py-1 text-xs font-medium text-[#2b2420]">
                    {during ? "旅途中" : `還有 ${until} 天`}
                  </span>
                )}
                <div className="flex items-center gap-3 pr-16">
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-white/85">
                    <Plane className="size-5 text-[#5b4a3f]" strokeWidth={1.75} />
                  </span>
                  <div className="flex min-w-0 flex-col">
                    <span className="truncate text-lg font-bold">{t.name}</span>
                    <span className="text-xs text-[#6f6259]">
                      {t.place ? `${t.place} · ` : ""}
                      {format(parseISO(t.startDate), "yyyy.MM.dd")} – {format(parseISO(t.endDate), "MM.dd")} · {tripDays(t)} 天
                    </span>
                  </div>
                </div>
                <div className="flex items-end justify-between">
                  <div className="flex flex-col">
                    <span className="text-xs text-[#6f6259]">旅程總花費 · 共 {t.count} 筆</span>
                    <span className="text-2xl font-bold tabular-nums">{money(t.total)}</span>
                    {t.budget !== null && t.budget > 0 && (
                      <span className="text-xs text-[#6f6259] tabular-nums">
                        預算 {money(t.budget)} ·{" "}
                        {t.total > t.budget ? `超出 ${money(t.total - t.budget)}` : `還能花 ${money(t.budget - t.total)}`}
                      </span>
                    )}
                  </div>
                  <ChevronRight className="size-5 text-[#6f6259]" />
                </div>
              </Link>
            );
          })}
          {atFreeLimit && (
            <p className="text-center text-xs text-muted-foreground">
              免費版可以建立 1 個旅程，
              <Link href="/upgrade?from=trips" className="text-primary underline-offset-2 hover:underline">
                NT$120 一次買斷
              </Link>
              後不限數量
            </p>
          )}
        </>
      )}
    </div>
  );
}
