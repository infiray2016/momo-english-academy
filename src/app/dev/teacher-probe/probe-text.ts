// 선생님 관찰 쪽의 글 · 목소리 목록 꼴(선생님 화면 plan 값 16 · 정본 밖 문구 표의 '관찰 쪽' 줄, 컨트롤러 덧 2026-10-23 '단원 바로 가기',
// 회화 plan 정한 것 21 — 단계 고르기 · '새 회차로 열기').
// 관찰 도구라 아이 화면 원칙 밖이다(음성 관찰 쪽과 같음). e2e 가 같은 글을 읽도록 React 없는 모듈로 둔다. 순수 모듈이다.
import { callNameOf } from "@/core/profile/call-name";
import { TEACHER_TEXT } from "@/core/teacher/name";

export const PROBE_TEXT = {
  title: "선생님 관찰(프리뷰 전용)",
  noProfile: "프로필이 없어요. 첫 실행을 먼저 해 주세요",
  teacherHeading: "회화 선생님",
  teacherNow: (nameKo: string | null) =>
    `지금 선생님: ${nameKo ?? "아직 고르지 않음"}`,
  clear: TEACHER_TEXT.probeClear,
  cleared: "지웠어요 · 다음 회화에서 다시 골라요",
  clearFailed: "지우지 못했어요",
  /**
   * 호칭 칸(AI 음성 plan 묶음 바-1 · spec 설계 6 '이미 만든 프로필의 호칭을 고칠 길'). 칸 이름과 거부 문구는 첫 실행 이름 화면과 같은 글
   * (C237 확정 글)이고, 나머지는 관찰 도구의 글이다(부모 화면의 '선생님이 부르는 이름' 행 문구는 1-나가 정한다).
   */
  callNameHeading: "호칭(선생님이 부르는 이름)",
  /** 호칭은 callNameOf 가 정하고(규칙을 여기 따로 적지 않는다), 이 줄은 표시만 맡는다. */
  callNameNow: (englishName: string, nickname: string | null) => {
    const call = callNameOf({ englishName, nickname });
    return call === englishName
      ? `지금 호칭: ${call}(영어 이름) · 닉네임 없음`
      : `지금 호칭: ${call}(닉네임) · 영어 이름: ${englishName}`;
  },
  callNameNote:
    "닉네임을 넣으면 다음에 여는 수업부터 선생님이 닉네임으로 불러요. 비우면 영어 이름으로 불러요(프리뷰 시험용).",
  nicknameLabel: TEACHER_TEXT.firstRunNickname,
  nicknameSave: "닉네임 저장",
  nicknameClear: "닉네임 비우기",
  nicknameSaved: "저장했어요 · 다음 수업부터 이 닉네임으로 불러요",
  nicknameCleared: "비웠어요 · 다음 수업부터 영어 이름으로 불러요",
  nicknameRejected: TEACHER_TEXT.firstRunNameRejected,
  nicknameFailed: "저장하지 못했어요",
  jumpHeading: "단원 바로 가기",
  jumpNote:
    "단계와 단원을 골라 그 영역의 지금 단원으로 바꿔요. '그 단원으로'는 있던 회차를 쓰고, '새 회차로 열기'는 지금 최신 개정으로 시작하는 회차를 새로 열어요(프리뷰 시험용).",
  jumpNoSeed: "자료가 없는 단원은 수업 목록이 비어요",
  trackNow: (level: number | null, unit: number | null) =>
    level === null || unit === null ? "배치 전" : `${level}단계 · 단원 ${unit}`,
  levelPick: (areaLabel: string) => `${areaLabel} 단계`,
  levelOption: (level: number) => `${level}단계`,
  unitPick: (areaLabel: string, unit: number) =>
    `${areaLabel} 단원 ${unit} 고르기`,
  jumpKeep: "그 단원으로",
  jumpNew: "새 회차로 열기",
  jumpKeepLabel: (areaLabel: string) => `${areaLabel} 그 단원으로`,
  jumpNewLabel: (areaLabel: string) => `${areaLabel} 새 회차로 열기`,
  jumped: (
    areaLabel: string,
    out: {
      level: number;
      unit: number;
      round: number;
      startRevision: number;
      started: boolean;
    },
  ) =>
    `바꿨어요 — ${areaLabel} ${out.level}단계 · 단원 ${out.unit} · 회차 ${out.round} · 시작 개정 ${out.startRevision} · ${out.started ? "새로 열었어요" : "있던 회차예요"}`,
  jumpRefused: "운영 배포에서는 쓸 수 없어요",
  jumpFailed: "바꾸지 못했어요",
  home: "홈에서 보기",
  voicesHeading: "목소리 목록",
  voicesNote: "이 기기의 en 으로 시작하는 목소리(기기 차례 그대로)",
  voiceColumns: ["이름", "언어", "기본", "기기 안"] as const,
  yes: "예",
  no: "아니요",
  noVoices: "목소리가 아직 없어요. 잠시 뒤 다시 열어 보세요",
  copy: "목록 복사",
  copied: "복사했어요 · 대화창에 붙여 넣어 주세요",
  copyFailed: "복사하지 못했어요. 표를 길게 눌러 복사해 주세요",
  view3dHeading: "3D 보기",
  view3dNote:
    "선생님을 고르면 회화 세션과 같은 선생님 창(그림 층 보관 조각)으로 3D 를 불러와요. 잰 값은 점검표 칸에 그대로 적어요.",
  view3dPick: (nameKo: string) => `${nameKo} 3D 보기`,
  view3dOff: "선생님 창 설정을 읽지 못했어요. 개발용 DB 설정을 확인해 주세요",
  renderSetting: (value: string) => `지금 talk.teacher_render: ${value}`,
  loadMs: "불러오기",
  firstFrameMs: "첫 장",
  fps: "초당 장 수",
  fallback: "대신 표시 까닭",
  measureColumns: [
    "불러오기",
    "첫 장",
    "초당 장 수",
    "대신 표시 까닭",
  ] as const,
  stateHeading: "선생님 상태",
  states: {
    idle: "쉬기",
    speaking: "말하기",
    listening: "듣기",
    praise: "칭찬",
    thinking: "생각",
  },
  none: "—",
  ms: (ms: number) => `${Math.round(ms)}ms`,
  perSecond: (n: number) => n.toFixed(1),
} as const;

/** 단원 바로 가기의 처음 단계: 그 영역의 지금 단계, 배치 전이면 가장 낮은 단계(levels 의 첫 값). */
export function jumpLevelOf(
  levels: readonly number[],
  now: number | null,
): number | undefined {
  return now !== null && levels.includes(now) ? now : levels[0];
}

/** 고른 단계의 단원 목록에서 고를 단원: 바라는 단원이 있으면 그것, 없으면 첫 단원(단계를 바꿔 목록이 달라질 때). */
export function jumpUnitOf(
  units: readonly number[],
  wanted: number | null,
): number | undefined {
  return wanted !== null && units.includes(wanted) ? wanted : units[0];
}

/** 목소리 목록 한 줄. */
export type VoiceRow = {
  name: string;
  lang: string;
  isDefault: boolean;
  local: boolean;
};

/** 브라우저 목소리(SpeechSynthesisVoice 꼴)에서 en 으로 시작하는 것만, 기기 차례 그대로. */
export function voiceRowsOf(
  voices: readonly {
    name: string;
    lang: string;
    default: boolean;
    localService: boolean;
  }[],
): VoiceRow[] {
  return voices
    .filter((v) => v.lang.toLowerCase().startsWith("en"))
    .map((v) => ({
      name: v.name,
      lang: v.lang,
      isDefault: v.default,
      local: v.localService,
    }));
}

/** '목록 복사' 글: 기기 줄 · 머리 줄 · 목소리마다 한 줄(탭으로 가름). */
export function voiceListText(
  rows: readonly VoiceRow[],
  userAgent: string,
): string {
  const yesNo = (v: boolean) => (v ? PROBE_TEXT.yes : PROBE_TEXT.no);
  return [
    `기기: ${userAgent}`,
    PROBE_TEXT.voiceColumns.join("\t"),
    ...(rows.length === 0
      ? [PROBE_TEXT.noVoices]
      : rows.map((r) =>
          [r.name, r.lang, yesNo(r.isDefault), yesNo(r.local)].join("\t"),
        )),
  ].join("\n");
}
