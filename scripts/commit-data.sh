#!/usr/bin/env bash
# 只給 GitHub Actions 用：把 data/*.json 存回 repo。本機不要跑。
set -euo pipefail
[ "${GITHUB_ACTIONS:-}" = "true" ] || { echo "只能在 GitHub Actions 裡跑"; exit 1; }
git add data/forecast.json data/mm.json data/now.json data/verify.json data/tune.json
if git diff --cached --quiet; then echo "資料沒變"; exit 0; fi
git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
git commit -q -m "資料：$1 $(TZ=Asia/Taipei date '+%m/%d %H:%M')"
git pull -q --rebase
git push -q
echo "changed=1" >> "$GITHUB_OUTPUT"
