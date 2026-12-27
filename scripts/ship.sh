#!/bin/bash
# ship.sh — the only way to deploy LinkVault.
#
# Vercel builds from git, so an uncommitted working tree means the site publishes the OLD code and the
# OLD content while your terminal shows the new files. That is exactly how 15 research notes and the
# reader formatting went missing on 2026-12-27: deployed, looked right locally, served last commit.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1

dirty=$(git status --porcelain)
if [ -n "$dirty" ]; then
  echo "REFUSING TO DEPLOY — the working tree has uncommitted changes:"
  echo "$dirty" | sed 's/^/  /'
  echo
  echo "Commit first:  git add -A && git commit -m \"...\" && git push"
  exit 1
fi

if [ -n "$(git log origin/$(git rev-parse --abbrev-ref HEAD)..HEAD 2>/dev/null)" ]; then
  echo "REFUSING TO DEPLOY — local commits are not pushed:"
  git log --oneline "origin/$(git rev-parse --abbrev-ref HEAD)..HEAD" | sed 's/^/  /'
  exit 1
fi

node scripts/update-manifest.mjs || exit 1
npm run build || exit 1
vercel --prod --yes

echo
echo "verify (do not trust the build):"
echo "  curl -s https://linkvault-five-alpha.vercel.app/bytes/manifest.json | node -e 'let d=\"\";process.stdin.on(\"data\",c=>d+=c).on(\"end\",()=>console.log(JSON.parse(d).length,\"research notes live\"))'"
