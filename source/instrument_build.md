# 피아노 건반식 아코디언 본체 재생성

저장소 최상위에서 실행한다. 생성에 사용한 버전은 Python 3.12.16, NumPy 2.3.5, SciPy 1.17.0, Pillow 13.0.0, Blender 4.3.2다. 지도는 Noto Sans CJK Regular·Bold TTC의 한국어 글꼴을 사용한다. 기본 글꼴 경로는 `/usr/share/fonts/opentype/noto`다. 위치가 다르면 `NOTO_CJK_HOME`으로 지정한다.

```sh
python source/build_instrument.py
python source/verify_instrument.py
python source/instrument_maps.py
blender -b --factory-startup --python source/render_instrument.py
```

| 명령 | 입력과 결과 |
|---|---|
| `build_instrument.py` | `data/accordion_layout.json`의 건반·버튼·벨로즈를 읽는다. `instrument_surface.py`에서 원본 텍스처 15장을 만들고 본체를 `public/assets/accordion-3d-r1/glb/accordion.glb`, `accordion_light.glb`로 생성한다. |
| `verify_instrument.py` | 본체 두 파일을 다시 읽고 부품 배치, 접점, 최대 이동량, 관절·카메라 계층 및 개방도 5개에서 스키닝한 삼각형을 검사한다. 결과는 `review/instrument.json`에 저장한다. |
| `instrument_maps.py` | 건반·베이스·부품 지도 3장을 `asset-pack/png/reference/`에 그린다. |
| `render_instrument.py` | 표준 본체를 Blender로 열어 Cycles 12샘플로 투명 배경 1600×1600 이미지 13장을 `asset-pack/png/renders/instrument/`에 촬영한다. `ACCORDION_RENDER_THREADS`와 `ACCORDION_SAMPLES`로 CPU 스레드 수와 샘플 수를 조절할 수 있다. |

모든 기하를 직접 생성한다. 모델 내부 단위는 m이며 `build_instrument.py`에서 사용하는 조형용 좌표는 mm다. 본체 치수, 그릴·끈 등 세부 조형은 설계 버전 1.1에 맞춰 작성했다. 다른 악기를 도입하면 입력뿐 아니라 조형과 검증 기준도 다시 확인한다. 일부 샷만 시험할 때는 다음 명령처럼 `preview`와 샷 식별자를 넘긴다. 임시 폴더에서 확인할 수 있다.

```sh
blender -b --factory-startup --python source/render_instrument.py -- preview hero_treble front_open
```

## 판정의 범위

- 닫힌 폭은 건반 자유단에서 베이스 케이스 끝까지 425 mm다. 측면 끈과 체결물은 제외한다.
- 표준·경량 모두 그릴에 직접 만든 다이아몬드 무늬의 알파 마스크와 금속 리브를 조합한다. 표준은 보조 리브·장식과 더 촘촘한 곡면을 추가한다. 표준의 미세 구멍까지 별도 오브젝트로 뚫지는 않았다.
- GLB 경고 `NODE_SKINNED_MESH_NON_ROOT`는 설계 계층의 `Accordion → BellowsSkin`에서 발생한다. `Accordion`은 항등 변환으로 유지한다. 별도 이동이 필요하면 스킨과 관절 사슬 전체가 들어 있는 장면을 상위 그룹으로 묶는다.
- 내장 `Cam_Player`는 접점이 몸체 뒤에 숨지 않도록 앞쪽 위에 둔 검사용 시점이다. 연주자의 실제 좌우 방향은 앱에서 계산하는 후방 시점과 연주자 배치도에서 확인한다.
- 몸체 검사로 형식 검사·손끝 접촉·모든 부품 사이의 관통·강사 실기 감수를 대신할 수 없다. 본체를 다시 만들면 손 통합본, 형식 검사, 이미지, 목록의 파일 해시도 함께 갱신한다.
