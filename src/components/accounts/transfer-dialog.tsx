"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createTransfer, updateTransfer } from "@/app/(app)/transactions/actions";
import { isFail } from "@/lib/action-result";
import { AmountKeypadField } from "@/components/record/amount-keypad-field";
import { type AccountType } from "@/lib/account-type";
import { currencyAllowsDecimal } from "@/lib/currency";
import { todayInTaipeiString } from "@/lib/date";
import { AccountPickerSheet } from "@/components/accounts/account-picker-sheet";
import { ArrowLeftRight } from "lucide-react";

type Account = { id: string; name: string; type: AccountType; currency: string };

// An existing transfer to edit (tap on a transfer row) instead of a new one.
export type EditableTransfer = {
  id: string;
  fromAccountId: string;
  toAccountId: string;
  amount: string;
  feeAmount: string;
  note: string | null;
  occurredAt: string;
};

const trimAmount = (v: string) => String(Number(v));

export function TransferDialog({
  accounts,
  open: controlledOpen,
  onOpenChange,
  defaultFromId,
  editing,
}: {
  accounts: Account[];
  // Pass both to open it from somewhere else (the quick-add 轉帳 tab) —
  // the dialog then renders no trigger button of its own.
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  // Which account to start 從 on, e.g. the account page it was opened from.
  defaultFromId?: string;
  editing?: EditableTransfer;
}) {
  const router = useRouter();
  const controlled = controlledOpen !== undefined;
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const open = controlled ? controlledOpen : uncontrolledOpen;
  function setOpen(next: boolean) {
    if (!controlled) setUncontrolledOpen(next);
    onOpenChange?.(next);
  }
  const initialFrom = accounts.find((a) => a.id === defaultFromId) ?? accounts[0];
  const [fromId, setFromId] = useState(editing?.fromAccountId ?? initialFrom?.id ?? "");
  const [toId, setToId] = useState(
    editing?.toAccountId ??
      accounts.find((a) => a.id !== initialFrom?.id && a.currency === initialFrom?.currency)?.id ??
      "",
  );
  const [amount, setAmount] = useState(editing ? trimAmount(editing.amount) : "");
  const [fee, setFee] = useState(editing && Number(editing.feeAmount) > 0 ? trimAmount(editing.feeAmount) : "");
  const [note, setNote] = useState(editing?.note ?? "");
  const [occurredAt, setOccurredAt] = useState(editing?.occurredAt ?? todayInTaipeiString());
  const [pending, startTransition] = useTransition();

  function reset() {
    if (editing) {
      setFromId(editing.fromAccountId);
      setToId(editing.toAccountId);
      setAmount(trimAmount(editing.amount));
      setFee(Number(editing.feeAmount) > 0 ? trimAmount(editing.feeAmount) : "");
      setNote(editing.note ?? "");
      setOccurredAt(editing.occurredAt);
      return;
    }
    const first = accounts.find((a) => a.id === defaultFromId) ?? accounts[0];
    setFromId(first?.id ?? "");
    setToId(accounts.find((a) => a.id !== first?.id && a.currency === first?.currency)?.id ?? "");
    setAmount("");
    setFee("");
    setNote("");
    setOccurredAt(todayInTaipeiString());
  }

  function handleSubmit() {
    if (!fromId || !toId || !amount || Number(amount) <= 0) return;
    startTransition(async () => {
      const values = {
        fromAccountId: fromId,
        toAccountId: toId,
        amount: Number(amount),
        fee: fee ? Number(fee) : undefined,
        note: note || undefined,
        occurredAt,
      };
      const result = editing ? await updateTransfer({ id: editing.id, ...values }) : await createTransfer(values);
      if (isFail(result)) {
        toast.error(result.error);
        return;
      }
      toast.success(editing ? "已更新轉帳" : "已轉帳");
      if (!editing) reset();
      setOpen(false);
      if (editing) router.refresh();
    });
  }

  const fromCurrency = accounts.find((a) => a.id === fromId)?.currency;
  const toOptions = accounts.filter((a) => a.id !== fromId && a.currency === fromCurrency);

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (!v) reset();
      }}
    >
      {!controlled && <DialogTrigger render={<Button variant="outline" />}>轉帳</DialogTrigger>}
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{editing ? "編輯轉帳" : "帳戶轉帳"}</DialogTitle>
        </DialogHeader>

        <div className="flex flex-col gap-4">
          {/* Two picker buttons instead of AccountChips: with many accounts
              the chip wraps for 從 and 到 took most of the screen (a user
              with 13 accounts couldn't reach 確認). */}
          <div className="flex items-end gap-2">
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <Label>從</Label>
              <AccountPickerSheet
                title="從哪個帳戶轉出"
                accounts={accounts}
                value={fromId}
                onChange={(a) => {
                  setFromId(a.id);
                  if (toId === a.id || accounts.find((x) => x.id === toId)?.currency !== a.currency) {
                    // Picking the current 到 as 從 reads as "swap them".
                    const prevFrom = accounts.find((x) => x.id === fromId);
                    setToId(
                      toId === a.id && prevFrom?.currency === a.currency
                        ? fromId
                        : (accounts.find((x) => x.id !== a.id && x.currency === a.currency)?.id ?? ""),
                    );
                  }
                }}
              />
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="對調轉出和轉入帳戶"
              className="mb-1 shrink-0 text-muted-foreground"
              // toId is only ever a same-currency account, so swapping can't
              // produce a cross-currency pair.
              disabled={!toId}
              onClick={() => {
                setFromId(toId);
                setToId(fromId);
              }}
            >
              <ArrowLeftRight className="size-4" />
            </Button>
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <Label>到</Label>
              <AccountPickerSheet
                title="轉入哪個帳戶"
                placeholder="沒有同幣別帳戶"
                accounts={toOptions}
                value={toId}
                onChange={(a) => setToId(a.id)}
              />
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <Label>金額</Label>
            <AmountKeypadField
              value={amount}
              onChange={setAmount}
              allowDecimal={currencyAllowsDecimal(fromCurrency)}
              className="h-12 rounded-xl text-2xl"
              inline
            />
          </div>

          <div className="flex flex-col gap-2">
            <Label>手續費（選填）</Label>
            <AmountKeypadField
              value={fee}
              onChange={setFee}
              allowDecimal={currencyAllowsDecimal(fromCurrency)}
              className="h-12 rounded-xl text-2xl"
              inline
            />
            <p className="text-xs text-muted-foreground">手續費只會從轉出帳戶扣除，轉入帳戶不受影響。</p>
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="transfer-date">日期</Label>
            <Input
              id="transfer-date"
              type="date"
              value={occurredAt}
              onChange={(e) => setOccurredAt(e.target.value)}
            />
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="transfer-note">備註（選填）</Label>
            <Input
              id="transfer-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={200}
            />
          </div>
        </div>

        <DialogFooter>
          <Button
            onClick={handleSubmit}
            disabled={pending || !amount || Number(amount) <= 0 || !toId || fromId === toId}
          >
            {pending ? (editing ? "儲存中…" : "轉帳中…") : editing ? "儲存" : "確認轉帳"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
