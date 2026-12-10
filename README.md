# 천하쟁패: 신화가 되어라

혼자 하는 무협 자동전투 RPG. 문파에 들어가 무공을 익히고, 대의를 지키거나 어기며 자기만의 강호 인생을 만든다. 서버 없이 브라우저에서 돌아간다.

## 실행

```bash
npm install
npm run dev      # 개발 서버 http://localhost:5173
npm test         # 전투 밸런스·장기 플레이 시뮬레이션 테스트
npm run build    # 배포용 빌드 (dist/)
```

## 구조

| 경로 | 내용 |
|---|---|
| `docs/design/` | 기획서 원문 (본문, 문파 목록, 무공 데이터) |
| `src/data/` | 문파 67개·무공 321개(JSON), 초식, 지역 23개, 병기·전설 병기 |
| `src/core/` | 화면과 분리한 게임 로직: 전투, 시간·수련·노화, 계율·파문, 퀘스트, 월드 이벤트, 엔딩, 저장 |
| `src/ui/` | React 화면: 타이틀, 5개 탭(강호·의뢰·수련·인물·기록), 전투, 설정·도감 |
| `scripts/build-data.mjs` | 기획서 표 → 게임 데이터 JSON, 초식 데이터 병합 |
| `scripts/gen-art.py` | 그림 생성 (Pollinations 무료 API, 워터마크 띠 제거, webp 변환) |

기획서 수치를 바꾸면 `node scripts/build-data.mjs`로 데이터를 다시 만들고 `npm test`로 밸런스를 확인한다.

## 배포

Vercel이 Vite 프로젝트를 자동으로 인식한다. `npx vercel --prod` 또는 Vercel 대시보드에서 이 저장소를 가져오면 된다.
