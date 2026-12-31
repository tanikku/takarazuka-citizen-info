// まちカルテ S1：町丁目マスタ（data/area-master/takarazuka.json）の検証と、町名ページの組み立て。
// マスタは scripts/update-area-master.js が宝塚市の公開資料から作る。ここでは推測で情報を補わない。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { escapeHtml } from "../templates.js";
import { areaNenmatsuNoteHtml } from "./nenmatsu-gomi.js";

export const MASTER_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "data", "area-master", "takarazuka.json");

export function loadMaster(file = MASTER_FILE) {
  if (!fs.existsSync(file)) return null;
  const master = JSON.parse(fs.readFileSync(file, "utf-8"));
  const errors = validateMaster(master);
  if (errors.length > 0) throw new Error(`data/area-master の検証エラー:\n  - ${errors.join("\n  - ")}`);
  return master;
}

export function validateMaster(m) {
  const errors = [];
  const units = m.towns.flatMap((t) => t.units);
  const names = units.map((u) => u.name);
  const dup = names.filter((n, i) => names.indexOf(n) !== i);
  if (dup.length) errors.push(`町丁目名が重複しています: ${[...new Set(dup)].join("、")}`);
  const slugs = m.towns.map((t) => t.slug);
  if (new Set(slugs).size !== slugs.length) errors.push("町名のURL識別子が重複しています");
  for (const t of m.towns) if (!/^[a-z][a-z-]*$/.test(t.slug)) errors.push(`URL識別子が不正です: ${t.town} → ${t.slug}`);
  const sum = (k) => units.reduce((a, u) => a + (u[k] ?? 0), 0);
  if (m.total.population - sum("population") !== m.suppressedRemainder.population) errors.push("人口の合計が市全体の値と合いません");
  if (m.total.households - sum("households") !== m.suppressedRemainder.households) errors.push("世帯数の合計が市全体の値と合いません");
  if (m.suppressedRemainder.population < 0 || m.suppressedRemainder.households < 0) errors.push("秘匿分が負の値です");
  for (const u of units) {
    for (const g of u.garbage) if (!m.garbage[g] || !m.garbage[g].units.includes(u.name)) errors.push(`ごみ区分の対応が不正です: ${u.name}`);
    if (u.suppressed && u.population !== null) errors.push(`秘匿の町丁目に数値があります: ${u.name}`);
  }
  for (const k of ["population", "garbage", "parks", "shelters"]) {
    const s = m.sources?.[k];
    if (!s || !String(s.url ?? "").startsWith("https://")) errors.push(`出典 ${k} の URL がありません`);
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(m.sources?.population?.asOf ?? "")) errors.push("人口の基準日がありません");
  return errors;
}

export const townPath = (town) => `/area/${town.slug}/`;
export const PUBLISH_FILE = path.join(path.dirname(MASTER_FILE), "publish.json");

// 段階公開：publish.json に載せた町名だけを公開する。載っているのに条件を満たさない・存在しない町名はビルドを止める
export function publishedTowns(master, file = PUBLISH_FILE) {
  const qualifying = master.towns.filter((t) => townQualifies(t, master));
  if (!fs.existsSync(file)) return { published: [], preview: qualifying };
  const list = JSON.parse(fs.readFileSync(file, "utf-8")).published ?? [];
  const errors = [];
  if (new Set(list).size !== list.length) errors.push("publish.json に重複があります");
  for (const slug of list) {
    const t = master.towns.find((x) => x.slug === slug);
    if (!t) errors.push(`publish.json の町名がマスタにありません: ${slug}`);
    else if (!townQualifies(t, master)) errors.push(`publish.json の町名が公開条件を満たしていません: ${slug}`);
  }
  if (errors.length) throw new Error(errors.join(" / "));
  return { published: qualifying.filter((t) => list.includes(t.slug)), preview: qualifying.filter((t) => !list.includes(t.slug)) };
}

// 町名ページを公開してよいか：人口（非公表でない値）が1つ以上あり、ごみ収集日が1つ以上の町丁目で決まり、
// さらに町内の公園か避難所が1つ以上あること。満たさない町名は一覧にだけ載せ、個別ページは作らない（中身の薄いページを作らないため）
export function townQualifies(town, master) {
  const hasPopulation = town.units.some((u) => typeof u.population === "number");
  const hasGarbage = town.units.some((u) => u.garbage.length > 0);
  const f = townFacts(master, town);
  return hasPopulation && hasGarbage && f.parks.length + f.shelters.length > 0;
}

export function townFacts(master, town) {
  const unitNames = new Set(town.units.map((u) => u.name));
  const garbageIdx = [...new Set(town.units.flatMap((u) => u.garbage))].sort((a, b) => a - b);
  return {
    garbage: garbageIdx.map((i) => ({ ...master.garbage[i], unitsHere: master.garbage[i].units.filter((n) => unitNames.has(n)) })),
    parks: master.parks.filter((p) => unitNames.has(p.unit)),
    shelters: master.shelters.filter((s) => unitNames.has(s.unit)),
    population: town.units.reduce((a, u) => a + (u.population ?? 0), 0),
    households: town.units.reduce((a, u) => a + (u.households ?? 0), 0),
  };
}

const fmt = (n) => (typeof n === "number" ? n.toLocaleString("ja-JP") : "");
export const jpDate = (ymd) => {
  const [y, m, d] = ymd.split("-").map(Number);
  return `${y}年${m}月${d}日`;
};
export const jpMonthEnd = (ymd) => {
  const [y, m] = ymd.split("-").map(Number);
  return `${y}年${m}月末`;
};
const displayLabel = (label) => label.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/\(コンテナ収集箇所\)$/, "");
const ext = (url, text) => `<a href="${escapeHtml(url)}" target="_blank" rel="noopener">${escapeHtml(text)}</a>`;

export function table(headers, rows, rawCols = []) {
  const cell = (tag, v, i) => `<${tag} style="padding:0.5rem;text-align:left;border-bottom:1px solid var(--border);">${rawCols.includes(i) ? v : escapeHtml(v)}</${tag}>`;
  return `<div class="table-scroll">
<table class="data-table" style="width:100%;border-collapse:collapse;font-size:0.9rem;">
<thead><tr style="background:var(--bg);">${headers.map((h, i) => cell("th", h, -1)).join("")}</tr></thead>
<tbody>
${rows.map((r) => `<tr>${r.map((c, i) => cell("td", c, i)).join("")}</tr>`).join("\n")}
</tbody>
</table>
</div>`;
}

function populationCell(u) {
  if (!u.inPopulationTable) return ["人口統計に行なし", "", ""];
  if (u.suppressed) return ["市が非公表（少数のため）", "", u.areaHa === null ? "" : String(u.areaHa)];
  return [fmt(u.households), fmt(u.population), u.areaHa === null ? "" : String(u.areaHa)];
}

// 町名ページの本文（パンくず・見出しは呼び出し側）。icon/section は build-area.js のものを受け取る
// populationHistoryHtml：世帯数・人口の推移（試作。対象の町だけ。ほかの町は空文字で従来と同一）
export function townSectionsHtml(master, town, { section, detailCards = "", mapLinksHtml = "", populationHistoryHtml = "", schoolsHtml = "", todayKey = null }) {
  const f = townFacts(master, town);
  const src = master.sources;
  const parts = [];

  parts.push(
    section(
      "population",
      "building",
      "町丁目ごとの世帯数・人口",
      `${table(["町丁目", "世帯数", "人口", "面積（ha）"], town.units.map((u) => [u.name, ...populationCell(u)]))}
<p class="source-note">出典：${ext(src.population.pageUrl, src.population.name)}（${escapeHtml(jpMonthEnd(src.population.asOf))}時点の住民基本台帳。数値が極めて少ない地区は市が非公表にしています）</p>`,
    ),
  );
  if (populationHistoryHtml) parts.push(populationHistoryHtml);
  if (mapLinksHtml) parts.push(section("map", "building", "地図で見る（外部サイト）", mapLinksHtml));

  if (f.garbage.length > 0) {
    // 通常の収集日を先に、一部の集積場所だけが対象の「コンテナ収集箇所」を後に並べる
    const ordered = [...f.garbage.filter((g) => !g.container), ...f.garbage.filter((g) => g.container)];
    const headingOf = (g) => (g.container ? `${displayLabel(g.label)}のコンテナ収集箇所（市の案内による区分）` : displayLabel(g.label));
    // 年末年始の特別日程（共通の案内）。通常の収集日の表とは分けて、表の前に出す
    const nenmatsuHtml = areaNenmatsuNoteHtml(ordered.map((g) => ({ heading: headingOf(g), schedule: g.schedule })), todayKey, escapeHtml);
    const blocks = ordered.map((g) => {
      const heading = headingOf(g);
      return `<div class="rule-card"><strong>${escapeHtml(heading)}</strong>${g.unitsHere.length < g.units.length || g.units.length > 1 ? `<br>対象：${escapeHtml(g.units.join("・"))}` : ""}</div>
${table(["ごみの種類", "収集日"], g.schedule.map((s) => [s.type, s.days]))}
<p>月ごとの収集日：${ext(g.url, `ごみの日カレンダー（${heading}）`)}</p>`;
    });
    const hasContainer = f.garbage.some((g) => g.container);
    const missing = town.units.filter((u) => u.garbage.length === 0).map((u) => u.name);
    parts.push(
      section(
        "garbage",
        "calendar",
        "ごみの収集日",
        `${nenmatsuHtml}${hasContainer ? `<div class="note-box">この町には、市が「コンテナ収集箇所」として別の収集日を案内している場所があります。お住まいの集積場所がどちらに当たるかは、宝塚市クリーンセンターの案内でご確認ください。</div>\n` : ""}${blocks.join("\n")}
${missing.length ? `<p>${escapeHtml(missing.join("・"))}は、市のごみカレンダーで町名を確認できませんでした。</p>\n` : ""}<p class="source-note">出典：${ext(src.garbage.url, src.garbage.name)}（${escapeHtml(src.garbage.fiscalYear ?? "")}年度、${escapeHtml(jpDate(src.garbage.retrievedAt))}確認）</p>`,
      ),
    );
  }

  if (f.parks.length > 0) {
    parts.push(
      section(
        "parks",
        "sun",
        `町内の公園（${f.parks.length}か所）`,
        `${table(["公園", "位置（条例の表記）"], f.parks.map((p) => [p.name, p.address]))}
<p class="source-note">出典：${ext(src.parks.url, src.parks.name)}（${escapeHtml(jpDate(src.parks.retrievedAt))}確認。位置は条例の表記のままで、住居表示と異なる場合があります）</p>`,
      ),
    );
  }

  if (f.shelters.length > 0) {
    parts.push(
      section(
        "shelters",
        "alert",
        "町内にある避難所・避難地",
        `<div class="disclosure-box">この町の中に所在地がある施設・場所の一覧です。この町に住む人の避難先として市が指定しているという意味ではありません。災害の種類や状況によって開設される避難所は異なるため、避難するときは宝塚市の最新の避難所開設情報を確認してください。</div>
${table(["施設・場所", "区分", "浸水時の開設", "土砂災害時の開設", "所在地"], f.shelters.map((s) => [s.name + (s.notes?.length ? "（※）" : ""), s.district ? `${s.type}（${s.district}）` : s.type, s.flood, s.landslide, s.address]))}
${f.shelters.some((s) => s.notes?.length) ? `<ul>${f.shelters.filter((s) => s.notes?.length).map((s) => `<li>${escapeHtml(s.name)}：${escapeHtml(s.notes.join("／"))}（市の一覧の注記）</li>`).join("")}</ul>` : ""}
<p class="source-note">出典：${ext(src.shelters.url, src.shelters.name)}（${src.shelters.updatedAt ? `${escapeHtml(jpDate(src.shelters.updatedAt))}更新、` : ""}${escapeHtml(jpDate(src.shelters.retrievedAt))}確認）</p>
<p class="source-note">〇・×は、市の一覧の「浸水時の開設」「土砂災害時の開設」欄の表示です。〇はその災害のときに開設の対象となる施設、×は対象とならない施設を表し、いま開設しているという意味ではありません。市は、避難所を開設するときはホームページや安心メールなどで知らせるとしています。ただし、安心メールは2026年10月31日からメールの配信を停止しています（再開の時期は未定、2027年1月1日確認）。代わりの受け取り方は、<a href="/category/bosai/guide#info">防災ガイド</a>にまとめています。</p>`,
      ),
    );
  } else {
    // 一覧に町内の施設が無い町。節ごと消すと「載せ忘れ」か「無い」か分からないので、無いことと確かめ方だけを書く（近くの避難所は推測で挙げない）
    parts.push(
      section(
        "shelters",
        "alert",
        "避難所・避難地",
        `<p>市の避難所・避難地等一覧には、${escapeHtml(town.town)}の中に所在地がある施設・場所は載っていません。周辺の町の避難所は、${ext(src.shelters.url, "市の一覧")}で探せます。</p>
<div class="disclosure-box">災害の種類や状況によって開設される避難所は異なるため、避難するときは宝塚市の最新の避難所開設情報を確認してください。</div>
<p class="source-note">出典：${ext(src.shelters.url, src.shelters.name)}（${src.shelters.updatedAt ? `${escapeHtml(jpDate(src.shelters.updatedAt))}更新、` : ""}${escapeHtml(jpDate(src.shelters.retrievedAt))}確認）</p>`,
      ),
    );
  }

  parts.push(
    section(
      "schools",
      "book",
      "通学区域（学校区）",
      schoolsHtml || `<p>宝塚市の通学区域は、町丁目ではなく番地で分かれている場合があり、指定校の変更などの運用もあります。このページでは、町丁目から学校を決めて表示することはしていません。お住まいの番地で、${ext(src.schools.url, "宝塚市立小学校及び中学校の指定に関する規則")}と${ext(src.schools.pageUrl, "市の通学区域の案内")}をご確認ください。</p>`,
    ),
  );

  if (detailCards) parts.push(section("detail", "newspaper", "くわしいまちカルテ", detailCards));
  return parts.join("\n");
}

export function townDescription(master, town) {
  const f = townFacts(master, town);
  const items = ["町丁目ごとの世帯数・人口"];
  if (f.garbage.length) items.push("ごみの収集日");
  if (f.parks.length) items.push(`町内の公園${f.parks.length}か所`);
  if (f.shelters.length) items.push("町内にある避難所・避難地");
  return `宝塚市${town.town}の${items.join("、")}を、宝塚市の公開資料から整理しました（人口は${jpMonthEnd(master.sources.population.asOf)}時点）。`;
}

// 一覧ページの表（全町丁目）。検索用に data-q を付ける
export function indexTableHtml(master, publishedSlugs) {
  const rows = master.towns.map((t) => {
    const f = townFacts(master, t);
    const name = publishedSlugs.has(t.slug) ? `<a class="area-town-link" href="${escapeHtml(townPath(t))}">${escapeHtml(t.town)}<span class="area-town-arrow" aria-hidden="true">›</span></a>` : escapeHtml(t.town);
    const units = t.units.length > 1 || t.units[0].chome !== null ? t.units.map((u) => (u.chome === null ? u.name : `${u.chome}丁目`)).join("・") : "—";
    const q = [t.town, ...t.units.map((u) => u.name)].join(" ");
    const garbage = publishedSlugs.has(t.slug)
      ? t.units.every((u) => u.garbage.length > 0) ? "掲載" : "一部掲載"
      : f.garbage.length
        ? f.garbage.map((g) => `<a href="${escapeHtml(g.url)}" target="_blank" rel="noopener">市のカレンダー${f.garbage.length > 1 ? `（${escapeHtml(g.label)}）` : ""}</a>`).join("<br>")
        : "—";
    const anyPop = t.units.some((u) => typeof u.population === "number");
    const popText = anyPop ? fmt(f.population) + (t.units.some((u) => u.suppressed) ? "＋非公表分" : "") : t.units.some((u) => u.suppressed) ? "非公表" : "—";
    const hhText = anyPop ? fmt(f.households) : popText === "非公表" ? "非公表" : "—";
    return `<tr data-q="${escapeHtml(q)}"><td style="padding:0.5rem;border-bottom:1px solid var(--border);">${name}</td><td style="padding:0.5rem;border-bottom:1px solid var(--border);">${escapeHtml(units)}</td><td style="padding:0.5rem;border-bottom:1px solid var(--border);text-align:right;">${escapeHtml(hhText)}</td><td style="padding:0.5rem;border-bottom:1px solid var(--border);text-align:right;">${escapeHtml(popText)}</td><td style="padding:0.5rem;border-bottom:1px solid var(--border);">${garbage}</td></tr>`;
  });
  return `<div class="table-scroll">
<table class="data-table" id="area-table" style="width:100%;border-collapse:collapse;font-size:0.9rem;">
<thead><tr style="background:var(--bg);"><th style="padding:0.5rem;text-align:left;">町名</th><th style="padding:0.5rem;text-align:left;">町丁目</th><th style="padding:0.5rem;text-align:right;">世帯数</th><th style="padding:0.5rem;text-align:right;">人口</th><th style="padding:0.5rem;text-align:left;">ごみ収集日</th></tr></thead>
<tbody>
${rows.join("\n")}
</tbody>
</table>
</div>`;
}

// 一覧ページの冒頭：全町丁目の一覧・町名ページ（標準）・先行版の詳しいページの違いと、ランキングへのカード（件数はデータから）
export function indexIntro(master, published, areas, age, rankingPath) {
  const units = master.towns.reduce((n, t) => n + t.units.length, 0);
  const townSlugs = new Set(published.map((t) => t.slug));
  const detail = areas.filter((a) => townSlugs.has(a.district.slug));
  const detailText = detail.length
    ? `${detail.map((a) => a.name).join("・")}には、投票所・子育て施設・AEDなども載せた先行版の詳しいページがあり、${[...new Set(detail.map((a) => a.district.name))].join("・")}の町名ページから移動できます。`
    : "";
  const lead = `宝塚市の全${units}町丁目（${master.towns.length}町名）の世帯数・人口を一覧にしています。うち${published.length}町名は、町名ごとのページで、町丁目別の世帯数・人口、ごみの収集日、町内の公園・避難所を確認できます。${detailText}町名ごとのページは、内容を確かめたものから順に追加します。`;
  const featureHtml = age
    ? `<a class="area-feature-card" href="${escapeHtml(rankingPath)}"><span class="area-feature-card__tag">ランキング</span><span class="area-feature-card__title">数字で見る宝塚市の町丁目</span><span class="area-feature-card__sub">人口・人口密度・1世帯あたり人数、0〜14歳の人数と割合、65歳以上の割合を比較できます（${escapeHtml(jpDate(age.source.asOf))}時点）</span><span class="area-feature-card__arrow" aria-hidden="true">›</span></a>`
    : "";
  return { lead, featureHtml, townSlugs };
}
