// ガイドのカード・営業カレンダー・ページ冒頭だけの画像（お正月ガイドなど）のテスト
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { guidePage, CATEGORIES } from "../templates.js";
import { validateGuide } from "./guide-schema.js";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const guide = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "guides", "hatsumode-guide.json"), "utf8"));
const render = (g) => guidePage({ ...g, category: CATEGORIES.find((c) => c.key === "kanko") }, "https://takarazuka-today.jp");
const withItem = (item) => ({ sections: [{ id: "a", items: [item] }] });

test("お正月ガイド：カード・カレンダー・メインビジュアルが描かれ、OGPは山門の写真のまま", () => {
  assert.deepEqual(validateGuide(guide).errors, []);
  const html = render(guide);
  assert.ok(html.includes('<div class="guide-hero-photo guide-hero-photo--visual"><img src="/photos/hatsumode-main-2027.webp"'));
  assert.ok(html.includes('content="https://takarazuka-today.jp/photos/nakayamadera-sanmon-dusk-20261226-1200x630.webp"') || html.includes("nakayamadera-sanmon-dusk-20261226-1200x630.webp"));
  for (const kind of ["spot", "highlight", "event", "date"]) assert.ok(html.includes(`class="info-cards info-cards--${kind}"`), kind);
  assert.equal((html.match(/class="guide-calendar"/g) || []).length, 2);
  // 状態は記号と文字の両方で示す（色だけに頼らない）
  assert.ok(html.includes('<span class="cal-mark" aria-hidden="true">×</span><span class="cal-state">休業</span>'));
  assert.ok(html.includes('<span class="cal-mark" aria-hidden="true">？</span><span class="cal-state">公式の掲載なし</span>'));
  for (const f of ["hatsumode-main-2027.webp", "joya-hatsuhinode-2027.webp"]) assert.ok(fs.existsSync(path.join(ROOT, "assets", "photos", f)), f);
});

test("お正月ガイド：除夜の鐘は確認できた範囲だけを書き、初日の出と同じ節にまとめる", () => {
  const joya = guide.sections.find((s) => s.id === "joya");
  assert.ok(joya);
  assert.equal(guide.sections.find((s) => s.id === "hatsuhinode"), undefined);
  assert.ok(guide.quickLinks.links.some((l) => l.href === "#joya"));
  const text = JSON.stringify(joya);
  assert.ok(text.includes("確認できていません"));
  assert.ok(!/開催します|つけます/.test(text));
});

test("お正月ガイド：元日営業は公式で確認できた1店だけを目立たせ、未確認の店舗があると書く", () => {
  const g = guide.sections.find((s) => s.id === "ganjitsu");
  const cards = g.items.find((i) => i.cards).cards;
  assert.equal(cards.kind, "highlight");
  // スーパーはダイエー1店だけ。スーパー以外の店はタグで区別する
  assert.equal(cards.items[0].title, "ダイエー宝塚中山店");
  assert.ok(cards.items.slice(1).every((c) => c.tag.startsWith("スーパー以外")));
  assert.ok(JSON.stringify(g).includes("確認できていない店舗もあり"));
  const cal = guide.sections.find((s) => s.id === "super").items.find((i) => i.calendar).calendar;
  const jan1Open = cal.rows.filter((r) => r.cells[1].s === "open").map((r) => r.name);
  assert.deepEqual(jan1Open, ["ダイエー宝塚中山店"]);
});

test("カードは未知のキー・使えないアイコン・外部の http リンクを受け付けない", () => {
  const ok = { kind: "event", items: [{ icon: "music", tag: "音楽", title: "t", text: "x" }] };
  assert.deepEqual(validateGuide(withItem({ cards: ok })).errors, []);
  assert.ok(validateGuide(withItem({ cards: { ...ok, kind: "big" } })).errors.length > 0);
  assert.ok(validateGuide(withItem({ cards: { kind: "event", items: [{ ...ok.items[0], icon: "none" }] } })).errors.length > 0);
  assert.ok(validateGuide(withItem({ cards: { kind: "event", items: [{ ...ok.items[0], html: "<b>" }] } })).errors.length > 0);
  assert.ok(validateGuide(withItem({ cards: { kind: "event", items: [{ ...ok.items[0], link: { text: "x", href: "http://example.com" } }] } })).errors.length > 0);
  assert.ok(validateGuide(withItem({ cards: { kind: "event", items: [{ ...ok.items[0], link: { text: "x", href: "#nope" } }] } })).errors.length > 0);
  const html = render({ ...guide, sections: [{ id: "a", heading: "h", items: [{ cards: { kind: "event", items: [{ icon: "food", tag: "<i>", title: "a&b", text: "x" }] } }] }] });
  assert.ok(html.includes("&lt;i&gt;") && html.includes("a&amp;b"));
});

test("カレンダーは列数のそろわない行・未知の状態を受け付けない", () => {
  const cal = { caption: "c", nameHeader: "店舗", days: ["1/1", "1/2"], rows: [{ name: "A", cells: [{ s: "open", t: "9-21" }, { s: "closed" }] }] };
  assert.deepEqual(validateGuide(withItem({ calendar: cal })).errors, []);
  assert.ok(validateGuide(withItem({ calendar: { ...cal, rows: [{ name: "A", cells: [{ s: "open" }] }] } })).errors.length > 0);
  assert.ok(validateGuide(withItem({ calendar: { ...cal, rows: [{ name: "A", cells: [{ s: "maybe" }, { s: "open" }] }] } })).errors.length > 0);
  assert.ok(validateGuide({ heroPhoto: { src: "https://example.com/a.webp", alt: "a" }, sections: [] }).errors.length > 0);
});

test("カード・カレンダーのCSSは新しいクラスだけを対象にし、既存の .guide-card（案内カード）を書き換えない", () => {
  const css = fs.readFileSync(path.join(ROOT, "assets", "style.css"), "utf8");
  const start = css.indexOf("/* ガイドのカード（お正月ガイドなど）");
  const end = css.indexOf("/* ===== 「宝塚の実力」", start);
  assert.ok(start > 0 && end > start);
  const block = css.slice(start, end);
  const selectors = [...block.matchAll(/(?:^|\})\s*([^{}@/][^{}]*)\{/g)].map((m) => m[1].trim()).filter(Boolean);
  assert.ok(selectors.length > 20);
  for (const sel of selectors) for (const part of sel.split(",").map((x) => x.trim()).filter((x) => x && !x.startsWith("@"))) {
    assert.match(part, /\.info-card|\.guide-calendar|\.cal-(open|closed|partial|unknown)/, `既存のクラスを直接変えている: ${part}`);
  }
});
