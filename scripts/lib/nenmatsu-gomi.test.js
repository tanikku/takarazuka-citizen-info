// 年末年始のごみ収集の特別日程（まちカルテの共通案内と、年末年始の記事の早見カード）のテスト
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { NENMATSU_GOMI, jpDateWd, lastBurnableDate, shiftedResourceTypes, nenmatsuGomiPhase, areaNenmatsuNoteHtml } from "./nenmatsu-gomi.js";
import { loadMaster } from "./area-master.js";
import { articlePage, escapeHtml } from "../templates.js";
import { validateArticle } from "./article-schema.js";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const article = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "articles", "nenmatsu-nenshi-2026-2027.json"), "utf8"));

test("まちカルテの全区分で、燃やすごみの曜日から年内最後の収集日を判定できる（推測で補う区分がない）", () => {
  const master = loadMaster();
  for (const g of master.garbage) assert.ok(lastBurnableDate(g.schedule), `${g.label} の燃やすごみの曜日が想定外`);
  assert.equal(lastBurnableDate([{ type: "燃やすごみ", days: "水曜日・土曜日" }]), null);
});

test("記事の早見カードの日付は、まちカルテの設定（市の案内で確認した日付）と同じ", () => {
  const dates = article.dateCards.cards.map((c) => c.date);
  assert.deepEqual(dates, [jpDateWd(NENMATSU_GOMI.lastBurnable["月曜日・木曜日"]), jpDateWd(NENMATSU_GOMI.lastBurnable["火曜日・金曜日"]), jpDateWd(NENMATSU_GOMI.restart)]);
  assert.deepEqual(dates, ["12月28日（月）", "12月29日（火）", "1月4日（月）"]);
  assert.equal(article.dateCards.endedAfter, Object.values(NENMATSU_GOMI.lastBurnable).sort().at(-1));
  assert.deepEqual(validateArticle(article, {}).errors, []);
});

test("切り替え：年内の収集が残る間は日程、終わった後は「終わりました」、無効にすると出さない", () => {
  assert.equal(nenmatsuGomiPhase("2026-12-27"), "before");
  assert.equal(nenmatsuGomiPhase("2026-12-29"), "before");
  assert.equal(nenmatsuGomiPhase("2026-12-30"), "ended");
  assert.equal(nenmatsuGomiPhase("2027-01-04"), "ended", "通常の収集に戻ったことを確認するまで自動では消さない");
  assert.equal(nenmatsuGomiPhase("2026-11-30"), "off");
  assert.equal(nenmatsuGomiPhase("2026-12-27", { ...NENMATSU_GOMI, enabled: false }), "off");
});

test("まちカルテの案内：区分ごとに市の書き方どおりの最終日、資源ごみの振替は該当する区分だけ", () => {
  const mt = [{ type: "燃やすごみ", days: "月曜日・木曜日" }, { type: "紙・布", days: "第1金曜日・第3金曜日" }];
  const tf = [{ type: "燃やすごみ", days: "火曜日・金曜日" }, { type: "プラスチック類", days: "金曜日" }, { type: "かん・びん", days: "第2金曜日・第4金曜日" }];
  assert.deepEqual(shiftedResourceTypes(mt), ["紙・布"]);
  assert.deepEqual(shiftedResourceTypes(tf), []);
  const html = areaNenmatsuNoteHtml([{ heading: "A地区", schedule: mt }, { heading: "B地区", schedule: tf }], "2026-12-27", escapeHtml);
  assert.ok(html.includes("A地区：年内の収集は<strong>12月28日（月）まで</strong>"));
  assert.ok(html.includes("1月1日（金）の紙・布は<strong>1月29日（金）</strong>に振り替え"));
  assert.ok(html.includes("B地区：12月28日（月）まで通常どおり。<strong>12月29日（火）は燃やすごみだけ</strong>収集"));
  assert.ok(!/B地区：[^<]*振り替え/.test(html), "プラスチック類（毎週金曜）は振替の対象にしない");
  assert.ok(html.includes("下の表は通常の収集日です"));
  assert.ok(html.includes(`href="${NENMATSU_GOMI.articleHref}"`));
  const one = areaNenmatsuNoteHtml([{ heading: "A地区", schedule: mt }], "2026-12-27", escapeHtml);
  assert.ok(!one.includes("A地区："), "区分が1つの町では区分名を出さない");
  assert.ok(areaNenmatsuNoteHtml([{ heading: "A地区", schedule: mt }], "2026-12-30", escapeHtml).includes("年内のごみの収集は終わりました"));
});

test("記事：冒頭に早見カードと目的別カード（ページ内の節へ）。収集が終わった日は終了の案内に切り替わる", () => {
  const before = articlePage(article, "https://takarazuka-today.jp", [], new Map(), { todayKey: "2026-12-27" });
  assert.ok(before.includes('<span class="date-card-date">12月29日（火）</span>'));
  assert.ok(before.includes('href="/area/"') && before.includes('href="/category/kurashi/gomi-guide"'));
  for (const id of ["gomi", "kyukyu", "yakkyoku", "shisetsu"]) {
    assert.ok(before.includes(`href="#${id}"`) && before.includes(`id="${id}"`), id);
  }
  assert.ok(before.indexOf('class="date-cards"') < before.indexOf('class="article-summary"'), "早見カードは要約より前");
  const after = articlePage(article, "https://takarazuka-today.jp", [], new Map(), { todayKey: "2026-12-30" });
  assert.ok(after.includes("年内のごみの収集は終わりました") && !after.includes('class="date-card-date"'));
  assert.ok(after.includes("年末年始に営業する保険薬局"), "診療・薬局などの情報は終了扱いにしない");
});
