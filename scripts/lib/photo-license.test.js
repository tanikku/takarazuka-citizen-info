import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { guidePage, CATEGORIES } from "../templates.js";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");
const guide = (slug) => JSON.parse(read(`data/guides/${slug}.json`).replace(/^\uFEFF/, ""));

// 宝塚市オープンデータの写真は CC BY-NC-ND 4.0（非営利・改変不可）。広告のある当サイトでは使わない（2026-12-25 PM判断）
test("写真の利用条件：宝塚市オープンデータの写真をテンプレート・ガイド・記事で参照せず、build でも公開しない", () => {
  const sources = [read("scripts/templates.js"), read("scripts/build.js"), ...fs.readdirSync(path.join(ROOT, "data", "guides")).map((f) => read(`data/guides/${f}`)), ...fs.readdirSync(path.join(ROOT, "data", "articles")).map((f) => read(`data/articles/${f}`))];
  for (const s of sources) assert.ok(!/\/photos\/0010\d+_/.test(s), "オープンデータの写真への参照が残っている");
  assert.ok(!read("scripts/templates.js").includes("creativecommons.org/licenses/by/4.0"), "フッターの誤った CC BY 4.0 表記");
  assert.ok(!/loadPhotos|PHOTOS_JSON|allPhotos/.test(read("scripts/build.js")), "build が photos.json の写真を公開している");
});

test("写真の利用条件：阪神競馬場の写真（CC BY-SA 3.0）は、クレジットのあるガイド本体だけで使い、OGPにしない", () => {
  const g = guide("hanshin-keibajo-guide");
  assert.equal(g.cardPhotoPageOnly, true);
  const html = guidePage({ ...g, category: CATEGORIES.find((c) => c.key === g.categoryKey) }, "https://takarazuka-today.jp");
  assert.ok(html.includes('src="/photos/hanshin-keibajo.jpg"'));
  assert.ok(html.includes("Cake6") && html.includes("creativecommons.org/licenses/by-sa/3.0"));
  assert.ok(!/<meta property="og:image" content="[^"]*hanshin-keibajo\.jpg"/.test(html));
  assert.ok(!read("scripts/templates.js").includes('photo: "/photos/hanshin-keibajo.jpg"'), "おでかけガイドのカードにクレジットなしで出している");
});
