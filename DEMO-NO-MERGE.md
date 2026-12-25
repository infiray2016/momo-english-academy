# 이 가지는 시안 프리뷰 전용입니다 (합치지 않습니다)

- 가지 `demo-no-merge` 는 '모모 AI 교실' 격리 시안을 실제 iPad 의 사파리에서 열어 보기 위한 프리뷰 배포 전용입니다(13절 C303 · C304, 2026-12-25).
- 앱 가지 `feature/1a-p13d-teacher` 의 머리에서 갈라 아래 파일만 더합니다. 수업 코드 · 서버 코드 · DB · 설정은 바꾸지 않습니다.
  - `public/dev/classroom-demo.html`: 시안 묶음 하나(준비된 대본으로 도는 Mock, 실제 AI 와 마이크는 붙어 있지 않음)
  - 이 안내 파일
- `public/dev/` 는 가족 접근 관문 안쪽입니다(`src/proxy.ts`, 가드 시험 `tests/unit/proxy-matcher-guard.test.ts`).
- **main 이나 다른 가지에 합치지 않습니다.** `public/` 의 정적 파일은 운영 빌드에도 들어가므로, 이 가지를 합치지 않는 것이 시안을 운영 빌드에서 빼는 방법입니다.
- 시안의 원본은 본 저장소의 `prototypes/lesson-classroom-demo/` 입니다(이 가지에는 묶은 결과만 둡니다).
