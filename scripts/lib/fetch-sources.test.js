// 候補記事の取得（通信・兵庫県記者発表の解析・情報源ごとの実行）のテスト。外部には接続しない
// 実行: npm test
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { spawnSync } from "node:child_process";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fetchText } from "./fetch-source.js";
import { classifyPress, isExcludedRegion, jstDateKey, monthUrl, monthsToFetch, parsePressList, PRESS_URL } from "./hyogo-pref-press.js";
import { runSources, summaryMarkdown } from "./fetch-runner.js";
import { fetchPress } from "../fetch-hyogo-pref.js";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const DEC = { year: 2026, month: 12 };
// 実際の画面（2026-12-11確認）を縮めたもの
const li = (dept, href, title) => `<li>${dept}<br><a href="${href}">${title}</a></li>`;
const page = (inner, { title = "2026年12月記者発表資料", list = true } = {}) => `<html><body><div id="tmp_contents"><h1>${title}</h1>${list ? `<div id="tmp_press_list">${inner}</div>` : inner}</div></body></html>`;
const DAY10 = `<h2>2026年12月10日</h2><ul>
${li("企画部 統計課", "/kk11/press/20261216.html", "統計功労者表彰式の開催")}
${li("阪神北県民局 宝塚土木事務所", "/hnk08/20261210.html", "武庫川の工事")}
</ul>`;
const DAY9 = `<h2>2026年12月9日</h2><ul>
${li("阪神南県民センター 西宮土木事務所", "/hsk06/demae.html", "出前講座")}
${li("但馬県民局 但馬長寿の郷", "/tjk09/press/20261204.html", "作品展")}
${li("土木部　上下水道課", "/ks16/press/20261209.html?a=1#top", "入札")}
</ul>`;
const ERROR_PAGE = page("<p>指定された年月の記者発表資料一覧を表示することはできません。</p>", { title: "エラー", list: false });
const parse = (html) => parsePressList(html, PRESS_URL, DEC);

test("記者発表：発表日は見出しから取る（URLの日付ではない）。部署・題名・URLを取り出す", () => {
  const { items, malformed } = parse(page(DAY10 + DAY9));
  assert.equal(malformed, 0);
  assert.equal(items.length, 5);
  assert.deepEqual(items[0], { title: "統計功労者表彰式の開催", link: "https://web.pref.hyogo.lg.jp/kk11/press/20261216.html", pubDate: "2026-12-10", department: "企画部 統計課" });
  assert.equal(items[2].pubDate, "2026-12-09");
  assert.equal(items[4].department, "土木部　上下水道課");
});

test("記者発表：相対URLは取得した画面のURLを基準にし、クエリと # は残す", () => {
  const { items } = parse(page(DAY9));
  assert.equal(items[2].link, "https://web.pref.hyogo.lg.jp/ks16/press/20261209.html?a=1#top");
  const rel = parsePressList(page(`<h2>2026年12月1日</h2><ul>${li("企画部", "a.html", "相対")}</ul>`), "https://web.pref.hyogo.lg.jp/cgi-bin/press/press.php?year=2026&month=12", DEC);
  assert.equal(rel.items[0].link, "https://web.pref.hyogo.lg.jp/cgi-bin/press/a.html");
});

test("記者発表：画面の構造が変わったら structure の例外にする（HTTP 200 のエラー画面・旧一覧・遮断画面）", () => {
  const broken = [ERROR_PAGE, "", "<html><body>Request unsuccessful. Incapsula incident ID</body></html>", page(`<ul class="idx_list">${li("企画部", "/a", "旧")}</ul>`, { title: "記者発表", list: false }), page(DAY10, { list: false }), page("<h2>2026年12月10日</h2><dl><dt>x</dt></dl>"), page(`<h2>12/10</h2><ul>${li("企画部", "/a", "x")}</ul>`), page(`<h2>2026年11月10日</h2><ul>${li("企画部", "/a", "x")}</ul>`), page(`<div>${DAY10}</div>`)];
  broken.forEach((html, i) => assert.throws(() => parse(html), { name: "SourceError", kind: "structure" }, `例${i}`));
});

test("記者発表：書式の乱れた項目は飛ばし、2割を超えたら異常にする。一覧の枠だけなら空（正常な0件）", () => {
  const good = Array.from({ length: 9 }, (_, i) => li("企画部", `/a${i}.html`, `題${i}`)).join("");
  const r = parse(page(`<h2>2026年12月10日</h2><ul>${good}<li><br><a href="/x.html">部署なし</a></li></ul>`));
  assert.deepEqual([r.items.length, r.malformed], [9, 1]);
  assert.throws(() => parse(page(`<h2>2026年12月10日</h2><ul>${li("企画部", "/a.html", "題")}<li>リンクなし</li><li><a href="javascript:void(0)">x</a></li></ul>`)), { kind: "structure" });
  assert.deepEqual(parse(page("")), { items: [], malformed: 0 });
});

test("記者発表：地域外の除外は従来どおり。阪神北県民局・本庁・丹波・淡路は除外しない", () => {
  for (const d of ["東播磨県民局 県民躍動室", "北播磨県民局", "西播磨県民局 龍野土木事務所", "中播磨県民センター", "但馬県民局", "神戸県民センター", "阪神南県民センター 西宮土木事務所"]) assert.equal(isExcludedRegion(d), true, d);
  for (const d of ["阪神北県民局 宝塚土木事務所", "阪神北県民局 阪神農林振興事務所", "企画部 統計課", "病院局 経営課", "丹波県民局", "淡路県民局"]) assert.equal(isExcludedRegion(d), false, d);
});

test("記者発表：見る月。月初は前月も見て、年をまたぐ", () => {
  assert.deepEqual(monthsToFetch("2026-12-11"), [DEC]);
  assert.deepEqual(monthsToFetch("2026-12-03"), [{ year: 2026, month: 11 }, DEC]);
  assert.deepEqual(monthsToFetch("2027-01-01"), [DEC, { year: 2027, month: 1 }]);
  assert.equal(jstDateKey(new Date("2026-11-30T21:00:00Z")), "2026-12-01", "Actions は UTC で動く");
  assert.equal(monthUrl({ year: 2027, month: 1 }), `${PRESS_URL}?year=2027&month=1`);
});

test("記者発表：分類（地域外・却下済み・取得済み・7日より前・重複）", () => {
  const x = (n, pubDate, department = "企画部") => ({ title: n, link: `https://web.pref.hyogo.lg.jp/${n}`, pubDate, department });
  const items = [x("new", "2026-12-11"), x("new", "2026-12-11"), x("edge", "2026-12-04"), x("old", "2026-12-03"), x("rej", "2026-12-11"), x("known", "2026-12-11"), x("reg", "2026-12-11", "但馬県民局")];
  const r = classifyPress(items, { todayKey: "2026-12-11", known: (l) => l.endsWith("known"), rejected: (l) => l.endsWith("rej") });
  assert.deepEqual(Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v.map((i) => i.title)])), { save: ["new", "edge"], excludedRegion: ["reg"], rejected: ["rej"], known: ["known"], old: ["old"] });
});

// ---------- 保存まで（通信は差し替え） ----------
const res = (body, { status = 200, url = monthUrl(DEC) } = {}) => ({ ok: status >= 200 && status < 300, status, url, text: async () => body });
const quick = (fetchImpl) => ({ fetchImpl, retries: 1, retryWaitMs: 0 });
function tmpPending() { return fs.mkdtempSync(path.join(os.tmpdir(), "pref-test-")); }

test("記者発表：保存する内容とファイル名は従来と同じ。2回目は重複保存せず、却下済みは再取得しない。既存ファイル（keep:true）は書き換えない", async () => {
  const pendingDir = tmpPending();
  const opt = { todayKey: "2026-12-11", pendingDir, rejectedUrls: new Set(["https://web.pref.hyogo.lg.jp/hnk08/20261210.html"]), fetchOptions: quick(async () => res(page(DAY10 + DAY9))) };
  const first = await fetchPress(opt);
  assert.deepEqual([first.listed, first.save.length, first.rejected.length, first.excludedRegion.length], [5, 2, 1, 2]);
  const files = fs.readdirSync(pendingDir);
  assert.deepEqual(files.filter((f) => !/^pref_[\w-]{16}\.json$/.test(f)), []);
  const saved = files.map((f) => JSON.parse(fs.readFileSync(path.join(pendingDir, f), "utf-8"))).find((d) => d.link.includes("kk11"));
  assert.deepEqual(saved, { title: "統計功労者表彰式の開催", link: "https://web.pref.hyogo.lg.jp/kk11/press/20261216.html", pubDate: "2026-12-10", department: "企画部 統計課", sourceName: "兵庫県公式サイト" });
  fs.writeFileSync(path.join(pendingDir, files[0]), '{"keep":true}');
  const second = await fetchPress(opt);
  assert.deepEqual([second.save.length, second.known.length], [0, 2], "新規0件は正常");
  assert.equal(fs.readFileSync(path.join(pendingDir, files[0]), "utf-8"), '{"keep":true}');
});

test("記者発表：実データの既存候補とファイル名の付け方が一致する（取得済みを二重に保存しない）", async () => {
  const dir = path.join(ROOT, "data", "pending");
  const existing = fs.readdirSync(dir).filter((f) => f.startsWith("pref_")).map((f) => ({ f, link: JSON.parse(fs.readFileSync(path.join(dir, f), "utf-8")).link }));
  if (existing.length === 0) return;
  const pendingDir = tmpPending();
  const body = page(`<h2>2026年12月10日</h2><ul>${existing.map((e, i) => li("企画部", e.link, `題${i}`)).join("")}</ul>`);
  await fetchPress({ todayKey: "2026-12-11", pendingDir, rejectedUrls: new Set(), fetchOptions: quick(async () => res(body)) });
  assert.deepEqual(fs.readdirSync(pendingDir).sort(), existing.map((e) => e.f).sort());
});

test("記者発表：dry-run は何も保存しない", async () => {
  const pendingDir = tmpPending();
  const r = await fetchPress({ todayKey: "2026-12-11", pendingDir, dryRun: true, rejectedUrls: new Set(), fetchOptions: quick(async () => res(page(DAY10))) });
  assert.equal(r.save.length, 2);
  assert.deepEqual(fs.readdirSync(pendingDir), []);
});

test("記者発表：月初に当月が0件でも、前月に発表があれば正常。両方とも0件なら異常", async () => {
  const nov = { ...DEC, month: 11 };
  const empty = page("");
  const novPage = page(`<h2>2026年11月30日</h2><ul>${li("企画部", "/n.html", "月末")}</ul>`, { title: "2026年11月記者発表資料" });
  const serve = (n, d) => quick(async (u) => (u === monthUrl(nov) ? res(n, { url: u }) : res(d, { url: u })));
  const ok = await fetchPress({ todayKey: "2026-12-01", pendingDir: tmpPending(), rejectedUrls: new Set(), fetchOptions: serve(novPage, empty) });
  assert.deepEqual(ok.save.map((x) => x.title), ["月末"]);
  await assert.rejects(fetchPress({ todayKey: "2026-12-01", pendingDir: tmpPending(), fetchOptions: serve(page("", { title: "2026年11月記者発表資料" }), empty) }), { kind: "structure" });
  await assert.rejects(fetchPress({ todayKey: "2026-12-20", pendingDir: tmpPending(), fetchOptions: serve(novPage, empty) }), { kind: "structure" });
});

test("記者発表：途中の月で失敗したら、1件も保存しない", async () => {
  const pendingDir = tmpPending();
  const novPage = page(`<h2>2026年11月30日</h2><ul>${li("企画部", "/n.html", "月末")}</ul>`, { title: "2026年11月記者発表資料" });
  await assert.rejects(fetchPress({ todayKey: "2026-12-01", pendingDir, rejectedUrls: new Set(), fetchOptions: quick(async (u) => (u.endsWith("month=11") ? res(novPage, { url: u }) : res(ERROR_PAGE, { url: u }))) }));
  assert.deepEqual(fs.readdirSync(pendingDir), []);
});

// ---------- 通信（手元のサーバー） ----------
async function withServer(handler, fn) {
  const server = http.createServer(handler);
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  try { return await fn(`http://127.0.0.1:${server.address().port}`); } finally { server.closeAllConnections(); await new Promise((r) => server.close(r)); }
}

test("通信：404は1回で、500は再試行してから http の例外。再試行で直れば成功。転送後のURLを返す", async () => {
  let hits = 0;
  await withServer((req, out) => {
    hits += 1;
    if (req.url === "/404") { out.writeHead(404).end("no"); return; }
    if (req.url === "/500") { out.writeHead(500).end("ng"); return; }
    if (req.url === "/flaky") { out.writeHead(hits === 1 ? 503 : 200).end("ok"); return; }
    if (req.url === "/old") { out.writeHead(301, { Location: "/new" }).end(); return; }
    out.end("new page");
  }, async (base) => {
    const opt = { retries: 2, retryWaitMs: 0 };
    await assert.rejects(fetchText(`${base}/404`, opt), { name: "SourceError", kind: "http", message: /HTTP 404/ }); assert.equal(hits, 1);
    hits = 0; await assert.rejects(fetchText(`${base}/500`, opt), { kind: "http", message: /HTTP 500/ }); assert.equal(hits, 3);
    hits = 0; assert.equal((await fetchText(`${base}/flaky`, opt)).text, "ok");
    assert.deepEqual(await fetchText(`${base}/old`, opt), { text: "new page", url: `${base}/new` });
  });
});

test("通信：応答がないとき・本文が途中で止まったときは timeout、つながらないときは network の例外", async () => {
  await withServer((req, out) => { if (req.url === "/body") { out.writeHead(200); out.write("<html>"); } }, async (base) => {
    for (const p of ["/none", "/body"]) await assert.rejects(fetchText(base + p, { timeoutMs: 80, retries: 1, retryWaitMs: 0 }), { kind: "timeout" }, p);
  });
  await assert.rejects(fetchText("http://127.0.0.1:1/", { retries: 0 }), { kind: "network" });
});

// ---------- 情報源ごとの実行 ----------
test("実行：1つが失敗しても残りを続け、失敗を結果に残す", () => {
  const called = [];
  const results = runSources([{ name: "市", script: "a" }, { name: "県", script: "b" }, { name: "警察", script: "c" }], (s) => {
    called.push(s);
    if (s === "b") throw new Error("HTTP 500 | 異常");
    return { ok: true, message: "一覧 1件" };
  });
  assert.deepEqual(called, ["a", "b", "c"]);
  assert.deepEqual(results.map((r) => r.ok), [true, false, true]);
  assert.match(summaryMarkdown(results), /\| 県 \| \*\*失敗\*\* \| HTTP 500 ／ 異常 \|/);
});

test("ワークフロー：取得に失敗しても整理・天気・コミットへ進み、最後にジョブを失敗させる", () => {
  const yml = fs.readFileSync(path.join(ROOT, ".github", "workflows", "fetch-daily.yml"), "utf-8");
  const at = (s) => { const i = yml.indexOf(s); assert.ok(i >= 0, s); return i; };
  assert.ok(at("npm run fetch:all") < at("npm run clean:pending") && at("npm run clean:pending") < at("npm run fetch:weather") && at("npm run fetch:weather") < at("git push") && at("git push") < at("取得の失敗を知らせる"));
  assert.equal((yml.match(/continue-on-error: true/g) || []).length, 2);
  assert.match(yml, /if: steps\.sources\.outcome == 'failure' \|\| steps\.weather\.outcome == 'failure'/);
});

// ---------- 実際のスクリプト（応答だけ差し替え。異常時に何も書かないことを見る） ----------
function runWithFetch(script, { status = 200, body = "" }) {
  const mock = `globalThis.fetch = async (u) => ({ ok: ${status < 400}, status: ${status}, url: String(u), text: async () => ${JSON.stringify(body)} });`;
  return spawnSync(process.execPath, ["--import", `data:text/javascript,${encodeURIComponent(mock)}`, path.join(ROOT, "scripts", script)], { encoding: "utf-8" });
}
const snapshot = () => JSON.stringify([fs.readdirSync(path.join(ROOT, "data", "pending")).sort(), fs.readFileSync(path.join(ROOT, "data", "weather.json"), "utf-8")]);
const FORECAST_BROKEN = JSON.stringify([{ reportDatetime: "", timeSeries: [{ timeDefines: [], areas: [{ area: { name: "南部" }, weatherCodes: [] }] }, { areas: [] }, { areas: [] }] }]);
const EMPTY_RSS = '<?xml version="1.0"?><rss version="2.0"><channel><title>x</title></channel></rss>';

test("取得の異常：どの情報源も、HTTPエラー・想定外の画面なら終了コード1で、候補・天気のデータを変えない", () => {
  const before = snapshot();
  const cases = [
    ["fetch-hyogo-pref.js", { status: 404 }, /HTTP 404/], ["fetch-hyogo-pref.js", { body: ERROR_PAGE }, /失敗/],
    ["fetch-hyogo-police.js", { status: 403 }, /HTTP 403/], ["fetch-hyogo-police.js", { body: "<html><body>変更後の画面</body></html>" }, /新着情報の一覧がありません/],
    ["fetch-news.js", { status: 404 }, /HTTP 404/], ["fetch-news.js", { body: EMPTY_RSS }, /RSSの記事が0件/], ["fetch-news.js", { body: "<html>" }, /失敗/],
    ["fetch-weather.js", { status: 404 }, /HTTP 404/], ["fetch-weather.js", { body: "<html>" }, /失敗/], ["fetch-weather.js", { body: FORECAST_BROKEN }, /失敗/],
  ];
  for (const [script, response, message] of cases) {
    const r = runWithFetch(script, response);
    assert.equal(r.status, 1, `${script} ${JSON.stringify(response).slice(0, 60)}`);
    assert.match(r.stderr, message, script);
  }
  assert.equal(snapshot(), before);
});
