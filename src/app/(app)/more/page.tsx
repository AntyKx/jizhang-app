import Link from "next/link";
import { type LucideIcon, BookOpen, ChartNoAxesColumn, Megaphone, DatabaseBackup, FileText, HeartHandshake, Lock, PiggyBank, Plane, Receipt, ReceiptText, RefreshCw, ShieldCheck, Sparkles, Tags, UserCog, Wrench } from "lucide-react";
import { requireUserId } from "@/lib/auth";
import { hasCoreAccess, isDevAdmin } from "@/lib/entitlements";
import { RECEIPT_FOR_EVERYONE } from "@/lib/receipt";
import { TRIPS_FOR_EVERYONE } from "@/lib/trips";
import { PageHeader, SectionTitle } from "@/components/page-header";
import { ThemesNewBadge } from "@/components/themes-news";
import { NewsNewBadge } from "@/components/whats-new";

type MoreLink = { href: string; Icon: LucideIcon; label: string; desc: string; lockable?: boolean };

// Grouped by what you came here to do. It used to be one flat run of twelve
// rows where 所有交易 (the page you check your books on) sat eighth, between
// subscriptions and backups.
const groups: { title: string; links: MoreLink[] }[] = [
  {
    title: "記帳工具",
    links: [
      { href: "/transactions", Icon: ReceiptText, label: "所有交易", desc: "搜尋、篩選完整交易紀錄" },
      { href: "/trips", Icon: Plane, label: "旅程", desc: "每趟旅行花多少，出發前、旅途中分開看" },
      { href: "/receipt", Icon: Receipt, label: "收支收據", desc: "每月／每年收支整理成一張圖，存下來或分享", lockable: true },
      { href: "/shared", Icon: HeartHandshake, label: "分帳", desc: "跟另一半平分的支出、結算紀錄", lockable: true },
      { href: "/budgets", Icon: ChartNoAxesColumn, label: "預算", desc: "設定每月分類花費上限" },
      { href: "/goals", Icon: PiggyBank, label: "儲蓄目標", desc: "為想要的東西存錢" },
      { href: "/subscriptions", Icon: RefreshCw, label: "訂閱 / 定期收支", desc: "管理訂閱與現金流預測" },
    ],
  },
  {
    title: "設定",
    links: [
      { href: "/categories", Icon: Tags, label: "分類管理", desc: "新增自己的記帳分類" },
      { href: "/account", Icon: UserCog, label: "帳號設定", desc: "姓名、主題配色、淺色／深色、登出" },
      { href: "/data-export", Icon: DatabaseBackup, label: "資料與備份", desc: "匯出 CSV／Excel、備份與還原、刪除資料" },
    ],
  },
  {
    title: "其他",
    links: [
      { href: "/whats-new", Icon: Megaphone, label: "更新紀錄", desc: "最近新增和改進的功能" },
      { href: "/guide", Icon: BookOpen, label: "使用說明", desc: "功能導覽與操作教學" },
      { href: "/upgrade", Icon: Sparkles, label: "升級", desc: "NT$120 一次買斷，解鎖全部功能" },
      { href: "/terms", Icon: FileText, label: "服務條款", desc: "使用本服務前應閱讀的條款" },
      { href: "/privacy", Icon: ShieldCheck, label: "隱私權政策", desc: "個人資料蒐集與使用方式" },
    ],
  },
];

export default async function MorePage() {
  const userId = await requireUserId();
  const showDevTools = isDevAdmin(userId);
  const unlocked = await hasCoreAccess(userId);

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-6">
      <PageHeader title="更多功能" />
      {groups.map((group) => (
        <section key={group.title} className="flex flex-col gap-1">
          <SectionTitle>{group.title}</SectionTitle>
          <div className="flex flex-col divide-y">
            {group.links.filter((l) => (l.href !== "/receipt" || RECEIPT_FOR_EVERYONE || showDevTools) && (l.href !== "/trips" || TRIPS_FOR_EVERYONE || showDevTools)).map(({ href, Icon, label, desc, lockable }) => (
              <Link
                key={href}
                href={href}
                className="flex items-center gap-3 px-1 py-3.5 transition-colors hover:bg-muted/50"
              >
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <Icon className="size-5" strokeWidth={1.75} />
                </span>
                <div className="flex flex-1 flex-col">
                  <span className="flex items-center gap-1.5 font-medium">
                    {label}
                    {href === "/account" && <ThemesNewBadge />}
                    {href === "/whats-new" && <NewsNewBadge />}
                  </span>
                  <span className="text-xs text-muted-foreground">{desc}</span>
                </div>
                {lockable && !unlocked && <Lock className="size-4 shrink-0 text-muted-foreground" strokeWidth={2} />}
              </Link>
            ))}
          </div>
        </section>
      ))}
      <div className="flex flex-col divide-y">
        {showDevTools && (
          <Link
            href="/dev-tools"
            className="flex items-center gap-3 px-1 py-3.5 transition-colors hover:bg-muted/50"
          >
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground">
              <Wrench className="size-5" strokeWidth={1.75} />
            </span>
            <div className="flex flex-col">
              <span className="font-medium">開發者工具</span>
              <span className="text-xs text-muted-foreground">測試解鎖／訂閱狀態</span>
            </div>
          </Link>
        )}
      </div>
    </div>
  );
}
