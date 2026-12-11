// 3つの情報源から候補記事を取得する。失敗した情報源があれば、残りを終えてから終了コード1で終わる
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SOURCES, runSources, summaryMarkdown } from "./lib/fetch-runner.js";

const DIR = path.dirname(fileURLToPath(import.meta.url));

const results = runSources(SOURCES, (script) => {
  const r = spawnSync(process.execPath, [path.join(DIR, script)], { encoding: "utf-8", timeout: 180000 });
  process.stdout.write(r.stdout ?? "");
  process.stderr.write(r.stderr ?? "");
  const lines = `${r.stdout ?? ""}\n${r.stderr ?? ""}`.split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("保存先") && !l.startsWith("::"));
  return { ok: r.status === 0, message: r.error ? `実行できませんでした（${r.error.code}）` : lines[0] ?? "" };
});

for (const r of results) if (!r.ok) console.log(`::error title=${r.name}の取得に失敗::${r.message}`);
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, summaryMarkdown(results));
if (results.some((r) => !r.ok)) process.exitCode = 1;
