# GitHub 읽기 연결과 Pages 배포

## 읽기 전용 PAT

1. GitHub **Settings → Developer settings → Personal access tokens → Fine-grained tokens**에서 새 토큰을 만듭니다.
2. **Resource owner**를 `HwangChulHee`로 지정하고 **Only select repositories**에서 비공개 `workout-data`만 선택합니다.
3. **Repository permissions → Contents → Read-only**를 선택합니다. 필수 Metadata 읽기 권한은 GitHub에서 부여합니다.
4. 만료일을 정해 발급한 다음 앱의 **로그인** 화면에 직접 입력합니다.

[GitHub 토큰 관리 문서](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens)

## 기록 조회

연결하면 `workouts/YYYY-MM.json`과 `body/YYYY.json`을 IndexedDB에 적재합니다. **다시 불러오기**를 누르거나 온라인으로 돌아오면 GitHub의 파일 버전을 확인하고 변경 파일만 내려받습니다. 기록을 한 번 적재하면 같은 브라우저에서 오프라인으로 다시 열어도 조회할 수 있습니다. [저장 구조와 복구](viewer-storage.md)

로그인에 성공하면 브라우저 로컬 저장소에 토큰을 저장합니다. 다음 방문에서 GitHub 접근을 다시 확인한 뒤 기록 화면을 엽니다. 같은 출처의 스크립트나 기기가 침해되면 토큰이 노출될 수 있으므로 공유 기기에서는 **설정 → 로그아웃**을 사용하세요. 로그아웃은 저장된 토큰과 화면의 기록을 지웁니다. 토큰이 만료되거나 접근 권한이 없어지면 새 토큰으로 로그인해야 합니다.

정적 앱은 공개되며 PAT는 HTTPS의 Authorization 헤더로만 전달됩니다. 서비스 워커는 앱 셸만 캐시하며, 검증된 기록의 복제본은 조회 앱의 별도 IndexedDB에 저장합니다. 이전 편집 앱의 IndexedDB는 보존됩니다.

## Pages 배포

공개 저장소의 **Settings → Pages → Source**는 **GitHub Actions**로 설정합니다. `main`에 푸시하면 워크플로에서 타입 검사, 린트, 테스트, 빌드를 실행한 다음 `dist/`만 배포합니다. [Workout Tracker](https://hwangchulhee.github.io/workout-tracker/)에서 사용할 수 있습니다.
