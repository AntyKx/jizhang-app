"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check } from "lucide-react";
import { createTrip, deleteTrip, updateTrip } from "@/app/(app)/trips/actions";
import { BottomSheet, BottomSheetContent, BottomSheetTitle } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AmountKeypadField } from "@/components/record/amount-keypad-field";
import { isFail } from "@/lib/action-result";
import { todayInTaipeiString } from "@/lib/date";
import { TRIP_COLORS, type TripColor } from "@/lib/trip-utils";
import { cn } from "@/lib/utils";

// Leave the page only after the sheet has finished closing and the keyboard
// is down. Navigating while the sheet was still open (it unmounted mid-way,
// scroll lock and all) left the bottom nav out of place in the iOS PWA.
const SHEET_CLOSE_MS = 350;
function closeThenGo(close: () => void, go: () => void) {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  close();
  window.setTimeout(go, SHEET_CLOSE_MS);
}

export type TripFormValues = {
  id?: string;
  name: string;
  place: string | null;
  startDate: string;
  endDate: string;
  color: string;
  budget: number | null;
};

// New trip / edit trip. Editing also offers delete (records stay, untagged).
export function TripFormSheet({
  open,
  onOpenChange,
  trip,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trip?: TripFormValues;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const today = todayInTaipeiString();
  const [name, setName] = useState(trip?.name ?? "");
  const [place, setPlace] = useState(trip?.place ?? "");
  const [startDate, setStartDate] = useState(trip?.startDate ?? today);
  const [endDate, setEndDate] = useState(trip?.endDate ?? today);
  const [color, setColor] = useState<TripColor>((trip?.color as TripColor) ?? "sky");
  const [budget, setBudget] = useState(trip?.budget ? String(trip.budget) : "");
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  function save() {
    startTransition(async () => {
      const input = { name, place, startDate, endDate, color, budget: budget ? Number(budget) : null };
      const result = trip?.id ? await updateTrip(trip.id, input) : await createTrip(input);
      if (isFail(result)) {
        toast.error(result.error);
        return;
      }
      if (!trip?.id && result && "id" in result) {
        const id = result.id;
        closeThenGo(() => onOpenChange(false), () => router.push(`/trips/${id}`));
      } else {
        closeThenGo(() => onOpenChange(false), () => router.refresh());
      }
    });
  }

  function remove() {
    if (!trip?.id) return;
    startTransition(async () => {
      await deleteTrip(trip.id!);
      toast.success("已刪除旅程，裡面的交易都還在");
      closeThenGo(() => onOpenChange(false), () => router.push("/trips"));
    });
  }

  return (
    <BottomSheet open={open} onOpenChange={onOpenChange}>
      <BottomSheetContent>
        <BottomSheetTitle>{trip?.id ? "編輯旅程" : "新增旅程"}</BottomSheetTitle>
        <div className="flex flex-col gap-2">
          <Label htmlFor="trip-name">名稱</Label>
          <Input id="trip-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="例：台南文化之旅" />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="trip-place">地點（選填）</Label>
          <Input id="trip-place" value={place} onChange={(e) => setPlace(e.target.value)} placeholder="例：台南" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="flex min-w-0 flex-col gap-2">
            <Label htmlFor="trip-start">出發</Label>
            <Input
              id="trip-start"
              type="date"
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                if (endDate < e.target.value) setEndDate(e.target.value);
              }}
            />
          </div>
          <div className="flex min-w-0 flex-col gap-2">
            <Label htmlFor="trip-end">回程</Label>
            <Input id="trip-end" type="date" value={endDate} min={startDate} onChange={(e) => setEndDate(e.target.value)} />
          </div>
        </div>
        <div className="flex flex-col gap-2">
          <Label>預算（選填，台幣）</Label>
          <AmountKeypadField value={budget} onChange={setBudget} className="h-11 rounded-xl text-lg" label="這趟的預算" />
        </div>
        <div className="flex flex-col gap-2">
          <Label>顏色</Label>
          <div className="flex gap-2">
            {(Object.keys(TRIP_COLORS) as TripColor[]).map((c) => (
              <button
                key={c}
                type="button"
                aria-label={c}
                onClick={() => setColor(c)}
                className={cn(
                  "flex size-9 items-center justify-center rounded-full border-2",
                  color === c ? "border-primary" : "border-transparent",
                )}
                style={{ background: TRIP_COLORS[c] }}
              >
                {color === c && <Check className="size-4 text-[#5b4a3f]" strokeWidth={2.5} />}
              </button>
            ))}
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          旅行期間記的帳會自動加入這趟旅程；出發前買的票、訂的房，記帳時選這趟就會算在「出發前」。
        </p>

        {confirmingDelete ? (
          <div className="flex items-center justify-between gap-2 pb-2">
            <span className="text-sm text-destructive">刪除旅程？交易本身不會被刪掉</span>
            <div className="flex shrink-0 gap-2">
              <Button variant="ghost" onClick={() => setConfirmingDelete(false)}>
                取消
              </Button>
              <Button variant="destructive" disabled={pending} onClick={remove}>
                刪除
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex gap-2 pb-2">
            {trip?.id && (
              <Button variant="ghost" className="text-destructive" onClick={() => setConfirmingDelete(true)}>
                刪除
              </Button>
            )}
            <Button className="flex-1" disabled={pending || !name.trim()} onClick={save}>
              {trip?.id ? "儲存" : "建立旅程"}
            </Button>
          </div>
        )}
      </BottomSheetContent>
    </BottomSheet>
  );
}
