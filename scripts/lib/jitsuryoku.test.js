// 新企画「宝塚の実力」の予告バナーと企画紹介ページ：比較結果・未監査の数字・公開日の約束を載せないこと、配置、リンク、アクセシビリティ
// 実行: npm test
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { jitsuryokuPage, indexPage, jitsuryokuMeta, jitsuryokuUpdatedDate, JITSURYOKU_SLUG, JITSURYOKU_TITLE, JITSURYOKU_DESCRIPTION } from "../templates.js";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const SITE = "https://takarazuka-today.jp";
const textOf = (html) => html.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

const page = jitsuryokuPage(SITE);
const home = indexPage({
  featuredNews: [],
  todayKey: "2026-10-29",
  categoryPageKeys: new Set(),
  publishedArticles: [],
  ranking: null,
  weather: null,
  todayCounts: {},
  fieldReportPhoto: null,
  dateLabel: "2026年10月29日",
  siteUrl: SITE,
});

test("企画紹介ページ：title・description・canonical・パンくず", () => {
  assert.equal(JITSURYOKU_SLUG, "jitsuryoku");
  assert.match(page, new RegExp(`<title>${JITSURYOKU_TITLE}｜Takarazuka Today</title>`));
  assert.ok(page.includes(`<link rel="canonical" href="${SITE}/jitsuryoku">`));
  assert.ok(page.includes(JITSURYOKU_DESCRIPTION));
  assert.ok(JITSURYOKU_DESCRIPTION.length >= 70 && JITSURYOKU_DESCRIPTION.length <= 160);
  assert.match(page, /"@type":"BreadcrumbList"/);
  assert.equal((page.match(/<h1[ >]/g) ?? []).length, 1);
});

test("企画紹介ページ：目的・比較する都市・4テーマ・調査ルール・調査中を載せ、薄いページではない", () => {
  const t = textOf(page);
  for (const s of ["企画の目的", "比較する都市", "調べる4つのテーマ", "調査のルール", "第1弾を公開しました", "調査を続けます"]) assert.ok(t.includes(s), s);
  for (const c of ["伊丹市", "厚木市", "茅ヶ崎市", "流山市", "松本市"]) assert.ok(t.includes(c), c);
  for (const th of ["人口", "産業", "税収", "暮らし"]) assert.ok(t.includes(th), th);
  assert.match(t, /出典・調査年・基準日・単位・集計の範囲/);
  assert.match(t, /数字だけで、街の良し悪しや行政の優劣は決めません/);
  assert.match(t, /企業の売上は、市の税収ではありません/);
  assert.match(t, /順位を付ける企画ではありません/);
  assert.ok(t.length > 900, `本文が短すぎる: ${t.length}`);
});

test("企画紹介ページ：比較結果・数字・順位・公開予定日を載せない", () => {
  const iFooter = page.indexOf("<footer");
  assert.ok(iFooter > 0, "フッターを除いた本文だけを検査する");
  const body = textOf(page.slice(page.indexOf("jitsuryoku-lead"), iFooter));
  // 数字は「5都市」「4つ」「20万人」(伊丹市の説明)・日付(最終更新日・年)と、比べる都市を変えた回の説明（「第8回」「6市」）以外に出さない
  const stripped = body
    .replace(/最終更新日：2026年10月30日/g, "").replace(/第1弾/g, "")
    .replace(/5都市|5市|4つ|20万人|第8回|6市/g, "");
  assert.doesNotMatch(stripped, /\d/, `数字が残っている: ${stripped.match(/.{10}\d.{10}/)?.[0]}`);
  assert.doesNotMatch(body, /第\d位|\d位/);
  assert.doesNotMatch(body, /近日公開|公開予定|(\d+月|年)に公開|来週|来月/);
  assert.doesNotMatch(body, /強み|課題|勝ち|負け/);
});

// 正式A案（2026-11-17）：トップの「宝塚の実力」は大きなバナーから、写真付きの「独自連載」カードに変わった
const cardOf = (html) => {
  const wraps = html.slice(html.indexOf('<section class="ah-features"'), html.indexOf("</section>", html.indexOf('<section class="ah-features"')));
  return wraps.slice(wraps.lastIndexOf('<div class="ah-feature-wrap">'));
};
// 連載カードの本体（2026-12-19 からカード自体はリンクではなく、中に2つのリンクを持つ div）
const cardLinkOf = (html) => {
  const c = cardOf(html);
  return c.slice(c.indexOf('<div class="ah-feature ah-series"'));
};

test("トップページ：連載カードは1つだけで、注目・新着ニュースより上。ニュース欄は「注目・新着ニュース」1枠で二重に出ない", () => {
  assert.equal((home.match(/<span class="ah-series__badge">独自連載<\/span>/g) ?? []).length, 1);
  assert.ok(home.indexOf('<section class="ah-features"') < home.indexOf('id="featured-news"'), "注目・新着ニュースより上");
  assert.equal((home.match(/id="featured-news"/g) ?? []).length, 1, "ニュース枠は1つ");
  assert.equal((home.match(/id="today-topic"/g) ?? []).length, 1, "旧アンカー #today-topic は残す（外部リンクを壊さない）");
  assert.ok(!home.includes("トップニュース") && !home.includes("今日の宝塚トピック"), "旧2枠の見出しは出さない");
  assert.ok(!home.includes('class="jitsuryoku-banner') && !home.includes('class="jitsuryoku-sub"'), "旧バナー・旧カードは出さない");
});

const sampleArticle = (slug, category, title) => ({ slug, title, summary: "", category, publishedAt: "2026-10-30", sourceName: "宝塚市公式サイト", valueScore: "A" });
const newsOf = (articles) => articles.map((article) => ({ article, reason: { kind: "new" } }));
const homeWith = (articles) =>
  indexPage({ featuredNews: newsOf(articles), todayKey: "2026-10-30", categoryPageKeys: new Set(), publishedArticles: articles, ranking: null, weather: null, todayCounts: {}, fieldReportPhoto: null, dateLabel: "2026年10月30日", siteUrl: SITE });

test("注目・新着ニュース：防災カテゴリの記事も除外せず1回だけ表示し、防災専用の枠は作らない", () => {
  const bosai = sampleArticle("bosai-sample", "防災", "防災のテスト記事");
  const other = sampleArticle("kurashi-sample", "行政・くらし", "くらしのテスト記事");
  const h = homeWith([bosai, other]);
  assert.equal((h.match(/防災のテスト記事/g) ?? []).length, 1, "防災記事は1回だけ");
  assert.equal((h.match(/くらしのテスト記事/g) ?? []).length, 1);
  assert.ok(!h.includes("bosai-priority"), "防災・緊急情報の専用枠は作らない");
  const iTopic = h.indexOf('id="featured-news"');
  assert.ok(h.indexOf("防災のテスト記事") > iTopic && h.indexOf("くらしのテスト記事") > iTopic, "選ばれた記事は両方とも注目・新着ニュースの中");
});

test("注目・新着ニュース：候補が無い日は古い記事で埋めず、その旨を出す。ID（#featured-news / #today-topic）は維持する", () => {
  const h = indexPage({ featuredNews: [], todayKey: "2026-10-30", categoryPageKeys: new Set(), publishedArticles: [sampleArticle("latest-sample", "行政・くらし", "最新のテスト記事")], ranking: null, weather: null, todayCounts: {}, fieldReportPhoto: null, dateLabel: "2026年10月30日", siteUrl: SITE });
  assert.equal((h.match(/id="featured-news"/g) ?? []).length, 1);
  assert.equal((h.match(/id="today-topic"/g) ?? []).length, 1);
  assert.match(h, /この1週間に、新しい注目記事はありません/);
  assert.doesNotMatch(h, /最新の記事をご紹介します/);
  assert.ok(h.indexOf('<section class="ah-features"') < h.indexOf('id="featured-news"'));
});

test("連載カード：最新回が無いときは第1弾へリンクし、AI生成イメージを使わず、公開予定・結論を先取りする文言を出さない", () => {
  const link = cardLinkOf(home);
  const t = textOf(link);
  for (const s of ["独自連載", "宝塚の実力", "第1回公開", "第1回を読む"]) assert.ok(t.includes(s), s);
  assert.equal((link.match(/href="\/jitsuryoku\/zeishu-shigoto"/g) ?? []).length, 1);
  assert.ok(!home.includes("jitsuryoku-visual"), "AI生成イメージはトップに出さない");
  assert.ok(!link.includes("<img"), "連載カードは写真を使わない紺色のパネル（2026-11-21）");
  assert.ok(t.includes("公的な統計・資料を使い、さまざまな都市との比較から宝塚の特徴を読み解く連載です。比較する都市はテーマに応じて選びます。"), "連載の特徴の説明");
  assert.ok(!link.includes("ah-series__city") && !/5つの都市|6都市/.test(t), "比べる都市名・都市の数をカードに固定で出さない（回ごとに変わるため）");
  assert.doesNotMatch(t, /近日公開|公開予定|強み|課題/);
});

test("バナー画像：公開対象は文字なしの画像1枚だけ（文字入りの全体画像は assets/ にも build にも無い）", () => {
  const p = path.join(ROOT, "assets", "jitsuryoku-visual.webp");
  assert.ok(fs.existsSync(p));
  assert.ok(fs.statSync(p).size < 400 * 1024, "画像が大きすぎる");
  const jitsu = fs.readdirSync(path.join(ROOT, "assets")).filter((f) => f.startsWith("jitsuryoku-"));
  assert.deepEqual(jitsu, ["jitsuryoku-visual.webp"]);
  const build = fs.readFileSync(path.join(ROOT, "scripts", "build.js"), "utf8");
  assert.doesNotMatch(build, /jitsuryoku-banner/);
});

test("sitemap の lastmod はビルド日ではなく、最新回の公開日までしか進まない", () => {
  const build = fs.readFileSync(path.join(ROOT, "scripts", "build.js"), "utf8");
  assert.match(build, /\$\{SITE_URL\}\/\$\{JITSURYOKU_SLUG\}`, lastmod: jitsuryokuUpdatedDate\(latestEpisodeNotice\(seriesEpisodes\)\)/);
  assert.equal(jitsuryokuUpdatedDate(), "2026-10-30");
  assert.equal(jitsuryokuUpdatedDate({ date: "2026-11-07" }), "2026-11-07");
  assert.equal(jitsuryokuUpdatedDate({ date: "2026-10-01" }), "2026-10-30");
});

const LATEST = { episode: 2, slug: "population-takarazuka-nagareyama", title: "人口が増える街、減る街。宝塚と流山は何が違う？", date: "2026-11-07", dateLabel: "2026年11月7日" };
const homeLatest = (latestEpisode) => indexPage({ featuredNews: [], todayKey: "2026-11-07", categoryPageKeys: new Set(), publishedArticles: [], ranking: null, weather: null, todayCounts: {}, fieldReportPhoto: null, dateLabel: "2026年11月7日", siteUrl: SITE, latestEpisode });
const bannerOf = (html) => {
  const start = html.indexOf('<section class="jitsuryoku-banner');
  return html.slice(start, html.indexOf("</section>", start));
};

test("連載カード：最新回があれば第N回公開と回の見出しを出し、最新回へ直接リンクする（第1回のままにしない）", () => {
  const link = cardLinkOf(homeLatest(LATEST));
  const t = textOf(link).replace(/\s/g, "");
  for (const s of ["第2回公開", LATEST.title.replace(/\s/g, "")]) assert.ok(t.includes(s), s);
  assert.ok(link.includes(`href="/jitsuryoku/${LATEST.slug}"`));
  assert.ok(!link.includes("zeishu-shigoto") && !t.includes("第1回"), "カードのリンクは最新回だけ");
});

test("連載カード（2026-11-21）：見出しは「？ 」の後で主と副に分ける（文字列は変えない）。第5回が公開されれば自動で切り替わる", () => {
  const ep4 = { episode: 4, slug: "finance-six-cities", title: "宝塚の財政は、ほかの5都市とどう違う？ 6都市の決算・基金・市債を比較", date: "2026-11-21", dateLabel: "2026年11月21日" };
  const link = cardLinkOf(homeLatest(ep4));
  assert.ok(link.includes('<span class="ah-series__no">第4回公開</span>'));
  assert.ok(link.includes('<span class="ah-series__line">宝塚の財政は、ほかの5都市とどう違う？</span> <span class="ah-series__line ah-series__line--sub">6都市の決算・基金・市債を比較</span>'));
  assert.ok(link.includes('href="/jitsuryoku/finance-six-cities"'));
  assert.ok(link.includes('<a class="ah-series__cta" href="/jitsuryoku/finance-six-cities">第4回を読む<span aria-hidden="true"> →</span></a>'), "最新回への導線");
  const ep5 = { episode: 5, slug: "next-sample", title: "次の回の題：副題", date: "2026-11-28", dateLabel: "2026年11月28日" };
  const l5 = cardLinkOf(homeLatest(ep5));
  assert.ok(l5.includes("第5回公開") && l5.includes('href="/jitsuryoku/next-sample"') && !l5.includes("finance-six-cities"));
  assert.ok(l5.includes('<span class="ah-series__line">次の回の題</span> <span class="ah-series__line ah-series__line--sub">副題</span>'), "「：」の前を主、後ろを副");
});

const PREV = [{ episode: 2, slug: "population-takarazuka-nagareyama", title: "人口が増える街、減る街。宝塚と流山は何が違う？", dateLabel: "11月7日" }, { episode: 1, slug: "zeishu-shigoto", title: "宝塚の税収と仕事、ほかの街とどう違う？", dateLabel: "10月30日" }];
const homeWithPrev = (latestEpisode, seriesPrevious) => indexPage({ featuredNews: [], todayKey: "2026-11-14", categoryPageKeys: new Set(), publishedArticles: [], ranking: null, weather: null, todayCounts: {}, fieldReportPhoto: null, dateLabel: "2026年11月14日", siteUrl: SITE, latestEpisode, seriesPrevious });
const LATEST3 = { episode: 3, slug: "council-overview-takarazuka", title: "宝塚市議会の全体像：25人は何を決め、どう話し合っているのか", date: "2026-11-14", dateLabel: "2026年11月14日" };

test("連載カード：最新回と連載の全記事一覧の2つのリンクをカードの中に並べ、入れ子にしない（カード自体はリンクにしない）。回の見出しは「：」の前だけ", () => {
  const h = homeWithPrev(LATEST3, PREV);
  const c = cardOf(h);
  assert.deepEqual([...c.matchAll(/<a [^>]*href="([^"]+)"/g)].map((m) => m[1]), [`/jitsuryoku/${LATEST3.slug}`, "/jitsuryoku#series-list"]);
  assert.ok(c.includes('<span class="ah-series__actions"><a class="ah-series__cta" href="/jitsuryoku/council-overview-takarazuka">第3回を読む<span aria-hidden="true"> →</span></a><a class="ah-series__list" href="/jitsuryoku#series-list">連載の全記事一覧<span aria-hidden="true"> →</span></a></span>'));
  assert.ok(c.startsWith('<div class="ah-feature-wrap">\n<div class="ah-feature ah-series">'), "カード自体はリンクにしない");
  assert.ok(!c.includes("ah-feature-more"), "全記事一覧はカードの外に出さない");
  assert.ok(!/<a [^>]*>(?:(?!<\/a>)[\s\S])*<a /.test(c), "リンクを入れ子にしない");
  const t = textOf(cardLinkOf(h)).replace(/\s/g, "");
  assert.ok(t.includes("第3回公開宝塚市議会の全体像25人は何を決め、どう話し合っているのか"));
  assert.ok(!t.includes("全体像：25人"), "「：」でつないだ長いタイトルをそのまま出さない");
});

test("連載カード：回のタイトルはエスケープする", () => {
  assert.ok(cardLinkOf(homeLatest({ ...LATEST, title: "<b>A&B</b>" })).includes("&lt;b&gt;A&amp;B&lt;/b&gt;"));
});

test("企画紹介ページ：最新回の告知・第1弾へのリンク・連載一覧への案内があり、更新日とtitle・descriptionがそろう", () => {
  const p = jitsuryokuPage(SITE, '<h2 id="series-list">これまでの連載</h2>', LATEST);
  const t = textOf(p);
  assert.ok(p.indexOf("第2回を公開しました") < p.indexOf("企画の目的"), "冒頭に出す");
  assert.ok(p.includes(`<a href="/jitsuryoku/${LATEST.slug}">${LATEST.title}</a>`));
  assert.ok(p.includes('href="/jitsuryoku/zeishu-shigoto"'));
  assert.ok(p.indexOf('href="#series-list"') < p.indexOf("企画の目的"), "上部から連載一覧へ案内する");
  assert.ok(p.includes('id="series-list"'));
  assert.ok(t.includes("最終更新日：2026年11月7日"));
  assert.doesNotMatch(t, /公開日は決まっていません|第1弾を公開しました/);
  const meta = jitsuryokuMeta(LATEST);
  assert.equal(meta.title, "「宝塚の実力」企画紹介・第2回公開");
  assert.ok(meta.description.endsWith("第2回まで公開しています。"));
  assert.ok(meta.description.length >= 70 && meta.description.length <= 160);
  assert.ok(p.includes(`<title>${meta.title}｜Takarazuka Today</title>`) && p.includes(meta.description));
});

test("企画紹介ページ：基本の5都市の説明を残し、第8回だけ兵庫県内6市で比べた理由を書く（過去の回が変わったと読めない）", () => {
  const t = textOf(page);
  assert.match(t, /基本の都市は、次の5市です/);
  assert.match(t, /第8回（観光）\s*：兵庫県の観光客動態調査は県内の市町だけを同じ基準で数えているため、同じ調査に入っている、宝塚市を含む兵庫県内の6市（宝塚・西宮・三田・伊丹・尼崎・川西）で比べました/);
  assert.match(t, /比べる都市を変えるのは、その回だけです。これまでに公開した回の比較の内容は変わりません/);
  assert.ok(!t.includes("比較する5都市"));
});
