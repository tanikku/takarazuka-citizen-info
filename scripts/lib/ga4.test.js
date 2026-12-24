// Google Analytics 4 のタグと、外部送信のためのURL処理のテスト（Node標準の node:test を使用）
// 実行: npm test
// 個人情報を模した値はすべて架空のもので、外部へは送らない（関数を直接呼ぶだけ）
import test from "node:test";
import assert from "node:assert/strict";
import { layout, privacyPage, notFoundPage, GA4_MEASUREMENT_ID, GA4_PRODUCTION_HOST } from "../templates.js";
import { loadGa4Policy, GA4_UTM_ALLOWLIST } from "./ga4-policy.js";

const S = "https://takarazuka-today.jp";
const { tdGaLocation, tdGaReferrer, tdBarUrl, tdHashId } = loadGa4Policy();
const FAKE_NAME = encodeURIComponent("宝塚太郎");
const FAKE_TEL = "090-0000-0000";
const FAKE_MAIL = encodeURIComponent("taro.test@example.com");
const page = (opts = {}) => layout({ title: "t", description: "d", bodyHtml: "<p>x</p>", canonicalUrl: `${S}/x`, ...opts });

test("GA4に送るURL：通常の記事はパスだけ", () => {
  assert.equal(tdGaLocation(`${S}/articles/a`, "default"), `${S}/articles/a`);
  assert.equal(tdGaLocation(`${S}/`, "default"), `${S}/`);
});

test("GA4に送るURL：検索語・氏名・電話番号・メールアドレスを模した値と「#」以降は送らない", () => {
  const urls = [
    `${S}/search?q=${FAKE_NAME}%20${FAKE_TEL}`,
    `${S}/articles/a?email=${FAKE_MAIL}&name=${FAKE_NAME}&tel=${FAKE_TEL}#${FAKE_MAIL}`,
    `${S}/articles/a?${FAKE_MAIL}`,
  ];
  for (const u of urls) {
    for (const mode of ["default", "search"]) {
      const out = tdGaLocation(u, mode);
      assert.equal(out.includes("?"), false, out);
      assert.equal(out.includes("#"), false, out);
      assert.doesNotMatch(decodeURIComponent(out), /宝塚太郎|090|example\.com/);
    }
  }
});

test("GA4に送るURL：UTMは決めた値と完全一致するものだけ残し、自由な値は送らない", () => {
  assert.equal(
    tdGaLocation(`${S}/articles/a?utm_source=x&utm_medium=social&utm_campaign=sns`, "default"),
    `${S}/articles/a?utm_source=x&utm_medium=social&utm_campaign=sns`
  );
  for (const bad of [
    `utm_source=${FAKE_MAIL}`,
    `utm_campaign=${FAKE_NAME}`,
    `utm_source=X`, // 大文字・表記ゆれも送らない
    `utm_source=x%20`,
    `utm_content=${FAKE_TEL}`,
    `utm_term=${FAKE_NAME}`,
    `utm_id=1`,
  ]) {
    assert.equal(tdGaLocation(`${S}/articles/a?${bad}`, "default"), `${S}/articles/a`, bad);
  }
  // 許可リストはSNS計測用の短い固定値だけ
  for (const values of Object.values(GA4_UTM_ALLOWLIST)) for (const v of values) assert.match(v, /^[a-z]+$/);
});

test("GA4に送るURL：404ページは入力されたパスを送らず、固定の /404", () => {
  assert.equal(tdGaLocation(`${S}/${FAKE_NAME}/${FAKE_TEL}?q=${FAKE_MAIL}`, "notfound"), `${S}/404`);
});

test("参照元：サイト内はパスだけ、外部はドメインだけ、無ければ空", () => {
  const h = GA4_PRODUCTION_HOST;
  assert.equal(tdGaReferrer(`${S}/search?q=${FAKE_NAME}#x`, h), `${S}/search`);
  assert.equal(tdGaReferrer(`${S}/articles/a?utm_source=x`, h), `${S}/articles/a`);
  assert.equal(tdGaReferrer(`https://www.google.com/search?q=${FAKE_NAME}`, h), "https://www.google.com/");
  assert.equal(tdGaReferrer(`https://l.facebook.com/l.php?u=${FAKE_MAIL}&h=abc`, h), "https://l.facebook.com/");
  assert.equal(tdGaReferrer("", h), "");
});

test("アドレスバー：検索ページと404以外は、クエリと「#」をいったん消す", () => {
  assert.equal(tdBarUrl(`${S}/articles/a?email=${FAKE_MAIL}#susumi`, "default"), `${S}/articles/a`);
  assert.equal(tdBarUrl(`${S}/articles/a?utm_source=x`, "default"), `${S}/articles/a`);
  assert.equal(tdBarUrl(`${S}/articles/a#susumi`, "default"), `${S}/articles/a`);
  assert.equal(tdBarUrl(`${S}/articles/a#tel-09000000000`, "default"), `${S}/articles/a`);
  assert.equal(tdBarUrl(`${S}/articles/a`, "default"), null); // 変更不要
  assert.equal(tdBarUrl(`${S}/search?q=${FAKE_NAME}`, "search"), null);
  assert.equal(tdBarUrl(`${S}/${FAKE_NAME}?x=1`, "notfound"), null);
  // パスが「//」で始まっても、同じサイトの絶対URLで書き換える（replaceState が別ドメインと解釈しない）
  const odd = tdBarUrl(`${S}//articles/a?email=${FAKE_MAIL}`, "default");
  assert.ok(odd.startsWith(`${S}/`), odd);
  assert.doesNotMatch(odd, /email|example/);
});

test("「#」を戻す候補は見出しIDの形だけ。戻すのはページにその id が実在するときだけ", () => {
  assert.equal(tdHashId(`${S}/articles/a#susumi`, "default"), "susumi");
  assert.equal(tdHashId(`${S}/area/ranking/#perHousehold`, "default"), "perHousehold");
  for (const bad of [`#${FAKE_MAIL}`, `#${FAKE_NAME}`, "#090-0000-0000", "#", ""]) {
    assert.equal(tdHashId(`${S}/articles/a${bad}`, "default"), "", bad);
  }
  assert.equal(tdHashId(`${S}/search#a`, "search"), "");
  // 形が合う任意の文字列（例：tel-…）は候補になるが、実在する id のときだけ戻す処理になっていること
  assert.equal(tdHashId(`${S}/articles/a#tel-09000000000`, "default"), "tel-09000000000");
  assert.match(page(), /try\{var el=document\.getElementById\(hid\);if\(el\)\{history\.replaceState\(history\.state,"",location\.origin\+location\.pathname\+location\.search\+"#"\+hid\);el\.scrollIntoView\(\);\}\}catch\(e\)\{\}/);
});

test("不正な形の参照元・URLは例外になり、インラインスクリプト側で捕まえて計測しない", () => {
  assert.throws(() => tdGaReferrer("not a url", GA4_PRODUCTION_HOST));
  assert.throws(() => tdGaLocation("::::", "default"));
  const html = page();
  assert.match(html, /try\{loc=tdGaLocation\(href,mode\);ref=tdGaReferrer\(document\.referrer,h\);\}catch\(e\)\{return;\}/);
  assert.match(html, /try\{var bar=tdBarUrl\(href,mode\),hid=tdHashId\(href,mode\);.*?\}catch\(e\)\{\}/);
});

test("共通レイアウトに GA4 のタグが1回だけ入り、GTMは使わない", () => {
  const html = page();
  assert.equal(html.split(`gtag/js?id="+id`).length - 1, 1);
  assert.equal(html.split(`var id="${GA4_MEASUREMENT_ID}"`).length - 1, 1);
  assert.equal(html.split('gtag("config"').length - 1, 1);
  assert.doesNotMatch(html, /GTM-|googletagmanager\.com\/gtm\.js/);
  assert.ok(html.indexOf("gtag/js") < html.indexOf("</head>"));
});

test("アドレスバーのクエリを消す処理は、AdSenseのスクリプトより前にある", () => {
  // 広告対象のページ（AdSenseのスクリプトを必ず出力する条件）で確かめる。出力されなければテスト失敗にする
  const html = privacyPage(S);
  assert.ok(html.includes("adsbygoogle.js"), "AdSenseのスクリプトが出力されていない（ad-config.json を確認）");
  assert.ok(html.indexOf("tdBarUrl") < html.indexOf("adsbygoogle.js"));
});

test("本番のドメイン以外では GA4 を読み込まない・プライバシーの設定・config に引数を渡さない", () => {
  const html = page();
  assert.equal(GA4_PRODUCTION_HOST, "takarazuka-today.jp");
  assert.match(html, /if\(h!=="takarazuka-today\.jp"\)return;/);
  assert.match(html, /gtag\("set","allow_google_signals",false\)/);
  assert.match(html, /gtag\("set","allow_ad_personalization_signals",false\)/);
  assert.match(html, /gtag\("set","page_location",loc\)/);
  assert.match(html, /gtag\("config",id\);/);
  assert.doesNotMatch(html, /send_page_view|gtag\("event","page_view"/);
});

test("検索ページと404ページは移動先に参照元を渡さない。通常のページには付けない", () => {
  assert.match(page({ analyticsPage: "search" }), /<meta name="referrer" content="no-referrer">/);
  assert.match(page({ analyticsPage: "search" }), /var mode="search"/);
  const nf = notFoundPage(S);
  assert.match(nf, /<meta name="referrer" content="no-referrer">/);
  assert.match(nf, /var mode="notfound"/);
  assert.doesNotMatch(page(), /name="referrer"/);
  // 404ページは入力されたパスを送らないよう、Cloudflare Web Analyticsのビーコンも出さない
  assert.doesNotMatch(nf, /cloudflareinsights/);
  assert.match(page(), /cloudflareinsights/);
  assert.match(page({ analyticsPage: "search" }), /cloudflareinsights/);
  assert.match(page(), /var mode="default"/);
});

test("プライバシーポリシー：GA4のオプトアウトとCookieの制御を分け、外部送信の一覧を載せる", () => {
  const html = privacyPage(S);
  assert.match(html, /tools\.google\.com\/dlpage\/gaoptout/);
  assert.match(html, /それだけでGoogle Analyticsへの通信が止まるとは限りません/);
  assert.match(html, /本サイトが決めた値と完全に一致するもの/);
  assert.match(html, /外部に送信される情報の一覧/);
  for (const name of ["<strong>Google Analytics</strong>（送信先：Google LLC）", "<strong>Google AdSense</strong>（送信先：Google LLC）", "<strong>Cloudflare Web Analytics</strong>（送信先：Cloudflare, Inc.）", "<strong>Cloudflare Turnstile</strong>（送信先：Cloudflare, Inc.）", "<strong>OpenStreetMap</strong>（送信先：OpenStreetMap Foundation）"]) {
    assert.ok(html.includes(name), name);
  }
  assert.match(html, /広告ユニットは設置しておらず、広告は表示されていません/);
  assert.doesNotMatch(html, /Google Analytics等、Cookieを用いるアクセス解析サービスは現時点で導入していません/);
});

test("まちカルテのランキングの見出しID（area-ranking.js の key）は、「#」を戻す候補になる", async () => {
  const fs = await import("node:fs");
  const src = fs.readFileSync(new URL("./area-ranking.js", import.meta.url), "utf8");
  const keys = [...src.matchAll(/\bkey: "([^"]+)"/g)].map((m) => m[1]);
  assert.ok(keys.length >= 5, "ランキングの key が見つからない");
  for (const k of keys) assert.equal(tdHashId(`${S}/area/ranking/#${k}`, "default"), k, k);
});

test("EEA・英国・スイスでは Consent Mode で最初から拒否にする（config より前）", async () => {
  const { GA4_CONSENT_DENIED_REGIONS } = await import("./ga4-policy.js");
  const html = page();
  for (const c of ["DE", "FR", "IE", "NO", "IS", "LI", "GB", "CH"]) assert.ok(GA4_CONSENT_DENIED_REGIONS.includes(c), c);
  assert.equal(GA4_CONSENT_DENIED_REGIONS.length, 32); // EU27 + IS・LI・NO + GB・CH
  assert.ok(!GA4_CONSENT_DENIED_REGIONS.includes("JP"));
  assert.match(html, /gtag\("consent","default",\{ad_storage:"denied",ad_user_data:"denied",ad_personalization:"denied",analytics_storage:"denied",region:\[/);
  assert.ok(html.indexOf('gtag("consent","default"') < html.indexOf('gtag("config"'));
  assert.ok(html.indexOf('gtag("consent","default"') < html.indexOf('gtag("js"'));
  assert.match(privacyPage(S), /Googleの同意モード/);
});

test("CMPのテスト用パラメータ：fc=alwaysshow と fctype=gdpr が両方そろって完全一致のときだけアドレスバーに残す", () => {
  const keep = `${S}/articles/a?fc=alwaysshow&fctype=gdpr`;
  assert.equal(tdBarUrl(keep, "default"), null); // 変更不要
  assert.equal(tdBarUrl(`${S}/articles/a?fctype=gdpr&fc=alwaysshow`, "default"), keep);
  assert.equal(tdBarUrl(`${S}/articles/a?fc=alwaysshow&fctype=gdpr&email=${FAKE_MAIL}`, "default"), keep);
  assert.equal(tdBarUrl(`${S}/articles/a?fc=alwaysshow&fctype=gdpr#zaisei`, "default"), keep);
  for (const bad of ["fc=alwaysshow", "fctype=gdpr", "fc=AlwaysShow&fctype=gdpr", "fc=alwaysshow&fctype=ccpa", "fc=alwaysshow&fc=x&fctype=gdpr", `fc=${FAKE_MAIL}&fctype=gdpr`]) {
    assert.equal(tdBarUrl(`${S}/articles/a?${bad}`, "default"), `${S}/articles/a`, bad);
  }
  // GA4 に送るURLには含めない
  assert.equal(tdGaLocation(keep, "default"), `${S}/articles/a`);
  // 検索ページ・404は従来どおり書き換えない
  assert.equal(tdBarUrl(`${S}/search?q=a&fc=alwaysshow&fctype=gdpr`, "search"), null);
});

test("CMPのテスト用パラメータとUTM・見出しIDの組み合わせ", () => {
  const u = `${S}/articles/a?fc=alwaysshow&fctype=gdpr&utm_source=x&utm_medium=social&utm_campaign=sns#zaisei`;
  // アドレスバーにはテスト用の組だけを残す（UTMは残さない。#は読み込み後に実在する見出しなら戻す）
  assert.equal(tdBarUrl(u, "default"), `${S}/articles/a?fc=alwaysshow&fctype=gdpr`);
  assert.equal(tdHashId(u, "default"), "zaisei");
  // GA4には許可したUTMだけを送り、テスト用の組は送らない
  assert.equal(tdGaLocation(u, "default"), `${S}/articles/a?utm_source=x&utm_medium=social&utm_campaign=sns`);
  assert.equal(tdGaLocation(`${S}/articles/a?fc=alwaysshow&fctype=gdpr&utm_source=${FAKE_MAIL}`, "default"), `${S}/articles/a`);
});

test("撤回リンクは全ページのフッターに置き、ポリシーは同意画面の表示状態に関わらず正しい文にする", async () => {
  const { CMP_MESSAGE_START_DATE } = await import("./ga4-policy.js");
  const { footerConsentLink, consentSectionHtml } = await import("../templates.js");
  assert.equal(CMP_MESSAGE_START_DATE, null);
  assert.match(footerConsentLink(true), /<a href="\/privacy#consent-settings" data-td-consent="ads">プライバシーと Cookie の設定<\/a>/);
  assert.match(footerConsentLink(false), /data-td-consent="noads"/);
  assert.match(page({ adsAllowed: false }), /data-td-consent="noads"/);
  const html = page();
  assert.equal(html.split(">プライバシーと Cookie の設定</a>").length - 1, 1);
  assert.equal(html.split("CONSENT_API_READY").length - 1, 1);
  const pre = consentSectionHtml(null);
  assert.match(pre, /現在準備中で、まだ表示していません。表示を始めたら、このページに開始日を記載します/);
  const post = consentSectionHtml("2027年1月10日");
  assert.match(post, /2027年1月10日から、この地域からの閲覧で/);
  for (const v of [pre, post]) {
    for (const k of ["同意の画面で同意する前・同意しない場合", "同意の画面で同意した場合", "同意の画面が出ないページ", "同意の変更・撤回", "対象外の地域、画面を表示していない期間、読み込みに失敗した場合は、その旨を表示します", "判定できない場合や、VPNなどにより別の地域と判定された場合は"]) assert.ok(v.includes(k), k);
  }
  assert.doesNotMatch(post, /準備中/);
  assert.match(privacyPage(S), /id="ga-optout"/);
  // 広告を出さないページには、広告用のスクリプト名の文字列を含めない（既存の広告除外テストと整合）
  assert.doesNotMatch(page({ adsAllowed: false }), /adsbygoogle/);
});

// 撤回リンクのスクリプトを、仮の document・window で動かす
function runConsentScript(CONSENT_LINK_SCRIPT, { tcf, hasAds = false, googlefcPreloaded = null, hash = "" } = {}) {
  const code = CONSENT_LINK_SCRIPT.replace(/^<script>|<\/script>$/g, "");
  let handler = null;
  const nodes = {};
  const document = {
    addEventListener: (t, h) => { if (t === "click") handler = h; },
    getElementById: (id) => nodes[id] ?? null,
    createElement: () => ({ setAttribute() {}, style: {}, set id(v) { nodes[v] = this; } }),
    querySelector: () => null,
  };
  const win = { location: { hash } };
  if (googlefcPreloaded) win.googlefc = googlefcPreloaded;
  new Function("document", "window", "location", code.replace(/\bw\.__tcfapi\b/g, "w.__tcfapi"))(document, win, win.location);
  if (tcf) {
    win.__tcfapi = (cmd, v, cb) => cb({ gdprApplies: tcf === "applies" }, true);
    // Google の同意管理スクリプトが読み込まれ、キューを処理した状態を再現する
    const queue = win.googlefc.callbackQueue;
    const shown = [];
    win.googlefc.showRevocationMessage = () => shown.push(1);
    win.googlefc.callbackQueue = { push: (f) => (typeof f === "function" ? f() : f.CONSENT_API_READY && f.CONSENT_API_READY()) };
    for (const item of queue) win.googlefc.callbackQueue.push(item);
    win.__shown = shown;
  }
  const a = { parentNode: { insertBefore: (n) => { a.note = n; } }, nextSibling: null, getAttribute: () => (hasAds ? "ads" : "noads") };
  let prevented = false;
  const click = () => handler({ target: { closest: (sel) => (sel === "a[data-td-consent]" ? a : null) }, preventDefault: () => { prevented = true; } });
  return { win, a, click, wasPrevented: () => prevented };
}

test("撤回リンク：対象の地域で同意管理が読み込まれていれば、公式の方法で設定画面を開く", async () => {
  const { CONSENT_LINK_SCRIPT } = await import("./ga4-policy.js");
  const r = runConsentScript(CONSENT_LINK_SCRIPT, { tcf: "applies", hasAds: true });
  r.click();
  assert.equal(r.wasPrevented(), true);
  assert.equal(r.win.__shown.length, 1);
  assert.match(r.a.note.innerHTML, /同意の設定画面を開いています/);
});

test("撤回リンク：対象外の地域では、設定画面が無いことと計測の止め方を案内する（撤回できるとは書かない）", async () => {
  const { CONSENT_LINK_SCRIPT } = await import("./ga4-policy.js");
  const r = runConsentScript(CONSENT_LINK_SCRIPT, { tcf: "notapplies", hasAds: true });
  r.click();
  assert.equal(r.win.__shown.length, 0);
  assert.match(r.a.note.innerHTML, /対象ではないため、設定画面はありません/);
  assert.doesNotMatch(r.a.note.innerHTML, /開いています/);
});

test("撤回リンク：同意管理が読み込まれていない・初期化前・失敗のときは、その旨と開けるページを案内する", async () => {
  const { CONSENT_LINK_SCRIPT } = await import("./ga4-policy.js");
  const noAds = runConsentScript(CONSENT_LINK_SCRIPT, { hasAds: false });
  noAds.click();
  assert.equal(noAds.wasPrevented(), true);
  assert.match(noAds.a.note.innerHTML, /このページでは同意の設定画面を開けません。<a href='\/privacy#consent-settings'>/);
  const withAds = runConsentScript(CONSENT_LINK_SCRIPT, { hasAds: true });
  withAds.click();
  assert.match(withAds.a.note.innerHTML, /同意の設定画面を読み込めませんでした/);
  // showRevocationMessage が未定義の状態（初期化前）でも例外を出さない
  const pre = runConsentScript(CONSENT_LINK_SCRIPT, { hasAds: true, googlefcPreloaded: { callbackQueue: [] } });
  assert.doesNotThrow(() => pre.click());
  assert.match(pre.a.note.innerHTML, /読み込めませんでした/);
});

test("撤回リンク：/privacy#consent-settings で開いたときは、対象と分かった時点で設定画面を1回だけ開く", async () => {
  const { CONSENT_LINK_SCRIPT } = await import("./ga4-policy.js");
  const r = runConsentScript(CONSENT_LINK_SCRIPT, { tcf: "applies", hasAds: true, hash: "#consent-settings" });
  assert.equal(r.win.__shown.length, 1);
  const n = runConsentScript(CONSENT_LINK_SCRIPT, { tcf: "notapplies", hasAds: true, hash: "#consent-settings" });
  assert.equal(n.win.__shown.length, 0);
});
