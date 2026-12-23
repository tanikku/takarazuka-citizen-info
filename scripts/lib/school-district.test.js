// S2 学校区データベースのテスト
// 実行: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { loadSchoolDistrict, unitSchools, townSchoolsHtml, gakkuIndexBody, s2Publication, s2Dates, schoolDistrictContentHash, isRealDate, townSchoolsLastmod } from "./school-district.js";
import { loadMaster } from "./area-master.js";

const sd = loadSchoolDistrict();
const m = loadMaster();
// 下書きのときの振る舞いを確かめるための写し（本番のデータは2026-12-23に公開承認済みで published）
const draft = { ...sd, publication: { status: "draft", publishedAt: null, approval: null } };

test("校区データ：校区表の248行、小学校23校・中学校12校がすべて校区を持つ", () => {
  assert.ok(sd, "data/school-district/takarazuka.json がありません");
  assert.equal(sd.rows.length, 248);
  assert.equal(sd.schools.elementary.length, 23);
  assert.equal(sd.schools.junior.length, 12);
  assert.equal(sd.effectiveFrom, "2026-04-01");
});

test("町丁目マスタの全281町丁目が校区表のどこかに当たる（町名だけで決めない）", () => {
  const units = m.towns.flatMap((t) => t.units.map((u) => u.name));
  assert.equal(units.length, 281);
  for (const u of units) assert.notEqual(unitSchools(sd, u).status, "none", u);
});

test("番（地）・号で分かれる町丁目は、学校を1つに決めず、条件の行をそのまま示す", () => {
  const s = unitSchools(sd, "御殿山4丁目");
  assert.equal(s.status, "split");
  assert.deepEqual(new Set(s.rows.map((r) => r.elementary)), new Set(["宝塚小学校", "すみれガ丘小学校"]));
  assert.ok(s.rows.some((r) => r.condition && r.condition.includes("１１番３号")));
  const k = unitSchools(sd, "高司1丁目");
  assert.equal(k.status, "split");
  assert.equal(k.elementary, undefined, "分かれる町丁目に単一の学校を付けない");
});

test("条件の行があっても学校が1組なら確定、資料が食い違う行があれば要確認", () => {
  const n = unitSchools(sd, "中山桜台6丁目");
  assert.equal(n.status, "single");
  assert.equal(n.elementary, "中山台小学校");
  const k = unitSchools(sd, "口谷西3丁目");
  assert.equal(k.status, "split");
  assert.equal(k.flagged, true);
  const sha = unitSchools(sd, "社町");
  assert.equal(sha.flagged, true);
});

test("特例（宝塚第一小の選択地域・光明小区の経過措置）を行に印で残し、説明を表示する", () => {
  const s = unitSchools(sd, "南口1丁目");
  assert.equal(s.elementary, "宝塚第一小学校");
  assert.equal(s.rows[0].elementaryNote, "daiichi-selection");
  const town = m.towns.find((t) => t.town === "南口");
  const html = townSchoolsHtml(sd, town);
  assert.match(html, /宝塚第一小学校（※）/);
  assert.match(html, /末広小学校・逆瀬台小学校・西山小学校/);
  const kom = unitSchools(sd, "光明町");
  assert.equal(kom.rows[0].juniorNote, "komyo-transition");
});

test("一覧ページ：全行・要確認の注記・番と番地の読み方・出典と適用開始日を載せる", () => {
  const html = gakkuIndexBody(sd);
  assert.equal((html.match(/<tr data-q=/g) || []).length, 248);
  assert.equal((html.match(/<strong>要確認<\/strong>/g) || []).length, sd.rows.filter((r) => r.needsCheck).length);
  assert.match(html, /住居表示の「番」と、土地の番号（地番）の「番地」/);
  assert.match(html, /2026年4月1日から適用/);
  assert.match(html, /正式に決まり施行されるまで、この一覧には反映しません/);
});

test("要確認の行：町丁目単位にまとめても要確認が消えず、学校を1つに決めた表示にならない", () => {
  const units = m.towns.flatMap((t) => t.units.map((u) => u.name));
  const flaggedUnits = new Set(sd.rows.filter((r) => r.needsCheck).flatMap((r) => r.units));
  assert.deepEqual([...flaggedUnits].sort(), ["切畑字長尾山", "口谷西3丁目", "社町"].sort());
  let single = 0;
  for (const u of units) {
    const s = unitSchools(sd, u);
    if (s.status === "single") {
      single++;
      assert.ok(s.rows.every((r) => !r.needsCheck), `${u}: 要確認の行があるのに確定扱い`);
    }
    if (flaggedUnits.has(u)) {
      assert.equal(s.status, "split", u);
      assert.equal(s.flagged, true, u);
      assert.equal(s.elementary, undefined, u);
    }
  }
  assert.equal(single, 262, "1組に決まる町丁目の数（要確認の行の影響を除いた数）");
  for (const name of flaggedUnits) {
    const town = m.towns.find((t) => t.units.some((u) => u.name === name));
    const html = townSchoolsHtml(sd, town);
    assert.ok(!new RegExp(`<strong>${name}</strong>：小学校 `).test(html), `${name}: 確定の書き方になっている`);
    assert.match(html, new RegExp(`<strong>${name}</strong>：番（地）・号によって学校が分かれます。[^<]*<br><strong>要確認</strong>`));
  }
});

test("特例（※）と未確認（要確認）を混同しない", () => {
  const special = sd.rows.filter((r) => r.elementaryNote || r.juniorNote);
  assert.ok(special.length > 0);
  assert.ok(special.every((r) => !r.needsCheck || r.label === "社町"), "特例の行に要確認を付けない（社町は別の理由）");
  const html = gakkuIndexBody(sd);
  assert.equal((html.match(/<strong>要確認<\/strong>/g) || []).length, 9);
  assert.match(html, /宝塚第一小学校区は選択地域/);
});

test("市の回答（住居表示の有無）：回答のあった番号だけに付け、要確認と学校はそのまま残す", () => {
  const noted = sd.rows.filter((r) => r.addressNote);
  assert.deepEqual(noted.map((r) => `${r.label}|${r.condition ?? ""}|${r.elementary}|${r.junior}`).sort(), [
    "切畑字長尾山|７，８番地|山手台小学校|山手台中学校",
    "口谷西３|２９番地の１～３号|丸橋小学校|南ひばりガ丘中学校",
    "口谷西３|２９番地の５～８号|丸橋小学校|南ひばりガ丘中学校",
    "口谷西３|２９番地の９～３０号|長尾南小学校|南ひばりガ丘中学校",
    "口谷西３|２９番地の４６，４７号|丸橋小学校|南ひばりガ丘中学校",
    "口谷西３|２９番地の４８号|長尾南小学校|南ひばりガ丘中学校",
    "口谷西３|２９番地の４９号|丸橋小学校|南ひばりガ丘中学校",
    "大字米谷||売布小学校|宝塚中学校",
    "社町|４番（4・7・8・104以外）|西山小学校|宝梅中学校",
    "米谷字蕨野||小浜小学校|宝塚中学校",
  ].sort());
  const note = (cond) => noted.find((r) => r.condition === cond).addressNote;
  assert.match(note("２９番地の５～８号"), /^29番地の5号の住居表示/, "6～8号に広げない");
  assert.match(note("２９番地の９～３０号"), /^29番地の9～11号の住居表示/, "12～30号に広げない");
  assert.match(note("４番（4・7・8・104以外）"), /^4番4号の住居表示/, "社町4番全体に広げない");
  for (const r of noted) assert.match(r.addressNote, /土地の地番や区域がないという意味ではありません/);
  assert.equal(sd.rows.filter((r) => r.needsCheck).length, 9);
  assert.equal(noted.filter((r) => !r.needsCheck).map((r) => r.label).join(), "大字米谷", "要確認のない行で回答があるのは大字米谷だけ");
  const html = gakkuIndexBody(sd);
  assert.equal((html.match(/<strong>市の回答<\/strong>/g) || []).length, 10);
  assert.match(html, /現在の住居表示（住所）として使われているとは限りません/);
  assert.match(html, /学校の指定の正式な根拠は規則で、校区表は参考資料です/);
  for (const w of ["米谷字蕨野", "大字米谷"]) assert.equal(noted.find((r) => r.label === w).addressNote, `${w}の住居表示は現存せず、校区の指定対象となる住所はありません（土地の地番や区域がないという意味ではありません）。`);
  assert.ok(noted.filter((r) => !["米谷字蕨野", "大字米谷"].includes(r.label)).every((r) => !r.addressNote.includes("指定対象")), "「指定対象となる住所はない」は米谷の2件だけ");
  assert.doesNotMatch(html + JSON.stringify(sd), /蔵野/, "誤った地名を載せない");
  // 規則の改正予定は、注意事項の1か所だけに書き、改正の内容や要確認の解消を約束しない（PM判断 2026-12-23）
  assert.doesNotMatch(JSON.stringify(sd), /2027年|規則改正|改正の予定/, "データ（行の注記）には改正予定を書かない");
  assert.equal((html.match(/規則の改正は2027年3月ごろの予定です/g) || []).length, 1, "注意事項として1回だけ");
  assert.match(html, /改正の内容は公表されていないため、このページは現行の規則と校区表にもとづいています/);
  assert.doesNotMatch(html, /解消され(ます|る予定)|修正され(ます|る予定)|改正されました|修正されました/, "解消・修正を確約したり、改正済みと書いたりしない");
  const maitani = townSchoolsHtml(sd, m.towns.find((t) => t.town === "大字米谷"));
  assert.match(maitani, /<strong>大字米谷<\/strong>：小学校 売布小学校／中学校 宝塚中学校<br><strong>市の回答<\/strong>/);
});

test("スマホ表示：学校区の表だけに印を付け、小学校・中学校の列を指す（内容は変えない）", () => {
  const html = gakkuIndexBody(sd);
  assert.equal((html.match(/class="data-table gakku-table"/g) || []).length, 1);
  const tds = [...html.matchAll(/<tr data-q=[^>]*>(.*?)<\/tr>/gs)][0][1].match(/<td[^>]*>.*?<\/td>/gs);
  assert.deepEqual(tds.map((x) => (x.match(/class="([^"]+)"/) || [])[1] ?? ""), ["gakku-label", "", "gakku-school", "gakku-school", "gakku-memo"]);
  const town = townSchoolsHtml(sd, m.towns.find((t) => t.town === "口谷西"));
  const row = town.match(/<tr>(<td.*?)<\/tr>/s)[1].match(/<td[^>]*>.*?<\/td>/gs);
  assert.deepEqual(row.map((x) => (x.match(/class="([^"]+)"/) || [])[1] ?? ""), ["", "gakku-school", "gakku-school", "gakku-memo"]);
  assert.match(row[1], />長尾南小学校</);
});

test("要確認の解除：規則と号の範囲・学校が完全に一致した口谷西3丁目29番地の7行だけ。残る9行と学校はそのまま", () => {
  const key = (r) => `${r.label}|${r.condition ?? ""}`;
  const lifted = ["２９番地の４号", "２９番地の３１～４４号", "２９番地の５０～５３号", "２９番地の５４～６２号", "２９番地の６３，６４号", "２９番地の６５号", "２９番地の６６～７４号"].map((c) => `口谷西３|${c}`);
  for (const k of lifted) assert.equal(sd.rows.find((r) => key(r) === k).needsCheck, null, k);
  assert.deepEqual(sd.rows.filter((r) => r.needsCheck).map(key).sort(), [
    "切畑字長尾山|７，８番地", "口谷西３|２９番地の１～３号", "口谷西３|２９番地の５～８号", "口谷西３|２９番地の９～３０号",
    "口谷西３|２９番地の４６，４７号", "口谷西３|２９番地の４８号", "口谷西３|２９番地の４９号", "米谷字蕨野|", "社町|４番（4・7・8・104以外）",
  ].sort());
  const school = Object.fromEntries(sd.rows.filter((r) => r.label === "口谷西３" && r.condition?.startsWith("２９番地")).map((r) => [r.condition, `${r.elementary}|${r.junior}`]));
  assert.equal(school["２９番地の４号"], "長尾南小学校|南ひばりガ丘中学校");
  assert.equal(school["２９番地の３１～４４号"], "丸橋小学校|南ひばりガ丘中学校");
  assert.equal(school["２９番地の６６～７４号"], "長尾南小学校|南ひばりガ丘中学校");
  const k = unitSchools(sd, "口谷西3丁目");
  assert.equal(k.status, "split");
  assert.equal(k.flagged, true, "口谷西3丁目には要確認の行が残る");
  assert.match(sd.rows.find((r) => key(r) === "社町|４番（4・7・8・104以外）").addressNote, /^4番4号の住居表示/, "社町の市の回答の注記は残す");
});

test("公開の安全装置：draft は本番に出さず、S2_PREVIEW=1 のローカルだけ確認用に出す（Cloudflare・CIでは無視）", () => {
  assert.equal(s2Publication(draft, { master: m, env: {} }).mode, "off");
  assert.equal(s2Publication(draft, { master: m, env: { S2_PREVIEW: "1" } }).mode, "preview");
  assert.equal(s2Publication(draft, { master: m, env: { S2_PREVIEW: "1", CF_PAGES: "1" } }).mode, "off");
  assert.equal(s2Publication(draft, { master: m, env: { S2_PREVIEW: "1", CI: "true" } }).mode, "off");
});

test("公開の安全装置：published でも、公開日・明示的な承認・内容ハッシュの一致がそろわなければビルドを止め、公開日前は出さない", () => {
  const now = new Date("2026-12-25T03:00:00Z");
  const approval = { approvedBy: "宝塚Today運営者", approvedAt: "2026-12-24T10:00:00+09:00", evidence: "テスト用の根拠", contentHash: schoolDistrictContentHash(sd, m) };
  const pub = (p) => ({ ...sd, publication: { status: "published", ...p } });
  assert.equal(s2Publication(pub({ publishedAt: "2026-12-25", approval }), { master: m, env: {}, now }).mode, "publish");
  assert.equal(s2Publication(pub({ publishedAt: "2026-12-26", approval }), { master: m, env: {}, now }).mode, "off", "公開日の前は出さない");
  assert.throws(() => s2Publication(pub({ publishedAt: null, approval }), { master: m, env: {}, now }), /公開日/);
  assert.throws(() => s2Publication(pub({ publishedAt: "2026-12-25", approval: null }), { master: m, env: {}, now }), /公開承認/);
  const changed = { ...sd, rows: sd.rows.map((r, i) => (i === 0 ? { ...r, elementary: "変更" } : r)) };
  assert.throws(() => s2Publication({ ...changed, publication: { status: "published", publishedAt: "2026-12-25", approval } }, { master: m, env: {}, now }), /内容ハッシュ/);
  assert.throws(() => s2Publication({ ...sd, publication: { status: "公開" } }, { master: m, env: {} }), /draft か published/);
});

test("日付：初回公開日・内容の更新日・元資料の確認日を分け、公開時は更新日を公開日より前にしない。取り込み日は使わない", () => {
  assert.deepEqual(s2Dates(draft), { published: null, modified: "2026-12-23", sourcesChecked: "2026-12-23" });
  const p = { ...sd, publication: { status: "published", publishedAt: "2027-01-09" } };
  assert.deepEqual(s2Dates(p), { published: "2027-01-09", modified: "2027-01-09", sourcesChecked: "2026-12-23" });
  const html = gakkuIndexBody(draft, { preview: true });
  assert.match(html, /公開前の確認用ページです/);
  assert.match(html, /公開日：未公開（確認用）　内容の更新日：2026年12月23日　元資料の確認日：2026年12月23日/);
  assert.ok(!html.includes("2026年12月8日"), "取り込み日（generatedAt）を公開日・更新日に使わない");
});

test("注意表示：要確認の9行は条件の欄に文字で［要確認］を付け、表の前に案内を置く。学校・条件は変えない", () => {
  const html = gakkuIndexBody(sd);
  assert.equal((html.match(/<strong class="gakku-flag">［要確認］<\/strong>/g) || []).length, 9);
  assert.ok(html.indexOf('class="gakku-flag-note"') < html.indexOf('<table'), "案内は表の前");
  assert.match(html, /学校名を確定した情報として扱わず/);
  const kuchi = townSchoolsHtml(sd, m.towns.find((t) => t.town === "口谷西"));
  assert.equal((kuchi.match(/［要確認］<\/strong>/g) || []).length, 6);
  assert.ok(kuchi.indexOf('class="gakku-flag-note"') < kuchi.indexOf("<table"));
  const row = (label, cond) => sd.rows.find((r) => r.label === label && r.condition === cond);
  assert.match(row("切畑字長尾山", "７，８番地").needsCheck, /正式な指定校は市への確認が必要$/);
  assert.equal(row("切畑字長尾山", "７，８番地").elementary, "山手台小学校");
  const w = html.slice(html.indexOf(">米谷字蕨野<"));
  assert.ok(w.indexOf("<strong>市の回答</strong>") < w.indexOf("<strong>要確認</strong>"), "米谷字蕨野は市の回答を先に出す");
  const k = html.slice(html.indexOf(">口谷西３<"));
  assert.ok(k.indexOf("<strong>要確認</strong>") < k.indexOf("<strong>市の回答</strong>"), "ほかの行の順番は変えない");
  assert.deepEqual(sd.rows.filter((r) => r.noDesignatedAddress).map((r) => r.label).sort(), ["大字米谷", "米谷字蕨野"]);
});

test("日付の妥当性：実在する暦日だけを認める（うるう年・月末・存在しない日付）。下書きの公開日未設定は認める", () => {
  for (const d of ["2028-02-29", "2026-12-31", "2026-04-30", "2027-01-01"]) assert.ok(isRealDate(d), d);
  for (const d of ["2027-02-29", "2026-02-30", "2026-04-31", "2026-13-01", "2026-00-10", "2026-12-00", "0000-01-01", "2026/12/25", "2026-12-25T00:00", " 2026-12-25", "", null, undefined]) assert.ok(!isRealDate(d), String(d));
  assert.equal(s2Publication({ ...sd, publication: { status: "draft", publishedAt: null, approval: null } }, { master: m, env: {} }).mode, "off");
  assert.throws(() => s2Publication({ ...sd, publication: { status: "draft", publishedAt: "2026-02-30", approval: null } }, { master: m, env: {} }), /実在する日付/);
  const now = new Date("2026-12-25T03:00:00Z");
  const approval = { approvedBy: "宝塚Today運営者", approvedAt: "2026-12-24T10:00:00+09:00", evidence: "テスト用の根拠", contentHash: schoolDistrictContentHash(sd, m) };
  for (const d of ["2026-02-30", "2026-13-45", "0000-01-01"]) assert.throws(() => s2Publication({ ...sd, publication: { status: "published", publishedAt: d, approval } }, { master: m, env: {}, now }), /実在する日付/, d);
});

test("承認情報の検証：空白だけの値・日時でない承認日時・未来の承認・公開日より後の承認を拒否し、日本時間で公開日当日の承認は認める", () => {
  const now = new Date("2026-12-25T03:00:00Z"); // 日本時間 12:00
  const base = { approvedBy: "宝塚Today運営者", approvedAt: "2026-12-24T10:00:00+09:00", evidence: "テスト用の根拠", contentHash: schoolDistrictContentHash(sd, m) };
  const run = (a, publishedAt = "2026-12-25") => s2Publication({ ...sd, publication: { status: "published", publishedAt, approval: { ...base, ...a } } }, { master: m, env: {}, now });
  assert.equal(run({}).mode, "publish");
  assert.throws(() => run({ approvedBy: "  " }), /承認者・根拠/);
  assert.throws(() => run({ evidence: "\u3000" }), /承認者・根拠/);
  for (const at of ["あとで", "2026-12-24", "2026-12-24 10:00:00", "2026-12-24T10:00:00", "2026-02-30T10:00:00+09:00"]) assert.throws(() => run({ approvedAt: at }), /承認日時/, at);
  assert.throws(() => run({ approvedAt: "2026-12-25T13:00:00+09:00" }), /未来/);
  assert.throws(() => run({ approvedAt: "2026-12-25T01:00:00+09:00" }, "2026-12-24"), /公開日より後/);
  assert.equal(run({ approvedAt: "2026-12-25T00:10:00+09:00" }).mode, "publish", "日本時間で公開日当日の承認は認める");
  assert.equal(run({ approvedAt: "2026-12-24T16:00:00Z" }).mode, "publish", "UTCでは前日でも日本時間で当日なら認める");
});

test("町名ページのサイトマップの日付：初回公開日まで進め、その後はその町名の行を直したときだけ進める（全町名を一律には進めない）", () => {
  const kuchi = m.towns.find((t) => t.town === "口谷西"), other = m.towns.find((t) => t.town === "南口");
  assert.equal(townSchoolsLastmod(draft, kuchi, "2026-12-07"), "2026-12-07", "下書きでは進めない");
  const pub = { ...sd, publication: { status: "published", publishedAt: "2027-01-09" } };
  assert.equal(townSchoolsLastmod(pub, kuchi, "2026-12-07"), "2027-01-09");
  assert.equal(townSchoolsLastmod(pub, other, "2026-12-07"), "2027-01-09");
  const revised = { ...pub, rows: pub.rows.map((r) => (r.units.includes("口谷西3丁目") && r.needsCheck ? { ...r, revisedAt: "2027-01-15" } : r)) };
  assert.equal(townSchoolsLastmod(revised, kuchi, "2026-12-07"), "2027-01-15", "直した行がある町名だけ進む");
  assert.equal(townSchoolsLastmod(revised, other, "2026-12-07"), "2027-01-09", "ほかの町名は進まない");
  assert.equal(townSchoolsLastmod({ ...pub, sharedUpdatedAt: "2027-04-01" }, other, "2026-12-07"), "2027-04-01", "共通の文言を直したときだけ全町名");
  assert.equal(townSchoolsLastmod(pub, kuchi, "2027-02-01"), "2027-02-01", "町丁目マスタの日付が新しければそのまま");
});

test("内容ハッシュの範囲：学校区の掲載内容・案内文・町名と町丁目の対応を守り、学校区に関係しない町丁目マスタの項目（人口など）は含めない", () => {
  const h = schoolDistrictContentHash(sd, m);
  const mPop = { ...m, towns: m.towns.map((t, i) => (i === 0 ? { ...t, units: t.units.map((u) => ({ ...u, population: (u.population ?? 0) + 1 })) } : t)) };
  assert.equal(schoolDistrictContentHash(sd, mPop), h, "人口が変わってもハッシュは変わらない");
  const kuchi = m.towns.findIndex((t) => t.town === "口谷西");
  const mMove = { ...m, towns: m.towns.map((t, i) => (i === kuchi ? { ...t, units: t.units.slice(0, -1) } : t)) };
  assert.notEqual(schoolDistrictContentHash(sd, mMove), h, "町名と町丁目の対応が変われば検知する");
  const flip = (f) => schoolDistrictContentHash({ ...sd, rows: sd.rows.map((r, i) => (i === 45 ? f(r) : r)) }, m);
  for (const f of [(r) => ({ ...r, elementary: "変更" }), (r) => ({ ...r, condition: "変更" }), (r) => ({ ...r, needsCheck: null }), (r) => ({ ...r, addressNote: "変更" }), (r) => ({ ...r, units: [] })]) assert.notEqual(flip(f), h);
  assert.notEqual(schoolDistrictContentHash({ ...sd, specialRules: sd.specialRules.slice(1) }, m), h, "特例");
  assert.equal(schoolDistrictContentHash({ ...sd, publication: { status: "published", publishedAt: "2027-01-09" }, contentUpdatedAt: "2027-01-09" }, m), h, "公開状態・日付は含めない");
});

test("日付の追従：一覧ページの更新日は行の改訂・共通の文言の改訂まで進み、公開時に未来の内容の日付があればビルドを止める", () => {
  const pub = { ...sd, publication: { status: "published", publishedAt: "2026-12-15" }, contentUpdatedAt: "2026-12-16" };
  const rev = { ...pub, rows: pub.rows.map((r, i) => (i === 45 ? { ...r, revisedAt: "2026-12-18" } : r)) };
  assert.equal(s2Dates(rev).modified, "2026-12-18", "行の改訂");
  assert.equal(s2Dates({ ...pub, sharedUpdatedAt: "2026-12-17" }).modified, "2026-12-17", "共通の文言の改訂");
  const now = new Date("2026-12-19T03:00:00Z");
  const approval = { approvedBy: "宝塚Today運営者", approvedAt: "2026-12-15T09:00:00+09:00", evidence: "テスト用の根拠" };
  const run = (x) => s2Publication({ ...x, publication: { status: "published", publishedAt: "2026-12-15", approval: { ...approval, contentHash: schoolDistrictContentHash(x, m) } } }, { master: m, env: {}, now });
  assert.equal(run(rev).mode, "publish");
  assert.throws(() => run({ ...pub, rows: pub.rows.map((r, i) => (i === 45 ? { ...r, revisedAt: "2027-06-01" } : r)) }), /未来/);
  assert.throws(() => run({ ...pub, sharedUpdatedAt: "2026-12-20" }), /未来/);
  assert.throws(() => run({ ...pub, contentUpdatedAt: "2026-12-20" }), /未来/);
});

test("要確認の行は、条件の欄だけでなく学校名の欄にも印を付ける（スマホで備考が画面外でも確定情報に見せない）", () => {
  const html = gakkuIndexBody(sd);
  const n = sd.rows.filter((r) => r.needsCheck).length;
  assert.equal((html.match(/<span class="gakku-flag">（要確認）<\/span>/g) || []).length, n * 2, "小学校・中学校の両方");
  for (const r of sd.rows.filter((x) => !x.needsCheck).slice(0, 5)) assert.ok(!html.includes(`${r.elementary}<br><span class="gakku-flag">`) || sd.rows.some((x) => x.needsCheck && x.elementary === r.elementary));
});

test("公開承認（2026-12-23）：本番のデータは運営者が承認した内容ハッシュと一致し、公開日以降だけ出す。要確認9行と指定校は承認時のまま", () => {
  const APPROVED = "064b2d2204f65559d820b994f737a0147a73baa5d0d692f0b1522fc0f7292834";
  assert.equal(sd.publication.status, "published");
  assert.equal(sd.publication.publishedAt, "2026-12-23");
  assert.equal(sd.publication.approval.contentHash, APPROVED);
  assert.equal(schoolDistrictContentHash(sd, m), APPROVED, "承認後に内容が変わっていない");
  assert.equal(s2Publication(sd, { master: m, env: {}, now: new Date("2026-12-23T13:00:00Z") }).mode, "publish");
  assert.throws(() => s2Publication(sd, { master: m, env: {}, now: new Date("2026-12-22T14:00:00Z") }), /未来/, "承認日時より前の時点ではビルドを止める");
  assert.equal(sd.rows.filter((r) => r.needsCheck).length, 9);
});
