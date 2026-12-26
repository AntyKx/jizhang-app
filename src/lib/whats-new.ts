// 更新紀錄 — "what's new" notes. The Android app loads the live site, so a
// deploy never passes through a store update that could tell people what
// changed. Add a new entry at the TOP when shipping something users should
// know about: everyone past onboarding sees it once as a sheet (the newest
// entry only), the 更多 tab gets a dot until /whats-new is opened, and the
// page keeps every entry.
//
// `id` must be unique and new for each entry — it's what "already seen" is
// keyed on (localStorage, per device).

export type NewsItem = { title: string; detail: string; href?: string };
export type NewsEntry = { id: string; date: string; title: string; items: NewsItem[] };

export const NEWS: NewsEntry[] = [
  {
    id: "2026-12-26-trips",
    date: "2026-12-26",
    title: "朋友還的錢，會從旅程扣掉",
    items: [
      { title: "結清後自動扣掉", detail: "旅途中的分帳按「結清」後，朋友還的錢會自動從這趟的花費扣掉，還沒還的也看得到。", href: "/trips" },
      { title: "以前結清的也能補", detail: "打開那趟旅程，如果有還沒算進來的分帳結算，點「加入」再按儲存就好。", href: "/trips" },
      { title: "記帳時的旅程選單變精簡", detail: "不在旅行期間時只留一行「加入旅程」，點開才會列出旅程。" },
    ],
  },
  {
    id: "2026-12-23-themes-2",
    date: "2026-12-23",
    title: "新主題：聖誕、黑咖啡",
    items: [
      { title: "聖誕", detail: "酒紅配松綠，首頁飄著雪花，小熊戴上聖誕帽。", href: "/account#themes" },
      { title: "黑咖啡", detail: "深棕配奶油色的深色主題，小熊變成咖啡師，還端著一杯熱咖啡。", href: "/account#themes" },
      { title: "怎麼換", detail: "到「帳號設定」的主題配色挑選。解鎖或試用期間，8 款主題都能用。", href: "/account#themes" },
    ],
  },
  {
    id: "2026-12-23-keyboard",
    date: "2026-12-23",
    title: "打字時畫面不再跑位",
    items: [
      { title: "輸入視窗會避開鍵盤", detail: "記帳、編輯、轉帳時打字，視窗會自動移到鍵盤上方，正在填的欄位不會再被擋住。" },
      { title: "打字時畫面更清爽", detail: "鍵盤打開時，底部選單和「+」按鈕會先收起來，打完字再出現。" },
      { title: "謝謝回報問題的你", detail: "這次的修正來自使用者的回報。如果還是遇到跑位，請再告訴我們。" },
    ],
  },
  {
    id: "2026-12-08-trips-2",
    date: "2026-12-08",
    title: "旅程更好用了",
    items: [
      { title: "旅程預算", detail: "編輯旅程就能設預算，隨時看到這趟還能花多少。", href: "/trips" },
      { title: "旅程收據", detail: "整趟旅行的花費整理成一張圖，存到相簿或分享。", href: "/trips" },
      { title: "轉帳、餘額校正可以修改了", detail: "在明細點一下那筆紀錄就能改，不用再刪掉重記。", href: "/transactions" },
      { title: "一句話、語音、掃描記帳也能選旅程", detail: "確認畫面多了旅程欄位，可以改成別趟或不加入。" },
      { title: "餘額校正可以記成支出或收入", detail: "對帳差的金額多半是漏記的花費，校正時預設補記成一筆支出（或收入），也可以選只校正餘額。" },
    ],
  },
  {
    id: "2026-11-26-trips",
    date: "2026-11-26",
    title: "新功能：旅程",
    items: [
      { title: "旅程", detail: "建一個旅程，旅行期間記的帳會自動加進去，出發前、旅途中分開看。", href: "/trips" },
    ],
  },
  {
    id: "2026-11-19-themes",
    date: "2026-11-19",
    title: "小熊換裝了",
    items: [
      { title: "6 款主題配色", detail: "整個 App 換顏色，首頁小熊也會換上不同造型。到「帳號設定」就能換。", href: "/account#themes" },
    ],
  },
];

export const LATEST_NEWS_ID = NEWS[0].id;
