// 議案採決一覧の議員別表決（gikai-votes）と議案カードの紐づけのテスト（Node標準の node:test を使用）
// 実行: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { gianResultPage } from "../templates.js";

const SITE = "https://takarazuka-today.jp";
const votes = (yes, no) => [
  ...Array.from({ length: yes }, (_, i) => ({ member: `賛成議員${i + 1}`, party: "会派A", vote: "賛成" })),
  ...Array.from({ length: no }, (_, i) => ({ member: `反対議員${i + 1}`, party: "会派B", vote: "反対" })),
];
const record = (billNumber, yes, no, extra = {}) => ({
  billNumber, result: "可決", resultDetail: "賛成多数", voteCounts: { 賛成: yes, 反対: no }, votes: votes(yes, no),
  verified: true, verifiedAt: "2026-11-29", ...extra,
});
const session = (bills) => ({ sessionName: "テスト定例会", sessionTerm: "2026-06-01〜2026-06-25", bills });
const bill = (billNumber, result = "可決") => ({ billNumber, title: `${billNumber}の件名`, result, resultDetail: "賛成多数", decidedAt: "2026-06-25", committee: "－" });

test("表決が1つの議案は、従来どおり賛否数と議員別の結果を1つ出す", () => {
  const index = new Map([["議案第54号|2026-06-25", [record("議案第54号", 11, 9)]]]);
  const html = gianResultPage([session([bill("議案第54号")])], index, SITE);
  assert.ok(html.includes('<p class="gian-count-line">賛成11・反対9</p>'));
  assert.equal((html.match(/<details class="vote-detail">/g) || []).length, 1);
  assert.ok(html.includes("<summary>議員別の表決結果を見る</summary>"));
});

test("修正案と修正部分を除く原案の2表決は、同じ議案カードに区別して並べる", () => {
  const index = new Map([["議案第55号|2026-06-25", [
    record("議案第55号", 12, 10, { voteTarget: "修正案" }),
    record("議案第55号", 12, 10, { voteTarget: "修正部分を除く原案" }),
  ]]]);
  const html = gianResultPage([session([bill("議案第55号", "修正可決")])], index, SITE);
  assert.ok(html.includes("修正可決"), "最終結果の表示は議案データのまま");
  assert.ok(html.includes('<p class="gian-count-line">修正案：賛成12・反対10／修正部分を除く原案：賛成12・反対10</p>'));
  assert.equal((html.match(/<details class="vote-detail">/g) || []).length, 2);
  assert.ok(html.includes("<summary>議員別の表決結果を見る（修正案）</summary>"));
  assert.ok(html.includes("<summary>議員別の表決結果を見る（修正部分を除く原案）</summary>"));
});

test("照合済みの表決記録だけに「公式PDF確認済」を出す", () => {
  const index = new Map([
    ["議案第2号|2026-06-25", [record("議案第2号", 20, 4)]],
    ["議案第5号|2026-06-25", [record("議案第5号", 20, 4, { verified: false, verifiedAt: null })]],
  ]);
  const html = gianResultPage([session([bill("議案第2号"), bill("議案第5号")])], index, SITE);
  assert.equal((html.match(/公式PDF確認済/g) || []).length, 1);
});

test("表決記録のない議案には賛否数も議員別の結果も出さない", () => {
  const html = gianResultPage([session([bill("議案第98号")])], new Map(), SITE);
  assert.ok(!html.includes("gian-count-line"));
  assert.ok(!html.includes("vote-detail"));
});
