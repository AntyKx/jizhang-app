import { NextResponse } from "next/server";
import { resolveExportUser } from "@/lib/export-link";
import { requireCoreAccessApi } from "@/lib/entitlements";
import { resolveStatsRange } from "@/lib/stats/range";
import { getReceiptData } from "@/lib/receipt";
import { isReceiptVariant, renderReceipt } from "@/lib/receipt-image";

// 收支收據 as a PNG. ?range=month|year&date=yyyy-MM-dd&palette=<theme>.
// Inline by default (the /receipt preview <img>); ?download=1 makes it an
// attachment, which is what the Android app's phone-browser hand-off uses.
export async function GET(request: Request) {
  const userId = await resolveExportUser(request, "receipt");
  if (!userId) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const gate = await requireCoreAccessApi(userId);
  if (gate) return gate;

  const { searchParams } = new URL(request.url);
  const range = resolveStatsRange({
    range: searchParams.get("range") === "year" ? "year" : "month",
    date: searchParams.get("date") ?? undefined,
  });
  const paletteParam = searchParams.get("palette");
  const variant = isReceiptVariant(paletteParam) ? paletteParam : "default";
  const data = await getReceiptData(userId, range);
  try {
    return await renderReceipt(range, data, variant, searchParams.get("download") === "1");
  } catch {
    return NextResponse.json({ error: "收據產生失敗，請稍後再試" }, { status: 502 });
  }
}
