"use client";

import { useState } from "react";
import {
  CalendarDays,
  Check,
  ChevronRight,
  ListChecks,
  MapPin,
  Plane,
  Plus,
  Receipt,
  Sparkles,
  Tent,
  Ticket,
  Music,
} from "lucide-react";
import { CategoryIconBadge } from "@/components/category-icon";
import { PageHeader } from "@/components/page-header";
import { cn } from "@/lib/utils";

// PREVIEW ONLY — made-up data, nothing is saved. Shows what 旅程 (trip
// tagging) would look like before any schema work. Reached by URL.

type Tx = { name: string; cat: string; icon: string; color: string; account: string; amount: number; refund?: boolean };
type Day = { date: string; label: string; phase: "before" | "during"; items: Tx[] };

const CAT = {
  food: { cat: "餐飲", icon: "utensils", color: "#C0512A" },
  transport: { cat: "交通", icon: "bus", color: "#2A78D6" },
  stay: { cat: "住宿", icon: "house", color: "#B8721A" },
  sight: { cat: "觀光", icon: "landmark", color: "#3F7A52" },
  shop: { cat: "購物", icon: "shopping-bag", color: "#7A5B96" },
};

const DAYS: Day[] = [
  {
    date: "10.02",
    label: "10/02（四）",
    phase: "before",
    items: [
      { name: "高鐵來回票", ...CAT.transport, account: "信用卡", amount: 2178 },
      { name: "民宿訂房", ...CAT.stay, account: "信用卡", amount: 4045 },
    ],
  },
  {
    date: "11.10",
    label: "11/10（一）",
    phase: "before",
    items: [{ name: "民宿改期退款", ...CAT.stay, account: "信用卡", amount: 3090, refund: true }],
  },
  {
    date: "11.13",
    label: "11/13（五）· 第 1 天",
    phase: "during",
    items: [
      { name: "晚餐 阿堂鹹粥", ...CAT.food, account: "現金", amount: 310 },
      { name: "計程車", ...CAT.transport, account: "現金", amount: 180 },
    ],
  },
  {
    date: "11.14",
    label: "11/14（六）· 第 2 天",
    phase: "during",
    items: [
      { name: "早餐", ...CAT.food, account: "現金", amount: 123 },
      { name: "奇美博物館門票", ...CAT.sight, account: "現金", amount: 200 },
      { name: "伴手禮", ...CAT.shop, account: "現金", amount: 150 },
    ],
  },
  {
    date: "11.15",
    label: "11/15（日）· 第 3 天",
    phase: "during",
    items: [
      { name: "牛肉湯", ...CAT.food, account: "現金", amount: 87 },
      { name: "安平樹屋", ...CAT.sight, account: "現金", amount: 70 },
    ],
  },
];

const signed = (t: Tx) => (t.refund ? -t.amount : t.amount);
const money = (n: number) => `NT$${Math.round(n).toLocaleString("en-US")}`;

function sumOf(days: Day[]) {
  return days.flatMap((d) => d.items).reduce((s, t) => s + signed(t), 0);
}

const TABS = [
  { key: "plan", label: "規畫" },
  { key: "list", label: "旅程列表" },
  { key: "detail", label: "旅程詳情" },
  { key: "record", label: "記帳時" },
  { key: "home", label: "首頁小卡" },
  { key: "add", label: "加入舊交易" },
] as const;
type TabKey = (typeof TABS)[number]["key"];

export function TripsPreview() {
  const [tab, setTab] = useState<TabKey>("plan");
  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-4">
      <PageHeader title="旅程（預覽）" subtitle="假資料，不會存任何東西" back="/more" />
      <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            className={cn(
              "shrink-0 rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors",
              tab === t.key ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tab === "plan" && <PlanView />}
      {tab === "list" && <ListView onOpen={() => setTab("detail")} />}
      {tab === "detail" && <DetailView />}
      {tab === "record" && <RecordView />}
      {tab === "home" && <HomeCardView />}
      {tab === "add" && <AddExistingView />}
    </div>
  );
}

function PlanView() {
  const phases = [
    {
      title: "第一階段：核心",
      items: [
        "建立旅程：名稱、地點、出發／回程日期、顏色",
        "旅行期間記帳，自動帶入這趟旅程（可取消、可改選）",
        "「旅程」頁：每趟一張卡，總花費、筆數一目了然",
        "旅程詳情：出發前／旅途中、每天明細、分類占比",
        "把以前的交易多選加入旅程",
        "編輯交易時也能改旅程",
      ],
    },
    {
      title: "第二階段：加分",
      items: ["旅程收據（沿用收支收據，分享一趟花多少）", "旅程預算與進度", "和分帳連動：跟旅伴分攤的錢一起算"],
    },
    { title: "之後再看", items: ["每筆交易自選幣別（現在要先開一個外幣帳戶）"] },
  ];
  const rules = [
    "旅程是交易上的一個「標籤」，花費照樣算進每月支出、預算和統計",
    "出發前／旅途中用交易日期自動判斷，不用另外選",
    "退款記成負數支出，自動從這趟扣掉",
    "沒有 AI、沒有額外費用；不用改 Android App 本體",
  ];
  return (
    <div className="flex flex-col gap-3">
      {phases.map((p) => (
        <div key={p.title} className="flex flex-col gap-2 rounded-2xl border bg-card p-4">
          <span className="font-semibold">{p.title}</span>
          <ul className="flex flex-col gap-1.5 text-sm text-muted-foreground">
            {p.items.map((i) => (
              <li key={i} className="flex gap-2">
                <span className="mt-2 size-1 shrink-0 rounded-full bg-primary" />
                {i}
              </li>
            ))}
          </ul>
        </div>
      ))}
      <div className="flex flex-col gap-2 rounded-2xl bg-muted/50 p-4">
        <span className="text-sm font-semibold">運作原則</span>
        <ul className="flex flex-col gap-1.5 text-sm text-muted-foreground">
          {rules.map((r) => (
            <li key={r} className="flex gap-2">
              <Check className="mt-0.5 size-4 shrink-0 text-income" strokeWidth={2.5} />
              {r}
            </li>
          ))}
        </ul>
      </div>
      <p className="text-center text-xs text-muted-foreground">上方標籤可以切換看各個畫面</p>
    </div>
  );
}

const TRIPS = [
  { name: "東京跨年", place: "東京", dates: "12.29 – 01.02 · 5 天", total: 18600, count: 4, Icon: Plane, tint: "#E9E1F6", badge: "還有 34 天" },
  { name: "台南文化之旅", place: "台南", dates: "11.13 – 11.15 · 3 天", total: sumOf(DAYS), count: 11, Icon: MapPin, tint: "#DCEEF3", badge: null },
  { name: "高雄音樂節", place: "高雄", dates: "10.08 – 10.10 · 3 天", total: 9164, count: 8, Icon: Music, tint: "#DFF0DD", badge: null },
  { name: "合歡山露營", place: "南投", dates: "08.16 – 08.17 · 2 天", total: 3420, count: 6, Icon: Tent, tint: "#F6E7D3", badge: null },
];

function ListView({ onOpen }: { onOpen: () => void }) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <span className="text-sm text-muted-foreground">今年 4 趟 · 共 {money(TRIPS.reduce((s, t) => s + t.total, 0))}</span>
        <button type="button" className="flex items-center gap-1 rounded-full bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground">
          <Plus className="size-4" />
          新增旅程
        </button>
      </div>
      {TRIPS.map((t) => (
        <button
          key={t.name}
          type="button"
          onClick={onOpen}
          className="relative flex flex-col gap-3 rounded-3xl p-5 text-left text-[#2b2420]"
          style={{ background: t.tint }}
        >
          {t.badge && (
            <span className="absolute top-4 right-4 rounded-full bg-white/80 px-2.5 py-1 text-xs font-medium text-primary">{t.badge}</span>
          )}
          <div className="flex items-center gap-3">
            <span className="flex size-11 items-center justify-center rounded-2xl bg-white/85">
              <t.Icon className="size-5 text-[#5b4a3f]" strokeWidth={1.75} />
            </span>
            <div className="flex flex-col">
              <span className="text-lg font-bold">{t.name}</span>
              <span className="text-xs text-[#6f6259]">
                {t.place} · {t.dates}
              </span>
            </div>
          </div>
          <div className="flex items-end justify-between">
            <div className="flex flex-col">
              <span className="text-xs text-[#6f6259]">旅程總花費 · 共 {t.count} 筆</span>
              <span className="text-2xl font-bold tabular-nums">{money(t.total)}</span>
            </div>
            <ChevronRight className="size-5 text-[#6f6259]" />
          </div>
        </button>
      ))}
    </div>
  );
}

function DetailView() {
  const [phase, setPhase] = useState<"all" | "before" | "during">("all");
  const before = sumOf(DAYS.filter((d) => d.phase === "before"));
  const during = sumOf(DAYS.filter((d) => d.phase === "during"));
  const shown = DAYS.filter((d) => phase === "all" || d.phase === phase);
  const total = sumOf(shown);

  const byCat = new Map<string, { color: string; amount: number }>();
  for (const t of shown.flatMap((d) => d.items)) {
    const c = byCat.get(t.cat) ?? { color: t.color, amount: 0 };
    c.amount += signed(t);
    byCat.set(t.cat, c);
  }
  const cats = [...byCat.entries()].filter(([, c]) => c.amount > 0).sort((a, b) => b[1].amount - a[1].amount);
  const catTotal = cats.reduce((s, [, c]) => s + c.amount, 0);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <span className="flex size-11 items-center justify-center rounded-2xl bg-[#DCEEF3]">
          <MapPin className="size-5 text-[#5b4a3f]" strokeWidth={1.75} />
        </span>
        <div className="flex flex-col">
          <span className="text-lg font-bold">台南文化之旅</span>
          <span className="text-xs text-muted-foreground">台南 · 11/13 – 11/15 · 3 天</span>
        </div>
      </div>

      <div className="flex flex-col gap-3 rounded-3xl bg-gradient-to-br from-secondary via-secondary/45 to-transparent p-5">
        <span className="text-sm text-muted-foreground">這趟總共花了</span>
        <span className="text-3xl font-bold tabular-nums">{money(sumOf(DAYS))}</span>
        <div className="grid grid-cols-3 gap-2 text-sm">
          <div className="flex flex-col">
            <span className="text-xs text-muted-foreground">出發前</span>
            <span className="font-semibold tabular-nums">{money(before)}</span>
          </div>
          <div className="flex flex-col">
            <span className="text-xs text-muted-foreground">旅途中</span>
            <span className="font-semibold tabular-nums">{money(during)}</span>
          </div>
          <div className="flex flex-col">
            <span className="text-xs text-muted-foreground">旅途中每天</span>
            <span className="font-semibold tabular-nums">{money(during / 3)}</span>
          </div>
        </div>
      </div>

      <div className="flex h-9 items-center gap-1 rounded-lg bg-muted p-1">
        {(
          [
            ["all", "全部"],
            ["before", "出發前"],
            ["during", "旅途中"],
          ] as const
        ).map(([k, l]) => (
          <button
            key={k}
            type="button"
            onClick={() => setPhase(k)}
            className={cn(
              "flex h-full flex-1 items-center justify-center rounded-md text-sm font-medium",
              phase === k ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground",
            )}
          >
            {l}
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-2.5 rounded-2xl border bg-card p-4">
        <div className="flex items-baseline justify-between">
          <span className="font-semibold">分類</span>
          <span className="text-sm text-muted-foreground tabular-nums">{money(total)}</span>
        </div>
        {cats.map(([name, c]) => (
          <div key={name} className="flex flex-col gap-1">
            <div className="flex justify-between text-sm">
              <span>
                {name} <span className="text-muted-foreground">{Math.round((c.amount / catTotal) * 100)}%</span>
              </span>
              <span className="tabular-nums">{money(c.amount)}</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full" style={{ width: `${(c.amount / catTotal) * 100}%`, background: c.color }} />
            </div>
          </div>
        ))}
        {phase !== "during" && (
          <span className="text-xs text-income">住宿已扣掉退款 NT$3,090</span>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2">
        <span className="flex h-10 items-center justify-center gap-1.5 rounded-xl border text-sm font-medium">
          <Receipt className="size-4" strokeWidth={1.75} />
          旅程收據
          <span className="rounded-full bg-muted px-1.5 text-[10px] text-muted-foreground">第二階段</span>
        </span>
        <span className="flex h-10 items-center justify-center gap-1.5 rounded-xl border text-sm font-medium">
          <ListChecks className="size-4" strokeWidth={1.75} />
          加入以前的交易
        </span>
      </div>

      {shown.map((d) => (
        <div key={d.date} className="flex flex-col gap-1">
          <span className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
            {d.label}
            {d.phase === "before" && <span className="rounded-full bg-muted px-2 py-0.5 text-[10px]">出發前</span>}
          </span>
          <div className="flex flex-col divide-y rounded-2xl border bg-card px-3">
            {d.items.map((t) => (
              <TxRow key={t.name} t={t} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function TxRow({ t, trailing }: { t: Tx; trailing?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 py-2.5">
      {trailing}
      <CategoryIconBadge icon={t.icon} color={t.color} className="size-9" iconClassName="size-4.5" />
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-medium">{t.name}</span>
        <span className="text-xs text-muted-foreground">
          {t.cat} · {t.account}
        </span>
      </div>
      <div className="flex flex-col items-end">
        <span className={cn("text-sm font-semibold tabular-nums", t.refund && "text-income")}>
          {t.refund ? "+" : "−"}
          {money(t.amount)}
        </span>
        {t.refund && <span className="text-[10px] font-medium text-income">退款</span>}
      </div>
    </div>
  );
}

function RecordView() {
  const [trip, setTrip] = useState<string | null>("台南文化之旅");
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">
        11/14 在台南時打開記帳，「旅程」欄位會自動選好這趟。不是旅行的花費，點「不加入」就好。
      </p>
      <div className="flex flex-col gap-4 rounded-3xl border bg-card p-5 shadow-sm">
        <div className="flex items-center justify-between">
          <span className="font-semibold">新增支出</span>
          <span className="text-xs text-muted-foreground">11/14（六）</span>
        </div>
        <div className="flex items-baseline justify-end gap-1 border-b pb-2">
          <span className="text-sm text-muted-foreground">NT$</span>
          <span className="text-3xl font-bold tabular-nums">200</span>
        </div>
        <div className="flex items-center gap-2">
          <CategoryIconBadge icon="landmark" color="#3F7A52" className="size-9" iconClassName="size-4.5" />
          <span className="text-sm font-medium">觀光</span>
          <span className="ml-auto text-sm text-muted-foreground">現金</span>
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <Plane className="size-3.5" />
            旅程
          </span>
          <div className="flex flex-wrap gap-1.5">
            {["台南文化之旅", "東京跨年"].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setTrip(n)}
                className={cn(
                  "flex items-center gap-1 rounded-full border px-3 py-1.5 text-sm",
                  trip === n ? "border-primary bg-primary/10 font-medium text-primary" : "text-muted-foreground",
                )}
              >
                {trip === n && <Check className="size-3.5" strokeWidth={2.5} />}
                {n}
                {n === "台南文化之旅" && <span className="text-[10px] opacity-70">進行中</span>}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setTrip(null)}
              className={cn(
                "rounded-full border px-3 py-1.5 text-sm",
                trip === null ? "border-primary bg-primary/10 font-medium text-primary" : "text-muted-foreground",
              )}
            >
              不加入
            </button>
          </div>
        </div>
        <span className="flex h-11 items-center justify-center rounded-xl bg-primary text-sm font-medium text-primary-foreground">儲存</span>
      </div>
      <div className="flex gap-2 rounded-2xl bg-muted/50 p-3 text-sm text-muted-foreground">
        <Sparkles className="mt-0.5 size-4 shrink-0 text-primary" />
        一句話記帳、拍收據、語音也一樣：旅行期間記的都會自動帶入，送出前看得到、可以改。
      </div>
      <div className="flex gap-2 rounded-2xl bg-muted/50 p-3 text-sm text-muted-foreground">
        <Ticket className="mt-0.5 size-4 shrink-0 text-primary" />
        出發前買的票、訂的房：記帳時手動選「東京跨年」，就會算在出發前。
      </div>
    </div>
  );
}

function HomeCardView() {
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">只在旅行期間出現在首頁（今天的交易上面），旅程結束隔天自動收起。不是推銷卡片。</p>
      <div className="flex flex-col gap-3 rounded-2xl border bg-card p-4">
        <div className="flex items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-xl bg-[#DCEEF3]">
            <MapPin className="size-5 text-[#5b4a3f]" strokeWidth={1.75} />
          </span>
          <div className="flex flex-1 flex-col">
            <span className="font-semibold">台南文化之旅</span>
            <span className="text-xs text-muted-foreground">第 2 天 / 共 3 天</span>
          </div>
          <ChevronRight className="size-4 text-muted-foreground" />
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {[1, 2, 3].map((i) => (
            <div key={i} className={cn("h-1.5 rounded-full", i <= 2 ? "bg-primary" : "bg-muted")} />
          ))}
        </div>
        <div className="flex items-end justify-between">
          <div className="flex flex-col">
            <span className="text-xs text-muted-foreground">旅途中已花</span>
            <span className="text-xl font-bold tabular-nums">NT$1,050</span>
          </div>
          <div className="flex flex-col items-end">
            <span className="text-xs text-muted-foreground">今天</span>
            <span className="font-semibold tabular-nums">NT$473</span>
          </div>
        </div>
      </div>
    </div>
  );
}

const PAST: (Tx & { date: string; picked: boolean })[] = [
  { date: "10/02", name: "高鐵來回票", ...CAT.transport, account: "信用卡", amount: 2178, picked: true },
  { date: "10/02", name: "民宿訂房", ...CAT.stay, account: "信用卡", amount: 4045, picked: true },
  { date: "10/05", name: "全聯", ...CAT.food, account: "信用卡", amount: 642, picked: false },
  { date: "11/10", name: "民宿改期退款", ...CAT.stay, account: "信用卡", amount: 3090, refund: true, picked: true },
  { date: "11/13", name: "晚餐 阿堂鹹粥", ...CAT.food, account: "現金", amount: 310, picked: true },
  { date: "11/13", name: "計程車", ...CAT.transport, account: "現金", amount: 180, picked: true },
];

function AddExistingView() {
  const [picked, setPicked] = useState(() => new Set(PAST.filter((p) => p.picked).map((p) => p.name)));
  const toggle = (n: string) =>
    setPicked((s) => {
      const next = new Set(s);
      if (next.has(n)) next.delete(n);
      else next.add(n);
      return next;
    });
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">
        已經記好的舊帳也能整理成旅程：旅行日期內的交易先幫你勾好，出發前的訂票、訂房自己勾進來。
      </p>
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <CalendarDays className="size-3.5" />
        顯示 10/01 – 11/15
      </div>
      <div className="flex flex-col divide-y rounded-2xl border bg-card px-3">
        {PAST.map((t) => {
          const on = picked.has(t.name);
          return (
            <button key={t.name} type="button" onClick={() => toggle(t.name)} className="text-left">
              <TxRow
                t={{ ...t, name: `${t.date}  ${t.name}` }}
                trailing={
                  <span
                    className={cn(
                      "flex size-5 shrink-0 items-center justify-center rounded-md border",
                      on ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground/40",
                    )}
                  >
                    {on && <Check className="size-3.5" strokeWidth={3} />}
                  </span>
                }
              />
            </button>
          );
        })}
      </div>
      <span className="flex h-11 items-center justify-center rounded-xl bg-primary text-sm font-medium text-primary-foreground">
        把 {picked.size} 筆加入「台南文化之旅」
      </span>
    </div>
  );
}
