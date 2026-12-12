#!/usr/bin/env bash
# GitHub Actions（release.yml）から呼ぶ。main の dist/（GAS に送るコード）が最新の版のタグから変わっていれば
# 「本番反映待ち」の issue を開き（あれば本文を更新し）、変わっていなければ閉じる。Google の鍵は使わない（GitHub の issue だけを触る）
# README や CI だけの変更では dist/ が変わらないので、issue は開かない
set -euo pipefail

title='本番反映待ち'
main_sha=$(git rev-parse origin/main)
pkg=$(git show origin/main:package.json | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s).version))')
latest_tag=$(git tag -l 'v[0-9]*' --sort=-v:refname | head -1)
# 検索（--search）は索引の反映が遅れることがあるので使わず、開いている issue を取ってタイトルの完全一致で選ぶ
issues=$(gh issue list --state open --limit 200 --json number,title --jq ".[] | select(.title == \"$title\") | .number")
issue=$(printf '%s\n' "$issues" | head -1)

if [ -n "$latest_tag" ] && git diff --quiet "$latest_tag" "$main_sha" -- dist; then
  for n in $issues; do
    gh issue close "$n" --comment "main の dist/ が $latest_tag と同じになりました（本番に反映済み）"
  done
  echo "main の dist/ は最新の版 $latest_tag と同じです"
  exit 0
fi

body="main の最新（${main_sha:0:7}・$pkg）の \`dist/\` が、最新の版（${latest_tag:-なし}）から変わっていて、まだ本番に反映されていません。

反映するときは、手元の main で \`pnpm run release\` を実行してください（README の「リリースと版」）。
版ができてタグが GitHub に届くと、Release が作られ、この issue は自動で閉じます。"
releases=$(gh release list --limit 200 --json name -q '.[].name')   # 失敗したら set -e で止まる
if printf '%s\n' "$releases" | grep -qF "($pkg)"; then
  body="$body

⚠️ $pkg はリリース済みの版です。package.json の版・src/table.ts 冒頭のコメント・CHANGELOG.md の節を上げてから反映してください。"
fi

if [ -n "$issue" ]; then
  gh issue edit "$issue" --body "$body"
  echo "issue #$issue を更新しました"
else
  gh issue create --title "$title" --body "$body"
fi
