"""Prepare extracted GLB and PNG ZIPs for the local QA viewer and scripts."""
from pathlib import Path
import shutil
ROOT=Path(__file__).resolve().parents[1]
destination=ROOT/'public/assets/accordion-3d-r1'
(destination/'data').mkdir(parents=True,exist_ok=True)
if (ROOT/'glb').is_dir():
    shutil.copytree(ROOT/'glb', destination/'glb',dirs_exist_ok=True)
if (ROOT/'data/accordion_manifest.json').is_file():
    shutil.copy2(ROOT/'data/accordion_manifest.json',destination/'data/accordion_manifest.json')
if (ROOT/'png').is_dir():
    shutil.copytree(ROOT/'png',ROOT/'asset-pack/png',dirs_exist_ok=True)
print('Review bundle prepared. Install node dependencies and serve repository root via local HTTP.')
