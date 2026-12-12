"""Build separately delivered model/source and PNG archives.

The model archive paths are relative to the asset manifest root. No learner
distribution contains these archives or the private review viewer.
"""
from pathlib import Path
import csv,hashlib,json,zipfile
ROOT=Path(__file__).resolve().parents[1]
ASSETS=ROOT/'public/assets/accordion-3d-r1'
DATA=ROOT/'data'
OUT=ROOT/'deliverables'
OUT.mkdir(exist_ok=True)
manifest_path=ASSETS/'data/accordion_manifest.json'
m=json.loads(manifest_path.read_text())
cat=json.loads((DATA/'accordion_exercises.json').read_text())
# Derived left-hand CSV. Preserve source/page values and exact exercise-direction identity.
csv_path=OUT/'왼손_기초_운지_데이터.csv'
with csv_path.open('w',encoding='utf-8-sig',newline='') as f:
 w=csv.writer(f)
 w.writerow(['exercise_id','direction','clip','n','node','sound','solfege','finger','row','col','png','source','page'])
 for ex in cat['exercises']:
  if ex['hand']!='left':continue
  for st in ex['steps']:
   w.writerow([ex['exercise_id'],ex['direction'],ex['clip'],st['n'],st['node'],st['sound'],st['solfege'],st['finger'],st['row'],st['col'],st['png'],ex['source'],ex['page']])
def put(z,p,n,sha=None):
 if not p.is_file():raise FileNotFoundError(p)
 if sha and hashlib.sha256(p.read_bytes()).hexdigest()!=sha:raise ValueError(f'hash mismatch: {n}')
 z.write(p, n)
def source_file(p):return p.is_file() and not any(x in ('__pycache__','.DS_Store','node_modules') or x.startswith('.') for x in p.relative_to(ROOT).parts) and p.suffix not in ('.pyc','.zip','.tmp')
roles={a['path']:a for a in m['artifacts']}
model_names=list(m['files'].values())
pngs=[a for a in m['artifacts'] if a['role']=='png']
model_entries=0
with zipfile.ZipFile(OUT/'accordion-3d-assets.zip','w',compression=zipfile.ZIP_DEFLATED,compresslevel=5) as z:
 for n in model_names:
  if n not in roles or not (ASSETS/n).exists():continue
  put(z,ASSETS/n,n,roles[n]['sha256']);model_entries+=1
 put(z,manifest_path,'data/accordion_manifest.json')
 for n in ['accordion_layout.json','accordion_exercises.json']:
  put(z,DATA/n,'data/'+n,roles['data/'+n]['sha256'])
 put(z,csv_path,'data/왼손_기초_운지_데이터.csv')
 for n in ('package.json','package-lock.json'):
  if (ROOT/n).is_file():put(z,ROOT/n,n)
 for d in ['source','qa','tools']:
  for p in sorted((ROOT/d).rglob('*')):
   if source_file(p):put(z,p,p.relative_to(ROOT).as_posix())
 for name in ('asset-check.json','gltf-validator.json','instrument.json','qa-browser-clips.json','hand-retarget.json','hand-continuous.json','hand-held-equivalence.json','hand-static-geometry.json','asset-visual-review.md'):
  p=ROOT/'review'/name
  if p.exists():put(z,p,'review/'+name)
 z.writestr('README.txt','아코디언 3D 개발 에셋 묶음\n'
  '본 목록에는 실제 파일 해시와 검증 기록을 포함합니다. verification.status가 held이면 전면 인수·감수 완료를 뜻하지 않습니다. previewClips는 자동화된 표면·동작 검증만 통과한 단독 검수용 시범입니다. 손가락 간 교차가 관측되어 학습용 승인 상태는 보류입니다.\n'
  'data/왼손_기초_운지_데이터.csv는 첨부 JSON에서 생성한 파생 자료입니다.\n'
  '두 ZIP을 같은 폴더에 압축 해제하세요. Python 3에서 python source/setup_review_bundle.py 를 실행합니다.\n'
  'Node/npm 설치 후 npm ci 를 실행하고 python -m http.server 8080 으로 로컬 서버를 실행합니다.\n'
  '브라우저 http://127.0.0.1:8080/qa/viewer/ 에서 모델을 선택해 확인할 수 있습니다.\n'
  f'확인된 GLB 파일: {model_entries}/{len(model_names)}\nPNG 파일은 별도 압축 파일에 포함합니다.\n')
with zipfile.ZipFile(OUT/'accordion-3d-png.zip','w',compression=zipfile.ZIP_DEFLATED,compresslevel=3) as z:
 for a in pngs:put(z,ROOT/'asset-pack'/a['path'],a['path'],a['sha256'])
 z.writestr('README.txt',f'아코디언 PNG 묶음 · 유효 PNG {len(pngs)}/132\n실제 3D 개발 샘플은 검수용이며 강사 손끝 접촉 검증 전 교육용 최종 결과로 표시하지 마세요.\n')
for n in ['accordion-3d-assets.zip','accordion-3d-png.zip']:
 p=OUT/n
 with zipfile.ZipFile(p) as z:
  assert z.testzip() is None
  print(n,'entries',len(z.namelist()),'bytes',p.stat().st_size,'sha256',hashlib.sha256(p.read_bytes()).hexdigest())
