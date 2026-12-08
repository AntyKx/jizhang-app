import { and, eq, gte, inArray, lte } from "drizzle-orm";
import { getTripTransactions } from "@/lib/trips";
import { db } from "@/db";
import { categories, transactions } from "@/db/schema";
import type { StatsRange } from "@/lib/stats/range";

// 收支收據 — one month or one year of income/expense squeezed into a single
// shareable picture (rendered by /api/export/receipt). Plain sums, no AI.

// Dev account only until tested on real data; flip to open it to every
// unlocked user (/receipt and its link on /data-export both follow it).
export const RECEIPT_FOR_EVERYONE = true;

export type ReceiptLine = { name: string; amount: number };
export type ReceiptMonth = { month: number; income: number; expense: number };

export type ReceiptData = {
  expenseTotal: number;
  incomeTotal: number;
  expenseLines: ReceiptLine[];
  incomeLines: ReceiptLine[];
  txCount: number;
  // Year receipts only: one row per month, Jan–Dec.
  months: ReceiptMonth[] | null;
};

// Beyond this many categories the rest fold into one "其他 N 項" line, so
// the picture stays a readable length.
const MAX_LINES = { expense: 8, income: 5 } as const;

function toLines(totals: Map<string, number>, max: number): ReceiptLine[] {
  // A split reimbursement is a negative expense in the original category, so
  // a category can net to ≤ 0 in a month; leave those off the list (same as
  // the stats donut) — the total above still includes them.
  const sorted = [...totals.entries()]
    .filter(([, amount]) => amount > 0.005)
    .sort((a, b) => b[1] - a[1])
    .map(([name, amount]) => ({ name, amount }));
  if (sorted.length <= max) return sorted;
  const kept = sorted.slice(0, max - 1);
  const rest = sorted.slice(max - 1);
  kept.push({ name: `其他 ${rest.length} 項`, amount: rest.reduce((s, l) => s + l.amount, 0) });
  return kept;
}

// What a locked user sees on /receipt: made-up numbers, so the picture
// shows what they'd get without handing out the paid export itself.
export function sampleReceiptData(range: StatsRange): ReceiptData {
  const expenseLines = [
    { name: "餐飲", amount: 9860 },
    { name: "購物", amount: 5420 },
    { name: "居家", amount: 4200 },
    { name: "交通", amount: 2380 },
    { name: "娛樂", amount: 1650 },
    { name: "醫療", amount: 580 },
  ];
  const incomeLines = [
    { name: "薪資", amount: 42000 },
    { name: "獎金", amount: 3000 },
  ];
  const scale = range.unit === "year" ? 12 : 1;
  const times = (lines: ReceiptLine[]) => lines.map((l) => ({ ...l, amount: l.amount * scale }));
  const sum = (lines: ReceiptLine[]) => lines.reduce((s, l) => s + l.amount, 0) * scale;
  return {
    expenseTotal: sum(expenseLines),
    incomeTotal: sum(incomeLines),
    expenseLines: times(expenseLines),
    incomeLines: times(incomeLines),
    txCount: 58 * scale,
    months:
      range.unit === "year"
        ? Array.from({ length: 12 }, (_, i) => ({ month: i + 1, income: 45000, expense: 22000 + ((i * 3700) % 9000) }))
        : null,
  };
}

export async function getReceiptData(userId: string, range: StatsRange): Promise<ReceiptData> {
  const rows = await db
    .select({
      type: transactions.type,
      amount: transactions.amount,
      exchangeRate: transactions.exchangeRate,
      occurredAt: transactions.occurredAt,
      categoryName: categories.name,
    })
    .from(transactions)
    .leftJoin(categories, eq(transactions.categoryId, categories.id))
    .where(
      and(
        eq(transactions.userId, userId),
        inArray(transactions.type, ["income", "expense"]),
        gte(transactions.occurredAt, range.startStr),
        lte(transactions.occurredAt, range.endStr),
      ),
    );

  const expenseByCat = new Map<string, number>();
  const incomeByCat = new Map<string, number>();
  const months: ReceiptMonth[] | null =
    range.unit === "year" ? Array.from({ length: 12 }, (_, i) => ({ month: i + 1, income: 0, expense: 0 })) : null;
  let expenseTotal = 0;
  let incomeTotal = 0;

  for (const r of rows) {
    const amount = Number(r.amount) * Number(r.exchangeRate);
    const name = r.categoryName ?? "未分類";
    const bucket = months?.[Number(r.occurredAt.slice(5, 7)) - 1];
    if (r.type === "expense") {
      expenseTotal += amount;
      expenseByCat.set(name, (expenseByCat.get(name) ?? 0) + amount);
      if (bucket) bucket.expense += amount;
    } else {
      incomeTotal += amount;
      incomeByCat.set(name, (incomeByCat.get(name) ?? 0) + amount);
      if (bucket) bucket.income += amount;
    }
  }

  return {
    expenseTotal,
    incomeTotal,
    expenseLines: toLines(expenseByCat, MAX_LINES.expense),
    incomeLines: toLines(incomeByCat, MAX_LINES.income),
    txCount: rows.length,
    months,
  };
}

// 旅程 receipt: every record filed under the trip (出發前 bookings included),
// by category. Same netting as the month receipt — a refund booked as a
// negative expense comes off its category.
export async function getTripReceiptData(userId: string, tripId: string): Promise<ReceiptData> {
  const rows = await getTripTransactions(userId, tripId);
  const expenseByCat = new Map<string, number>();
  const incomeByCat = new Map<string, number>();
  let expenseTotal = 0;
  let incomeTotal = 0;
  for (const r of rows) {
    const name = r.categoryName ?? "未分類";
    if (r.type === "expense") {
      expenseTotal += r.amount;
      expenseByCat.set(name, (expenseByCat.get(name) ?? 0) + r.amount);
    } else {
      incomeTotal += r.amount;
      incomeByCat.set(name, (incomeByCat.get(name) ?? 0) + r.amount);
    }
  }
  return {
    expenseTotal,
    incomeTotal,
    expenseLines: toLines(expenseByCat, MAX_LINES.expense),
    incomeLines: toLines(incomeByCat, MAX_LINES.income),
    txCount: rows.length,
    months: null,
  };
}

// Locked users' 旅程 receipt preview: made-up trip spending.
export function sampleTripReceiptData(): ReceiptData {
  const expenseLines = [
    { name: "住宿", amount: 12800 },
    { name: "交通", amount: 6400 },
    { name: "餐飲", amount: 5200 },
    { name: "購物", amount: 3100 },
    { name: "門票", amount: 1600 },
  ];
  return {
    expenseTotal: expenseLines.reduce((s, l) => s + l.amount, 0),
    incomeTotal: 1500,
    expenseLines,
    incomeLines: [{ name: "退款", amount: 1500 }],
    txCount: 37,
    months: null,
  };
}
