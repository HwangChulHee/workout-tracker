# GitHub 읽기 연결과 Pages 배포

## 읽기 전용 PAT

1. GitHub **Settings → Developer settings → Personal access tokens → Fine-grained tokens**에서 새 토큰을 만듭니다.
2. **Resource owner**를 `HwangChulHee`로 지정하고 **Only select repositories**에서 비공개 `workout-data`만 선택합니다.
3. **Repository permissions → Contents → Read-only**를 선택합니다. 필수 Metadata 읽기 권한은 GitHub에서 부여합니다.
4. 만료일을 정해 발급한 다음 앱의 **설정 → GitHub 연결**에 직접 입력합니다.

[GitHub 토큰 관리 문서](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens)

## 기록 조회

연결하면 `workouts/YYYY-MM.json`과 `body/YYYY.json`을 읽어 화면에 표시합니다. **다시 불러오기**를 누르면 원격 기록을 갱신하고, 브라우저가 온라인으로 돌아올 때도 자동으로 읽습니다. 갱신이 실패하면 같은 페이지에서 이전에 성공한 조회 결과를 볼 수 있습니다. 새로고침 후에는 GitHub에서 다시 읽어야 합니다.

기본 토큰 보관은 현재 실행의 메모리에 한정합니다. **이 브라우저에 토큰 기억하기**를 선택하면 브라우저 로컬 저장소에 토큰이 남으며, 같은 출처의 스크립트나 기기가 침해될 경우 노출될 수 있습니다. **연결 해제**는 보관한 토큰과 화면의 기록을 지웁니다. 만료된 토큰은 GitHub에서 다시 발급해 **토큰 교체**로 입력하세요.

정적 앱은 공개되며 PAT는 HTTPS의 Authorization 헤더로만 전달됩니다. API 응답은 서비스 워커에 캐시하지 않습니다. 이전 버전이 저장한 IndexedDB 기록은 조회 앱에서 사용하지 않으며 기존 데이터는 보존됩니다.

## Pages 배포

공개 저장소의 **Settings → Pages → Source**는 **GitHub Actions**로 설정합니다. `main`에 푸시하면 워크플로에서 타입 검사, 린트, 테스트, 빌드를 실행한 다음 `dist/`만 배포합니다. [Workout Tracker](https://hwangchulhee.github.io/workout-tracker/)에서 사용할 수 있습니다.
