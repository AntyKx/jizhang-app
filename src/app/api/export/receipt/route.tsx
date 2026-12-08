import { NextResponse } from "next/server";
import { resolveExportUser } from "@/lib/export-link";
import { requireCoreAccessApi } from "@/lib/entitlements";
import { resolveStatsRange } from "@/lib/stats/range";
import { getReceiptData, getTripReceiptData, sampleReceiptData, sampleTripReceiptData } from "@/lib/receipt";
import { isReceiptVariant, periodReceiptHead, renderReceipt, tripReceiptHead } from "@/lib/receipt-image";
import { getTrip } from "@/lib/trips";

// 收支收據 as a PNG. ?range=month|year&date=yyyy-MM-dd&palette=<theme>, or
// ?trip=<id>&palette=<theme> for one 旅程.
// Inline by default (the /receipt preview <img>); ?download=1 makes it an
// attachment, which is what the Android app's phone-browser hand-off uses.
export async function GET(request: Request) {
  const userId = await resolveExportUser(request, "receipt");
  if (!userId) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { searchParams } = new URL(request.url);
  // ?sample=1 is the made-up preview locked users see; only the real
  // receipt needs the unlock.
  const sample = searchParams.get("sample") === "1";
  if (!sample) {
    const gate = await requireCoreAccessApi(userId);
    if (gate) return gate;
  }

  const paletteParam = searchParams.get("palette");
  const variant = isReceiptVariant(paletteParam) ? paletteParam : "default";
  const download = searchParams.get("download") === "1";

  const tripId = searchParams.get("trip");
  if (tripId !== null) {
    const trip = /^[0-9a-f-]{36}$/i.test(tripId) ? await getTrip(userId, tripId) : null;
    if (!trip) return NextResponse.json({ error: "找不到這個旅程" }, { status: 404 });
    const data = sample ? sampleTripReceiptData() : await getTripReceiptData(userId, trip.id);
    try {
      return await renderReceipt(tripReceiptHead(trip, data), data, variant, download);
    } catch {
      return NextResponse.json({ error: "收據產生失敗，請稍後再試" }, { status: 502 });
    }
  }

  const range = resolveStatsRange({
    range: searchParams.get("range") === "year" ? "year" : "month",
    date: searchParams.get("date") ?? undefined,
  });
  const data = sample ? sampleReceiptData(range) : await getReceiptData(userId, range);
  try {
    return await renderReceipt(periodReceiptHead(range, data), data, variant, download);
  } catch {
    return NextResponse.json({ error: "收據產生失敗，請稍後再試" }, { status: 502 });
  }
}
