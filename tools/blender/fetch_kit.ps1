# Downloads the Poly Haven (CC0) assets that build_alley.py assembles, into a folder outside the repo.
# Usage:  powershell -File tools\blender\fetch_kit.ps1 -Out C:\temp\ph-kit
# Then:   node tools\blender\variants.cjs C:\temp\ph-kit C:\temp\variants
#         & "C:\Program Files\Blender Foundation\Blender 4.5\blender.exe" -b --python tools\blender\build_alley.py -- C:\temp\ph-kit C:\temp\alley_raw.glb C:\temp\variants
#         gltf-transform: dedup -> instance --min 2 -> prune -> webp --quality 82 -> meshopt --level high  => public\models\test\alley.glb
param([Parameter(Mandatory = $true)][string]$Out)
$h = @{ "User-Agent" = "Mozilla/5.0" }
$ProgressPreference = 'SilentlyContinue'
$models = "modular_urban_apartments_facade", "modular_factory_facade", "exterior_aircon_unit", "street_lamp_01", "street_lamp_02",
  "fire_hydrant", "metal_trash_can", "trashbag", "concrete_road_barrier", "covered_car", "water_manhole_cover", "utility_box_01",
  "security_light", "old_tyre", "rollershutter_door", "rollershutter_window_01", "modular_metal_gutter", "modular_electricity_poles"
foreach ($id in $models) {
  $g = (Invoke-RestMethod "https://api.polyhaven.com/files/$id" -Headers $h).gltf."1k".gltf
  $d = Join-Path $Out $id; New-Item -ItemType Directory -Force $d | Out-Null
  Invoke-WebRequest $g.url -OutFile (Join-Path $d "$id.gltf") -UseBasicParsing -Headers $h
  foreach ($p in $g.include.PSObject.Properties) {
    $t = Join-Path $d $p.Name; New-Item -ItemType Directory -Force (Split-Path $t) | Out-Null
    Invoke-WebRequest $p.Value.url -OutFile $t -UseBasicParsing -Headers $h
  }
  "model $id"
}
$tex = Join-Path $Out "_tex"; New-Item -ItemType Directory -Force $tex | Out-Null
foreach ($id in "asphalt_02", "concrete_pavement", "concrete_wall_003") {
  $f = Invoke-RestMethod "https://api.polyhaven.com/files/$id" -Headers $h
  foreach ($m in @(@("Diffuse", "diff"), @("nor_gl", "nor"), @("arm", "arm"))) {
    Invoke-WebRequest $f.($m[0])."1k".jpg.url -OutFile (Join-Path $tex "${id}_$($m[1]).jpg") -UseBasicParsing -Headers $h
  }
  "texture $id"
}
