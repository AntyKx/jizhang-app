"use server";

import { gunzipSync } from "node:zlib";
import { and, eq, inArray } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import {
  accounts,
  aiUsageEvents,
  budgets,
  categories,
  monthlyReports,
  recurringRules,
  savingsGoals,
  sharedExpenses,
  transactions,
  uiEvents,
  userSettings,
  trips,
} from "@/db/schema";
import { requireUserId } from "@/lib/auth";
import { EXPORT_KINDS, signExportToken, type ExportKind } from "@/lib/export-link";
import { hasCoreAccess } from "@/lib/entitlements";
import { backupSchema, type Backup } from "@/lib/backup-schema";
import { accountCreatedDates, inChunks } from "@/lib/backup-restore";
import {
  deleteAllSnapshots,
  FREE_RETENTION_DAYS,
  PAID_RETENTION_DAYS,
  readSnapshot,
  retentionCutoff,
} from "@/lib/backup-snapshots";
import { getTodayInTaipei } from "@/lib/date";
import { fail } from "@/lib/action-result";

// The neon-http driver has no interactive `db.transaction`, but does support
// `db.batch([...])` — multiple statements sent as one request and executed
// atomically by Neon. FK order is preserved (children before the parents
// they reference) even though these all commit together.
function deleteLedgerContent(userId: string) {
  return [
    db.delete(sharedExpenses).where(eq(sharedExpenses.userId, userId)),
    db.delete(transactions).where(eq(transactions.userId, userId)),
    db.delete(trips).where(eq(trips.userId, userId)),
    db.delete(recurringRules).where(eq(recurringRules.userId, userId)),
    db.delete(budgets).where(eq(budgets.userId, userId)),
    db.delete(savingsGoals).where(eq(savingsGoals.userId, userId)),
    db.delete(accounts).where(eq(accounts.userId, userId)),
    db.delete(categories).where(eq(categories.userId, userId)),
    // Written from the ledger, so it goes with it.
    db.delete(monthlyReports).where(eq(monthlyReports.userId, userId)),
  ] as const;
}

// 資料與備份 → 刪除所有資料: wipes the ledger itself (and its cloud
// snapshots, which are full copies of it) but keeps the account — so the
// user_settings row survives with its purchase/trial fields intact (only
// preferences reset). Deleting that row here used to silently revoke a paid
// unlock and let the next page load start a fresh trial. AI usage
// events are metering, not ledger content, and stay too — otherwise this
// doubled as a way to reset the monthly AI quota.
export async function deleteAllUserData() {
  const userId = await requireUserId();

  await db.batch([
    ...deleteLedgerContent(userId),
    db
      .update(userSettings)
      .set({ baseCurrency: "TWD", monthStartDay: 1, defaultAccountId: null })
      .where(eq(userSettings.userId, userId)),
  ]);
  await deleteAllSnapshots(userId);

  revalidatePath("/", "layout");
}

// 帳號設定 → 刪除帳號: everything this user has, including settings,
// purchase records, AI usage history, and cloud snapshots — /privacy
// promises account deletion covers all of it. Runs before the Clerk user is
// deleted (see account-settings.tsx), while the request is still
// authenticated. A Play purchase isn't lost: it stays tied to the Google
// account and comes back via 恢復購買 on a new sign-up.
export async function deleteAccountData() {
  const userId = await requireUserId();

  await db.batch([
    ...deleteLedgerContent(userId),
    db.delete(aiUsageEvents).where(eq(aiUsageEvents.userId, userId)),
    db.delete(uiEvents).where(eq(uiEvents.userId, userId)),
    db.delete(userSettings).where(eq(userSettings.userId, userId)),
  ]);
  await deleteAllSnapshots(userId);
}

// Replace-style restore, applied as a single all-or-nothing batch: either
// the backup fully lands or the account is untouched. `userSettings` is
// intentionally never deleted — only the
// content-safe fields (baseCurrency/monthStartDay) are ever touched, via a
// scoped upsert, so a restore can never grant/revoke a purchase or
// subscription. Every inserted row gets the *current* session's
// userId injected fresh — the file's own contents never carry one, and even
// if they did it would be ignored, so an uploaded backup can never write
// into another account's data.
async function applyBackup(userId: string, parsed: Backup) {
  const currentAccounts = await db
    .select({ id: accounts.id, createdAt: accounts.createdAt })
    .from(accounts)
    .where(eq(accounts.userId, userId));
  const createdDates = accountCreatedDates(parsed, new Map(currentAccounts.map((a) => [a.id, a.createdAt])));

  // Wipe and reload in ONE batch, so a restore is all-or-nothing. Splitting
  // them (an atomic wipe followed by sequential inserts) meant a failure
  // partway through the insert phase left the account holding a half-loaded
  // ledger with its original data already gone — the worst possible outcome
  // for the one operation people reach for when something has already gone
  // wrong. Ordering inside the array is preserved by Neon, so deletes run
  // children-before-parents and inserts run parents-before-children.
  //
  // The array is built dynamically (empty tables are skipped, since
  // .values([]) is invalid) and cast at the call, because db.batch()'s
  // signature wants a fixed-length tuple purely to type the *results* —
  // which this caller ignores. The 7 deletes guarantee it's never empty.
  const ops: BatchItem<"pg">[] = [
    db.delete(sharedExpenses).where(eq(sharedExpenses.userId, userId)),
    db.delete(transactions).where(eq(transactions.userId, userId)),
    db.delete(trips).where(eq(trips.userId, userId)),
    db.delete(recurringRules).where(eq(recurringRules.userId, userId)),
    db.delete(budgets).where(eq(budgets.userId, userId)),
    db.delete(savingsGoals).where(eq(savingsGoals.userId, userId)),
    db.delete(accounts).where(eq(accounts.userId, userId)),
    db.delete(categories).where(eq(categories.userId, userId)),
  ];
  const restoredTrips = parsed.trips ?? [];
  const restoredTripIds = new Set(restoredTrips.map((t) => t.id));
  if (restoredTrips.length > 0) {
    ops.push(db.insert(trips).values(restoredTrips.map((t) => ({ ...t, userId }))));
  }

  if (parsed.categories.length > 0) {
    ops.push(
      db.insert(categories).values(
        // 固定 only ever applies to expense categories (see schema.ts).
        parsed.categories.map((c) => ({ ...c, isFixed: c.type === "expense" && c.isFixed, userId })),
      ),
    );
  }
  if (parsed.accounts.length > 0) {
    ops.push(
      db.insert(accounts).values(parsed.accounts.map((a) => ({ ...a, userId, createdAt: createdDates.get(a.id) }))),
    );
  }
  if (parsed.recurringRules.length > 0) {
    ops.push(db.insert(recurringRules).values(parsed.recurringRules.map((r) => ({ ...r, userId }))));
  }
  if (parsed.transactions.length > 0) {
    // One INSERT gives every row the same default createdAt, which loses
    // same-day ordering and leaves the paged list's tiebreaker with nothing
    // to break ties on. Rows keep their own createdAt when the backup has
    // one; older backups get distinct, file-ordered timestamps instead.
    const restoredAt = Date.now();
    const rows = parsed.transactions.map((t, i) => {
      // linkedSharedExpenseId points at a shared_expenses row that isn't
      // inserted yet (the two tables reference each other) — it's set
      // by the updates after that insert, below.
      return {
        ...t,
        linkedSharedExpenseId: undefined,
        // A trip missing from the backup would fail the FK and abort
        // the restore; the row just comes back untagged instead.
        tripId: t.tripId && restoredTripIds.has(t.tripId) ? t.tripId : null,
        userId,
        createdAt: t.createdAt ? new Date(t.createdAt) : new Date(restoredAt + i),
      };
    });
    for (const chunk of inChunks(rows)) ops.push(db.insert(transactions).values(chunk));
  }
  if (parsed.budgets.length > 0) {
    ops.push(db.insert(budgets).values(parsed.budgets.map((b) => ({ ...b, userId }))));
  }
  if (parsed.savingsGoals.length > 0) {
    ops.push(db.insert(savingsGoals).values(parsed.savingsGoals.map((g) => ({ ...g, userId }))));
  }
  if (parsed.sharedExpenses.length > 0) {
    for (const chunk of inChunks(parsed.sharedExpenses)) {
      ops.push(db.insert(sharedExpenses).values(chunk.map((s) => ({ ...s, userId }))));
    }
  }
  // Re-link settlement transactions to the split event they reimbursed, now
  // that both sides exist. Grouped per event so it's one update per event,
  // and a link to an event that isn't in this backup is dropped rather than
  // failing the foreign key and aborting the whole restore.
  const restoredSharedIds = new Set(parsed.sharedExpenses.map((s) => s.id));
  const settlementIdsByEvent = new Map<string, string[]>();
  for (const t of parsed.transactions) {
    if (!t.linkedSharedExpenseId || !restoredSharedIds.has(t.linkedSharedExpenseId)) continue;
    const ids = settlementIdsByEvent.get(t.linkedSharedExpenseId) ?? [];
    ids.push(t.id);
    settlementIdsByEvent.set(t.linkedSharedExpenseId, ids);
  }
  for (const [sharedExpenseId, transactionIds] of settlementIdsByEvent) {
    ops.push(
      db
        .update(transactions)
        .set({ linkedSharedExpenseId: sharedExpenseId })
        .where(and(eq(transactions.userId, userId), inArray(transactions.id, transactionIds))),
    );
  }

  if (parsed.settings) {
    const { baseCurrency, monthStartDay } = parsed.settings;
    // Only carried over when the account it points at is actually part of
    // this same backup — a dangling id would fail the FK and abort the
    // whole restore over a preference that just falls back to "自動".
    const restoredAccountIds = new Set(parsed.accounts.map((a) => a.id));
    const defaultAccountId =
      parsed.settings.defaultAccountId && restoredAccountIds.has(parsed.settings.defaultAccountId)
        ? parsed.settings.defaultAccountId
        : null;
    ops.push(
      db
        .insert(userSettings)
        .values({ userId, baseCurrency, monthStartDay, defaultAccountId })
        .onConflictDoUpdate({
          target: userSettings.userId,
          set: { baseCurrency, monthStartDay, defaultAccountId },
        }),
    );
  }

  try {
    await db.batch(ops as [BatchItem<"pg">, ...BatchItem<"pg">[]]);
  } catch (err) {
    // Nothing was applied — the whole batch rolled back — so the account is
    // exactly as it was before the attempt, which is what makes it safe to
    // just tell the user to try again.
    console.error("[restoreBackup] failed:", err);
    return fail("還原失敗，資料維持原狀，請確認備份檔案後再試一次");
  }

  revalidatePath("/", "layout");
}

// Restore from a file the user uploaded themselves. Free for everyone —
// recovering your own data was never what the core unlock is for (see the
// same reasoning on /api/export/backup); what it buys is how far back the
// cloud snapshots below reach.
// `file` in the form is the backup JSON, gzipped when the browser can.
export async function restoreBackup(formData: FormData) {
  const userId = await requireUserId();

  let parsed;
  try {
    const file = formData.get("file");
    if (!(file instanceof Blob)) throw new Error("missing file");
    const bytes = Buffer.from(await file.arrayBuffer());
    const gzipped = bytes[0] === 0x1f && bytes[1] === 0x8b;
    // Capped so a tiny crafted file can't unpack into gigabytes.
    const json = (gzipped ? gunzipSync(bytes, { maxOutputLength: 64 * 1024 * 1024 }) : bytes).toString("utf8");
    parsed = backupSchema.parse(JSON.parse(json));
  } catch {
    return fail("備份檔案格式錯誤，無法還原");
  }

  return applyBackup(userId, parsed);
}

// Restore from one of the nightly cloud snapshots. `day` is only ever used
// to address a blob under this session's own userId prefix, so it can't be
// pointed at another account's snapshot.
export async function restoreFromSnapshot(day: string) {
  const userId = await requireUserId();

  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return fail("備份日期格式錯誤");

  // Enforced here rather than relying on pruning having already run: a
  // snapshot can outlive the window between nightly passes, or after a
  // downgrade, and it must not become reachable just because cleanup
  // hasn't caught up.
  const unlocked = await hasCoreAccess(userId);
  if (day < retentionCutoff(getTodayInTaipei(), unlocked)) {
    return fail(
      unlocked
        ? `只能還原最近 ${PAID_RETENTION_DAYS} 天內的雲端備份`
        : `免費版只能還原最近 ${FREE_RETENTION_DAYS} 天內的雲端備份，解鎖後可回到 ${PAID_RETENTION_DAYS} 天前`,
    );
  }

  let contents: string | null;
  try {
    contents = await readSnapshot(userId, day);
  } catch (err) {
    console.error("[restoreFromSnapshot] read failed:", err);
    return fail("讀取雲端備份失敗，請稍後再試");
  }
  if (!contents) return fail("找不到這一天的備份");

  let parsed;
  try {
    parsed = backupSchema.parse(JSON.parse(contents));
  } catch {
    // A snapshot this app wrote itself failing validation means the backup
    // format moved on without a migration — worth surfacing plainly rather
    // than blaming the user's file, since there is no user file here.
    console.error("[restoreFromSnapshot] snapshot failed schema validation:", day);
    return fail("這份雲端備份的格式無法解析，請改用手動備份檔還原");
  }

  return applyBackup(userId, parsed);
}

// For the Android app only: a signed link the phone's browser can download
// from (see lib/export-link.ts). On bearledger.app rather than the app's own
// host, because Capacitor keeps navigations to its own host inside the
// WebView — which is exactly where downloads don't work.
// `params` carries the export's own options (the receipt's period/theme);
// the token only vouches for who and which kind.
export async function getExportLink(kind: ExportKind, params?: Record<string, string>) {
  const userId = await requireUserId();
  if (!EXPORT_KINDS.includes(kind)) throw new Error("invalid export");
  const query = new URLSearchParams({ ...params, t: signExportToken(userId, kind) });
  return `https://bearledger.app/api/export/${kind}?${query}`;
}
