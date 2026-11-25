"use client";

import { useState, useTransition } from "react";
import { TripField, useEffectiveTripId, type TripChoice } from "@/components/trips/trip-field";
import { toast } from "sonner";
import { BottomSheet, BottomSheetContent, BottomSheetTitle } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CategoryPickerSheet } from "@/components/categories/category-picker-sheet";
import { deleteTransaction, updateTransaction } from "@/app/(app)/transactions/actions";
import { isFail } from "@/lib/action-result";
import { AmountKeypadField } from "@/components/record/amount-keypad-field";
import { SplitExpenseField, computeSplitOverflow, type SplitParticipantDraft } from "@/components/record/split-expense-field";
import { type PaymentMethod } from "@/lib/payment-methods";
import { accountTypeToPaymentMethod, type AccountType } from "@/lib/account-type";
import { currencyAllowsDecimal } from "@/lib/currency";
import { PaymentMethodField } from "@/components/record/payment-method-field";
import { TypeToggle } from "@/components/record/type-toggle";
import { AccountChips } from "@/components/accounts/account-chips";

type Category = { id: string; name: string; icon: string | null; color: string | null; type: "income" | "expense" };
type Account = { id: string; name: string; type: AccountType; currency: string };

export type EditableTransaction = {
  id: string;
  type: "income" | "expense";
  amount: string;
  categoryId: string | null;
  paymentMethod: PaymentMethod;
  accountId: string;
  merchant: string | null;
  note: string | null;
  occurredAt: string;
  isSharedExpense: boolean;
  splitParticipants: { name: string; amount: string }[];
  // Any participant already settled — the split section is locked (view
  // only, same rule as shared/actions.ts's updateSplitExpense) since
  // changing amounts now would desync from the reimbursement already
  // recorded against them.
  splitLocked: boolean;
  tripId: string | null;
};

export function EditTransactionDialog({
  transaction,
  categories,
  accounts,
  frequentSplitNames,
  open,
  onOpenChange,
  onSaved,
}: {
  transaction: EditableTransaction | null;
  categories: Category[];
  accounts: Account[];
  frequentSplitNames: string[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  const [type, setType] = useState<"income" | "expense">("expense");
  const [amount, setAmount] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("cash");
  const [accountId, setAccountId] = useState("");
  const [note, setNote] = useState("");
  const [occurredAt, setOccurredAt] = useState("");
  // Editing keeps the row's own trip (never "auto"), whatever its date.
  const [tripChoice, setTripChoice] = useState<TripChoice>(null);
  const tripId = useEffectiveTripId(tripChoice, occurredAt);
  const [isSharedExpense, setIsSharedExpense] = useState(false);
  const [splitParticipants, setSplitParticipants] = useState<SplitParticipantDraft[]>([]);
  const [splitLocked, setSplitLocked] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [pending, startTransition] = useTransition();

  // Re-seed the form from `transaction` right when the dialog opens, rather
  // than on every prop change — this is a render-phase state adjustment
  // (React's documented alternative to an effect for "reset state when
  // something changes"), not a data fetch/subscription, so it belongs here
  // rather than in a useEffect.
  const [prevOpen, setPrevOpen] = useState(open);
  if (open !== prevOpen) {
    setPrevOpen(open);
    setConfirmingDelete(false);
    if (open && transaction) {
      setType(transaction.type);
      // A stored amount can carry a decimal the keypad below won't let you
      // type (e.g. TWD/JPY, or any currency where currencyAllowsDecimal is
      // false for this transaction's own account) — legacy data, an FX
      // rounding artifact, or a receipt-scan/AI-parsed value. Round it here
      // so the field never displays a decimal the "." key can't produce.
      const transactionCurrency = accounts.find((a) => a.id === transaction.accountId)?.currency;
      setAmount(
        currencyAllowsDecimal(transactionCurrency)
          ? transaction.amount
          : Math.round(Number(transaction.amount)).toString(),
      );
      setCategoryId(transaction.categoryId ?? "");
      setPaymentMethod(transaction.paymentMethod);
      setAccountId(transaction.accountId);
      setNote(transaction.note ?? "");
      setOccurredAt(transaction.occurredAt);
      setTripChoice(transaction.tripId);
      setIsSharedExpense(transaction.isSharedExpense);
      setSplitParticipants(transaction.splitParticipants);
      setSplitLocked(transaction.splitLocked);
    }
  }

  const relevantCategories = categories.filter((c) => c.type === type);

  function selectAccount(account: Account) {
    setAccountId(account.id);
    setPaymentMethod(accountTypeToPaymentMethod[account.type]);
  }

  function handleSave() {
    if (!transaction || !amount || Number(amount) <= 0) return;
    startTransition(async () => {
      const result = await updateTransaction({
        id: transaction.id,
        categoryId: categoryId || null,
        type,
        amount: Number(amount),
        paymentMethod,
        accountId,
        // No UI to edit this here (see 商家 field removal) — pass the
        // original value straight through so saving other fields doesn't
        // clobber it.
        merchant: transaction.merchant,
        note: note || null,
        occurredAt,
        tripId,
        splitParticipants:
          type === "expense" && isSharedExpense
            ? splitParticipants.map((p) => ({ name: p.name, amount: Number(p.amount) }))
            : undefined,
      });
      if (isFail(result)) {
        toast.error(result.error);
        return;
      }
      toast.success("已更新交易");
      onSaved();
      onOpenChange(false);
    });
  }

  function handleDelete() {
    if (!transaction) return;
    startTransition(async () => {
      const result = await deleteTransaction(transaction.id);
      if (isFail(result)) {
        toast.error(result.error);
        return;
      }
      toast.success("已刪除交易");
      onSaved();
      onOpenChange(false);
    });
  }

  return (
    // A bottom sheet, same as the one a transaction is entered in — this
    // used to be a centred Dialog with the keypad squeezed in between the
    // fields, so editing looked and worked differently from adding.
    <BottomSheet open={open} onOpenChange={onOpenChange}>
      <BottomSheetContent>
        <BottomSheetTitle>編輯交易</BottomSheetTitle>

        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-2">
              <Label>類型</Label>
              <TypeToggle
                value={type}
                onChange={(v) => {
                  setType(v);
                  // A category always belongs to exactly one type — the
                  // previously selected one can't be valid after switching,
                  // so clear it instead of silently saving a mismatch.
                  setCategoryId("");
                }}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label>金額</Label>
              <AmountKeypadField
                value={amount}
                onChange={setAmount}
                allowDecimal={currencyAllowsDecimal(accounts.find((a) => a.id === accountId)?.currency)}
              />
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <Label>分類</Label>
            <CategoryPickerSheet categories={relevantCategories} value={categoryId} onChange={setCategoryId} />
          </div>

          {accounts.length > 1 && (
            <div className="flex flex-col gap-2">
              <Label>帳戶</Label>
              <AccountChips
                accounts={accounts}
                value={accountId}
                onChange={selectAccount}
              />
            </div>
          )}

          <PaymentMethodField
            accountType={accounts.find((a) => a.id === accountId)?.type}
            value={paymentMethod}
            onChange={setPaymentMethod}
          />

          {type === "expense" && splitLocked && (
            <p className="rounded-xl bg-muted px-3 py-2 text-xs text-muted-foreground">
              已有分帳對象標記結清，分帳內容無法再編輯
            </p>
          )}

          {type === "expense" && !splitLocked && (
            <SplitExpenseField
              enabled={isSharedExpense}
              onEnabledChange={setIsSharedExpense}
              participants={splitParticipants}
              onParticipantsChange={setSplitParticipants}
              totalAmount={amount}
              suggestions={frequentSplitNames}
            />
          )}

          <div className="flex flex-col gap-2">
            <Label htmlFor="edit-note">備註</Label>
            <Input id="edit-note" value={note} onChange={(e) => setNote(e.target.value)} />
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="edit-date">日期</Label>
            <Input
              id="edit-date"
              type="date"
              value={occurredAt}
              onChange={(e) => setOccurredAt(e.target.value)}
            />
          </div>

          {occurredAt && <TripField date={occurredAt} choice={tripChoice} onChoice={setTripChoice} />}
        </div>

        {confirmingDelete ? (
          <div className="flex items-center justify-between gap-2 pb-2">
            <span className="text-sm text-destructive">確定要刪除這筆交易嗎？</span>
            <div className="flex shrink-0 gap-2">
              <Button variant="outline" size="sm" disabled={pending} onClick={() => setConfirmingDelete(false)}>
                取消
              </Button>
              <Button variant="destructive" size="sm" disabled={pending} onClick={handleDelete}>
                {pending ? "處理中…" : "確定"}
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2 pb-2">
            <Button variant="destructive" disabled={pending} onClick={() => setConfirmingDelete(true)}>
              刪除
            </Button>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                取消
              </Button>
              <Button
                onClick={handleSave}
                disabled={
                  pending ||
                  !amount ||
                  Number(amount) <= 0 ||
                  (type === "expense" && isSharedExpense && computeSplitOverflow(amount, splitParticipants) > 0)
                }
              >
                {pending ? "儲存中…" : "儲存"}
              </Button>
            </div>
          </div>
        )}
      </BottomSheetContent>
    </BottomSheet>
  );
}
