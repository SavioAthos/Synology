#!/usr/bin/env bash
# Builds the Synology DSM 7.2 package of PS5Upload Fork by Savio.
# Created by Savio(TM) - https://github.com/SavioAthos/Synology
#
#   synology/build-spk.sh <version> [image] [build] [image.tar.gz] [arch-label]
#   e.g. synology/build-spk.sh 13.1.44 ghcr.io/savioathos/ps5upload-fork-webui 0001
#
# With an image tarball (`docker save … | gzip`), the image goes INSIDE the package: DSM loads it
# at install and downloads nothing. Without it, Container Manager pulls the image.
#
# Writes dist/PS5Upload-Fork-<version>-synology[-<arch-label>].spk and dist/docker-compose.yml.
set -euo pipefail

VERSION="${1:?version, e.g. 13.1.44}"
IMAGE="${2:-ghcr.io/savioathos/ps5upload-fork-webui}"
BUILD="${3:-0001}"
PRELOAD="${4:-}"
ARCH_LABEL="${5:-}"

HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/.." && pwd)"
OUT="$ROOT/dist"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
mkdir -p "$OUT"

# package.tgz: what DSM unpacks into /var/packages/ps5upload-fork/target
cp -a "$HERE/pkg" "$WORK/pkg"
# "universal": both processors' images travel together (merge-images.py) and the project has
# one service per processor; only the one that fits the NAS runs.
TEMPLATE="compose.yaml.in"
if [ "$ARCH_LABEL" = "universal" ]; then TEMPLATE="compose-universal.yaml.in"; fi
sed -e "s#@IMAGE@#$IMAGE#g" -e "s#@VERSION@#$VERSION#g" \
  "$HERE/pkg/compose/$TEMPLATE" > "$WORK/pkg/compose/compose.yaml"
rm -f "$WORK/pkg/compose/"*.yaml.in
if grep -E '^\[' "$WORK/pkg/ps5upload-fork.sc" | grep -vqE '^\[[A-Za-z0-9.*-]+\]$'; then
  echo "ps5upload-fork.sc: section names may hold only letters, digits, - * ." >&2; exit 1
fi
tar --owner=0 --group=0 -czf "$WORK/package.tgz" -C "$WORK/pkg" .

# INFO with the version and the checksum of package.tgz
sed -e "s#@VERSION@#$VERSION#g" -e "s#@BUILD@#$BUILD#g" "$HERE/INFO.in" > "$WORK/INFO"
echo "checksum=\"$(md5sum "$WORK/package.tgz" | cut -d' ' -f1)\"" >> "$WORK/INFO"

if [ -n "$PRELOAD" ]; then
  # The image travels in the package; the project never pulls.
  cp "$PRELOAD" "$WORK/pkg/image.tar.gz"
  tar --owner=0 --group=0 -czf "$WORK/package.tgz" -C "$WORK/pkg" .
  python3 - "$WORK/conf.resource" "$HERE/conf/resource" <<'PY'
import json, sys
out, src = sys.argv[1], sys.argv[2]
r = json.load(open(src))
r["docker-project"]["preload-image"] = "image.tar.gz"
r["docker-project"]["projects"][0]["build_params"]["force_pull"] = False
json.dump(r, open(out, "w"), indent=4)
PY
  # package.tgz changed: its checksum too.
  sed -i '/^checksum=/d' "$WORK/INFO"
  echo "checksum=\"$(md5sum "$WORK/package.tgz" | cut -d' ' -f1)\"" >> "$WORK/INFO"
fi

cp -a "$HERE/scripts" "$HERE/conf" "$HERE/WIZARD_UIFILES" \
  "$HERE/PACKAGE_ICON.PNG" "$HERE/PACKAGE_ICON_256.PNG" "$WORK/"
cp "$ROOT/LICENSE" "$WORK/LICENSE"
if [ -n "$PRELOAD" ]; then cp "$WORK/conf.resource" "$WORK/conf/resource"; fi
chmod 755 "$WORK"/scripts/*

SPK="$OUT/PS5Upload-Fork-$VERSION-synology${ARCH_LABEL:+-$ARCH_LABEL}.spk"
tar --owner=0 --group=0 --format=ustar -cf "$SPK" -C "$WORK" \
  INFO package.tgz scripts conf WIZARD_UIFILES PACKAGE_ICON.PNG PACKAGE_ICON_256.PNG LICENSE
cp "$WORK/pkg/compose/compose.yaml" "$OUT/docker-compose.yml"

echo "Built $SPK"
tar -tvf "$SPK"
