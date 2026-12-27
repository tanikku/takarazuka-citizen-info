// 年末年始のごみ収集の特別日程。まちカルテの「ごみの収集日」の先頭に出す共通の案内と、年末年始の記事の早見カードが使う。
// 毎年、市の「年末年始のごみの収集・持ち込みについて」で確認して書き換える（URLは毎年同じ）。
// 案内は日付で段階的に切り替わり、資源ごみの振替日の翌日から出なくなる。市の案内が変わったときに止める場合は enabled を false にする。
export const NENMATSU_GOMI = {
  enabled: true,
  showFrom: "2026-12-01",
  // 燃やすごみの収集曜日ごとの年内最終収集日。マスタの燃やすごみの曜日は、この2通りのどちらか（テストで確認）
  lastBurnable: { "月曜日・木曜日": "2026-12-28", "火曜日・金曜日": "2026-12-29" },
  // どの地区も、この日まで通常どおり収集する
  normalUntil: "2026-12-28",
  restart: "2027-01-04",
  // 1月1日（金）の資源ごみは、第1・3金曜日が収集日の地区に限り1月29日（金）に振り替える
  resourceShift: { from: "2027-01-01", to: "2027-01-29", days: "第1金曜日・第3金曜日", types: ["かん・びん", "紙・布", "ペットボトル", "小型不燃ごみ"] },
  articleHref: "/articles/nenmatsu-nenshi-2026-2027",
  sourceUrl: "https://www.city.takarazuka.hyogo.jp/cleancenter/household_garbage/1014065.html",
  sourceLabel: "宝塚市「年末年始のごみの収集・持ち込みについて」（2026年11月26日更新）",
  checkedAt: "2026-12-27",
};

const WD = "日月火水木金土";
export function jpDateWd(key) {
  const [y, m, d] = key.split("-").map(Number);
  return `${m}月${d}日（${WD[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]}）`;
}

// 区分の収集日（schedule）から、燃やすごみの年内最終収集日を引く。曜日が想定外なら null（推測しない）
export function lastBurnableDate(schedule, cfg = NENMATSU_GOMI) {
  const b = schedule.find((s) => s.type === "燃やすごみ");
  return b ? cfg.lastBurnable[b.days] ?? null : null;
}

export function shiftedResourceTypes(schedule, cfg = NENMATSU_GOMI) {
  return schedule.filter((s) => cfg.resourceShift.types.includes(s.type) && s.days === cfg.resourceShift.days).map((s) => s.type);
}

// 段階（ビルドした日で切り替える）
// before：年内の収集が残っている期間 / ended：年内の収集が終わり、年始の再開まで /
// shift：通常の収集に戻った後、資源ごみの振替日まで（振替がある区分だけ案内を残す） / off：案内しない
export function nenmatsuGomiPhase(todayKey, cfg = NENMATSU_GOMI) {
  if (!cfg.enabled) return "off";
  if (todayKey && (todayKey < cfg.showFrom || todayKey > cfg.resourceShift.to)) return "off";
  const last = Object.values(cfg.lastBurnable).sort().at(-1);
  if (!todayKey || todayKey <= last) return "before";
  return todayKey < cfg.restart ? "ended" : "shift";
}

// まちカルテの町ページ用。blocks は [{ heading, schedule }]（通常の収集日の表と同じ並び）
export function areaNenmatsuNoteHtml(blocks, todayKey, escapeHtml, cfg = NENMATSU_GOMI) {
  const phase = nenmatsuGomiPhase(todayKey, cfg);
  if (phase === "off" || blocks.length === 0) return "";
  const src = `<a href="${escapeHtml(cfg.sourceUrl)}" target="_blank" rel="noopener">${escapeHtml(cfg.sourceLabel)}</a>`;
  const checked = escapeHtml(cfg.checkedAt.replace(/^(\d+)-0?(\d+)-0?(\d+)$/, "$1年$2月$3日"));
  const more = `<a href="${escapeHtml(cfg.articleHref)}">年末年始のごみ収集・休日診療などのまとめ</a>`;
  const restart = jpDateWd(cfg.restart);
  const label = (b) => (blocks.length > 1 ? `${escapeHtml(b.heading)}：` : "");
  const shiftText = (b) => {
    const shifted = shiftedResourceTypes(b.schedule, cfg);
    return shifted.length ? `${escapeHtml(jpDateWd(cfg.resourceShift.from))}の${escapeHtml(shifted.join("・"))}は<strong>${escapeHtml(jpDateWd(cfg.resourceShift.to))}</strong>に振り替えて収集` : "";
  };
  // 清荒神参道地区の注意は、参道地区だけの呼びかけ（町全体のルールではない）と分かるように書く
  const sandoNote = `清荒神参道地区に限った注意（指定の日は朝7時までに出す）や粗大ごみの日程は${more}にまとめています。`;
  const foot = `<span class="source-note">出典：${src}（${checked}確認）</span>`;
  if (phase === "shift") {
    // 通常の収集に戻った後は、1月1日の資源ごみの振替がある区分だけに案内を残す
    const items = blocks.filter((b) => shiftText(b)).map((b) => `<li>${label(b)}${shiftText(b)}</li>`);
    if (items.length === 0) return "";
    return `<div class="note-box nenmatsu-gomi" role="note"><strong>年末年始の振替収集があります（下の表は通常の収集日です）</strong>
<ul>
${items.join("\n")}
</ul>
<p>詳しくは${more}をご覧ください。<br>${foot}</p></div>
`;
  }
  if (phase === "ended") {
    const items = blocks.filter((b) => shiftText(b)).map((b) => `<li>${label(b)}${shiftText(b)}</li>`);
    return `<div class="note-box nenmatsu-gomi" role="note"><strong>年内のごみの収集は終わりました。</strong>${escapeHtml(restart)}から通常どおり収集します（下の表は通常の収集日です）。${items.length ? `\n<ul>\n${items.join("\n")}\n</ul>` : ""}
<p>${sandoNote}<br>${foot}</p></div>
`;
  }
  const items = blocks.map((b) => {
    const last = lastBurnableDate(b.schedule, cfg);
    const until = jpDateWd(cfg.normalUntil);
    const lastText = !last
      ? `年内最後の収集日は${more}でご確認ください`
      : last === cfg.normalUntil
        ? `年内の収集は<strong>${escapeHtml(until)}まで</strong>（燃やすごみも${escapeHtml(until)}が最後）`
        : `${escapeHtml(until)}まで通常どおり。<strong>${escapeHtml(jpDateWd(last))}は燃やすごみだけ</strong>収集`;
    const sh = shiftText(b).replace(/に振り替えて収集$/, "に振り替え");
    return `<li>${label(b)}${lastText}${sh ? `。${sh}` : ""}</li>`;
  });
  return `<div class="note-box nenmatsu-gomi" role="note"><strong>年末年始は特別な日程です（下の表は通常の収集日です）</strong>
<ul>
${items.join("\n")}
<li>12月30日〜1月3日は収集がありません。年始は<strong>${escapeHtml(restart)}</strong>から通常どおり</li>
</ul>
<p>${sandoNote}<br>${foot}</p></div>
`;
}
