// 가족 화면의 글과 보낼 글의 틀(다른 가족 spec 설계 2 · 5 · 8 · 우려 6, 그림 1 ~ 5 · 10 · 11, 13절 C366).
// 부모 화면의 글은 이름표와 짧은 안내만, 아이 화면과 보낼 글은 해요체로 쓴다. '(제안)'은 그림에 없어 보고에 올린 문구다.
// 코드 넣기 · PIN · 아이 이름 화면의 글은 이미 있는 것을 그대로 쓰므로 여기 두지 않는다. 안내와 동의의 글은 consent.ts 에 있다.
import { FAMILY_CODE_MIN_LENGTH, type FamilyCode } from "@/core/family/code";
import { FAMILY_LABEL_MAX } from "@/core/family/label";
import { inviteLink, pinResetLink } from "@/core/family/link";
import type { FamilyState } from "@/core/family/state";
import { dayText, instantText } from "@/core/parent/text/usage-ai";
import { josa } from "@/core/teacher/name";

export const FAMILY_STATE_NAME: Record<FamilyState, string> = {
  active: "쓰는 중",
  invited: "초대함",
  /** (제안) */
  invite_expired: "기한 지남",
  paused: "멈춤",
};

/** 요청자의 집에만 보이는 '가족' 탭(그림 1 ~ 5). 초대와 다시 들어오기는 링크로만 한다(C367 · C370). */
export const FAMILY_TEXT = {
  title: "가족",
  home: "우리 집",
  // 목록
  monthAll: "이번 달 모든 집",
  usingHomes: "쓰는 집",
  open: "열기",
  /** 지운 집들이 이번 달에 쓴 비용의 줄(제안). 이 줄까지 더해야 합과 같다. */
  erased: "지운 집",
  // 초대하기
  invite: "초대하기",
  label: "집 이름",
  labelNote: "받는 분에게도 보이는 이름 · 실제 이름 대신 별명을 권함",
  cancel: "취소",
  makeInvite: "초대 만들기",
  /** (제안) */
  labelInvalid: `집 이름을 ${FAMILY_LABEL_MAX}자 안으로 입력`,
  /** family.invites_open 이 거짓이거나 없는 때(제안) */
  invitesClosed: "초대는 아직 준비 중입니다",
  // 보낼 글
  linkOnce: "링크는 지금만 보임",
  copy: "글 복사",
  copied: "복사함",
  /** (제안) */
  copyFailed: "복사하지 못함 · 글을 길게 눌러 복사",
  newLink: "새 링크 만들기",
  revokeInvite: "초대 거두기",
  revokeNote: "보낸 링크로 들어올 수 없음",
  revoke: "거두기",
  /** 거두기 전의 확인(제안). */
  revokeWarn: "보낸 링크로는 들어올 수 없게 되고, 이 집은 목록에서 사라집니다.",
  // 시작 전인 집
  newLinkInviteNote:
    "링크를 잃었거나 기한이 지났을 때 · 먼저 보낸 링크는 못 씀",
  back: "뒤로",
  // 쓰는 집
  monthCost: "이번 달 비용",
  monthLessons: "이번 달 끝낸 수업",
  lastUsed: "마지막 쓴 날",
  neverUsed: "쓴 날 없음",
  consent: "보호자 동의",
  copyConfirm: "확인 문자 글 복사",
  entry: "코드를 잊었을 때",
  entryNote:
    "다시 들어오는 링크를 보냄 · 쓰던 코드는 못 쓰고 그 집의 모든 기기에서 링크를 열어야 함",
  /** 쓰는 집에 새 링크를 만들기 전의 확인(제안). */
  entryWarn:
    "지금 코드는 바로 쓸 수 없게 되고, 이 집은 새 링크를 열 때까지 앱을 쓸 수 없습니다.",
  makeSure: "만들기",
  pin: "부모 PIN 을 잊었을 때",
  pinNote: (hours: number) =>
    `${hours}시간 안에 한 번 쓰는 링크 · 그 집에서 쓰던 기기로만 열림`,
  makePinLink: "PIN 링크 만들기",
  change: "변경",
  save: "저장",
  changed: "변경됨",
  pause: "멈추기",
  pauseNote: "기록은 그대로 두고 앱만 열리지 않음",
  /** 멈추기 전의 확인(제안). */
  pauseWarn:
    "이 집의 모든 기기에서 앱이 바로 닫히고, 다시 열 때까지 쓸 수 없습니다.",
  resume: "다시 열기",
  resumeNote: "멈추기 전의 기록 그대로 이어짐",
  erase: "기록 모두 지우기",
  eraseNote: "아이 기록과 이 집을 모두 지움 · 되돌릴 수 없음",
  eraseGo: "지우기",
  /** 지우기 둘째 확인(제안). 요청자는 그 집의 이름을 넣어야 한다(spec 설계 6). */
  eraseLabel: "집 이름을 그대로 입력",
  eraseMismatch: "집 이름과 다름",
  eraseSure: "모두 지우기",
  /** 그사이 그 집이 시작하거나 멈춰 할 수 없게 된 때(제안) */
  stateChanged: "집의 상태가 바뀜 · 다시 확인 필요",
  /** (제안) */
  failed: "처리하지 못함 · 잠시 뒤 다시 시도",
} as const;

/** 모든 집의 설정 탭에 있는 '우리 가족' 칸(그림 10). 우리 집에는 지우기가 없다. */
export const FAMILY_SELF_TEXT = {
  title: "우리 가족",
  code: "가족 코드",
  codeNote: "새로 정하면 다른 기기에서는 새 코드를 넣어야 열림",
  consent: "아이의 기록을 다루는 방법",
  view: "보기",
  erase: FAMILY_TEXT.erase,
  eraseNote: "아이 기록과 이 가족을 모두 지움 · 되돌릴 수 없음",
  eraseGo: FAMILY_TEXT.eraseGo,
  cancel: FAMILY_TEXT.cancel,
  /** 첫 확인(제안): PIN 을 다시 넣는다. */
  erasePin: "부모 PIN",
  eraseNext: "다음",
  /** 둘째 확인(제안). */
  eraseWarn: "모두 지우겠습니까?",
  eraseGone:
    "모든 아이의 이름 · 수업 기록 · 쓴 글 · 대화 · 단계 · 별이 지워지고 다시 살릴 수 없습니다.",
  eraseAfter: "지우면 이 가족의 모든 기기에서 앱이 닫힙니다.",
  eraseSure: FAMILY_TEXT.eraseSure,
  eraseFailed: "지우지 못함 · 기록은 그대로 있음 · 잠시 뒤 다시 시도",
  /** 응답이 오지 않은 때. 서버에서는 이미 지워졌을 수 있다(제안). */
  eraseNoAnswer: "응답을 받지 못함 · 화면을 다시 열어 확인",
  /** AI 가 쉴 때 초대받은 집에 계정 안내 대신 보이는 글(spec 우려 6). */
  aiRest: "앱을 돌보는 사람이 확인하고 있어요",
} as const;

/** 멈춘 집의 화면(그림 11). */
export const PAUSED_TEXT = {
  title: "지금은 모모를 쓸 수 없어요",
  note: "부모님께 알려 주세요. 공부한 기록은 그대로 있어요",
  /** 부모가 할 일. */
  parentNote: "부모님은 초대한 분에게 물어봐 주세요",
} as const;

export const homesText = (n: number) => `${n}곳`;
export const messageTitle = (label: string) => `${label}에 보낼 글`;

/** 순간 → 그 시간대의 '12월 29일'. */
export function monthDayText(at: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    month: "numeric",
    day: "numeric",
  }).formatToParts(at);
  const of = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value);
  return `${of("month")}월 ${of("day")}일`;
}

/** 초대 기한 → '1월 12일까지'. 기한은 마지막 날이 끝나는 순간이라(state.ts inviteExpiryOf) 바로 앞 순간의 날짜를 적는다. */
export const inviteUntilText = (expiresAt: Date, timeZone: string) =>
  `${monthDayText(new Date(expiresAt.getTime() - 1), timeZone)}까지`;

export const agreedText = (agreedAt: Date, timeZone: string) =>
  `${monthDayText(agreedAt, timeZone)}에 동의함`;

/** 목록에서 집마다의 한 줄. */
export function familyInfoText({
  state,
  children,
  lastUsedDay,
  inviteExpiresAt,
  timeZone,
}: {
  state: FamilyState;
  children: number;
  /** 마지막으로 쓴 학습일('YYYY-MM-DD'). */
  lastUsedDay: string | null;
  inviteExpiresAt: Date | null;
  timeZone: string;
}): string {
  if (state === "invited" || state === "invite_expired") {
    if (!inviteExpiresAt) return FAMILY_STATE_NAME.invite_expired;
    const until = inviteUntilText(inviteExpiresAt, timeZone);
    return state === "invited" ? `${until} 시작` : `${until}였음`;
  }
  const last = lastUsedDay
    ? `마지막 ${dayText(lastUsedDay)}`
    : FAMILY_TEXT.neverUsed;
  return `아이 ${children}명 · ${last}`;
}

/** 자기 코드를 정할 때의 답(C371). 겹친 코드라고 알리지 않는다. */
export const OWN_CODE_MESSAGE = {
  invalid: `영문이나 숫자로 ${FAMILY_CODE_MIN_LENGTH}자 이상 넣어 주세요`,
  taken: "이 코드는 쓸 수 없어요. 다른 코드를 정해 주세요",
  locked: "잠시 뒤에 다시 넣어 주세요",
  unavailable: "지금은 바꿀 수 없어요. 잠시 뒤에 다시 해 주세요",
} as const;

// ── 보낼 글 ── 문단 사이는 한 줄을 띄운다. 코드를 따로 적지 않고 링크에만 담는다(C367).

const paragraphs = (...parts: string[]) => parts.join("\n\n");
const KEEP_LINK = "링크는 다른 집에 알려 주지 마세요.";
/** 앱 이름. 처음 시작 앞뒤의 화면 위 종이 띠와 보낼 글이 쓴다. */
export const APP_NAME = "모모 잉글리시 아카데미";

/** 초대하며 보낼 글(그림 3). */
export function inviteMessage({
  label,
  address,
  code,
  expiresAt,
  timeZone,
}: {
  /** 집 이름. 링크를 연 화면이 이 이름을 보이고 맞는지 묻는다. */
  label: string;
  /** 앱의 주소. */
  address: string;
  code: FamilyCode;
  expiresAt: Date;
  timeZone: string;
}): string {
  return paragraphs(
    `${APP_NAME}에 초대해요.`,
    `아이가 쓸 기기에서 이 링크를 열어 주세요.\n${inviteLink(address, code)}`,
    `'${label}'${josa(label, "이/가") === "이" ? "이라는" : "라는"} 이름이 보이면 '네'를 눌러 주세요.`,
    `${inviteUntilText(expiresAt, timeZone)} 시작해 주세요. ${KEEP_LINK}`,
  );
}

/** 코드를 잊은 집에 새 링크를 만들어 준 때 보낼 글(제안). */
export function newLinkMessage({
  address,
  code,
}: {
  address: string;
  code: FamilyCode;
}): string {
  return paragraphs(
    `${APP_NAME}에 다시 들어오는 링크예요. 쓰던 코드는 이제 쓸 수 없어요.`,
    `쓰던 기기에서 이 링크를 열어 주세요.\n${inviteLink(address, code)}`,
    `공부한 기록은 그대로 있어요. ${KEEP_LINK}`,
  );
}

/** PIN 과 복구 코드를 모두 잊은 부모에게 보낼 글(제안). */
export function recoveryMessage({
  address,
  code,
  expiresAt,
  timeZone,
}: {
  address: string;
  code: FamilyCode;
  expiresAt: Date;
  timeZone: string;
}): string {
  return paragraphs(
    `${APP_NAME}의 부모 PIN 을 다시 정하는 링크예요.`,
    `쓰던 기기에서 이 링크를 열고 새 PIN 을 정해 주세요.\n${pinResetLink(address, code)}`,
    `${instantText(expiresAt, timeZone)}까지 한 번만 쓸 수 있어요. 아이에게는 알려 주지 마세요.`,
  );
}
