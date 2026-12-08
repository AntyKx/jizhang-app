"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { ChevronRight, Scale } from "lucide-react";
import { AdjustBalanceDialog } from "@/components/accounts/adjust-balance-dialog";
import type { AccountType } from "@/lib/account-type";
import { SlidingIndicator } from "@/components/motion/sliding-indicator";
import { TransactionsList } from "@/components/transactions/transactions-list";
import type { Account, AccountInfo, Category, ListItem } from "@/lib/transactions/list-types";
import { AccountYearChart, type AccountMonthPoint } from "@/components/accounts/account-year-chart";
import { cn } from "@/lib/utils";

const tabs = [
  { key: "overview", label: "總覽" },
  { key: "detail", label: "明細" },
] as const;

export function AccountDetailTabs({
  accountId,
  accountType,
  isArchived,
  excludeFromNetWorth,
  periodLabel,
  periodStart,
  periodEnd,
  monthlyBreakdown,
  currentBalance,
  currency,
  periodIncome,
  periodExpense,
  listItems,
  categories,
  accounts,
  transferAccounts,
  accountsById,
  frequentSplitNames,
}: {
  accountId: string;
  accountType: AccountType;
  isArchived: boolean;
  excludeFromNetWorth: boolean;
  periodLabel: string;
  // yyyy-MM-dd bounds of the period being shown — handed to the list so its
  // search stays inside this account and this period.
  periodStart: string;
  periodEnd: string;
  // Non-null only in year view.
  monthlyBreakdown: AccountMonthPoint[] | null;
  currentBalance: string;
  currency: string;
  periodIncome: number;
  periodExpense: number;
  listItems: ListItem[];
  categories: Category[];
  accounts: Account[];
  transferAccounts: Account[];
  accountsById: Record<string, AccountInfo>;
  frequentSplitNames: string[];
}) {
  const [active, setActive] = useState<(typeof tabs)[number]["key"]>("overview");
  const containerRef = useRef<HTMLDivElement>(null);
  const [adjustOpen, setAdjustOpen] = useState(false);

  const net = periodIncome - periodExpense;

  return (
    <div className="flex flex-col gap-4">
      <div ref={containerRef} className="relative isolate flex w-fit items-center gap-[3px] rounded-lg bg-muted p-[3px]">
        <SlidingIndicator activeKey={active} containerRef={containerRef} className="-z-10 rounded-md bg-background shadow-sm" />
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            data-key={t.key}
            onClick={() => setActive(t.key)}
            className={cn(
              "relative rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
              active === t.key ? "text-foreground" : "text-foreground/60 hover:text-foreground",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {active === "overview" ? (
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1 rounded-2xl bg-muted/40 p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground text-sm">目前餘額</span>
              {!isArchived && (
                <button
                  type="button"
                  onClick={() => setAdjustOpen(true)}
                  className="-my-1 flex items-center gap-1 rounded-full bg-background px-3 py-1 text-xs font-medium text-foreground/80 shadow-sm hover:text-foreground"
                >
                  <Scale className="size-3.5" />
                  校正
                </button>
              )}
            </div>
            <span className="text-3xl font-semibold tabular-nums">
              {currency !== "TWD" && <span className="mr-1 text-base font-normal text-muted-foreground">{currency}</span>}
              {Number(currentBalance).toLocaleString("zh-TW")}
            </span>
          </div>

          <div className="flex flex-col gap-3 rounded-2xl bg-muted/40 p-5">
            <span className="text-muted-foreground text-sm">{periodLabel}收支</span>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="flex flex-col gap-1">
                <span className="text-muted-foreground text-xs">收入</span>
                <span className="font-semibold tabular-nums text-income">
                  {periodIncome.toLocaleString("zh-TW")}
                </span>
              </div>
              <div className="flex flex-col gap-1">
                <span className="text-muted-foreground text-xs">支出</span>
                <span className="font-semibold tabular-nums text-destructive">
                  {periodExpense.toLocaleString("zh-TW")}
                </span>
              </div>
              <div className="flex flex-col gap-1">
                <span className="text-muted-foreground text-xs">淨額</span>
                <span className={cn("font-semibold tabular-nums", net >= 0 ? "text-income" : "text-destructive")}>
                  {net >= 0 ? "+" : ""}
                  {net.toLocaleString("zh-TW")}
                </span>
              </div>
            </div>
          </div>

          {monthlyBreakdown && (
            <>
              <div className="flex flex-col gap-3 rounded-2xl bg-muted/40 p-5">
                <span className="text-muted-foreground text-sm">每月收支</span>
                <AccountYearChart data={monthlyBreakdown} />
              </div>

              <div className="flex flex-col rounded-2xl bg-muted/40 px-5 py-3">
                <span className="text-muted-foreground py-2 text-sm">各月明細</span>
                <div className="flex flex-col divide-y">
                  {monthlyBreakdown
                    .filter((m) => !m.isFuture)
                    .reverse()
                    .map((m) => (
                      <Link
                        key={m.monthKey}
                        href={`/accounts/${accountId}?date=${m.monthKey}-01`}
                        className="grid grid-cols-[3rem_1fr_1fr_1rem] items-center gap-2 py-2.5 text-sm"
                      >
                        <span className="font-medium">{m.monthLabel.replace("月", " 月")}</span>
                        <span className="text-right tabular-nums text-muted-foreground">
                          收 {m.income.toLocaleString("zh-TW")}
                        </span>
                        <span className="text-right tabular-nums text-destructive">
                          支 {m.expense.toLocaleString("zh-TW")}
                        </span>
                        <ChevronRight className="size-4 text-muted-foreground" />
                      </Link>
                    ))}
                </div>
              </div>
            </>
          )}
        </div>
      ) : (
        <TransactionsList
          items={listItems}
          categories={categories}
          accounts={accounts}
          transferAccounts={transferAccounts}
          accountsById={accountsById}
          initialCursor={null}
          frequentSplitNames={frequentSplitNames}
          // Without this the search box re-queried every account and every
          // date: typing a word here listed other accounts' rows too.
          filter={{ accountId, start: periodStart, end: periodEnd }}
          collapsibleMonths={monthlyBreakdown !== null}
        />
      )}
      <AdjustBalanceDialog
        open={adjustOpen}
        onOpenChange={setAdjustOpen}
        accountId={accountId}
        accountType={accountType}
        currency={currency}
        currentBalance={currentBalance}
        categories={categories}
        excludeFromNetWorth={excludeFromNetWorth}
      />
    </div>
  );
}
