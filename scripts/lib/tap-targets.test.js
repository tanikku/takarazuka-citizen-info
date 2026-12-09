// スマホのパンくず・目次リンクの押せる範囲を広げるCSSの最小限のテスト
// 実行: npm test
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const CSS = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "assets", "style.css"), "utf8");
const lastMobileBlock = CSS.match(/@media \(max-width: 600px\) \{\s*\.breadcrumb a \{[\s\S]*?\n\}/)?.[0] ?? "";
const breadcrumbRule = lastMobileBlock.match(/\.breadcrumb a \{[^}]*\}/)?.[0] ?? "";

test("パンくずは padding と同量の負のマージンで、行の高さを増やさず押せる範囲だけ広げる", () => {
  assert.match(breadcrumbRule, /display: inline-block;/);
  assert.match(breadcrumbRule, /padding: 4px 6px;/);
  assert.match(breadcrumbRule, /margin: -4px -6px;/);
});

test("広げた当たり判定を、区切り文字や次の行の文字に奪われないよう position と z-index を付ける", () => {
  assert.match(breadcrumbRule, /position: relative;/);
  assert.match(breadcrumbRule, /z-index: 1;/);
});

test("目次リンクは行全体を押せるブロックにし（高さ44px以上、2026-12-10）、フォーカスと hover を同じ背景で示す", () => {
  const tocRule = lastMobileBlock.match(/\.toc li a \{[^}]*\}/)?.[0] ?? "";
  assert.match(tocRule, /display: flex;/);
  assert.match(tocRule, /min-height: 44px;/);
  assert.match(tocRule, /overflow-wrap: anywhere;/, "長い見出しでも横にはみ出さない");
  assert.match(lastMobileBlock, /\.toc li a:hover,\s*\.toc li a:focus-visible \{\s*background: var\(--accent-soft\);/);
});

test("この変更はスマホ幅（600px以下）の規則の中だけにある", () => {
  assert.doesNotMatch(CSS.replace(lastMobileBlock, ""), /\.toc li a \{[^}]*min-height: 44px/);
  assert.doesNotMatch(CSS.replace(lastMobileBlock, ""), /\.breadcrumb a \{[^}]*z-index: 1/);
});

test("文中リンク（出典・注記・目次など）だけに色と下線。:where() で詳細度を抑え、全体の a {} は変えない（2026-12-10）", () => {
  assert.match(CSS, /^a \{\s*color: inherit;\s*text-decoration: none;\s*\}/m, "全体の a {} はそのまま");
  const rule = CSS.match(/:where\(([^)]*\([^)]*\)[^)]*|[^)]*)\) a:not\(\[class\]\) \{([^}]*)\}/);
  assert.ok(rule, "文中リンクの規則がある");
  for (const sel of [".article-source", ".source-note", "body:not(.ah-home) .panel-note", ".disclosure-box", ".guide-section p", ".jf-sources", ".toc"]) assert.ok(rule[1].includes(sel), sel);
  assert.match(rule[2], /color: var\(--link\);/);
  assert.match(rule[2], /text-decoration: underline;/);
});

test("ダークモードの赤いカード（.gian-cta-card）は、白文字とのコントラストが4.5以上の背景にする", () => {
  const m = CSS.match(/html\[data-theme="dark"\] \.gian-cta-card \{\s*background: (#[0-9a-f]{6});/i);
  assert.ok(m);
  const lum = (hex) => { const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  assert.ok((1.05) / (lum(m[1]) + 0.05) >= 4.5);
});
