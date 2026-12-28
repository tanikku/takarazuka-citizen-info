// ガイドの会話（まどか・たからワンの吹き出し。宝塚クイズなど）のテスト
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { guidePage, CATEGORIES } from "../templates.js";
import { validateGuide } from "./guide-schema.js";
import { BLOCK_POSES } from "./series-blocks.js";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const guide = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "guides", "school-lunch-guide.json"), "utf8"));

test("ポーズの画像は公式素材のファイルが実在する（考えるたからワンを含む）", () => {
  for (const p of Object.values(BLOCK_POSES)) assert.ok(fs.existsSync(path.join(ROOT, "assets", "characters", "poses", p.file)), p.file);
  assert.ok(BLOCK_POSES["wan-think"]);
});

test("宝塚クイズ：まどかが出題し、たからワンが考え、まどかが正解と理由を解説する", () => {
  assert.deepEqual(validateGuide(guide).errors, []);
  const quiz = guide.sections.find((s) => s.id === "quiz");
  assert.equal(quiz.heading, "まどかとたからワンの宝塚クイズ 第1回");
  const talk = quiz.items.find((i) => i.talk).talk;
  assert.deepEqual(talk.map((b) => `${b.who}:${b.pose}`).slice(0, 3), ["madoka:madoka-guide", "wan:wan-think", "madoka:madoka-point"]);
  assert.ok(talk[2].text.includes("正解は② 30円"));
  const html = guidePage({ ...guide, category: CATEGORIES.find((c) => c.key === guide.categoryKey) }, "https://takarazuka-today.jp");
  assert.ok(html.includes('<div class="guide-talk">'));
  assert.ok(html.includes('src="/characters/poses/takara-wan-think.webp"'));
  assert.equal((html.match(/class="jf-say jf-say--/g) || []).length, 4);
});

test("会話の項目は say の吹き出しだけを受け付ける", () => {
  const bad = { sections: [{ id: "a", items: [{ talk: [{ t: "p", text: "x" }] }] }] };
  assert.ok(validateGuide(bad).errors.length > 0);
  const badPose = { sections: [{ id: "a", items: [{ talk: [{ t: "say", who: "wan", pose: "none", text: "x" }] }] }] };
  assert.ok(validateGuide(badPose).errors.length > 0);
});
