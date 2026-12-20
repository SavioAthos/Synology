#!/usr/bin/env bash
# Builds the Synology DSM 7.2 package of PS5Upload Fork by Savio.
# Created by Savio(TM) - https://github.com/SavioAthos/Synology
#
#   synology/build-spk.sh <version> [image] [build]
#   e.g. synology/build-spk.sh 13.1.44 ghcr.io/savioathos/ps5upload-fork-webui 0001
#
# Writes dist/PS5Upload-Fork-<version>-synology.spk and dist/docker-compose.yml.
set -euo pipefail

VERSION="${1:?version, e.g. 13.1.44}"
IMAGE="${2:-ghcr.io/savioathos/ps5upload-fork-webui}"
BUILD="${3:-0001}"

HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/.." && pwd)"
OUT="$ROOT/dist"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
mkdir -p "$OUT"

# package.tgz: what DSM unpacks into /var/packages/ps5upload-fork/target
cp -a "$HERE/pkg" "$WORK/pkg"
sed -e "s#@IMAGE@#$IMAGE#g" -e "s#@VERSION@#$VERSION#g" \
  "$HERE/pkg/compose/compose.yaml.in" > "$WORK/pkg/compose/compose.yaml"
rm -f "$WORK/pkg/compose/compose.yaml.in"
if grep -E '^\[' "$WORK/pkg/ps5upload-fork.sc" | grep -vqE '^\[[A-Za-z0-9.*-]+\]$'; then
  echo "ps5upload-fork.sc: section names may hold only letters, digits, - * ." >&2; exit 1
fi
tar --owner=0 --group=0 -czf "$WORK/package.tgz" -C "$WORK/pkg" .

# INFO with the version and the checksum of package.tgz
sed -e "s#@VERSION@#$VERSION#g" -e "s#@BUILD@#$BUILD#g" "$HERE/INFO.in" > "$WORK/INFO"
echo "checksum=\"$(md5sum "$WORK/package.tgz" | cut -d' ' -f1)\"" >> "$WORK/INFO"

cp -a "$HERE/scripts" "$HERE/conf" "$HERE/WIZARD_UIFILES" \
  "$HERE/PACKAGE_ICON.PNG" "$HERE/PACKAGE_ICON_256.PNG" "$WORK/"
cp "$ROOT/LICENSE" "$WORK/LICENSE"
chmod 755 "$WORK"/scripts/*

SPK="$OUT/PS5Upload-Fork-$VERSION-synology.spk"
tar --owner=0 --group=0 --format=ustar -cf "$SPK" -C "$WORK" \
  INFO package.tgz scripts conf WIZARD_UIFILES PACKAGE_ICON.PNG PACKAGE_ICON_256.PNG LICENSE
cp "$WORK/pkg/compose/compose.yaml" "$OUT/docker-compose.yml"

echo "Built $SPK"
tar -tvf "$SPK"
