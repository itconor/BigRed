#!/bin/bash
# Builds the Mac app for Apple and Intel chips, signs it, has Apple notarise it, and makes the DMG.
#   ./make-mac.sh <new folder for the parts> <folder for the DMG>
# Uses the Developer ID certificate in the keychain and the Apple account signed in to Xcode.
set -euo pipefail
cd "$(dirname "$0")"
work="$1"; mkdir -p "$2"; out="$(cd "$2" && pwd)"; ver="$(node -p 'require("./package.json").version')"
id="$(security find-identity -v -p codesigning | sed -nE 's/.*"(Developer ID Application: [^"]+)".*/\1/p' | head -1)"
[ -n "$id" ] || { echo "No Developer ID Application certificate in the keychain"; exit 1; }
team="$(sed -nE 's/.*\(([A-Z0-9]{10})\)$/\1/p' <<< "$id")"
node stage.mjs darwin arm64 "$work" & a=$!; node stage.mjs darwin x64 "$work" & b=$!; wait $a; wait $b
node universal.mjs "$work"
STAGE="$work/darwin-universal" OUT="$work/out" npx electron-builder --mac --universal -c electron-builder.mjs
app="$work/out/mac-universal/Big Red.app"; codesign --verify --strict --deep "$app"

# An Xcode archive around the signed app, so xcodebuild can send it to Apple.
arc="$work/BigRed.xcarchive"; mkdir -p "$arc/Products/Applications"; ditto "$app" "$arc/Products/Applications/Big Red.app"
cat > "$arc/Info.plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>ApplicationProperties</key><dict>
    <key>ApplicationPath</key><string>Applications/Big Red.app</string>
    <key>Architectures</key><array><string>arm64</string><string>x86_64</string></array>
    <key>CFBundleIdentifier</key><string>io.github.itconor.bigred</string>
    <key>CFBundleShortVersionString</key><string>$ver</string><key>CFBundleVersion</key><string>$ver</string>
    <key>SigningIdentity</key><string>$id</string><key>Team</key><string>$team</string>
  </dict>
  <key>ArchiveVersion</key><integer>2</integer><key>CreationDate</key><date>$(date -u +%Y-%m-%dT%H:%M:%SZ)</date>
  <key>Name</key><string>Big Red</string><key>SchemeName</key><string>Big Red</string>
</dict></plist>
EOF
cat > "$work/export.plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>method</key><string>developer-id</string><key>destination</key><string>upload</string>
  <key>teamID</key><string>$team</string><key>signingStyle</key><string>manual</string>
  <key>signingCertificate</key><string>Developer ID Application</string>
</dict></plist>
EOF
echo "Sending to Apple"
xcodebuild -exportArchive -archivePath "$arc" -exportOptionsPlist "$work/export.plist" -exportPath "$work/upload" -allowProvisioningUpdates -quiet
for i in $(seq 1 90); do
  if r="$(xcodebuild -exportNotarizedApp -archivePath "$arc" -exportPath "$work/notarized" 2>&1)"; then break; fi
  if grep -qiE 'invalid|rejected' <<< "$r"; then echo "$r"; exit 1; fi
  [ "$i" -eq 90 ] && { echo "Apple did not finish within 30 minutes"; exit 1; }; sleep 20
done
xcrun stapler validate "$work/notarized/Big Red.app"; spctl -a -t exec -vv "$work/notarized/Big Red.app"
mkdir "$work/disk"; ditto "$work/notarized/Big Red.app" "$work/disk/Big Red.app"; ln -s /Applications "$work/disk/Applications"
hdiutil create -volname "Big Red" -srcfolder "$work/disk" -format ULFO "$out/Big-Red-$ver-Mac.dmg" -quiet
hdiutil verify "$out/Big-Red-$ver-Mac.dmg" -quiet; echo "Wrote $out/Big-Red-$ver-Mac.dmg"
