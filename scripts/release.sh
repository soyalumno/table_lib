#!/usr/bin/env bash
# 本番に版を出す（pnpm run release から呼ぶ。手元で実行する）
#   1. 出してよい状態かを確かめる（main・未コミットの変更なし・GitHub の main と同じ・CHANGELOG の節あり・未リリースの版）
#   2. lint・test・build を流し、ビルド結果がコミットと同じかを見る
#   3. GAS に push → GAS 上の検証（ciVerify）→ clasp の版を作る
#   4. タグ v<clasp version> を打って GitHub に送る → GitHub Actions（release.yml）が Release を作り、「本番反映待ち」の issue を閉じる
# Google の鍵は GitHub に置かない。clasp は手元のログイン（~/.clasprc.json）で動く
#   - push・版の作成: 既定のログイン
#   - ciVerify: 「run」という名前のログイン（clasp login -u run --use-project-scopes で作る。README「リリースと版」）
set -euo pipefail
cd "$(dirname "$0")/.."

fail() { echo "版を出せません: $1" >&2; exit 1; }

# ---------- 1. 出してよい状態か ----------
branch=$(git rev-parse --abbrev-ref HEAD)
[ "$branch" = main ] || fail "main ブランチで実行してください（いまは $branch）"
[ -z "$(git status --porcelain)" ] || fail "コミットしていない変更があります（git status で確かめてください）"

git fetch origin main --tags --quiet || fail "GitHub から main を取れませんでした"
head=$(git rev-parse HEAD)
[ "$head" = "$(git rev-parse origin/main)" ] || fail "手元の main が GitHub の main と違います（git pull してから）"

pkg=$(node -p "require('./package.json').version")
desc="${pkg} (${head:0:7})"   # GAS のデプロイの説明。版とコミットの両方が一致したときだけ、作成済みの版として使い直す

[ "$(head -1 src/table.ts)" = "/** gas_table_lib v${pkg} */" ] \
  || fail "src/table.ts 冒頭のコメントの版が package.json（${pkg}）と違います"

# 取得に失敗したときに「未リリース」と取り違えないよう、一覧を先に取ってから探す
releases=$(gh release list --limit 200 --json name -q '.[].name') || fail "GitHub の Release 一覧を取れませんでした（gh auth status を確かめてください）"
if printf '%s\n' "$releases" | grep -qF "(${pkg})"; then
  fail "${pkg} はリリース済みです。package.json の版・src/table.ts 冒頭のコメント・CHANGELOG.md の節を上げてください"
fi

notes=$(awk -v h="## [${pkg}]" 'index($0, h) == 1 { on = 1; next } on && /^## / { exit } on { print }' CHANGELOG.md)
printf '%s' "$notes" | grep -q '[^[:space:]]' || fail "CHANGELOG.md に「## [${pkg}]」の節がありません"

# ---------- 2. lint・test・build ----------
pnpm run lint
pnpm test
pnpm run build
git diff --quiet -- dist || fail "build の結果（dist/）がコミットと違います。build してコミットしてから実行してください"

# ---------- 3. GAS に push → 検証 → 版を作る ----------
tmp=$(mktemp -d)
trap 'rm -f "$tmp"/*.json; rmdir "$tmp"' EXIT

# deploy.sh と同じく「版の最も新しいデプロイ」を更新する。説明がすでに desc なら、前回の実行で版は作成済み
clasp --json deployments > "$tmp/deployments.json"
read -r deploy_id version < <(node -e '
  const raw = require("fs").readFileSync(process.argv[1], "utf8");
  const list = JSON.parse(raw.slice(raw.indexOf("["))).filter((d) => d.versionNumber);
  list.sort((a, b) => b.versionNumber - a.versionNumber);
  if (!list[0]) { console.error("版付きのデプロイが見つかりません"); process.exit(1); }
  console.log(list[0].deploymentId, list[0].description === process.argv[2] ? list[0].versionNumber : "");
' "$tmp/deployments.json" "$desc")
[ -n "${deploy_id:-}" ] || fail "更新するデプロイを決められませんでした（clasp deployments の結果を確かめてください）"

if [ -n "${version:-}" ]; then
  echo "clasp version ${version}（${desc}）は作成済みです。push・検証・版の作成を飛ばして、タグだけ送ります"
else
  echo "GAS に push します（${desc}）"
  clasp push -f

  # clasp run は GAS 側で例外が出ても終了コード0で終わるため、--json の結果を見て判定する
  echo "GAS 上の検証（ciVerify）を流します（1〜2分）"
  clasp -u run --json run ciVerify > "$tmp/verify.json" \
    || fail "ciVerify を呼べませんでした。手元に「run」のログインがあるか確かめてください（README「リリースと版」）"
  node -e '
    const raw = require("fs").readFileSync(process.argv[1], "utf8");
    const r = JSON.parse(raw.slice(raw.indexOf("{")));
    if (r.error || !r.response || r.response.ng !== 0) {
      console.error("GAS 上の検証が通りませんでした", JSON.stringify(r.error || r.response));
      process.exit(1);
    }
    console.log(`OK ${r.response.ok} / NG ${r.response.ng} (${r.response.elapsed}ms)`);
  ' "$tmp/verify.json"

  # 利用側が参照する版番号が1つ増える
  clasp --json deploy -i "$deploy_id" -d "$desc" > "$tmp/deploy.json"
  version=$(node -e '
    const raw = require("fs").readFileSync(process.argv[1], "utf8");
    const r = JSON.parse(raw.slice(raw.indexOf("{")));
    if (!r.versionNumber) { console.error("版番号を取得できませんでした"); process.exit(1); }
    console.log(r.versionNumber);
  ' "$tmp/deploy.json")
  echo "clasp version ${version} を作りました"
fi

# ---------- 4. タグを送る ----------
tag="v${version}"
tag_sha=$(git rev-parse -q --verify "refs/tags/${tag}^{commit}" || true)
if [ -z "$tag_sha" ]; then
  git tag -a "$tag" -m "${tag} (${pkg})"
elif [ "$tag_sha" != "$head" ]; then
  fail "タグ ${tag} はすでに別のコミット（${tag_sha:0:7}）に付いています"
fi
git push origin "$tag"
echo "タグ ${tag} を GitHub に送りました。Release は GitHub Actions（release.yml）が作ります"
