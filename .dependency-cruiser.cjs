// pnpm 의 실제 경로(node_modules/.pnpm/<이름>@<판>/node_modules/<이름>/)와 평범한 꼴을 둘 다 받는다.
// 두 꼴을 '( … )?' 로 묶으면 dependency-cruiser 의 safe-regex 검사가 겹친 반복으로 보고 거부하므로 갈래로 나눠 적는다.
/** @type {import('dependency-cruiser').IConfiguration} */
const npm = (names) =>
  `(^|/)node_modules/(${names})/|(^|/)node_modules/\\.pnpm/[^/]+/node_modules/(${names})/`;

module.exports = {
  forbidden: [
    {
      name: "core-no-framework",
      comment:
        "src/core 는 순수 함수다. DB · Next · React · src/server 를 가져오지 않는다(CLAUDE.md, 묶음 위험 7, 조사 P8)",
      severity: "error",
      from: { path: "^src/core/" },
      to: {
        path: `^src/(db|server)/|${npm("next|react|react-dom|drizzle-orm|drizzle-kit|postgres")}`,
      },
    },
    {
      name: "core-no-io",
      comment:
        "src/core 는 순수 함수다. 파일 · 프로세스 · 네트워크 내장 모듈(fs · child_process · http · https · net, node: 접두 포함)을 가져오지 않는다. node:crypto 는 허용(seed 검증 해시, P4c)",
      severity: "error",
      from: { path: "^src/core/" },
      to: {
        dependencyTypes: ["core"],
        path: "^(node:)?(fs|fs/promises|child_process|http|https|http2|net)$",
      },
    },
    {
      name: "no-circular",
      comment: "가져오기 순환 금지(조사 P8)",
      severity: "error",
      from: {},
      to: { circular: true },
    },
    {
      name: "ai-only-from-server",
      comment:
        "src/server/ai 는 src/server 안에서만 가져온다(AI 호출은 서버 코드에서만, 조사 P8)",
      severity: "error",
      from: { pathNot: "^src/server/" },
      to: { path: "^src/server/ai/" },
    },
    {
      name: "db-only-from-server",
      comment:
        "src/ 가운데 src/server · src/db 밖은 src/db · drizzle-orm · postgres 를 가져오지 않는다(10절 'DB 접근은 서버의 Drizzle 연결로만', plan-p03a 공용 변경 7). src/core 는 core-no-framework 가 이미 막아 한 줄로만 보고되게 뺀다",
      severity: "error",
      from: { path: "^src/", pathNot: "^src/(server|db|core)/" },
      to: { path: `^src/db/|${npm("drizzle-orm|postgres")}` },
    },
    {
      name: "proxy-stays-light",
      comment:
        "src/proxy.ts 는 모든 요청에서 돈다. 직접이든 건너서든 DB · 설정 · 접근 코드 해시(네이티브 argon2)를 가져오지 않는다(plan-p03b 위험 5, 공용 변경 6, 검토 M-2)",
      severity: "error",
      from: { path: "^src/proxy\\.ts$" },
      to: {
        path: `^src/server/(db|settings)/|^src/server/access/(code|attempts)\\.ts$|${npm("@node-rs/argon2|postgres|drizzle-orm")}`,
        reachable: true,
      },
    },
    {
      name: "sdk-only-in-ai",
      comment:
        "(제안) @anthropic-ai/sdk 는 src/server/ai 에서만 가져온다. scripts/ 는 대상 밖(풀이 검사 · AI 계약은 스크립트가 직접 부른다)",
      severity: "error",
      from: { path: "^src/", pathNot: "^src/server/ai/" },
      to: { path: npm("@anthropic-ai/sdk") },
    },
    {
      name: "no-fake-speech-in-app",
      comment:
        "가짜 Web Speech(시험용)는 앱 코드가 가져오지 않는다. e2e(tests/)만 쓴다(plan-p02 다-3)",
      severity: "error",
      from: { path: "^src/", pathNot: "^src/lib/speech/fake-web-speech" },
      to: { path: "^src/lib/speech/fake-web-speech" },
    },
    {
      name: "no-fake-audio-in-app",
      comment:
        "가짜 소리 출력(시험용, 읽어 주기 AI 음성)은 앱 코드가 가져오지 않는다. 단위 시험과 e2e(tests/)만 쓴다(AI 음성 plan 묶음 라)",
      severity: "error",
      from: { path: "^src/", pathNot: "^src/lib/tts/fake-audio" },
      to: { path: "^src/lib/tts/fake-audio" },
    },
    {
      name: "seed-viewer-only-from-viewer",
      comment:
        "로컬 전용 시드 보기(src/server/seed-viewer, seed/ 읽기 · 쓰기)는 그 화면(src/app/dev/seed-viewer)과 자기 폴더에서만 가져온다. 앱 화면이 가져오면 운영 묶음에 seed 쓰기가 들어간다(P5b, AC-7f)",
      severity: "error",
      from: { pathNot: "^src/(app/dev/seed-viewer|server/seed-viewer)/" },
      to: { path: "^src/server/seed-viewer/" },
    },
    {
      name: "three-only-in-avatar",
      comment:
        "three · @pixiv/three-vrm(형 @types/three 포함)은 3D 그림 층 src/components/teacher/avatar-3d.ts 에서만 가져온다 — 3D 코드가 회화 세션 밖 쪽 · 회화 세션 첫 JS 에 들어가지 않게(선생님 화면 plan 값 15 · NFR-2 · AC-N12)",
      severity: "error",
      from: {
        path: "^src/",
        pathNot: "^src/components/teacher/avatar-3d\\.ts$",
      },
      to: { path: npm("three|@types/three|@pixiv/three-vrm[a-z0-9-]*") },
    },
    {
      name: "avatar-only-dynamic",
      comment:
        "3D 그림 층(avatar-3d.ts)은 동적 가져오기(import())로만 받는다 — 그림 층 보관 조각이 회화 세션에서만 따로 불러온다(선생님 화면 plan 값 15 · NFR-2 · AC-N12)",
      severity: "error",
      from: {},
      to: {
        path: "^src/components/teacher/avatar-3d\\.ts$",
        dependencyTypesNot: ["dynamic-import"],
      },
    },
    {
      name: "tutor-screen-takes-contract",
      comment:
        "AI 읽기 수업의 화면은 약속(contract)과 화면 자료를 되돌리는 것(wire)만 가져온다. 엔진 · 수업 재료 · 안내문에는 문항의 답과 선생님만 보는 글이 있어 브라우저 묶음에 들어가지 않게 한다. 엔진은 src/core · src/server 안에서만 쓴다",
      severity: "error",
      from: { path: "^src/", pathNot: "^src/(core|server)/" },
      to: {
        path: "^src/core/tutor/",
        pathNot: "^src/core/tutor/reading/(contract|wire)\\.ts$",
      },
    },
    {
      name: "tutor-server-not-in-components",
      comment:
        "AI 읽기 수업의 서버 코드(안내문 포함)는 화면 부품이 가져오지 않는다. 부품은 끝점(/api/tutor)으로만 주고받는다",
      severity: "error",
      from: { path: "^src/components/" },
      to: { path: "^src/server/tutor/" },
    },
    {
      name: "tutor-contract-stays-light",
      comment:
        "화면이 가져오는 두 파일(contract · wire)은 저희끼리만 가져온다. 다른 파일을 가져오면 그것을 거쳐 엔진이 브라우저 묶음에 들어간다",
      severity: "error",
      from: { path: "^src/core/tutor/reading/(contract|wire)\\.ts$" },
      to: { pathNot: "^src/core/tutor/reading/(contract|wire)\\.ts$" },
    },
    {
      name: "no-tutor-fixtures-in-app",
      comment:
        "AI 읽기 수업의 시험 자료(기준 버전의 수업 · 상태)는 앱 코드가 가져오지 않는다. 앱의 수업은 DB 에서만 온다",
      severity: "error",
      from: { path: "^src/" },
      to: { path: "^tests/fixtures/tutor/" },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    tsConfig: { fileName: "tsconfig.json" },
    tsPreCompilationDeps: true,
  },
};
