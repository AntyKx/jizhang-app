"use client";

import { useState } from "react";
import Link from "next/link";
import { format, parseISO } from "date-fns";
import { zhTW } from "date-fns/locale";
import { ListChecks, Pencil, Plane, ReceiptText } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { CategoryIconBadge } from "@/components/category-icon";
import { getCategoryColor } from "@/components/stats/chart-colors";
import { TripFormSheet, type TripFormValues } from "@/components/trips/trip-form-sheet";
import { tripDays, tripTint } from "@/lib/trip-utils";
import { tripPhase, type TripPhase } from "@/lib/trip-splits";
import type { TripTx } from "@/lib/trips";
import { cn } from "@/lib/utils";

type Phase = "all" | TripPhase;

const money = (n: number) => `NT$${Math.round(n).toLocaleString("en-US")}`;

// What a row adds to the trip's cost: expenses as stored, income (a
// refunded booking, money paid back) taken off — same rule as the list.
const spend = (t: TripTx) => (t.type === "expense" ? t.amount : -t.amount);

export function TripDetail({
  trip,
  transactions,
  owed,
  unfiledRepayments,
  today,
}: {
  trip: TripFormValues & { id: string };
  transactions: TripTx[];
  // Friends' unsettled shares of this trip's splits, in TWD.
  owed: number;
  // Repayments for this trip's splits that aren't in it yet.
  unfiledRepayments: number;
  today: string;
}) {
  const [phase, setPhase] = useState<Phase>("all");
  const [editing, setEditing] = useState(false);
  const days = tripDays(trip);

  // 回程後 = late card charges and the like, dated after the trip; counted
  // apart so 旅途中 matches the home card. A friend's repayment counts on the
  // day of the expense it pays back, however late it came.
  const phaseOf = (t: TripTx) => tripPhase(trip, t.costDate);
  const sumPhase = (p: TripPhase) =>
    transactions.filter((t) => phaseOf(t) === p).reduce((s, t) => s + spend(t), 0);
  const before = sumPhase("before");
  const during = sumPhase("during");
  const after = sumPhase("after");
  const hasAfter = transactions.some((t) => phaseOf(t) === "after");
  const shown = transactions.filter((t) => phase === "all" || phaseOf(t) === phase);
  const shownTotal = shown.reduce((s, t) => s + spend(t), 0);
  // Days elapsed so far, for the per-day average while the trip is on.
  const daysSoFar = today < trip.startDate ? 0 : today > trip.endDate ? days : tripDays({ startDate: trip.startDate, endDate: today });

  const byCat = new Map<string, { icon: string | null; color: string; amount: number; refund: number }>();
  for (const t of shown) {
    if (t.type !== "expense") continue;
    const name = t.categoryName ?? "未分類";
    const c = byCat.get(name) ?? {
      icon: t.categoryIcon,
      color: getCategoryColor({ color: t.categoryColor, name }),
      amount: 0,
      refund: 0,
    };
    c.amount += t.amount;
    if (t.amount < 0) c.refund += -t.amount;
    byCat.set(name, c);
  }
  const cats = [...byCat.entries()].filter(([, c]) => c.amount > 0.005).sort((a, b) => b[1].amount - a[1].amount);
  const catTotal = cats.reduce((s, [, c]) => s + c.amount, 0);
  const shownIncome = shown.filter((t) => t.type === "income").reduce((s, t) => s + t.amount, 0);

  const groups: { date: string; items: TripTx[] }[] = [];
  for (const t of shown) {
    const last = groups[groups.length - 1];
    if (last && last.date === t.costDate) last.items.push(t);
    else groups.push({ date: t.costDate, items: [t] });
  }

  const dayLabel = (date: string) => {
    const base = format(parseISO(date), "M/d（EEEEE）", { locale: zhTW });
    if (date < trip.startDate) return base;
    if (date > trip.endDate) return `${base} · 回程後`;
    return `${base} · 第 ${tripDays({ startDate: trip.startDate, endDate: date })} 天`;
  };

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-4">
      <PageHeader
        title={trip.name}
        subtitle={`${trip.place ? `${trip.place} · ` : ""}${format(parseISO(trip.startDate), "yyyy/M/d")} – ${format(parseISO(trip.endDate), "M/d")} · ${days} 天`}
        back="/trips"
        actions={
          <button
            type="button"
            onClick={() => setEditing(true)}
            aria-label="編輯旅程"
            className="flex size-9 items-center justify-center rounded-xl text-muted-foreground hover:bg-muted"
          >
            <Pencil className="size-4.5" strokeWidth={1.75} />
          </button>
        }
      />

      <div className="flex flex-col gap-3 rounded-3xl p-5 text-[#2b2420]" style={{ background: tripTint(trip.color) }}>
        <span className="flex items-center gap-1.5 text-sm text-[#6f6259]">
          <Plane className="size-4" strokeWidth={1.75} />
          這趟總共花了
        </span>
        <span className="text-3xl font-bold tabular-nums">{money(before + during + after)}</span>
        <div className={cn("grid gap-2 text-sm", hasAfter ? "grid-cols-2" : "grid-cols-3")}>
          <div className="flex flex-col">
            <span className="text-xs text-[#6f6259]">出發前</span>
            <span className="font-semibold tabular-nums">{money(before)}</span>
          </div>
          <div className="flex flex-col">
            <span className="text-xs text-[#6f6259]">旅途中</span>
            <span className="font-semibold tabular-nums">{money(during)}</span>
          </div>
          {hasAfter && (
            <div className="flex flex-col">
              <span className="text-xs text-[#6f6259]">回程後</span>
              <span className="font-semibold tabular-nums">{money(after)}</span>
            </div>
          )}
          <div className="flex flex-col">
            <span className="text-xs text-[#6f6259]">旅途中每天</span>
            <span className="font-semibold tabular-nums">{daysSoFar > 0 ? money(during / daysSoFar) : "–"}</span>
          </div>
        </div>
      </div>

      {(owed >= 0.5 || unfiledRepayments > 0) && (
        <div className="flex flex-col divide-y rounded-2xl border bg-card px-4 text-sm">
          {owed >= 0.5 && (
            <Link href="/shared" className="flex items-center justify-between gap-3 py-3">
              <span className="flex flex-col">
                <span className="font-medium">朋友還沒還</span>
                <span className="text-xs text-muted-foreground">結清後會從這趟的花費扣掉</span>
              </span>
              <span className="font-semibold tabular-nums">{money(owed)}</span>
            </Link>
          )}
          {unfiledRepayments > 0 && (
            <Link href={`/trips/${trip.id}/add`} className="flex items-center justify-between gap-3 py-3">
              <span className="flex flex-col">
                <span className="font-medium">有 {unfiledRepayments} 筆分帳結算還沒算進來</span>
                <span className="text-xs text-muted-foreground">已經幫你勾好，按儲存就會算進這趟</span>
              </span>
              <span className="shrink-0 font-medium text-primary">加入</span>
            </Link>
          )}
        </div>
      )}

      {trip.budget !== null && trip.budget > 0 && <TripBudgetBar budget={trip.budget} spent={before + during + after} />}

      <div className="grid grid-cols-2 gap-2">
        <Link
          href={`/trips/${trip.id}/add`}
          className="flex h-10 items-center justify-center gap-1.5 rounded-xl border text-sm font-medium"
        >
          <ListChecks className="size-4" strokeWidth={1.75} />
          加入以前的交易
        </Link>
        <Link
          href={`/trips/${trip.id}/receipt`}
          className="flex h-10 items-center justify-center gap-1.5 rounded-xl border text-sm font-medium"
        >
          <ReceiptText className="size-4" strokeWidth={1.75} />
          旅程收據
        </Link>
      </div>

      {transactions.length === 0 ? (
        <p className="py-6 text-center text-sm text-pretty text-muted-foreground">
          這趟還沒有交易。旅行期間記的帳會自動加進來，出發前的訂票、訂房可以用上面的「加入以前的交易」。
        </p>
      ) : (
        <>
          <div className="flex h-9 items-center gap-1 rounded-lg bg-muted p-1">
            {(
              [
                ["all", "全部"],
                ["before", "出發前"],
                ["during", "旅途中"],
                ...(hasAfter ? ([["after", "回程後"]] as const) : []),
              ] as const
            ).map(([k, l]) => (
              <button
                key={k}
                type="button"
                onClick={() => setPhase(k)}
                className={cn(
                  "flex h-full flex-1 items-center justify-center rounded-md text-sm font-medium transition-colors",
                  phase === k ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground",
                )}
              >
                {l}
              </button>
            ))}
          </div>

          {cats.length > 0 && (
            <div className="flex flex-col gap-2.5 rounded-2xl border bg-card p-4">
              <div className="flex items-baseline justify-between">
                <span className="font-semibold">分類</span>
                <span className="text-sm text-muted-foreground tabular-nums">{money(shownTotal)}</span>
              </div>
              {cats.map(([name, c]) => (
                <div key={name} className="flex flex-col gap-1">
                  <div className="flex justify-between text-sm">
                    <span>
                      {name} <span className="text-muted-foreground">{Math.round((c.amount / catTotal) * 100)}%</span>
                    </span>
                    <span className="tabular-nums">{money(c.amount)}</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full" style={{ width: `${(c.amount / catTotal) * 100}%`, background: c.color }} />
                  </div>
                  {c.refund > 0 && <span className="text-xs text-income">已扣掉退款、朋友還的錢 {money(c.refund)}</span>}
                </div>
              ))}
              {shownIncome > 0 && (
                <div className="flex justify-between border-t pt-2 text-sm text-income">
                  <span>退款、收回的錢</span>
                  <span className="tabular-nums">−{money(shownIncome)}</span>
                </div>
              )}
            </div>
          )}

          {groups.map((g) => (
            <div key={g.date} className="flex flex-col gap-1">
              <span className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
                {dayLabel(g.date)}
                {g.date < trip.startDate && <span className="rounded-full bg-muted px-2 py-0.5 text-[10px]">出發前</span>}
              </span>
              <div className="flex flex-col divide-y rounded-2xl border bg-card px-3">
                {g.items.map((t) => {
                  const refund = t.type === "expense" && t.amount < 0;
                  const inflow = t.type === "income" || refund;
                  return (
                    <div key={t.id} className="flex items-center gap-3 py-2.5">
                      <CategoryIconBadge
                        icon={t.categoryIcon}
                        color={getCategoryColor({ color: t.categoryColor, name: t.categoryName ?? "未分類" })}
                        className="size-9"
                        iconClassName="size-4.5"
                      />
                      <div className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate text-sm font-medium">{t.merchant || t.note || t.categoryName || "（無備註）"}</span>
                        <span className="truncate text-xs text-muted-foreground">
                          {[t.categoryName, t.accountName, t.isRepayment && `${format(parseISO(t.occurredAt), "M/d")} 結清`].filter(Boolean).join(" · ")}
                        </span>
                      </div>
                      <div className="flex flex-col items-end">
                        <span className={cn("text-sm font-semibold tabular-nums", inflow && "text-income")}>
                          {inflow ? "+" : "−"}
                          {money(Math.abs(t.amount))}
                        </span>
                        {refund && <span className="text-[10px] font-medium text-income">{t.isRepayment ? "朋友還的" : "退款"}</span>}
                        {t.type === "income" && <span className="text-[10px] text-muted-foreground">從這趟扣掉</span>}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
          <p className="text-center text-xs text-muted-foreground">要修改某一筆，到「所有交易」點那一筆就可以改，也能換旅程</p>
        </>
      )}

      <TripFormSheet key={`${trip.name}|${trip.startDate}|${trip.endDate}|${trip.color}|${trip.place}|${trip.budget}`} open={editing} onOpenChange={setEditing} trip={trip} />
    </div>
  );
}

// 預算 progress for the whole trip (出發前 included).
export function TripBudgetBar({ budget, spent, compact = false }: { budget: number; spent: number; compact?: boolean }) {
  const left = budget - spent;
  const pct = Math.min(100, Math.max(0, (spent / budget) * 100));
  const over = left < 0;
  return (
    <div className={cn("flex flex-col gap-1.5", !compact && "rounded-2xl border bg-card p-4")}>
      <div className="flex items-baseline justify-between text-sm">
        <span className={cn(compact ? "text-xs text-muted-foreground" : "font-semibold")}>
          預算 {money(budget)}
        </span>
        <span className={cn("tabular-nums", compact ? "text-xs" : "text-sm font-medium", over ? "text-destructive" : "text-income")}>
          {over ? `超出 ${money(-left)}` : `還能花 ${money(left)}`}
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-muted">
        <div className={cn("h-full rounded-full", over ? "bg-destructive" : "bg-primary")} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
