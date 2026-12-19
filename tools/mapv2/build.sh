#!/usr/bin/env bash
# Map v2 build for one piece: Blender -> validate -> optimise -> public/models/mapv2/<piece>.glb
#   tools/mapv2/build.sh <piece> <kit_dir> <required box types or ""> [extra script args...]
#   e.g. tools/mapv2/build.sh ground "$KIT" paving,boundary
#        tools/mapv2/build.sh city "$KIT" "" "$VARIANTS"
# Stops at the first failure; nothing is copied to public/ unless the validator passes.
set -euo pipefail
cd "$(dirname "$0")/../.."
PIECE=$1 KIT=$2 REQUIRE=${3:-}
BLENDER=${BLENDER:-"/c/Program Files/Blender Foundation/Blender 4.5/blender.exe"}
G=node_modules/.bin/gltf-transform
T=build/mapv2/$PIECE
mkdir -p build/mapv2 public/models/mapv2

node tools/mapv2/fingerprint.mjs
node tools/mapv2/export_boxes.mjs >/dev/null
rm -f "${T}_raw.glb"
"$BLENDER" -b --python "tools/blender/build_mapv2_$PIECE.py" -- "$KIT" "${T}_raw.glb" "${@:4}" 2>&1 | grep -E "^[A-Z]+ objects|^  [a-z_]+ +tris=|Error|Traceback|line [0-9]+" || true
test -s "${T}_raw.glb"
node tools/mapv2/validate.mjs "${T}_raw.glb" ${REQUIRE:+--require "$REQUIRE"}

$G dedup "${T}_raw.glb" "${T}_1.glb" >/dev/null
$G instance "${T}_1.glb" "${T}_2.glb" --min 2 >/dev/null
$G join "${T}_2.glb" "${T}_3.glb" >/dev/null
$G prune "${T}_3.glb" "${T}_4.glb" >/dev/null
if [ -n "${RESIZE:-}" ]; then  # e.g. RESIZE=512 for pieces only seen from far away
  $G resize "${T}_4.glb" "${T}_4r.glb" --width "$RESIZE" --height "$RESIZE" >/dev/null && mv "${T}_4r.glb" "${T}_4.glb"
fi
$G webp "${T}_4.glb" "${T}_5.glb" --quality 82 >/dev/null
$G meshopt "${T}_5.glb" "public/models/mapv2/$PIECE.glb" --level high >/dev/null
ls -la "public/models/mapv2/$PIECE.glb"
