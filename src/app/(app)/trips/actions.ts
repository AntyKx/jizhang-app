"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray, notInArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { transactions, trips } from "@/db/schema";
import { requireUserId } from "@/lib/auth";
import { hasCoreAccess, isDevAdmin } from "@/lib/entitlements";
import { fail } from "@/lib/action-result";
import { countTrips, FREE_TRIP_LIMIT, TRIP_COLORS, TRIPS_FOR_EVERYONE } from "@/lib/trips";
import { revalidateTransactionPaths } from "@/lib/transactions/delete-row";

const tripSchema = z
  .object({
    name: z.string().trim().min(1, "請輸入旅程名稱").max(40),
    place: z.string().trim().max(40).optional(),
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    color: z.enum(Object.keys(TRIP_COLORS) as [keyof typeof TRIP_COLORS]),
    // TWD; null/0 = no budget.
    budget: z.number().min(0).max(1e10).nullable().optional(),
  })
  .refine((v) => v.endDate >= v.startDate, { message: "回程日期不能早於出發日期" });

export type TripInput = z.input<typeof tripSchema>;

const budgetValue = (b: number | null | undefined) => (b ? String(Math.round(b * 100) / 100) : null);

async function requireTripsUser() {
  const userId = await requireUserId();
  if (!TRIPS_FOR_EVERYONE && !isDevAdmin(userId)) throw new Error("not available");
  return userId;
}

function revalidateTrips() {
  // The (app) layout hands the trip list to every form and row.
  revalidatePath("/", "layout");
  revalidateTransactionPaths();
}

export async function createTrip(input: TripInput) {
  const userId = await requireTripsUser();
  const parsed = tripSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "資料有誤");
  if (!(await hasCoreAccess(userId)) && (await countTrips(userId)) >= FREE_TRIP_LIMIT) {
    return fail("免費版可以建立 1 個旅程，解鎖後不限數量");
  }
  const [row] = await db
    .insert(trips)
    .values({ userId, ...parsed.data, place: parsed.data.place || null, budget: budgetValue(parsed.data.budget) })
    .returning({ id: trips.id });
  revalidateTrips();
  return { id: row.id };
}

export async function updateTrip(id: string, input: TripInput) {
  const userId = await requireTripsUser();
  const parsed = tripSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "資料有誤");
  await db
    .update(trips)
    .set({ ...parsed.data, place: parsed.data.place || null, budget: budgetValue(parsed.data.budget) })
    .where(and(eq(trips.id, id), eq(trips.userId, userId)));
  revalidateTrips();
}

// Deleting a trip only untags its records (FK is ON DELETE SET NULL).
export async function deleteTrip(id: string) {
  const userId = await requireTripsUser();
  await db.delete(trips).where(and(eq(trips.id, id), eq(trips.userId, userId)));
  revalidateTrips();
}

// The 加入以前的交易 screen: `ids` is the full set that should belong to this
// trip among `shownIds` (the rows that screen listed). Rows it listed but
// left unticked leave the trip; rows it never showed are untouched.
export async function setTripTransactions(tripId: string, shownIds: string[], ids: string[]) {
  const userId = await requireTripsUser();
  const [trip] = await db
    .select({ id: trips.id })
    .from(trips)
    .where(and(eq(trips.id, tripId), eq(trips.userId, userId)));
  if (!trip) return fail("找不到這個旅程");
  const shown = z.array(z.string().uuid()).max(2000).parse(shownIds);
  const picked = z.array(z.string().uuid()).max(2000).parse(ids).filter((id) => shown.includes(id));
  const ops = [];
  if (picked.length > 0) {
    ops.push(
      db
        .update(transactions)
        .set({ tripId })
        .where(and(eq(transactions.userId, userId), inArray(transactions.id, picked))),
    );
  }
  const dropped = shown.filter((id) => !picked.includes(id));
  if (dropped.length > 0) {
    ops.push(
      db
        .update(transactions)
        .set({ tripId: null })
        .where(
          and(
            eq(transactions.userId, userId),
            eq(transactions.tripId, tripId),
            inArray(transactions.id, dropped),
            picked.length > 0 ? notInArray(transactions.id, picked) : undefined,
          ),
        ),
    );
  }
  if (ops.length > 0) await db.batch(ops as [(typeof ops)[number], ...(typeof ops)[number][]]);
  revalidateTrips();
  revalidatePath(`/trips/${tripId}`);
  // The whole trip's count, including tagged rows outside the window that
  // screen listed (an early booking tagged from the edit form).
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, userId),
        eq(transactions.tripId, tripId),
        inArray(transactions.type, ["expense", "income"]),
      ),
    );
  return { count: row?.n ?? picked.length };
}
