// トップの期間限定の特集バナーのテスト
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SEASONAL_FEATURE, seasonalFeatureBuildActive, seasonalFeatureScript, isSeasonalFeatureTime } from "./seasonal-feature.js";
import { seasonalFeatureBanner } from "../templates.js";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

test("表示は日本時間 2027-01-12 0:00 まで（1月11日まで。終わりは含まない）", () => {
  const ms = (iso) => Date.parse(iso);
  assert.equal(isSeasonalFeatureTime(ms("2027-01-11T23:59:59+09:00")), true);
  assert.equal(isSeasonalFeatureTime(ms("2027-01-11T15:00:00Z")), false); // 日本時間 1月12日 0:00
  assert.equal(seasonalFeatureBuildActive(SEASONAL_FEATURE, "2027-01-11"), true);
  assert.equal(seasonalFeatureBuildActive(SEASONAL_FEATURE, "2027-01-12"), false);
  assert.equal(seasonalFeatureBuildActive(null, "2027-01-01"), false);
});

test("期限を過ぎて開かれたら、ブラウザでバナーだけを取り除く", () => {
  const s = seasonalFeatureScript();
  for (const [iso, removed] of [["2027-01-05T12:00:00+09:00", false], ["2027-01-12T00:00:01+09:00", true]]) {
    let gone = false;
    const doc = { getElementById: (id) => (id === SEASONAL_FEATURE.id ? { remove: () => { gone = true; } } : null) };
    new Function("Date", "document", s)({ now: () => Date.parse(iso) }, doc);
    assert.equal(gone, removed, iso);
  }
});

test("バナーはガイドへのリンクで、タイトルと説明は文字として出し、期間後のビルドでは何も出さない", () => {
  const html = seasonalFeatureBanner(SEASONAL_FEATURE, "2027-01-03");
  assert.ok(html.includes('<a class="season-banner__link" href="/category/kanko/hatsumode-guide">'));
  assert.ok(html.includes(">宝塚のお正月ガイド2027</h2>"));
  assert.ok(html.includes('<div class="season-banner__body">'), "a の中の本文は div（span の中に h2・ul を置かない）");
  assert.equal((html.match(/<a /g) || []).length, 1, "バナーの中にほかのリンクを置かない");
  // ラベルの掲載期限と endJst（終了日の前日）が食い違わないこと
  const lastDay = new Date(Date.parse(`${SEASONAL_FEATURE.endJst}T00:00:00+09:00`) - 1).toLocaleDateString("ja-JP", { timeZone: "Asia/Tokyo", month: "numeric", day: "numeric" });
  assert.ok(SEASONAL_FEATURE.label.includes(lastDay.replace("/", "月") + "日"), `ラベルに掲載の最終日（${lastDay}）がない`);
  assert.ok(html.includes("市内21か所の初詣マップ"));
  assert.ok(html.includes('loading="lazy"') && html.includes('width="480" height="320"'));
  assert.equal(seasonalFeatureBanner(SEASONAL_FEATURE, "2027-01-12"), "");
  assert.ok(fs.existsSync(path.join(ROOT, "assets", SEASONAL_FEATURE.image.src)));
});
