"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { todayInTaipeiString } from "@/lib/date";
import {
  BottomSheet,
  BottomSheetContent,
  BottomSheetTitle,
} from "@/components/ui/bottom-sheet";
import { AccountTypeIcon } from "@/components/accounts/account-type-icon";
import type { AccountType } from "@/lib/account-type";
import { cn } from "@/lib/utils";

export type SettleAccount = {
  id: string;
  name: string;
  type: AccountType;
  isDefault?: boolean;
};

// Shared by all 3 settle entry points (SharedExpenseRow's 結清,
// SplitEventCard's 一次結清全部, PersonGroupCard's 全部結清). Tapping the
// button opens a sheet asking which account the money actually went
// into / came out of — a user's friend paid back in cash for something they
// had paid by transfer, and the old tiny chevron override next to the button
// was never found (it only ever "settled back the original way"). The
// suggested account is preselected (same one the server would auto-pick:
// the linked transaction's account, else the default account), so the
// common case is still just one extra tap on 確認結清. The sheet also asks
// for 入帳日期 (defaults to today) — people often settle up days after the
// money actually moved and want the ledger to show the real day.
export function SettleAccountControl({
  label,
  accounts,
  pending,
  onSettle,
  amount,
  incoming,
  counterparty,
  suggestedAccountId,
}: {
  label: string;
  accounts: SettleAccount[];
  pending: boolean;
  onSettle: (accountId?: string, occurredAt?: string) => void;
  amount: number;
  // true = the other side pays me (money comes in); false = I pay them.
  incoming: boolean;
  counterparty?: string;
  suggestedAccountId?: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<string | undefined>();
  const [date, setDate] = useState("");

  const stop = (e: React.SyntheticEvent) => e.stopPropagation();

  const suggested =
    accounts.find((a) => a.id === suggestedAccountId) ??
    accounts.find((a) => a.isDefault) ??
    accounts[0];
  // Only one account — nothing to choose, just the date.
  const pickAccount = accounts.length > 1;

  const question = counterparty
    ? incoming
      ? `${counterparty} 還你的錢，存進哪個帳戶？`
      : `你還 ${counterparty} 的錢，從哪個帳戶付？`
    : incoming
    ? "收回的錢存進哪個帳戶？"
    : "要從哪個帳戶付出？";

  return (
    // The sheet is portaled, but React events still bubble up the component
    // tree — this wrapper keeps taps inside the sheet (and on its backdrop)
    // from reaching the row's swipe/tap-to-edit handlers behind it.
    <span
      className="contents"
      onClick={stop}
      onPointerDown={stop}
      onPointerUp={stop}
    >
      <Button
        size="sm"
        variant="secondary"
        disabled={pending}
        onClick={() => {
          setSelected(suggested?.id);
          setDate(todayInTaipeiString());
          setOpen(true);
        }}
      >
        {pending ? "處理中…" : label}
      </Button>

      <BottomSheet open={open} onOpenChange={setOpen}>
        <BottomSheetContent>
          <div className="flex flex-col gap-1">
            <BottomSheetTitle>
              {label}・NT$ {Math.round(amount).toLocaleString("zh-TW")}
            </BottomSheetTitle>
            {pickAccount && (
              <p className="text-sm text-muted-foreground">{question}</p>
            )}
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="settle-date">入帳日期</Label>
            <Input
              id="settle-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>
          {pickAccount && (
            <div className="flex flex-col divide-y">
              {accounts.map((a) => {
                const active = a.id === selected;
                return (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => setSelected(a.id)}
                    className="flex items-center gap-2.5 px-1 py-2.5 text-left"
                  >
                    <span
                      className={cn(
                        "flex size-8 shrink-0 items-center justify-center rounded-[30%] transition-colors",
                        active
                          ? "bg-primary text-primary-foreground"
                          : "bg-primary/12 text-primary"
                      )}
                    >
                      <AccountTypeIcon type={a.type} />
                    </span>
                    <span
                      className={cn(
                        "min-w-0 flex-1 truncate text-sm",
                        active ? "font-semibold" : "font-medium"
                      )}
                    >
                      {a.name}
                    </span>
                    {a.id === suggested?.id && (
                      <span className="shrink-0 text-xs text-muted-foreground">
                        {suggestedAccountId === a.id ? "原帳戶" : "預設"}
                      </span>
                    )}
                    {active && (
                      <Check className="size-4 shrink-0 text-primary" />
                    )}
                  </button>
                );
              })}
            </div>
          )}
          <Button
            className="h-11 w-full shrink-0"
            disabled={pending || (pickAccount && !selected) || !date}
            onClick={() => {
              setOpen(false);
              onSettle(pickAccount ? selected : undefined, date);
            }}
          >
            確認結清
          </Button>
        </BottomSheetContent>
      </BottomSheet>
    </span>
  );
}
