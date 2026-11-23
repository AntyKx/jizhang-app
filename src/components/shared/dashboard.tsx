"use client";

import { useState } from "react";
import Link from "next/link";
import { Lock } from "lucide-react";
import { useCoreUnlocked } from "@/components/core-access-context";
import { computeNetBalance } from "@/lib/shared-balance";
import type { SharedMonthlyPoint } from "@/lib/shared-trend";
import type { FlatSplitItem } from "@/lib/shared-expenses";
import { BalanceCard } from "@/components/shared/balance-card";
import { SharedQuickAddFlow } from "@/components/shared/quick-add-flow";
import { DateRangeFilter } from "@/components/shared/date-range-filter";
import { SplitEventCard } from "@/components/shared/split-event-card";
import { PersonGroupCard } from "@/components/shared/person-group-card";
import { SharedMonthlyTrendChart } from "@/components/shared/monthly-trend-chart";
import { SettledSection } from "@/components/shared/settled-section";
import { formatDateInTaipei, todayInTaipeiString } from "@/lib/date";
import { BearIllustration } from "@/components/bear-illustration";
import type { AccountType } from "@/lib/account-type";
import { cn } from "@/lib/utils";
import { GuideHelpLink } from "@/components/guide/guide-help-link";
import { PageHeader } from "@/components/page-header";

type Category = { id: string; name: string; icon: string | null; color: string | null };
type Account = { id: string; name: string; type: AccountType; isDefault?: boolean };
type ViewMode = "event" | "person";

export function SharedLedgerDashboard({
  items,
  categories,
  accounts,
  dateFrom,
  dateTo,
  monthlyTrend,
}: {
  items: FlatSplitItem[];
  categories: Category[];
  accounts: Account[];
  dateFrom?: string;
  dateTo?: string;
  monthlyTrend: SharedMonthlyPoint[];
}) {
  const unlocked = useCoreUnlocked();
  const [viewMode, setViewMode] = useState<ViewMode>("event");

  const unsettled = items.filter((i) => !i.isSettled);
  const netBalance = computeNetBalance(unsettled);
  const owedToMe = unsettled.filter((i) => !i.iOwe).reduce((sum, i) => sum + Number(i.amount), 0);
  const iOweTotal = unsettled.filter((i) => i.iOwe).reduce((sum, i) => sum + Number(i.amount), 0);
  const isFiltered = Boolean(dateFrom || dateTo);
  const frequentSplitNames = [...new Set(items.map((i) => i.name))].slice(0, 8);

  // 依事件 view (default) — one card per split-expense event (a bill), every
  // participant of that bill shown together regardless of settled status.
  const byExpenseId = new Map<string, FlatSplitItem[]>();
  for (const item of items) {
    const list = byExpenseId.get(item.sharedExpenseId) ?? [];
    list.push(item);
    byExpenseId.set(item.sharedExpenseId, list);
  }
  const eventGroups = [...byExpenseId.values()];
  const latestSettledAt = (group: FlatSplitItem[]) =>
    group.reduce((max, i) => ((i.settledAt ?? "") > max ? (i.settledAt ?? "") : max), "");
  const pendingEvents = eventGroups.filter((g) => g.some((i) => !i.isSettled));
  const doneEvents = eventGroups.filter((g) => g.every((i) => i.isSettled));
  const today = todayInTaipeiString();
  const settledToday = (group: FlatSplitItem[]) => {
    const latest = latestSettledAt(group);
    return latest !== "" && formatDateInTaipei(latest) === today;
  };
  const doneEventsToday = doneEvents.filter(settledToday);
  const doneEventsOlder = doneEvents.filter((g) => !settledToday(g));

  // 依對象 view — for a long-running fixed counterparty (e.g. a couple
  // settling monthly), grouping by person and netting across every one of
  // their unsettled events is what makes bulk-settling dozens/hundreds of
  // small IOUs practical. Includes settled items too: each person card keeps
  // a 結清紀錄 of what every past settlement covered — this view used to be
  // unsettled-only, so a person simply vanished once settled, with no way to
  // look back at what was paid.
  const byName = new Map<string, FlatSplitItem[]>();
  for (const item of items) {
    const list = byName.get(item.name) ?? [];
    list.push(item);
    byName.set(item.name, list);
  }
  const unsettledCount = (group: FlatSplitItem[]) => group.filter((i) => !i.isSettled).length;
  const pendingPeople = [...byName.entries()]
    .filter(([, group]) => unsettledCount(group) > 0)
    .sort((a, b) => unsettledCount(b[1]) - unsettledCount(a[1]));
  const settledPeople = [...byName.entries()]
    .filter(([, group]) => unsettledCount(group) === 0)
    .sort((a, b) => latestSettledAt(b[1]).localeCompare(latestSettledAt(a[1])));
  const settledPeopleToday = settledPeople.filter(([, g]) => settledToday(g));
  const settledPeopleOlder = settledPeople.filter(([, g]) => !settledToday(g));

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="分帳" back="/more" titleAddon={<GuideHelpLink section="split" label="分帳" />} />

      <DateRangeFilter from={dateFrom} to={dateTo} />

      <BalanceCard
        netBalance={netBalance}
        owedToMe={owedToMe}
        iOweTotal={iOweTotal}
        hasUnsettled={unsettled.length > 0}
        dateFrom={dateFrom}
        dateTo={dateTo}
      />

      {unlocked ? (
        <SharedQuickAddFlow categories={categories} frequentSplitNames={frequentSplitNames} />
      ) : (
        <Link
          href="/upgrade?from=shared"
          className="flex items-center gap-3 rounded-2xl bg-muted/60 px-4 py-3 text-sm text-muted-foreground hover:bg-muted"
        >
          <Lock className="size-4 shrink-0" strokeWidth={2} />
          <span className="flex-1">新增與編輯分帳需要解鎖。已記錄的分帳仍可查看、結清與刪除。</span>
          <span className="shrink-0 font-medium text-primary">解鎖</span>
        </Link>
      )}

      <div className="flex rounded-full bg-muted p-1">
        {(
          [
            ["event", "依事件"],
            ["person", "依對象"],
          ] as const
        ).map(([mode, label]) => (
          <button
            key={mode}
            type="button"
            onClick={() => setViewMode(mode)}
            className={cn(
              "flex-1 rounded-full py-1.5 text-sm font-medium transition-colors",
              viewMode === mode ? "bg-card text-foreground shadow-sm" : "text-muted-foreground",
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {items.length === 0 ? (
        <div className="flex flex-col items-center gap-2 py-8 text-center">
          <BearIllustration name="multi-account" size={96} />
          <p className="text-sm text-muted-foreground">
            {isFiltered ? "這個區間沒有分帳支出。" : unlocked ? "還沒有分帳支出，新增第一筆吧！" : "還沒有分帳支出。"}
          </p>
        </div>
      ) : viewMode === "event" ? (
        <>
          {pendingEvents.length > 0 && (
            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium text-muted-foreground">
                進行中（{pendingEvents.length} 個事件）
              </span>
              <div className="flex flex-col divide-y rounded-2xl border bg-card">
                {pendingEvents.map((group) => (
                  <SplitEventCard
                    key={group[0].sharedExpenseId}
                    sharedExpenseId={group[0].sharedExpenseId}
                    eventName={group[0].itemName}
                    items={group}
                    categories={categories}
                    accounts={accounts}
                  />
                ))}
              </div>
            </div>
          )}
          <SettledSection
            label="已結清"
            unit="個事件"
            todayItems={doneEventsToday}
            olderItems={doneEventsOlder}
            getKey={(group) => group[0].sharedExpenseId}
            renderItem={(group) => (
              <SplitEventCard
                sharedExpenseId={group[0].sharedExpenseId}
                eventName={group[0].itemName}
                items={group}
                categories={categories}
                accounts={accounts}
              />
            )}
          />
        </>
      ) : (
        <>
          {pendingPeople.length > 0 ? (
            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium text-muted-foreground">
                未結清・依對象（{pendingPeople.length}）
              </span>
              <div className="flex flex-col divide-y rounded-2xl border bg-card">
                {pendingPeople.map(([name, groupItems]) => (
                  <PersonGroupCard
                    key={name}
                    name={name}
                    items={groupItems}
                    categories={categories}
                    accounts={accounts}
                    dateFrom={dateFrom}
                    dateTo={dateTo}
                  />
                ))}
              </div>
            </div>
          ) : (
            <p className="py-2 text-center text-sm text-muted-foreground">目前沒有未結清的分帳對象。</p>
          )}
          <SettledSection
            label="已全部結清"
            unit="人"
            todayItems={settledPeopleToday}
            olderItems={settledPeopleOlder}
            getKey={([name]) => name}
            renderItem={([name, groupItems]) => (
              <PersonGroupCard
                name={name}
                items={groupItems}
                categories={categories}
                accounts={accounts}
                dateFrom={dateFrom}
                dateTo={dateTo}
              />
            )}
          />
        </>
      )}

      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-semibold text-muted-foreground">近 6 個月分帳支出</h2>
        <SharedMonthlyTrendChart data={monthlyTrend} />
      </section>
    </div>
  );
}
