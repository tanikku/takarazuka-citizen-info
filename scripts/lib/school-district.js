// S2 学校区データベース：校区表（地区別、令和8年4月1日～）を町丁目マスタに結び付けて表示する。
// 番（地）・号の条件は原文のまま表示し、住所から自動で判定しない。資料間で記載が一致しない行は「要確認」とし、確定情報として扱わない。
// addressNote は住居表示の有無についての市の回答で、指定校の根拠ではない（要確認を外す理由にも、学校を変える理由にもしない）。
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { escapeHtml } from "../templates.js";

export const SCHOOL_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "data", "school-district", "takarazuka.json");
export const GAKKU_PATH = "/area/gakku/";
export const S2_PREVIEW_ENV = "S2_PREVIEW";
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const jstToday = (now) => new Date(now.getTime() + 9 * 3600 * 1000).toISOString().slice(0, 10);
// 実在する暦日だけを認める（2026-02-30・2026-13-01 などを弾く。年は2000〜2099）
export const isRealDate = (s) => {
  if (typeof s !== "string" || !DATE_RE.test(s) || s < "2000-01-01" || s > "2099-12-31") return false;
  const t = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === s;
};
// 承認日時は時差付きの日時（例 2026-12-24T10:00:00+09:00）。日本時間の日付も返す
const DATETIME_RE = /^(\d{4}-\d{2}-\d{2})T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;
function parseApprovedAt(s) {
  const m = typeof s === "string" ? s.match(DATETIME_RE) : null;
  if (!m || !isRealDate(m[1])) return null;
  const t = new Date(s);
  return Number.isNaN(t.getTime()) ? null : { ms: t.getTime(), jstDate: jstToday(t) };
}
const filled = (v) => typeof v === "string" && v.trim().length > 0;

// 学校の意味や解釈に関わる案内文。変えたら公開承認をやり直す（内容ハッシュに含める。PROJECT_RULES.md「学校区（S2）の公開と再承認」）
const HOW_TO_READ = "校区表の「番（地）」には、住居表示の「番」と、土地の番号（地番）の「番地」が混在しています。住所が「〇番〇号」の場合は番、「〇番地」の場合は地番です。校区表にある番・番地が、現在の住居表示（住所）として使われているとは限りません。どちらに当たるか分からない場合や、条件に当てはまるか判断できない場合は、学校を決めつけずに、宝塚市教育委員会 学事課（0797-77-2366）で確認してください。";
const FLAG_NOTE = "［要確認］の行は、資料によって記載が異なります。学校の指定の正式な根拠は規則です。学校名を確定した情報として扱わず、宝塚市教育委員会 学事課（0797-77-2366）で確認してください。";
const SOURCE_NOTE = "番（地）・号の条件は校区表の表記のままです。学校の指定の正式な根拠は規則で、校区表は参考資料です。両者の記載が異なる場合は規則を確認してください。";
const RULE_REVISION_NOTE = "宝塚市教育委員会によると、規則の改正は2027年3月ごろの予定です。改正の内容は公表されていないため、このページは現行の規則と校区表にもとづいています。改正後に内容を確認して更新します。";

// 公開の承認が結び付く内容：学校の割り当て・条件・要確認・注記・特例・出典（rows ほか）、案内文、
// 町名ページでどの行を出すかを決める「町名と町丁目の対応」（町丁目マスタのうち town・units の名前だけ。人口などは含めない）。
// publication と日付は含めない（自分自身を参照しない）
export function schoolDistrictContentHash(sd, master) {
  const { rows, specialRules, schools, effectiveFrom, sources } = sd;
  const townUnits = (master?.towns ?? []).map((t) => [t.slug, t.town, t.units.map((u) => u.name)]);
  return crypto.createHash("sha256").update(JSON.stringify({ rows, specialRules, schools, effectiveFrom, sources, texts: [HOW_TO_READ, FLAG_NOTE, SOURCE_NOTE, FLAG, FLAG_INLINE, RULE_REVISION_NOTE], townUnits })).digest("hex");
}

// 学校区（S2）を本番に出してよいか。出すのは、publication が published で、公開日があり、その日になっていて、
// 明示的な公開承認（承認者・承認日時・根拠・内容ハッシュ）がいまの内容と一致するときだけ。
// draft の間は出さない。ローカルの確認用に S2_PREVIEW=1 で noindex のプレビューを作れる（Cloudflare Pages・CI では無視する）。
// published なのに公開日や承認が欠けている・内容と合わないときは、黙って出さずにビルドを止める
export function s2Publication(sd, { master, env = process.env, now = new Date() } = {}) {
  if (!sd) return { mode: "off", reason: "no-data" };
  if (!master) throw new Error("学校区（S2）の公開判定には町丁目マスタが必要です");
  const p = sd.publication ?? {};
  if (p.status === "published") {
    const a = p.approval ?? {};
    const errors = [];
    if (!isRealDate(p.publishedAt)) errors.push("公開日（publication.publishedAt）が無いか、実在する日付ではありません");
    if (!filled(a.approvedBy) || !filled(a.evidence)) errors.push("公開承認（publication.approval の承認者・根拠）がありません");
    const at = parseApprovedAt(a.approvedAt);
    if (!at) errors.push("承認日時（publication.approval.approvedAt）が無いか、時差付きの日時（例 2026-12-24T10:00:00+09:00）ではありません");
    else {
      if (at.ms > now.getTime()) errors.push("承認日時が未来です");
      if (isRealDate(p.publishedAt) && at.jstDate > p.publishedAt) errors.push("承認日時（日本時間）が公開日より後です");
    }
    const future = [["contentUpdatedAt", sd.contentUpdatedAt], ["sharedUpdatedAt", sd.sharedUpdatedAt], ...sd.rows.filter((r) => r.revisedAt).map((r) => [`行 ${r.label} ${r.condition ?? ""} の revisedAt`, r.revisedAt])].filter(([, d]) => d && d > jstToday(now));
    if (future.length) errors.push(`内容の日付が未来です（${future.map(([k, d]) => `${k}=${d}`).join("、")}）`);
    if (a.contentHash !== schoolDistrictContentHash(sd, master)) errors.push("公開承認の内容ハッシュが、いまの学校区データと一致しません（承認後に内容が変わった可能性）");
    if (errors.length) throw new Error(`学校区（S2）は公開状態ですが、公開できません:\n  - ${errors.join("\n  - ")}`);
    if (p.publishedAt > jstToday(now)) return { mode: "off", reason: "not-yet" };
    return { mode: "publish" };
  }
  if (p.status !== "draft") throw new Error("学校区（S2）の publication.status は draft か published です");
  if (p.publishedAt != null && !isRealDate(p.publishedAt)) throw new Error("学校区（S2）の公開日（publication.publishedAt）が実在する日付ではありません");
  if (env[S2_PREVIEW_ENV] === "1" && !env.CF_PAGES && !env.CI) return { mode: "preview" };
  return { mode: "off", reason: "draft" };
}

// 日付：初回公開日（publishedAt）・内容の最終更新日（contentUpdatedAt。公開日より前なら公開日）・元資料の確認日（sourcesCheckedAt）。
// generatedAt（PDFから取り込んだ日）は表示に使わない
// 町名ページのサイトマップの日付：初回公開日。公開後にその町名の行だけを直したときは、行の revisedAt（その行の内容を変えた日）まで進める。
// 全ページに出る共通の案内文を直したときだけ sharedUpdatedAt（全町名に効く）を使う。特例（specialRules）を直したときは、
// その特例を参照する行（elementaryNote・juniorNote）に revisedAt を付ける。何も無ければ町丁目マスタの日付のまま
export function townSchoolsLastmod(sd, town, baseDate) {
  const published = sd.publication?.status === "published" ? sd.publication.publishedAt : null;
  if (!published) return baseDate;
  const names = new Set(town.units.map((u) => u.name));
  const revised = sd.rows.filter((r) => r.units.some((n) => names.has(n))).map((r) => r.revisedAt).filter(Boolean);
  return [baseDate, published, sd.sharedUpdatedAt, ...revised].filter((d) => d && d >= published).concat(baseDate).sort().at(-1);
}

export function s2Dates(sd) {
  const published = sd.publication?.status === "published" ? sd.publication.publishedAt : null;
  const latest = [sd.contentUpdatedAt, sd.sharedUpdatedAt, ...sd.rows.map((r) => r.revisedAt)].filter(Boolean).sort().at(-1);
  const modified = published && published > latest ? published : latest;
  return { published, modified, sourcesChecked: sd.sourcesCheckedAt };
}

export function loadSchoolDistrict(file = SCHOOL_FILE) {
  if (!fs.existsSync(file)) return null;
  const sd = JSON.parse(fs.readFileSync(file, "utf-8"));
  const errors = [];
  const el = new Set(sd.schools.elementary), jr = new Set(sd.schools.junior);
  for (const r of sd.rows) {
    if (!el.has(r.elementary)) errors.push(`小学校が学校一覧にありません: ${r.elementary}`);
    if (!jr.has(r.junior)) errors.push(`中学校が学校一覧にありません: ${r.junior}`);
    if (!r.label) errors.push("町丁の表記が空の行があります");
  }
  for (const s of sd.schools.elementary) if (!sd.rows.some((r) => r.elementary === s)) errors.push(`校区のない小学校: ${s}`);
  for (const s of sd.schools.junior) if (!sd.rows.some((r) => r.junior === s)) errors.push(`校区のない中学校: ${s}`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(sd.effectiveFrom ?? "")) errors.push("適用開始日がありません");
  if (!isRealDate(sd.contentUpdatedAt)) errors.push("内容の更新日（contentUpdatedAt）が無いか、実在する日付ではありません");
  if (!isRealDate(sd.sourcesCheckedAt)) errors.push("元資料の確認日（sourcesCheckedAt）が無いか、実在する日付ではありません");
  if (sd.sharedUpdatedAt != null && !isRealDate(sd.sharedUpdatedAt)) errors.push("共通の文言の更新日（sharedUpdatedAt）が実在する日付ではありません");
  for (const r of sd.rows) if (r.revisedAt != null && !isRealDate(r.revisedAt)) errors.push(`行の更新日（revisedAt）が実在する日付ではありません: ${r.label} ${r.condition ?? ""}`);
  if (errors.length) throw new Error(`data/school-district の検証エラー:\n  - ${errors.join("\n  - ")}`);
  return sd;
}

// 町丁目ごとの学校区。single：条件なしで小・中が1組に決まる。split：番（地）・号で分かれる（または要確認の行がある）。none：校区表に行がない
export function unitSchools(sd, unitName) {
  const rows = sd.rows.filter((r) => r.units.includes(unitName));
  if (rows.length === 0) return { status: "none", rows };
  const pairs = new Set(rows.map((r) => `${r.elementary}|${r.junior}`));
  const flagged = rows.some((r) => r.needsCheck);
  if (pairs.size === 1 && !flagged) return { status: "single", rows, elementary: rows[0].elementary, junior: rows[0].junior };
  return { status: "split", rows, flagged };
}

const jpDate = (ymd) => { const [y, m, d] = ymd.split("-").map(Number); return `${y}年${m}月${d}日`; };
const ext = (url, text) => `<a href="${escapeHtml(url)}" target="_blank" rel="noopener">${escapeHtml(text)}</a>`;
const cell = (tag, v, cls = "") => `<${tag}${cls ? ` class="${cls}"` : ""} style="padding:0.5rem;text-align:left;border-bottom:1px solid var(--border);">${v}</${tag}>`;
const noteFor = (sd, r) => [r.elementaryNote, r.juniorNote].filter(Boolean).map((id) => sd.specialRules.find((x) => x.id === id)).filter(Boolean);
const addressNoteHtml = (r) => (r.addressNote ? `<strong>市の回答</strong>：${escapeHtml(r.addressNote)}` : "");
const FLAG = '<strong class="gakku-flag">［要確認］</strong>';
const FLAG_INLINE = '<span class="gakku-flag">（要確認）</span>';
const schoolText = (name, note) => escapeHtml(name) + (note ? "（※）" : "");

function rowsTable(sd, rows, { withLabel = false } = {}) {
  const head = [...(withLabel ? ["町丁（校区表の表記）"] : []), "番（地）・号の条件", "小学校", "中学校", "備考"];
  const body = rows.map((r) => {
    // 指定対象の住所がない地名（市の回答）は、市の回答を要確認より先に出す
    const check = r.needsCheck ? `<strong>要確認</strong>：${escapeHtml(r.needsCheck)}` : "";
    const memo = [...(r.noDesignatedAddress ? [addressNoteHtml(r), check] : [check, addressNoteHtml(r)]), r.unitMatch === "none" ? "町丁目一覧にない地名" : ""].filter(Boolean).join("<br>");
    // 要確認の行は、スマホで横にスクロールしなくても見える「条件」の列に文字で印を付ける
    const cond = `${r.needsCheck ? `${FLAG}<br>` : ""}${escapeHtml(r.condition ?? "（全域）")}`;
    // 要確認の行は、学校名だけが確定情報に見えないよう、学校名の横にも印を付ける（備考の列はスマホでは画面の外になりやすい）
    const flagSchool = (t) => (r.needsCheck ? `${t}<br>${FLAG_INLINE}` : t);
    const cols = [...(withLabel ? [escapeHtml(r.label)] : []), cond, flagSchool(schoolText(r.elementary, r.elementaryNote)), flagSchool(schoolText(r.junior, r.juniorNote)), memo];
    const school = cols.length - 3; // 小学校・中学校の列（スマホで1文字ずつ折り返さないようにする）。最後は備考、一覧では先頭が町丁
    const cls = (i) => (i === school || i === school + 1 ? "gakku-school" : i === cols.length - 1 ? "gakku-memo" : withLabel && i === 0 ? "gakku-label" : "");
    return `<tr${withLabel ? ` data-q="${escapeHtml([r.label, ...r.units, r.elementary, r.junior].join(" "))}"` : ""}>${cols.map((c, i) => cell("td", c, cls(i))).join("")}</tr>`;
  });
  return `<div class="table-scroll">
<table class="data-table gakku-table"${withLabel ? ' id="area-table"' : ""} style="width:100%;border-collapse:collapse;font-size:0.9rem;">
<thead><tr style="background:var(--bg);">${head.map((h) => cell("th", h)).join("")}</tr></thead>
<tbody>
${body.join("\n")}
</tbody>
</table>
</div>`;
}

function specialNotesHtml(sd, ids) {
  const rules = sd.specialRules.filter((x) => ids.has(x.id));
  return rules.length ? `<ul>${rules.map((x) => `<li>※ ${escapeHtml(x.text)}</li>`).join("")}</ul>` : "";
}

function sourceHtml(sd) {
  const s = sd.sources;
  return `<p class="source-note">出典：${ext(s.districtTable.pageUrl, "宝塚市教育委員会「小中学校の校区表」")}（${escapeHtml(jpDate(sd.effectiveFrom))}から適用の地区別の校区表）、${ext(s.rule.url, s.rule.name)}。${escapeHtml(SOURCE_NOTE)}</p>`;
}


// 町名ページの「通学区域（学校区）」の中身
export function townSchoolsHtml(sd, town) {
  const items = town.units.map((u) => ({ u, s: unitSchools(sd, u.name) }));
  const ids = new Set();
  const parts = items.map(({ u, s }) => {
    s.rows.forEach((r) => noteFor(sd, r).forEach((x) => ids.add(x.id)));
    if (s.status === "single") return `<div class="rule-card"><strong>${escapeHtml(u.name)}</strong>：小学校 ${schoolText(s.elementary, s.rows[0].elementaryNote)}／中学校 ${schoolText(s.junior, s.rows[0].juniorNote)}${s.rows.filter((r) => r.addressNote).map((r) => `<br>${addressNoteHtml(r)}`).join("")}</div>`;
    if (s.status === "none") return `<div class="rule-card"><strong>${escapeHtml(u.name)}</strong>：校区表で確認できませんでした。学事課で確認してください。</div>`;
    return `<div class="rule-card"><strong>${escapeHtml(u.name)}</strong>：番（地）・号によって学校が分かれます。住所の番（地）・号まで確認してください。${s.flagged ? "<br><strong>要確認</strong>：資料によって記載が異なる部分があります。" : ""}</div>
${s.flagged ? `<p class="gakku-flag-note">${escapeHtml(FLAG_NOTE)}</p>
` : ""}${rowsTable(sd, s.rows)}`;
  });
  return `<p>宝塚市教育委員会の校区表（${escapeHtml(jpDate(sd.effectiveFrom))}から適用）による、町丁目ごとの市立小学校・中学校の通学区域です。</p>
${parts.join("\n")}
${specialNotesHtml(sd, ids)}
<div class="note-box">${escapeHtml(HOW_TO_READ)} ${escapeHtml(RULE_REVISION_NOTE)} 特別な事情がある場合の就学学校の変更・区域外就学は、${ext(sd.sources.change.url, "市の案内")}を確認してください。</div>
<p><a href="${GAKKU_PATH}">宝塚市の通学区域の一覧（全${sd.rows.length}行）→</a></p>
${sourceHtml(sd)}`;
}

// 学校区の一覧ページの本文
export function gakkuIndexBody(sd, { preview = false } = {}) {
  const dt = s2Dates(sd);
  const ids = new Set(sd.specialRules.map((x) => x.id));
  const nCheck = sd.rows.filter((r) => r.needsCheck).length;
  return `${preview ? `<p class="jf-draft" role="note">公開前の確認用ページです。検索には載せていません。</p>\n` : ""}<p class="updated-at">公開日：${dt.published ? escapeHtml(jpDate(dt.published)) : "未公開（確認用）"}　内容の更新日：${escapeHtml(jpDate(dt.modified))}　元資料の確認日：${escapeHtml(jpDate(dt.sourcesChecked))}</p>
<p class="lead">宝塚市立の小学校${sd.schools.elementary.length}校・中学校${sd.schools.junior.length}校の通学区域を、校区表（${escapeHtml(jpDate(sd.effectiveFrom))}から適用）の地区別の表のとおりに並べました。町名から探せます。</p>
<div class="note-box">${escapeHtml(HOW_TO_READ)}</div>
<div class="note-box">${escapeHtml(RULE_REVISION_NOTE)}</div>
<div id="area-filter-box" hidden>
<label for="area-filter" style="display:block;font-weight:bold;margin:0.75rem 0 0.25rem;">町名で絞り込む</label>
<input type="search" id="area-filter" placeholder="例：逆瀬川、口谷西、米谷" autocomplete="off" style="width:100%;max-width:24rem;padding:0.5rem;font-size:1rem;">
<p id="area-filter-status" role="status" aria-live="polite" style="min-height:1.2em;"></p>
</div>
${nCheck ? `<p class="gakku-flag-note">資料（地区別の校区表・学校別の校区表・規則の別表）の間で記載が一致しない${nCheck}行は、条件の欄に「［要確認］」、学校名の欄に「（要確認）」と書いています。${escapeHtml(FLAG_NOTE)}</p>
` : ""}${rowsTable(sd, sd.rows, { withLabel: true })}
<h2>特例など</h2>
${specialNotesHtml(sd, ids)}
<p>特別な事情がある場合の就学学校の変更・区域外就学は、${ext(sd.sources.change.url, "市の案内")}を確認してください。学校の統合や校区の再編は、正式に決まり施行されるまで、この一覧には反映しません。</p>
${sourceHtml(sd)}`;
}
