// まちカルテの地図リンク（第1段階・試作）のテスト
import test from "node:test";
import assert from "node:assert/strict";
import { loadMaster } from "./area-master.js";
import { loadMapPoints, gsiUrl, townMapLinksHtml, rankingMapCell } from "./area-map.js";

const master = loadMaster();
const points = loadMapPoints();

test("地図の点：照合済みの277町丁目だけ。名称が一致しない4件は点を持たない（保留）", () => {
  assert.equal(points.units.length, 277);
  assert.deepEqual([...points.pending].sort(), ["売布自由ガ丘", "山手台西4丁目", "大字川面", "切畑字長尾山"].sort());
  for (const n of points.pending) assert.ok(!points.byName.has(n), n);
  const all = new Set(master.towns.flatMap((t) => t.units.map((u) => u.name)));
  for (const u of points.units) assert.ok(all.has(u.name), u.name);
  assert.equal(points.byName.get("逆瀬川1丁目").pointKeyCode, "28214201001");
});

test("リンク：外部サイトと明示し、別タブで開く。中心は統計区域の代表点で住所ではないと書く", () => {
  const town = master.towns.find((t) => t.slug === "sakasegawa");
  const html = townMapLinksHtml(points, town);
  assert.match(html, /href="https:\/\/maps\.gsi\.go\.jp\/#16\/34\.798738\/135\.352021\/" target="_blank" rel="noopener">逆瀬川1丁目<span class="area-map-link__ext">周辺地図を見る（地理院地図・外部サイト）<\/span>/);
  assert.ok(html.includes("地図の中央は、2020年国勢調査の統計区域の代表点です。住所の正確な位置や現在の町丁目境界を示すものではありません。"));
  assert.ok(!html.includes("最も広い区域"), "区域が1つの町では複数区域の注記を出さない");
  const mefu = master.towns.find((t) => t.units.some((u) => u.name === "売布自由ガ丘"));
  assert.match(townMapLinksHtml(points, mefu), /area-map-link--none">売布自由ガ丘<span class="area-map-link__ext">地図は確認中/);
  assert.match(rankingMapCell(points, "梅野町"), />周辺地図を見る<small>（地理院地図・外部サイト）<\/small><\/a>$/);
  assert.equal(rankingMapCell(points, "売布自由ガ丘"), '<span class="area-map-mini--none">地図は確認中</span>');
  assert.equal(townMapLinksHtml(null, mefu), "", "点のデータが無ければ何も出さない");
  assert.equal(gsiUrl({ lat: 34.8, lon: 135.3 }), "https://maps.gsi.go.jp/#16/34.800000/135.300000/");
});

test("複数の区域に分かれる町丁目：代表点がどの区域かを注記し、町全体の確定位置と誤解させない", () => {
  const multi = points.units.filter((u) => u.parts > 1);
  assert.equal(multi.length, 32);
  const town = master.towns.find((t) => t.units.some((u) => u.name === "中筋3丁目"));
  const html = townMapLinksHtml(points, town);
  assert.match(html, />中筋3丁目（※）<span class="area-map-link__ext">/);
  assert.match(html, /統計区域が複数に分かれているため、地図の中央は最も広い区域の代表点です/);
  assert.match(rankingMapCell(points, "中筋3丁目"), /周辺地図を見る（※）/);
});
