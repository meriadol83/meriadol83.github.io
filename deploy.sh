#!/usr/bin/env bash
# 생활계산소 — GitHub Pages 배포 스크립트
#
# 실행 전 필요한 권한 (GitHub App "Pickle"):
#   - Repository administration: Read and write  (저장소 생성)
#   - Pages: Read and write                      (GitHub Pages 활성화)
# 권한이 없으면 1단계에서 403이 납니다. README.md의 "막힌 지점"을 보세요.
#
# 사용법:  bash deploy.sh

set -euo pipefail
OWNER="meriadol83"
REPO="meriadol83.github.io"
cd "$(dirname "$0")"

echo "== 0) GitHub 로그인 확인 =="
gh auth status

echo "== 1) 저장소 생성 =="
if gh repo view "$OWNER/$REPO" >/dev/null 2>&1; then
  echo "이미 존재: $OWNER/$REPO"
else
  gh repo create "$REPO" --public --description "한국 생활·세금·금융 무료 계산기 허브"
fi

echo "== 2) 원격 연결 및 푸시 =="
git remote remove origin 2>/dev/null || true
git remote add origin "https://github.com/$OWNER/$REPO.git"
git branch -M main
git push -u origin main

echo "== 3) GitHub Pages 활성화 (main 브랜치 / 루트) =="
if gh api "repos/$OWNER/$REPO/pages" >/dev/null 2>&1; then
  gh api -X PUT "repos/$OWNER/$REPO/pages" --input - <<'JSON'
{"source": {"branch": "main", "path": "/"}}
JSON
else
  gh api -X POST "repos/$OWNER/$REPO/pages" --input - <<'JSON'
{"source": {"branch": "main", "path": "/"}}
JSON
fi

echo "== 4) 배포 상태 =="
gh api "repos/$OWNER/$REPO/pages" --jq '"status: \(.status)\nurl: \(.html_url)"'
echo "빌드에 1~3분 걸립니다. 아래 주소가 HTTP 200이면 완료:"
echo "  https://$REPO/"
