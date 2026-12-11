import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PENDING_DIR, loadRejectedUrlSet, isRejectedUrl } from "./lib/pending-shared.js";
import { SourceError, fetchText } from "./lib/fetch-source.js";
import { LOOKBACK_DAYS, classifyPress, jstDateKey, monthUrl, monthsToFetch, parsePressList } from "./lib/hyogo-pref-press.js";

// 兵庫県公式サイト「記者発表資料」
// robots.txt不在（制限なし）・利用規約上は引用・私的使用のみ許可のため、要約＋出典明記で対応する前提（2026-12-11再確認）
const SOURCE_NAME = "兵庫県公式サイト";

function slugify(link) {
  return crypto.createHash("sha1").update(link).digest("base64url").slice(0, 16);
}

export async function fetchPress({ todayKey = jstDateKey(), pendingDir = PENDING_DIR, rejectedUrls = loadRejectedUrlSet(), dryRun = false, fetchOptions = {} } = {}) {
  const items = [];
  let malformed = 0;
  for (const target of monthsToFetch(todayKey)) {
    const page = await fetchText(monthUrl(target), fetchOptions);
    const parsed = parsePressList(page.text, page.url, target);
    items.push(...parsed.items);
    malformed += parsed.malformed;
  }
  // 新規保存が0件の日は普通にある。一覧そのものが0件（月初は前月も見たうえで）なのは、画面の変更などの異常とみなす
  if (items.length === 0) throw new SourceError("structure", "記者発表の一覧が0件です（月別の画面は開けたが、発表が1件もない）");

  const fileOf = (link) => path.join(pendingDir, `pref_${slugify(link)}.json`);
  const result = classifyPress(items, { todayKey, known: (link) => fs.existsSync(fileOf(link)), rejected: (link) => isRejectedUrl(link, rejectedUrls) });
  if (!dryRun) {
    fs.mkdirSync(pendingDir, { recursive: true });
    for (const { title, link, pubDate, department } of result.save) {
      fs.writeFileSync(fileOf(link), JSON.stringify({ title, link, pubDate, department, sourceName: SOURCE_NAME }, null, 2));
    }
  }
  return { listed: items.length, malformed, ...result };
}

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const r = await fetchPress({ dryRun });
  console.log(
    `兵庫県記者発表${dryRun ? "（確認のみ・保存なし）" : ""}: 一覧 ${r.listed}件 / 新規候補保存 ${r.save.length}件 / 地域外 ${r.excludedRegion.length}件 / 却下済み再取得防止 ${r.rejected.length}件 / 取得済み ${r.known.length}件 / ${LOOKBACK_DAYS}日より前 ${r.old.length}件`,
  );
  if (r.malformed > 0) console.log(`::warning title=兵庫県記者発表::書式が読めず飛ばした項目が ${r.malformed}件あります`);
  if (dryRun) for (const x of r.save) console.log(`  ${x.pubDate} ${x.department} ${x.title} ${x.link}`);
  else console.log(`保存先: ${PENDING_DIR}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`兵庫県記者発表の取得に失敗しました: ${error.message}`);
    process.exitCode = 1;
  });
}
