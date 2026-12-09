// 地域ランキング用：宝塚市「町丁・字別年齢（5歳階級）別人口」から、町丁目ごとの総数・0〜14歳・65歳以上を取り出す。
// 使い方: node scripts/update-area-age.js            … 市の統計ページからExcelを探して取得
//         node scripts/update-area-age.js --file x.xls --url <取得元URL> … 手元のExcelを使う（取得元のURLを記録する）
// 町丁目マスタの人口と同じ月のシートだけを使う（最新のシートではない）。同じ月が無い・総数が合わないときは書き出さずに止める
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readXls } from "./lib/xls-reader.js";
import { loadMaster } from "./lib/area-master.js";
import { AGE_FILE } from "./lib/area-ranking.js";
import { SOURCES, half, fetchBuf, fetchText } from "./update-area-master.js";

const NAME = "宝塚市「町丁・字別年齢（5歳階級）別人口」（住民基本台帳）";
const cellText = (s) => s.replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();

// 統計ページから「町丁・字別年齢（5歳階級）別人口」のExcelリンクを1つだけ探す（ファイル名は毎月変わる）
export function findAgeXlsLink(pageHtml, pageUrl) {
  const links = [...pageHtml.matchAll(/<a\s[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)].map((m) => ({ href: m[1], text: cellText(m[2]) }));
  const hits = links.filter((l) => /^町丁・字別年齢（5歳階級）別人口/.test(l.text) && /\.xls$/i.test(l.href));
  if (hits.length !== 1) throw new Error(`統計ページで年齢（5歳階級）別人口のExcelを1つに決められません（候補${hits.length}件）`);
  return new URL(hits[0].href, pageUrl).href;
}

// sheet（例：2610）の表を読む。見出し・基準日を確かめ、町丁目マスタの町丁目に対応させる
export function parseAgeSheet(sheets, sheetName, master) {
  const found = sheets.find(([n]) => n === sheetName);
  if (!found) throw new Error(`年齢別の表に、人口と同じ月のシート（${sheetName}）がありません`);
  const cells = found[1];
  const get = (r, c) => cells.get(`${r},${c}`);
  const title = String(get(0, 2) ?? "").replace(/\s+/g, " ").trim();
  const yy = Number(sheetName.slice(0, 2)) - 18, mm = Number(sheetName.slice(2));
  if (!half(title).replace(/\s/g, "").includes(`令和${yy}年${mm}月末現在`)) throw new Error(`年齢別の表の基準日がシート名と一致しません: ${title}`);
  const head = { 1: "C列コピー", 3: "性別", 4: "総数", 5: "0-4", 6: "5-9", 7: "10-14", 22: "再掲65以上" };
  for (const [c, h] of Object.entries(head)) if (get(2, Number(c)) !== h) throw new Error(`年齢別の表の見出しが想定と違います（列${c}：${get(2, Number(c))}）`);
  const byKey = new Map(master.towns.flatMap((t) => t.units).map((u) => [half(u.sourceName ?? u.name).replace(/\s/g, ""), u]));
  const rows = [...new Set([...cells.keys()].map((k) => Number(k.split(",")[0])))].sort((a, b) => a - b);
  const units = [], unmatched = [];
  for (const r of rows) {
    if (get(r, 3) !== "計" || get(r, 1) === "総数") continue;
    const src = String(get(r, 1) ?? "").trim();
    const u = byKey.get(half(src).replace(/\s/g, ""));
    if (!u) { unmatched.push(src); continue; }
    const n = (c) => (typeof get(r, c) === "number" ? get(r, c) : null);
    const kids = [5, 6, 7].map(n);
    units.push({ name: u.name, sourceName: src, total: n(4), age0to14: kids.includes(null) ? null : kids[0] + kids[1] + kids[2], age65plus: n(22) });
  }
  if (unmatched.length) throw new Error(`町丁目マスタにない地区が年齢別の表にあります: ${unmatched.join("・")}`);
  return { title, units };
}

async function main() {
  const master = loadMaster();
  const pop = master.sources.population;
  const i = process.argv.indexOf("--file");
  const u = process.argv.indexOf("--url");
  if (i > 0 && u < 0) throw new Error("--file を使うときは --url で取得元のURLを指定してください");
  const url = i > 0 ? process.argv[u + 1] : findAgeXlsLink(await fetchText(SOURCES.populationPage), SOURCES.populationPage);
  const buf = i > 0 ? fs.readFileSync(process.argv[i + 1]) : await fetchBuf(url);
  const { title, units } = parseAgeSheet(readXls(buf), pop.sheet, master);
  const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  const out = {
    generatedAt: today,
    note: "町丁目マスタの人口と同じ月のシートから、総数・0〜14歳（0-4・5-9・10-14歳の合計）・65歳以上（表の「再掲65以上」）を取り出したもの。空欄（市の秘匿）は null のまま",
    source: { name: NAME, url, pageUrl: SOURCES.populationPage, sheet: pop.sheet, title, asOf: pop.asOf, retrievedAt: today },
    units,
  };
  fs.mkdirSync(path.dirname(AGE_FILE), { recursive: true });
  fs.writeFileSync(AGE_FILE, JSON.stringify(out, null, 1) + "\n");
  console.log(`年齢別人口：${units.length}地区（空欄 ${units.filter((u) => u.total === null).length}）、基準日 ${pop.asOf}（シート ${pop.sheet}）`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) main().catch((e) => { console.error(e.message); process.exit(1); });
