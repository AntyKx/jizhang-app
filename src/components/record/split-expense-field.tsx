"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Handshake, Lock, X } from "lucide-react";
import { useCoreUnlocked } from "@/components/core-access-context";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export type SplitParticipantDraft = { name: string; amount: string };

// Inline "confirm this AI-guessed name" prompt — shown once per flagged
// name, dismissed by tapping 確認 (never auto-dismisses, since silently
// trusting an unrecognized name is exactly what this exists to prevent).
export function NewNameConfirm({ name, onConfirm }: { name: string; onConfirm: () => void }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-warning/10 px-3 py-2 text-xs text-warning">
      <span>🆕 「{name}」是新的分帳對象，請確認名字沒打錯</span>
      <button
        type="button"
        onClick={onConfirm}
        className="shrink-0 rounded-full bg-warning/20 px-2.5 py-1 font-medium text-warning"
      >
        確認
      </button>
    </div>
  );
}

// How much 自訂金額 mode's entered amounts exceed the transaction total by
// (0 when within bounds, or when 均分 mode makes this impossible by
// construction) — exported so each of the 4 entry-point forms can fold this
// into their own "完成/確認" button's disabled condition without this
// component needing an onValidityChange callback of its own.
export function computeSplitOverflow(totalAmount: string, participants: SplitParticipantDraft[]): number {
  const total = Number(totalAmount) || 0;
  const splitTotal = participants.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
  return Math.max(splitTotal - total, 0);
}

// Which of an AI-guessed name (or names) don't match anyone in this user's
// known split history — trimmed, case-insensitive. Used right after an AI
// parse to decide which names need an explicit tap-to-confirm before saving
// (see NewNameConfirm below); never applied to names the user typed or
// picked themselves.
export function findNewSplitNames(candidates: (string | null | undefined)[], known: string[]): string[] {
  const knownSet = new Set(known.map((n) => n.trim().toLowerCase()));
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of candidates) {
    const name = raw?.trim();
    if (!name || knownSet.has(name.toLowerCase()) || seen.has(name)) continue;
    seen.add(name);
    result.push(name);
  }
  return result;
}

// 均分 when every share is exactly the even one (or nobody's added yet),
// otherwise the amounts were set by hand or read by the AI: 自訂金額.
function inferSplitMethod(participants: SplitParticipantDraft[], totalAmount: string): "equal" | "custom" {
  if (participants.length === 0) return "equal";
  const share = ((Number(totalAmount) || 0) / (participants.length + 1)).toFixed(2);
  return participants.every((p) => Number(p.amount) === Number(share)) ? "equal" : "custom";
}

// Shared by all four expense-entry paths (manual amount sheet, edit dialog,
// AI text quick-add, receipt scan) so "分帳" looks and behaves identically
// everywhere. Normally always represents "I paid the full amount, these
// people owe me their share" — the reverse ("someone else paid, I owe
// them") doesn't touch any of my accounts at all, so by default it doesn't
// belong here. The one exception is the /record 分帳 tab (quick-add-
// category-flow.tsx), which passes allowTheirsDirection to also offer that
// reverse case inline instead of a separate standalone flow — the other
// three consumers never pass it, so they're completely unaffected and never
// show this choice.
export function SplitExpenseField({
  enabled,
  onEnabledChange,
  participants,
  onParticipantsChange,
  totalAmount,
  suggestions,
  allowTheirsDirection = false,
  direction = "mine",
  onDirectionChange,
  theirsCounterpartyName = "",
  onTheirsCounterpartyNameChange,
  pendingNewNames = [],
  onConfirmNewName,
}: {
  enabled: boolean;
  onEnabledChange: (next: boolean) => void;
  participants: SplitParticipantDraft[];
  onParticipantsChange: (next: SplitParticipantDraft[]) => void;
  // The transaction's own amount — used to compute "我的份額" and, in 均分
  // mode, each participant's default even share. Meaningless when
  // direction is "theirs" (no real transaction, no total to speak of).
  totalAmount: string;
  suggestions: string[];
  allowTheirsDirection?: boolean;
  direction?: "mine" | "theirs";
  onDirectionChange?: (next: "mine" | "theirs") => void;
  theirsCounterpartyName?: string;
  onTheirsCounterpartyNameChange?: (next: string) => void;
  // Names the AI guessed out of free text that don't match anyone in
  // `suggestions` (this user's known split history) yet — surfaced so the
  // consumer can require an explicit tap-to-confirm before saving, instead
  // of silently trusting a possibly mis-heard/mis-typed name. Names the user
  // typed or picked themselves are never in here.
  pendingNewNames?: string[];
  onConfirmNewName?: (name: string) => void;
}) {
  const unlocked = useCoreUnlocked();
  const [method, setMethod] = useState(() => inferSplitMethod(participants, totalAmount));
  // The list as this component last saw or wrote it. A different one means
  // the form loaded another split (opened a record, parsed a sentence), so
  // the method has to follow it — staying on 均分 made the effect below
  // overwrite saved custom amounts just by opening the form.
  const [knownParticipants, setKnownParticipants] = useState(participants);
  if (participants !== knownParticipants) {
    setKnownParticipants(participants);
    setMethod(inferSplitMethod(participants, totalAmount));
  }
  function changeParticipants(next: SplitParticipantDraft[]) {
    setKnownParticipants(next);
    onParticipantsChange(next);
  }
  const [nameInput, setNameInput] = useState("");

  const total = Number(totalAmount) || 0;

  // Recompute even shares whenever the participant count or the total
  // changes, but only in 均分 mode — 自訂金額 mode never overwrites what the
  // user typed. Comparing computed vs current before calling onChange keeps
  // this from looping (same array shape in, same shape out once settled).
  useEffect(() => {
    if (method !== "equal" || participants.length === 0) return;
    const share = total > 0 ? (total / (participants.length + 1)).toFixed(2) : "0";
    const next = participants.map((p) => ({ ...p, amount: share }));
    const changed = next.some((p, i) => p.amount !== participants[i].amount);
    if (changed) onParticipantsChange(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [method, participants.length, total]);

  function addParticipant(name: string) {
    const trimmed = name.trim();
    if (!trimmed || participants.some((p) => p.name === trimmed)) return;
    const share = method === "equal" && total > 0 ? (total / (participants.length + 2)).toFixed(2) : "0";
    changeParticipants([...participants, { name: trimmed, amount: share }]);
    setNameInput("");
  }

  function removeParticipant(index: number) {
    changeParticipants(participants.filter((_, i) => i !== index));
  }

  function updateAmount(index: number, amount: string) {
    changeParticipants(participants.map((p, i) => (i === index ? { ...p, amount } : p)));
  }

  const splitTotal = participants.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
  const overflow = Math.max(splitTotal - total, 0);
  const myShare = Math.max(total - splitTotal, 0);
  const unusedSuggestions = suggestions.filter((s) => !participants.some((p) => p.name === s));
  const isTheirs = allowTheirsDirection && direction === "theirs";

  // Starting a new split is a core-unlock feature (createTransaction /
  // updateTransaction refuse it server-side too). A split that already
  // exists — opened in the edit dialog after the trial ended — stays
  // editable here, matching the server, which only gates new ones.
  if (!unlocked && !enabled) {
    return (
      <Link
        href="/upgrade?from=shared"
        className="flex items-center justify-between gap-2 rounded-2xl bg-muted/60 px-4 py-3 text-sm text-muted-foreground hover:bg-muted"
      >
        <span className="flex items-center gap-1.5">
          <Handshake className="size-4 shrink-0" strokeWidth={1.75} />
          分帳
        </span>
        <span className="flex items-center gap-1 text-xs">
          <Lock className="size-3.5" strokeWidth={2} />
          解鎖後可用
        </span>
      </Link>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        onClick={() => onEnabledChange(!enabled)}
        className={cn(
          "flex flex-wrap items-center justify-between gap-2 rounded-2xl px-4 py-3 text-left text-sm transition-colors",
          enabled ? "bg-primary/10" : "bg-muted/60 text-muted-foreground hover:bg-muted",
        )}
      >
        <span className="flex items-center gap-1.5">
          <Handshake className="size-4 shrink-0" strokeWidth={1.75} />
          {allowTheirsDirection ? "分帳" : "分帳（我先付，跟朋友分攤）"}
        </span>
        <span
          className={cn(
            "flex h-5 w-9 shrink-0 items-center rounded-full transition-colors",
            enabled ? "justify-end bg-primary" : "justify-start bg-muted-foreground/30",
          )}
        >
          <span className="m-0.5 h-4 w-4 rounded-full bg-white shadow" />
        </span>
      </button>

      {enabled && (
        <div className="flex flex-col gap-3 rounded-2xl bg-muted/40 p-3">
          {allowTheirsDirection && (
            <div className="flex rounded-lg bg-muted p-0.5 text-xs font-medium">
              <button
                type="button"
                onClick={() => onDirectionChange?.("mine")}
                className={cn(
                  "flex-1 rounded-md py-1.5 transition-colors",
                  !isTheirs ? "bg-background text-foreground shadow-sm" : "text-muted-foreground",
                )}
              >
                我付的
              </button>
              <button
                type="button"
                onClick={() => onDirectionChange?.("theirs")}
                className={cn(
                  "flex-1 rounded-md py-1.5 transition-colors",
                  isTheirs ? "bg-background text-foreground shadow-sm" : "text-muted-foreground",
                )}
              >
                對方付的
              </button>
            </div>
          )}

          {isTheirs ? (
            <div className="flex flex-col gap-2">
              <Input
                value={theirsCounterpartyName}
                onChange={(e) => onTheirsCounterpartyNameChange?.(e.target.value)}
                placeholder="誰付的？姓名"
                maxLength={30}
                className="h-9 border-0 bg-background"
              />
              {pendingNewNames.includes(theirsCounterpartyName.trim()) && (
                <NewNameConfirm
                  name={theirsCounterpartyName.trim()}
                  onConfirm={() => onConfirmNewName?.(theirsCounterpartyName.trim())}
                />
              )}
              {suggestions.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {suggestions.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => onTheirsCounterpartyNameChange?.(s)}
                      className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <>
              <div className="flex rounded-lg bg-muted p-0.5 text-xs font-medium">
                <button
                  type="button"
                  onClick={() => setMethod("equal")}
                  className={cn(
                    "flex-1 rounded-md py-1.5 transition-colors",
                    method === "equal" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground",
                  )}
                >
                  均分
                </button>
                <button
                  type="button"
                  onClick={() => setMethod("custom")}
                  className={cn(
                    "flex-1 rounded-md py-1.5 transition-colors",
                    method === "custom" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground",
                  )}
                >
                  自訂金額
                </button>
              </div>

              {participants.length > 0 && (
                <div className="flex flex-col gap-2">
                  {participants.map((p, i) => (
                    <div key={p.name} className="flex flex-col gap-1.5">
                      <div className="flex items-center gap-2">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-bold text-secondary-foreground">
                          {p.name.slice(0, 1)}
                        </span>
                        <span className="flex-1 truncate text-sm font-medium">{p.name}</span>
                        {method === "custom" ? (
                          <Input
                            type="number"
                            inputMode="decimal"
                            value={p.amount}
                            onChange={(e) => updateAmount(i, e.target.value)}
                            className="h-8 w-24 border-0 bg-background text-right"
                          />
                        ) : (
                          <span className="w-24 text-right text-sm font-semibold tabular-nums">
                            ${Number(p.amount).toLocaleString("zh-TW")}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => removeParticipant(i)}
                          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground"
                        >
                          <X className="size-3" />
                        </button>
                      </div>
                      {pendingNewNames.includes(p.name) && (
                        <NewNameConfirm name={p.name} onConfirm={() => onConfirmNewName?.(p.name)} />
                      )}
                    </div>
                  ))}
                </div>
              )}

              <div className="flex items-center gap-2">
                <Input
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addParticipant(nameInput);
                    }
                  }}
                  placeholder="新增分帳對象"
                  className="h-9 border-0 bg-background"
                />
                <button
                  type="button"
                  onClick={() => addParticipant(nameInput)}
                  disabled={!nameInput.trim()}
                  className="flex h-9 shrink-0 items-center rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground disabled:opacity-40"
                >
                  新增
                </button>
              </div>

              {unusedSuggestions.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {unusedSuggestions.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => addParticipant(s)}
                      className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              )}

              {participants.length > 0 && (
                <div
                  className={cn(
                    "flex flex-wrap items-center justify-between gap-1 rounded-xl px-3 py-2.5",
                    overflow > 0 ? "bg-destructive/10" : "bg-secondary",
                  )}
                >
                  <div className={cn("text-xs font-medium", overflow > 0 ? "text-destructive" : "text-secondary-foreground")}>
                    {overflow > 0 ? "分帳金額超出總額" : "我的份額"}
                    <span className="ml-1 opacity-70">
                      {overflow > 0 ? "，請調整金額" : `（${participants.length} 位對象分攤）`}
                    </span>
                  </div>
                  <div
                    className={cn(
                      "text-base font-extrabold tabular-nums",
                      overflow > 0 ? "text-destructive" : "text-secondary-foreground",
                    )}
                  >
                    {overflow > 0 ? `+$${overflow.toLocaleString("zh-TW")}` : `$${myShare.toLocaleString("zh-TW")}`}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
