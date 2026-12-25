// article-status.js と、その表示（記事ページ・一覧）の単体テスト（Node標準の node:test を使用）
// 実行: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { articleStatusNotice, isListableAsUpcoming, formatJapaneseDate, ARTICLE_STATUSES } from "./article-status.js";
import { validateArticle } from "./article-schema.js";
import { articlePage, categoryPage, eventsPage, CATEGORIES } from "../templates.js";

const SITE = "https://takarazuka-today.jp";

function article(overrides = {}) {
  return {
    slug: "status-test-2026",
    title: "テスト記事のタイトル",
    summary: "テスト用の要約本文です。",
    sourceUrl: "https://www.city.takarazuka.hyogo.jp/example.html",
    sourceName: "宝塚市公式サイト",
    publishedAt: "2026-09-01",
    category: "行政・くらし",
    valueScore: "A",
    ...overrides,
  };
}

const kurashi = CATEGORIES.find((c) => c.label === "行政・くらし");

// --- 状態表示の文言 ---

test("status 未設定・active は状態表示なし", () => {
  assert.equal(articleStatusNotice(article()), null);
  assert.equal(articleStatusNotice(article({ status: "active" })), null);
});

test("ended は終了表示（日付なし）", () => {
  const notice = articleStatusNotice(article({ status: "ended" }));
  assert.equal(notice.label, "終了");
  assert.equal(notice.message, "終了しました。以下は掲載時の案内です。");
});

test("closed は受付終了表示（日付なし）", () => {
  const notice = articleStatusNotice(article({ status: "closed" }));
  assert.equal(notice.label, "受付終了");
  assert.equal(notice.message, "募集・申込の受付は終了しました。以下は掲載時の案内です。");
});

test("resolved は復旧・対応終了表示（日付なし）", () => {
  const notice = articleStatusNotice(article({ status: "resolved" }));
  assert.equal(notice.label, "復旧済み");
  assert.equal(notice.message, "復旧・対応は終わっています。以下には対応中の案内も含みます。");
});

test("statusDate がある場合は日付つきで表示する", () => {
  assert.equal(
    articleStatusNotice(article({ status: "ended", statusDate: "2026-09-30" })).message,
    "2026年9月30日に終了しました。以下は掲載時の案内です。"
  );
  assert.equal(
    articleStatusNotice(article({ status: "closed", statusDate: "2026-07-14" })).message,
    "募集・申込の受付は2026年7月14日に終了しました。以下は掲載時の案内です。"
  );
  assert.equal(
    articleStatusNotice(article({ status: "resolved", statusDate: "2026-09-03" })).message,
    "2026年9月3日に復旧・対応が終わりました。以下には対応中の案内も含みます。"
  );
});

test("formatJapaneseDate はゼロ埋めを外して年月日にする", () => {
  assert.equal(formatJapaneseDate("2026-01-05"), "2026年1月5日");
});

// --- 検証 ---

test("定義済みの status はすべて valid", () => {
  for (const status of ARTICLE_STATUSES) {
    assert.deepEqual(validateArticle(article({ status })).errors, []);
  }
});

test("不正な status は validation error", () => {
  const { errors } = validateArticle(article({ status: "finished" }));
  assert.equal(errors.length, 1);
  assert.match(errors[0], /^status は active \/ ended \/ closed \/ resolved のいずれかです/);
});

test("statusDate は実在する YYYY-MM-DD でなければ error", () => {
  assert.equal(validateArticle(article({ status: "ended", statusDate: "2026-09-31" })).errors.length, 1);
  assert.equal(validateArticle(article({ status: "ended", statusDate: "9月30日" })).errors.length, 1);
  assert.deepEqual(validateArticle(article({ status: "ended", statusDate: "2026-09-30" })).errors, []);
});

test("statusDate は status 未設定・active では error", () => {
  assert.match(validateArticle(article({ statusDate: "2026-09-30" })).errors[0], /statusDate は status が/);
  assert.match(validateArticle(article({ status: "active", statusDate: "2026-09-30" })).errors[0], /statusDate は status が/);
});

// --- 記事ページ ---

test("既存記事（status なし）の記事ページは従来どおりで、status: active とも同一", () => {
  const legacy = articlePage(article(), SITE);
  assert.ok(!legacy.includes("article-status"));
  assert.ok(!legacy.includes("status-tag"));
  assert.equal(articlePage(article({ status: "active" }), SITE), legacy);
});

test("終了済み記事はタイトル直後（公開日の次）に状態表示を出す", () => {
  const html = articlePage(article({ status: "ended", statusDate: "2026-09-30" }), SITE);
  const meta = html.indexOf('<p class="article-meta">');
  const box = html.indexOf('<p class="article-status article-status-ended" role="note">');
  const summary = html.indexOf('<p class="article-summary">');
  assert.ok(meta > 0 && box > meta && summary > box, "公開日 → 状態表示 → 本文 の順");
  assert.ok(html.includes("2026年9月30日に終了しました"));
});

test("状態表示は noindex を付けない（インデックス可否は別判断）", () => {
  const html = articlePage(article({ status: "closed" }), SITE);
  assert.ok(!html.includes('name="robots"'));
});

// --- 一覧 ---

test("カテゴリー一覧で状態タグを出し、status なしの記事には出さない", () => {
  const html = categoryPage(kurashi, [article({ slug: "a-ended", status: "ended" }), article({ slug: "b-legacy" })], SITE);
  const ended = html.slice(html.indexOf('href="/articles/a-ended"'), html.indexOf('href="/articles/b-legacy"'));
  const legacy = html.slice(html.indexOf('href="/articles/b-legacy"'));
  assert.ok(ended.includes('<span class="status-tag status-ended">終了</span>'));
  assert.ok(!legacy.split("</a>")[0].includes("status-tag"));
});

test("イベントカレンダーには ended / resolved を載せず、closed と active は載せる", () => {
  assert.equal(isListableAsUpcoming(article()), true);
  assert.equal(isListableAsUpcoming(article({ status: "active" })), true);
  assert.equal(isListableAsUpcoming(article({ status: "closed" })), true);
  assert.equal(isListableAsUpcoming(article({ status: "ended" })), false);
  assert.equal(isListableAsUpcoming(article({ status: "resolved" })), false);
});

test("イベントカレンダーで受付終了の催しに状態タグを出す", () => {
  const occurrence = { article: article({ status: "closed" }), date: "2026-11-07" };
  const html = eventsPage({ todayEvents: [], thisWeekend: [], thisMonth: [occurrence], siteUrl: SITE });
  assert.ok(html.includes('<span class="status-tag status-closed">受付終了</span>テスト記事のタイトル'));
});

test("イベントカレンダー：「登録されていません」は0件のときだけHTMLに書く（1件以上と矛盾させない）", () => {
  const none = eventsPage({ todayEvents: [], thisWeekend: [], thisMonth: [], siteUrl: SITE });
  assert.ok(none.includes("今月末までに開催予定のイベントは登録されていません"));
  assert.ok(!/id="event-empty" style="display:none"/.test(none));
  const one = eventsPage({ todayEvents: [], thisWeekend: [], thisMonth: [{ article: article({}), date: "2026-12-25" }], siteUrl: SITE });
  assert.ok(!one.includes("今月末までに開催予定のイベントは登録されていません"));
  assert.ok(one.includes('<p class="empty-state" id="event-empty" style="display:none"></p>'));
  assert.equal((one.match(/data-date="2026-12-25"/g) ?? []).length, 1);
  const many = eventsPage({ todayEvents: [], thisWeekend: [], thisMonth: [{ article: article({ slug: "a" }), date: "2026-12-25" }, { article: article({ slug: "b" }), date: "2026-12-27" }], siteUrl: SITE });
  assert.ok(!many.includes("今月末までに開催予定のイベントは登録されていません"));
  assert.equal((many.match(/class="headline-row"/g) ?? []).length, 2);
});

test("制作区分：取材・調べ・PR・未設定の表示（未設定は従来どおり出典元）", () => {
  const base = article({});
  const field = articlePage({ ...base, production: { kind: "field", note: "取材・写真：宝塚Today（2026年11月8日 現地取材）" } }, SITE);
  assert.ok(field.includes('<span class="source-tag source-own">宝塚Today取材</span>'));
  assert.ok(field.includes('<p class="article-meta article-credit">取材・写真：宝塚Today（2026年11月8日 現地取材）</p>'));
  assert.ok(field.includes('class="article-source">出典：'), "公式の出典は残す");
  const research = articlePage({ ...base, production: { kind: "research" } }, SITE);
  assert.ok(research.includes('<span class="source-tag source-research">宝塚Today調べ</span>'));
  assert.ok(!research.includes("article-credit"));
  const pr = articlePage({ ...base, prNotice: "この記事は店舗の依頼で掲載しています。" }, SITE);
  assert.ok(pr.includes('<span class="source-tag source-pr">PR</span>'));
  assert.ok(pr.includes("この記事は店舗の依頼で掲載しています。"), "既存のPR表記は残す");
  const plain = articlePage(base, SITE);
  assert.ok(!/source-own|source-research|source-pr|article-credit/.test(plain), "未設定の記事に区分を付けない");
  assert.ok(validateArticle({ ...base, production: { kind: "other" } }).errors.length > 0);
  assert.deepEqual(validateArticle({ ...base, production: { kind: "field", note: "取材・写真：宝塚Today" } }).errors, []);
  assert.ok(validateArticle({ ...base, production: { kind: "field" }, prNotice: "PR" }).errors.length > 0);
});
