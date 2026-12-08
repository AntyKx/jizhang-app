"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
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
import { Check, ChevronLeft, ChevronRight, Download, Lock } from "lucide-react";
import { toast } from "sonner";
import { getExportLink } from "@/app/(app)/data-export/actions";
import { readPalette, subscribePalette } from "@/components/theme-palette";
import { Button } from "@/components/ui/button";
import { track } from "@/lib/analytics/track";
import { cn } from "@/lib/utils";

type Unit = "month" | "year";

// iOS home-screen web apps / Safari (not the Android app). iPadOS reports
// itself as a Mac with touch.
function isIosWeb() {
  if (typeof navigator === "undefined" || Capacitor.isNativePlatform()) return false;
  return /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

// Preview of the receipt PNG (/api/export/receipt) for a chosen month or
// year, drawn in the current theme, plus a download. The Android WebView
// can't download, so there the button hands a signed link to the phone's
// browser like the other exports do. Locked: a sample receipt (made-up
// numbers, still in their theme) with the unlock card in place of download.
export function ReceiptViewer({
  today,
  locked,
  trip,
}: {
  today: string;
  locked: boolean;
  // A 旅程 receipt: one fixed picture, no month/year controls.
  trip?: { id: string; name: string; startDate: string };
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
  const params: Record<string, string> = trip
    ? { trip: trip.id, palette }
    : { range: unit, date: format(start, "yyyy-MM-dd"), palette };
  const src = `/api/export/receipt?${new URLSearchParams(
    locked ? { ...params, sample: "1" } : params
  )}`;
  const label = trip
    ? `「${trip.name}」`
    : unit === "year"
      ? format(start, "yyyy 年")
      : format(start, "yyyy 年 M 月");
  const shareName = trip
    ? `小熊記帳本-旅程-${trip.startDate}.png`
    : `小熊記帳本-${format(start, unit === "year" ? "yyyy" : "yyyy-MM")}.png`;

  // On iOS (web/PWA) the button opens the system share sheet with the PNG —
  // 「儲存影像」 puts it in the photo album; a web page can't write to Photos
  // any other way. A plain <a download> there opens a viewer with no way
  // back out (the user had to kill the app), so iOS never gets one.
  // Elsewhere on the web <a download> saves in place. The file is fetched as soon as the preview
  // has loaded, because iOS only allows share() straight from the tap — an
  // await on a network fetch in between loses that permission.
  const [shared, setShared] = useState<{ src: string; file: File } | null>(null);
  const shareFile = shared?.src === src ? shared.file : null;
  const [imageReady, setImageReady] = useState(false);
  useEffect(() => {
    if (locked || !imageReady || !isIosWeb() || typeof navigator.canShare !== "function") return;
    let cancelled = false;
    fetch(src)
      .then((r) => (r.ok ? r.blob() : null))
      .then((blob) => {
        if (cancelled || !blob) return;
        const file = new File([blob], shareName, {
          type: "image/png",
        });
        if (navigator.canShare({ files: [file] })) setShared({ src, file });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // shareName is derived from the same inputs as src.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src, locked, imageReady]);

  function shift(dir: 1 | -1) {
    setLoading(true);
    setImageReady(false);
    setAnchor((a) => (unit === "year" ? addYears(a, dir) : addMonths(a, dir)));
  }

  function pickUnit(u: Unit) {
    if (u === unit) return;
    setLoading(true);
    setImageReady(false);
    setUnit(u);
    setAnchor(u === "year" ? startOfYear(anchor) : startOfMonth(anchor));
  }

  // Success stays on this page (like FootLife's 上傳成功 line): the button
  // turns into 已儲存 and a message fades in under it. Keyed by src, so
  // switching month/year resets it.
  const [savedSrc, setSavedSrc] = useState<string | null>(null);
  const saved = savedSrc === src;

  async function handleDownload(e: React.MouseEvent<HTMLAnchorElement>) {
    if (isIosWeb()) {
      e.preventDefault();
      if (!shareFile) {
        toast("收據還在準備，請稍等一下再按");
        return;
      }
      try {
        await navigator.share({ files: [shareFile] });
        setSavedSrc(src);
      } catch {
        // Closing the share sheet rejects too; nothing to report.
      }
      return;
    }
    if (!Capacitor.isNativePlatform()) {
      setSavedSrc(src);
      return;
    }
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
      {!trip && (
      <>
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
      </>
      )}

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
          alt={trip ? `${label}旅程收據` : `${label}收支收據`}
          onLoad={() => {
            setLoading(false);
            setImageReady(true);
          }}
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
              trip ? "整趟旅程的花費整理成一張圖" : "每個月、每一年的收支整理成一張圖",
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
            className={cn(
              "inline-flex h-11 items-center justify-center gap-2 rounded-lg text-sm font-medium transition-colors",
              saved ? "bg-income/15 text-income" : "bg-primary text-primary-foreground",
            )}
          >
            {saved ? <Check className="size-4" strokeWidth={2.5} /> : <Download className="size-4" strokeWidth={1.75} />}
            {saved ? "已儲存" : "存到相簿"}
          </a>
          {saved ? (
            <p
              role="status"
              className="animate-in fade-in slide-in-from-bottom-1 text-center text-sm font-medium text-income duration-300"
            >
              儲存成功！{label}的{trip ? "旅程" : "收支"}收據已經存下來了
            </p>
          ) : (
            <p className="text-center text-xs text-muted-foreground">收據顏色會跟著你選的主題配色</p>
          )}
        </>
      )}
    </div>
  );
}
