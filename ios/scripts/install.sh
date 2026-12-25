#!/bin/zsh
# Builds the game and installs it on an iPhone or iPad: ios/scripts/install.sh [part of the device's name] [--debug]
# Release by default: a debug build is several times slower.
set -e
cd "${0:A:h}/.."
name="" config=Release
for a in "$@"; do if [[ $a == --debug ]]; then config=Debug; else name=$a; fi; done

if ! grep -qs '^DEVELOPMENT_TEAM = [A-Z0-9]\{10\}' Signing.xcconfig; then
  # The team is in the certificate that Xcode makes, in its "organizational unit".
  team=$(security find-certificate -a -c "Apple Development" -p 2>/dev/null | openssl x509 -noout -subject 2>/dev/null | grep -oE 'OU ?= ?[A-Z0-9]{10}' | grep -oE '[A-Z0-9]{10}$' | head -1 || true)
  if [[ -z $team ]]; then
    print -u2 "No developer certificate yet. In Xcode: Settings > Accounts > + > Apple Account, sign in (a free account will do),
then Manage Certificates > + > Apple Development. Run this again afterwards."
    exit 1
  fi
  print "DEVELOPMENT_TEAM = $team" > Signing.xcconfig
  print "Team $team written to ios/Signing.xcconfig"
fi

list=$(mktemp); trap 'rm -f $list' EXIT
xcrun devicectl list devices --json-output $list >/dev/null
# Real, paired devices; the first whose name matches.
found=$(python3 - $list "$name" <<'P'
import json, sys
for d in json.load(open(sys.argv[1]))['result']['devices']:
    h, p = d.get('hardwareProperties', {}), d.get('deviceProperties', {})
    if h.get('reality') != 'physical' or h.get('platform') not in ('iOS', 'iPadOS'): continue
    if sys.argv[2].lower() in p.get('name', '').lower():
        print(h.get('udid', ''), d['identifier'], p.get('developerModeStatus', ''), p.get('name', ''), sep='\t'); break
P
)
if [[ -z $found ]]; then
  print -u2 "No iPhone or iPad found. Connect it with a cable, unlock it and tap Trust."
  exit 1
fi
IFS=$'\t' read -r udid id mode label <<< "$found"
if [[ $mode == disabled ]]; then
  print -u2 "$label: turn on Settings > Privacy & Security > Developer Mode, restart it, and run this again."
  exit 1
fi

xcodegen --quiet
print "Building for $label ($config)..."
xcodebuild -project Combat.xcodeproj -scheme Combat -configuration $config -destination "id=$udid" -derivedDataPath build/device -allowProvisioningUpdates -quiet build
app=build/device/Build/Products/$config-iphoneos/Combat.app
xcrun devicectl device install app --device $id $app
bundle=$(/usr/libexec/PlistBuddy -c 'Print CFBundleIdentifier' $app/Info.plist)
xcrun devicectl device process launch --device $id $bundle || print "Installed. If it doesn't open: Settings > General > VPN & Device Management > trust your developer account."
