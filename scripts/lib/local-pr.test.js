// 店舗・団体のPR記事と、トップの「地域のお店・団体から【PR】」枠のテスト
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { selectLocalPr, validateLocalPr } from "./local-pr.js";
import { selectHomeNews } from "./home-news.js";
import { validateArticles } from "./article-schema.js";
import { adPolicyPage, articlePage, indexPage, markSponsoredLinks } from "../templates.js";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const SITE = "https://takarazuka-today.jp";
const NOTICE = "この記事は、A店から掲載の依頼を受け、宝塚Todayが取材・編集したものです。";
const article = (slug, extra = {}) => ({ slug, title: `記事${slug}`, summary: "本文", sourceUrl: "https://example.com/a", sourceName: "A店", publishedAt: "2026-12-11", category: "行政・くらし", valueScore: "B", ...extra });
const pr = article("pr1", { prNotice: NOTICE });
const map = new Map([pr, article("pr2", { prNotice: NOTICE }), article("news")].map((a) => [a.slug, a]));
const entry = (o = {}) => ({ article: "pr1", start: "2026-12-12", end: "2026-12-25", ...o });

test("選定：開始日と終了日を含む14日間だけ載り、前日・翌日は載らない", () => {
  const list = [entry()];
  for (const d of ["2026-12-12", "2026-12-25"]) assert.equal(selectLocalPr(list, d, map).article.slug, "pr1", d);
  for (const d of ["2026-12-11", "2026-12-26"]) assert.equal(selectLocalPr(list, d, map), null, d);
  assert.equal(selectLocalPr([], "2026-12-12", map), null);
});

test("掲載リスト：同じ条件を守らないものはエラーにする（15日以上・重なり・PR表示なし・非公開・日付不正）", () => {
  assert.deepEqual(validateLocalPr([entry(), entry({ article: "pr2", start: "2026-12-26", end: "2027-01-08" })], map), [], "続けて別の事業者を載せられる");
  assert.deepEqual(validateLocalPr([], map), []);
  const bad = (list, re) => assert.match(validateLocalPr(list, map).join(), re);
  bad([entry({ end: "2026-12-26" })], /最長14日/);
  bad([entry(), entry({ article: "pr2", start: "2026-12-25", end: "2026-12-27" })], /重なっています/);
  bad([entry({ article: "news" })], /PR表示/);
  bad([entry({ article: "none" })], /公開対象にありません/);
  bad([entry({ end: "2026-12-11" })], /start より前/);
  bad([entry({ start: "2026-02-30" })], /実在する日付/);
  bad([entry({ rank: 1 })], /未知のキー/);
  bad({}, /配列/);
});

const home = (localPr, list = [pr, article("news")]) => indexPage({ featuredNews: [], todayKey: "2026-12-12", categoryPageKeys: new Set(), publishedArticles: list, ranking: null, weather: null, todayCounts: {}, fieldReportPhoto: null, dateLabel: "", siteUrl: SITE, localPr });

test("トップ：PR枠は注目・新着ニュースの直後の独立した枠で、新着記事とは重ならない", () => {
  const html = home({ article: pr, end: "2026-12-25" });
  const at = ["注目・新着ニュース", "地域のお店・団体から【PR】", 'id="kurashi-guide"', 'id="recent-articles"'].map((s) => html.indexOf(s));
  assert.ok(at.every((x) => x > 0) && at.every((x, i) => i === 0 || x > at[i - 1]), String(at));
  assert.equal(html.split('href="/articles/pr1"').length - 1, 1);
  const panel = html.slice(html.indexOf('id="local-pr"'), html.indexOf("</script>", html.indexOf('id="local-pr"')));
  assert.match(panel, /<span class="status-tag"[^>]*>PR<\/span>/);
  assert.match(panel, /href="\/ad-policy"/);
});

test("トップ：掲載が無いときは枠も余分な要素も出さず、PR記事は新着記事に PR 付きで出る", () => {
  const html = home(null);
  assert.ok(!html.includes("local-pr") && !html.includes("地域のお店・団体から"));
  assert.match(html.slice(html.indexOf('id="recent-articles"')), /href="\/articles\/pr1">[\s\S]*?<span class="status-tag"[^>]*>PR<\/span>/);
});

test("トップ：再生成されなくても、終了日の翌日（日本時間の0時）から閲覧時に消える", () => {
  const script = /id="local-pr"[\s\S]*?<script>(.*?)<\/script>/.exec(home({ article: pr, end: "2026-12-25" }))[1];
  const removedAt = (utc) => {
    let removed = false;
    const D = class extends Date {};
    D.now = () => Date.parse(utc);
    vm.runInNewContext(script, { Date: D, document: { getElementById: () => ({ getAttribute: () => "2026-12-25", remove: () => { removed = true; } }) } });
    return removed;
  };
  assert.equal(removedAt("2026-12-25T14:59:59Z"), false, "日本時間 12/25 23:59");
  assert.equal(removedAt("2026-12-25T15:00:00Z"), true, "日本時間 12/26 0:00");
});

test("記事：冒頭に PR の説明が出て、本文の前にある。通常の記事には出ない", () => {
  const html = articlePage(pr, SITE);
  assert.ok(html.includes(NOTICE));
  assert.ok(html.indexOf(NOTICE) < html.indexOf("article-summary"));
  const normal = articlePage(article("news"), SITE);
  assert.ok(!normal.includes("status-tag") && !normal.includes("sponsored"));
});

test("外部リンク：PR記事だけ sponsored を付け、宝塚Today自身と公式Xには付けない", () => {
  const html = articlePage(pr, SITE);
  assert.match(html, /href="https:\/\/example\.com\/a" rel="sponsored noopener"/);
  assert.match(html, /href="https:\/\/x\.com\/TakaTodayJP" target="_blank" rel="noopener"/);
  const own = '<a href="https://takarazuka-today.jp/area/mefu/" rel="noopener">x</a><a href="/ad-policy">y</a>';
  assert.equal(markSponsoredLinks(own), own);
  assert.equal(markSponsoredLinks('<a class="c" href="https://takarazuka-today.jp.example.com/">x</a>'), '<a class="c" href="https://takarazuka-today.jp.example.com/" rel="sponsored">x</a>');
});

test("公共ニュース：PR表示やPR枠があっても、注目・新着ニュースの選定は変わらない（重要度Bは build.js で除く）", () => {
  const a = article("a", { valueScore: "A" });
  assert.deepEqual(selectHomeNews([a, { ...a, slug: "b", prNotice: NOTICE }], "2026-12-12").map((x) => x.reason.kind), ["new", "new"]);
  assert.match(fs.readFileSync(path.join(ROOT, "scripts", "build.js"), "utf-8"), /HOMEPAGE_FEATURE_SCORES = new Set\(\["S", "A"\]\)/);
});

test("実データ：掲載リストに問題がなく、載せる記事は重要度Bのまま", () => {
  const dir = path.join(ROOT, "data", "articles");
  const all = new Map(fs.readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), "utf-8"))).map((a) => [a.slug, a]));
  assert.deepEqual(validateLocalPr(JSON.parse(fs.readFileSync(path.join(ROOT, "data", "local-pr.json"), "utf-8")), all), []);
  assert.equal(all.get("ikuraya-mefu-open-2026").valueScore, "B");
  const html = articlePage(all.get("ikuraya-mefu-open-2026"), SITE);
  const box = /<p class="article-status" role="note">(.*?)<\/p>/.exec(html)[1].replace(/<\/span>/, "　").replace(/<[^>]+>/g, "");
  assert.equal(box, "PR　この記事は、買取専門いくらや ピピアめふ店から掲載の依頼を受け、宝塚Todayが取材・編集したものです。", "先方に了承を得た文面と一致");
});

test("記事データ：prNotice は1〜150字", () => {
  for (const [v, ok] of [[NOTICE, true], ["", false], ["あ".repeat(151), false], [true, false]]) assert.equal(validateArticles([article("x", { prNotice: v })]).errors.length === 0, ok, String(v).slice(0, 10));
});

test("掲載ポリシー：無料でもPRと表示すること、有料広告の一般募集をしていないことを書く", () => {
  const html = adPolicyPage(SITE);
  assert.match(html, /有料広告の一般募集は行っておりません/);
  assert.match(html, /対価の有無にかかわらず「PR」と表示します/);
  assert.doesNotMatch(html, /無料で掲載|無償で掲載|掲載料は/, "無償掲載を一般の条件として約束しない");
});

test("PR記事のページは、見出し・titleタグ・OG・構造化データの先頭に【PR】が付く（記事データのtitleは変えない）", () => {
  const html = articlePage(pr, SITE);
  assert.match(html, /<h1>【PR】記事pr1<\/h1>/);
  assert.match(html, /<title>【PR】記事pr1｜Takarazuka Today<\/title>/);
  assert.match(html, /property="og:title" content="【PR】記事pr1｜Takarazuka Today"/);
  assert.match(html, /"headline":"【PR】記事pr1"/);
  assert.doesNotMatch(html, /【PR】【PR】/);
  assert.equal(pr.title, "記事pr1");
  const plain = articlePage(article("news"), SITE);
  assert.match(plain, /<h1>記事news<\/h1>/);
  assert.doesNotMatch(plain, /【PR】/);
});
