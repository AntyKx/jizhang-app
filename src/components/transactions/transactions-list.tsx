"use client";

import { formatSignedAmount, signedAmount } from "@/lib/transactions/signed-amount";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { format, parse } from "date-fns";
import { ChevronDown, Repeat2, Scale, Trash2 } from "lucide-react";
import { CategoryIconBadge } from "@/components/category-icon";
import { CategoryPill } from "@/components/transactions/category-pill";
import { TripTag } from "@/components/trips/trip-field";
import { OTHER_COLOR } from "@/components/stats/chart-colors";
import { BearIllustration } from "@/components/bear-illustration";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@/components/ui/collapsible";
import { StaggerList } from "@/components/motion/stagger-list";
import { PaymentMethodIcon } from "@/components/transactions/payment-method-icon";
import {
  EditTransactionDialog,
  type EditableTransaction,
} from "@/components/record/edit-transaction-dialog";
import { SwipeToDelete } from "@/components/transactions/swipe-to-delete";
import { SettlementGroupRow } from "@/components/transactions/settlement-group-row";
import { groupSettlements, isSettlementGroup } from "@/lib/transactions/group-settlements";
import { deleteTransaction, loadMoreTransactions } from "@/app/(app)/transactions/actions";
import { isFail } from "@/lib/action-result";
import { AccountTypeIcon } from "@/components/accounts/account-type-icon";
import { cn } from "@/lib/utils";
import { toastDeletedTransaction, toastDeletedTransfer } from "@/lib/transactions/undo-delete";
import { TransferDialog } from "@/components/accounts/transfer-dialog";
import { EditAdjustmentDialog } from "@/components/accounts/edit-adjustment-dialog";
import type {
  Account,
  AccountInfo,
  Category,
  ListItem,
  RegularItem,
  TransactionsCursor,
  TransactionsFilter,
  TransferListItem,
} from "@/lib/transactions/list-types";

export type { Account, AccountInfo, Category, ListItem, RegularItem, TransferListItem };

// Also used by the calendar's day list, so a transfer or 餘額校正 reads (and
// can be deleted) the same way there as in every other list.
export function TransferRow({
  item,
  accountsById,
  accounts,
}: {
  item: TransferListItem;
  accountsById: Record<string, AccountInfo>;
  // Active accounts, for the edit dialog a tap opens.
  accounts: Account[];
}) {
  const router = useRouter();
  const [editOpen, setEditOpen] = useState(false);

  const from = accountsById[item.fromAccountId];
  const to = item.toAccountId ? accountsById[item.toAccountId] : undefined;
  const isAdjustment = item.type === "adjustment";

  async function handleDelete() {
    const result = await deleteTransaction(item.id);
    if (isFail(result)) {
      toast.error(result.error);
      return;
    }
    if (isAdjustment) toast.success("已刪除餘額校正，餘額已還原");
    else toastDeletedTransfer(item, () => router.refresh());
    router.refresh();
  }

  // Archived (or deleted) accounts aren't in `accounts`; their rows stay
  // delete-only rather than opening a picker that can't show them.
  function openEdit() {
    const ids = [item.fromAccountId, ...(item.toAccountId ? [item.toAccountId] : [])];
    if (!isAdjustment && !item.toAccountId) {
      toast.error("轉入帳戶已刪除，這筆轉帳無法編輯");
      return;
    }
    if (!ids.every((id) => accounts.some((a) => a.id === id))) {
      toast.error("帳戶已封存或刪除，這筆紀錄無法編輯");
      return;
    }
    setEditOpen(true);
  }

  if (isAdjustment) {
    const { text, isInflow } = formatSignedAmount({ type: "income", amount: item.amount });
    return (
      <>
      {editOpen && (
        <EditAdjustmentDialog
          open={editOpen}
          onOpenChange={setEditOpen}
          adjustment={{
            id: item.id,
            amount: item.amount,
            note: item.note,
            occurredAt: item.occurredAt,
            accountName: from?.name ?? null,
            currency: accounts.find((a) => a.id === item.fromAccountId)?.currency,
          }}
        />
      )}
      <SwipeToDelete
        actions={[
          {
            label: "刪除",
            icon: <Trash2 className="size-4" />,
            onClick: handleDelete,
            className: "bg-destructive text-white",
          },
        ]}
        onTap={openEdit}
      >
        <div className="flex items-center justify-between gap-3 px-4 py-3">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-6 w-6 shrink-0 items-center justify-center text-muted-foreground">
              <Scale className="h-5 w-5" />
            </div>
            <div className="flex min-w-0 flex-col gap-1">
              <div className="flex min-w-0 items-center gap-1.5 font-medium">
                <span className="shrink-0">餘額校正</span>
                {from && (
                  <span className="flex min-w-0 items-center gap-1 text-sm font-normal text-muted-foreground">
                    <AccountTypeIcon type={from.type} className="size-3.5 shrink-0" />
                    <span className="truncate">{from.name}</span>
                  </span>
                )}
              </div>
              <span className="truncate text-muted-foreground text-xs">
                {item.occurredAt}・不計入收支{item.note ? `・${item.note}` : ""}
              </span>
            </div>
          </div>
          <span className={cn("shrink-0 font-semibold tabular-nums", isInflow ? "text-income" : "text-destructive")}>
            {text}
          </span>
        </div>
      </SwipeToDelete>
      </>
    );
  }

  return (
    <>
    {editOpen && item.toAccountId && (
      <TransferDialog
        accounts={accounts}
        open={editOpen}
        onOpenChange={setEditOpen}
        editing={{
          id: item.id,
          fromAccountId: item.fromAccountId,
          toAccountId: item.toAccountId,
          amount: item.amount,
          feeAmount: item.feeAmount,
          note: item.note,
          occurredAt: item.occurredAt,
        }}
      />
    )}
    <SwipeToDelete
      actions={[
        {
          label: "刪除",
          icon: <Trash2 className="size-4" />,
          onClick: handleDelete,
          className: "bg-destructive text-white",
        },
      ]}
      onTap={openEdit}
    >
      <div className="flex items-center justify-between gap-3 px-4 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-6 w-6 shrink-0 items-center justify-center text-muted-foreground">
            <Repeat2 className="h-5 w-5" />
          </div>
          <div className="flex min-w-0 flex-col gap-1">
            <div className="flex min-w-0 items-center gap-1.5 font-medium">
              <span className="flex min-w-0 items-center gap-1">
                {from ? (
                  <>
                    <AccountTypeIcon type={from.type} className="size-3.5 shrink-0" />
                    <span className="truncate">{from.name}</span>
                  </>
                ) : (
                  "（已刪除帳戶）"
                )}
              </span>
              <span className="shrink-0 text-muted-foreground">→</span>
              <span className="flex min-w-0 items-center gap-1">
                {to ? (
                  <>
                    <AccountTypeIcon type={to.type} className="size-3.5 shrink-0" />
                    <span className="truncate">{to.name}</span>
                  </>
                ) : (
                  "（已刪除帳戶）"
                )}
              </span>
            </div>
            <span className="truncate text-muted-foreground text-xs">
              {item.occurredAt}
              {Number(item.feeAmount) > 0 ? `・手續費 ${Number(item.feeAmount).toLocaleString("zh-TW")}` : ""}
              {item.note ? `・${item.note}` : ""}
            </span>
          </div>
        </div>
        <span className="shrink-0 font-semibold tabular-nums">{Number(item.amount).toLocaleString("zh-TW")}</span>
      </div>
    </SwipeToDelete>
    </>
  );
}

function RegularRow({
  item,
  onSelect,
  onDelete,
}: {
  item: RegularItem;
  onSelect: () => void;
  onDelete: () => void;
}) {
  return (
    <SwipeToDelete
      actions={[
        {
          label: "刪除",
          icon: <Trash2 className="size-4" />,
          onClick: onDelete,
          className: "bg-destructive text-white",
        },
      ]}
      onTap={onSelect}
    >
      <div className="flex items-center justify-between gap-3 px-4 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <CategoryIconBadge
            icon={item.categoryIcon}
            color={item.categoryColor ?? OTHER_COLOR}
            className="h-8 w-8"
            iconClassName="h-4 w-4"
          />
          <div className="flex min-w-0 flex-col gap-1">
            {/* min-w-0 on every level down to the text itself — without it a
                long merchant/note just keeps wrapping across many lines
                instead of truncating, pushing the badge beside it down with
                it (CJK text can break between any two characters, so it
                wraps instead of overflowing even with no truncate at all). */}
            <div className="flex min-w-0 items-center gap-2">
              <span className="min-w-0 truncate font-medium">{item.merchant || item.note || "（無備註）"}</span>
              {item.categoryName && (
                <CategoryPill name={item.categoryName} color={item.categoryColor ?? OTHER_COLOR} />
              )}
              <TripTag tripId={item.tripId} />
              <PaymentMethodIcon method={item.paymentMethod} className="text-muted-foreground" />
            </div>
            <span className="truncate text-muted-foreground text-xs">
              {/* Title falls back to merchant -> note, so a note is
                  otherwise invisible whenever merchant is also set —
                  surface it here so editing 備註 always shows somewhere. */}
              {[item.merchant && item.note && item.note !== item.merchant ? item.note : null, item.occurredAt]
                .filter(Boolean)
                .join("・")}
            </span>
          </div>
        </div>
        <span
          className={cn(
            "shrink-0 font-semibold tabular-nums",
            formatSignedAmount(item).isInflow ? "text-income" : "text-destructive",
          )}
        >
          {formatSignedAmount(item).text}
        </span>
      </div>
    </SwipeToDelete>
  );
}

// yyyy-MM -> "2026 年 7 月" (matches the calendar page's month-header
// format), so the flat all-time list reads as scannable month blocks
// instead of one endless unlabeled feed.
function monthLabel(monthKey: string): string {
  return format(parse(monthKey, "yyyy-MM", new Date()), "yyyy 年 M 月");
}

export function TransactionsList({
  items: initialItems,
  categories,
  accounts,
  transferAccounts,
  accountsById,
  initialCursor,
  frequentSplitNames,
  filter,
  collapsibleMonths = false,
  emptyMessage = "還沒有任何交易紀錄。",
}: {
  items: ListItem[];
  categories: Category[];
  accounts: Account[];
  // Every active account, 不記入資產 ones included, for editing a transfer /
  // 餘額校正 tap (`accounts` leaves those out of the record pickers).
  transferAccounts?: Account[];
  accountsById: Record<string, AccountInfo>;
  initialCursor: TransactionsCursor | null;
  frequentSplitNames: string[];
  // Category/date-range narrowing carried over into "load more" so paging
  // stays inside the same filtered set the server already applied to
  // `items` — see /transactions's page.tsx.
  filter?: TransactionsFilter;
  // Year-long lists (an account's year view): each month header becomes a
  // toggle with that month's subtotal, and only the newest month starts
  // open. Searching opens every month so matches aren't hidden.
  collapsibleMonths?: boolean;
  emptyMessage?: string;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<RegularItem | null>(null);
  const [items, setItems] = useState(initialItems);
  const [cursor, setCursor] = useState(initialCursor);
  const [loadingMore, setLoadingMore] = useState(false);

  // `items`/`cursor` only read initialItems/initialCursor on first mount —
  // a parent re-render with a genuinely new server result (switching the
  // account's month, or any router.refresh() after a mutation) otherwise
  // left this list frozen on whatever it first loaded. Render-phase reset
  // (same pattern as EditTransactionDialog/AddSharedExpenseDialog) rather
  // than useEffect, so there's no stale-data flash before the sync runs.
  //
  // With extra pages already paged in, snapping back to the first page here
  // threw away the user's place — edit a row from three months back and the
  // list collapsed to the newest 50. Those pages are re-fetched instead (see
  // the effect below) and swapped in together, so the list keeps its length
  // and scroll position; the old rows stay on screen until then.
  const [extraPages, setExtraPages] = useState(0);
  const [resyncToken, setResyncToken] = useState(0);
  const [prevInitialItems, setPrevInitialItems] = useState(initialItems);
  if (initialItems !== prevInitialItems) {
    setPrevInitialItems(initialItems);
    if (extraPages === 0) {
      setItems(initialItems);
      setCursor(initialCursor);
    } else {
      setResyncToken((n) => n + 1);
    }
  }

  const filterKey = JSON.stringify(filter ?? {});
  useEffect(() => {
    if (resyncToken === 0) return;
    let cancelled = false;
    (async () => {
      let nextItems = initialItems;
      let nextCursor = initialCursor;
      for (let i = 0; i < extraPages && nextCursor; i++) {
        const page = await loadMoreTransactions(nextCursor, JSON.parse(filterKey));
        if (cancelled) return;
        nextItems = [...nextItems, ...page.items];
        nextCursor = page.nextCursor;
      }
      setItems(nextItems);
      setCursor(nextCursor);
    })().catch(() => {
      if (cancelled) return;
      setItems(initialItems);
      setCursor(initialCursor);
      setExtraPages(0);
    });
    return () => {
      cancelled = true;
    };
    // Only a new server result (resyncToken) should re-run this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resyncToken]);

  // Searching re-queries the server (filter.search) instead of only
  // filtering the pages already loaded — otherwise an older transaction
  // read as "找不到符合的交易" just because it hadn't been paged in yet.
  // Debounced; `searchSeq` drops responses that arrive after a newer
  // keystroke. Re-runs when initialItems changes so results pick up an
  // edit/delete's router.refresh().
  const trimmedQuery = query.trim();
  const [searchResults, setSearchResults] = useState<ListItem[] | null>(null);
  const [searchCursor, setSearchCursor] = useState<TransactionsCursor | null>(null);
  const searchSeq = useRef(0);
  useEffect(() => {
    const seq = ++searchSeq.current;
    if (!trimmedQuery) return;
    const timer = setTimeout(async () => {
      try {
        const page = await loadMoreTransactions(null, { ...JSON.parse(filterKey), search: trimmedQuery });
        if (seq !== searchSeq.current) return;
        setSearchResults(page.items);
        setSearchCursor(page.nextCursor);
      } catch {
        if (seq === searchSeq.current) toast.error("搜尋失敗，請稍後再試");
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [trimmedQuery, filterKey, initialItems]);

  async function handleLoadMore() {
    const activeCursor = trimmedQuery ? searchCursor : cursor;
    if (!activeCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      if (trimmedQuery) {
        const seq = searchSeq.current;
        const page = await loadMoreTransactions(activeCursor, { ...filter, search: trimmedQuery });
        if (seq !== searchSeq.current) return;
        setSearchResults((prev) => [...(prev ?? []), ...page.items]);
        setSearchCursor(page.nextCursor);
        return;
      }
      const page = await loadMoreTransactions(activeCursor, filter);
      setItems((prev) => [...prev, ...page.items]);
      setCursor(page.nextCursor);
      setExtraPages((n) => n + 1);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "載入更多交易失敗");
    } finally {
      setLoadingMore(false);
    }
  }

  async function handleDeleteRegular(item: RegularItem) {
    const result = await deleteTransaction(item.id);
    if (isFail(result)) {
      toast.error(result.error);
      return;
    }
    toastDeletedTransaction(item, () => router.refresh());
    router.refresh();
  }

  // Reaching the bottom loads the next page on its own; the button below
  // stays as the visible state (and a fallback if the observer never fires).
  const hasMore = Boolean(trimmedQuery ? searchResults !== null && searchCursor : cursor);
  const loadMoreRef = useRef(handleLoadMore);
  useEffect(() => {
    loadMoreRef.current = handleLoadMore;
  });
  const sentinelRef = useRef<HTMLDivElement>(null);
  const loadedCount = (trimmedQuery ? searchResults?.length : items.length) ?? 0;
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !hasMore) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) loadMoreRef.current();
      },
      { rootMargin: "400px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
    // Re-observed after each page so a still-visible sentinel fires again.
  }, [hasMore, loadedCount]);

  const searchableText = (item: ListItem) =>
    item.kind === "transaction"
      ? [item.merchant, item.note, item.categoryName]
      : [item.note, accountsById[item.fromAccountId]?.name, item.toAccountId ? accountsById[item.toAccountId]?.name : null];

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    // Server results once they arrive; until then, an instant local match
    // over what's already loaded so typing doesn't blank the list.
    if (searchResults) return searchResults;
    return items.filter((item) => searchableText(item).some((field) => field?.toLowerCase().includes(q)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, query, accountsById, searchResults]);

  // `filtered` is already sorted newest-first, so grouping consecutive
  // same-month items in one pass preserves that order — no separate sort
  // needed.
  const monthGroups = useMemo(() => {
    const groups: { monthKey: string; items: ListItem[] }[] = [];
    for (const item of filtered) {
      const monthKey = item.occurredAt.slice(0, 7);
      const last = groups[groups.length - 1];
      if (last && last.monthKey === monthKey) last.items.push(item);
      else groups.push({ monthKey, items: [item] });
    }
    return groups;
  }, [filtered]);

  if (items.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 py-8 text-center">
        <BearIllustration name="spending" size={96} />
        <p className="text-muted-foreground text-sm">{emptyMessage}</p>
      </div>
    );
  }

  const editableTransaction: EditableTransaction | null = selected
    ? {
        id: selected.id,
        type: selected.type,
        amount: selected.amount,
        categoryId: selected.categoryId,
        paymentMethod: selected.paymentMethod as EditableTransaction["paymentMethod"],
        accountId: selected.accountId,
        merchant: selected.merchant,
        note: selected.note,
        occurredAt: selected.occurredAt,
        isSharedExpense: selected.isSharedExpense,
        splitParticipants: selected.splitParticipants,
        splitLocked: selected.splitLocked,
        tripId: selected.tripId,
      }
    : null;

  return (
    <div className="flex flex-col gap-4">
      <Input
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          // Drop the previous query's server results — the local match
          // stands in until this query's own results arrive.
          setSearchResults(null);
          setSearchCursor(null);
        }}
        placeholder="搜尋商家、備註、分類、帳戶或金額"
      />

      {filtered.length === 0 ? (
        <div className="flex flex-col items-center gap-2 py-8 text-center">
          <BearIllustration name="search" size={96} />
          <p className="text-muted-foreground text-sm">{trimmedQuery && searchResults === null ? "搜尋中…" : "找不到符合的交易。"}</p>
        </div>
      ) : (
        <StaggerList key={query} className={cn("flex flex-col", collapsibleMonths ? "gap-1" : "gap-6")}>
          {monthGroups.map((group, index) => {
            const rows = (
              <>
              {/* Grouped PER MONTH BUCKET, not once over the whole flat list
                  — structurally guarantees a settlement group can never span
                  two month headers, even if a settlement transaction's date
                  is later edited into a different month (grouping-within-
                  month just can't merge across arrays it never sees together;
                  it degrades to two smaller/singleton groups instead). */}
              <div className="flex flex-col divide-y">
                {groupSettlements(group.items).map((node) =>
                  isSettlementGroup(node) ? (
                    <SettlementGroupRow
                      key={node.groupId}
                      label={node.label}
                      total={node.items.reduce((sum, i) => sum + (i.kind === "transaction" ? signedAmount(i) : 0), 0)}
                      count={node.items.length}
                      // A settlement group can only ever contain RegularItem
                      // (never TransferListItem — a transfer's
                      // linkedSharedExpenseId is always null, so it can never
                      // satisfy groupSettlements' grouping condition), but
                      // the array's static type is still the ListItem union.
                      categoryIcon={node.items.find((i) => i.kind === "transaction")?.categoryIcon ?? null}
                      categoryColor={node.items.find((i) => i.kind === "transaction")?.categoryColor ?? null}
                    >
                      {node.items.map((item) =>
                        item.kind === "transfer" ? (
                          <TransferRow key={item.id} item={item} accountsById={accountsById} accounts={transferAccounts ?? accounts} />
                        ) : (
                          <RegularRow
                            key={item.id}
                            item={item}
                            onSelect={() => setSelected(item)}
                            onDelete={() => handleDeleteRegular(item)}
                          />
                        ),
                      )}
                    </SettlementGroupRow>
                  ) : node.kind === "transfer" ? (
                    <TransferRow key={node.id} item={node} accountsById={accountsById} accounts={transferAccounts ?? accounts} />
                  ) : (
                    <RegularRow
                      key={node.id}
                      item={node}
                      onSelect={() => setSelected(node)}
                      onDelete={() => handleDeleteRegular(node)}
                    />
                  ),
                )}
              </div>
              </>
            );
            if (!collapsibleMonths) {
              return (
                <div key={group.monthKey} className="flex flex-col gap-2">
                  <span className="text-sm font-semibold text-muted-foreground">{monthLabel(group.monthKey)}</span>
                  {rows}
                </div>
              );
            }
            const regular = group.items.filter((i) => i.kind === "transaction");
            const income = regular.filter((i) => i.type === "income").reduce((sum, i) => sum + Number(i.amount), 0);
            const expense = regular.filter((i) => i.type === "expense").reduce((sum, i) => sum + Number(i.amount), 0);
            return (
              <Collapsible key={group.monthKey} defaultOpen={index === 0 || !!query.trim()}>
                <CollapsibleTrigger className="group justify-between border-b py-2 text-sm hover:text-muted-foreground">
                  <span className="font-semibold text-foreground">{monthLabel(group.monthKey)}</span>
                  <span className="flex items-center gap-2 tabular-nums">
                    {income > 0 && <span className="text-income">收 {income.toLocaleString("zh-TW")}</span>}
                    {expense !== 0 && <span className="text-destructive">支 {expense.toLocaleString("zh-TW")}</span>}
                    <span>{group.items.length} 筆</span>
                    <ChevronDown className="size-4 transition-transform group-data-[panel-open]:rotate-180" />
                  </span>
                </CollapsibleTrigger>
                <CollapsiblePanel>{rows}</CollapsiblePanel>
              </Collapsible>
            );
          })}
        </StaggerList>
      )}

      {hasMore && (
        <div ref={sentinelRef} className="flex justify-center">
          <Button variant="outline" disabled={loadingMore} onClick={handleLoadMore}>
            {loadingMore ? "載入中…" : "載入更多"}
          </Button>
        </div>
      )}

      <EditTransactionDialog
        transaction={editableTransaction}
        categories={categories}
        accounts={accounts}
        frequentSplitNames={frequentSplitNames}
        open={selected !== null}
        onOpenChange={(open) => !open && setSelected(null)}
        onSaved={() => router.refresh()}
      />
    </div>
  );
}
