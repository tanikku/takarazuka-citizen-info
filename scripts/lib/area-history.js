// まちカルテの「世帯数・人口の推移（各年10月末）」（試作）。data/area-history/population.json の町だけに出す。
// 値は市の住民基本台帳人口（町丁・字別）の各年10月末の表から転記した「確定した記録」。増減・増減率・最多の年は描画時に計算する。
// 現在の人口（data/area-master/takarazuka.json、毎月更新）とは別に持つ。基準年月が同じときだけ数値の一致を確かめ、
// 基準年月が違うのは正常（例：現在の人口が11月末に更新された）として扱う。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { escapeHtml } from "../templates.js";

export const HISTORY_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "data", "area-history", "population.json");

export function loadHistory(file = HISTORY_FILE) {
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : { towns: {} };
}

const isCount = (v) => Number.isInteger(v) && v > 0;
const isOctoberEnd = (v) => typeof v === "string" && /^\d{4}-10-31$/.test(v);

// 町の現在の値（自動生成データ）。非公表・統計に行のない町丁目があれば null
function currentTotals(town) {
  if (town.units.some((u) => !u.inPopulationTable || u.suppressed)) return null;
  return {
    households: town.units.reduce((s, u) => s + u.households, 0),
    population: town.units.reduce((s, u) => s + u.population, 0),
  };
}

export function validateHistory(history, master) {
  const errors = [];
  const towns = new Map(master.towns.map((t) => [t.slug, t]));
  const currentAsOf = master.sources.population.asOf;
  for (const [slug, rows] of Object.entries(history.towns ?? {})) {
    const town = towns.get(slug);
    if (!town) { errors.push(`${slug}: 町名データにない町です`); continue; }
    if (!Array.isArray(rows) || rows.length < 2) { errors.push(`${slug}: 2時点以上が必要です`); continue; }
    rows.forEach((r, i) => {
      const at = `${slug}[${i}]`;
      if (!isOctoberEnd(r.asOf)) errors.push(`${at}: asOf は各年10月末（YYYY-10-31）にしてください`);
      if (![r.households, r.population, r.male, r.female].every(isCount)) errors.push(`${at}: 世帯数・人口・男性・女性が不正です`);
      else if (r.male + r.female !== r.population) errors.push(`${at}: 男性＋女性（${r.male + r.female}）が人口（${r.population}）と一致しません`);
      if (typeof r.file !== "string" || !r.file.startsWith("https://") || typeof r.fileName !== "string" || typeof r.sheet !== "string" || !history.pages?.[r.page]) errors.push(`${at}: 出典（file・fileName・sheet・page）が必要です`);
      if (i > 0 && Number(r.asOf.slice(0, 4)) !== Number(rows[i - 1].asOf.slice(0, 4)) + 1) errors.push(`${slug}: 年は1年ずつ古い順に並べてください（${rows[i - 1].asOf} の次が ${r.asOf}）`);
    });
    // 面積の値が変わっていれば、区域が変わった可能性があるため比較を止める
    if (rows.some((r) => r.areaHa !== rows[0].areaHa)) errors.push(`${slug}: 面積の値が時点によって違います（区域の変更を確認してください）`);
    // 現在の人口と基準年月が同じ記録があるときだけ、数値の一致を確かめる（違う年月なら照合しない＝正常）
    const same = rows.find((r) => r.asOf === currentAsOf);
    const now = currentTotals(town);
    if (same && now && (same.households !== now.households || same.population !== now.population)) {
      errors.push(`${slug}: ${currentAsOf} の記録（世帯${same.households}・人口${same.population}）が町名データ（世帯${now.households}・人口${now.population}）と一致しません`);
    }
  }
  return errors;
}

const fmt = (n) => n.toLocaleString("ja-JP");
const signed = (n, unit) => (n > 0 ? `+${fmt(n)}${unit}` : n < 0 ? `−${fmt(-n)}${unit}` : `±0${unit}`);
const pct = (from, to) => {
  const v = Math.round(((to - from) / from) * 1000) / 10;
  return v > 0 ? `+${v.toFixed(1)}%` : v < 0 ? `−${(-v).toFixed(1)}%` : "±0.0%";
};
const yearOf = (r) => Number(r.asOf.slice(0, 4));
const jpDay = (d) => d.replace(/^(\d{4})-(\d{2})-(\d{2})$/, (_, y, m, dd) => `${Number(y)}年${Number(m)}月${Number(dd)}日`);
const jpMonth = (d) => `${Number(d.slice(0, 4))}年${Number(d.slice(5, 7))}月末`;

// 最新の記録と、5年前・10年前の記録との増減（記録にない年は出さない）
export function historyChanges(rows, spans = [5, 10]) {
  const last = rows[rows.length - 1];
  return spans
    .map((years) => rows.find((r) => yearOf(r) === yearOf(last) - years) && { years, from: rows.find((r) => yearOf(r) === yearOf(last) - years) })
    .filter(Boolean)
    .map(({ years, from }) => ({
      years,
      from: from.asOf,
      households: last.households - from.households,
      population: last.population - from.population,
      householdsLabel: `${signed(last.households - from.households, "世帯")}（${pct(from.households, last.households)}）`,
      populationLabel: `${signed(last.population - from.population, "人")}（${pct(from.population, last.population)}）`,
    }));
}

// 読者向けの短い説明。数字だけを述べ、増減の理由には触れない
export function historySummary(rows) {
  const first = rows[0];
  const last = rows[rows.length - 1];
  const peak = rows.reduce((a, b) => (b.population > a.population ? b : a));
  const peakIsUnique = rows.filter((r) => r.population === peak.population).length === 1;
  const parts = [`人口は、${yearOf(first)}年10月末の${fmt(first.population)}人から、${yearOf(last)}年10月末は${fmt(last.population)}人です（${yearOf(last) - yearOf(first)}年間で${signed(last.population - first.population, "人")}）。`];
  if (peakIsUnique && peak !== first && peak !== last) {
    parts.push(`この${rows.length}年間で最も多かったのは${yearOf(peak)}年10月末の${fmt(peak.population)}人で、${yearOf(peak)}年10月末から${yearOf(last)}年10月末までは${signed(last.population - peak.population, "人")}です。`);
  }
  return parts.join("");
}

// 表の部品は area-master.js の table を受け取って使う（見た目をそろえる）。currentAsOf は現在の人口の基準日
export function populationHistoryHtml(history, town, { section, table, currentAsOf = "" }) {
  const rows = history.towns?.[town.slug];
  if (!Array.isArray(rows) || rows.length < 2) return "";
  const changes = historyChanges(rows);
  const last = rows[rows.length - 1];
  const pages = [...new Set(rows.map((r) => r.page))];
  const sameArea = rows.every((r) => r.areaHa === rows[0].areaHa);
  return section(
    "population-history",
    "building",
    "世帯数・人口の推移（各年10月末）",
    `<p>${escapeHtml(historySummary(rows))}</p>
${table(["年（10月末）", "世帯数", "人口"], rows.map((r) => [`${yearOf(r)}年`, fmt(r.households), fmt(r.population)]))}
${changes.length ? table(["比べた期間", "世帯数の増減", "人口の増減"], changes.map((c) => [`${c.years}年前（${yearOf({ asOf: c.from })}年）→${yearOf(last)}年`, c.householdsLabel, c.populationLabel])) : ""}
<ul>
<li>この表は、毎年10月末時点の記録です。${currentAsOf ? `いまの世帯数・人口は、上の「町丁目ごとの世帯数・人口」（${escapeHtml(jpMonth(currentAsOf))}時点）をご覧ください。` : ""}</li>
<li>増減は「比べた年の10月末」と「${yearOf(last)}年10月末」の差です。増減率は、その差を比べた年の値で割り、小数第2位を四捨五入しました（宝塚Todayの計算）。</li>
<li>増えた・減った理由は、この資料からは分かりません。</li>
<li>${sameArea ? `面積の値は、${rows.length}年間とも${escapeHtml(String(rows[0].areaHa))}haで同じです。ただし、町の区域が同じであることまでは、市の資料で確認できていません（` : "面積の値が年によって違います（"}<a href="${escapeHtml(history.areaNote.url)}" target="_blank" rel="noopener">${escapeHtml(history.areaNote.name)}</a>に、この期間の${escapeHtml(town.town)}の町名・区域の変更の記載は見当たりませんでした。${escapeHtml(jpDay(history.areaNote.checkedAt))}確認）。</li>
</ul>
<p class="source-note">出典：${pages.map((key) => `<a href="${escapeHtml(history.pages[key].url)}" target="_blank" rel="noopener">${escapeHtml(history.pages[key].name)}</a>（${rows.filter((r) => r.page === key).map((r) => `${yearOf(r)}年`).join("・")}の10月末の表）`).join("、")}。いずれも住民基本台帳の人口で、外国人住民を含みます（${escapeHtml(jpDay(history.checkedAt))}確認）</p>`,
  );
}
