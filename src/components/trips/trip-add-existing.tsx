"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { format, parseISO } from "date-fns";
import { zhTW } from "date-fns/locale";
import { CalendarDays, Check } from "lucide-react";
import { toast } from "sonner";
import { setTripTransactions } from "@/app/(app)/trips/actions";
import { CategoryIconBadge } from "@/components/category-icon";
import { getCategoryColor } from "@/components/stats/chart-colors";
import { TripTag } from "@/components/trips/trip-field";
import { isFail } from "@/lib/action-result";
import { cn } from "@/lib/utils";

type Row = {
  id: string;
  type: "income" | "expense";
  amount: number;
  occurredAt: string;
  merchant: string | null;
  note: string | null;
  tripId: string | null;
  categoryName: string | null;
  categoryIcon: string | null;
  categoryColor: string | null;
  accountName: string;
};

const money = (n: number) => `NT$${Math.round(Math.abs(n)).toLocaleString("en-US")}`;

// Tick the records that belong to this trip. Already in it: ticked. Not in
// any trip and dated inside the trip: ticked for you. Everything else
// (earlier bookings, records in another trip) is left for the user.
export function TripAddExisting({
  trip,
  rows,
  range,
}: {
  trip: { id: string; name: string; startDate: string; endDate: string };
  rows: Row[];
  range: { from: string; to: string };
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [picked, setPicked] = useState(
    () =>
      new Set(
        rows
          .filter((r) => r.tripId === trip.id || (!r.tripId && r.occurredAt >= trip.startDate && r.occurredAt <= trip.endDate))
          .map((r) => r.id),
      ),
  );
  const [onlyTrip, setOnlyTrip] = useState(false);
  const shown = useMemo(
    () => (onlyTrip ? rows.filter((r) => r.occurredAt >= trip.startDate && r.occurredAt <= trip.endDate) : rows),
    [onlyTrip, rows, trip.startDate, trip.endDate],
  );

  const toggle = (id: string) =>
    setPicked((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  function save() {
    startTransition(async () => {
      const result = await setTripTransactions(
        trip.id,
        rows.map((r) => r.id),
        [...picked],
      );
      if (isFail(result)) {
        toast.error(result.error);
        return;
      }
      toast.success(`「${trip.name}」現在有 ${picked.size} 筆`);
      router.push(`/trips/${trip.id}`);
    });
  }

  const groups: { date: string; items: Row[] }[] = [];
  for (const r of shown) {
    const last = groups[groups.length - 1];
    if (last && last.date === r.occurredAt) last.items.push(r);
    else groups.push({ date: r.occurredAt, items: [r] });
  }

  return (
    <div className="flex flex-col gap-3 pb-20">
      <p className="text-sm text-pretty text-muted-foreground">
        旅行日期內的交易已經先幫你勾好；出發前買的票、訂的房，自己勾進來就會算在「出發前」。
      </p>
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <CalendarDays className="size-3.5" />
          {format(parseISO(range.from), "yyyy/M/d")} – {format(parseISO(range.to), "M/d")}
        </span>
        <button
          type="button"
          onClick={() => setOnlyTrip((v) => !v)}
          className={cn("rounded-full border px-2.5 py-1", onlyTrip && "border-primary text-primary")}
        >
          只看旅行期間
        </button>
      </div>

      {groups.length === 0 && <p className="py-8 text-center text-sm text-muted-foreground">這段期間沒有交易</p>}

      {groups.map((g) => (
        <div key={g.date} className="flex flex-col gap-1">
          <span className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
            {format(parseISO(g.date), "M/d（EEEEE）", { locale: zhTW })}
            {g.date >= trip.startDate && g.date <= trip.endDate && (
              <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] text-primary">旅行期間</span>
            )}
          </span>
          <div className="flex flex-col divide-y rounded-2xl border bg-card px-3">
            {g.items.map((r) => {
              const on = picked.has(r.id);
              const inflow = r.type === "income" || r.amount < 0;
              return (
                <button key={r.id} type="button" onClick={() => toggle(r.id)} className="flex items-center gap-3 py-2.5 text-left">
                  <span
                    className={cn(
                      "flex size-5 shrink-0 items-center justify-center rounded-md border",
                      on ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground/40",
                    )}
                  >
                    {on && <Check className="size-3.5" strokeWidth={3} />}
                  </span>
                  <CategoryIconBadge
                    icon={r.categoryIcon}
                    color={getCategoryColor({ color: r.categoryColor, name: r.categoryName ?? "未分類" })}
                    className="size-8"
                    iconClassName="size-4"
                  />
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-sm font-medium">{r.merchant || r.note || r.categoryName || "（無備註）"}</span>
                    <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                      <span className="truncate">{[r.categoryName, r.accountName].filter(Boolean).join(" · ")}</span>
                      {r.tripId !== trip.id && <TripTag tripId={r.tripId} />}
                    </span>
                  </div>
                  <span className={cn("text-sm font-semibold tabular-nums", inflow && "text-income")}>
                    {inflow ? "+" : "−"}
                    {money(r.amount)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ))}

      <div className="fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-20 flex justify-center px-4">
        <button
          type="button"
          disabled={pending}
          onClick={save}
          className="h-11 w-full max-w-md rounded-xl bg-primary text-sm font-medium text-primary-foreground shadow-lg disabled:opacity-60"
        >
          儲存（這趟共 {picked.size} 筆）
        </button>
      </div>
    </div>
  );
}
