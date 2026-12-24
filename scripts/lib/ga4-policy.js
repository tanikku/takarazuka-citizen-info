// GA4 と外部送信のためのURL処理。ページに埋め込むインラインスクリプトと、テストの両方で同じ関数を使う。
// ブラウザでそのまま動かすため、ES5 の構文だけで書く（アロー関数・let・テンプレート文字列は使わない）。
//
// 方針
// - GA4 に送るページURL：パスだけ。クエリと「#」以降は送らない。
//   例外は、宝塚Todayが決めた UTM の値と完全に一致するものだけ（値が自由な文字列なら送らない）
// - 404ページ：入力されたパスを送らず、固定の「/404」を送る
// - 参照元：サイト内のページならパスだけ、外部サイトならドメインだけ
// - アドレスバー：検索ページと404ページ以外では、クエリと「#」以降をいったん消す（AdSense・Cloudflareのビーコンが読むURLから外すため）。
//   「#」は、見出しIDの形（英字で始まる英数字・ハイフン、41文字まで）で、かつページにその id の要素が実在するときだけ、
//   読み込みの完了後に戻してその位置へ移動する（任意の文字列が「#」に入っていても外部へ渡らない）

// EEA・英国・スイスの利用者は、Googleの「EU user consent policy」により、Cookie等の利用に同意が必要になりうる。
// 本サイトは同意の取得画面（CMP）を持たないため、Consent Mode でこの地域だけ最初から「拒否」にする（地域の判定はGoogle側）
export const GA4_CONSENT_DENIED_REGIONS = ["AT","BE","BG","HR","CY","CZ","DK","EE","FI","FR","DE","GR","HU","IE","IT","LV","LT","LU","MT","NL","PL","PT","RO","SK","SI","ES","SE","IS","LI","NO","GB","CH"];

// UTM の許可リスト。SNS投稿のリンクに付ける値を増やすときは、ここに完全一致の値を追加する
export const GA4_UTM_ALLOWLIST = {
  utm_source: ["x", "facebook", "instagram", "line"],
  utm_medium: ["social"],
  utm_campaign: ["sns"],
};

export const GA4_POLICY_SOURCE = `var TD_UTM=${JSON.stringify(GA4_UTM_ALLOWLIST)};
function tdGaLocation(href,mode){var x=new URL(href);if(mode==="notfound")return x.origin+"/404";var out=new URL(x.origin+x.pathname);for(var k in TD_UTM){var v=x.searchParams.get(k);if(v!==null&&TD_UTM[k].indexOf(v)>=0)out.searchParams.set(k,v);}return out.href;}
function tdGaReferrer(ref,host){if(!ref)return "";var r=new URL(ref);return r.hostname===host?r.origin+r.pathname:r.origin+"/";}
function tdBarUrl(href,mode){if(mode!=="default")return null;var x=new URL(href);return (x.search||x.hash)?x.origin+x.pathname:null;}
function tdHashId(href,mode){if(mode!=="default")return "";var h=new URL(href).hash;return /^#[A-Za-z][A-Za-z0-9-]{0,40}$/.test(h)?h.slice(1):"";}`;

// テストから使うための関数。ページに埋め込むのと同じ文字列を評価する
export function loadGa4Policy() {
  // eslint-disable-next-line no-new-func
  return new Function(`${GA4_POLICY_SOURCE}\nreturn { tdGaLocation: tdGaLocation, tdGaReferrer: tdGaReferrer, tdBarUrl: tdBarUrl, tdHashId: tdHashId };`)();
}
