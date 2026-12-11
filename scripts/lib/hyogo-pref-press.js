// 兵庫県公式サイト「記者発表資料」（月別一覧）の解析。通信・ファイル操作はしない。
// 2026年10月末のサイト移行で、旧一覧（/pref/cate3_650.html の ul.idx_list）は /cgi-bin/press/press.php に変わった。
// 一覧は「h2（発表日）＋ ul > li（部署<br>リンク）」の繰り返し。存在しない月を指定しても、HTTP 200 のままエラー画面を返す。
import * as cheerio from "cheerio";
import { SourceError } from "./fetch-source.js";

export const PRESS_URL = "https://web.pref.hyogo.lg.jp/cgi-bin/press/press.php";
// 毎日取得するので通常は当日〜前日分で足りる。取得が数日止まっても拾え、かつ復旧直後に古い発表を大量に入れない長さ
export const LOOKBACK_DAYS = 7;

// 宝塚市が属さない県民局・県民センターの地域限定発表を除外する
// （本庁部局＝県全域が対象の発表はdepartmentにこれらの語を含まないため除外対象外）
const EXCLUDE_REGION_KEYWORDS = [
  "東播磨県民局",
  "北播磨県民局",
  "西播磨県民局",
  "中播磨県民センター",
  "但馬県民局",
  "神戸県民センター",
  "阪神南県民センター",
];

export function isExcludedRegion(department) {
  return EXCLUDE_REGION_KEYWORDS.some((keyword) => department.includes(keyword));
}

export const monthUrl = ({ year, month }) => `${PRESS_URL}?year=${year}&month=${month}`;

export function jstDateKey(now = new Date()) {
  return new Date(now.getTime() + 9 * 3600e3).toISOString().slice(0, 10);
}

export function daysBetween(fromKey, toKey) {
  return Math.round((Date.parse(`${toKey}T00:00:00Z`) - Date.parse(`${fromKey}T00:00:00Z`)) / 86400000);
}

// 見る月。一覧は月別なので、月初は前月も見る（前日の夕方に出た月末の発表を落とさない）
export function monthsToFetch(todayKey, lookbackDays = LOOKBACK_DAYS) {
  const [year, month] = todayKey.split("-").map(Number);
  const first = new Date(Date.parse(`${todayKey}T00:00:00Z`) - lookbackDays * 86400000);
  const months = [{ year, month }];
  const prev = { year: first.getUTCFullYear(), month: first.getUTCMonth() + 1 };
  if (prev.year !== year || prev.month !== month) months.unshift(prev);
  return months;
}

function parseHeadingDate(text) {
  const m = text.normalize("NFKC").match(/^\s*(\d{4})年(\d{1,2})月(\d{1,2})日/);
  return m ? `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}` : "";
}

// 月別一覧のHTMLから発表を取り出す。期待した画面でなければ SourceError（structure）。
// 一覧の枠があって中身が空のときは items が空（月初などの正常な0件かどうかは呼び出し側で判断する）。
// 書式の乱れた項目は malformed に数えて飛ばす。全体の2割を超えたら画面の変更とみなす
export function parsePressList(html, pageUrl, { year, month }) {
  const fail = (reason) => new SourceError("structure", `記者発表の一覧を読めません（${reason}）: ${pageUrl}`);
  const $ = cheerio.load(html);
  const heading = $("#tmp_contents h1").first().text().normalize("NFKC").trim();
  if (heading !== `${year}年${month}月記者発表資料`) throw fail(`見出しが「${heading || "なし"}」`);
  const list = $("#tmp_press_list");
  if (list.length !== 1) throw fail("#tmp_press_list がない");

  const items = [];
  let date = "";
  let listItemCount = 0;
  let malformed = 0;
  list.children().each((_, el) => {
    if (el.tagName === "h2") {
      date = parseHeadingDate($(el).text());
      if (!date) throw fail(`発表日の見出し「${$(el).text().trim()}」`);
      const [y, m] = date.split("-").map(Number);
      if (y !== year || m !== month) throw fail(`${year}年${month}月の一覧に ${date} の発表`);
      return;
    }
    if (el.tagName !== "ul") return;
    $(el).children("li").each((__, li) => {
      listItemCount += 1;
      const anchor = $(li).find("a[href]").first();
      const title = anchor.text().trim();
      const rest = $(li).clone();
      rest.find("a").remove();
      const department = rest.text().trim();
      const href = anchor.attr("href");
      const link = href && URL.canParse(href, pageUrl) ? new URL(href, pageUrl) : null;
      if (!date || !title || !department || !link || !/^https?:$/.test(link.protocol)) {
        malformed += 1;
        return;
      }
      items.push({ title, link: link.href, pubDate: date, department });
    });
  });
  if (list.find("li").length !== listItemCount) throw fail("一覧の入れ子の構造が想定と違う");
  if (list.find("h2").length > 0 && items.length === 0) throw fail("発表日の見出しがあるのに発表が0件");
  if (malformed > listItemCount * 0.2) throw fail(`発表日・題名・部署・URLが取れない項目が${malformed}/${listItemCount}件`);
  return { items, malformed };
}

// 発表を分類する。known：既に候補ファイルがあるか／rejected：却下済みか（どちらも関数で受け取る）
export function classifyPress(items, { todayKey, known, rejected, lookbackDays = LOOKBACK_DAYS }) {
  const result = { save: [], excludedRegion: [], rejected: [], known: [], old: [] };
  const seen = new Set();
  for (const item of items) {
    if (seen.has(item.link)) continue;
    seen.add(item.link);
    if (isExcludedRegion(item.department)) result.excludedRegion.push(item);
    else if (rejected(item.link)) result.rejected.push(item);
    else if (known(item.link)) result.known.push(item);
    else if (daysBetween(item.pubDate, todayKey) > lookbackDays) result.old.push(item);
    else result.save.push(item);
  }
  return result;
}
