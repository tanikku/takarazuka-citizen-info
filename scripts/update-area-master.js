// 町丁目マスタ（まちカルテ S1）を宝塚市の公開資料から作り直す手動ツール。ビルドでは実行しない（ネットワークを使うため）。
// 実行: node scripts/update-area-master.js   → data/area-master/takarazuka.json を上書きする
//       node scripts/update-area-master.js --dry-run   → 取得と検証だけ行い、書き込まない
// 使う一次資料（すべて宝塚市公式）:
//   人口・世帯数: 町丁・字別人口（住民基本台帳、Excel .xls）… 最新のシートだけを使う
//   ごみ収集日: ごみの日カレンダー（携帯版、町名別。年度ごとに更新される）
//   公園: 宝塚市都市公園条例（別表の名称・位置）
//   避難所: 宝塚市避難所・避難地等一覧
// 方針: 公式資料に書かれた範囲だけを町丁目に結び付ける。住所の書き方から一意に決まらないものは結び付けず、unmatched に残す。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readXls } from "./lib/xls-reader.js";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "data", "area-master", "takarazuka.json");
const UA = { "User-Agent": "Mozilla/5.0 (compatible; TakarazukaToday-area-master)" };

export const SOURCES = {
  populationPage: "https://www.city.takarazuka.hyogo.jp/1060687/1060729/1009913/index.html",
  garbageTop: "https://www2.city.takarazuka.hyogo.jp/gomi/gomi_m.html",
  parks: "https://www2.city.takarazuka.hyogo.jp/reiki_int/reiki_honbun/k316RG00000525.html",
  shelters: "https://www.city.takarazuka.hyogo.jp/1013056/1001456/1002647/1001112.html",
  addressSystem: "https://www.city.takarazuka.hyogo.jp/1060685/1060715/1061612/1003191/1052859.html",
  schoolRule: "https://www2.city.takarazuka.hyogo.jp/reiki_int/reiki_honbun/k316RG00000269.html",
  schoolDistrict: "https://www.city.takarazuka.hyogo.jp/1060680/1060699/kyoikuiinkai/1045390/1047512.html",
};

// URL用の識別子（表示には使わない）。町名・大字ごと
export const TOWN_SLUGS = {
  青葉台: "aobadai", 安倉北: "akura-kita", 安倉中: "akura-naka", 安倉西: "akura-nishi", 安倉南: "akura-minami", 旭町: "asahimachi",
  泉ガ丘: "izumigaoka", 泉町: "izumicho", 伊孑志: "isoshi", 今里町: "imazatocho", 梅野町: "umenocho", 大吹町: "obukicho", 小林: "obayashi",
  鹿塩: "kashio", 金井町: "kanaicho", 亀井町: "kameicho", 川面: "kawamo", 清荒神: "kiyoshikojin", 口谷西: "kuchitani-nishi", 口谷東: "kuchitani-higashi",
  向月町: "kogetsucho", 光明町: "komyocho", 寿町: "kotobukicho", 小浜: "kohama", 駒の町: "komanocho", 御所の前町: "goshonomaecho", 御殿山: "gotenyama",
  栄町: "sakaemachi", 逆瀬川: "sakasegawa", 逆瀬台: "sakasedai", 桜ガ丘: "sakuragaoka", 新明和町: "shinmeiwacho", 寿楽荘: "jurakuso", 末成町: "suenaricho",
  末広町: "suehirocho", すみれガ丘: "sumiregaoka", 大成町: "taiseicho", 高司: "takatsukasa", 高松町: "takamatsucho", 谷口町: "taniguchicho", 千種: "chigusa",
  長寿ガ丘: "chojugaoka", 月見山: "tsukimiyama", 鶴の荘: "tsurunoso", 塔の町: "tonocho", 東洋町: "toyocho", 中州: "nakasu", 中筋: "nakasuji",
  中筋山手: "nakasuji-yamate", 中野町: "nakanocho", 中山桜台: "nakayama-sakuradai", 中山五月台: "nakayama-satsukidai", 中山荘園: "nakayama-soen",
  中山台: "nakayamadai", 中山寺: "nakayamadera", 長尾台: "nagaodai", 長尾町: "nagaocho", 仁川旭ガ丘: "nigawa-asahigaoka", 仁川うぐいす台: "nigawa-uguisudai",
  仁川北: "nigawa-kita", 仁川清風台: "nigawa-seifudai", 仁川高台: "nigawa-takadai", 仁川高丸: "nigawa-takamaru", 仁川台: "nigawadai", 仁川団地: "nigawa-danchi",
  仁川月見ガ丘: "nigawa-tsukimigaoka", 仁川宮西町: "nigawa-miyanishicho", 野上: "nogami", 花屋敷荘園: "hanayashiki-soen", 花屋敷つつじガ丘: "hanayashiki-tsutsujigaoka",
  花屋敷松ガ丘: "hanayashiki-matsugaoka", 光ガ丘: "hikarigaoka", 雲雀丘: "hibarigaoka", 雲雀丘山手: "hibarigaoka-yamate", 平井: "hirai", 平井山荘: "hirai-sanso",
  福井町: "fukuicho", ふじガ丘: "fujigaoka", 宝松苑: "hoshoen", 宝梅: "hobai", 星の荘: "hoshinoso", 米谷: "maitani", 三笠町: "mikasacho", 美座: "miza",
  南口: "minamiguchi", 南ひばりガ丘: "minami-hibarigaoka", 宮の町: "miyanocho", 美幸町: "miyukicho", 武庫川町: "mukogawacho", 武庫山: "mukoyama",
  売布: "mefu", 売布ガ丘: "mefugaoka", 売布きよしガ丘: "mefu-kiyoshigaoka", 売布自由ガ丘: "mefu-jiyugaoka", 売布東の町: "mefu-higashinocho",
  売布山手町: "mefu-yamatecho", 紅葉ガ丘: "momijigaoka", 社町: "yashirocho", 山手台西: "yamatedai-nishi", 山手台東: "yamatedai-higashi",
  山本台: "yamamotodai", 山本中: "yamamoto-naka", 山本西: "yamamoto-nishi", 山本野里: "yamamoto-nozato", 山本東: "yamamoto-higashi",
  山本丸橋: "yamamoto-maruhashi", 山本南: "yamamoto-minami", 弥生町: "yayoicho", ゆずり葉台: "yuzurihadai", 湯本町: "yumotocho",
  大字伊孑志: "oaza-isoshi", 大字大原野: "oaza-oharano", 大字小林: "oaza-obayashi", 大字上佐曽利: "oaza-kamisasori", 大字川面: "oaza-kawamo",
  大字切畑: "oaza-kiribata", 大字蔵人: "oaza-kurando", 大字香合新田: "oaza-kobashinden", 大字境野: "oaza-sakaino", 大字芝辻新田: "oaza-shibatsujishinden",
  大字下佐曽利: "oaza-shimosasori", 大字玉瀬: "oaza-tamase", 大字長谷: "oaza-nagatani", 大字波豆: "oaza-hazu", 大字米谷: "oaza-maitani",
  切畑字長尾山: "kiribata-nagaoyama",
};

export const half = (s) => String(s).replace(/\uFA10/g, "塚").replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/[\u{E0100}-\u{E01EF}︀-️]/gu, "");
export function splitUnit(name) {
  const n = half(name);
  const m = n.match(/^(.+?)(\d+)丁目$/);
  return m ? { town: m[1], chome: Number(m[2]), name: n } : { town: n, chome: null, name: n };
}

// 「安倉北1～5丁目」「青葉台1・2丁目」「中山桜台5・6丁目(コンテナ収集箇所)」「泉町」を町丁目名の配列にする
export function expandGarbageLabel(label) {
  const raw = half(label).trim();
  const container = /\(コンテナ収集箇所\)$/.test(raw);
  const base = raw.replace(/\(コンテナ収集箇所\)$/, "");
  const m = base.match(/^(.+?)([\d～・]+)丁目$/);
  if (!m) return { container, units: [base] };
  const nums = [];
  for (const part of m[2].split("・")) {
    const r = part.split("～").map(Number);
    if (r.length === 2) for (let i = r[0]; i <= r[1]; i++) nums.push(i);
    else nums.push(r[0]);
  }
  return { container, units: nums.map((n) => `${m[1]}${n}丁目`) };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export async function fetchBuf(url) {
  for (let i = 0; i < 3; i++) {
    try {
      const res = await fetch(url, { headers: UA });
      if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
      const buf = Buffer.from(await res.arrayBuffer());
      await sleep(400);
      return buf;
    } catch (e) {
      if (i === 2) throw e;
      await sleep(2000);
    }
  }
}
export const fetchText = async (url, enc = "utf-8") => new TextDecoder(enc).decode(await fetchBuf(url));
const textCells = (html) =>
  html
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/g, "")
    .replace(/<[^>]+>/g, "|")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&times;/g, "×")
    .replace(/\uFA10/g, "塚")
    .split("|")
    .map((s) => s.trim())
    .filter(Boolean);

// 人口のExcelは市が月ごとに差し替え、ファイル名も変わる（例：cyou2611-2.xls → cyou2612.xls）。
// URLを固定せず、統計ページから「町丁・字別人口」のリンクを1つだけ探す。年齢別・5歳階級別など別の表は除く。
// 候補が0件・複数・.xls以外のときは、推測で選ばずに止める
export function findPopulationXlsLink(pageHtml, pageUrl) {
  const links = [...pageHtml.matchAll(/<a\s[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)].map((m) => ({ href: m[1], text: cellText(m[2]) }));
  const hits = links.filter((l) => /^町丁・字別人口/.test(l.text) && !/年齢|歳/.test(l.text) && /\.xlsx?$/i.test(l.href));
  if (hits.length !== 1) throw new Error(`統計ページで「町丁・字別人口」のExcelリンクを1つに決められません（候補${hits.length}件）: ${hits.map((h) => h.text).join(" / ")}`);
  if (!/\.xls$/i.test(hits[0].href)) throw new Error(`町丁・字別人口のファイル形式が .xls ではありません（${hits[0].href}）。読み取り器の対応が必要です`);
  return { url: new URL(hits[0].href, pageUrl).href, text: hits[0].text };
}

// 最新のシートを選ぶ。シート名（例：2610）を年月として最大のものを選び、シートの表題の年月と一致することを確かめる
export function pickLatestSheet(sheets) {
  const named = sheets.filter(([name]) => /^\d{4}$/.test(name));
  if (named.length === 0) throw new Error("年月の名前（例：2610）のシートがありません");
  const [sheetName, cells] = named.reduce((a, b) => (Number(b[0]) > Number(a[0]) ? b : a));
  const title = String(cells.get("0,0") ?? "");
  const tm = half(title).match(/令和(\d+)年(\d+)月末現在/);
  if (!tm) throw new Error(`人口シートの基準日を読めません: ${title}`);
  const yy = String(2018 + Number(tm[1]) - 2000).padStart(2, "0"), mm = String(tm[2]).padStart(2, "0");
  if (`${yy}${mm}` !== sheetName) throw new Error(`シート名（${sheetName}）と表題の年月（${title}）が一致しません`);
  return { sheetName, cells, title: title.trim(), asOf: `${2018 + Number(tm[1])}-${mm}-${new Date(2018 + Number(tm[1]), Number(tm[2]), 0).getDate()}` };
}

async function loadPopulation() {
  const link = findPopulationXlsLink(await fetchText(SOURCES.populationPage), SOURCES.populationPage);
  const { sheetName, cells, title, asOf } = pickLatestSheet(readXls(await fetchBuf(link.url)));
  const rows = [...new Set([...cells.keys()].map((k) => Number(k.split(",")[0])))].sort((a, b) => a - b);
  const get = (r, c) => cells.get(`${r},${c}`);
  const header = rows.find((r) => get(r, 0) === "漢字地区名");
  const expected = ["漢字地区名", "面積", "世帯数", "人口", "男性", "女性"];
  if (header === undefined || expected.some((h, c) => !String(get(header, c) ?? "").startsWith(h))) throw new Error("人口シートの見出し（漢字地区名・面積・世帯数・人口・男性・女性）が想定と違います");
  const units = [];
  let total = null;
  for (const r of rows.filter((r) => r > header)) {
    const name = get(r, 0);
    if (typeof name !== "string" || !name.trim()) continue;
    const num = (c) => (typeof get(r, c) === "number" ? get(r, c) : null);
    const rec = { households: num(2), population: num(3), male: num(4), female: num(5), areaHa: num(1) };
    if (half(name).startsWith("宝塚")) { total = rec; continue; }
    units.push({ ...splitUnit(name), sourceName: name.trim(), ...rec, suppressed: rec.population === null });
  }
  if (!total) throw new Error("市全体の合計行がありません");
  const sum = (k) => units.reduce((a, u) => a + (u[k] ?? 0), 0);
  const check = { households: total.households - sum("households"), population: total.population - sum("population") };
  if (check.households < 0 || check.population < 0) throw new Error(`合計が合いません: ${JSON.stringify(check)}`);
  if (units.some((u) => u.suppressed) === false && (check.households !== 0 || check.population !== 0)) throw new Error("秘匿なしで合計が一致しません");
  if (units.length < 250) throw new Error(`町丁・字の行が少なすぎます（${units.length}件）`);
  return { sheetName, asOf, title, units, total, suppressedRemainder: check, url: link.url };
}

async function loadGarbage() {
  const top = await fetchText(SOURCES.garbageTop, "shift_jis");
  const base = SOURCES.garbageTop.replace(/[^/]+$/, "");
  const rowPages = [...top.matchAll(/<a href='(gomi_m_h\d+\.html)'>([^<]*)/g)].map((m) => m[1]);
  const labels = [];
  for (const rp of rowPages) {
    const h = await fetchText(base + rp, "shift_jis");
    for (const m of h.matchAll(/<a href='(gomi_m_t\d+\.html)'>([^<]*)/g)) labels.push({ url: base + m[1], label: m[2].trim() });
  }
  const out = [];
  for (const l of labels) {
    const cells = textCells(await fetchText(l.url, "shift_jis"));
    const fy = (cells.find((c) => /^【\d{4}年度カレンダー】$/.test(c)) ?? "").match(/\d{4}/)?.[0] ?? null;
    const schedule = [];
    for (let i = 0; i < cells.length - 1; i++) {
      if (cells[i + 1].startsWith("：") && !cells[i].startsWith("：")) schedule.push({ type: cells[i], days: cells[i + 1].slice(1).trim().split(/\s+/).join("・") });
    }
    if (schedule.length === 0) throw new Error(`収集日を読めません: ${l.label}`);
    out.push({ ...l, fiscalYear: fy, ...expandGarbageLabel(l.label), schedule });
  }
  return out;
}

// 住所（「宝塚市小林1丁目3番20号」など）を町丁目名に結び付ける。町丁目名のあとが数字で始まるときだけ一致とする
export function unitForAddress(address, unitNames) {
  const a = half(address).replace(/\s/g, "").replace(/^宝塚市/, "");
  const hits = unitNames.filter((n) => a.startsWith(n) && /^\d/.test(a.slice(n.length)));
  hits.sort((x, y) => y.length - x.length);
  // 「小林字西山20番143」のような地番の表記は、住居表示の町丁目と一致するとは限らないため結び付けない（同名の「X字Y」の行がある場合だけ上で一致する）
  return hits[0] ?? null;
}

// 都市公園条例の別表は「名称｜位置」の2列の表。名称の語（公園・緑地など）では絞らず、2列で位置が「宝塚市」で始まる行をすべて読む
// （名称に「森」「庭園」などを含む公園を落とさないため。2026-12 不具合の再発防止）
export async function loadParks(unitNames) {
  return parseParks(await fetchText(SOURCES.parks), unitNames);
}
export function parseParks(page, unitNames) {
  // 読むのは本則の「別表第1（第3条関係）」の表だけ。附則には改正前後の位置を並べた表があり、過去の位置を拾ってしまうため除く（2026-12 不具合の再発防止）
  const head = page.match(/別表第1(?:\s|<[^>]*>)*\(第3条関係\)/);
  if (!head) throw new Error("都市公園条例の「別表第1（第3条関係）」が見つかりません");
  const end = page.indexOf("別表第2", head.index);
  const body = page.slice(head.index, end < 0 ? undefined : end);
  const parks = [];
  for (const tr of body.matchAll(/<tr[\s\S]*?<\/tr>/g)) {
    const cells = [...tr[0].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((c) => cellText(c[1]));
    if (cells.length === 2 && cells[1].startsWith("宝塚市")) parks.push({ name: cells[0], address: cells[1].replace(/^宝塚市/, ""), unit: unitForAddress(cells[1], unitNames) });
  }
  return parks;
}

// 避難所等一覧は表ごとに列が違う（電話の有無、開設区分の有無）。<tr>/<td> 単位で読み、見出し（第N地区・福祉避難所・避難地）と表の caption（指定避難所・予備避難所）から区分を決める。
// 開設区分のない表（川西市の施設）は対象外。セル内の「※1」は、表の直後にある注記と結び付けて残す
const cellText = (s) => s.replace(/<br\s*\/?>/gi, " ").replace(/<[^>]+>/g, "").replace(/&times;/g, "×").replace(/&hellip;/g, "…").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\uFA10/g, "塚").replace(/\s+/g, " ").trim();
async function loadShelters(unitNames) {
  return parseShelters(await fetchText(SOURCES.shelters), unitNames);
}
export function parseShelters(page, unitNames) {
  const main = (page.match(/<main[\s\S]*?<\/main>/) ?? [page])[0];
  const updated = cellText(main).match(/更新日\s*(\d{4})年(\d{1,2})月(\d{1,2})日/);
  const list = [];
  let heading = null;
  const tokens = [...main.matchAll(/<h[2-6][^>]*>([\s\S]*?)<\/h[2-6]>|<table[\s\S]*?<\/table>|<p[^>]*>([\s\S]*?)<\/p>/g)];
  let lastRows = [];
  for (const tok of tokens) {
    const raw = tok[0];
    if (/^<h/.test(raw)) { heading = cellText(tok[1]); lastRows = []; continue; }
    if (/^<p/.test(raw)) {
      const note = cellText(tok[2] ?? "");
      const nm = note.match(/^(※\d+)…?\s*(.+)$/);
      if (nm) for (const r of lastRows) if (r.marks.includes(nm[1])) r.notes.push(`${nm[1]} ${nm[2]}`);
      continue;
    }
    const caption = cellText((raw.match(/<caption>([\s\S]*?)<\/caption>/) ?? ["", ""])[1]);
    const trs = [...raw.matchAll(/<tr[\s\S]*?<\/tr>/g)].map((m) => [...m[0].matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/g)].map((c) => cellText(c[1])));
    if (trs.length < 2) continue;
    const hdr = trs[0];
    const col = (name) => hdr.findIndex((h) => h.includes(name));
    const [cName, cAddr, cFlood, cSlide] = [col("名称"), col("所在地"), col("浸水時"), col("土砂災害時")];
    if (cName < 0 || cAddr < 0 || cFlood < 0 || cSlide < 0) { lastRows = []; continue; }
    const district = /^第\d+地区$/.test(heading ?? "") ? heading : null;
    const type = /^(指定避難所|予備避難所|福祉避難所)$/.test(caption) ? caption : heading;
    lastRows = [];
    for (const cells of trs.slice(1)) {
      if (cells.length !== hdr.length) throw new Error(`避難所の表の列数が見出しと合いません: ${cells.join(" | ")}`);
      const split = (v) => ({ value: (v.match(/^[〇○×]/) ?? [""])[0], marks: v.match(/※\d+/g) ?? [] });
      const f = split(cells[cFlood]), l = split(cells[cSlide]);
      if (!f.value || !l.value) throw new Error(`避難所の開設区分を読めません: ${cells.join(" | ")}`);
      const row = { name: cells[cName], address: cells[cAddr].replace(/^宝塚市/, ""), type, district, flood: f.value, landslide: l.value, marks: [...new Set([...f.marks, ...l.marks])], notes: [], unit: unitForAddress(cells[cAddr], unitNames) };
      list.push(row); lastRows.push(row);
    }
  }
  for (const r of list) delete r.marks;
  return { updatedAt: updated ? `${updated[1]}-${updated[2].padStart(2, "0")}-${updated[3].padStart(2, "0")}` : null, list };
}

async function main() {
  const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  const pop = await loadPopulation();
  const unitNames = pop.units.map((u) => u.name);
  const garbage = await loadGarbage();

  const units = pop.units.map((u) => ({ ...u, inPopulationTable: true, garbage: [] }));
  const byName = new Map(units.map((u) => [u.name, u]));
  // ごみカレンダーには載っているが人口表に行がない丁目（例：住民がいない丁目）も町丁目として持つ。字・地区の表記は対象外
  for (const g of garbage) {
    for (const n of g.units) {
      if (byName.has(n) || !/\d丁目$/.test(n)) continue;
      const s = splitUnit(n);
      if (!pop.units.some((u) => u.town === s.town)) continue;
      const u = { ...s, sourceName: null, households: null, population: null, male: null, female: null, areaHa: null, suppressed: false, inPopulationTable: false, garbage: [] };
      units.push(u); byName.set(n, u);
    }
  }
  units.sort((a, b) => (a.town === b.town ? (a.chome ?? 0) - (b.chome ?? 0) : 0));
  const unmatchedGarbage = [];
  garbage.forEach((g, idx) => {
    const hit = g.units.filter((n) => byName.has(n));
    if (hit.length !== g.units.length) unmatchedGarbage.push({ label: g.label, missing: g.units.filter((n) => !byName.has(n)) });
    for (const n of hit) byName.get(n).garbage.push(idx);
  });
  const allNames = units.map((u) => u.name);
  const parks = await loadParks(allNames);
  const shelters = await loadShelters(allNames);
  if (parks.length < 100 || shelters.list.length < 50) throw new Error(`公園・避難所の読み取り件数が少なすぎます（${parks.length} / ${shelters.list.length}）`);
  const towns = [];
  for (const u of units) {
    let t = towns.find((x) => x.town === u.town);
    if (!t) {
      if (!TOWN_SLUGS[u.town]) throw new Error(`URL識別子がありません: ${u.town}`);
      t = { town: u.town, slug: TOWN_SLUGS[u.town], units: [] };
      towns.push(t);
    }
    t.units.push(u);
  }
  const data = {
    generatedAt: today,
    note: "宝塚市の公開資料から scripts/update-area-master.js で生成。手で書き換えない",
    sources: {
      population: { name: "宝塚市「町丁・字別人口」（住民基本台帳）", url: pop.url, pageUrl: SOURCES.populationPage, sheet: pop.sheetName, title: pop.title, asOf: pop.asOf, retrievedAt: today, note: "数値が極めて少ない地区は市が秘匿のため空欄にしている" },
      garbage: { name: "宝塚市「ごみの日カレンダー（携帯版）」", url: SOURCES.garbageTop, fiscalYear: garbage[0]?.fiscalYear ?? null, retrievedAt: today },
      parks: { name: "宝塚市都市公園条例（別表）", url: SOURCES.parks, retrievedAt: today },
      shelters: { name: "宝塚市「宝塚市避難所・避難地等一覧」", url: SOURCES.shelters, updatedAt: shelters.updatedAt, retrievedAt: today },
      addressSystem: { name: "宝塚市「住居表示についてよくある質問（Q＆A）」", url: SOURCES.addressSystem, retrievedAt: today, status: "unpublished", note: "住居表示の実施地区・未実施地区・混在地区の町名は公開されておらず、道路管理課への問い合わせが必要と案内されている" },
      schools: { name: "宝塚市立小学校及び中学校の指定に関する規則", url: SOURCES.schoolRule, pageUrl: SOURCES.schoolDistrict, status: "not-integrated", note: "学校区は町丁目単位で決まらない場合がある（番地での区分・弾力的運用）。S2で整備する" },
    },
    total: pop.total,
    suppressedRemainder: pop.suppressedRemainder,
    garbage,
    unmatchedGarbage,
    parks,
    shelters: shelters.list,
    towns,
  };
  if (process.argv.includes("--dry-run")) {
    console.log(`（--dry-run：書き込みなし）人口 ${pop.url} / シート ${pop.sheetName} / 基準日 ${pop.asOf} / 町丁・字 ${pop.units.length}件 / 市全体 ${pop.total.households}世帯・${pop.total.population}人`);
    return;
  }
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(data, null, 1) + "\n");
  const nGarbage = units.filter((u) => u.garbage.length > 0).length;
  console.log(`町丁・字 ${units.length}件（${towns.length}町名） 基準日 ${pop.asOf} / ごみ ${garbage.length}区分（町丁目に結び付いたもの ${nGarbage}件、未対応の区分 ${unmatchedGarbage.length}件） / 公園 ${parks.length}件（町丁目判明 ${parks.filter((p) => p.unit).length}） / 避難所 ${shelters.list.length}件（町丁目判明 ${shelters.list.filter((s) => s.unit).length}）`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) main().catch((e) => { console.error(e); process.exit(1); });
