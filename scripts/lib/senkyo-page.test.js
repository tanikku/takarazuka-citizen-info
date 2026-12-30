import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadSenkyo, senkyoPage, validateSenkyo } from "./senkyo-page.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const data = () => loadSenkyo(path.join(ROOT, "data", "senkyo", "2027-shigi.json"));

test("市議選：投票日は市選管・県選管の案内、告示日は県選管の公表による予定として書き分ける（2026-12-28 市選管発表）", () => {
  const d = data();
  assert.equal(d.dateBasis, "senkan-election");
  const html = senkyoPage(d, "https://takarazuka-today.jp");
  assert.ok(html.includes("2027年4月25日<small>（日）</small>"));
  assert.ok(html.includes("宝塚市・兵庫県の選挙管理委員会が案内"));
  assert.ok(html.includes("<b>投票日は2027年4月25日（日）</b>です（宝塚市選挙管理委員会・兵庫県選挙管理委員会の案内）"));
  assert.ok(html.includes("告示日（2027年4月18日（日）予定）"));
  assert.ok(html.includes("宝塚市選挙管理委員会による告示日の案内は、まだ確認できていません"));
  // 市選管の発表が未確認とした古い記載は残さない
  assert.ok(!html.includes("宝塚市選挙管理委員会の発表は、まだ確認できていません"));
  assert.ok(html.includes(d.sources.ken.url) && html.includes(d.sources.setsumeikai.url));
  // 立候補予定者説明会はタイムラインに入れ、一般向けの催しとしては案内しない
  assert.ok(html.includes("2027年2月10日（水）13時30分"));
  assert.ok(html.includes("一般の人向けの催しではありません"));
  assert.ok(html.includes("申込は2月5日（金）まで"));
  // 冒頭の更新情報
  assert.ok(html.includes('<aside class="sk-news"') && html.includes("2026年12月28日"));
  assert.ok(!html.includes("投票日と告示日は、まだ発表されていません"));
});

test("市議選：県選管の予定だけのとき（ken-plan）は、投票日も「予定」と書く", () => {
  const d = { ...data(), dateBasis: "ken-plan", updates: [], setsumeikai: undefined };
  const html = senkyoPage(d, "https://takarazuka-today.jp");
  assert.ok(html.includes("兵庫県選挙管理委員会の公表による予定"));
  assert.ok(html.includes("宝塚市選挙管理委員会の発表は、まだ確認できていません"));
  assert.ok(html.includes("投票日（2027年4月25日（日）予定）"));
});

test("市議選：senkan-election には市選管の出典、説明会と更新情報には形と出典が必要", () => {
  const d = data();
  const { setsumeikai, ...noCity } = d.sources;
  assert.ok(validateSenkyo({ ...d, sources: noCity }).some((e) => e.includes("setsumeikai")));
  assert.ok(validateSenkyo({ ...d, setsumeikai: { ...d.setsumeikai, date: "2/10" } }).some((e) => e.includes("setsumeikai.date")));
  assert.ok(validateSenkyo({ ...d, updates: [{ date: "2026-12-28", text: "x", sourceId: "none" }] }).some((e) => e.includes("updates")));
});

test("市議選：日付を入れるときは根拠（dateBasis）と、県の予定なら出典 ken が必要", () => {
  const d = data();
  assert.ok(validateSenkyo({ ...d, dateBasis: undefined }).some((e) => e.includes("dateBasis")));
  const { ken, ...rest } = d.sources;
  assert.ok(validateSenkyo({ ...d, sources: rest }).some((e) => e.includes("出典 ken")));
  assert.deepEqual(validateSenkyo({ ...d, electionDate: null, noticeDate: null, dateBasis: undefined }), []);
});
