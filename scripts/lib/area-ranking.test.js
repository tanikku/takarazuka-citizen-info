// 地域ランキング（数字で見る宝塚市の町丁目）のテスト
// 実行: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { loadMaster, publishedTowns } from "./area-master.js";
import { loadAge, computeRankings, rankBy, rankingBody, topN } from "./area-ranking.js";
import { parseAgeSheet } from "../update-area-age.js";

const master = loadMaster();
const age = loadAge();
const byKey = (r, k) => r.rankings.find((x) => x.key === k);

test("基準日：人口と年齢別人口の基準日・シートが違うときは作らない", () => {
  assert.equal(age.source.asOf, master.sources.population.asOf);
  assert.throws(() => computeRankings(master, { ...age, source: { ...age.source, asOf: "2026-11-30", sheet: "2611" } }), /基準日が違う/);
  assert.throws(() => computeRankings(master, { ...age, source: { ...age.source, sheet: "2611" } }), /基準日が違う/);
  assert.throws(() => computeRankings(master, null), /ありません/);
});

test("年齢別の総数が人口と1件でも違えば止める（推計で合わせない）", () => {
  const units = age.units.map((u, i) => (i === 0 ? { ...u, total: u.total + 1 } : u));
  assert.throws(() => computeRankings(master, { ...age, units }), /一致しません/);
});

test("年齢別の表：見出し・基準日が想定と違えば止める", () => {
  const cells = new Map([["0,2", "宝塚市 町別年齢(5歳階級)人口 (令和8年11月末現在)"]]);
  assert.throws(() => parseAgeSheet([["2610", cells]], "2610", master), /基準日/);
  assert.throws(() => parseAgeSheet([["2611", cells]], "2610", master), /同じ月のシート/);
});

test("対象：秘匿・人口の表にない地区は推計で補わず対象外。6種類それぞれの対象数", () => {
  const r = computeRankings(master);
  assert.equal(r.base, 270);
  assert.equal(r.excluded.length, 11);
  assert.ok(r.excluded.every((x) => /秘匿|行がない/.test(x.reason)));
  assert.deepEqual(r.rankings.map((x) => [x.key, x.list.length]), [["population", 270], ["density", 258], ["perHousehold", 236], ["age0to14", 270], ["age0to14Ratio", 236], ["age65Ratio", 236]]);
  for (const x of r.rankings) for (const e of r.excluded) assert.ok(!x.list.some((y) => y.name === e.name), `${x.key}: ${e.name}`);
});

test("値と計算式：梅野町の人口密度・割合の上位・同順位", () => {
  const r = computeRankings(master);
  const d = byKey(r, "density").list[0];
  assert.deepEqual([d.rank, d.name, d.value, d.population, d.areaHa], [1, "梅野町", 437.2, 2186, 5]);
  assert.ok(!byKey(r, "density").list.some((x) => x.name === "中筋山手6丁目"), "面積0.3haは対象外");
  const k = byKey(r, "age0to14Ratio").list[0];
  assert.deepEqual([k.name, k.value], ["売布自由ガ丘", 40.7]);
  const e = topN(byKey(r, "age65Ratio").list).filter((x) => x.rank === 4);
  assert.deepEqual(e.map((x) => [x.name, x.value]).sort(), [["大字大原野", 50], ["大字玉瀬", 50]]);
  const c = topN(byKey(r, "age0to14").list).filter((x) => x.rank === 5);
  assert.deepEqual(c.map((x) => x.name).sort(), ["武庫山2丁目", "泉町"].sort());
});

test("同順位：表示する桁で同じ値は同じ順位、次は人数分とばす", () => {
  const l = rankBy([{ name: "a", v: 3 }, { name: "b", v: 2.04 }, { name: "c", v: 1.96 }, { name: "d", v: 1 }], (x) => x.v, 1);
  assert.deepEqual(l.map((x) => [x.name, x.rank]), [["a", 1], ["b", 2], ["c", 2], ["d", 4]]);
});

test("ページ：免責の明記、計算式・基準日・対象外の理由、リンクは公開町名だけ", () => {
  const pub = new Set(publishedTowns(master).published.map((t) => t.slug));
  const r = computeRankings(master);
  const html = rankingBody(r, pub);
  assert.match(html, /住みやすさ・子育てのしやすさ・安全性・地域の優劣を表すものではありません/);
  assert.match(html, /※ 梅野町の437\.2人\/haは、市の統計の人口2,186人・面積5haから算出した値です。/);
  assert.match(html, /集計の対象は、人口が公表されている270町丁目です/);
  assert.match(html, /2026年10月31日時点/);
  assert.match(html, /面積（㌶）/);
  assert.match(html, /人口 ÷ 面積（ha）/);
  for (const m of html.matchAll(/<a class="area-town-link" href="\/area\/([^/]+)\/">/g)) assert.ok(pub.has(m[1]), m[1]);
  const unpubTop = r.rankings.flatMap((x) => topN(x.list)).filter((x) => !pub.has(x.slug));
  assert.ok(unpubTop.length > 0);
  for (const x of unpubTop) assert.ok(!html.includes(`href="/area/${x.slug}/"`), x.name);
  assert.equal((html.match(/<section class="guide-section" id="/g) || []).length, 7);
});

test("10位に同じ値が並ぶときは、同順位の町丁目をすべて表示する", () => {
  const items = Array.from({ length: 13 }, (_, i) => ({ name: `町${String(i).padStart(2, "0")}`, v: i < 9 ? 100 - i : 50 }));
  const l = topN(rankBy(items, (x) => x.v, 0));
  assert.equal(l.length, 13);
  assert.ok(l.slice(9).every((x) => x.rank === 10));
});
