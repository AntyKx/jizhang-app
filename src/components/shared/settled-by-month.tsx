"use client";

import { useState, type ReactNode } from "react";
import type { FlatSplitItem } from "@/lib/shared-expenses";
import { cn } from "@/lib/utils";

const TODAY = "today";

// 依事件 view's 已結清 block, split into month tabs instead of one long list
// (heaviest user: 88 settled events in 3.5 months). Months follow the
// event's occurredAt — same basis as the page's date filter and the rest of
// the app. A leading 今天 tab (by settledAt) keeps a fresh 結清 in view; it's
// the default tab when present, otherwise the latest month.
export function SettledByMonth({
  groups,
  isSettledToday,
  currentYear,
  renderGroup,
}: {
  groups: FlatSplitItem[][];
  isSettledToday: (group: FlatSplitItem[]) => boolean;
  currentYear: string;
  renderGroup: (group: FlatSplitItem[]) => ReactNode;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  if (groups.length === 0) return null;

  const byMonth = new Map<string, FlatSplitItem[][]>();
  for (const group of groups) {
    const key = group[0].occurredAt.slice(0, 7);
    const list = byMonth.get(key) ?? [];
    list.push(group);
    byMonth.set(key, list);
  }
  const months = [...byMonth.keys()].sort((a, b) => b.localeCompare(a));
  const todayGroups = groups.filter(isSettledToday);

  const tabs: { key: string; label: string; groups: FlatSplitItem[][] }[] = [
    ...(todayGroups.length > 0 ? [{ key: TODAY, label: "今天", groups: todayGroups }] : []),
    ...months.map((m) => {
      const [year, month] = m.split("-");
      const label = year === currentYear ? `${Number(month)}月` : `${year}年${Number(month)}月`;
      return { key: m, label, groups: byMonth.get(m)! };
    }),
  ];
  // Falls back when the chosen tab empties out (e.g. a 回復結清 moved its
  // only event back to 進行中).
  const active = tabs.find((t) => t.key === selected) ?? tabs[0];

  const items = active.groups.flat();
  const received = items.filter((i) => !i.iOwe).reduce((sum, i) => sum + Number(i.amount), 0);
  const paid = items.filter((i) => i.iOwe).reduce((sum, i) => sum + Number(i.amount), 0);
  const fmt = (n: number) => `NT$${Math.round(n).toLocaleString("zh-TW")}`;

  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm font-medium text-muted-foreground">已結清（{groups.length} 個事件）</span>
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none]">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setSelected(tab.key)}
            className={cn(
              "shrink-0 rounded-full border px-3 py-1 text-sm transition-colors",
              tab.key === active.key
                ? "border-primary bg-primary text-primary-foreground"
                : "bg-card text-muted-foreground hover:text-foreground",
            )}
          >
            {tab.label}
            <span className="ml-1 tabular-nums opacity-70">{tab.groups.length}</span>
          </button>
        ))}
      </div>
      <div className="flex flex-col divide-y rounded-2xl border bg-card">
        <div className="flex gap-3 px-4 py-2 text-xs text-muted-foreground tabular-nums">
          {received > 0 && <span>收回 <span className="text-income">{fmt(received)}</span></span>}
          {paid > 0 && <span>付出 <span className="text-destructive">{fmt(paid)}</span></span>}
          {received === 0 && paid === 0 && <span>{active.groups.length} 個事件</span>}
        </div>
        {active.groups.map((group) => (
          <div key={group[0].sharedExpenseId} className="opacity-70">
            {renderGroup(group)}
          </div>
        ))}
      </div>
    </div>
  );
}
