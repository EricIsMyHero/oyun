#!/usr/bin/env bash
# Local developer tool. Never place source bundles in the Pages checkout.
set -eu
cd "$(dirname "$0")/.."
case "${1:-}" in
  arena) files=(arena/js/{app,engine,catalog,map,renderer,bot,replay}.mjs) ;;
  cards) files=(scripts/audit-mundane.mjs rarity/mundane.json arena/js/{catalog,stars}.mjs tests/{arena-catalog,arena-flight-gloop,card-stars}.test.cjs) ;;
  balance) files=(scripts/combat-intelligence.mjs docs/combat-intelligence.md tests/combat-intelligence.test.cjs arena/js/{power,stars}.mjs) ;;
  charms) files=(js/core/charms.js js/modules/{charms,chests,trophyroad}.js styles/charms.css arena/js/app.mjs tests/{charms.test,arena-replay.browser}.cjs) ;;
  *) echo 'Usage: bash scripts/context.sh arena|cards|balance|charms [ls|architecture|performance|unused|refactor|tests]' >&2; exit 2 ;;
esac
run() { npx --yes --ignore-scripts codepiler@0.2.0 "$@"; }
case "${2:-ls}" in
  ls) run ls "${files[@]}"; exit ;;
  architecture) task=architecture-diagram ;;
  performance) task=performance-audit ;;
  unused) task=eliminate-dead-code ;;
  refactor) task=refactor-for-readability ;;
  tests) task=write-unit-tests ;;
  *) echo 'Unknown task' >&2; exit 2 ;;
esac
dest=$(mktemp -d /tmp/cam-context.XXXXXXXX)
run "${files[@]}" --task "$task" --strict --budget 100k --out "$dest/$1.md"
