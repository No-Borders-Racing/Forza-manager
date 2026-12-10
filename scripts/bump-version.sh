#!/usr/bin/env bash
# Bumps the cache-busting version (?v=...) and the footer text everywhere at once.
# Usage: scripts/bump-version.sh 20261207a
set -euo pipefail
new="${1:?usage: scripts/bump-version.sh <new-version, e.g. 20261207a>}"
[[ "$new" =~ ^[0-9]{8}[a-z]?$ ]] || { echo "Version should look like 20261207a" >&2; exit 1; }
cd "$(dirname "$0")/.."
old=$(grep -rhoE '\?v=[0-9]{8}[a-z]?' admin league | head -1 | cut -d= -f2)
[ -n "$old" ] || { echo "Could not find the current version" >&2; exit 1; }
grep -rl --include=*.html --include=*.js --include=*.md -e "$old" admin league assets README.md 2>/dev/null | xargs sed -i "s/$old/$new/g"
echo "Bumped $old -> $new in $(grep -rl -e "$new" admin league assets README.md | wc -l) files"
