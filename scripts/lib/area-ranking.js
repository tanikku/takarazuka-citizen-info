// 地域ランキング（町丁目別）。町丁目マスタ（人口・世帯数・面積）と年齢別人口（data/area-master/age.json）から、6種類の順位を作る。
// 住みやすさ・安全性・優劣を表すものではない。非公表（市の秘匿）の地区は推計で補わない。人口と年齢別の基準日が違うときは作らない
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { escapeHtml } from "../templates.js";

export const AGE_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "data", "area-master", "age.json");
export const RANKING_PATH = "/area/ranking/";
export const DEFAULT_RULES = { minPopulation: 300, minAreaHa: 1 };
export const TOP_N = 10;

export function loadAge(file = AGE_FILE) {
  if (!fs.existsSync(file)) return null;
  return JSON.parse(fs.readFileSync(file, "utf-8"));
}

// 表示する桁で丸めた値で順位を付ける。同じ値は同じ順位（1, 2, 2, 4…）。同じ値の中は町丁目名の順
export function rankBy(items, value, digits) {
  const rows = items
    .map((x) => ({ ...x, value: Number(value(x).toFixed(digits)) }))
    .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name, "ja"));
  let prev = null, r = 0;
  return rows.map((x, i) => {
    if (x.value !== prev) { r = i + 1; prev = x.value; }
    return { ...x, rank: r };
  });
}

export function computeRankings(master, age = loadAge(), rules = DEFAULT_RULES) {
  const pop = master.sources.population;
  if (!age) throw new Error("年齢別人口（data/area-master/age.json）がありません");
  if (age.source.asOf !== pop.asOf || age.source.sheet !== pop.sheet) {
    throw new Error(`人口（${pop.asOf}・シート${pop.sheet}）と年齢別人口（${age.source.asOf}・シート${age.source.sheet}）の基準日が違うため、ランキングを作りません`);
  }
  const ageBy = new Map(age.units.map((a) => [a.name, a]));
  const base = [], excluded = [];
  for (const t of master.towns) {
    for (const u of t.units) {
      if (!u.inPopulationTable) { excluded.push({ name: u.name, reason: "市の人口の表に行がない" }); continue; }
      if (typeof u.population !== "number") { excluded.push({ name: u.name, reason: "市が人数を公表していない（秘匿）" }); continue; }
      const a = ageBy.get(u.name);
      if (!a || a.total !== u.population) throw new Error(`年齢別の総数が人口と一致しません: ${u.name}（人口 ${u.population}、年齢別 ${a?.total ?? "なし"}）`);
      base.push({ name: u.name, slug: t.slug, population: u.population, households: u.households, areaHa: u.areaHa, age0to14: a.age0to14, age65plus: a.age65plus });
    }
  }
  const { minPopulation: P, minAreaHa: H } = rules;
  const big = (x) => x.population >= P;
  const defs = [
    { key: "population", label: "人口が多い町丁目", unit: "人", digits: 0, formula: "人口", target: "人口が公表されている町丁目", filter: () => true, value: (x) => x.population },
    { key: "density", label: "人口密度が高い町丁目", unit: "人/ha", digits: 1, formula: "人口 ÷ 面積（ha）", target: `面積が${H}ha以上の町丁目（面積は市の表の「面積（㌶）」。空欄・${H}ha未満は対象外）`, filter: (x) => typeof x.areaHa === "number" && x.areaHa >= H, value: (x) => x.population / x.areaHa },
    { key: "perHousehold", label: "1世帯あたりの人数が多い町丁目", unit: "人", digits: 2, formula: "人口 ÷ 世帯数", target: `人口${P}人以上の町丁目`, filter: (x) => big(x) && x.households > 0, value: (x) => x.population / x.households },
    { key: "age0to14", label: "0〜14歳の人口が多い町丁目", unit: "人", digits: 0, formula: "0〜4歳＋5〜9歳＋10〜14歳", target: "年齢別の人口が公表されている町丁目", filter: (x) => x.age0to14 !== null, value: (x) => x.age0to14 },
    { key: "age0to14Ratio", label: "0〜14歳の割合が高い町丁目", unit: "%", digits: 1, formula: "0〜14歳の人口 ÷ 人口（総数）× 100", target: `人口${P}人以上の町丁目`, filter: (x) => big(x) && x.age0to14 !== null, value: (x) => (x.age0to14 / x.population) * 100 },
    { key: "age65Ratio", label: "65歳以上の割合が高い町丁目", unit: "%", digits: 1, formula: "65歳以上の人口 ÷ 人口（総数）× 100", target: `人口${P}人以上の町丁目`, filter: (x) => big(x) && x.age65plus !== null, value: (x) => (x.age65plus / x.population) * 100 },
  ];
  const rankings = defs.map((d) => ({ key: d.key, label: d.label, unit: d.unit, digits: d.digits, formula: d.formula, target: d.target, list: rankBy(base.filter(d.filter), d.value, d.digits) }));
  return { asOf: pop.asOf, sheet: pop.sheet, rules, base: base.length, excluded, rankings, sources: { population: pop, age: age.source } };
}

export const topN = (list, n = TOP_N) => list.filter((x) => x.rank <= n);

const jpDate = (ymd) => { const [y, m, d] = ymd.split("-").map(Number); return `${y}年${m}月${d}日`; };
const fmt = (v, digits) => v.toLocaleString("ja-JP", { minimumFractionDigits: digits, maximumFractionDigits: digits });
const cell = (tag, v, right = false) => `<${tag} style="padding:0.5rem;text-align:${right ? "right" : "left"};border-bottom:1px solid var(--border);">${v}</${tag}>`;
const ext = (url, text) => `<a href="${escapeHtml(url)}" target="_blank" rel="noopener">${escapeHtml(text)}</a>`;

// 本文。リンクは公開している町名のページにだけ付ける
// mapCell：地図の列（第1段階の試作）。渡さなければ列を出さない
export function rankingBody(result, publishedSlugs, mapCell = null) {
  const asOf = jpDate(result.asOf);
  const name = (x) => (publishedSlugs.has(x.slug) ? `<a class="area-town-link" href="/area/${escapeHtml(x.slug)}/">${escapeHtml(x.name)}<span class="area-town-arrow" aria-hidden="true">›</span></a>` : escapeHtml(x.name));
  // 人口密度の1位は、元の人口と面積を添える（統計の値から計算したことだけを書き、理由の推測はしない）
  const densityNote = (r) => {
    if (r.key !== "density" || !r.list.length) return "";
    const top = r.list.filter((x) => x.rank === 1);
    return `<p class="source-note">※ ${top.map((x) => `${escapeHtml(x.name)}の${fmt(x.value, r.digits)}人/haは、市の統計の人口${fmt(x.population, 0)}人・面積${fmt(x.areaHa, 1).replace(/\.0$/, "")}haから算出した値です`).join("。")}。</p>`;
  };
  const sections = result.rankings.map((r) => `<section class="guide-section" id="${r.key}">
<h2>${escapeHtml(r.label)}（上位${TOP_N}位）</h2>
<p class="source-note">計算式：${escapeHtml(r.formula)}。対象：${escapeHtml(r.target)}（${r.list.length}町丁目）。</p>
<div class="table-scroll"><table class="data-table" style="width:100%;border-collapse:collapse;font-size:0.9rem;">
<thead><tr style="background:var(--bg);">${cell("th", "順位")}${cell("th", "町丁目")}${cell("th", r.unit === "%" ? "割合" : r.unit === "人/ha" ? "人口密度" : "人数", true)}${mapCell ? cell("th", "地図") : ""}</tr></thead>
<tbody>
${topN(r.list).map((x) => `<tr>${cell("td", `${x.rank}位`)}${cell("td", name(x))}${cell("td", `<span style="white-space:nowrap;">${fmt(x.value, r.digits)}${escapeHtml(r.unit)}</span>`, true)}${mapCell ? cell("td", mapCell(x.name)) : ""}</tr>`).join("\n")}
</tbody></table></div>
${densityNote(r)}</section>`);
  const ex = result.excluded;
  return `<p class="lead">宝塚市の町丁目ごとの人口・人口密度・1世帯あたりの人数・年齢別の人口を、多い順・高い順に並べました（${escapeHtml(asOf)}時点）。集計の対象は、人口が公表されている${result.base}町丁目です。</p>
<div class="note-box"><strong>このランキングは、住みやすさ・子育てのしやすさ・安全性・地域の優劣を表すものではありません。</strong>市の公開統計の数字を、多い順・高い順に並べたものです。</div>
${sections.join("\n")}
<section class="guide-section" id="method">
<h2>集計の方法</h2>
<ul>
<li>基準日：人口・世帯数・面積、年齢別の人口とも${escapeHtml(asOf)}時点（住民基本台帳）。2つの表の基準日が違うときは、ランキングを作りません。</li>
<li>集計の単位は町丁目です（町名ではまとめていません）。リンクのある町丁目は、その町名のまちカルテに移動します。</li>
<li>人口密度の面積は、市の表の「面積（㌶）」の値です（1ha＝100m×100m）。面積の小さい町丁目は少しの人数の差で値が大きく変わるため、${result.rules.minAreaHa}ha未満は対象外にしています。</li>
<li>割合・1世帯あたりの人数の分母は、その町丁目の人口（総数）・世帯数です。人数の少ない地区は値が大きく振れるため、人口${result.rules.minPopulation}人以上の町丁目だけを対象にしています。</li>
<li>0〜14歳は「0〜4歳」「5〜9歳」「10〜14歳」の合計、65歳以上は市の表の「再掲65以上」の値です。</li>
<li>値は表示している桁（人口密度・割合は小数第1位、1世帯あたりの人数は小数第2位）で四捨五入し、同じ値になる町丁目は同じ順位にしています。そのため、${TOP_N}位までに${TOP_N}より多くの町丁目が並ぶことがあります。</li>
<li>対象外（${ex.length}地区）：市が人数を公表していない地区（秘匿）と、市の人口の表に行がない丁目は、推計で補わずに対象外にしています（${escapeHtml(ex.map((x) => x.name).join("・"))}）。</li>
</ul>
</section>
<p class="source-note">出典：${ext(result.sources.population.pageUrl, "宝塚市「町丁・字別人口」「町丁・字別年齢（5歳階級）別人口」（住民基本台帳）")}（${escapeHtml(asOf)}時点）。宝塚Todayが集計。</p>`;
}
