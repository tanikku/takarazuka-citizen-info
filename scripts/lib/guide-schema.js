// ガイドデータ（data/guides/*.json）の検証。build.js が読み込み直後に呼ぶ。
//
// 方針：
// - 現時点で検証するのは表（sections[].items の { table } 項目）だけ。
//   既存ガイドの文字列項目・小見出し・写真の書き方には手を入れない。
// - 表は任意HTMLを持てない構造化データなので、ここで形を厳格に確かめる。
import { validateGuideTable } from "./table.js";
import { validateBlocks } from "./series-blocks.js";

const CONTACT_CARD_ICONS = ["alert", "shield", "bell"];

// 任意の contactCards（冒頭の連絡先カード）。3枚以内、全項目が空でない文字列
function validateContactCards(c, errors) {
  if (c === undefined) return;
  if (!c || typeof c !== "object" || Array.isArray(c)) return errors.push("contactCards はオブジェクトにしてください");
  if (typeof c.heading !== "string" || !c.heading.trim()) errors.push("contactCards.heading は空でない文字列にしてください");
  if (c.note !== undefined && (typeof c.note !== "string" || !c.note.trim())) errors.push("contactCards.note は空でない文字列にしてください");
  if (!Array.isArray(c.cards) || c.cards.length < 1 || c.cards.length > 3) return errors.push("contactCards.cards は1〜3件にしてください");
  c.cards.forEach((card, i) => {
    for (const k of ["tag", "number", "use", "detail"]) {
      if (typeof card?.[k] !== "string" || !card[k].trim()) errors.push(`contactCards.cards[${i}].${k} は空でない文字列にしてください`);
    }
    if (!CONTACT_CARD_ICONS.includes(card?.icon)) errors.push(`contactCards.cards[${i}].icon は ${CONTACT_CARD_ICONS.join(" / ")} のいずれかにしてください`);
  });
}

const QUICK_LINK_ICONS = ["building", "newspaper", "user", "child", "ticket", "temple", "clock", "calendar", "book", "sun", "alert"];

// 任意の quickLinks（冒頭の目的別カード）。リンク先は同じページの節（sections[].id）だけ。
// 通常は3件まで。季節の総合ガイドなど、探す入口が多いページだけ many: true で8件まで使える（5件以上はスマホで2列に並ぶ）
function validateQuickLinks(q, sectionIds, errors) {
  if (q === undefined) return;
  if (!q || typeof q !== "object" || Array.isArray(q)) return errors.push("quickLinks はオブジェクトにしてください");
  if (typeof q.heading !== "string" || !q.heading.trim()) errors.push("quickLinks.heading は空でない文字列にしてください");
  if (q.many !== undefined && q.many !== true) errors.push("quickLinks.many は true だけを指定できます");
  const max = q.many === true ? 8 : 3;
  if (!Array.isArray(q.links) || q.links.length < 1 || q.links.length > max) return errors.push(`quickLinks.links は1〜${max}件にしてください`);
  q.links.forEach((l, i) => {
    for (const k of ["tag", "title", "desc"]) {
      if (typeof l?.[k] !== "string" || !l[k].trim()) errors.push(`quickLinks.links[${i}].${k} は空でない文字列にしてください`);
    }
    if (!QUICK_LINK_ICONS.includes(l?.icon)) errors.push(`quickLinks.links[${i}].icon は ${QUICK_LINK_ICONS.join(" / ")} のいずれかにしてください`);
    if (typeof l?.href !== "string" || !l.href.startsWith("#") || !sectionIds.has(l.href.slice(1))) errors.push(`quickLinks.links[${i}].href は同じページの節（#id）にしてください`);
  });
}

const CARD_KINDS = ["spot", "event", "date", "highlight"];
const CARD_ICONS = [...QUICK_LINK_ICONS, "jiin", "music", "food", "bell", "camera"];
const CALENDAR_STATES = ["open", "closed", "partial", "unknown"];
const nonEmpty = (v) => typeof v === "string" && v.trim() !== "";

// カード（{ cards }）。文字はプレーンテキスト、リンクは同じページの節（#id）・サイト内（/）・https だけ
function validateCards(c, at, sectionIds, errors) {
  if (!c || typeof c !== "object" || Array.isArray(c)) return errors.push(`${at}.cards はオブジェクトにしてください`);
  const extra = Object.keys(c).filter((k) => !["kind", "items"].includes(k));
  if (extra.length) errors.push(`${at}.cards に未知のキーがあります: ${extra.join(", ")}`);
  if (!CARD_KINDS.includes(c.kind)) errors.push(`${at}.cards.kind は ${CARD_KINDS.join(" / ")} のいずれかにしてください`);
  if (!Array.isArray(c.items) || c.items.length < 1 || c.items.length > 12) return errors.push(`${at}.cards.items は1〜12件にしてください`);
  c.items.forEach((it, i) => {
    const p = `${at}.cards.items[${i}]`;
    const unknown = Object.keys(it ?? {}).filter((k) => !["icon", "tag", "title", "meta", "text", "link"].includes(k));
    if (unknown.length) errors.push(`${p} に未知のキーがあります: ${unknown.join(", ")}`);
    for (const k of ["tag", "title", "text"]) if (!nonEmpty(it?.[k])) errors.push(`${p}.${k} は空でない文字列にしてください`);
    if (it?.meta !== undefined && !nonEmpty(it.meta)) errors.push(`${p}.meta は空でない文字列にしてください`);
    if (!CARD_ICONS.includes(it?.icon)) errors.push(`${p}.icon は ${CARD_ICONS.join(" / ")} のいずれかにしてください`);
    if (it?.link !== undefined) {
      const l = it.link;
      if (!nonEmpty(l?.text) || !nonEmpty(l?.href)) errors.push(`${p}.link は text と href を持たせてください`);
      else if (l.href.startsWith("#") ? !sectionIds.has(l.href.slice(1)) : !(l.href.startsWith("/") || l.href.startsWith("https://"))) errors.push(`${p}.link.href は同じページの節（#id）・サイト内（/）・https にしてください`);
    }
  });
}

// 営業カレンダー（{ calendar }）。列は日付、各セルは状態（記号で表示）と任意の時間
function validateCalendar(c, at, errors) {
  if (!c || typeof c !== "object" || Array.isArray(c)) return errors.push(`${at}.calendar はオブジェクトにしてください`);
  if (!nonEmpty(c.caption) || !nonEmpty(c.nameHeader)) errors.push(`${at}.calendar は caption と nameHeader を持たせてください`);
  if (!Array.isArray(c.days) || c.days.length < 1 || c.days.length > 7 || !c.days.every(nonEmpty)) return errors.push(`${at}.calendar.days は1〜7件の文字列にしてください`);
  if (!Array.isArray(c.rows) || c.rows.length < 1) return errors.push(`${at}.calendar.rows は1件以上にしてください`);
  c.rows.forEach((r, i) => {
    const p = `${at}.calendar.rows[${i}]`;
    if (!nonEmpty(r?.name)) errors.push(`${p}.name は空でない文字列にしてください`);
    if (!Array.isArray(r?.cells) || r.cells.length !== c.days.length) return errors.push(`${p}.cells は days と同じ ${c.days.length} 件にしてください`);
    r.cells.forEach((cell, j) => {
      if (!CALENDAR_STATES.includes(cell?.s)) errors.push(`${p}.cells[${j}].s は ${CALENDAR_STATES.join(" / ")} のいずれかにしてください`);
      if (cell?.t !== undefined && !nonEmpty(cell.t)) errors.push(`${p}.cells[${j}].t は空でない文字列にしてください`);
    });
  });
}

export function validateGuide(guide) {
  const errors = [];
  if (guide?.heroPhoto !== undefined && (!nonEmpty(guide.heroPhoto?.src) || !guide.heroPhoto.src.startsWith("/photos/") || !nonEmpty(guide.heroPhoto?.alt))) errors.push("heroPhoto は /photos/ の src と alt を持たせてください");
  const sectionIdSet = new Set((guide?.sections ?? []).map((s) => s?.id));
  validateContactCards(guide?.contactCards, errors);
  validateQuickLinks(guide?.quickLinks, new Set((guide?.sections ?? []).map((s) => s?.id)), errors);
  if (guide?.visual !== undefined && typeof guide.visual !== "boolean") errors.push("visual は true / false にしてください");
  (guide?.sections ?? []).forEach((section, i) => {
    (section?.items ?? []).forEach((item, j) => {
      if (!item || typeof item !== "object") return;
      const at = `sections[${i}].items[${j}]`;
      // 会話（talk）は、まどか・たからワンの吹き出し（say）だけを並べる
      if ("talk" in item) {
        if (Object.keys(item).length !== 1) errors.push(`${at} に talk 以外のキーがあります`);
        if (!Array.isArray(item.talk) || item.talk.length === 0 || !item.talk.every((b) => b?.t === "say")) errors.push(`${at}.talk は say の吹き出しを1件以上並べてください`);
        else errors.push(...validateBlocks(item.talk, `${at}.talk`));
        return;
      }
      if ("cards" in item || "calendar" in item) {
        if (Object.keys(item).length !== 1) errors.push(`${at} に cards / calendar 以外のキーがあります`);
        if ("cards" in item) validateCards(item.cards, at, sectionIdSet, errors);
        else validateCalendar(item.calendar, at, errors);
        return;
      }
      if (!("table" in item)) return;
      const extraKeys = Object.keys(item).filter((k) => k !== "table");
      if (extraKeys.length > 0) errors.push(`${at} に table 以外のキーがあります: ${extraKeys.join(", ")}`);
      validateGuideTable(item.table, `${at}.table`, errors);
    });
  });
  return { errors };
}

export function validateGuides(guides) {
  const errors = [];
  guides.forEach((guide, i) => {
    const label = typeof guide?.slug === "string" && guide.slug ? guide.slug : `guides[${i}]`;
    validateGuide(guide).errors.forEach((e) => errors.push(`${label}: ${e}`));
  });
  return { errors };
}
