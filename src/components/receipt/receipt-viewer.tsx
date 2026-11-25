"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  addMonths,
  addYears,
  format,
  parse,
  startOfMonth,
  startOfYear,
} from "date-fns";
import { Capacitor } from "@capacitor/core";
import { ChevronLeft, ChevronRight, Download, Lock } from "lucide-react";
import { toast } from "sonner";
import { getExportLink } from "@/app/(app)/data-export/actions";
import { readPalette, subscribePalette } from "@/components/theme-palette";
import { Button } from "@/components/ui/button";
import { track } from "@/lib/analytics/track";
import { cn } from "@/lib/utils";

type Unit = "month" | "year";

// Preview of the receipt PNG (/api/export/receipt) for a chosen month or
// year, drawn in the current theme, plus a download. The Android WebView
// can't download, so there the button hands a signed link to the phone's
// browser like the other exports do. Locked: a sample receipt (made-up
// numbers, still in their theme) with the unlock card in place of download.
export function ReceiptViewer({
  today,
  locked,
}: {
  today: string;
  locked: boolean;
}) {
  const todayDate = parse(today, "yyyy-MM-dd", new Date());
  const [unit, setUnit] = useState<Unit>("month");
  const [anchor, setAnchor] = useState(() => startOfMonth(todayDate));
  const [loading, setLoading] = useState(true);
  const palette = useSyncExternalStore(
    subscribePalette,
    readPalette,
    () => "default"
  );

  const start = unit === "year" ? startOfYear(anchor) : startOfMonth(anchor);
  const current =
    unit === "year" ? startOfYear(todayDate) : startOfMonth(todayDate);
  const atLatest = start >= current;
  const params = { range: unit, date: format(start, "yyyy-MM-dd"), palette };
  const src = `/api/export/receipt?${new URLSearchParams(
    locked ? { ...params, sample: "1" } : params
  )}`;
  const label =
    unit === "year" ? format(start, "yyyy 年") : format(start, "yyyy 年 M 月");

  function shift(dir: 1 | -1) {
    setLoading(true);
    setAnchor((a) => (unit === "year" ? addYears(a, dir) : addMonths(a, dir)));
  }

  function pickUnit(u: Unit) {
    if (u === unit) return;
    setLoading(true);
    setUnit(u);
    setAnchor(u === "year" ? startOfYear(anchor) : startOfMonth(anchor));
  }

  async function handleDownload(e: React.MouseEvent<HTMLAnchorElement>) {
    if (!Capacitor.isNativePlatform()) return;
    e.preventDefault();
    try {
      window.location.href = await getExportLink("receipt", {
        ...params,
        download: "1",
      });
      toast.success("已在瀏覽器開始下載");
    } catch {
      toast.error("下載失敗，請稍後再試");
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex h-9 items-center gap-1 rounded-lg bg-muted p-1">
        {(["month", "year"] as const).map((u) => (
          <button
            key={u}
            type="button"
            onClick={() => pickUnit(u)}
            className={cn(
              "flex h-full flex-1 items-center justify-center rounded-md text-sm font-medium transition-colors",
              unit === u
                ? "bg-primary text-primary-foreground shadow-sm"
                : "text-muted-foreground"
            )}
          >
            {u === "month" ? "月收據" : "年收據"}
          </button>
        ))}
      </div>

      <div className="flex items-center justify-between">
        <Button
          variant="ghost"
          size="icon"
          onClick={() => shift(-1)}
          aria-label="上一期"
        >
          <ChevronLeft className="size-5" />
        </Button>
        <span className="text-base font-semibold tabular-nums">{label}</span>
        <Button
          variant="ghost"
          size="icon"
          onClick={() => shift(1)}
          disabled={atLatest}
          aria-label="下一期"
        >
          <ChevronRight className="size-5" />
        </Button>
      </div>

      <div className="relative min-h-80 overflow-hidden rounded-xl">
        {locked && !loading && (
          <span className="absolute top-3 right-3 rounded-full bg-background/90 px-2.5 py-1 text-xs font-medium text-muted-foreground shadow-sm">
            範例
          </span>
        )}
        {loading && (
          <div className="absolute inset-0 flex items-center justify-center text-sm text-muted-foreground">
            收據產生中…
          </div>
        )}
        {/* eslint-disable-next-line @next/next/no-img-element -- a generated PNG, not a static asset */}
        <img
          key={src}
          src={src}
          alt={`${label}收支收據`}
          onLoad={() => setLoading(false)}
          onError={() => {
            setLoading(false);
            toast.error("收據產生失敗，請稍後再試");
          }}
          className={cn(
            "w-full transition-opacity",
            loading ? "opacity-0" : "opacity-100"
          )}
        />
      </div>

      {locked ? (
        <div className="flex flex-col gap-3 rounded-2xl border bg-card p-5">
          <div className="flex items-center gap-2">
            <span className="flex size-8 items-center justify-center rounded-full bg-primary/10 text-primary">
              <Lock className="size-4" />
            </span>
            <span className="font-semibold">解鎖後換成你自己的收支</span>
          </div>
          <ul className="flex flex-col gap-1.5 text-sm text-muted-foreground">
            {[
              "每個月、每一年的收支整理成一張圖",
              "存到手機相簿，或分享給家人朋友",
              "顏色跟著你選的主題配色",
            ].map((p) => (
              <li key={p} className="flex gap-2">
                <span className="mt-2 size-1 shrink-0 rounded-full bg-primary" />
                <span className="text-pretty">{p}</span>
              </li>
            ))}
          </ul>
          <Link
            href="/upgrade?from=receipt"
            onClick={() => track("locked_preview_unlock_tap")}
            className="flex h-10 items-center justify-center rounded-xl bg-primary text-sm font-medium text-primary-foreground active:bg-primary/80"
          >
            NT$120 一次買斷，永久解鎖
          </Link>
          <span className="text-center text-xs text-muted-foreground">
            上面是範例數字，不是你的資料
          </span>
        </div>
      ) : (
        <>
          <a
            href={`${src}&download=1`}
            download
            onClick={handleDownload}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-primary text-sm font-medium text-primary-foreground"
          >
            <Download className="size-4" strokeWidth={1.75} />
            下載圖片
          </a>
          <p className="text-center text-xs text-muted-foreground">
            收據顏色會跟著你選的主題配色
          </p>
        </>
      )}
    </div>
  );
}
