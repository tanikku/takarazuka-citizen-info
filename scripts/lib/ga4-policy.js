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
// - 例外：Google の同意メッセージ（CMP）のテスト用パラメータ fc=alwaysshow と fctype=gdpr が、両方そろって完全一致するときだけ
//   アドレスバーに残す（同じ名前の重複や別の値は残さない）。GA4 に送るURLには含めない

// EEA・英国・スイスの利用者は、Googleの「EU user consent policy」により、Cookie等の利用に同意が必要になりうる。
// 本サイトは同意の取得画面（CMP）を持たないため、Consent Mode でこの地域だけ最初から「拒否」にする（地域の判定はGoogle側）
export const GA4_CONSENT_DENIED_REGIONS = ["AT","BE","BG","HR","CY","CZ","DK","EE","FI","FR","DE","GR","HU","IE","IT","LV","LT","LU","MT","NL","PL","PT","RO","SK","SI","ES","SE","IS","LI","NO","GB","CH"];

// Google の同意メッセージ（AdSense の「プライバシーとメッセージ」の欧州の規制に関するメッセージ）の表示を始めた日。
// 未定の間は null。運営者がメッセージを公開し、本番で表示を確かめた日を入れる（プライバシーポリシーの1文だけが変わる）
export const CMP_MESSAGE_START_DATE = null;

// 「プライバシーと Cookie の設定」のリンク（全ページのフッター）。Google の公式の書き方
// （https://developers.google.com/funding-choices/fc-api-docs：CONSENT_API_READY を待ち、__tcfapi の gdprApplies を見る）に従い、
// 押されたときに、実際にできることだけを案内する。
// - 同意画面の対象（gdprApplies が true）で、同意管理のスクリプトが読み込まれている：公式の
//   googlefc.callbackQueue.push(googlefc.showRevocationMessage) で設定画面を開く
// - 対象外：対象外であることと、Google Analytics の計測を止める方法を案内する
// - 判定できない（スクリプトが無いページ、読み込み中・失敗、同意画面を表示していない）：その旨と、開けるページを案内する
// /privacy#consent-settings で開いたときは、対象と分かった時点で設定画面を1回だけ開く
export const CONSENT_LINK_SCRIPT = `<script>(function(){var w=window,st="unknown",opened=false;w.googlefc=w.googlefc||{};w.googlefc.callbackQueue=w.googlefc.callbackQueue||[];
function open(){var fc=w.googlefc;if(fc&&typeof fc.showRevocationMessage==="function"){fc.callbackQueue.push(fc.showRevocationMessage);return true;}return false;}
w.googlefc.callbackQueue.push({CONSENT_API_READY:function(){try{if(typeof w.__tcfapi!=="function")return;w.__tcfapi("addEventListener",2,function(d,ok){if(!ok||!d)return;st=d.gdprApplies?"applies":"notapplies";if(st==="applies"&&!opened&&location.hash==="#consent-settings"){opened=open();}});}catch(e){}}});
function note(a,html){var n=document.getElementById("td-consent-note");if(!n){n=document.createElement("span");n.id="td-consent-note";n.setAttribute("role","status");n.style.cssText="display:block;margin:0.5rem 0;font-size:0.85rem;line-height:1.6;";}a.parentNode.insertBefore(n,a.nextSibling);n.innerHTML=html;}
document.addEventListener("click",function(e){var a=e.target&&e.target.closest?e.target.closest("a[data-td-consent]"):null;if(!a)return;e.preventDefault();try{
if(st==="applies"&&open()){note(a,"同意の設定画面を開いています。開かない場合は、ページを再読み込みしてからもう一度お試しください。");return;}
if(st==="notapplies"){note(a,"お使いの地域は、同意の確認画面の対象ではないため、設定画面はありません（対象は欧州経済領域・英国・スイス）。Google Analyticsの計測を止める方法は<a href='/privacy#ga-optout'>プライバシーポリシー</a>をご覧ください。");return;}
var hasAds=a.getAttribute("data-td-consent")==="ads";
note(a,hasAds?"同意の設定画面を読み込めませんでした。同意の確認画面を表示していない期間か、対象外の地域か、読み込みに失敗した可能性があります。詳しくは<a href='/privacy#consent-settings'>プライバシーポリシー</a>をご覧ください。":"このページでは同意の設定画面を開けません。<a href='/privacy#consent-settings'>プライバシーポリシーのページ</a>で開けます（同意の確認画面の対象の地域で、画面を表示している期間に限ります）。");
}catch(err){}});})();</script>`;

// UTM の許可リスト。SNS投稿のリンクに付ける値を増やすときは、ここに完全一致の値を追加する
export const GA4_UTM_ALLOWLIST = {
  utm_source: ["x", "facebook", "instagram", "line"],
  utm_medium: ["social"],
  utm_campaign: ["sns"],
};

export const GA4_POLICY_SOURCE = `var TD_UTM=${JSON.stringify(GA4_UTM_ALLOWLIST)};
function tdGaLocation(href,mode){var x=new URL(href);if(mode==="notfound")return x.origin+"/404";var out=new URL(x.origin+x.pathname);for(var k in TD_UTM){var v=x.searchParams.get(k);if(v!==null&&TD_UTM[k].indexOf(v)>=0)out.searchParams.set(k,v);}return out.href;}
function tdGaReferrer(ref,host){if(!ref)return "";var r=new URL(ref);return r.hostname===host?r.origin+r.pathname:r.origin+"/";}
function tdBarUrl(href,mode){if(mode!=="default")return null;var x=new URL(href),p=x.searchParams,f=p.getAll("fc"),t=p.getAll("fctype"),keep=(f.length===1&&f[0]==="alwaysshow"&&t.length===1&&t[0]==="gdpr")?"?fc=alwaysshow&fctype=gdpr":"",to=x.origin+x.pathname+keep;return to!==x.origin+x.pathname+x.search+x.hash?to:null;}
function tdHashId(href,mode){if(mode!=="default")return "";var h=new URL(href).hash;return /^#[A-Za-z][A-Za-z0-9-]{0,40}$/.test(h)?h.slice(1):"";}`;

// テストから使うための関数。ページに埋め込むのと同じ文字列を評価する
export function loadGa4Policy() {
  // eslint-disable-next-line no-new-func
  return new Function(`${GA4_POLICY_SOURCE}\nreturn { tdGaLocation: tdGaLocation, tdGaReferrer: tdGaReferrer, tdBarUrl: tdBarUrl, tdHashId: tdHashId };`)();
}
