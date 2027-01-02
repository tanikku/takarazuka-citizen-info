import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  articlePage,
  indexPage,
  categoryPage,
  livecamPage,
  eventsPage,
  rankingPage,
  gikaiGuidePage,
  gianResultPage,
  zaiseiWatchPage,
  suisougakuGuidePage,
  guidePage,
  giinPage,
  giinIndexPage,
  GIIN_PAGES_HIDDEN,
  privacyPage,
  aboutPage,
  guideCharactersPage,
  GUIDE_CHARACTERS_SLUG,
  JITSURYOKU_SLUG,
  jitsuryokuMeta,
  jitsuryokuUpdatedDate,
  jitsuryokuPage,
  GUIDE_CHARACTERS_TITLE,
  GUIDE_CHARACTERS_DESCRIPTION,
  photoGalleryPage,
  FIELD_PHOTO_SLUG,
  adPolicyPage,
  contactPage,
  goikenPage,
  GOIKEN_PATH,
  GOIKEN_TITLE,
  GOIKEN_LEAD,
  notFoundPage,
  searchPage,
  CATEGORIES,
  AD_CONFIG,
  GIIN_PAGES_NOINDEX,
  RANKING_PAGE_NOINDEX,
} from "./templates.js";
import { validateArticles, PUBLISHABLE_SCORES } from "./lib/article-schema.js";
import { isListableAsUpcoming } from "./lib/article-status.js";
import { articleSitemapEntry, indexableSitemapEntries } from "./lib/indexing.js";
import { validateGuides } from "./lib/guide-schema.js";
import { zaiseiPageLastmod } from "./lib/zaisei-lastmod.js";
import { loadZaiseiKessan } from "./lib/zaisei-kessan.js";
import { pickFieldReportPhoto, isRankingFresh, buildFieldReportGallery } from "./lib/home-features.js";
import { validateExplainerImage, availableExplainerImage } from "./lib/explainer-image.js";
import { selectHomeNews, jstDateKey } from "./lib/home-news.js";
import { selectLocalPr, validateLocalPr } from "./lib/local-pr.js";
import { loadMaster, publishedTowns } from "./lib/area-master.js";
import { loadFeature, jitsuryokuFeaturePage, FEATURE_POSE_FILES } from "./lib/jitsuryoku-feature.js";
import { loadSenkyo, senkyoPage, SENKYO_PATH } from "./lib/senkyo-page.js";
import { loadEpisodes, selectEpisodes, resolveNow, resolveApproverKey, episodePage, episodeListHtml, episodeDate, latestEpisodeNotice } from "./lib/series-episodes.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, "..");
const ARTICLES_DIR = path.join(ROOT, "data", "articles");
const RANKING_FILE = path.join(ROOT, "data", "ranking.json");
const PHOTOS_DIR = path.join(ROOT, "assets", "photos");
// 2027年市議選の特設ページ（広告なし）。関連記事は特定の議員を大きく扱う記事が自動で出ないよう、固定のリストにしている
const SENKYO = loadSenkyo(path.join(ROOT, "data", "senkyo", "2027-shigi.json"));
const WEATHER_JSON = path.join(ROOT, "data", "weather.json");
const GIIN_JSON = path.join(ROOT, "data", "giin.json");
const GUIDES_DIR = path.join(ROOT, "data", "guides");
const GIKAI_GIAN_DIR = path.join(ROOT, "data", "gikai-gian");
const GIKAI_VOTES_DIR = path.join(ROOT, "data", "gikai-votes");
const ZAISEI_DIR = path.join(ROOT, "data", "zaisei");
const ZAISEI_KESSAN_DIR = path.join(ROOT, "data", "zaisei-kessan");
const EVENTS_DIR = path.join(ROOT, "data", "events");
const PUBLIC_DIR = path.join(ROOT, "public");
const ASSETS_DIR = path.join(ROOT, "assets");

// 独自ドメイン takarazuka-today.jp（2026-06-21取得・Cloudflare Pagesにカスタムドメイン設定済み）
const SITE_URL = "https://takarazuka-today.jp";

// 人気記事ランキングは、アクセスデータがこの件数以上蓄積されるまで「新着記事」で代替表示する
const RANKING_READY_THRESHOLD = 5;

// 記事価値スコアによる公開範囲: S/A=通常公開, B=一覧のみ, C=非公開（収集のみ）
// 公開対象スコア(S/A/B)は scripts/lib/article-schema.js を唯一の定義元とし、ここでは再定義しない
// （validator・publishableSlugsOf・build公開判定・promote・relatedArticles参照可否が同じルールを共有する）
const HOMEPAGE_FEATURE_SCORES = new Set(["S", "A"]);

// サイト自体のお知らせ（新機能追加等）。公式ニュース記事とは別枠で「今日の宝塚トピック」に一時的に表示する。untilを過ぎると自動的に消える
// トップの「まちカルテ」入口に出す件数（町丁目マスタと publish.json から数える）。マスタが無ければ従来の文言にする
function homeAreaStats() {
  const master = loadMaster();
  if (!master) return null;
  return { units: master.towns.reduce((n, t) => n + t.units.length, 0), publishedTowns: publishedTowns(master).published.length };
}

const SITE_NOTICES = [
  { text: "「吹奏楽コンクールガイド」を追加しました", href: "/category/kyoiku/suisougaku-guide", until: "2026-07-19" },
  { text: "「宝塚おでかけガイド」を追加しました（手塚治虫記念館・中山寺・清荒神清澄寺など）", href: "/category/kanko", until: "2026-07-30" },
  { text: "サイト内検索を追加しました。ページ上部の検索窓からキーワードで探せます", href: "/search", until: "2026-08-06" },
  { text: "おでかけガイドに6ページ追加（宝塚北SA・武田尾温泉・宝塚温泉・廃線ハイキング・あいあいパーク・ダリア園）", href: "/category/kanko", until: "2026-08-07" },
  { text: "市議会「議案採決一覧」に令和8年第3回定例会（9月）を追加しました。9月1日議決分を掲載中で、会期中に順次更新します", href: "/category/shigikai/gian", until: "2026-09-15" },  { text: "「まちカルテ」に宝塚市の全281町丁目の人口・世帯数の一覧を載せました。80町名は、町名ごとのページでごみの収集日・町内の公園・避難所まで確認できます", href: "/area/", until: "2026-12-16" },
  { text: "「2027年 宝塚市議会議員選挙 特設ページ」を開設しました。投票日は2027年4月25日（日）です（宝塚市・兵庫県の選挙管理委員会の案内）。定数・投票率・投票の方法を図解でまとめています", href: "/senkyo/2027-shigi", until: "2027-01-31" },
  { text: "「宝塚のお正月ガイド2027」を公開しました。初詣・交通規制・元日営業のスーパー・正月イベント・施設の休館をまとめています", href: "/category/kanko/hatsumode-guide", until: "2027-01-03" },
];

// 市議会の日程などの案内。サイト自体のお知らせではなく市議会についての情報なので、「市議会情報」の枠に出す（until を過ぎると自動的に消える）。
// 日程は市議会公式の資料で確認できたものだけを書く（会期：市公式「市議会の会期」2026年10月13日更新。一般質問の日程は12月分の公式PDFが未公開のため載せない）
const GIKAI_NOTICES = [
  { text: "12月定例会：会期は11月18日〜12月23日（36日間）です（市議会公式の会期日程による。変更される場合があります）", href: "/category/shigikai", until: "2026-12-16" },
];

function loadArticles() {
  if (!fs.existsSync(ARTICLES_DIR)) return [];

  return fs
    .readdirSync(ARTICLES_DIR)
    .filter((file) => file.endsWith(".json"))
    .map((file) => {
      const raw = fs.readFileSync(path.join(ARTICLES_DIR, file), "utf-8");
      return JSON.parse(raw);
    })
    .sort((a, b) => (a.publishedAt < b.publishedAt ? 1 : -1));
}

function loadGuides() {
  if (!fs.existsSync(GUIDES_DIR)) return [];
  return fs.readdirSync(GUIDES_DIR)
    .filter((f) => f.endsWith(".json"))
    .map((f) => JSON.parse(fs.readFileSync(path.join(GUIDES_DIR, f), "utf-8")))
    .map((g) => ({ ...g, category: CATEGORIES.find((c) => c.key === g.categoryKey) }));
}

function loadGiin() {
  if (!fs.existsSync(GIIN_JSON)) return [];
  return JSON.parse(fs.readFileSync(GIIN_JSON, "utf-8"));
}

// 議案採決一覧：開催回ごとの議案・審議結果（宝塚市議会「議案等一覧・審議結果」をもとに人手で作成）
function loadGianSessions() {
  if (!fs.existsSync(GIKAI_GIAN_DIR)) return [];
  return fs
    .readdirSync(GIKAI_GIAN_DIR)
    .filter((f) => f.endsWith(".json"))
    .map((f) => JSON.parse(fs.readFileSync(path.join(GIKAI_GIAN_DIR, f), "utf-8")))
    .sort((a, b) => (a.sessionTerm < b.sessionTerm ? 1 : -1));
}

// 財政ウォッチ：宝塚市が公表する「財政状況」（現行は年2回・6月と12月。2027年4月1日から年1回・12月）をもとに作成。period（例: r8-06）の降順（新しい順）に並べる
function loadZaiseiPeriods() {
  if (!fs.existsSync(ZAISEI_DIR)) return [];
  return fs
    .readdirSync(ZAISEI_DIR)
    .filter((f) => f.endsWith(".json"))
    .map((f) => JSON.parse(fs.readFileSync(path.join(ZAISEI_DIR, f), "utf-8")))
    .sort((a, b) => (a.period < b.period ? 1 : -1));
}

// 西阪神吹奏楽コンクールガイド：年度ごとのJSON（例: suisougaku-2026.json）をyearの降順（新しい順）に並べる。翌年以降はJSONを追加するだけで最新年が表示される
function loadSuisougakuYears() {
  if (!fs.existsSync(EVENTS_DIR)) return [];
  return fs
    .readdirSync(EVENTS_DIR)
    .filter((f) => f.startsWith("suisougaku-") && f.endsWith(".json"))
    .map((f) => JSON.parse(fs.readFileSync(path.join(EVENTS_DIR, f), "utf-8")))
    .sort((a, b) => b.year - a.year);
}

// 議員別の表決結果：決議日ごとのPDF（議員の賛否）をClaudeが読み取って作成。billNumber+decidedAtで議案採決一覧と緩く連携する。
// 1つの議案に表決が複数ある場合（修正案と修正部分を除く原案など。voteTarget で区別）に備えて、値は表決記録の配列にする
function loadGikaiVoteIndex() {
  const index = new Map();
  if (!fs.existsSync(GIKAI_VOTES_DIR)) return index;
  for (const file of fs.readdirSync(GIKAI_VOTES_DIR).filter((f) => f.endsWith(".json"))) {
    const data = JSON.parse(fs.readFileSync(path.join(GIKAI_VOTES_DIR, file), "utf-8"));
    for (const bill of data.bills) {
      const key = `${bill.billNumber}|${data.decidedAt}`;
      const list = index.get(key) ?? [];
      list.push({ ...bill, verified: data.verified, verifiedAt: data.verifiedAt });
      index.set(key, list);
    }
  }
  return index;
}

function loadWeather() {
  if (!fs.existsSync(WEATHER_JSON)) return null;
  try {
    return JSON.parse(fs.readFileSync(WEATHER_JSON, "utf-8"));
  } catch {
    return null;
  }
}


function computeTodayCounts(publishedArticles) {
  const now = Date.now();
  const sevenDaysAgo = now - 7 * 24 * 60 * 60 * 1000;
  const isWithin7Days = (a) => new Date(a.publishedAt).getTime() >= sevenDaysAgo;

  return {
    event: publishedArticles.filter((a) => a.category === "イベント").length,
    city: publishedArticles.filter((a) => a.sourceName === "宝塚市公式サイト" && isWithin7Days(a)).length,
    pref: publishedArticles.filter((a) => a.sourceName === "兵庫県公式サイト" && isWithin7Days(a)).length,
    police: publishedArticles.filter((a) => a.sourceName === "兵庫県警察" && isWithin7Days(a)).length,
  };
}

function buildEventOccurrences(publishedArticles) {
  const todayKey = todayDateKey();
  const occurrences = [];
  for (const article of publishedArticles) {
    if (!Array.isArray(article.eventDates) || !isListableAsUpcoming(article)) continue;
    for (const date of article.eventDates) {
      if (date >= todayKey) occurrences.push({ article, date });
    }
  }
  occurrences.sort((a, b) => (a.date < b.date ? -1 : 1));
  return occurrences;
}

// "YYYY-MM-DD"の文字列から曜日（0=日〜6=土）をタイムゾーンに依存せず求める
function dayOfWeek(dateKey) {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

function addDaysToKey(dateKey, days) {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

function lastDayOfMonthKey(dateKey) {
  const [y, m] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m, 0)); // 翌月の0日 = 当月末日
  return dt.toISOString().slice(0, 10);
}

function splitEventsByRange(occurrences) {
  const todayKey = todayDateKey();
  const weekEndKey = addDaysToKey(todayKey, 7);
  const monthEndKey = lastDayOfMonthKey(todayKey);

  const today = occurrences.filter((o) => o.date === todayKey);
  const thisWeekend = occurrences.filter((o) => {
    if (o.date > weekEndKey) return false;
    const dow = dayOfWeek(o.date);
    return dow === 0 || dow === 6;
  });
  const thisMonth = occurrences.filter((o) => o.date <= monthEndKey);
  return { today, thisWeekend, thisMonth };
}

function loadRanking() {
  if (!fs.existsSync(RANKING_FILE)) return null;
  try {
    const data = JSON.parse(fs.readFileSync(RANKING_FILE, "utf-8"));
    // 集計が古いランキングは使わない（トップでは欄ごと出さず、/ranking/ は従来どおり新着で代替する）
    if (Array.isArray(data.top) && data.top.length >= RANKING_READY_THRESHOLD && isRankingFresh(data, todayDateKey())) {
      return data;
    }
  } catch {
    return null;
  }
  return null;
}

function todayDateLabel() {
  const now = new Date();
  return now.toLocaleDateString("ja-JP", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "long",
    day: "numeric",
    weekday: "short",
  });
}

function todayDateKey() {
  return jstDateKey(new Date()); // YYYY-MM-DD（日本時間）
}

function writeFile(relativePath, content) {
  const filePath = path.join(PUBLIC_DIR, relativePath);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content);
}

function buildSitemap(publishedArticles, categoryPageKeys, giinWithArticles, guides, gianSessions, zaiseiPeriods, suisougakuYears, zaiseiKessan = null, jitsuryokuFeature = null, seriesEpisodes = []) {
  const today = todayDateKey();
  const entries = [
    { loc: `${SITE_URL}/`, lastmod: today },
    ...[...categoryPageKeys].map((key) => ({ loc: `${SITE_URL}/category/${key}`, lastmod: today })),
    { loc: `${SITE_URL}/livecam`, lastmod: today },
    { loc: `${SITE_URL}/events/`, lastmod: today },
    { loc: `${SITE_URL}/ranking/`, lastmod: today, noindex: RANKING_PAGE_NOINDEX },
    { loc: `${SITE_URL}/category/shigikai/guide`, lastmod: today },
    ...(SENKYO ? [{ loc: `${SITE_URL}/${SENKYO_PATH}`, lastmod: SENKYO.lastUpdated }] : []),
    { loc: `${SITE_URL}/privacy`, lastmod: today },
    { loc: `${SITE_URL}/about`, lastmod: today },
    { loc: `${SITE_URL}/${GUIDE_CHARACTERS_SLUG}`, lastmod: "2026-10-16" },
    // 企画紹介ページの更新日はビルド日にせず、新しい回の公開でだけ進める
    { loc: `${SITE_URL}/${JITSURYOKU_SLUG}`, lastmod: jitsuryokuUpdatedDate(latestEpisodeNotice(seriesEpisodes)) },
    ...(jitsuryokuFeature?.status === "published" ? [{ loc: `${SITE_URL}/${JITSURYOKU_SLUG}/${jitsuryokuFeature.slug}`, lastmod: jitsuryokuFeature.lastUpdated }] : []),
    // 各回は本文の更新日（content.updatedAt）。改訂した回（第3回など）は改訂日になる。公開日より前の値は使わない
    ...seriesEpisodes.map((ep) => {
      const updated = ep.content?.updatedAt;
      return { loc: `${SITE_URL}/${JITSURYOKU_SLUG}/${ep.slug}`, lastmod: updated && updated > episodeDate(ep) ? updated : episodeDate(ep) };
    }),
    { loc: `${SITE_URL}/${FIELD_PHOTO_SLUG}`, lastmod: today },
    { loc: `${SITE_URL}/ad-policy`, lastmod: today },
    { loc: `${SITE_URL}/contact`, lastmod: today },
    { loc: `${SITE_URL}${GOIKEN_PATH}`, lastmod: today },
    ...guides.map((g) => ({ loc: `${SITE_URL}/category/${g.categoryKey}/${g.slug}`, lastmod: g.updatedAt })),
    ...(gianSessions.length > 0 ? [{ loc: `${SITE_URL}/category/shigikai/gian`, lastmod: today }] : []),
    ...(zaiseiPeriods.length > 0 ? [{ loc: `${SITE_URL}/category/shigikai/zaisei-watch`, lastmod: zaiseiPageLastmod(zaiseiPeriods, zaiseiKessan) }] : []),
    ...(suisougakuYears.length > 0 ? [{ loc: `${SITE_URL}/category/kyoiku/suisougaku-guide`, lastmod: today }] : []),
    ...(giinWithArticles.length > 0 ? [{ loc: `${SITE_URL}/giin/`, lastmod: today, noindex: GIIN_PAGES_NOINDEX }] : []),
    ...giinWithArticles.map((giin) => ({ loc: `${SITE_URL}/giin/${giin.slug}`, lastmod: today, noindex: GIIN_PAGES_NOINDEX })),
    ...publishedArticles.map((article) => articleSitemapEntry(article, SITE_URL)),
  ];

  const body = indexableSitemapEntries(entries)
    .map((e) => `<url><loc>${e.loc}</loc><lastmod>${e.lastmod}</lastmod></url>`)
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${body}
</urlset>
`;
}

// サイト内検索用インデックス。ビルドごとに全ページから自動生成するため、記事・ガイドを追加するだけで検索対象になる
function buildSearchIndex({ publishedArticles, categorySections, guides, gianSessions, zaiseiPeriods, suisougakuYears, giinWithArticles, zaiseiKessan = null, jitsuryokuFeature = null, seriesEpisodes = [] }) {
  const entries = [];

  for (const article of publishedArticles) {
    entries.push({
      title: article.prNotice ? `【PR】${article.title}` : article.title,
      description: article.description ?? article.summary ?? "",
      category: article.category,
      keywords: "",
      url: `/articles/${article.slug}`,
    });
  }

  for (const guide of guides) {
    const keywords = [
      ...(guide.toc ?? []).map((t) => t.label),
      ...(guide.faq ?? []).map((f) => f.q),
    ].join(" ");
    entries.push({
      title: guide.title,
      description: guide.lead ?? "",
      category: guide.category?.label ?? "",
      keywords,
      url: `/category/${guide.categoryKey}/${guide.slug}`,
    });
  }

  for (const section of categorySections) {
    entries.push({
      title: `${section.label}の記事一覧`,
      description: `宝塚市の「${section.label}」に関する記事一覧です。`,
      category: section.label,
      keywords: "",
      url: `/category/${section.key}`,
    });
  }

  if (gianSessions.length > 0) {
    entries.push({
      title: "議案採決一覧",
      description: "宝塚市議会で審議された議案の採決結果（可決・否決等）と、市民生活への影響をご案内します。",
      category: "市議会",
      keywords: "議決 賛否 議員",
      url: "/category/shigikai/gian",
    });
  }
  if (zaiseiPeriods.length > 0) {
    entries.push({
      title: "宝塚市財政ウォッチ",
      description: "宝塚市が公表する「財政状況」をもとに、主要な財政指標を市民向けに整理して紹介するページです。",
      category: "市議会",
      keywords: zaiseiKessan ? "予算 市税収入 市債残高 基金残高 決算 実質収支 財政調整基金" : "予算 市税収入 市債残高 基金残高",
      url: "/category/shigikai/zaisei-watch",
    });
  }
  if (suisougakuYears.length > 0) {
    entries.push({
      title: "吹奏楽コンクールガイド",
      description: "宝塚市内の中学校・高校が出場する吹奏楽コンクールの大会情報・結果をまとめたガイドページです。",
      category: "教育",
      keywords: "西阪神地区大会 県大会 中学校 高校",
      url: "/category/kyoiku/suisougaku-guide",
    });
  }
  entries.push({
    title: "宝塚市議会のしくみ・市議会ウォッチの見方",
    description: "宝塚市議会のしくみをわかりやすく解説。本会議と委員会の違い、定例会・臨時会の違いなどを紹介します。",
    category: "市議会",
    keywords: "",
    url: "/category/shigikai/guide",
  });

  if (giinWithArticles.length > 0) {
    entries.push({
      title: "議員活動サマリー一覧",
      description: "宝塚市議会議員の公開発言を時系列で整理した一覧です。",
      category: "市議会",
      keywords: giinWithArticles.map((g) => g.name).join(" "),
      url: "/giin/",
    });
    for (const giin of giinWithArticles) {
      entries.push({
        title: `${giin.name}議員の発言記録`,
        description: `${giin.name}議員の市議会会議録に基づく公開発言を時系列で整理したページです。`,
        category: "市議会",
        keywords: "",
        url: `/giin/${giin.slug}`,
      });
    }
  }

  entries.push(
    {
      title: "武庫川ライブカメラ",
      description: "武庫川（武田尾・生瀬）と大堀川・波豆川のライブカメラをまとめてリンク。水位基準もあわせて確認できます。",
      category: "防災",
      keywords: "河川監視カメラ 水位",
      url: "/livecam",
    },
    {
      title: "イベントカレンダー",
      description: "宝塚市内で開催されるイベントの今日・今週末・今月の予定一覧です。",
      category: "イベント",
      keywords: "",
      url: "/events/",
    },
    {
      // ランキングが有効でも無効（新着で代替）でも事実と矛盾しない表記にする
      title: "ランキング・新着記事",
      description: "アクセスランキングを確認できるページです。最新ランキングを表示できない場合は新着記事を表示します。",
      category: "",
      keywords: "",
      url: "/ranking/",
    },
    {
      title: GUIDE_CHARACTERS_TITLE,
      description: GUIDE_CHARACTERS_DESCRIPTION,
      category: "",
      keywords: "たから まどか たからワン 案内役 柴犬",
      url: `/${GUIDE_CHARACTERS_SLUG}`,
    },
    ...(SENKYO ? [{ title: SENKYO.title, description: SENKYO.description, category: "市議会", keywords: "市議選 市議会議員選挙 選挙 2027 投票日 告示日 定数 25人 投票率 期日前投票 投票の方法", url: `/${SENKYO_PATH}` }] : []),
    {
      title: "現地取材フォト",
      description: "宝塚Todayが現地で撮影した宝塚市内の写真を、場所ごとに取材日とあわせてまとめています。",
      category: "",
      keywords: "写真 フォト 現地取材 ダリア園 あいあいパーク 清荒神 中山寺",
      url: `/${FIELD_PHOTO_SLUG}`,
    },
    {
      ...jitsuryokuMeta(latestEpisodeNotice(seriesEpisodes)),
      category: "",
      keywords: `宝塚の実力 比較 5都市 伊丹 厚木 茅ヶ崎 流山 松本 統計 第1弾${seriesEpisodes.map((ep) => ` 第${ep.episode}弾`).join("")}`,
      url: `/${JITSURYOKU_SLUG}`,
    },
    ...seriesEpisodes.map((ep) => ({ title: ep.title, description: ep.description, category: "", keywords: "宝塚の実力 連載", url: `/${JITSURYOKU_SLUG}/${ep.slug}` })),
    ...(jitsuryokuFeature?.status === "published" ? [{ title: jitsuryokuFeature.title, description: jitsuryokuFeature.description, category: "", keywords: "宝塚の実力 税収 市税 昼夜間人口 産業 小売業 比較", url: `/${JITSURYOKU_SLUG}/${jitsuryokuFeature.slug}` }] : []),
    {
      title: "運営者情報",
      description: "Takarazuka Todayのサイト名・目的・編集方針・運営体制について説明します。",
      category: "",
      keywords: "",
      url: "/about",
    },
    {
      title: "お問い合わせ",
      description: "Takarazuka Todayへのお問い合わせはこちらから。記事内容の訂正依頼・情報提供・PR・広告掲載のご相談を受け付けています。",
      category: "",
      keywords: "",
      url: "/contact",
    },
    {
      title: GOIKEN_TITLE,
      description: GOIKEN_LEAD,
      category: "",
      keywords: "意見 要望 まちカルテ",
      url: GOIKEN_PATH,
    },
  );

  return entries;
}

function main() {
  fs.rmSync(PUBLIC_DIR, { recursive: true, force: true });

  const allArticles = loadArticles();
  // 記事JSONを直接編集した場合の不正schemaをここで検出する（read-only。データは書き換えない）
  const articleValidation = validateArticles(allArticles);
  for (const warning of articleValidation.warnings) console.warn(`記事データ警告: ${warning}`);
  if (articleValidation.errors.length > 0) {
    for (const error of articleValidation.errors) console.error(`記事データエラー: ${error}`);
    throw new Error(`記事データに ${articleValidation.errors.length} 件のエラーがあります。ビルドを中止しました。`);
  }
  const skippedCount = allArticles.length - allArticles.filter((a) => PUBLISHABLE_SCORES.has(a.valueScore)).length;

  // C評価（非公開）は完全に除外。記事詳細ページもサイトマップにも含めない
  const publishedArticles = allArticles.filter((a) => PUBLISHABLE_SCORES.has(a.valueScore));
  // S/Aのみがトップニュース・今日のトピック・カテゴリープレビューなど目立つ場所に表示される
  const featuredArticles = publishedArticles.filter((a) => HOMEPAGE_FEATURE_SCORES.has(a.valueScore));

  const todayKey = todayDateKey();
  // トップの「注目・新着ニュース」。S/Aの中から、鮮度・近い予定・継続中の重要情報で選ぶ（lib/home-news.js）
  const activeNotices = SITE_NOTICES.filter((n) => todayKey <= n.until);
  const gikaiNotices = GIKAI_NOTICES.filter((n) => todayKey <= n.until);
  const ranking = loadRanking();
  const giinList = loadGiin();
  const guides = loadGuides();
  const guideValidation = validateGuides(guides);
  if (guideValidation.errors.length > 0) {
    for (const error of guideValidation.errors) console.error(`ガイドデータエラー: ${error}`);
    throw new Error(`ガイドデータに ${guideValidation.errors.length} 件のエラーがあります。ビルドを中止しました。`);
  }
  const gianSessions = loadGianSessions();
  const gikaiVoteIndex = loadGikaiVoteIndex();

  // 「3〜4ポイント解説」画像：記事はschemaで検証済み。議案採決一覧の開催回データはここで検証する。
  // 画像ファイルが assets/photos/ に未配置のものはページに出さない（素材がそろうまで何も表示しない）
  const explainerShown = [];
  const explainerMissing = [];
  for (const session of gianSessions) {
    if (session.explainerImage === undefined) continue;
    const errors = validateExplainerImage(session.explainerImage, `議案採決一覧（${session.sessionName}）.explainerImage`);
    if (errors.length > 0) throw new Error(errors.join(" / "));
  }
  for (const item of [...publishedArticles, ...gianSessions]) {
    if (item.explainerImage === undefined) continue;
    if (availableExplainerImage(item.explainerImage, PHOTOS_DIR)) {
      explainerShown.push(item.explainerImage.src);
    } else {
      explainerMissing.push(item.explainerImage.src);
      delete item.explainerImage;
    }
  }
  const zaiseiPeriods = loadZaiseiPeriods();
  const zaiseiKessan = loadZaiseiKessan(ZAISEI_KESSAN_DIR)[0] ?? null;
  const suisougakuYears = loadSuisougakuYears();
  // 「宝塚の実力」第1弾。status が draft の間は noindex で、サイトマップ・検索インデックスに載せない
  const jitsuryokuFeature = loadFeature(path.join(ROOT, "data", "jitsuryoku", "zeishu-shigoto.json"));
  // 「宝塚の実力」第2回以降（予約公開）。承認・時刻・保留の判定を通ったものだけを出力する（判定は lib/series-episodes.js）
  const seriesNow = resolveNow(process.env);
  const seriesSelection = selectEpisodes(loadEpisodes(path.join(ROOT, "data", "jitsuryoku", "episodes")), {
    now: seriesNow,
    approverPublicKey: resolveApproverKey(process.env),
    reservedSlugs: [jitsuryokuFeature?.slug].filter(Boolean),
  });
  if (seriesSelection.errors.length > 0) throw new Error(`連載の公開判定でエラー: ${seriesSelection.errors.join(" / ")}`);
  const seriesEpisodes = seriesSelection.publish;
  const latestEpisode = latestEpisodeNotice(seriesEpisodes);
  // トップの「注目・新着ニュース」。通常記事に加えて、公開済みの連載の最新回（7日未満）を、枠を占領しない形で含める。
  // seriesEpisodes は公開判定を通った回だけなので、未公開・承認前の回は入らない（lib/home-news.js）
  const featuredNews = selectHomeNews(featuredArticles, todayKey, seriesEpisodes);
  // トップの「地域のお店・団体から【PR】」枠
  const localPrPath = path.join(ROOT, "data", "local-pr.json");
  const localPrList = fs.existsSync(localPrPath) ? JSON.parse(fs.readFileSync(localPrPath, "utf-8")) : [];
  const prArticles = new Map(publishedArticles.map((a) => [a.slug, a]));
  const localPrErrors = validateLocalPr(localPrList, prArticles);
  if (localPrErrors.length > 0) throw new Error(`PR枠の掲載リストにエラー: ${localPrErrors.join(" / ")}`);
  const localPr = selectLocalPr(localPrList, todayKey, prArticles);
  // トップの「これまでの回」カード：最新回を除く公開済みの回を新しい順に、第1弾（仕組みの対象外）を末尾に並べる
  const md = (key) => { const [, m, d] = key.split("-").map(Number); return `${m}月${d}日`; };
  const seriesPrevious = [
    ...[...seriesEpisodes].sort((a, b) => b.episode - a.episode).filter((ep) => ep.slug !== latestEpisode?.slug).map((ep) => ({ episode: ep.episode, slug: ep.slug, title: ep.title, dateLabel: md(episodeDate(ep)) })),
    ...(jitsuryokuFeature?.status === "published" && latestEpisode ? [{ episode: 1, slug: jitsuryokuFeature.slug, title: jitsuryokuFeature.title, dateLabel: md(jitsuryokuFeature.lastUpdated) }] : []),
  ];

  // カテゴリーごとに、公開対象（S/A/B）の記事をまとめる。記事が1件以上、またはガイドページがある場合のみカテゴリーページを生成する
  const categorySections = CATEGORIES.map((cat) => ({
    ...cat,
    allArticles: publishedArticles.filter((a) => a.category === cat.label),
    featuredArticles: featuredArticles.filter((a) => a.category === cat.label),
    guides: guides.filter((g) => g.categoryKey === cat.key),
  })).filter((section) => section.allArticles.length > 0 || section.guides.length > 0);

  const categoryPageKeys = new Set(categorySections.map((s) => s.key));

  writeFile(
    "index.html",
    indexPage({
      featuredNews,
      todayKey,
      categoryPageKeys,
      publishedArticles,
      ranking,
      weather: loadWeather(),
      todayCounts: computeTodayCounts(publishedArticles),
      fieldReportPhoto: pickFieldReportPhoto(todayKey),
      dateLabel: todayDateLabel(),
      siteUrl: SITE_URL,
      hasGianPage: gianSessions.length > 0,
      activeNotices,
      gikaiNotices,
      latestEpisode,
      seriesPrevious,
      areaStats: homeAreaStats(),
      localPr,
    }),
  );

  // 関連記事のtitle解決用。C評価（非公開）は記事ページが生成されないため、公開記事だけを対象にする
  // （validateArticles の参照先チェックと同じ集合を使う）
  const articlesBySlug = new Map(publishedArticles.map((a) => [a.slug, a]));
  for (const article of publishedArticles) {
    writeFile(`articles/${article.slug}.html`, articlePage(article, SITE_URL, giinList, articlesBySlug, { todayKey }));
  }

  for (const section of categorySections) {
    const hasGianPage = section.key === "shigikai" && gianSessions.length > 0;
    const hasZaiseiPage = section.key === "shigikai" && zaiseiPeriods.length > 0;
    const hasSuisougakuPage = section.key === "kyoiku" && suisougakuYears.length > 0;
    writeFile(`category/${section.key}.html`, categoryPage(section, section.allArticles, SITE_URL, section.guides, hasGianPage, hasZaiseiPage, hasSuisougakuPage));
  }
  for (const guide of guides) {
    writeFile(`category/${guide.categoryKey}/${guide.slug}.html`, guidePage(guide, SITE_URL));
  }
  writeFile("livecam.html", livecamPage(SITE_URL));
  writeFile("category/shigikai/guide.html", gikaiGuidePage(SITE_URL));
  if (gianSessions.length > 0) {
    writeFile("category/shigikai/gian.html", gianResultPage(gianSessions, gikaiVoteIndex, SITE_URL));
  }
  if (zaiseiPeriods.length > 0) {
    writeFile("category/shigikai/zaisei-watch.html", zaiseiWatchPage(zaiseiPeriods, SITE_URL, zaiseiKessan));
  }
  if (suisougakuYears.length > 0) {
    writeFile("category/kyoiku/suisougaku-guide.html", suisougakuGuidePage(suisougakuYears, SITE_URL));
  }
  writeFile("privacy.html", privacyPage(SITE_URL));
  writeFile("about.html", aboutPage(SITE_URL));
  writeFile(`${GUIDE_CHARACTERS_SLUG}.html`, guideCharactersPage(SITE_URL));
  writeFile(`${JITSURYOKU_SLUG}.html`, jitsuryokuPage(SITE_URL, episodeListHtml(seriesEpisodes, jitsuryokuFeature?.status === "published" ? { slug: jitsuryokuFeature.slug, title: jitsuryokuFeature.title, date: jitsuryokuFeature.lastUpdated } : null), latestEpisode));
  for (const ep of seriesEpisodes) writeFile(`${JITSURYOKU_SLUG}/${ep.slug}.html`, episodePage(ep, SITE_URL));
  if (jitsuryokuFeature) writeFile(`${JITSURYOKU_SLUG}/${jitsuryokuFeature.slug}.html`, jitsuryokuFeaturePage(jitsuryokuFeature, SITE_URL));
  writeFile(`${FIELD_PHOTO_SLUG}.html`, photoGalleryPage(buildFieldReportGallery(guides), SITE_URL));
  if (SENKYO) writeFile(`${SENKYO_PATH}.html`, senkyoPage(SENKYO, SITE_URL, ["gikai-2026-12-11", "gikai-2026-12-discussion"].map((slug) => publishedArticles.find((a) => a.slug === slug)).filter(Boolean)));
  writeFile("ad-policy.html", adPolicyPage(SITE_URL));
  writeFile("contact.html", contactPage(SITE_URL, process.env.TURNSTILE_SITE_KEY));
  writeFile(`${GOIKEN_PATH.slice(1)}.html`, goikenPage(SITE_URL, process.env.TURNSTILE_SITE_KEY));
  // 未マッチURL用。Cloudflare Pagesがルート直下の404.htmlをHTTP 404で自動配信する（sitemap・検索インデックスには載せない）
  writeFile("404.html", notFoundPage(SITE_URL));

  const giinWithArticles = GIIN_PAGES_HIDDEN ? [] : giinList.filter(
    (giin) => publishedArticles.filter((a) => (a.giin ?? []).includes(giin.slug)).length > 0,
  );
  for (const giin of giinWithArticles) {
    const relatedArticles = publishedArticles.filter((a) => (a.giin ?? []).includes(giin.slug));
    writeFile(`giin/${giin.slug}.html`, giinPage(giin, relatedArticles, SITE_URL));
  }
  if (giinWithArticles.length > 0) {
    writeFile("giin/index.html", giinIndexPage(giinWithArticles, SITE_URL));
  }

  const eventOccurrences = buildEventOccurrences(publishedArticles);
  const { today: todayEvents, thisWeekend, thisMonth } = splitEventsByRange(eventOccurrences);
  writeFile("events/index.html", eventsPage({ todayEvents, thisWeekend, thisMonth, siteUrl: SITE_URL }));
  writeFile("ranking/index.html", rankingPage(ranking, publishedArticles, SITE_URL));

  writeFile("sitemap.xml", buildSitemap(publishedArticles, categoryPageKeys, giinWithArticles, guides, gianSessions, zaiseiPeriods, suisougakuYears, zaiseiKessan, jitsuryokuFeature, seriesEpisodes));
  writeFile("robots.txt", `User-agent: *\nAllow: /\nSitemap: ${SITE_URL}/sitemap.xml\n`);

  // 公開終了した /mukogawa/ は、上位互換の /livecam へCloudflare Pages標準の_redirectsで恒久転送する（フェーズE-2）。
  // 末尾スラッシュの有無どちらでも受けられるよう2行とも明示する。
  // 一般論中心だった「学校年間イベントガイド」は、確認方法だけを学校情報ガイドへ統合した（2026-10-14）。
  // .html付きのURLもCloudflare Pagesの正規化に頼らず、元ファイルが無くなった後も確実に転送されるよう明示する。
  // 退役記事のうち、内容が現行ページに実質的に引き継がれているものだけを転送する（2026-10-17監査でA判定の5件）。
  // 吹奏楽コンクールの結果・出演時刻の3記事は、学校名・賞・代表・出典をガイドへ移したうえで統合した（2026-12、AdSense承認に向けた改善）。
  // リニューアルのお知らせ記事は、編集方針などの内容を運営者情報（/about）が引き継いでいるため転送する（2026-12、Phase G）。
  // C区分の整理（2026-12-26）：市民祭りの事前案内は取材レポートへ、保育所4月入所は子育てガイドへ、ユース保健室は相談窓口まとめへ、
  // 有効な情報を移したうえで転送する。
  // それ以外の退役記事は404のまま。元ファイルが無いと.html付きURLは308されず404になるため、こちらも2行ずつ明示する。
  writeFile(
    "_redirects",
    [
      "/mukogawa /livecam 301",
      "/mukogawa/ /livecam 301",
      "/category/kyoiku/nenkan-event-guide /category/kyoiku/guide 301",
      "/category/kyoiku/nenkan-event-guide.html /category/kyoiku/guide 301",
      "/articles/kitsuen-kinshi-takarazuka-2026 /category/kurashi/kitsuen-guide 301",
      "/articles/kitsuen-kinshi-takarazuka-2026.html /category/kurashi/kitsuen-guide 301",
      "/articles/poisute-jorei-2026 /category/kurashi/kitsuen-guide 301",
      "/articles/poisute-jorei-2026.html /category/kurashi/kitsuen-guide 301",
      "/articles/daria-en-2026 /category/kanko/dahlia-en-guide 301",
      "/articles/daria-en-2026.html /category/kanko/dahlia-en-guide 301",
      "/articles/daria-en-encho-2026 /category/kanko/dahlia-en-guide 301",
      "/articles/daria-en-encho-2026.html /category/kanko/dahlia-en-guide 301",
      "/articles/sf3rpgwmqgakedmvbtya /articles/tezuka-drama-shomei-2026 301",
      "/articles/sf3rpgwmqgakedmvbtya.html /articles/tezuka-drama-shomei-2026 301",
      "/articles/suikon-kenTaikai-kekka-2026 /category/kyoiku/suisougaku-guide 301",
      "/articles/suikon-kenTaikai-kekka-2026.html /category/kyoiku/suisougaku-guide 301",
      "/articles/suikon-kansai-kekka-2026 /category/kyoiku/suisougaku-guide 301",
      "/articles/suikon-kansai-kekka-2026.html /category/kyoiku/suisougaku-guide 301",
      "/articles/suikon-kenTaikai-schedule-2026 /category/kyoiku/suisougaku-guide 301",
      "/articles/suikon-kenTaikai-schedule-2026.html /category/kyoiku/suisougaku-guide 301",
      "/articles/site-renewal-2026 /about 301",
      "/articles/site-renewal-2026.html /about 301",
      "/articles/takarazuka-shimin-matsuri-2026 /articles/takarazuka-shimin-matsuri-2026-report 301",
      "/articles/takarazuka-shimin-matsuri-2026.html /articles/takarazuka-shimin-matsuri-2026-report 301",
      "/articles/hoiku-nyusho-r9-4gatsu /category/kosodate/guide 301",
      "/articles/hoiku-nyusho-r9-4gatsu.html /category/kosodate/guide 301",
      "/articles/youth-hokenroom-2026 /articles/kodomo-sodan-madoguchi-2026 301",
      "/articles/youth-hokenroom-2026.html /articles/kodomo-sodan-madoguchi-2026 301",
      // 議員活動サマリーの一時非公開。再公開するので、ブラウザに記憶される301ではなく302にする
      ...(GIIN_PAGES_HIDDEN ? ["/giin /category/shigikai 302", "/giin/* /category/shigikai 302"] : []),
    ].join("\n") + "\n"
  );

  // AdSense導入準備（フェーズ21）：data/ad-config.jsonのadsTxtに内容を設定するとads.txtが出力される。未設定の間は生成しない
  if (AD_CONFIG.adsTxt) {
    writeFile("ads.txt", `${AD_CONFIG.adsTxt}\n`);
  }

  const searchIndex = buildSearchIndex({ publishedArticles, categorySections, guides, gianSessions, zaiseiPeriods, suisougakuYears, giinWithArticles, zaiseiKessan, jitsuryokuFeature, seriesEpisodes });
  writeFile("search-index.json", JSON.stringify(searchIndex));
  writeFile("search.html", searchPage(SITE_URL));
  writeFile("js/search.js", fs.readFileSync(path.join(ASSETS_DIR, "search.js"), "utf-8"));
  // トップのメインビジュアルの手動切り替え（正式A案）
  writeFile("js/hero.js", fs.readFileSync(path.join(ASSETS_DIR, "hero.js"), "utf-8"));

  writeFile("css/style.css", fs.readFileSync(path.join(ASSETS_DIR, "style.css"), "utf-8"));
  writeFile("js/theme.js", fs.readFileSync(path.join(ASSETS_DIR, "theme.js"), "utf-8"));
  writeFile("js/zeishu-city-select.js", fs.readFileSync(path.join(ASSETS_DIR, "zeishu-city-select.js"), "utf-8"));
  writeFile("js/contact-form.js", fs.readFileSync(path.join(ASSETS_DIR, "contact-form.js"), "utf-8"));
  writeFile("favicon.svg", fs.readFileSync(path.join(ASSETS_DIR, "favicon.svg"), "utf-8"));
  writeFile("img/header-banner.png", fs.readFileSync(path.join(ASSETS_DIR, "header-banner.png")));
  writeFile("img/jitsuryoku-visual.webp", fs.readFileSync(path.join(ASSETS_DIR, "jitsuryoku-visual.webp")));
  writeFile("photos/takarazuka-kita-sa.jpg", fs.readFileSync(path.join(ASSETS_DIR, "photos", "takarazuka-kita-sa.jpg")));
  // 案内役（たから まどか・たからワン）の正式原画。紹介ページで表示する（元PNGはコピーしない）
  for (const file of fs.readdirSync(path.join(ASSETS_DIR, "characters")).filter((f) => f.endsWith(".webp"))) {
    writeFile(`characters/${file}`, fs.readFileSync(path.join(ASSETS_DIR, "characters", file)));
  }
  // 特集ページ用の、正式原画から切り出したポーズ
  for (const file of FEATURE_POSE_FILES) {
    writeFile(`characters/poses/${file}`, fs.readFileSync(path.join(ASSETS_DIR, "characters", "poses", file)));
  }
  // ガイドの現地取材写真（WebP）はファイル追加だけで公開されるよう一括コピーする
  for (const file of fs.readdirSync(PHOTOS_DIR).filter((f) => f.endsWith(".webp"))) {
    writeFile(`photos/${file}`, fs.readFileSync(path.join(PHOTOS_DIR, file)));
  }

  // 宝塚市オープンデータの写真（data/photos.json）は、利用条件がCC BY-NC-ND 4.0（非営利・改変不可）で、広告のある当サイトでの利用許諾を確認できないため公開しない（2026-12-25 PM判断）

  console.log(`連載「宝塚の実力」（第2回以降）: 公開${seriesEpisodes.length}件 / 非公開${seriesSelection.excluded.length}件${seriesSelection.excluded.map((x) => `（${x.slug}: ${x.reason}）`).join("")}`);
  console.log(`PR枠: ${localPr ? `${localPr.article.slug}（${localPr.end}まで）` : "掲載なし"}`);
  console.log(`公開記事: ${publishedArticles.length}件（S/A=${featuredArticles.length}件・B=${publishedArticles.length - featuredArticles.length}件） / 非公開(C): ${skippedCount}件`);
  console.log(`カテゴリーページ: ${categorySections.length}件`);
  console.log(`議員活動サマリー: ${giinWithArticles.length}名`);
  console.log(`ランキング表示: ${ranking ? "有効" : "なし（データ未蓄積または集計が古いため、トップに出さず /ranking/ は新着で代替）"}`);
  console.log(`検索インデックス: ${searchIndex.length}件`);
  if (explainerShown.length + explainerMissing.length > 0) {
    console.log(`解説画像: 表示${explainerShown.length}件 / 画像未配置で非表示${explainerMissing.length}件${explainerMissing.length ? `（${explainerMissing.join("、")}）` : ""}`);
  }
}

main();
