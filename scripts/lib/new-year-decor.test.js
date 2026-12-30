// お正月限定デザイン（2027-01-01〜01-07）のテスト
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { NEW_YEAR_DECOR, newYearDecorBuildActive, newYearDecorScript, isNewYearDecorTime } from "./new-year-decor.js";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

test("表示は日本時間 2027-01-01 0:00 から 2027-01-08 0:00 まで（終わりは含まない）", () => {
  const ms = (iso) => Date.parse(iso);
  assert.equal(isNewYearDecorTime(ms("2026-12-31T23:59:59+09:00")), false);
  assert.equal(isNewYearDecorTime(ms("2027-01-01T00:00:00+09:00")), true);
  assert.equal(isNewYearDecorTime(ms("2026-12-31T15:00:00Z")), true); // 同じ時刻をUTCで表したもの
  assert.equal(isNewYearDecorTime(ms("2027-01-07T23:59:59+09:00")), true);
  assert.equal(isNewYearDecorTime(ms("2027-01-08T00:00:00+09:00")), false);
});

test("ブラウザの判定スクリプトは、境界をUTCのミリ秒で持ち、html に ny2027 を付けるだけ", () => {
  const s = newYearDecorScript();
  assert.ok(s.includes(String(Date.parse("2027-01-01T00:00:00+09:00"))));
  assert.ok(s.includes(String(Date.parse("2027-01-08T00:00:00+09:00"))));
  assert.ok(s.includes("classList.add('ny2027')"));
  // 実際に動かして確かめる（期間中だけクラスが付く）
  for (const [iso, expected] of [["2026-12-31T12:00:00+09:00", false], ["2027-01-03T12:00:00+09:00", true], ["2027-01-08T00:00:01+09:00", false]]) {
    const added = [];
    const fakeDate = { now: () => Date.parse(iso) };
    new Function("Date", "document", s)(fakeDate, { documentElement: { classList: { add: (c) => added.push(c) } } });
    assert.equal(added.includes("ny2027"), expected, iso);
  }
});

test("期間の後のビルドでは、判定スクリプトと挨拶バナーを出力しない", () => {
  assert.equal(newYearDecorBuildActive("2026-12-30"), true);
  assert.equal(newYearDecorBuildActive("2027-01-07"), true);
  assert.equal(newYearDecorBuildActive("2027-01-08"), false);
  assert.equal(NEW_YEAR_DECOR.guideHref, "/category/kanko/hatsumode-guide");
});

test("お正月のCSSは html.ny2027 か挨拶バナーだけを対象にし、通常時のデザインを変えない", () => {
  const css = fs.readFileSync(path.join(ROOT, "assets", "style.css"), "utf8");
  const start = css.indexOf("/* ===== お正月限定デザイン");
  const end = css.indexOf("/* ガイド冒頭の見出し画像（heroPhoto）", start);
  assert.ok(start > 0 && end > start);
  const block = css.slice(start, end);
  const selectors = [...block.matchAll(/(?:^|\})\s*([^{}@/][^{}]*)\{/g)].map((m) => m[1].trim()).filter(Boolean);
  assert.ok(selectors.length > 15);
  for (const sel of selectors) for (const part of sel.split(",").map((x) => x.trim()).filter((x) => x && !x.startsWith("@"))) {
    assert.match(part, /html(\[data-theme="dark"\])?\.ny2027 |^\.ny-banner|html\[data-theme="dark"\] \.ny-banner/, `通常時のデザインを変えている: ${part}`);
  }
  // 通常時はバナーを表示しない
  assert.ok(block.includes(".ny-banner { display: none; }"));
});
