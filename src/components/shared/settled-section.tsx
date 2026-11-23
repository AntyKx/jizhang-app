"use client";

import { useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { Collapsible, CollapsibleTrigger, CollapsiblePanel } from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 10;

// The 已結清 block of the split page. Settled history grows without bound
// (one heavy user hit 88 settled events in 3.5 months) and used to render in
// full, burying the trend chart below it. Anything settled today stays
// visible so a fresh 結清 doesn't seem to vanish; everything older sits behind
// a collapsed trigger and then pages in PAGE_SIZE at a time.
export function SettledSection<T>({
  label,
  unit,
  todayItems,
  olderItems,
  getKey,
  renderItem,
}: {
  label: string;
  unit: string;
  todayItems: T[];
  olderItems: T[];
  getKey: (item: T) => string;
  renderItem: (item: T) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(PAGE_SIZE);
  const total = todayItems.length + olderItems.length;
  if (total === 0) return null;

  const visibleOlder = olderItems.slice(0, shown);
  const remaining = olderItems.length - visibleOlder.length;

  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm font-medium text-muted-foreground">
        {label}（{total} {unit}）
      </span>
      <div className="flex flex-col divide-y rounded-2xl border bg-card">
        {todayItems.length > 0 && (
          <>
            <span className="px-4 pt-2.5 pb-1 text-xs font-medium text-muted-foreground">今天結清</span>
            {todayItems.map((item) => (
              <div key={getKey(item)} className="opacity-70">
                {renderItem(item)}
              </div>
            ))}
          </>
        )}
        {olderItems.length > 0 && (
          <Collapsible open={open} onOpenChange={setOpen}>
            <CollapsibleTrigger className="justify-between px-4 py-3">
              <span>{todayItems.length > 0 ? `更早的 ${olderItems.length} ${unit}` : `${olderItems.length} ${unit}`}</span>
              <span className="flex items-center gap-1">
                {open ? "收起" : "展開"}
                <ChevronDown className={cn("size-4 transition-transform", open && "rotate-180")} />
              </span>
            </CollapsibleTrigger>
            <CollapsiblePanel>
              <div className="flex flex-col divide-y border-t opacity-70">
                {visibleOlder.map((item) => (
                  <div key={getKey(item)}>{renderItem(item)}</div>
                ))}
              </div>
              {remaining > 0 && (
                <button
                  type="button"
                  onClick={() => setShown((n) => n + PAGE_SIZE)}
                  className="w-full border-t py-2.5 text-sm font-medium text-primary"
                >
                  顯示更多（還有 {remaining} {unit}）
                </button>
              )}
            </CollapsiblePanel>
          </Collapsible>
        )}
      </div>
    </div>
  );
}
