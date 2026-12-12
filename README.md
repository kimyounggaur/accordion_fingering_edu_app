# 아코디언 운지 연습실

피아노 건반식 아코디언(41건반, 120베이스)의 계이름 및 양손 운지 학습 앱입니다.

- [3D 통합 개발 명세 v2.0](docs/Accordion_Fingering_3D_Development_Spec_v2.0_KO.md)
- [운영 앱](https://accordion-fingering-edu-app.vercel.app)

## 실행

```sh
npm ci
npm run check:data
npm test
npm run build
npm run test:offline
```

`dist/index.html`을 직접 열면 SVG 연습을 사용할 수 있습니다. HTTP로 서비스할 때 별도 3D 모듈을 불러올 수 있습니다. 본체 보기는 검증됐고, 원문 13개 단독 3D 동작은 현재 손가락끼리 겹치는 문제가 있어 명시적 검수 모드로만 열립니다. SVG만 배포하려면 `ACCORDION_3D=0 npm run build`를 실행합니다. 학생용 ZIP에 모델 및 검수 전용 파일은 포함되지 않습니다.

3D 모델·검수 결과는 `npm run check:assets`로 검증합니다. 자동 수업은 SVG로 표시됩니다. 검수용 모델과 최종 교육용 승인 상태를 구분합니다. 형식·자동 기하 검증과 강사 실기 감수는 별개로 기록합니다.

브라우저 시험은 Playwright Chromium을 사용합니다. 브라우저를 `npx playwright install chromium`으로 설치하거나 `PLAYWRIGHT_MODULE`, `CHROMIUM_PATH` 환경 변수로 실행 환경의 모듈과 브라우저 경로를 지정합니다.

```sh
npm run test:browser
npm run test:render
```
