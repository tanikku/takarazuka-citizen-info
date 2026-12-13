// まちカルテ「世帯数・人口の推移（各年10月末）」（試作・湯本町のみ）のテスト
import test from "node:test";
import assert from "node:assert/strict";
import { loadHistory, validateHistory, historyChanges, historySummary, populationHistoryHtml } from "./area-history.js";
import { loadMaster, table, townSectionsHtml } from "./area-master.js";

const master = loadMaster();
const history = loadHistory();
const rows = history.towns.yumotocho;
const yumoto = master.towns.find((t) => t.slug === "yumotocho");
const section = (id, iconName, heading, inner) => `<section id="${id}"><h2>${heading}</h2>${inner}</section>`;

// 現在の人口だけを差し替えた町名データ（自動生成データの更新を想定）
function masterAt(asOf, households, population) {
  return {
    ...master,
    sources: { ...master.sources, population: { ...master.sources.population, asOf } },
    towns: master.towns.map((t) => (t.slug === "yumotocho" ? { ...t, units: [{ ...t.units[0], households, population }] } : t)),
  };
}

test("実データ：エラーがなく、2016〜2026年の各年10月末の11年分がそろっている", () => {
  assert.deepEqual(validateHistory(history, master), []);
  assert.deepEqual(rows.map((r) => r.asOf.slice(0, 4)), ["2016", "2017", "2018", "2019", "2020", "2021", "2022", "2023", "2024", "2025", "2026"]);
});

test("原資料（市の各年10月末の表）から転記した値と一致する（世帯・人口・男性・女性）", () => {
  // 原資料のファイル・シートを開いて確かめた値（2026-12-13）
  const expected = {
    2016: [736, 1489, 626, 863], 2017: [898, 1874, 812, 1062], 2018: [946, 2017, 874, 1143], 2019: [1020, 2190, 947, 1243],
    2020: [1030, 2201, 955, 1246], 2021: [1014, 2160, 938, 1222], 2022: [1018, 2157, 947, 1210], 2023: [1025, 2143, 928, 1215],
    2024: [1032, 2148, 934, 1214], 2025: [1028, 2127, 924, 1203], 2026: [1018, 2085, 899, 1186],
  };
  for (const r of rows) {
    assert.deepEqual([r.households, r.population, r.male, r.female], expected[r.asOf.slice(0, 4)], r.asOf);
    assert.equal(r.male + r.female, r.population, `${r.asOf}：男性＋女性＝人口`);
    assert.equal(r.areaHa, 11);
  }
});

test("増減人数・増減率：5年前（2021年）と10年前（2016年）", () => {
  const c = historyChanges(rows);
  assert.deepEqual(c.map((x) => [x.years, x.households, x.population]), [[5, 4, -75], [10, 282, 596]]);
  assert.equal(c[0].householdsLabel, "+4世帯（+0.4%）");
  assert.equal(c[0].populationLabel, "−75人（−3.5%）");
  assert.equal(c[1].householdsLabel, "+282世帯（+38.3%）");
  assert.equal(c[1].populationLabel, "+596人（+40.0%）");
});

test("説明文：2016年1,489人→2026年2,085人（+596人）、最多は2020年の2,201人で、そこから−116人。「連続で減少」とは書かない", () => {
  const s = historySummary(rows);
  assert.equal(s, "人口は、2016年10月末の1,489人から、2026年10月末は2,085人です（10年間で+596人）。この11年間で最も多かったのは2020年10月末の2,201人で、2020年10月末から2026年10月末までは−116人です。");
  assert.doesNotMatch(s, /連続|理由|ため/);
});

test("自動更新との関係：現在の人口が2026年11月末に更新されても、エラーにしない（ビルドを止めない）", () => {
  assert.deepEqual(validateHistory(history, masterAt("2026-11-30", 1023, 2094)), []);
  assert.deepEqual(validateHistory(history, masterAt("2027-10-31", 1000, 2000)), [], "2027年10月末の記録がまだない間も止めない");
});

test("自動更新との関係：基準年月が同じなのに数値が違えば、不整合として検出する", () => {
  assert.ok(validateHistory(history, masterAt("2026-10-31", 1018, 2086)).some((e) => e.includes("一致しません")));
  assert.ok(validateHistory(history, masterAt("2021-10-31", 1018, 2085)).some((e) => e.includes("2021-10-31")), "過去の年と同じ基準年月なら、その年の記録と照合する");
});

test("データの誤りを止める：男性＋女性の不一致、年の抜け・逆順、10月末以外、面積の変化、町名データにない町", () => {
  const bad = (r) => validateHistory({ ...history, towns: { yumotocho: r } }, master);
  assert.ok(bad(rows.map((r, i) => (i === 3 ? { ...r, male: r.male + 1 } : r))).some((e) => e.includes("男性＋女性")));
  assert.ok(bad(rows.filter((_, i) => i !== 4)).some((e) => e.includes("1年ずつ")));
  assert.ok(bad([...rows].reverse()).some((e) => e.includes("1年ずつ")));
  assert.ok(bad(rows.map((r, i) => (i === 0 ? { ...r, asOf: "2016-09-30" } : r))).some((e) => e.includes("10月末")));
  assert.ok(bad(rows.map((r, i) => (i === 0 ? { ...r, areaHa: 10 } : r))).some((e) => e.includes("面積")));
  assert.ok(validateHistory({ ...history, towns: { nosuchtown: rows } }, master).some((e) => e.includes("町名データにない")));
});

test("表示：湯本町だけに出て、人口の表の直後。11年分の3列の表、現在の人口との区別、理由は分からないこと、区域の制約を書く", () => {
  const html = townSectionsHtml(master, yumoto, { section, populationHistoryHtml: populationHistoryHtml(history, yumoto, { section, table, currentAsOf: "2026-11-30" }) });
  assert.ok(html.indexOf('id="population"') < html.indexOf('id="population-history"'));
  assert.ok(html.indexOf('id="population-history"') < html.indexOf('id="garbage"'));
  const part = html.slice(html.indexOf('id="population-history"'), html.indexOf('id="garbage"'));
  assert.equal((part.match(/<tr>/g) ?? []).length, 11 + 2, "11年分＋増減2行");
  assert.match(part, /年（10月末）<\/th>.*世帯数<\/th>.*人口<\/th>/s);
  assert.match(part, /いまの世帯数・人口は、上の「町丁目ごとの世帯数・人口」（2026年11月末時点）/);
  assert.match(part, /理由は、この資料からは分かりません/);
  assert.match(part, /町の区域が同じであることまでは、市の資料で確認できていません/);
  assert.doesNotMatch(part, /連続/);
  const other = master.towns.find((t) => t.slug !== "yumotocho");
  assert.equal(populationHistoryHtml(history, other, { section, table }), "");
  assert.equal(townSectionsHtml(master, other, { section, populationHistoryHtml: "" }), townSectionsHtml(master, other, { section }));
});
