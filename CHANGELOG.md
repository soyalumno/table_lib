# Changelog

見出しは `package.json` の版です。手元で `pnpm run release` を実行すると GAS の版（clasp version）ができ、GitHub Actions（`.github/workflows/release.yml`）がこの節を本文にした Release `v<clasp version>` を作ります（README「リリースと版」）。
デプロイ済みの版は、見出しの後ろに clasp version を書きます。
`[Unreleased]` は、まだ版を上げていない変更のメモです。次に版を上げるとき、その版の節に移します。

## [Unreleased]

### CI・デプロイ

- GitHub に Google の認証情報を置かない運用にした。GitHub Actions からの自動デプロイ（`deploy.yml`）と `deploy.sh`・`deploy:prod` をやめ、手元の `pnpm run release`（`scripts/release.sh`）で push・GAS 上の検証・版の作成を行い、タグ `v<clasp version>` を送る
- タグが届いたら Release を作り、main の `dist/` が最新の版から変わっていれば「本番反映待ち」の issue を開く・反映したら閉じるワークフロー（`release.yml`・`scripts/release-reminder.sh`）を追加した

### 開発環境

- 使っていない開発用の依存（`@types/cheerio`・`@typescript-eslint/eslint-plugin`・`@typescript-eslint/parser`）を外した。後ろの2つは `typescript-eslint` が同じ版を含む
- `typescript-eslint` を 8.75 に、`@types/node` を動かしている Node.js に合わせて 24 系に上げた。Dependabot は `@types/node` のメジャー更新を出さない
- 開発用の依存の既知の脆弱性（`pnpm audit` で18件。vitest が使う vite・postcss・nanoid・source-map-js、eslint が使う cross-spawn 等）を解消した。`vitest`・`@vitest/coverage-v8` を 4.1.12 に上げ、間接の依存を今の範囲の中で上げた。配布する `dist/` には影響しない

## [0.16.3] - 未リリース

### 開発環境

- TypeScript を 6 に、GAS の型定義（`@types/google-apps-script`）を 2.0 に上げた
  - TypeScript 6 は `@types` の型を自動では読まなくなったため、`tsconfig.json` と `tsconfig.types.json` の `types` に `google-apps-script` を指定した。`tsconfig.types.json` には `rootDir` も指定した（TS5011 への対応）
  - 型定義 2.0 で `Sheets`（高度なサービス）の型が `undefined` を含むようになったため、`Sheets!.` と書いた
- GAS で動くコード（`dist/src/*.js`）は、冒頭の版のコメントのほかは変わらない

## [0.16.2] - 2026-12-09（clasp version 17）

0.16.0〜0.16.2 は同じデプロイで出るため、この節にまとめています。

### 機能（0.16.0）

- 行数の多いテーブルの読み込みが 413（response too large）で失敗したら、行を区切って読み直す（#1）
- `chunkRows` オプション: 最初から指定した行数ずつ区切って読む
- `noloading: true` のテーブルに追記すると、見出しと主キーの列だけを読んで追記位置を決める（#2）

### 開発環境（0.16.1）

- scripts を pnpm 形式に揃え、push の前に lint → test → build を通す
- テストは `src` を直接 import する（gasAutoExport）。`tests/` も lint の対象にした
- `src/table.ts` にカバレッジの閾値（lines 92 / branches 82）
- `@types/table.d.ts` を `pnpm run build:types` で生成する

### CI・デプロイ（0.16.2）

- CI 用の入口 `ciVerify()` を追加（GAS 内検証 `doTest_` を実行し、NG があれば例外を投げる）
- マニフェストに `executionApi`（MYSELF）と `oauthScopes`（spreadsheets）を追加
- GitHub Actions: CI（lint・test・build・ビルド結果とコミットの一致）と、main へのマージで版を作るデプロイを追加
- Dependabot（npm・GitHub Actions、cooldown 7日）を追加

## [0.15.2] - 2026-11-13（clasp version 16）

- 主キーの重複の警告を、読み込み1回につき1行（件数と例3件）にまとめた

## [0.15.1] - 2026-09-21（clasp version 15）

- `save()` で行がずれる不具合を修正
- `postWrite`（`'reload'` / `'sync'` / `'skip'`）に統一
- `retry()` は一時的なエラーのときだけリトライする
- `appendRecords()` の書き込み位置を修正
- GAS 内検証 `doTest_` を同梱（0.15.0 の変更を含む）

## clasp version 14 - 2026-06-20（`ad48bd5`）

- `updateRecords()` の `noloading` 時に、書き込んだ内容をメモリにマージする（`applyDirtyRecords`）
- この時点では `package.json` に `version` が無いため、版の番号はありません
