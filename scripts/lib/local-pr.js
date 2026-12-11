// トップページの「地域のお店・団体から【PR】」枠（data/local-pr.json）。どの事業者も同じ条件で載せる：
// 記事1件・最長14日間・同時に1件だけ・順番は申込順（期間を重ねない）。日付はすべて日本時間。
// ニュースの選定（lib/home-news.js）・記事の重要度（valueScore）とは無関係で、互いに影響しない。
export const LOCAL_PR_MAX_DAYS = 14;

const KEYS = ["article", "start", "end"];

function dayNumber(key) {
  if (typeof key !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return null;
  const ms = Date.parse(`${key}T00:00:00Z`);
  return Number.isNaN(ms) || new Date(ms).toISOString().slice(0, 10) !== key ? null : ms / 86400000;
}

// 掲載リストを検証し、エラーメッセージの配列を返す。articlesBySlug は公開対象の記事
export function validateLocalPr(list, articlesBySlug) {
  if (!Array.isArray(list)) return ["local-pr.json は配列である必要があります"];
  const errors = [];
  const periods = [];
  list.forEach((item, i) => {
    const at = `local-pr.json[${i}]`;
    if (!item || typeof item !== "object" || Array.isArray(item)) return errors.push(`${at} はオブジェクトである必要があります`);
    for (const k of Object.keys(item)) if (!KEYS.includes(k)) errors.push(`${at} に未知のキーがあります: ${k}`);
    const article = articlesBySlug.get(item.article);
    if (!article) errors.push(`${at}.article の記事が公開対象にありません: ${item.article}`);
    else if (!article.prNotice) errors.push(`${at}.article の記事に PR表示（prNotice）がありません: ${item.article}`);
    const start = dayNumber(item.start);
    const end = dayNumber(item.end);
    if (start === null || end === null) return errors.push(`${at} の start / end は YYYY-MM-DD の実在する日付にしてください`);
    if (end < start) return errors.push(`${at} の end が start より前です`);
    if (end - start + 1 > LOCAL_PR_MAX_DAYS) errors.push(`${at} の掲載期間は最長${LOCAL_PR_MAX_DAYS}日です（${end - start + 1}日になっています）`);
    periods.push({ at, start, end });
  });
  periods.sort((a, b) => a.start - b.start);
  for (let i = 1; i < periods.length; i += 1) {
    if (periods[i].start <= periods[i - 1].end) errors.push(`${periods[i].at} の掲載期間が ${periods[i - 1].at} と重なっています（同時に載せるのは1件だけ）`);
  }
  return errors;
}

// todayKey（日本時間の YYYY-MM-DD）に載せる1件。start・end の日も含む。無ければ null
export function selectLocalPr(list, todayKey, articlesBySlug) {
  const item = list.find((x) => x.start <= todayKey && todayKey <= x.end);
  return item ? { article: articlesBySlug.get(item.article), end: item.end } : null;
}
