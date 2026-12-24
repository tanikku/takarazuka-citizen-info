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
  assert.match(page(), /try\{var el=document\.getElementById\(hid\);if\(el\)\{history\.replaceState\(history\.state,"",location\.origin\+location\.pathname\+"#"\+hid\);el\.scrollIntoView\(\);\}\}catch\(e\)\{\}/);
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
