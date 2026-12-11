// まちカルテ S1（町丁目マスタ）のテスト
// 実行: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { expandGarbageLabel, unitForAddress, half, TOWN_SLUGS } from "../update-area-master.js";
import { loadMaster, validateMaster, townQualifies, townFacts } from "./area-master.js";

test("ごみカレンダーの区分名を町丁目に展開する（範囲・列挙・コンテナ収集箇所・丁目なし）", () => {
  assert.deepEqual(expandGarbageLabel("安倉北１～５丁目"), { container: false, units: ["安倉北1丁目", "安倉北2丁目", "安倉北3丁目", "安倉北4丁目", "安倉北5丁目"] });
  assert.deepEqual(expandGarbageLabel("青葉台１・２丁目"), { container: false, units: ["青葉台1丁目", "青葉台2丁目"] });
  assert.deepEqual(expandGarbageLabel("中山桜台５・６丁目(コンテナ収集箇所)"), { container: true, units: ["中山桜台5丁目", "中山桜台6丁目"] });
  assert.deepEqual(expandGarbageLabel("泉町"), { container: false, units: ["泉町"] });
  assert.deepEqual(expandGarbageLabel("西谷地区"), { container: false, units: ["西谷地区"] });
});

test("住所を町丁目に結び付けるのは、町丁目名のあとに番地が続くときだけ（推測で決めない）", () => {
  const names = ["中筋1丁目", "中筋山手1丁目", "泉町", "泉ガ丘", "高司4丁目", "大字大原野", "切畑字長尾山", "大字切畑", "大字川面"];
  assert.equal(unitForAddress("宝塚市中筋山手1丁目5番", names), "中筋山手1丁目");
  assert.equal(unitForAddress("宝塚市中筋1丁目5番", names), "中筋1丁目");
  assert.equal(unitForAddress("宝塚市泉町12番3", names), "泉町");
  assert.equal(unitForAddress("宝塚市高司4丁目 4番55号", names), "高司4丁目", "番地の前の空白は無視する");
  assert.equal(unitForAddress("宝塚市大原野字石保34-1", names), null, "地番の「字」表記は大字に結び付けない（位置を断定しない）");
  assert.equal(unitForAddress("宝塚市切畑字長尾山12", names), "切畑字長尾山", "同名の字の行があればそちらを優先");
  assert.equal(unitForAddress("宝塚市切畑字剣見1-2", names), null);
  assert.equal(unitForAddress("宝塚市川面長尾山15-16", names), null, "字の表記がない住所は結び付けない");
  assert.equal(unitForAddress("宝塚市東洋町地先", names), null);
});

test("表記の正規化：全角数字・異体字セレクタ・互換漢字（塚）", () => {
  assert.equal(half("青葉台１丁目"), "青葉台1丁目");
  assert.equal(half("宝塚\u{E0106}市"), "宝塚市");
  assert.equal(half("宝" + String.fromCharCode(0xfa10) + "市"), "宝塚市");
});

const master = loadMaster();

test("町丁目マスタ：検証エラーがなく、市全体の合計と町丁目の合計（非公表分を除く）が一致する", () => {
  assert.ok(master, "data/area-master/takarazuka.json がありません");
  assert.deepEqual(validateMaster(master), []);
  const units = master.towns.flatMap((t) => t.units);
  assert.ok(units.length >= 278, `町丁目が少なすぎます: ${units.length}`);
  for (const t of master.towns) assert.equal(TOWN_SLUGS[t.town], t.slug);
});

test("町丁目マスタ：合計が合わないデータは検証で止まる", () => {
  const broken = structuredClone(master);
  broken.towns[0].units[0].population += 1;
  assert.ok(validateMaster(broken).some((e) => e.includes("人口の合計")));
});

test("町名ページは、人口・ごみ収集日・町内の公園か避難所がそろう町だけに作る", () => {
  const byName = Object.fromEntries(master.towns.map((t) => [t.town, t]));
  assert.equal(townQualifies(byName["逆瀬川"], master), true);
  assert.equal(townQualifies(byName["大字玉瀬"], master), false, "ごみの区分を町名から決められない大字");
  assert.equal(townQualifies(byName["大字蔵人"], master), false, "人口が非公表の大字");
  for (const t of master.towns.filter((x) => townQualifies(x, master))) {
    const f = townFacts(master, t);
    for (const g of f.garbage) assert.ok(g.unitsHere.length > 0, `${t.town}: 町に含まれないごみ区分`);
    for (const p of f.parks) assert.ok(t.units.some((u) => u.name === p.unit));
  }
});

test("広告：/area/ 配下はすべて除外し、ほかの記事・ガイド・トップは従来どおり", async () => {
  const { adsAllowedFor } = await import("../templates.js");
  for (const p of ["/area/", "/area/sakasegawa/", "/area/sakasegawa/sakasegawa-1/", "/area/nakasuji/"]) assert.equal(adsAllowedFor({ category: "", pathname: p }), false, p);
  assert.equal(adsAllowedFor({ category: "行政・くらし", pathname: "/articles/zerocarbon-josei-2026" }), true);
  assert.equal(adsAllowedFor({ category: "", pathname: "/category/kurashi/gomi-guide" }), true);
  assert.equal(adsAllowedFor({ category: "", pathname: "/" }), true);
  assert.equal(adsAllowedFor({ category: "防災", pathname: "/articles/x" }), false, "カテゴリでの除外は従来どおり");
  assert.equal(adsAllowedFor({ category: "", pathname: "/livecam" }), false, "パスでの除外は従来どおり");
  assert.equal(adsAllowedFor({ category: "", pathname: "/areas-other" }), true, "/area/ で始まらないパスは対象外");
});

test("段階公開：publish.json の町名だけを公開し、条件を満たさない町名が載っていればビルドを止める", async () => {
  const fs = await import("node:fs");
  const os = await import("node:os");
  const path = await import("node:path");
  const { publishedTowns, PUBLISH_FILE } = await import("./area-master.js");
  const real = publishedTowns(master);
  const list = JSON.parse(fs.readFileSync(PUBLISH_FILE, "utf-8")).published;
  assert.deepEqual(real.published.map((t) => t.slug).sort(), [...list].sort());
  assert.ok(list.includes("sakasegawa"), "既存の /area/sakasegawa/ を消さない");
  assert.equal(real.published.length + real.preview.length, master.towns.filter((t) => townQualifies(t, master)).length);
  const tmp = path.join(os.tmpdir(), `publish-test-${process.pid}.json`);
  fs.writeFileSync(tmp, JSON.stringify({ published: ["oaza-tamase"] }));
  assert.throws(() => publishedTowns(master, tmp), /公開条件/);
  fs.writeFileSync(tmp, JSON.stringify({ published: ["no-such-town"] }));
  assert.throws(() => publishedTowns(master, tmp), /マスタにありません/);
  fs.unlinkSync(tmp);
});

test("避難所一覧：表ごとの列の違い・区分・セル内の改行と注記を正しく読む（2026-12 不具合の再発防止）", async () => {
  const { parseShelters } = await import("../update-area-master.js");
  const html = `<main><h3>第2地区</h3>
<table><caption>予備避難所</caption><thead><tr><th>名称</th><th>所在地</th><th>電話</th><th>浸水時の開設</th><th>土砂災害時の開設</th></tr></thead>
<tbody><tr><td>中央公民館</td><td>宝塚市末広町3番53号</td><td><p>0797-73-6600</p></td><td><p>&times;<br> ※1</p></td><td>〇</td></tr></tbody></table>
<p>※1&hellip;感染症対策における発熱者等の専用避難所として取扱うことがあります。</p>
<h3>福祉避難所</h3><table><thead><tr><th>名称</th><th>所在地</th><th>電話</th><th>浸水時の開設</th><th>土砂災害時の開設</th></tr></thead>
<tbody><tr><td>特別養護老人ホーム<br>ケアホーム 中山ちどり</td><td>宝塚市中山桜台1丁目7-1</td><td>0797-00-0000</td><td>〇</td><td>〇</td></tr></tbody></table>
<h3>避難地</h3><table><caption>避難地は火災等から一時的に身の安全を確保するための場所（空地）です。</caption><thead><tr><th>名称</th><th>所在地</th><th>浸水時の開設</th><th>土砂災害時の開設</th></tr></thead>
<tbody><tr><td>末広中央公園</td><td>宝塚市末広町1番</td><td>&times;</td><td>〇</td></tr></tbody></table>
<h3>川西市</h3><table><thead><tr><th>名称</th><th>所在地</th><th>電話</th></tr></thead><tbody><tr><td>某施設</td><td>川西市</td><td>000</td></tr></tbody></table></main>`;
  const { list } = parseShelters(html, ["末広町", "中山桜台1丁目"]);
  assert.equal(list.length, 3, "開設区分のない表（川西市）は読まない");
  const [a, b, c] = list;
  assert.deepEqual([a.name, a.type, a.district, a.flood, a.landslide, a.unit], ["中央公民館", "予備避難所", "第2地区", "×", "〇", "末広町"]);
  assert.match(a.notes[0], /^※1 感染症対策/);
  assert.deepEqual([b.name, b.type, b.district, b.flood, b.landslide], ["特別養護老人ホーム ケアホーム 中山ちどり", "福祉避難所", null, "〇", "〇"], "セル内の改行で名前を切らない・地区を引き継がない");
  assert.deepEqual([c.name, c.type, c.district, c.flood, c.landslide], ["末広中央公園", "避難地", null, "×", "〇"], "電話の列がない表でも列を取り違えない");
});

test("都市公園条例：本則の別表第1の表だけを、名称の語で絞らずに読む（附則の改正前の位置・森・庭園。2026-12 不具合の再発防止）", async () => {
  const { parseParks } = await import("../update-area-master.js");
  const html = `<p>附則 ただし、別表第1の改正規定（「</p><table><tr><td>山手台北公園</td><td>宝塚市切畑字長尾山7番918</td></tr></table><p>」を…）</p>
<p>別表第1 <span>(第3条関係)</span></p><table><tr><td>逆瀬川1丁目公園</td><td>宝塚市逆瀬川1丁目12番4</td></tr>
<tr><td>北雲雀きずきの森</td><td>宝塚市切畑字長尾山1番165</td></tr>
<tr><td>宝塚文化芸術センター庭園</td><td>宝` + String.fromCharCode(0xfa10) + `市武庫川町1030番</td></tr>
<tr><td>名称</td><td>位置</td></tr><tr><td>第1条</td><td>この条例は</td><td>3列目</td></tr></table>
<p>別表第2</p><table><tr><td>有料施設</td><td>宝塚市末広町1番</td></tr></table>`;
  const parks = parseParks(html, ["逆瀬川1丁目", "切畑字長尾山", "武庫川町"]);
  assert.deepEqual(parks.map((p) => [p.name, p.unit]), [["逆瀬川1丁目公園", "逆瀬川1丁目"], ["北雲雀きずきの森", "切畑字長尾山"], ["宝塚文化芸術センター庭園", "武庫川町"]]);
});

test("人口Excel：統計ページから「町丁・字別人口」のリンクだけを選び、決められなければ止める", async () => {
  const { findPopulationXlsLink } = await import("../update-area-master.js");
  const page = "https://www.city.takarazuka.hyogo.jp/1060687/1060729/1009913/index.html";
  const link = (href, text) => `<a href="${href}" target="_blank">${text}</a>`;
  const base = [
    link("../../../_res/x/_doutai/doutai-nenn.xlsx", "人口動態（年別）（平成15年から） （Excel 18.6 KB）"),
    link("../../../_res/x/_tukibetu/tukibetusuikei2611.xlsx", "月別推計人口（平成7年1月から） （Excel 33.2 KB）"),
    link("../../../_res/x/_nenrei/nenrei2612.xls", "年齢（1歳階級）別人口（令和7年1月から） （Excel 436.0 KB）"),
    link("../../../_res/x/_5sai/5sai2612.xls", "町丁・字別年齢（5歳階級）別人口（令和7年1月から） （Excel）"),
  ];
  const ok = [...base, link("../../../_res/x/_cyou/cyou2612.xls", "町丁・字別人口（令和7年1月から） （Excel 647.5 KB）")].join("\n");
  assert.equal(findPopulationXlsLink(ok, page).url, "https://www.city.takarazuka.hyogo.jp/_res/x/_cyou/cyou2612.xls", "ファイル名が変わってもリンクの名前で見つける");
  assert.throws(() => findPopulationXlsLink(base.join("\n"), page), /候補0件/, "リンクがなければ止める（URLを推測しない）");
  assert.throws(() => findPopulationXlsLink(ok + link("../../../_res/x/_cyou/old.xls", "町丁・字別人口（令和5年・6年）"), page), /候補2件/, "候補が複数なら止める");
  assert.throws(() => findPopulationXlsLink([...base, link("../../../_res/x/_cyou/cyou2701.xlsx", "町丁・字別人口（令和7年1月から）")].join("\n"), page), /\.xls ではありません/, "形式が変わったら止める");
});

test("人口Excel：最新のシートを選び、シート名と表題の年月が合わなければ止める", async () => {
  const { pickLatestSheet } = await import("../update-area-master.js");
  const sheet = (name, title) => [name, new Map([["0,0", title]])];
  const r = pickLatestSheet([sheet("2610", "宝塚市住民基本台帳人口（令和8年10月末現在）"), sheet("2611", "宝塚市住民基本台帳人口（令和８年１１月末現在）"), sheet("2509", "宝塚市住民基本台帳人口（令和7年9月末現在）")]);
  assert.equal(r.sheetName, "2611");
  assert.equal(r.asOf, "2026-11-30");
  assert.throws(() => pickLatestSheet([sheet("2611", "宝塚市住民基本台帳人口（令和8年10月末現在）")]), /一致しません/);
  assert.throws(() => pickLatestSheet([sheet("Sheet1", "x")]), /シートがありません/);
});

test("一覧の町名リンク：公開している町名だけをリンク（えんじ色の太字・下線・矢印のクラス）にし、ほかの町名はリンクに見せない", async () => {
  const { publishedTowns, indexTableHtml, townPath } = await import("./area-master.js");
  const master = loadMaster();
  const { published } = publishedTowns(master);
  const slugs = new Set(published.map((t) => t.slug));
  const html = indexTableHtml(master, slugs);
  const links = [...html.matchAll(/<a class="area-town-link" href="([^"]+)">([^<]+)<span class="area-town-arrow" aria-hidden="true">›<\/span><\/a>/g)];
  assert.equal(links.length, published.length);
  assert.deepEqual(links.map((m) => m[1]).sort(), published.map((t) => townPath(t)).sort());
  const rows = html.split("\n").filter((l) => l.startsWith("<tr data-q="));
  assert.equal(rows.length, master.towns.length);
  const unlinked = rows.filter((r) => !r.includes('class="area-town-link"'));
  assert.equal(unlinked.length, master.towns.length - published.length);
  for (const r of unlinked) assert.ok(!/^<tr data-q="[^"]*"><td[^>]*><a /.test(r), "未公開の町名をリンクにしない");
  for (const t of master.towns) assert.ok(html.includes(`<tr data-q="${[t.town, ...t.units.map((u) => u.name)].join(" ")}">`), `絞り込みの data-q は従来どおり：${t.town}`);
});

test("まちカルテ一覧の冒頭：全町丁目・町名ページ・先行版の詳しいページの違いを件数つきで説明し、ランキングへのカードを置く", async () => {
  const { publishedTowns, indexIntro } = await import("./area-master.js");
  const master = loadMaster();
  const { published } = publishedTowns(master);
  const areas = [{ name: "逆瀬川1丁目", district: { slug: "sakasegawa", name: "逆瀬川" } }];
  const age = { source: { asOf: "2026-10-31" } };
  const intro = indexIntro(master, published, areas, age, "/area/ranking/");
  assert.equal(intro.lead, `宝塚市の全281町丁目（126町名）の世帯数・人口を一覧にしています。うち${published.length}町名は、町名ごとのページで、町丁目別の世帯数・人口、ごみの収集日、町内の公園・避難所を確認できます。逆瀬川1丁目には、投票所・子育て施設・AEDなども載せた先行版の詳しいページがあり、逆瀬川の町名ページから移動できます。町名ごとのページは、内容を確かめたものから順に追加します。`);
  assert.ok(!/逆瀬川1丁目だけ/.test(intro.lead), "古い説明を残さない");
  assert.match(intro.featureHtml, /^<a class="area-feature-card" href="\/area\/ranking\/">/);
  assert.match(intro.featureHtml, /<span class="area-feature-card__title">数字で見る宝塚市の町丁目<\/span>/);
  assert.match(intro.featureHtml, /人口・人口密度・1世帯あたり人数、0〜14歳の人数と割合、65歳以上の割合を比較できます（2026年10月31日時点）/);
  assert.match(intro.featureHtml, /2026年10月31日時点/);
  assert.ok(intro.townSlugs.has("sakasegawa"), "町名ページのある地区は一覧の末尾に出さない");
  assert.equal(indexIntro(master, published, areas, null, "/area/ranking/").featureHtml, "", "年齢別人口が無ければカードを出さない");
});

test("町名ページ：町内に避難所の掲載がない町は、無いことと市の一覧への案内を出し、施設名を補わない", async () => {
  const { loadMaster, publishedTowns, townFacts, townSectionsHtml } = await import("./area-master.js");
  const master = loadMaster();
  const section = (id, _icon, heading, html) => `<section id="${id}"><h2>${heading}</h2>${html}</section>`;
  const towns = publishedTowns(master).published;
  const none = towns.filter((t) => townFacts(master, t).shelters.length === 0);
  assert.ok(none.length > 0 && none.length < towns.length);
  for (const t of towns) {
    const part = /<section id="shelters">.*?<\/section>/s.exec(townSectionsHtml(master, t, { section }))[0];
    const isNone = none.includes(t);
    assert.equal(part.includes(`${t.town}の中に所在地がある施設・場所は載っていません`), isNone, t.town);
    assert.ok(part.includes(master.sources.shelters.url), t.town);
    if (isNone) {
      assert.ok(!part.includes("<table"), t.town);
      for (const s of master.shelters) assert.ok(!part.includes(s.name), `${t.town}: ${s.name}`);
    }
  }
  // 「載っていない」と書く町の名前が、町丁目に結び付けられなかった施設の所在地にも無いこと
  for (const s of master.shelters.filter((x) => !x.unit)) for (const t of none) assert.ok(!s.address.startsWith(t.town), `${t.town}: ${s.name}`);
});

test("町名ページ：コンテナ収集箇所は、通常の収集日より後に出す", async () => {
  const { loadMaster, publishedTowns, townFacts, townSectionsHtml } = await import("./area-master.js");
  const master = loadMaster();
  const section = (id, _icon, heading, html) => `<section id="${id}"><h2>${heading}</h2>${html}</section>`;
  const towns = publishedTowns(master).published.filter((t) => townFacts(master, t).garbage.some((g) => g.container));
  assert.ok(towns.length > 0);
  for (const t of towns) {
    const part = /<section id="garbage">.*?<\/section>/s.exec(townSectionsHtml(master, t, { section }))[0];
    const heads = [...part.matchAll(/<div class="rule-card"><strong>(.*?)<\/strong>/g)].map((m) => m[1].includes("コンテナ収集箇所"));
    assert.equal(heads.length, townFacts(master, t).garbage.length, t.town);
    assert.deepEqual(heads, [...heads].sort((a, b) => a - b), t.town);
    assert.ok(part.indexOf("note-box") < part.indexOf("rule-card"), "コンテナ収集箇所があることの注意は先頭のまま");
  }
});
