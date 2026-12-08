"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useThemesNew } from "@/components/themes-news";
import { BottomSheet, BottomSheetContent, BottomSheetTitle } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { LATEST_NEWS_ID, NEWS, type NewsItem } from "@/lib/whats-new";

// Per device (localStorage):
// - ANNOUNCED_KEY: the newest entry already shown as a sheet;
// - READ_KEY: the newest entry seen on /whats-new (clears the 更多 dot).
const ANNOUNCED_KEY = "jz-news-announced";
const READ_KEY = "jz-news-read";
const EVENT = "jz-news";

function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

function markRead() {
  if (localStorage.getItem(READ_KEY) === LATEST_NEWS_ID) return;
  localStorage.setItem(READ_KEY, LATEST_NEWS_ID);
  window.dispatchEvent(new Event(EVENT));
}

// false on the server, so nothing NEW is ever in the server HTML.
export function useNewsUnread(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => localStorage.getItem(READ_KEY) !== LATEST_NEWS_ID,
    () => false,
  );
}

// The dot on the 更多 tab: unread news, or the theme picker not opened yet.
export function MoreTabDot() {
  const news = useNewsUnread();
  const themes = useThemesNew();
  if (!news && !themes) return null;
  return <span aria-label="有新功能" className="absolute top-1 right-3 size-2 rounded-full bg-destructive ring-2 ring-card" />;
}

export function NewsNewBadge() {
  const unread = useNewsUnread();
  if (!unread) return null;
  return (
    <span className="shrink-0 rounded-full bg-destructive px-1.5 py-0.5 text-[10px] leading-none font-bold text-white">
      NEW
    </span>
  );
}

// New users: everything is new to them, so skip the current entry's sheet
// and dot (called while the welcome screen is up).
export function SkipNewsForNewUser() {
  useEffect(() => {
    localStorage.setItem(ANNOUNCED_KEY, LATEST_NEWS_ID);
    localStorage.setItem("jz-news-themes-announced", "1");
    markRead();
  }, []);
  return null;
}

// Marks the latest entry read once /whats-new has been opened.
export function MarkNewsRead() {
  useEffect(() => markRead(), []);
  return null;
}

export function NewsItems({ items, onNavigate }: { items: NewsItem[]; onNavigate?: () => void }) {
  return (
    <ul className="flex flex-col gap-3">
      {items.map((item) => {
        const body = (
          <>
            <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-primary" />
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="text-sm font-medium">{item.title}</span>
              <span className="text-xs text-pretty text-muted-foreground">{item.detail}</span>
            </span>
          </>
        );
        return (
          <li key={item.title}>
            {item.href ? (
              <Link href={item.href} onClick={onNavigate} className="flex gap-2.5 text-left">
                {body}
              </Link>
            ) : (
              <div className="flex gap-2.5">{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

// Mounted in (app)/layout for users past onboarding. Shows the newest entry
// once per device, a moment after load (after the cold-start splash).
export function WhatsNewAnnouncement() {
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const latest = NEWS[0];

  useEffect(() => {
    if (localStorage.getItem(ANNOUNCED_KEY) === LATEST_NEWS_ID || pathname.startsWith("/whats-new")) return;
    const t = setTimeout(() => {
      if (localStorage.getItem(ANNOUNCED_KEY) === LATEST_NEWS_ID) return;
      localStorage.setItem(ANNOUNCED_KEY, LATEST_NEWS_ID);
      // The theme announcement this replaces used its own key; anyone who
      // never got it shouldn't get it later on top of this.
      localStorage.setItem("jz-news-themes-announced", "1");
      setOpen(true);
    }, 2500);
    return () => clearTimeout(t);
    // Only the first page of a session matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <BottomSheet open={open} onOpenChange={setOpen}>
      <BottomSheetContent>
        <div className="flex flex-col gap-1 pt-1">
          <span className="text-xs font-medium text-primary">小熊更新了</span>
          <BottomSheetTitle className="text-lg font-bold">{latest.title}</BottomSheetTitle>
        </div>
        <NewsItems
          items={latest.items}
          onNavigate={() => {
            markRead();
            setOpen(false);
          }}
        />
        <div className="flex flex-col gap-2">
          <Button size="lg" onClick={() => setOpen(false)}>
            知道了
          </Button>
          <Button
            size="lg"
            variant="ghost"
            onClick={() => {
              setOpen(false);
              router.push("/whats-new");
            }}
          >
            看所有更新紀錄
          </Button>
        </div>
      </BottomSheetContent>
    </BottomSheet>
  );
}
