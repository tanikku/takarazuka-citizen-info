import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadSenkyo, senkyoPage, validateSenkyo } from "./senkyo-page.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const data = () => loadSenkyo(path.join(ROOT, "data", "senkyo", "2027-shigi.json"));

test("市議選：県選管の予定（ken-plan）は「予定」と出典を書き分け、市選管が決めたようには書かない", () => {
  const d = data();
  const html = senkyoPage(d, "https://takarazuka-today.jp");
  assert.ok(html.includes("2027年4月25日<small>（日）</small>") && html.includes("投票日は2027年4月25日（日）"));
  assert.ok(html.includes("兵庫県選挙管理委員会の公表による予定"));
  assert.ok(html.includes("告示日（2027年4月18日（日）予定）"));
  assert.ok(html.includes("宝塚市選挙管理委員会の発表は、まだ確認できていません"));
  assert.ok(html.includes(d.sources.ken.url));
  assert.ok(!html.includes("投票日と告示日は、まだ発表されていません"));
});

test("市議選：日付を入れるときは根拠（dateBasis）と、県の予定なら出典 ken が必要", () => {
  const d = data();
  assert.ok(validateSenkyo({ ...d, dateBasis: undefined }).some((e) => e.includes("dateBasis")));
  const { ken, ...rest } = d.sources;
  assert.ok(validateSenkyo({ ...d, sources: rest }).some((e) => e.includes("出典 ken")));
  assert.deepEqual(validateSenkyo({ ...d, electionDate: null, noticeDate: null, dateBasis: undefined }), []);
});
