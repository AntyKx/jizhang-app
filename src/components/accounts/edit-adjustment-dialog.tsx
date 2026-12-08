"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AmountKeypadField } from "@/components/record/amount-keypad-field";
import { updateAdjustment } from "@/app/(app)/transactions/actions";
import { isFail } from "@/lib/action-result";
import { currencyAllowsDecimal } from "@/lib/currency";
import { cn } from "@/lib/utils";

export type EditableAdjustment = {
  id: string;
  amount: string; // signed
  note: string | null;
  occurredAt: string;
  accountName: string | null;
  currency: string | undefined;
};

// Edit a 餘額校正 row: direction (增加/減少), amount, date, note. The
// account balance moves by the difference (see updateAdjustment).
export function EditAdjustmentDialog({
  open,
  onOpenChange,
  adjustment,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  adjustment: EditableAdjustment;
}) {
  const router = useRouter();
  const initial = Number(adjustment.amount);
  const [raise, setRaise] = useState(initial >= 0);
  const [value, setValue] = useState(String(Math.abs(initial)));
  const [occurredAt, setOccurredAt] = useState(adjustment.occurredAt);
  const [note, setNote] = useState(adjustment.note ?? "");
  const [pending, startTransition] = useTransition();

  const n = Number(value);
  const valid = value !== "" && Number.isFinite(n) && n > 0 && occurredAt !== "";

  function handleSave() {
    if (!valid) return;
    startTransition(async () => {
      const result = await updateAdjustment({
        id: adjustment.id,
        amount: raise ? n : -n,
        note: note || undefined,
        occurredAt,
      });
      if (isFail(result)) {
        toast.error(result.error);
        return;
      }
      toast.success("已更新餘額校正");
      onOpenChange(false);
      router.refresh();
    });
  }

  const dirChip = (on: boolean) =>
    cn(
      "flex-1 rounded-xl border py-2 text-sm transition-colors",
      on ? "border-primary bg-primary/10 font-medium text-primary" : "text-muted-foreground",
    );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>編輯餘額校正{adjustment.accountName ? `・${adjustment.accountName}` : ""}</DialogTitle>
        </DialogHeader>

        <div className="flex flex-col gap-4">
          <div className="flex gap-2">
            <button type="button" className={dirChip(raise)} onClick={() => setRaise(true)}>
              餘額增加
            </button>
            <button type="button" className={dirChip(!raise)} onClick={() => setRaise(false)}>
              餘額減少
            </button>
          </div>

          <div className="flex flex-col gap-2">
            <Label>校正金額</Label>
            <AmountKeypadField
              value={value}
              onChange={setValue}
              allowDecimal={currencyAllowsDecimal(adjustment.currency)}
              className="h-12 rounded-xl text-2xl"
              inline
            />
            <p className="text-xs text-muted-foreground">帳戶餘額會跟著差額調整，不會算進收入或支出統計。</p>
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="adjust-date">日期</Label>
            <Input id="adjust-date" type="date" value={occurredAt} onChange={(e) => setOccurredAt(e.target.value)} />
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="adjust-note">備註（選填）</Label>
            <Input id="adjust-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} />
          </div>

          <Button onClick={handleSave} disabled={pending || !valid}>
            {pending ? "儲存中…" : "儲存"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
