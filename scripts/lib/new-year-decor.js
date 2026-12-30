// お正月限定デザイン（2027年）。日本時間 2027-01-01 0:00 〜 2027-01-08 0:00 だけ表示する。
// - HTMLのキャッシュが残っても時刻どおりに切り替わるよう、表示の判定はブラウザで行う
//   （<html> に ny2027 クラスを付ける。装飾と挨拶バナーは、このクラスがあるときだけCSSで見える）
// - 期間が終わった後のビルドでは、判定のスクリプトと挨拶バナーのHTMLを出力しない（通常のページに戻る）
// - スクリプトが動かない環境では、通常のデザインのまま
export const NEW_YEAR_DECOR = {
  className: "ny2027",
  startJst: "2027-01-01",
  endJst: "2027-01-08", // この日の0:00で終了（含まない）
  guideHref: "/category/kanko/hatsumode-guide",
};

const START_MS = Date.parse(`${NEW_YEAR_DECOR.startJst}T00:00:00+09:00`);
const END_MS = Date.parse(`${NEW_YEAR_DECOR.endJst}T00:00:00+09:00`);

export function jstDateKey(date = new Date()) {
  return date.toLocaleDateString("en-CA", { timeZone: "Asia/Tokyo" });
}

// ビルドの日（日本時間）が終了日より前なら、判定スクリプトと挨拶バナーを出力する
export function newYearDecorBuildActive(todayKey = jstDateKey()) {
  return todayKey < NEW_YEAR_DECOR.endJst;
}

// 閲覧時の判定。日本時間の境界を UTC のミリ秒で持つので、端末のタイムゾーンに左右されない
export function newYearDecorScript() {
  return `(function(){try{var t=Date.now();if(t>=${START_MS}&&t<${END_MS})document.documentElement.classList.add('${NEW_YEAR_DECOR.className}');}catch(e){}})()`;
}

export function isNewYearDecorTime(ms) {
  return ms >= START_MS && ms < END_MS;
}
