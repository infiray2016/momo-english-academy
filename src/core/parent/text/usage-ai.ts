// 부모 화면 'AI 사용량' 칸의 글(부모 화면 1차 묶음 가, 13절 C280). 이름표 · 숫자 · 짧은 안내만 둔다. 'AI 쉬는 중' 까닭 안내 셋은 정본 4절 부모
// 화면 'AI 쉬는 중' 행의 문장 그대로다. 없앤 하루 상한(C343)의 이름은 지난 기록 · 알림에만 쓴다. 숫자와 시각은 부르는 쪽이 설정값과 기록에서 읽어 넘긴다.
import type { AiPurpose } from "@/core/ai/combo";
import type { AiRestReason } from "@/core/ai/down";
import type { Area } from "@/core/seed/structure";

export const USAGE_AI_TEXT = {
  title: "AI 사용량",
  day: "오늘",
  month: "이번 달",
  cost: "비용",
  claude: "Claude",
  voice: "선생님 목소리",
  total: "합계",
  /** 위쪽 막대의 이름. */
  dailyCost: "일별 비용",
  alertAt: "알림 기준",
  dayAlertAt: "하루 알림 기준",
  forecast: "월말 예상",
  /** 그 아이만 센 칸의 이름. 나머지 표는 모두 집 전체다(householdPart). */
  childToday: "이 아이 · 오늘",
  purpose: "호출 종류",
  model: "모델",
  calls: "호출",
  sent: "보낸 토큰",
  received: "받은 토큰",
  byPurpose: "종류별",
  bySession: "비용이 큰 수업",
  lesson: "수업",
  outside: "수업 밖",
  byDay: "날짜별",
  date: "날짜",
  quality: "응답과 실패",
  item: "항목",
  latencyAverage: "응답 시간 평균",
  latencySlowest: "가장 느린 응답",
  firstAverage: "회화 첫 문장까지 평균",
  firstSlowest: "회화 첫 문장까지 가장 느림",
  cache: "캐시에서 읽은 비율",
  unpriced: "단가 없는 호출",
  costUnknown: "비용을 모르는 호출",
  voiceUnpriced: "단가 없는 목소리 종류",
  voiceChars: "목소리 글자 수",
  voiceFailures: "목소리 실패",
  noRecord: "기록 없음",
  /** 셀 수 없는 값. */
  unknown: "없음",
  costBasis:
    "앱이 어림한 값입니다. 실제 청구액은 Anthropic 과 Google Cloud 콘솔에서 확인합니다.",
} as const;

/** 집 전체를 센 표의 이름. */
export const householdPart = (...parts: string[]) =>
  ["집 전체", ...parts].join(" · ");

export const AI_REST_TEXT = {
  title: "AI 쉬는 중",
  reason: "까닭",
  resumesAt: "풀리는 시각",
  nextCheckAt: "다음 확인 시각",
} as const;

const PURPOSE_NAME: Record<AiPurpose, string> = {
  talk_turn: "회화 대화",
  talk_closing: "회화 끝맺음",
  talk_ko_help: "한국어 도움",
  talk_chat_hint: "회화 힌트",
  talk_chat_eval: "회화 판정",
  writing_check: "쓰기 확인",
  writing_feedback: "첨삭",
  speaking_eval: "말하기 평가",
  thinkout: "생각 꺼내기",
  reading_tutor: "AI 읽기 수업",
  probe: "상태 확인(합계에서 뺌)",
};

const FAILURE_NAME = {
  refusal: "거절",
  validation_failed: "검증 실패",
  timeout: "시간 넘김",
  error: "오류",
  limit: "한도",
  safety_cap: "안전 상한으로 막음",
} as const;
/** 실패 까닭(화면에 놓는 차례). */
export const FAILURE_KINDS = Object.keys(
  FAILURE_NAME,
) as (keyof typeof FAILURE_NAME)[];

const AREA_NAME: Record<Area, string> = {
  reading: "읽기",
  writing: "쓰기",
  speaking: "말하기",
  talk: "회화",
};

const REASON_NAME: Record<AiRestReason, string> = {
  daily_cap: "하루 안전 상한",
  console_limit: "콘솔 한도",
  connection: "연결 장애",
  account: "계정 확인 필요",
};

export const purposeName = (purpose: AiPurpose) => PURPOSE_NAME[purpose];
export const failureName = (kind: keyof typeof FAILURE_NAME) =>
  `실패 · ${FAILURE_NAME[kind]}`;
export const restReasonName = (reason: AiRestReason) => REASON_NAME[reason];

export function lessonName(lesson: {
  area: Area;
  level: number | null;
  title: string | null;
}): string {
  return [
    AREA_NAME[lesson.area],
    lesson.level === null ? null : `${lesson.level}단계`,
    lesson.title,
  ]
    .filter((part) => part !== null)
    .join(" · ");
}

const MINUTES_PER_HOUR = 60;

/** 확인 간격('한 시간' · '2시간' · '30분'). */
function intervalText(minutes: number): string {
  if (minutes === MINUTES_PER_HOUR) return "한 시간";
  return minutes % MINUTES_PER_HOUR === 0
    ? `${minutes / MINUTES_PER_HOUR}시간`
    : `${minutes}분`;
}

/** 까닭마다의 안내(정본 4절 · AC-8b · AC-8l · AC-8p). until 은 풀리는 시각의 글이다. */
export function restNotice(
  reason: Exclude<AiRestReason, "daily_cap">,
  {
    until,
    probeIntervalMinutes,
  }: { until: string; probeIntervalMinutes: number },
): string {
  switch (reason) {
    case "console_limit":
      return `한도를 올리지 않으면 ${until}에 풀려요. Anthropic 콘솔 Billing 에서 한도를 올리면 앱을 쓰는 동안 ${intervalText(probeIntervalMinutes)} 안에 저절로 풀려요`;
    case "account":
      return "Anthropic 콘솔에서 API 키(만료 · 사용 중지)와 결제 정보를 확인해 주세요";
    case "connection":
      return "AI 서버에 닿지 않아요. 아이가 앱을 쓰는 동안 몇 분마다 다시 확인해요";
  }
}

const MICROS_PER_USD = 1_000_000;
/** 화면에 적는 가장 작은 돈(0.01달러). */
const MICROS_PER_CENT = 10_000;

export function dollars(micros: number): string {
  if (micros > 0 && micros < MICROS_PER_CENT) return "0.01달러 미만";
  return `${(micros / MICROS_PER_USD).toFixed(2)}달러`;
}
export const times = (n: number) => `${n.toLocaleString("en-US")}번`;
/**
 * 비용 칸에 적는 줄들. 비용을 모르는 호출이 있으면 그 수를 금액 다음 줄에 적고, 아는 금액이 없으면 그 수만 적는다(0달러로 읽히지 않게).
 */
export function costLines(micros: number, costUnknown = 0): string[] {
  if (costUnknown === 0) return [dollars(micros)];
  const unknown = `${USAGE_AI_TEXT.costUnknown} ${times(costUnknown)}`;
  return micros === 0 ? [unknown] : [dollars(micros), unknown];
}
/** 오늘 비용 아래의 이름('오늘 · 호출 86번'). */
export const todayCallsText = (calls: number) =>
  `${USAGE_AI_TEXT.day} · ${USAGE_AI_TEXT.calls} ${times(calls)}`;
export const kinds = (n: number) => `${n}개`;
export const amount = (n: number) => n.toLocaleString("en-US");
export const chars = (n: number) => `${amount(n)}자`;
/** 단위 바꿈(설정값이 아니다): 밀리초 → 초, 비율 → 퍼센트. */
const MS_PER_SECOND = 1000;
const PERCENT = 100;
export const seconds = (ms: number) => `${(ms / MS_PER_SECOND).toFixed(1)}초`;
export const percent = (ratio: number) => `${Math.round(ratio * PERCENT)}%`;

/** 학습일('YYYY-MM-DD') → '12월 3일'. */
export function dayText(learningDay: string): string {
  const [, month, day] = learningDay.split("-").map(Number);
  return `${month}월 ${day}일`;
}

/** 순간 → '12월 3일 09:00'(그 시간대). */
export function instantText(at: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(at);
  const of = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "";
  return `${Number(of("month"))}월 ${Number(of("day"))}일 ${of("hour")}:${of("minute")}`;
}

/** 하루와 달을 세는 기준. */
export const countBasis = (dayStartHour: number) =>
  `한국 시간으로 하루는 새벽 ${dayStartHour}시, 한 달은 1일 0시에 시작합니다.`;
