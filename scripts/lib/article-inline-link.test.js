// 記事の節の { articleLink } のテスト（Node標準の node:test を使用）
// 実行: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { validateArticle } from "./article-schema.js";
import { articlePage } from "../templates.js";

const SITE = "https://takarazuka-today.jp";
const ARTICLE = {
  slug: "test-inline-link",
  title: "テスト記事",
  summary: "テスト記事の本文です。",
  sourceUrl: "https://www.city.takarazuka.hyogo.jp/",
  sourceName: "宝塚市公式サイト",
  publishedAt: "2026-12-24",
  category: "行政・くらし",
  valueScore: "A",
};
const withItems = (items) => ({ ...ARTICLE, sections: [{ heading: "見出し", paragraphs: ["段落"], items }] });

test("{ articleLink } は公開対象の記事だけを参照できる", () => {
  const publishedSlugs = new Set(["target-article"]);
  assert.deepEqual(validateArticle(withItems([{ articleLink: "target-article" }]), { publishedSlugs }).errors, []);
  assert.ok(validateArticle(withItems([{ articleLink: "missing-article" }]), { publishedSlugs }).errors.length > 0);
  assert.ok(validateArticle(withItems([{ articleLink: "" }])).errors.length > 0);
  assert.ok(validateArticle(withItems([{ articleLink: "target-article", extra: 1 }])).errors.length > 0);
});

test("{ articleLink } は参照先の記事タイトルで内部リンクを出す", () => {
  const bySlug = new Map([["target-article", { slug: "target-article", title: "参照先<記事>" }]]);
  const html = articlePage(withItems([{ articleLink: "target-article" }]), SITE, [], bySlug);
  assert.ok(html.includes('<p class="article-inline-link">詳しい解説：<a href="/articles/target-article">参照先&lt;記事&gt;</a></p>'));
});
