// 記事データ（data/articles/*.json・data/drafts/*.json）の検証を集約する。
// promote-drafts.js（公開前）と build.js（公開記事のload後）の両方から呼び、
// Claude Codeが記事JSONを直接編集した場合の不正schemaも検出できるようにする。
//
// 方針：
// - 既存fieldの意味は変更しない。summary は従来どおり記事本文として必須。
// - 新fieldはすべて任意。未定義の既存記事はerrorにならない。
// - 文字数の下限は設けない（短くても事実が正確なら成立する記事があるため）。
import { CATEGORIES } from "../templates.js";
import { ARTICLE_STATUSES, isArticleStatus } from "./article-status.js";
import { HOME_DATE_KINDS } from "./home-news.js";
import { INDEXING_VALUES, isIndexingValue } from "./indexing.js";
import { isNonEmptyString, isHttpsUrl, validateTableCell, validateGuideTable } from "./table.js";
import { validateExplainerImage } from "./explainer-image.js";
import { validateBlocks } from "./series-blocks.js";

const REQUIRED_STRING_FIELDS = ["slug", "title", "summary", "sourceUrl", "sourceName", "publishedAt", "category", "valueScore"];
const VALUE_SCORES = new Set(["S", "A", "B", "C"]);
// 公開対象スコアの唯一の定義元。build.js / promote-drafts.js / validator が共有する。
// C評価は記事ページ自体が生成されないため、relatedArticles の参照先としても認めない。
export const PUBLISHABLE_SCORES = new Set(["S", "A", "B"]);
const CATEGORY_LABELS = new Set(CATEGORIES.map((c) => c.label));
const DESCRIPTION_WARN_LENGTH = 140;
const RELATED_ARTICLES_MAX = 3;

// YYYY-MM-DD 形式かつ実在する日付か（2026-02-30 のような値を弾く）
function isValidDateString(v) {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const [y, m, d] = v.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

// 文字列配列を検証する。存在する場合は1件以上・各要素が非空stringであること。
function validateStringArray(value, label, errors) {
  if (!Array.isArray(value)) {
    errors.push(`${label} は配列である必要があります`);
    return;
  }
  if (value.length === 0) {
    errors.push(`${label} が空です（存在する場合は1件以上必要）`);
    return;
  }
  value.forEach((v, i) => {
    if (!isNonEmptyString(v)) errors.push(`${label}[${i}] が空、または文字列ではありません`);
  });
}

// 一般質問一覧用の questions。1件ごとに予定時刻・議員名・件名（1件以上）・主な質問を必須とする
function validateQuestions(questions, label, errors) {
  if (!Array.isArray(questions) || questions.length === 0) {
    errors.push(`${label} は1件以上の配列である必要があります`);
    return;
  }
  questions.forEach((q, i) => {
    const at = `${label}[${i}]`;
    if (!q || typeof q !== "object" || Array.isArray(q)) {
      errors.push(`${at} はオブジェクトである必要があります`);
      return;
    }
    for (const key of ["time", "member", "summary"]) {
      if (!isNonEmptyString(q[key])) errors.push(`${at}.${key} が空です`);
    }
    // reading は公式名簿のふりがな（任意）。カタカナ・ひらがなと空白だけを受け付ける
    if (q.reading !== undefined && (typeof q.reading !== "string" || !/^[ァ-ヶーぁ-ゖ\s　]{1,30}$/.test(q.reading) || !q.reading.trim())) {
      errors.push(`${at}.reading はカタカナ・ひらがなの読み（30字以内）にしてください`);
    }
    if (!Array.isArray(q.titles) || q.titles.length === 0) {
      errors.push(`${at}.titles は1件以上の配列である必要があります`);
    } else {
      validateStringArray(q.titles, `${at}.titles`, errors);
    }
  });
}

const PHOTO_SRC_PATTERN = /^\/photos\/[a-z0-9][a-z0-9-]*\.webp$/;

// 現地取材写真 { src, width, height, alt, caption }。ガイドの photo と同じ形で、記事でも同じ描画を使う
function validateArticlePhoto(p, label, errors) {
  if (!p || typeof p !== "object" || Array.isArray(p)) {
    errors.push(`${label} はオブジェクトである必要があります`);
    return;
  }
  const allowed = new Set(["src", "width", "height", "alt", "caption"]);
  for (const key of Object.keys(p)) if (!allowed.has(key)) errors.push(`${label} に未知のキーがあります: ${key}`);
  if (typeof p.src !== "string" || !PHOTO_SRC_PATTERN.test(p.src)) errors.push(`${label}.src は /photos/xxx.webp 形式である必要があります: ${p.src}`);
  for (const key of ["width", "height"]) {
    if (!Number.isInteger(p[key]) || p[key] <= 0) errors.push(`${label}.${key} は正の整数である必要があります`);
  }
  if (!isNonEmptyString(p.alt)) errors.push(`${label}.alt が空です`);
  if (!isNonEmptyString(p.caption)) errors.push(`${label}.caption が空です`);
}

// 手順 { steps: [{ title, text }] }。番号付きの段階表示（2〜6段）。任意HTMLは受け付けない
function validateSteps(steps, label, errors) {
  if (!Array.isArray(steps) || steps.length < 2 || steps.length > 6) {
    errors.push(`${label} は2〜6件の配列である必要があります`);
    return;
  }
  steps.forEach((st, i) => validatePlainObject(st, ["title", "text"], `${label}[${i}]`, errors));
}

// 指定したキーだけを持ち、すべて空でない文字列のオブジェクトか
function validatePlainObject(o, keys, label, errors) {
  if (!o || typeof o !== "object" || Array.isArray(o)) {
    errors.push(`${label} はオブジェクトである必要があります`);
    return;
  }
  for (const k of Object.keys(o)) if (!keys.includes(k)) errors.push(`${label} に未知のキーがあります: ${k}`);
  for (const k of keys) if (!isNonEmptyString(o[k])) errors.push(`${label}.${k} が空です`);
}

// items は文字列（箇条書き）、{ photo }、{ table }、{ steps }、{ articleLink } の混在を認める。{ table } はその節の位置に置く2〜3列の表（ガイドの表と同じ検証・描画）。生HTMLは受け付けない
// { articleLink: slug } は本文中から詳しい解説記事へ案内する1行。参照先は relatedArticles と同じく公開対象の記事に限る
function validateSectionItems(items, label, errors, publishedSlugs) {
  if (!Array.isArray(items)) {
    errors.push(`${label} は配列である必要があります`);
    return;
  }
  if (items.length === 0) {
    errors.push(`${label} が空です（存在する場合は1件以上必要）`);
    return;
  }
  items.forEach((item, i) => {
    if (typeof item === "string") {
      if (!isNonEmptyString(item)) errors.push(`${label}[${i}] が空です`);
    } else if (item && typeof item === "object" && !Array.isArray(item) && Object.keys(item).length === 1 && "photo" in item) {
      validateArticlePhoto(item.photo, `${label}[${i}].photo`, errors);
    } else if (item && typeof item === "object" && !Array.isArray(item) && Object.keys(item).length === 1 && "table" in item) {
      validateGuideTable(item.table, `${label}[${i}].table`, errors);
    } else if (item && typeof item === "object" && !Array.isArray(item) && Object.keys(item).length === 1 && "steps" in item) {
      validateSteps(item.steps, `${label}[${i}].steps`, errors);
    } else if (item && typeof item === "object" && !Array.isArray(item) && Object.keys(item).length === 1 && "articleLink" in item) {
      if (!isNonEmptyString(item.articleLink)) errors.push(`${label}[${i}].articleLink が空、または文字列ではありません`);
      else if (publishedSlugs && !publishedSlugs.has(item.articleLink)) errors.push(`${label}[${i}].articleLink の参照先が存在しない、または公開対象ではありません: ${item.articleLink}`);
    } else {
      errors.push(`${label}[${i}] は文字列か { photo }・{ table }・{ steps }・{ articleLink } である必要があります`);
    }
  });
}

// 関連ガイドはサイト内のガイドページ（/category/<カテゴリー>/<slug>）だけを指す。表示名は recommendations.json から引く
const GUIDE_HREF_PATTERN = /^\/category\/[a-z]+\/[a-z0-9-]+$/;
const RELATED_GUIDES_MAX = 3;

function validateRelatedGuides(guides, errors) {
  if (!Array.isArray(guides) || guides.length === 0) {
    errors.push("relatedGuides は1件以上の配列である必要があります");
    return;
  }
  if (guides.length > RELATED_GUIDES_MAX) errors.push(`relatedGuides は最大${RELATED_GUIDES_MAX}件です（${guides.length}件あります）`);
  const seen = new Set();
  guides.forEach((href, i) => {
    if (typeof href !== "string" || !GUIDE_HREF_PATTERN.test(href)) errors.push(`relatedGuides[${i}] は /category/xxx/yyy 形式である必要があります: ${href}`);
    if (seen.has(href)) errors.push(`relatedGuides に重複があります: ${href}`);
    seen.add(href);
  });
}

// 節の id（冒頭の目的別カード quickLinks のリンク先）。ページ内の他の id と衝突しにくいよう英小文字始まりに限る
const SECTION_ID_PATTERN = /^[a-z][a-z0-9-]{1,40}$/;
// テンプレートが記事ページに出す固定の id。節の id と重なるとページ内リンクや aria の参照先が壊れる
const RESERVED_SECTION_IDS = new Set(["quick-links-title", "site-search-form"]);

// 冒頭の目的別カード。ガイドの quickLinks と同じ形・同じ描画で、リンク先は同じ記事の節（sections[].id）だけ
const ARTICLE_QUICK_LINK_ICONS = ["building", "newspaper", "user", "child", "ticket", "calendar", "alert", "shield"];
// 冒頭の日付の早見カード（年末年始のごみ収集など）。日付を大きく見せ、サイト内の関連ページへのリンクを添える。
// endedAfter の翌日以降は、カードの代わりに endedText を出す（ビルドした日で切り替える。案内そのものを消すのは手作業）
function validateDateCards(d, errors) {
  if (!d || typeof d !== "object" || Array.isArray(d)) return errors.push("dateCards はオブジェクトにしてください");
  for (const k of Object.keys(d)) if (!["heading", "cards", "notes", "links", "endedAfter", "endedText"].includes(k)) errors.push(`dateCards に未知のキーがあります: ${k}`);
  if (!isNonEmptyString(d.heading)) errors.push("dateCards.heading は空でない文字列にしてください");
  if (!Array.isArray(d.cards) || d.cards.length < 1 || d.cards.length > 4) return errors.push("dateCards.cards は1〜4件にしてください");
  d.cards.forEach((c, i) => {
    validatePlainObject(c, ["label", "date", "note"], `dateCards.cards[${i}]`, errors);
    for (const k of ["label", "date", "note"]) if (!isNonEmptyString(c?.[k])) errors.push(`dateCards.cards[${i}].${k} は空でない文字列にしてください`);
  });
  if (d.notes !== undefined && (!Array.isArray(d.notes) || !d.notes.every(isNonEmptyString))) errors.push("dateCards.notes は文字列の配列にしてください");
  if (d.links !== undefined) {
    if (!Array.isArray(d.links)) errors.push("dateCards.links は配列にしてください");
    else d.links.forEach((l, i) => {
      validatePlainObject(l, ["href", "text"], `dateCards.links[${i}]`, errors);
      if (typeof l?.href !== "string" || !/^\/[a-z0-9\-/#]*$/.test(l.href)) errors.push(`dateCards.links[${i}].href はサイト内の絶対パスにしてください`);
      if (!isNonEmptyString(l?.text)) errors.push(`dateCards.links[${i}].text は空でない文字列にしてください`);
    });
  }
  if ((d.endedAfter === undefined) !== (d.endedText === undefined)) errors.push("dateCards の endedAfter と endedText は両方そろえてください");
  if (d.endedAfter !== undefined && !isValidDateString(d.endedAfter)) errors.push("dateCards.endedAfter は YYYY-MM-DD の日付にしてください");
  if (d.endedText !== undefined && !isNonEmptyString(d.endedText)) errors.push("dateCards.endedText は空でない文字列にしてください");
}

function validateArticleQuickLinks(q, sections, errors) {
  if (!q || typeof q !== "object" || Array.isArray(q)) return errors.push("quickLinks はオブジェクトにしてください");
  for (const k of Object.keys(q)) if (k !== "heading" && k !== "links") errors.push(`quickLinks に未知のキーがあります: ${k}`);
  if (!isNonEmptyString(q.heading)) errors.push("quickLinks.heading は空でない文字列にしてください");
  if (!Array.isArray(q.links) || q.links.length < 1 || q.links.length > 4) return errors.push("quickLinks.links は1〜4件にしてください");
  const ids = new Set((Array.isArray(sections) ? sections : []).map((s) => s?.id).filter(Boolean));
  q.links.forEach((l, i) => {
    validatePlainObject(l, ["icon", "tag", "title", "desc", "href"], `quickLinks.links[${i}]`, errors);
    if (!ARTICLE_QUICK_LINK_ICONS.includes(l?.icon)) errors.push(`quickLinks.links[${i}].icon は ${ARTICLE_QUICK_LINK_ICONS.join(" / ")} のいずれかにしてください`);
    if (typeof l?.href !== "string" || !l.href.startsWith("#") || !ids.has(l.href.slice(1))) errors.push(`quickLinks.links[${i}].href は同じ記事の節（#id）にしてください`);
  });
}

function validateSections(sections, errors, publishedSlugs) {
  if (!Array.isArray(sections)) {
    errors.push("sections は配列である必要があります");
    return;
  }
  if (sections.length === 0) {
    errors.push("sections が空です（存在する場合は1件以上必要）");
    return;
  }
  const ids = new Set();
  sections.forEach((s, i) => {
    const at = `sections[${i}]`;
    if (!s || typeof s !== "object" || Array.isArray(s)) {
      errors.push(`${at} はオブジェクトである必要があります`);
      return;
    }
    if (!isNonEmptyString(s.heading)) errors.push(`${at}.heading が空です`);

    const hasParagraphs = s.paragraphs !== undefined;
    const hasItems = s.items !== undefined;
    const hasQuestions = s.questions !== undefined;
    const hasFaq = s.faq !== undefined;
    if (s.id !== undefined) {
      if (typeof s.id !== "string" || !SECTION_ID_PATTERN.test(s.id)) errors.push(`${at}.id は英小文字で始まる英小文字・数字・ハイフンにしてください: ${s.id}`);
      else if (RESERVED_SECTION_IDS.has(s.id)) errors.push(`${at}.id はページが使う id と重なるため使えません: ${s.id}`);
      else if (ids.has(s.id)) errors.push(`sections の id が重複しています: ${s.id}`);
      else ids.add(s.id);
    }
    if (s.collapsed !== undefined && !isNonEmptyString(s.collapsed)) errors.push(`${at}.collapsed は折りたたみの見出し（空でない文字列）にしてください`);
    // 見出しだけのsection・中身が0件のsectionを禁止する
    if (!hasParagraphs && !hasItems && !hasQuestions && !hasFaq) {
      errors.push(`${at} に paragraphs も items も questions も faq もありません（見出しのみのsectionは作成できません）`);
      return;
    }
    if (hasFaq) {
      if (!Array.isArray(s.faq) || s.faq.length === 0) errors.push(`${at}.faq は1件以上の配列である必要があります`);
      else s.faq.forEach((f, j) => validatePlainObject(f, ["q", "a"], `${at}.faq[${j}]`, errors));
    }
    if (hasParagraphs) validateStringArray(s.paragraphs, `${at}.paragraphs`, errors);
    if (hasItems) validateSectionItems(s.items, `${at}.items`, errors, publishedSlugs);
    if (hasQuestions) validateQuestions(s.questions, `${at}.questions`, errors);
  });
}

// publishedSlugs が渡されたときのみ参照先を検証する。
// 参照先は「公開対象（S/A/B）として存在する記事」でなければならない（C評価はページが生成されず404になる）
function validateRelatedArticles(related, article, publishedSlugs, errors) {
  if (!Array.isArray(related)) {
    errors.push("relatedArticles は配列である必要があります");
    return;
  }
  if (related.length === 0) {
    errors.push("relatedArticles が空です（存在する場合は1件以上必要）");
    return;
  }
  if (related.length > RELATED_ARTICLES_MAX) {
    errors.push(`relatedArticles は最大${RELATED_ARTICLES_MAX}件です（${related.length}件あります）`);
  }
  const seen = new Set();
  related.forEach((slug, i) => {
    if (!isNonEmptyString(slug)) {
      errors.push(`relatedArticles[${i}] が空、または文字列ではありません`);
      return;
    }
    if (slug === article.slug) errors.push(`relatedArticles[${i}] が自分自身（${slug}）を参照しています`);
    if (seen.has(slug)) errors.push(`relatedArticles に重複したslugがあります: ${slug}`);
    seen.add(slug);
    if (publishedSlugs && !publishedSlugs.has(slug)) {
      errors.push(`relatedArticles の参照先が存在しない、または公開対象ではありません（C評価は参照できません）: ${slug}`);
    }
  });
}

// 主出典(sourceUrl)と同じURLの重複は error とする。
// 主出典は記事末尾に必ず表示されるため、sources に同じURLを入れると同一リンクが二重に並び、
// 「追加出典」という表示上の意味と矛盾するため。
function validateSources(sources, article, errors) {
  if (!Array.isArray(sources)) {
    errors.push("sources は配列である必要があります");
    return;
  }
  if (sources.length === 0) {
    errors.push("sources が空です（存在する場合は1件以上必要）");
    return;
  }
  const seen = new Set();
  sources.forEach((s, i) => {
    const at = `sources[${i}]`;
    if (!s || typeof s !== "object" || Array.isArray(s)) {
      errors.push(`${at} はオブジェクトである必要があります`);
      return;
    }
    if (!isHttpsUrl(s.url)) errors.push(`${at}.url が https:// の有効なURLではありません: ${s.url}`);
    if (!isNonEmptyString(s.label)) errors.push(`${at}.label が空です`);
    if (isNonEmptyString(s.url)) {
      if (s.url === article.sourceUrl) errors.push(`${at}.url が主出典(sourceUrl)と同じです: ${s.url}`);
      if (seen.has(s.url)) errors.push(`sources に重複したURLがあります: ${s.url}`);
      seen.add(s.url);
    }
  });
}

function validateComparisonTables(tables, errors) {
  if (!Array.isArray(tables)) {
    errors.push("comparisonTables は配列である必要があります");
    return;
  }
  tables.forEach((t, i) => {
    const at = `comparisonTables[${i}]`;
    if (!t || typeof t !== "object" || Array.isArray(t)) {
      errors.push(`${at} はオブジェクトである必要があります`);
      return;
    }
    if (!Array.isArray(t.headers) || t.headers.length === 0) {
      errors.push(`${at}.headers が空、または配列ではありません`);
      return;
    }
    if (!Array.isArray(t.rows)) {
      errors.push(`${at}.rows が配列ではありません`);
      return;
    }
    t.rows.forEach((row, j) => {
      if (!Array.isArray(row)) {
        errors.push(`${at}.rows[${j}] が配列ではありません`);
        return;
      }
      if (row.length !== t.headers.length) {
        errors.push(`${at}.rows[${j}] の列数(${row.length})が headers(${t.headers.length})と一致しません`);
      }
      row.forEach((cell, k) => validateTableCell(cell, `${at}.rows[${j}][${k}]`, errors));
    });
    if (t.sourceUrl !== undefined && !isHttpsUrl(t.sourceUrl)) {
      errors.push(`${at}.sourceUrl が https:// の有効なURLではありません: ${t.sourceUrl}`);
    }
    if (t.align !== undefined && t.align !== "left") {
      errors.push(`${at}.align は "left" のみ指定できます: ${t.align}`);
    }
  });
}

/**
 * 記事1件を検証する。
 * @param {object} article 記事データ
 * @param {{publishedSlugs?: Set<string>}} [context] publishedSlugs を渡すと relatedArticles の参照先を検証する（公開対象S/A/Bのslug集合）
 * @returns {{errors: string[], warnings: string[]}}
 */
export function validateArticle(article, context = {}) {
  const errors = [];
  const warnings = [];
  const { publishedSlugs } = context;

  if (!article || typeof article !== "object" || Array.isArray(article)) {
    return { errors: ["記事データがオブジェクトではありません"], warnings };
  }

  // --- 既存fieldの検証（117記事すべてが現時点で満たしている条件のみ） ---
  for (const key of REQUIRED_STRING_FIELDS) {
    if (!isNonEmptyString(article[key])) errors.push(`${key} が未設定、または空です`);
  }
  if (article.sourceUrl !== undefined && !isHttpsUrl(article.sourceUrl)) {
    errors.push(`sourceUrl が https:// の有効なURLではありません: ${article.sourceUrl}`);
  }
  if (article.publishedAt !== undefined && !isValidDateString(article.publishedAt)) {
    errors.push(`publishedAt が YYYY-MM-DD 形式の実在する日付ではありません: ${article.publishedAt}`);
  }
  if (article.category !== undefined && !CATEGORY_LABELS.has(article.category)) {
    errors.push(`category が定義済みカテゴリーではありません: ${article.category}`);
  }
  if (article.valueScore !== undefined && !VALUE_SCORES.has(article.valueScore)) {
    errors.push(`valueScore は S / A / B / C のいずれかです: ${article.valueScore}`);
  }

  // --- 新field（存在するときのみ検証。未定義の既存記事はここを一切通らない） ---
  if (article.description !== undefined) {
    if (!isNonEmptyString(article.description)) {
      errors.push("description が空、または文字列ではありません");
    } else if (article.description.length > DESCRIPTION_WARN_LENGTH) {
      warnings.push(`description が${article.description.length}字あります（検索結果の表示上は${DESCRIPTION_WARN_LENGTH}字以内が目安）`);
    }
  }

  if (article.updatedAt !== undefined) {
    if (!isValidDateString(article.updatedAt)) {
      errors.push(`updatedAt が YYYY-MM-DD 形式の実在する日付ではありません: ${article.updatedAt}`);
    } else if (isValidDateString(article.publishedAt) && article.updatedAt < article.publishedAt) {
      errors.push(`updatedAt(${article.updatedAt})が publishedAt(${article.publishedAt})より前です`);
    }
  }

  if (article.status !== undefined && !isArticleStatus(article.status)) {
    errors.push(`status は ${ARTICLE_STATUSES.join(" / ")} のいずれかです: ${article.status}`);
  }
  if (article.statusDate !== undefined) {
    if (!isValidDateString(article.statusDate)) {
      errors.push(`statusDate が YYYY-MM-DD 形式の実在する日付ではありません: ${article.statusDate}`);
    }
    // 日付は「いつ終了・受付終了・復旧したか」を表すため、状態が終わっていない記事には意味を持たない
    if (article.status === undefined || article.status === "active") {
      errors.push("statusDate は status が ended / closed / resolved のときだけ設定できます");
    }
  }

  // トップ「注目・新着ニュース」に「近づいている日付」として載せるための、編集者が明示する日付（lib/home-news.js）。
  // eventDates は催しの日付・募集期間・締切などが混在していて意味を読み取れないため、選定には使わない。
  if (article.homeDate !== undefined) {
    const h = article.homeDate;
    if (typeof h !== "object" || h === null || Array.isArray(h)) {
      errors.push("homeDate は { kind, date, endDate? } のオブジェクトである必要があります");
    } else {
      for (const key of Object.keys(h)) if (!["kind", "date", "endDate"].includes(key)) errors.push(`homeDate に未知のキーがあります: ${key}`);
      if (!HOME_DATE_KINDS.includes(h.kind)) errors.push(`homeDate.kind は ${HOME_DATE_KINDS.join(" / ")} のいずれかです: ${h.kind}`);
      if (!isValidDateString(h.date)) errors.push(`homeDate.date が YYYY-MM-DD 形式の実在する日付ではありません: ${h.date}`);
      if (h.endDate !== undefined) {
        if (!isValidDateString(h.endDate)) errors.push(`homeDate.endDate が YYYY-MM-DD 形式の実在する日付ではありません: ${h.endDate}`);
        else if (isValidDateString(h.date) && h.endDate <= h.date) errors.push("homeDate.endDate は homeDate.date より後の日付にしてください（単日なら省略）");
      }
    }
  }

  // 通常（index）は未設定で表す。"index" を明示する値は持たせない
  if (article.indexing !== undefined && !isIndexingValue(article.indexing)) {
    errors.push(`indexing は未設定（通常どおりindex）または ${INDEXING_VALUES.join(" / ")} です: ${article.indexing}`);
  }

  if (article.sections !== undefined) validateSections(article.sections, errors, publishedSlugs);
  if (article.quickLinks !== undefined) validateArticleQuickLinks(article.quickLinks, article.sections, errors);
  if (article.dateCards !== undefined) validateDateCards(article.dateCards, errors);
  if (article.relatedArticles !== undefined) validateRelatedArticles(article.relatedArticles, article, publishedSlugs, errors);
  if (article.sources !== undefined) validateSources(article.sources, article, errors);
  if (article.comparisonTables !== undefined) validateComparisonTables(article.comparisonTables, errors);
  if (article.explainerImage !== undefined) errors.push(...validateExplainerImage(article.explainerImage));
  if (article.relatedGuides !== undefined) validateRelatedGuides(article.relatedGuides, errors);
  if (article.keyPoints !== undefined) {
    if (!Array.isArray(article.keyPoints) || article.keyPoints.length < 1 || article.keyPoints.length > 5 || article.keyPoints.some((p) => typeof p !== "string" || p.trim() === "")) {
      errors.push("keyPoints は空でない文字列の配列（1〜5件）である必要があります");
    }
  }
  // 案内役の吹き出し（任意）。「宝塚の実力」の say ブロックだけを1〜4件まで使える
  if (article.guideTalk !== undefined) {
    if (!Array.isArray(article.guideTalk) || article.guideTalk.length < 1 || article.guideTalk.length > 4 || article.guideTalk.some((b) => b?.t !== "say")) {
      errors.push("guideTalk は say ブロック（t: \"say\"）の配列（1〜4件）である必要があります");
    } else {
      errors.push(...validateBlocks(article.guideTalk, "guideTalk"));
    }
  }
  if (article.keyPointsTitle !== undefined) {
    if (typeof article.keyPointsTitle !== "string" || article.keyPointsTitle.trim() === "" || article.keyPointsTitle.length > 30) {
      errors.push("keyPointsTitle は1〜30字の文字列である必要があります");
    } else if (article.keyPoints === undefined) {
      errors.push("keyPointsTitle は keyPoints と一緒に設定してください");
    }
  }
  // 店舗・団体の依頼で掲載した記事（PR）の説明。設定すると、記事の冒頭と一覧に PR と表示し、外部リンクに rel="sponsored" を付ける
  if (article.prNotice !== undefined && (!isNonEmptyString(article.prNotice) || article.prNotice.length > 150)) {
    errors.push("prNotice は1〜150字の文字列である必要があります");
  }
  // 制作区分（任意）。field＝宝塚Todayの現地取材、research＝宝塚Todayの独自の調査・計算。未設定の記事は従来どおり出典元の表示。
  // PR記事は prNotice で決まるので、ここには書かない。note は記事冒頭の1行（取材日など）
  if (article.production !== undefined) {
    const p = article.production;
    if (!p || typeof p !== "object" || Array.isArray(p) || !["field", "research"].includes(p.kind)) errors.push('production.kind は "field"（取材）か "research"（調べ）です');
    else if (p.note !== undefined && (!isNonEmptyString(p.note) || p.note.length > 80)) errors.push("production.note は1〜80字の文字列です");
    else if (Object.keys(p).some((k) => !["kind", "note"].includes(k))) errors.push("production に使えるのは kind と note だけです");
    else if (article.prNotice !== undefined) errors.push("PR記事（prNotice）には production を付けません");
  }
  if (article.ogImage !== undefined && (typeof article.ogImage !== "string" || !PHOTO_SRC_PATTERN.test(article.ogImage))) {
    errors.push(`ogImage は /photos/xxx.webp 形式である必要があります: ${article.ogImage}`);
  }

  return { errors, warnings };
}

/**
 * 記事群から「公開対象（S/A/B）」のslug集合を作る。
 * relatedArticles の検証・title解決の両方でこの集合を使い、対象がずれないようにする。
 * @param {object[]} articles
 * @returns {Set<string>}
 */
export function publishableSlugsOf(articles) {
  return new Set(
    articles.filter((a) => PUBLISHABLE_SCORES.has(a?.valueScore) && isNonEmptyString(a?.slug)).map((a) => a.slug)
  );
}

/**
 * 記事一覧をまとめて検証する。
 * relatedArticles の参照先は、渡された記事のうち公開対象（S/A/B）のslugだけで解決する。
 * @param {object[]} articles
 * @returns {{errors: string[], warnings: string[]}} メッセージにはslug（無ければindex）を前置する
 */
export function validateArticles(articles) {
  const publishedSlugs = publishableSlugsOf(articles);
  const errors = [];
  const warnings = [];
  articles.forEach((article, i) => {
    const label = isNonEmptyString(article?.slug) ? article.slug : `articles[${i}]`;
    const result = validateArticle(article, { publishedSlugs });
    result.errors.forEach((e) => errors.push(`${label}: ${e}`));
    result.warnings.forEach((w) => warnings.push(`${label}: ${w}`));
  });
  return { errors, warnings };
}

export const ARTICLE_SCHEMA_LIMITS = {
  RELATED_ARTICLES_MAX,
  DESCRIPTION_WARN_LENGTH,
};
