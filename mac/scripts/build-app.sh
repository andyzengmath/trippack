#!/usr/bin/env bash
# Builds mac/dist/TripPack.app (release, ad-hoc signed). With --install it also copies the app to /Applications.
# The app opens the server in TRIPPACK_SERVER_URL, or else the one in mac/server-url.local (not in git). With neither
# it opens the local dev server, http://localhost:5173.
set -euo pipefail
cd "$(dirname "$0")/.."

server="${TRIPPACK_SERVER_URL:-}"
if [[ -z "$server" && -f server-url.local ]]; then server="$(tr -d '[:space:]' < server-url.local)"; fi

swift build -c release --product TripPack
bin="$(swift build -c release --product TripPack --show-bin-path)/TripPack"

# Assemble and sign in a scratch folder, so dist/ never holds a half-built app.
stage="$(mktemp -d)"
trap 'rm -rf "$stage"' EXIT
app="$stage/TripPack.app"
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources"
cp "$bin" "$app/Contents/MacOS/TripPack"
cp Resources/Info.plist "$app/Contents/Info.plist"
if [[ -n "$server" ]]; then
  plutil -replace TripPackServerURL -string "$server" "$app/Contents/Info.plist"
fi
echo "server: ${server:-http://localhost:5173 (dev server; set one in mac/server-url.local)}" >&2
cp Resources/AppIcon.icns "$app/Contents/Resources/AppIcon.icns"
# The chat panel's instructions (AgentBridge.swift reads them from here).
cp ../agent/skills/trip-prep/SKILL.md "$app/Contents/Resources/trip-prep.md"
codesign --force --sign - --timestamp=none "$app"
codesign --verify --strict "$app"

mkdir -p dist
rm -rf dist/TripPack.app
ditto "$app" dist/TripPack.app

if [[ "${1:-}" == "--install" ]]; then
  target=/Applications/TripPack.app
  if [[ -e "$target" ]]; then
    # Only ever replace a copy this project installed.
    id="$(defaults read "$target/Contents/Info" CFBundleIdentifier 2>/dev/null || true)"
    if [[ "$id" != "com.andyzeng.trippack" ]]; then
      echo "$target 不是 TripPack 装的（$id），没有覆盖" >&2
      exit 1
    fi
    rm -rf "$target"
  fi
  ditto dist/TripPack.app "$target"
  echo "$target"
else
  echo "$(pwd)/dist/TripPack.app"
fi
