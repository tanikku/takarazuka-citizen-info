// 情報源ごとの取得を順に実行する。1つが失敗しても残りを続け、最後に全体の成否を返す（fetch-all.js から使う）
export const SOURCES = [
  { name: "宝塚市公式サイト", script: "fetch-news.js" },
  { name: "兵庫県記者発表", script: "fetch-hyogo-pref.js" },
  { name: "兵庫県警察", script: "fetch-hyogo-police.js" },
];

// run(script) は { ok, message } を返す
export function runSources(sources, run) {
  return sources.map((source) => {
    let outcome;
    try {
      outcome = run(source.script);
    } catch (error) {
      outcome = { ok: false, message: error.message };
    }
    return { ...source, ...outcome };
  });
}

// Actions の実行結果の画面（Summary）に出す表
export function summaryMarkdown(results) {
  const cell = (s) => String(s).replace(/\r?\n/g, " ").replace(/\|/g, "／");
  return ["## 候補記事の取得結果", "", "| 情報源 | 結果 | 内容 |", "| --- | --- | --- |", ...results.map((r) => `| ${r.name} | ${r.ok ? "成功" : "**失敗**"} | ${cell(r.message)} |`), ""].join("\n");
}
