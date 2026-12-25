import type { Backup } from "@/lib/backup-schema";

// Postgres takes at most 65,535 parameters per statement and a transaction
// row uses 17, so one INSERT for everything broke past ~3,800 transactions.
const ROWS_PER_INSERT = 1000;

export function inChunks<T>(rows: T[], size = ROWS_PER_INSERT): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < rows.length; i += size) chunks.push(rows.slice(i, i + size));
  return chunks;
}

// When each account in a backup was created. Backups made before accounts
// carried createdAt get the closest known date instead: an account is at
// least as old as the row it replaces (`current`), as its first entered
// transaction, and as the backup itself. Defaulting to "now" emptied every
// past month of the net-worth trend.
export function accountCreatedDates(backup: Backup, current: Map<string, Date>): Map<string, Date> {
  const firstEntry = new Map<string, number>();
  for (const t of backup.transactions) {
    if (!t.createdAt) continue;
    const at = Date.parse(t.createdAt);
    for (const id of [t.accountId, t.toAccountId]) {
      if (id && at < (firstEntry.get(id) ?? Infinity)) firstEntry.set(id, at);
    }
  }
  return new Map(
    backup.accounts.map((a, i) => {
      if (a.createdAt) return [a.id, new Date(a.createdAt)];
      const known = [current.get(a.id)?.getTime(), firstEntry.get(a.id), Date.parse(backup.exportedAt) + i];
      return [a.id, new Date(Math.min(...known.filter((n) => n !== undefined && !Number.isNaN(n)) as number[], Date.now()))];
    }),
  );
}
