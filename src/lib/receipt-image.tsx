import { ImageResponse } from "next/og";
import { format } from "date-fns";
import type { StatsRange } from "@/lib/stats/range";
import type { ReceiptData, ReceiptLine } from "@/lib/receipt";
import { themedBearSvg, type BearVariant } from "@/lib/themed-bear";

// Draws the 收支收據 PNG (served by /api/export/receipt). Kept apart from
// the route so it can be rendered from sample data without a database.

type Look = { bg: string; paper: string; ink: string; muted: string; accent: string; line: string };

// Light tones of each app theme (src/components/theme-palette.tsx); 星空夜 and
// 黑咖啡 are dark receipts, like the themes themselves.
const LOOKS: Record<BearVariant, Look> = {
  default: { bg: "#EAD9C4", paper: "#FBF4EA", ink: "#3B2A20", muted: "#8C7666", accent: "#C9622F", line: "#E3D2BE" },
  matcha: { bg: "#D3E3BF", paper: "#F2F7EA", ink: "#2F3A24", muted: "#7A8A6A", accent: "#4F7F33", line: "#D6E3C5" },
  ocean: { bg: "#C9E1F4", paper: "#EFF6FC", ink: "#1F3346", muted: "#6D8297", accent: "#2B6DAA", line: "#CFE0EE" },
  sakura: { bg: "#F6D3DE", paper: "#FDF2F5", ink: "#46262F", muted: "#957380", accent: "#B84B71", line: "#F0D3DC" },
  lavender: { bg: "#DDD2F4", paper: "#F5F1FC", ink: "#2F2648", muted: "#7F7598", accent: "#6A4FB5", line: "#E0D8F2" },
  night: { bg: "#0F1530", paper: "#1F2850", ink: "#EEF0FA", muted: "#A3ABD0", accent: "#F2C14E", line: "#34407A" },
  coffee: { bg: "#1D1511", paper: "#33261E", ink: "#F5EADB", muted: "#BBA791", accent: "#E3BD8B", line: "#59463A" },
  xmas: { bg: "#8A1E2D", paper: "#FBFAF4", ink: "#1F2F28", muted: "#64766B", accent: "#24704B", line: "#D8E1D2" },
};

export function isReceiptVariant(v: string | null): v is BearVariant {
  return v !== null && v in LOOKS;
}

const W = 750;
const PAD = 56;

function money(n: number) {
  return Math.round(n).toLocaleString("en-US");
}

function signed(n: number) {
  const r = Math.round(n);
  return `${r > 0 ? "+" : r < 0 ? "−" : ""}${money(Math.abs(r))}`;
}

function svgUri(svg: string) {
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}

// Torn-paper edge: a row of triangles in the paper color.
function zigzag(color: string, flip: boolean) {
  const teeth = 30;
  const w = W - 80;
  const step = w / teeth;
  const h = 14;
  let d = flip ? `M0 0` : `M0 ${h}`;
  for (let i = 0; i < teeth; i++) {
    const x = i * step;
    d += flip ? ` L${x + step / 2} ${h} L${x + step} 0` : ` L${x + step / 2} 0 L${x + step} ${h}`;
  }
  d += " Z";
  return svgUri(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><path d="${d}" fill="${color}"/></svg>`);
}

// Noto Sans TC, only the glyphs this picture uses (Google Fonts' text=
// subsetting) — the full CJK font is far over ImageResponse's size budget.
async function loadFont(text: string, weight: 400 | 700) {
  const url = `https://fonts.googleapis.com/css2?family=Noto+Sans+TC:wght@${weight}&text=${encodeURIComponent(text)}`;
  const css = await (await fetch(url)).text();
  const src = css.match(/src: url\((.+?)\) format\('(opentype|truetype)'\)/);
  if (!src) throw new Error("font css");
  const res = await fetch(src[1]);
  if (!res.ok) throw new Error("font file");
  return res.arrayBuffer();
}

// The words around the numbers — a month/year receipt and a 旅程 receipt
// share the same picture.
export type ReceiptHead = {
  title: string;
  period: string;
  scope: string;
  filename: string;
  expenseLabel: string;
  incomeLabel: string;
  emptyExpense: string;
  emptyIncome: string;
  balanceLabel: string;
  balanceText: string;
};

export function periodReceiptHead(range: StatsRange, data: ReceiptData): ReceiptHead {
  const isYear = range.unit === "year";
  const emptyUnit = isYear ? "本年" : "本月";
  return {
    title: isYear ? `${format(range.start, "yyyy")} 年度收支` : `${format(range.start, "M")}月收支`,
    period: `${format(range.start, "yyyy/MM/dd")}–${format(range.end, "MM/dd")}`,
    scope: "全部帳戶 · TWD",
    filename: isYear ? `receipt-${format(range.start, "yyyy")}.png` : `receipt-${format(range.start, "yyyy-MM")}.png`,
    expenseLabel: "支出合計",
    incomeLabel: "收入合計",
    emptyExpense: `${emptyUnit}沒有支出`,
    emptyIncome: `${emptyUnit}沒有收入`,
    balanceLabel: "本期結餘",
    balanceText: signed(data.incomeTotal - data.expenseTotal),
  };
}

// 旅程 receipt: income on a trip is money coming back (a refunded booking,
// a friend paying their share), so the bottom line is what the trip cost.
export function tripReceiptHead(
  trip: { name: string; place: string | null; startDate: string; endDate: string },
  data: ReceiptData,
): ReceiptHead {
  const p = (d: string) => d.replaceAll("-", "/");
  return {
    // The title shares a line with the logo; long names get cut.
    title: trip.name.length > 14 ? `${trip.name.slice(0, 13)}…` : trip.name,
    period: `${p(trip.startDate)}–${p(trip.endDate).slice(5)}`,
    scope: trip.place ? `${trip.place} · TWD` : "旅程 · TWD",
    filename: `trip-${trip.startDate}.png`,
    expenseLabel: "旅程支出",
    incomeLabel: "退款・還款",
    emptyExpense: "這趟還沒有支出",
    emptyIncome: "沒有退款或還款",
    balanceLabel: "這趟總共花了",
    balanceText: money(data.expenseTotal - data.incomeTotal),
  };
}

// Throws when the font can't be fetched.
export async function renderReceipt(head: ReceiptHead, data: ReceiptData, variant: BearVariant, download: boolean) {
  const c = LOOKS[variant];
  const { title, period, filename } = head;
  const tagline = "每一筆，小熊都幫你記著";

  const linesH = (n: number) => Math.max(n, 1) * 44;
  const height =
    40 + 14 + // outer top + edge
    150 + // header
    90 + linesH(data.expenseLines.length) +
    90 + linesH(data.incomeLines.length) +
    150 + // balance
    (data.months ? 100 + 12 * 40 : 0) +
    24 + 20 + 290 + // paper padding + footer
    14 + 40;

  const section = (label: string, total: number, lines: ReceiptLine[], empty: string) => (
    <div style={{ display: "flex", flexDirection: "column", paddingTop: 28, paddingBottom: 18, borderTop: `2px dashed ${c.line}` }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 10 }}>
        <div style={{ fontSize: 30, fontWeight: 700 }}>{label}</div>
        <div style={{ fontSize: 34, fontWeight: 700 }}>{money(total)}</div>
      </div>
      {lines.length === 0 ? (
        <div style={{ display: "flex", height: 44, alignItems: "center", fontSize: 24, color: c.muted }}>{empty}</div>
      ) : (
        lines.map((l) => (
          <div key={l.name} style={{ display: "flex", height: 44, alignItems: "center", justifyContent: "space-between", fontSize: 25, color: c.muted }}>
            <div style={{ display: "flex" }}>{l.name}</div>
            <div style={{ display: "flex" }}>{money(l.amount)}</div>
          </div>
        ))
      )}
    </div>
  );

  // Every string drawn, for the font subset.
  const allText = [
    "小熊記帳本",
    title,
    period,
    head.scope,
    head.expenseLabel,
    head.incomeLabel,
    head.emptyExpense,
    head.emptyIncome,
    head.balanceLabel,
    head.balanceText,
    "記帳筆數筆月份收入支出結餘",
    tagline,
    ...data.expenseLines.map((l) => l.name),
    ...data.incomeLines.map((l) => l.name),
    "0123456789,+−–/月 ·",
  ].join("");

  const fonts = [
    { name: "Noto Sans TC", data: await loadFont(allText, 400), weight: 400 as const, style: "normal" as const },
    { name: "Noto Sans TC", data: await loadFont(allText, 700), weight: 700 as const, style: "normal" as const },
  ];


  return new ImageResponse(
    (
      <div style={{ display: "flex", flexDirection: "column", width: "100%", height: "100%", background: c.bg, padding: "40px 40px", fontFamily: "Noto Sans TC", color: c.ink }}>
        <img src={zigzag(c.paper, false)} width={W - 80} height={14} alt="" style={{ display: "flex" }} />
        <div style={{ display: "flex", flexDirection: "column", flexGrow: 1, background: c.paper, padding: `24px ${PAD}px 20px`}}>
          <div style={{ display: "flex", flexDirection: "column", height: 150, justifyContent: "center" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
              <div style={{ fontSize: 36, fontWeight: 700, color: c.accent }}>小熊記帳本</div>
              <div style={{ fontSize: 28, fontWeight: 700 }}>{title}</div>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", marginTop: 12, fontSize: 22, color: c.muted }}>
              <div style={{ display: "flex" }}>{period}</div>
              <div style={{ display: "flex" }}>{head.scope}</div>
            </div>
          </div>

          {section(head.expenseLabel, data.expenseTotal, data.expenseLines, head.emptyExpense)}
          {section(head.incomeLabel, data.incomeTotal, data.incomeLines, head.emptyIncome)}

          <div style={{ display: "flex", flexDirection: "column", paddingTop: 28, paddingBottom: 24, borderTop: `2px dashed ${c.line}` }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
              <div style={{ fontSize: 30, fontWeight: 700 }}>{head.balanceLabel}</div>
              <div style={{ fontSize: 40, fontWeight: 700, color: c.accent }}>{head.balanceText}</div>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", marginTop: 12, fontSize: 23, color: c.muted }}>
              <div style={{ display: "flex" }}>記帳筆數</div>
              <div style={{ display: "flex" }}>{`${data.txCount} 筆`}</div>
            </div>
          </div>

          {data.months && (
            <div style={{ display: "flex", flexDirection: "column", paddingTop: 24, paddingBottom: 16, borderTop: `2px dashed ${c.line}` }}>
              <div style={{ display: "flex", height: 52, alignItems: "center", fontSize: 22, color: c.muted }}>
                <div style={{ display: "flex", width: 110 }}>月份</div>
                <div style={{ display: "flex", flex: 1, justifyContent: "flex-end" }}>收入</div>
                <div style={{ display: "flex", flex: 1, justifyContent: "flex-end" }}>支出</div>
                <div style={{ display: "flex", flex: 1, justifyContent: "flex-end" }}>結餘</div>
              </div>
              {data.months.map((m) => {
                const net = m.income - m.expense;
                const blank = m.income === 0 && m.expense === 0;
                return (
                  <div key={m.month} style={{ display: "flex", height: 40, alignItems: "center", fontSize: 23, color: blank ? c.muted : c.ink }}>
                    <div style={{ display: "flex", width: 110, color: c.muted }}>{`${m.month}月`}</div>
                    <div style={{ display: "flex", flex: 1, justifyContent: "flex-end" }}>{blank ? "–" : money(m.income)}</div>
                    <div style={{ display: "flex", flex: 1, justifyContent: "flex-end" }}>{blank ? "–" : money(m.expense)}</div>
                    <div style={{ display: "flex", flex: 1, justifyContent: "flex-end", color: blank ? c.muted : net < 0 ? c.muted : c.accent }}>
                      {blank ? "–" : signed(net)}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div style={{ display: "flex", flexGrow: 1 }} />
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", paddingTop: 20, borderTop: `2px dashed ${c.line}` }}>
            <img src={svgUri(themedBearSvg(variant))} width={107} height={93} alt="" style={{ display: "flex" }} />
            <div style={{ display: "flex", marginTop: 12, fontSize: 24, color: c.ink }}>{tagline}</div>
            <div style={{ display: "flex", marginTop: 6, fontSize: 22, fontWeight: 700, color: c.accent }}>小熊記帳本</div>
          </div>
        </div>
        <img src={zigzag(c.paper, true)} width={W - 80} height={14} alt="" style={{ display: "flex" }} />
      </div>
    ),
    {
      width: W,
      height,
      fonts,
      headers: {
        // Short private cache: the viewer re-fetches the image it just showed
        // to hand it to the share sheet, and that should not re-render.
        "Cache-Control": "private, max-age=300",
        ...(download ? { "Content-Disposition": `attachment; filename="${filename}"` } : {}),
      },
    },
  );
}
