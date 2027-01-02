# Claude Code Chat Start

新しいスレッドでは、作業の前に次の順で確認してください。1回で読み切れないファイルは、分けて最後まで読みます。

1. `CLAUDE.md`（Claude Codeでは自動で読み込まれる）
2. `作業資料/引き継ぎ/` にある、ファイル名の日時（日本時間）が最も新しい引き継ぎ資料（時分のない名前は古い形式で、同じ日なら時分のあるほうを新しいとみなす。作成時点の記録。Gitの管理外なので、本体フォルダで開く。非公開で管理する案件のHOLDは、ここにだけ書かれている。見つからなければ、そのことを報告して3へ進み、HOLDを確認できるまで公開・commit・push・deploy・HOLD解除をしない）
3. `NEXT_TASK.md`（次にやること・回答待ち・HOLD。進行管理の正）
4. `PROJECT_RULES.md`（全体。なかでも「PM品質管理」と「作業許可範囲とフォルダ管理」は必ず守る）
5. Gitの状態（`git status`・`git log`・`git worktree list`）。引き継ぎ資料の後に進んだcommitと、未commitの作業を確かめる
6. `PROJECT_STATUS.md`・`DECISIONS.md`・`docs/ASSET_PAGES.md`（資産ページの管理台帳）は、見出しを確認し、担当する案件に関係する節を読む。`PROJECT_STATUS.md` の「現在の懸念事項」と「実装しない（確定済み）」は必ず読む。`DECISIONS.md` は日付順に並んでいないので、**提案・判断・再開の前に案件名で検索する**。見つからなければ `PROJECT_STATUS.md` も検索する

次のファイルは古い記録です。現在の状態やルールの根拠にしません。
- `SESSION_SUMMARY.md`（2026年7月22日時点の引き継ぎメモ）
- `MASTER_PROJECT.md`（初期の全体設計書。今のルールと違う記述がある）

確認を終えたら、次の4点だけを短く返答してください。最初のメッセージで作業の指示を受けているときは、返答に続けてその作業に入ります。指示がHOLDや資料の食い違いに当たるときは、先に確認します。

> 確認した資料と最新のcommit／進行中・回答待ち・HOLDの案件／日付の近い次の作業／資料の食い違いや未確認のこと

指示がないときは、次の指示を待ちます。
設計変更は指示なく行わず、`PROJECT_RULES.md` を最優先してください。

## ChatGPT（PM）の新しいスレッド
公開されている管理資料（`PROJECT_RULES.md` の「PM品質管理」、`NEXT_TASK.md`、`PROJECT_STATUS.md`、`DECISIONS.md` など）は、GitHub（https://github.com/tanikku/takarazuka-citizen-info の `main`）から直接取得して確認します。Gitの管理外にある引き継ぎ情報だけを、必要に応じて受け取ります。Claude Codeは、求められたら渡すファイルの場所を示します。取得できなかった資料と、GitHubに出ない手元の未commitの変更は、直接確認したものとして扱いません。
