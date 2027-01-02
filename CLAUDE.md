# 宝塚市民向け情報サイト「Takarazuka Today」 (CLAUDE.md)

このファイルはこのプロジェクト専用の設定です。
（グローバル設定 `~/.claude/CLAUDE.md` の内容も併せて適用されます）

Context消費を抑えるため、詳細はすべて以下の4ファイルに分離している。**作業前に必ず目的に応じたファイルを参照すること**。**新しいスレッドでは、最初に [CHAT_START.md](./CHAT_START.md) を開き、その順に確認する**。

- **[NEXT_TASK.md](./NEXT_TASK.md)** — 次にやるべきことの実行用TODOリスト。作業開始前に必ず確認する
- **[PROJECT_STATUS.md](./PROJECT_STATUS.md)** — 現在の実装状況、採用済み機能、保留事項、次フェーズ候補
- **[PROJECT_RULES.md](./PROJECT_RULES.md)** — PM品質管理、運営ルール、記事生成ルール、SEO方針、SNS方針、ソース採用基準、自動化方針、デザイン方針
- **[DECISIONS.md](./DECISIONS.md)** — 過去の重要な意思決定とその理由（採用/不採用判断、規約調査結果、UI変更の経緯など）

簡易版の方針サマリーは [SKILL_TAKARAZUKA_TODAY.md](./SKILL_TAKARAZUKA_TODAY.md) にもある（PROJECT_RULES.mdが詳細版）。

## 作業許可範囲（最重要・2026-12-31 運営者・PM指示）
- 宝塚Todayの作業・成果物・報告資料・プレビュー・調査資料・Worktreeは、すべて `C:\Users\user\Desktop\AIの作業場\宝塚市民向け情報サイト` の配下に置く。作業開始時に、現在の作業パスがこの中にあるかを確認する
- Desktop直下・Temp・「AIの作業場」直下・他のプロジェクト・`Codexの作業場` を作業場所にしない。範囲外への書き込みが必要なときは事前に承認を得る。守れない作業は中止して報告する
- 詳細（作業資料/ の使い方、Worktreeの上限と場所、作業終了時の確認）は [PROJECT_RULES.md](./PROJECT_RULES.md)「作業許可範囲とフォルダ管理」

## PM品質管理と報告（恒久）
すべての回答・作業は [PROJECT_RULES.md](./PROJECT_RULES.md)「PM品質管理」に従う。スレッドの最初と、会話が要約された後は、PROJECT_RULES.md の同節を読み直す。
- 回答の前に、同節の「回答前の必須確認」を行う
- 公開・commit・push・deploy・HOLD解除は、その作業への明示の承認があるときだけ行う（例外と詳細は同節の「承認管理」）
- 報告の長さの目安：通常は300文字、重要案件は800文字程度。内容は「結論・変更点・検証結果・問題点（未確認を含む）・判断依頼（次工程を含む）」だけにし、業務上のコミュニケーションは最小化する。提示が必要な完成文面・投稿文・実行手順は、長さの目安に含めない。短くするのは説明だけで、調査・監査・正式な検証・公開の制御・成果物の品質は、一切簡略化しない
- 記事・SNS画像の報告項目は `.claude/skills/takarazuka-article-design/SKILL.md` に従い、長さと書き方はこの節に従う

## 新しい決定を記録する際のルール
- 実装状況が変わったら → PROJECT_STATUS.md を更新
- ルール・方針そのものが変わったら → PROJECT_RULES.md を更新
- 「なぜそう決めたか」という経緯・理由が発生したら → DECISIONS.md に追記
- タスクが完了したら → NEXT_TASK.md から該当項目を削除。新しいタスクが決まったら → NEXT_TASK.md に追記
- このCLAUDE.md自体には実装の詳細を書き戻さない（重複を防ぐため）
