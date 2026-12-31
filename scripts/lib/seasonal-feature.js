// トップページの期間限定の特集バナー（季節の特集ガイドへの入口）。1件だけ持ち、使わない時期は null にする。
// - 日本時間 endJst の0:00で終了（含まない）。期間後のビルドではHTMLを出力しない
// - HTMLのキャッシュが残っても時刻どおりに消えるよう、バナーの直後のスクリプトがブラウザで期限を確かめて取り除く
//   （スクリプトが動かない環境では、次のビルドまで表示が残る。本番は毎朝6時の自動取得のcommitで再ビルドされる）
// - ガイド本体のページは、バナーの終了後もそのまま残す
import { jstDateKey } from "./new-year-decor.js";

export const SEASONAL_FEATURE = {
  id: "season-hatsumode-2027",
  label: "期間限定（1月11日まで掲載）",
  title: "宝塚のお正月ガイド2027",
  href: "/category/kanko/hatsumode-guide",
  points: ["初詣・初売り・正月イベント", "年末年始の交通規制・営業時間のまとめ", "市内21か所の初詣マップ"],
  cta: "ガイドを見る",
  image: { src: "/photos/hatsumode-main-2027-480w.webp", width: 480, height: 320 },
  endJst: "2027-01-12", // この日の0:00で終了（1月11日まで表示）
};

const endMs = (f) => Date.parse(`${f.endJst}T00:00:00+09:00`);

export function seasonalFeatureBuildActive(feature = SEASONAL_FEATURE, todayKey = jstDateKey()) {
  return Boolean(feature) && todayKey < feature.endJst;
}

export function isSeasonalFeatureTime(ms, feature = SEASONAL_FEATURE) {
  return Boolean(feature) && ms < endMs(feature);
}

// 期限を過ぎていたらバナーを取り除く。境界は日本時間をUTCのミリ秒で持つので、端末のタイムゾーンに左右されない
export function seasonalFeatureScript(feature = SEASONAL_FEATURE) {
  return `(function(){try{if(Date.now()>=${endMs(feature)}){var e=document.getElementById('${feature.id}');if(e)e.remove();}}catch(e){}})()`;
}
