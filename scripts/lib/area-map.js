// まちカルテの周辺地図リンク（2026-12-10 公開）。外部の地理院地図を、2020年国勢調査の統計区域の代表点を中心に開く。
// 代表点は e-Stat 境界データの点で、住所の位置や現在の町丁目境界ではない。地域コード・名称・代表点を全件照合できた町丁目だけリンクし、
// 照合できない町丁目は「地図は確認中」と書いてリンクしない（座標を推測で作らない）
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { escapeHtml } from "../templates.js";

export const MAP_POINTS_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "data", "area-master", "map-points.json");
export const GSI_ZOOM = 16;
export const MAP_BUTTON = "周辺地図を見る（地理院地図・外部サイト）";
export const MAP_NOTE = "地図の中央は、2020年国勢調査の統計区域の代表点です。住所の正確な位置や現在の町丁目境界を示すものではありません。";
export const MAP_SOURCE = "代表点：政府統計の総合窓口(e-Stat)「令和2年国勢調査 町丁・字等別境界データ」を加工して作成。地図は国土地理院の地理院地図（外部サイト）が開きます。";
const MULTI_NOTE = "この町丁目は統計区域が複数に分かれているため、地図の中央は最も広い区域の代表点です。";

export function loadMapPoints(file = MAP_POINTS_FILE) {
  if (!fs.existsSync(file)) return null;
  const d = JSON.parse(fs.readFileSync(file, "utf-8"));
  const byName = new Map();
  for (const u of d.units) {
    if (!(u.lat > 34.7 && u.lat < 35.0 && u.lon > 135.2 && u.lon < 135.5)) throw new Error(`地図の点が宝塚市の範囲外です: ${u.name}`);
    if (!u.keyCodes?.includes(u.pointKeyCode)) throw new Error(`代表点の地域コードが町丁目のコードにありません: ${u.name}`);
    byName.set(u.name, u);
  }
  for (const n of d.pending ?? []) if (byName.has(n)) throw new Error(`保留の町丁目に点があります: ${n}`);
  return { ...d, byName };
}

export const gsiUrl = (p, zoom = GSI_ZOOM) => `https://maps.gsi.go.jp/#${zoom}/${p.lat.toFixed(6)}/${p.lon.toFixed(6)}/`;
const link = (p, text, cls) => `<a class="${cls}" href="${escapeHtml(gsiUrl(p))}" target="_blank" rel="noopener">${text}</a>`;
const notesHtml = (multi) => `<p class="source-note">${escapeHtml(MAP_NOTE)}${multi ? `（※）${escapeHtml(MULTI_NOTE)}` : ""}${escapeHtml(MAP_SOURCE)}</p>`;

// 町名ページ：町丁目ごとのボタン。点の無い町丁目はリンクせず「地図は確認中」
export function townMapLinksHtml(points, town) {
  if (!points) return "";
  let multi = false;
  const items = town.units.map((u) => {
    const p = points.byName.get(u.name);
    if (!p) return `<span class="area-map-link area-map-link--none">${escapeHtml(u.name)}<span class="area-map-link__ext">地図は確認中</span></span>`;
    if (p.parts > 1) multi = true;
    return link(p, `${escapeHtml(u.name)}${p.parts > 1 ? "（※）" : ""}<span class="area-map-link__ext">${escapeHtml(MAP_BUTTON)}</span>`, "area-map-link");
  });
  return `<div class="area-map-links">${items.join("")}</div>
${notesHtml(multi)}`;
}

// ランキング表の「地図」列のセル
export function rankingMapCell(points, unitName) {
  const p = points?.byName.get(unitName);
  return p ? link(p, `周辺地図を見る${p.parts > 1 ? "（※）" : ""}<small>（地理院地図・外部サイト）</small>`, "area-map-mini") : `<span class="area-map-mini--none">地図は確認中</span>`;
}

export const rankingMapNote = (points) => notesHtml([...points.byName.values()].some((p) => p.parts > 1));
