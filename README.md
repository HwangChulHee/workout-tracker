# Workout Tracker

비공개 `HwangChulHee/workout-data`에 저장된 운동과 인바디 기록을 조회하는 모바일 우선 PWA입니다.

[앱 열기](https://hwangchulhee.github.io/workout-tracker/) · [GitHub 연결 및 배포 안내](docs/github-sync.md)

- 월별 운동 JSON에서 날짜별 종목, 세트, 중량, 성공 횟수, 유지 시간, 좌우 기록, 실패 시도와 메모를 표시합니다.
- 연별 인바디 JSON에서 측정값, 부위별 수치, 이전 측정 비교와 추세 차트를 표시합니다.
- 변경된 GitHub 파일만 내려받아 IndexedDB에 반영합니다. 한 번 적재한 뒤에는 오프라인에서도 운동·인바디 기록과 통계를 조회할 수 있습니다. [저장 구조와 성능 측정](docs/viewer-storage.md)

## 연결

1. GitHub에서 fine-grained PAT를 발급합니다. 접근 저장소를 `workout-data`로 한정하고 **Contents → Read-only**를 선택합니다.
2. 앱 로그인 화면에 PAT를 직접 입력합니다. GitHub에서 접근 권한을 확인하면 기록이 열리고, 이 브라우저는 다음 방문에도 로그인을 기억합니다.
3. 다른 곳에서 기록을 업데이트한 뒤에는 **설정 → 다시 불러오기**를 누릅니다. 공유 기기에서는 **설정 → 로그아웃**으로 토큰과 화면의 기록을 지웁니다.

## 개발 및 배포

WSL에서 Node.js 22를 사용합니다.

```sh
npm ci
npm run dev
npm run typecheck
npm run lint
npm test
npm run build
npm run preview
```

Vite가 표시하는 주소에서 `/workout-tracker/`를 엽니다. `main`에 푸시하면 GitHub Actions가 검사, 빌드, Pages 배포를 실행합니다. 배포에는 정적 파일만 포함됩니다.

운동 식별자는 [공식 카탈로그](data/exercise-catalog.json), JSON 형식은 [데이터 모델](docs/data-model.md), 기록 작성 규칙은 [GPT 운동 기록 프로토콜](docs/exercise-recording-protocol.md)을 참고하세요. [아키텍처](docs/architecture.md)와 [로드맵](docs/roadmap.md)에는 이전 편집 앱의 설계가 남아 있습니다.
