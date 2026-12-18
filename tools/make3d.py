"""Turn concept images into 3D models (.glb) with the free TRELLIS Space on Hugging Face.

Usage (from the project folder):
    python tools/make3d.py              # every fighter that has no model yet
    python tools/make3d.py sarge dash   # only these

Needs a free Hugging Face token in the HF_TOKEN environment variable, so the run
uses your account's daily free GPU quota (about 5 minutes, roughly 2 models a day).
Models that already exist are skipped, so just run it again the next day.
"""
import os
import shutil
import sys
from pathlib import Path

from gradio_client import Client, handle_file

ROOT = Path(__file__).resolve().parent.parent
CONCEPTS = ROOT / "assets" / "concepts"
OUT = ROOT / "assets" / "models" / "raw"
SPACE = "trellis-community/TRELLIS"
FIGHTERS = ["sarge", "dash", "atlas", "breach", "whisper"]


def main():
    token = os.environ.get("HF_TOKEN")
    if not token:
        print("HF_TOKEN is not set. Create a free Read token at https://huggingface.co/settings/tokens")
        print('then run:  setx HF_TOKEN "your_token"   and open a new terminal.')
        sys.exit(1)
    names = sys.argv[1:] or FIGHTERS
    todo = [n for n in names if not (OUT / f"{n}.glb").exists()]
    if not todo:
        print("All models already exist in", OUT)
        return
    OUT.mkdir(parents=True, exist_ok=True)
    client = Client(SPACE, token=token, verbose=False)
    for name in todo:
        img = CONCEPTS / f"{name}_front.png"
        if not img.exists():
            print(f"skip {name}: {img.name} not found")
            continue
        print(f"{name}: generating 3D (1-2 minutes)...", flush=True)
        try:
            client.predict(api_name="/start_session")
            result = client.predict(
                image=handle_file(str(img)),
                multiimages=[],
                seed=0,
                ss_guidance_strength=7.5,
                ss_sampling_steps=12,
                slat_guidance_strength=3,
                slat_sampling_steps=12,
                multiimage_algo="stochastic",
                mesh_simplify=0.95,
                texture_size=1024,
                api_name="/generate_and_extract_glb",
            )
        except Exception as e:  # quota exhausted or Space busy
            msg = str(e)
            print(f"{name}: stopped - {msg[:300]}")
            if "quota" in msg.lower():
                print("Daily free GPU quota used up. Run this again tomorrow to continue.")
                break
            continue
        glb = next((r for r in result if isinstance(r, str) and r.lower().endswith(".glb")), None)
        if not glb:
            print(f"{name}: no .glb in the result: {result}")
            continue
        shutil.copy(glb, OUT / f"{name}.glb")
        print(f"{name}: saved {OUT / (name + '.glb')} ({(OUT / (name + '.glb')).stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
