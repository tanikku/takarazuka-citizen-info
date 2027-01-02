import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadSenkyo, senkyoPage, validateSenkyo } from "./senkyo-page.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const data = () => loadSenkyo(path.join(ROOT, "data", "senkyo", "2027-shigi.json"));

test("市議選：告示日・投票日は特例法の定めとして書き、市選管が案内したかどうかと分ける", () => {
  const d = data();
  assert.equal(d.dateBasis, "tokurei");
  const html = senkyoPage(d, "https://takarazuka-today.jp");
  assert.ok(html.includes("2027年4月25日<small>（日）</small>"));
  assert.ok(html.includes("特例法で、<b>告示日は2027年4月18日（日）、投票日は2027年4月25日（日）</b>と定められています"));
  assert.ok(html.includes("告示日 2027年4月18日（日）") && !html.includes("（日）予定"));
  assert.ok(html.includes("告示日の案内は、まだ確認できていません") && html.includes("案内は未確認（1月2日時点）"));
  const announced = senkyoPage({ ...d, senkanNoticeAnnounced: true }, "https://takarazuka-today.jp");
  assert.ok(!announced.includes("未確認（") && !announced.includes("まだ確認できていません"));
  // 市選管の発表が未確認とした古い記載は残さない
  assert.ok(!html.includes("宝塚市選挙管理委員会の発表は、まだ確認できていません"));
  assert.ok(html.includes(d.sources.ken.url) && html.includes(d.sources.setsumeikai.url) && html.includes(d.sources.tokurei.url));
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
  assert.ok(html.includes("投票日 2027年4月25日（日）予定"));
});

test("市議選：tokurei には法律と市選管の出典、説明会と更新情報には形と出典が必要", () => {
  const d = data();
  const { setsumeikai, ...noCity } = d.sources;
  const { tokurei, ...noLaw } = d.sources;
  assert.ok(validateSenkyo({ ...d, sources: noLaw }).some((e) => e.includes("tokurei")));
  assert.ok(validateSenkyo({ ...d, senkanNoticeAnnounced: undefined }).some((e) => e.includes("senkanNoticeAnnounced")));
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

test("市議選：県議選とは別の選挙として日程を示し、引っ越した人の投票の違いを書く", () => {
  const html = senkyoPage(data(), "https://takarazuka-today.jp");
  const block = html.slice(html.indexOf('id="kengi"'), html.indexOf("これまでと、これからの流れ"));
  assert.ok(block.includes("4月11日（日）投票") && block.includes("4月2日（金）") && block.includes("定数は3人"));
  assert.ok(block.includes("4月25日（日）投票") && block.includes("定数は25人"));
  const row = (head) => html.match(new RegExp(`<th scope="row">${head}</th><td>(.*?)</td><td>(.*?)</td>`)).slice(1).map((x) => x.replace(/<[^>]+>/g, ""));
  assert.deepEqual(row("宝塚市から、兵庫県内の別の市・町へ移った"), ["投票できません", "条件を満たせば投票できます（※）"]);
  assert.deepEqual(row("宝塚市から、兵庫県の外へ移った"), ["投票できません", "投票できません"]);
  assert.ok(html.includes("いまの議員は25人で、1人欠けています"));
});

test("市議選：3か月の数え方と、不在者投票の判断の時点を法律どおりに書く", () => {
  const html = senkyoPage(data(), "https://takarazuka-today.jp");
  assert.ok(html.includes("名簿への登録のために定める日までで数えます。投票日までではありません"));
  assert.ok(html.includes("期日前投票は、投票する日で判断します"));
  assert.ok(!html.includes("期日前投票や不在者投票でも同じ"));
});
