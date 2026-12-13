// お問い合わせフォームとご意見箱の送信処理（functions/api/contact.js）と、ご意見箱ページ・トップの入口のテスト。
// 外部への送信（Turnstile・Resend）は fetch を差し替えて確かめる。実際には送らない。
import test from "node:test";
import assert from "node:assert/strict";
import { onRequestPost, GOIKEN_CATEGORIES as API_GOIKEN } from "../../functions/api/contact.js";
import { contactPage, goikenPage, indexPage, privacyPage, GOIKEN_CATEGORIES, GOIKEN_PATH } from "../templates.js";

const ENV = { TURNSTILE_SECRET_KEY: "s", RESEND_API_KEY: "k", CONTACT_FROM_EMAIL: "from@example.com", CONTACT_NOTIFY_EMAIL: "to@example.com" };

async function post(body, { turnstileOk = true, resendOk = true } = {}) {
  const calls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    if (String(url).includes("turnstile")) return new Response(JSON.stringify({ success: turnstileOk }));
    return new Response("{}", { status: resendOk ? 200 : 500 });
  };
  try {
    const request = new Request("https://example.com/api/contact", { method: "POST", body: JSON.stringify(body) });
    const res = await onRequestPost({ request, env: ENV });
    return { status: res.status, json: await res.json(), calls, mail: calls.find((c) => c.url.includes("resend")) };
  } finally {
    globalThis.fetch = realFetch;
  }
}

const CONTACT = { name: "宝塚 太郎", email: "a@example.com", category: "情報提供", subject: "件名", message: "内容", turnstileToken: "t" };
const GOIKEN = { formType: "goiken", category: "まちカルテへの追加要望", message: "バス停の情報がほしいです", turnstileToken: "t", consent: true };

test("ご意見箱の種類は、送信処理とページで同じ", () => {
  assert.deepEqual(API_GOIKEN, GOIKEN_CATEGORIES);
});

test("お問い合わせ：これまでどおり、お名前・メール・件名・内容が必須で、通常どおり送れる", async () => {
  const ok = await post(CONTACT);
  assert.equal(ok.status, 200);
  const mail = JSON.parse(ok.mail.init.body);
  assert.equal(mail.reply_to, "a@example.com");
  assert.match(mail.subject, /^\[宝塚Today お問い合わせ\] 情報提供：件名$/);
  for (const key of ["name", "email", "subject", "message"]) {
    const res = await post({ ...CONTACT, [key]: "" });
    assert.equal(res.status, 400, key);
    assert.equal(res.calls.length, 0, `${key}：外部へ送らない`);
  }
  assert.equal((await post({ ...CONTACT, email: "not-an-email" })).status, 400);
  assert.equal((await post({ ...CONTACT, category: "まちカルテへの追加要望" })).status, 400, "お問い合わせにご意見箱の種類は使えない");
});

test("ご意見箱：お名前・メール・件名なしで送れ、返信先は付けない", async () => {
  const res = await post(GOIKEN);
  assert.equal(res.status, 200);
  const mail = JSON.parse(res.mail.init.body);
  assert.equal(mail.reply_to, undefined);
  assert.match(mail.subject, /^\[宝塚Today ご意見箱\] まちカルテへの追加要望：（件名なし）$/);
  assert.match(mail.text, /お名前・団体名：（未入力）/);
});

test("ご意見箱：メールを書いた場合は形式を確かめ、返信先にする", async () => {
  assert.equal((await post({ ...GOIKEN, email: "bad" })).status, 400);
  const res = await post({ ...GOIKEN, email: "b@example.com" });
  assert.equal(JSON.parse(res.mail.init.body).reply_to, "b@example.com");
});

test("ご意見箱：内容が空・長すぎる・種類が違う・Turnstileなしは受け付けない", async () => {
  for (const bad of [{ message: "   " }, { message: "あ".repeat(2001) }, { category: "情報提供" }, { turnstileToken: "" }, { name: "あ".repeat(101) }, { consent: false }, { consent: undefined }, { consent: "true" }]) {
    const res = await post({ ...GOIKEN, ...bad });
    assert.equal(res.status, 400, JSON.stringify(bad).slice(0, 30));
    assert.equal(res.calls.length, 0);
  }
});

test("ご意見箱：見えない入力欄に値があればメールを送らない。Turnstile失敗・送信失敗はエラーを返す", async () => {
  const hp = await post({ ...GOIKEN, website: "http://spam.example" });
  assert.equal(hp.status, 200);
  assert.equal(hp.calls.length, 0);
  const ts = await post(GOIKEN, { turnstileOk: false });
  assert.equal(ts.status, 400);
  assert.equal(ts.mail, undefined);
  const fail = await post(GOIKEN, { resendOk: false });
  assert.equal(fail.status, 502);
  assert.match(fail.json.error, /送信に失敗しました/);
});

test("ご意見箱ページ：お名前・メールは任意、内容と種類は必須、投稿はサイトに載せないと説明する", () => {
  const html = goikenPage("https://takarazuka-today.jp", "site-key");
  assert.match(html, /<input type="hidden" name="formType" value="goiken">/);
  assert.match(html, /<textarea name="message" required maxlength="2000"/);
  assert.match(html, /<input type="text" name="name" maxlength="100"/);
  assert.doesNotMatch(html, /name="name"[^>]*required/);
  assert.doesNotMatch(html, /name="email"[^>]*required/);
  assert.match(html, /サイトにそのまま掲載することはありません/);
  for (const c of GOIKEN_CATEGORIES) assert.ok(html.includes(`<option value="${c}">`), c);
  assert.match(goikenPage("https://takarazuka-today.jp", ""), /準備中/);
});

test("お問い合わせページの入力欄は変わらない（必須のまま、ご意見箱の項目は出ない）", () => {
  const html = contactPage("https://takarazuka-today.jp", "site-key");
  for (const n of ["name", "email", "subject"]) assert.match(html, new RegExp(`name="${n}" required`));
  assert.doesNotMatch(html, /name="formType"|name="website"/);
});

test("トップのクイックアクセスは6件のままで、4番目が「ご意見箱」（/goiken）。旧位置の案内枠はない", () => {
  const html = indexPage({ featuredNews: [], todayKey: "2026-12-13", categoryPageKeys: new Set(), publishedArticles: [], ranking: null, weather: null, todayCounts: {}, fieldReportPhoto: null, dateLabel: "", siteUrl: "https://takarazuka-today.jp" });
  const qa = html.slice(html.indexOf('<div class="quick-access">'), html.indexOf("</div>", html.indexOf('<div class="quick-access">')));
  const tiles = [...qa.matchAll(/<a class="qa-tile" href="([^"]+)"><span class="qa-lbl">([^<]+)<\/span><\/a>/g)].map((m) => [m[2], m[1]]);
  assert.deepEqual(tiles, [["くらしガイド", "/#kurashi-guide"], ["市議会", "/category/shigikai"], ["防犯", "/category/bohan"], ["ご意見箱", GOIKEN_PATH], ["フォト", "/photo"], ["武庫川・水位情報", "/livecam"]]);
  assert.doesNotMatch(html, /goiken-panel/);
  assert.match(html, /<a href="\/events\/">/, "メニューのイベントカレンダーは残る");
  assert.match(html, /<a href="\/category\/event">/, "メニューのイベントカテゴリーは残る");
});

test("プライバシーポリシーにご意見箱の節（PMの最終文案）がある", () => {
  assert.match(privacyPage("https://takarazuka-today.jp"), /ご意見箱について/);
  assert.match(privacyPage("https://takarazuka-today.jp"), /本サイト独自の投稿データベースには保存しません。/);
});

test("ご意見箱：件名・名前の改行は空白にし、本文のHTMLタグは取り除いてテキストのメールにする", async () => {
  const res = await post({ ...GOIKEN, subject: "件名\r\nBcc: x@example.com", name: "名前\n2行目", message: "<b>太字</b><script>alert(1)</script>本文" });
  const mail = JSON.parse(res.mail.init.body);
  assert.doesNotMatch(mail.subject, /[\r\n]/);
  assert.match(mail.subject, /件名 Bcc: x@example.com$/);
  assert.match(mail.text, /お名前・団体名：名前 2行目/);
  assert.doesNotMatch(mail.text, /<b>|<script>/);
  assert.equal(mail.html, undefined, "HTMLメールは送らない");
});

test("お問い合わせ：同意の項目を送らなくても、これまでどおり送れる（古い画面からの送信を止めない）", async () => {
  const res = await post(CONTACT);
  assert.equal(res.status, 200);
});

test("ご意見箱のページには広告用のスクリプトを入れない。お問い合わせページは従来どおり", () => {
  assert.doesNotMatch(goikenPage("https://takarazuka-today.jp", "k"), /adsbygoogle/);
  assert.match(contactPage("https://takarazuka-today.jp", "k"), /adsbygoogle/);
});

test("お問い合わせ：件名の改行・制御文字は空白にして、メールの見出しに渡さない（通常の件名は変わらない）", async () => {
  const res = await post({ ...CONTACT, subject: "TEST件名\r\nBcc: x@example.com\u0000" });
  assert.equal(res.status, 200);
  const mail = JSON.parse(res.mail.init.body);
  assert.doesNotMatch(mail.subject, /[\u0000-\u001f\u007f]/);
  assert.equal(mail.subject, "[宝塚Today お問い合わせ] 情報提供：TEST件名 Bcc: x@example.com");
  assert.equal(mail.reply_to, "a@example.com");
  assert.equal(JSON.parse((await post(CONTACT)).mail.init.body).subject, "[宝塚Today お問い合わせ] 情報提供：件名");
});
