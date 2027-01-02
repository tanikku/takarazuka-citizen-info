// 2027年宝塚市議会議員選挙の特設ページ。数字・日付は data/senkyo/2027-shigi.json に集約し、本文・グラフ・図解はそこから作る。
// 政治的中立のため、候補者・議員・会派・政党の名前や評価は載せない（候補者一覧は告示後に選管の公表どおり別途掲載）。
// 広告は出さない（候補者関連の広告が表示されるおそれを避けるため）。
import fs from "node:fs";
import { layout } from "../templates.js";

export const SENKYO_PATH = "senkyo/2027-shigi";
export const SENKYO_OG_IMAGE = "/photos/senkyo-2027-shigi-ogp-1200x630.webp";

const POSES = {
  "madoka-guide": { file: "takara-madoka-guide.webp", w: 200, h: 380 },
  "madoka-point": { file: "takara-madoka-point.webp", w: 225, h: 380 },
  "madoka-think": { file: "takara-madoka-think.webp", w: 146, h: 380 },
  "wan-cheer": { file: "takara-wan-cheer.webp", w: 320, h: 380 },
  "wan-board": { file: "takara-wan-board.webp", w: 292, h: 380 },
};

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const n0 = (x) => Math.round(x).toLocaleString("ja-JP");
const ymd = (s) => { const [y, m, d] = s.split("-").map(Number); return `${y}年${m}月${d}日`; };
const md = (s) => { const [, m, d] = s.split("-").map(Number); return `${m}月${d}日`; };
const wd = (s) => "日月火水木金土"[new Date(`${s}T00:00:00Z`).getUTCDay()];

export function validateSenkyo(d) {
  const errors = [];
  const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s ?? "");
  for (const k of ["confirmedAt", "publishedAt", "lastUpdated", "termEnds"]) if (!isDate(d?.[k])) errors.push(`${k} は YYYY-MM-DD にしてください`);
  for (const k of ["electionDate", "noticeDate"]) if (d?.[k] !== null && !isDate(d?.[k])) errors.push(`${k} は null（未発表）か YYYY-MM-DD にしてください`);
  // 日付を入れるときは、根拠を書き分ける。ken-plan＝兵庫県選管の選挙スケジュールの「予定」、senkan＝市選管の決定・発表、
  // tokurei＝統一地方選挙の特例法で告示日・投票日が決まっている（市選管が告示日を案内したかは senkanNoticeAnnounced で別に持つ）
  if (d?.electionDate || d?.noticeDate) {
    if (!["ken-plan", "senkan", "tokurei"].includes(d?.dateBasis)) errors.push("日付を入れるときは dateBasis を ken-plan・senkan・tokurei のいずれかにしてください");
    if (["ken-plan", "tokurei"].includes(d?.dateBasis) && !d.sources?.ken) errors.push("dateBasis が ken-plan / tokurei のときは出典 ken（兵庫県の選挙スケジュール）が必要です");
    if (d?.dateBasis === "tokurei") {
      for (const k of ["tokurei", "setsumeikai"]) if (!d.sources?.[k]) errors.push(`dateBasis が tokurei のときは出典 ${k} が必要です`);
      if (typeof d.senkanNoticeAnnounced !== "boolean") errors.push("senkanNoticeAnnounced は true か false にしてください");
    }
  }
  const s = d?.setsumeikai;
  if (s !== undefined) {
    for (const k of ["date", "deadline"]) if (!isDate(s?.[k])) errors.push(`setsumeikai.${k} は YYYY-MM-DD にしてください`);
    for (const k of ["time", "place", "target", "contact"]) if (typeof s?.[k] !== "string" || !s[k].trim()) errors.push(`setsumeikai.${k} は空でない文字列にしてください`);
    if (!d.sources?.[s?.sourceId]) errors.push("setsumeikai の出典がありません");
  }
  if (d?.kengi !== undefined) {
    for (const k of ["noticeDate", "electionDate"]) if (!isDate(d.kengi?.[k])) errors.push(`kengi.${k} は YYYY-MM-DD にしてください`);
    for (const k of ["kengi", "koshoku", "shikorei", "meibo"]) if (!d.sources?.[k]) errors.push(`県議選の説明には出典 ${k} が必要です`);
  }
  for (const u of d?.updates ?? []) {
    if (!isDate(u?.date) || typeof u?.text !== "string" || !u.text.trim()) errors.push("updates は date（YYYY-MM-DD）と text を持たせてください");
    if (!d.sources?.[u?.sourceId]) errors.push(`updates の出典 ${u?.sourceId} がありません`);
  }
  for (const t of d?.turnout ?? []) {
    const rate = Math.round((t.voters / t.electorate) * 10000) / 100;
    if (Math.abs(rate - t.rate) > 0.005) errors.push(`${t.year}: 投票者数÷当日有権者数（${rate}）と投票率（${t.rate}）が一致しません`);
    if (!d.sources?.[t.sourceId]) errors.push(`${t.year}: 出典 ${t.sourceId} がありません`);
  }
  for (const s of d?.seatHistory ?? []) if (!d.sources?.[s.sourceId]) errors.push(`定数の出典 ${s.sourceId} がありません`);
  if (d?.seats?.next !== d?.seatHistory?.at(-1)?.seats) errors.push("seats.next と定数の推移の最後が一致しません");
  return errors;
}

export function loadSenkyo(file) {
  if (!fs.existsSync(file)) return null;
  const d = JSON.parse(fs.readFileSync(file, "utf-8"));
  const errors = validateSenkyo(d);
  if (errors.length > 0) throw new Error(`2027-shigi.json: ${errors.join(" / ")}`);
  return d;
}

// まどか＝解説役、たからワン＝市民目線の質問役
const say = (who, pose, html) => {
  const p = POSES[pose];
  const name = who === "madoka" ? "まどか" : "たからワン";
  return `<div class="sk-say sk-say--${who}"><img class="sk-say__img" src="/characters/poses/${p.file}" alt="" width="${p.w}" height="${p.h}" loading="lazy" decoding="async"><p class="sk-say__bubble"><span class="sk-say__who">${name}</span>${html}</p></div>`;
};
const srcLinks = (d, ids) => `<p class="sk-src">出典：${ids.map((id) => `<a href="${esc(d.sources[id].url)}" target="_blank" rel="noopener">${esc(d.sources[id].label)}</a>`).join("、")}</p>`;
const sec = (id, num, title, inner) => `<section class="sk-sec" id="${id}" aria-labelledby="${id}-h"><h2 class="sk-h2" id="${id}-h"><span class="sk-h2__num" aria-hidden="true">${num}</span>${esc(title)}</h2>${inner}</section>`;

export function senkyoPage(d, siteUrl, relatedArticles = []) {
  const last = d.turnout.at(-1);
  const dateText = d.electionDate ? `${ymd(d.electionDate)}（${wd(d.electionDate)}）` : "未発表";
  const noticeText = d.noticeDate ? `${ymd(d.noticeDate)}（${wd(d.noticeDate)}）` : "未発表";
  const plan = d.dateBasis === "ken-plan";
  const law = d.dateBasis === "tokurei";
  const dated = Boolean(d.electionDate && d.noticeDate);
  const basisText = plan ? "兵庫県選挙管理委員会の公表による予定" : law ? "特例法で定められた日" : "選挙管理委員会の発表";
  const sm = d.setsumeikai;
  const kg = d.kengi;
  const updatesHtml = (d.updates ?? []).length
    ? `<aside class="sk-news" aria-labelledby="sk-news-h"><p class="sk-news__h" id="sk-news-h">更新情報</p><ul role="list">${d.updates.map((u) => `<li><b>${esc(ymd(u.date))}</b>${esc(u.text)}（<a href="${esc(d.sources[u.sourceId].url)}" target="_blank" rel="noopener">出典</a>）</li>`).join("")}</ul></aside>`
    : "";

  const hero = `<header class="sk-hero">
<div class="sk-hero__text">
<p class="sk-hero__tag">特設ページ｜宝塚Today</p>
<h1 class="sk-hero__title"><span class="sk-hero__year">2027年</span>宝塚市議会議員選挙</h1>
<p class="sk-hero__lead">市議会ってなに？ いつ、どうやって投票するの？<br>公式資料をもとに、図解でまとめました。</p>
</div>
<div class="sk-hero__chars" aria-hidden="true"><img class="sk-hero__madoka" src="/characters/poses/${POSES["madoka-guide"].file}" alt="" width="200" height="380" fetchpriority="high" decoding="async"><img class="sk-hero__wan" src="/characters/poses/${POSES["wan-board"].file}" alt="" width="292" height="380" decoding="async"></div>
<ul class="sk-keys" role="list">
<li class="sk-key"><span class="sk-key__lbl">投票日</span><b class="sk-key__num${d.electionDate ? "" : " is-pending"}">${d.electionDate ? `${esc(ymd(d.electionDate))}<small>（${wd(d.electionDate)}）</small>` : esc(dateText)}</b><span class="sk-key__sub">${d.electionDate ? basisText : "選挙管理委員会の発表待ち"}</span></li>
<li class="sk-key"><span class="sk-key__lbl">今の議員の任期</span><b class="sk-key__num">${esc(ymd(d.termEnds))}<small>まで</small></b><span class="sk-key__sub">選挙は原則、この日の前30日以内</span></li>
<li class="sk-key"><span class="sk-key__lbl">選ぶ議員の数（定数）</span><b class="sk-key__num">${d.seats.next}<small>人</small></b><span class="sk-key__sub">前回の${d.seats.current}人から1人減ります</span></li>
<li class="sk-key"><span class="sk-key__lbl">前回（${last.year}年）の投票率</span><b class="sk-key__num">${last.rate.toFixed(2)}<small>%</small></b><span class="sk-key__sub">有権者の約4割が投票</span></li>
</ul>
<p class="sk-updated">情報は${esc(ymd(d.confirmedAt))}に公式資料で確認しました。新しい発表があれば更新します。</p>
</header>
${updatesHtml}`;

  const nav = `<nav class="sk-nav" aria-label="このページの内容"><ul role="list">
${[
    ["nittei", "calendar", "日程", "いつ選挙？"],
    ["shikumi", "building", "市議会のしくみ", "議員は何をする？"],
    ["teisu", "user", "定数", "26人→25人"],
    ["tohyoritsu", "chart", "投票率", "過去5回の推移"],
    ["tohyo", "ticket", "投票の方法", "当日・期日前"],
    ["qa", "chat", "Q&A", "まどかとワン"],
  ].map(([id, , t, s]) => `<li><a class="sk-nav__card" href="#${id}"><span class="sk-nav__t">${t}</span><span class="sk-nav__s">${s}</span></a></li>`).join("")}
</ul></nav>`;

  // 1. 日程（タイムライン）
  const tl = [
    { when: "2026年5月22日", what: "議員定数を26人から25人に減らす条例改正が可決", state: "done" },
    ...(law
      ? [
          { when: "2026年11月18日", what: "統一地方選挙の特例法が公布・施行。市議会議員選挙の告示日は4月18日、投票日は4月25日と定められる", state: "done" },
          { when: "2026年12月15日", what: "兵庫県選挙管理委員会の選挙スケジュールに、同じ日程と即日開票の予定が掲載", state: "done" },
          { when: "2026年12月28日", what: "宝塚市選挙管理委員会が、立候補予定者説明会の開催を発表（市議会議員選挙を「令和9年4月25日執行」と案内）", state: "done" },
          { when: `${ymd(d.confirmedAt)}現在`, what: d.senkanNoticeAnnounced ? "宝塚市選挙管理委員会も、告示日と投票日を案内しています" : "宝塚市選挙管理委員会は投票日を案内しています。告示日の案内は、まだ確認できていません", state: "now" },
          ...(sm ? [{ when: `${ymd(sm.date)}（${wd(sm.date)}）${sm.time.replace(/から$/, "")}`, what: `立候補予定者説明会（${sm.place}）。立候補予定者とその関係者向けの手続きの説明会で、一般の人向けの催しではありません。申込は${md(sm.deadline)}（${wd(sm.deadline)}）まで`, state: "next" }] : []),
          { when: "2027年2月15日〜3月26日", what: "市議会の3月定例会（市議会の会期日程による）", state: "next" },
          ...(kg ? [{ when: `${ymd(kg.electionDate)}（${wd(kg.electionDate)}）`, what: `別の選挙：兵庫県議会議員選挙の投票日（告示は${md(kg.noticeDate)}）`, state: "next" }] : []),
        ]
      : []),
    law ? null : dated
      ? { when: `${ymd(d.confirmedAt)}現在`, what: plan ? `兵庫県選挙管理委員会の選挙スケジュールで、告示日・投票日の予定が公表されています${d.sources.ken.label.replace(/^.*「選挙スケジュール」/, "")}。宝塚市選挙管理委員会の発表は、まだ確認できていません` : "選挙管理委員会が、告示日・投票日を発表しました", state: "now" }
      : { when: `${ymd(d.confirmedAt)}現在`, what: "投票日・告示日は、まだ発表されていません", state: "now" },
    { when: `告示日 ${noticeText}${plan ? "予定" : ""}`, what: "立候補の受付。ここから選挙運動が始まります。候補者の一覧は、選挙管理委員会の公表を確認してから、このページに載せます", state: "next" },
    { when: "告示日の翌日〜投票日の前日", what: "期日前投票ができます（場所・時間は選挙ごとに選挙管理委員会が発表）", state: "next" },
    { when: `投票日 ${dateText}${plan ? "予定" : ""}`, what: `投票所は午前7時〜午後8時（市の「投票の種類」のページの記載）${plan || law ? "。兵庫県の公表では即日開票" : ""}`, state: "next" },
    { when: `${ymd(d.termEnds)}`, what: "今の議員の任期が満了", state: "next" },
  ].filter(Boolean);
  const timeline = `<ol class="sk-tl" role="list">${tl.map((x) => `<li class="sk-tl__item is-${x.state}"><span class="sk-tl__dot" aria-hidden="true"></span><span class="sk-tl__when">${esc(x.when)}${x.state === "now" ? '<span class="sk-badge">いまここ</span>' : ""}</span><span class="sk-tl__what">${esc(x.what)}</span></li>`).join("")}</ol>`;
  const prev = `<p class="sk-note">参考：前回（${last.year}年）は、告示日が${md(last.notice)}、投票日が${md(last.date)}でした（告示から投票日まで7日間）。</p>`;
  // 法律で決まっていることと、県・市の選管が発表したことを分けて見せる
  const basisTable = law
    ? `<h3 class="sk-h3">日程の根拠と、選挙管理委員会の発表</h3><div class="sk-table-wrap" tabindex="0" role="region" aria-label="日程の根拠の表（横にスクロールできます）"><table class="sk-table sk-table--text"><thead><tr><th scope="col">日程</th><th scope="col">法律（特例法）</th><th scope="col">兵庫県選挙管理委員会</th><th scope="col">宝塚市選挙管理委員会</th></tr></thead><tbody><tr><th scope="row">告示日<br>${md(d.noticeDate)}（${wd(d.noticeDate)}）</th><td>第2条で定められている</td><td>予定として公表</td><td>${d.senkanNoticeAnnounced ? "案内あり" : `案内は未確認（${md(d.confirmedAt)}時点）`}</td></tr><tr><th scope="row">投票日<br>${md(d.electionDate)}（${wd(d.electionDate)}）</th><td>第1条で定められている</td><td>予定として公表</td><td>案内あり（12月28日）</td></tr></tbody></table></div><p class="sk-note">特例法は、2027年3月から5月に任期が満了する自治体の選挙の日程を、原則として全国でそろえる法律です。</p>`
    : "";
  const kengiBlock = kg
    ? `<div class="sk-two" id="kengi"><h3 class="sk-h3">4月は、選挙が2つあります</h3><div class="sk-two__row"><div class="sk-way"><b>兵庫県議会議員選挙</b><span class="sk-two__d">${md(kg.electionDate)}（${wd(kg.electionDate)}）投票</span><span>告示は${md(kg.noticeDate)}（${wd(kg.noticeDate)}）。宝塚市選挙区の定数は${kg.seats}人</span></div><div class="sk-way is-main"><b>宝塚市議会議員選挙</b><span class="sk-two__d">${md(d.electionDate)}（${wd(d.electionDate)}）投票</span><span>告示は${md(d.noticeDate)}（${wd(d.noticeDate)}）。定数は${d.seats.next}人</span></div></div><p class="sk-note">投票日が2週間違う、別々の選挙です。引っ越した人は、投票できる条件も違います（<a href="#hikkoshi">引っ越した人の投票</a>）。</p></div>`
    : "";
  const nittei = sec("nittei", "1", "選挙はいつ？", `${say("wan", "wan-board", "選挙はいつあるの？")}${say("madoka", "madoka-guide", `今の議員の任期は<b>${esc(ymd(d.termEnds))}</b>まで。任期満了による選挙は、原則としてその前の30日以内に行われます。${dated ? (law ? `2027年は、全国の日程をそろえる特例法で、<b>告示日は${esc(noticeText)}、投票日は${esc(dateText)}</b>と定められています。開票は投票日の当日の予定です（兵庫県選挙管理委員会の公表）。` : `${plan ? "兵庫県選挙管理委員会の公表では、" : ""}<b>投票日は${esc(dateText)}、告示日は${esc(noticeText)}${plan ? "の予定" : ""}</b>です。${plan ? "開票は投票日の当日です。" : ""}`) : "<b>投票日と告示日は、まだ発表されていません</b>。"}`)}${basisTable}${kengiBlock}<h3 class="sk-h3">これまでと、これからの流れ</h3>${timeline}${prev}${srcLinks(d, [...(law ? ["tokurei", "setsumeikai", "kaiki"] : []), ...(d.sources.ken && dated ? ["ken"] : []), ...(kg ? ["kengi"] : []), "ninki", "kekka", "kijitsumae", "shurui"])}`);

  // 2. 市議会のしくみ（図解）
  const shikumiFig = `<figure class="sk-fig" aria-labelledby="sk-shikumi-t"><figcaption id="sk-shikumi-t" class="sk-fig__t">市民・市議会・市長の関係</figcaption>
<div class="sk-org">
<div class="sk-org__citizen"><span class="sk-org__icon" aria-hidden="true">👥</span><b>市民（有権者）</b><span>選挙で、議員と市長をそれぞれ選びます</span></div>
<div class="sk-org__arrows" aria-hidden="true"><span>選挙 ↓</span><span>選挙 ↓</span></div>
<div class="sk-org__pair">
<div class="sk-org__box is-gikai"><b>市議会（議決機関）</b><span>議員${d.seats.next}人（次の選挙から）</span><ul role="list"><li>条例をつくる・変える</li><li>予算を決める</li><li>市の仕事を調べる・確かめる</li></ul></div>
<div class="sk-org__mid" aria-hidden="true">⇄</div>
<div class="sk-org__box is-shicho"><b>市長（執行機関）</b><span>市の仕事を進める</span><ul role="list"><li>予算案・条例案を出す</li><li>決まった予算で事業を行う</li></ul></div>
</div></div>
<p class="sk-fig__cap">市のページでは、市長と市議会を「車の両輪のように、ともに市政発展のために活動」すると説明しています。</p></figure>`;
  const steps = `<ol class="sk-flow" role="list"><li><b>定例会</b><span>おおむね3月・6月・9月・12月の年4回</span></li><li><b>一般質問</b><span>議員が市の考えをただす</span></li><li><b>委員会で審査</b><span>総務・文教生活・産業建設の3つの常任委員会</span></li><li><b>本会議で議決</b><span>可決・否決などを決める</span></li></ol>`;
  const shikumi = sec("shikumi", "2", "市議会のしくみ", `${say("wan", "wan-cheer", "市議会の議員さんって、何をしているの？")}${say("madoka", "madoka-point", "市の条例や予算を決めるのが市議会です。保育、学校、ごみ、病院など、くらしに関わることが、ここで決まります。")}${shikumiFig}<h3 class="sk-h3">1年の流れ</h3>${steps}${srcLinks(d, ["shikumi", "kosei"])}`);

  // 3. 定数（図解：席の数）
  const seatsRow = (n, hl) => `<span class="sk-seats" role="img" aria-label="${n}人">${Array.from({ length: 30 }, (_, i) => `<i class="${i < n ? (hl && i === n - 1 ? "is-on is-last" : "is-on") : "is-off"}"></i>`).join("")}</span>`;
  const teisuFig = `<figure class="sk-fig" aria-labelledby="sk-teisu-t"><figcaption id="sk-teisu-t" class="sk-fig__t">議員定数の移り変わり</figcaption><ul class="sk-seatlist" role="list">${d.seatHistory.map((s, i) => `<li class="${i === d.seatHistory.length - 1 ? "is-next" : ""}"><span class="sk-seatlist__lbl">${esc(s.label)}</span>${seatsRow(s.seats, false)}<b class="sk-seatlist__n">${s.seats}人</b></li>`).join("")}</ul><p class="sk-fig__cap">丸1つが議員1人です。</p></figure>`;
  const teisu = sec("teisu", "3", "選ぶ議員は25人に", `${say("wan", "wan-board", "議員の数って、決まっているの？")}${say("madoka", "madoka-guide", `条例で決まっています。2026年5月22日に、定数を<b>${d.seats.current}人から${d.seats.next}人</b>にする条例改正が可決されました。<b>次の一般選挙（2027年の選挙）から</b>適用されます。`)}${teisuFig}
<ul class="sk-points" role="list"><li>はじめの案は「24人」でしたが、総務常任委員会で「25人」に修正され、本会議で修正のとおり可決（賛成多数）されました。</li><li>条例の附則に「公布の日以後初めてその期日を告示される一般選挙から施行する」とあります。今の議員の任期中は、条例の定数は${d.seats.current}人のままです。${d.members ? `いまの議員は${d.members}人で、${d.seats.current - d.members}人欠けています。` : ""}</li><li>市選挙管理委員会の「任期満了日一覧」は、${esc(ymd(d.confirmedAt))}時点で定数を${d.seats.current}人と表示しています（2026年3月更新で、条例改正より前の掲載です）。</li></ul>${srcLinks(d, ["giin13", "shusei13", "shingi", "gaiyo", "ninki"])}`);

  // 4. 投票率（グラフ）
  const maxRate = 50;
  const bars = d.turnout.map((t) => `<li class="sk-bar${t === last ? " is-last" : ""}"><span class="sk-bar__val">${t.rate.toFixed(2)}%</span><span class="sk-bar__col" aria-hidden="true"><span class="sk-bar__fill" style="height:${((t.rate / maxRate) * 100).toFixed(1)}%"></span></span><span class="sk-bar__yr">${t.year}年</span></li>`).join("");
  const chart = `<figure class="sk-fig" aria-labelledby="sk-rate-t" aria-describedby="sk-rate-d"><figcaption><span id="sk-rate-t" class="sk-fig__t">宝塚市議会議員選挙の投票率</span><span id="sk-rate-d" class="sk-fig__d">投票者数 ÷ 当日有権者数。縦軸は0〜50%です。</span></figcaption><ol class="sk-bars" role="list">${bars}</ol></figure>`;
  const table = `<div class="sk-table-wrap" tabindex="0" role="region" aria-label="投票率の表（横にスクロールできます）"><table class="sk-table"><caption>過去5回の市議選（一般選挙）</caption><thead><tr><th scope="col">投票日</th><th scope="col">定数</th><th scope="col">当日有権者数</th><th scope="col">投票者数</th><th scope="col">投票率</th></tr></thead><tbody>${d.turnout.slice().reverse().map((t) => `<tr><th scope="row">${esc(ymd(t.date))}</th><td>${t.seats}人</td><td>${n0(t.electorate)}人</td><td>${n0(t.voters)}人</td><td>${t.rate.toFixed(2)}%</td></tr>`).join("")}</tbody></table></div>`;
  const first = d.turnout[0];
  const tohyoritsu = sec("tohyoritsu", "4", "投票率は？", `${say("wan", "wan-cheer", "みんな、どれくらい投票に行っているの？")}${say("madoka", "madoka-think", `前回（${last.year}年）は<b>${last.rate.toFixed(2)}%</b>でした。${first.year}年の${first.rate.toFixed(2)}%から、38〜44%の間で推移しています。`)}${chart}${table}<p class="sk-note">前回の立候補者は${last.candidates}人でした（定数${last.seats}人）。</p>${srcLinks(d, ["kekka", ...d.turnout.slice().reverse().map((t) => t.sourceId)])}`);

  // 5. 投票の方法（ステップ）
  const howSteps = `<ol class="sk-steps" role="list">
<li><span class="sk-steps__n" aria-hidden="true">1</span><b>投票できる人か確認</b><span>日本国民で18歳以上、宝塚市に3か月以上住所がある人（選挙人名簿に登録されている人）</span></li>
<li><span class="sk-steps__n" aria-hidden="true">2</span><b>入場整理券が届く</b><span>選挙期間に、選挙管理委員会から送られます。届いていなくても、選挙人名簿に登録されていれば投票できます</span></li>
<li><span class="sk-steps__n" aria-hidden="true">3</span><b>投票に行く</b><span>投票日は、指定の投票所で午前7時〜午後8時。都合が悪い人は期日前投票も</span></li>
<li><span class="sk-steps__n" aria-hidden="true">4</span><b>候補者の名前を書く</b><span>投票用紙に、候補者1人の名前を書いて投票箱へ</span></li>
</ol>`;
  const ways = `<div class="sk-ways">
<div class="sk-way"><b>投票日に投票</b><span>入場整理券に書かれた投票所で。午前7時〜午後8時</span><a href="${esc(d.sources.shurui.url)}" target="_blank" rel="noopener">投票の種類（市のページ）</a></div>
<div class="sk-way"><b>期日前投票</b><span>告示日の翌日から投票日の前日まで。市役所など市内の期日前投票所で。今回の場所と時間の発表は、${md(d.confirmedAt)}時点で確認できていません</span><a href="${esc(d.sources.kijitsumae.url)}" target="_blank" rel="noopener">期日前投票（市のページ）</a>${d.sources.basho ? `<a href="${esc(d.sources.basho.url)}" target="_blank" rel="noopener">ふだんの会場と時間（市のページ）</a>` : ""}</div>
<div class="sk-way"><b>不在者投票</b><span>出張先など、宝塚市の外にいる人や、指定の病院・施設に入っている人など</span><a href="${esc(d.sources.fuzaisha.url)}" target="_blank" rel="noopener">不在者投票（市のページ）</a></div>
</div>`;
  const moveTable = kg
    ? `<div id="hikkoshi"><h3 class="sk-h3">引っ越した人の投票（市議選と県議選の違い）</h3><div class="sk-table-wrap" tabindex="0" role="region" aria-label="引っ越した人の投票の表（横にスクロールできます）"><table class="sk-table sk-table--text"><thead><tr><th scope="col">引っ越しの状況</th><th scope="col">宝塚市議選（${md(d.electionDate)}）</th><th scope="col">県議選（${md(kg.electionDate)}）</th></tr></thead><tbody>${[
      ["宝塚市内で引っ越した", "投票できます", "投票できます"],
      ["宝塚市から、兵庫県内の別の市・町へ移った", "<b>投票できません</b>", "条件を満たせば投票できます（※）"],
      ["宝塚市から、兵庫県の外へ移った", "<b>投票できません</b>", "<b>投票できません</b>"],
      ["兵庫県内の別の市・町から宝塚市へ移って、3か月未満", "<b>投票できません</b>", "条件を満たせば、前に住んでいた市・町で投票できます（※）"],
      ["兵庫県の外から宝塚市へ移って、3か月未満", "<b>投票できません</b>", "<b>投票できません</b>"],
    ].map(([a, b, c]) => `<tr><th scope="row">${a}</th><td>${b}</td><td>${c}</td></tr>`).join("")}</tbody></table></div><ul class="sk-points" role="list"><li>どちらの選挙も、日本国民で18歳以上、選挙人名簿に登録されていることなどが前提です。市内で引っ越した人は、宝塚市に続けて3か月以上住所があることも必要です。</li><li>3か月は、宝塚市に転入届を出した日から、選挙管理委員会が名簿への登録のために定める日までで数えます。投票日までではありません。今回のその日は、${md(d.confirmedAt)}時点で確認できていません。1月ごろに転入した人は、選挙管理委員会に確認してください。</li><li>※ 県議選の条件：兵庫県内の1つの市・町に続けて3か月以上住所があったことがあり、その後も続けて兵庫県内に住所があること。新しい市・町の選挙人名簿に登録されるまでは、名簿に登録されている前の市・町で投票します。</li><li>※ その場合は、投票のときに、続けて兵庫県内に住所があることを示す証明書を見せるか、確認を受ける必要があります。証明書は市区町村の窓口で申請できます。</li><li>市議選は、投票日に宝塚市に住所があることが必要です。期日前投票は、投票する日で判断します。不在者投票をしたあと、投票日までに市外へ移る人は、選挙管理委員会に確認してください。</li><li>自分が当てはまるか迷うときは、宝塚市選挙管理委員会（電話0797-77-2032）へ。</li></ul></div>`
    : "";
  const tohyo = sec("tohyo", "5", "投票の方法", `${say("wan", "wan-board", "はじめての投票、どうすればいいの？")}${say("madoka", "madoka-guide", "流れは4ステップです。今回の選挙の投票所や期日前投票の場所・時間は、選挙管理委員会の発表後にこのページでも案内します。")}${howSteps}${ways}${moveTable}${srcLinks(d, [...(kg ? ["koshoku", "shikorei", "meibo"] : []), "senkyoken", "shurui", "kijitsumae", ...(d.sources.basho ? ["basho"] : []), "fuzaisha"])}`);

  // 6. Q&A
  const qa = [
    ["候補者は、もう決まっているの？", `立候補の受付は告示日です。${sm ? `${md(sm.date)}の立候補予定者説明会は、立候補を予定している人と関係者向けの手続きの説明会で、候補者が決まるのは告示日の立候補の受付です。` : ""}宝塚Todayは、選挙管理委員会が公表した内容を確認してから、全員を同じ形式で、公表の順に載せます。うわさや出馬予定の報道をもとにした一覧は作りません。`],
    ["どの候補がいいか、教えてくれる？", "宝塚Todayは、特定の候補者・政党・会派を支持したり、批判したりしません。採点やランキング、AIによる「おすすめ」、当落の予想や人気投票も行いません。"],
    ["候補者を選ぶ前に、何を見ればいい？", "市議会で何が話し合われてきたかは、会議録や議案の結果で確かめられます。宝塚Todayでは、一般質問の一覧や議案採決一覧で整理しています（下の「関連ページ」）。"],
    ["引っ越したら投票できる？", "市議選で投票するには、宝塚市に続けて3か月以上住所があり、選挙人名簿に登録されていることが必要です。3か月は、投票日までで数えるのではありません。投票する前に市外へ移った人は、宝塚市議選では投票できません。県議選は条件が違います。「投票の方法」の表で確かめてください。"],
  ];
  const qaHtml = sec("qa", "6", "まどかとワンのQ&A", `<div class="sk-qa">${qa.map(([q, a], i) => `<div class="sk-qa__item">${say("wan", i % 2 ? "wan-cheer" : "wan-board", esc(q))}${say("madoka", ["madoka-guide", "madoka-point", "madoka-think", "madoka-guide"][i], esc(a))}</div>`).join("")}</div>`);

  // 関連ページ
  const related = [
    { href: "/articles/shigikai-joho-seibi-2026-12", tag: "お知らせ", title: "宝塚Todayの市議会情報のご案内", sub: "使えるページと編集の方針" },
    ...relatedArticles.map((a) => ({ href: `/articles/${a.slug}`, tag: "市議会", title: a.title, sub: a.publishedAt })),
    { href: "/category/shigikai/gian", tag: "一覧", title: "議案採決一覧", sub: "議案ごとの結果・議員ごとの賛否" },
    { href: "/category/shigikai/guide", tag: "ガイド", title: "市議会のしくみ", sub: "定例会・委員会・用語" },
    { href: "/category/shigikai", tag: "一覧", title: "市議会ウォッチ", sub: "市議会の記事をすべて見る" },
  ];
  const relatedHtml = `<section class="sk-sec" id="kanren" aria-labelledby="kanren-h"><h2 class="sk-h2" id="kanren-h"><span class="sk-h2__num" aria-hidden="true">＋</span>関連ページ</h2><ul class="sk-cards" role="list">${related.map((r) => `<li><a class="sk-card" href="${esc(r.href)}"><span class="sk-card__tag">${esc(r.tag)}</span><span class="sk-card__title">${esc(r.title)}</span><span class="sk-card__sub">${esc(r.sub)}</span></a></li>`).join("")}</ul></section>`;

  const policy = `<aside class="sk-policy" aria-labelledby="sk-policy-h"><h2 class="sk-policy__h" id="sk-policy-h">このページの方針</h2><ul role="list"><li>特定の候補者・政党・会派を支持したり、批判したりしません。案内役のまどか・たからワンも同じです</li><li>法令と、選挙管理委員会・市議会の公式資料だけを出典にし、まだ発表されていないことは「未発表」と書きます</li><li>候補者の一覧は、告示日に選挙管理委員会の公表を確認してから載せます</li><li>誤りに気づいたら、<a href="/goiken">ご意見箱</a>または<a href="/contact">お問い合わせ</a>からお知らせください</li></ul></aside>`;

  const bodyHtml = `<nav class="breadcrumb"><a href="/">トップ</a> &gt; <a href="/category/shigikai">市議会ウォッチ</a> &gt; 2027年市議選 特設ページ</nav>
<div class="sk">
${hero}
${nav}
${nittei}
${shikumi}
${teisu}
${tohyoritsu}
${tohyo}
${qaHtml}
${relatedHtml}
${policy}
<p class="sk-updated">公開：${esc(ymd(d.publishedAt))}／最終更新：${esc(ymd(d.lastUpdated))}</p>
</div>`;

  const url = `${siteUrl}/${SENKYO_PATH}`;
  const structuredData = [
    { "@context": "https://schema.org", "@type": "WebPage", name: d.title, description: d.description, url, datePublished: d.publishedAt, dateModified: d.lastUpdated, inLanguage: "ja", publisher: { "@type": "Organization", name: "Takarazuka Today", url: `${siteUrl}/` } },
    { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [
      { "@type": "ListItem", position: 1, name: "トップ", item: `${siteUrl}/` },
      { "@type": "ListItem", position: 2, name: "市議会ウォッチ", item: `${siteUrl}/category/shigikai` },
      { "@type": "ListItem", position: 3, name: "2027年市議選 特設ページ", item: url },
    ] },
  ];
  return layout({
    title: `${d.title}｜投票日・定数・投票率・投票の方法｜Takarazuka Today`,
    description: d.description,
    bodyHtml,
    canonicalUrl: url,
    structuredData,
    ogImage: SENKYO_OG_IMAGE,
    adsAllowed: false,
    bodyClass: "sk-page",
  });
}
