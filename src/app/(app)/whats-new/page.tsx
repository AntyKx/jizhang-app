import { format, parseISO } from "date-fns";
import { PageHeader } from "@/components/page-header";
import { MarkNewsRead, NewsItems } from "@/components/whats-new";
import { NEWS } from "@/lib/whats-new";

// 更新紀錄: every "what's new" entry, newest first (src/lib/whats-new.ts).
export default function WhatsNewPage() {
  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-4">
      <PageHeader title="更新紀錄" back="/more" />
      <MarkNewsRead />
      {NEWS.map((entry) => (
        <section key={entry.id} className="flex flex-col gap-3 rounded-2xl border bg-card p-4">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="font-semibold">{entry.title}</h2>
            <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
              {format(parseISO(entry.date), "yyyy/M/d")}
            </span>
          </div>
          <NewsItems items={entry.items} />
        </section>
      ))}
    </div>
  );
}
