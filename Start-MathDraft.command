#!/bin/sh
cd "$(dirname "$0")" || exit 1
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"
if ! command -v node >/dev/null 2>&1; then
  echo '请先安装 Node.js 22 或更高版本。'
  exit 1
fi
exec node local-account/start.mjs
