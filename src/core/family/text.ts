// 가족 화면의 글과 보낼 글의 틀(다른 가족 spec 설계 2 · 5 · 8 · 우려 6, 그림 1 ~ 5 · 10 · 11, 13절 C366).
// 부모 화면의 글은 이름표와 짧은 안내만, 아이 화면과 보낼 글은 해요체로 쓴다. '(제안)'은 그림에 없어 보고에 올린 문구다.
// 코드 넣기 · PIN · 아이 이름 화면의 글은 이미 있는 것을 그대로 쓰므로 여기 두지 않는다. 안내와 동의의 글은 consent.ts 에 있다.
import { type FamilyCode, formatFamilyCode } from "@/core/family/code";
import type { FamilyState } from "@/core/family/state";
import { DOOR_TEXT } from "@/core/parent/text/door";
import { instantText } from "@/core/parent/text/usage-ai";

export const FAMILY_STATE_NAME: Record<FamilyState, string> = {
  active: "쓰는 중",
  invited: "초대함",
  /** (제안) */
  invite_expired: "기한 지남",
  paused: "멈춤",
};

/** 요청자의 집에만 보이는 '가족' 탭(그림 1 ~ 5). */
export const FAMILY_TEXT = {
  title: "가족",
  home: "우리 집",
  // 목록
  monthAll: "이번 달 모든 집",
  usingHomes: "쓰는 집",
  open: "열기",
  // 초대하기
  invite: "초대하기",
  label: "알아볼 이름",
  labelNote: "우리 집에서만 보이는 이름 · 실제 이름 대신 별명을 권함",
  cancel: "취소",
  makeInvite: "초대 만들기",
  /** (제안) */
  labelEmpty: "알아볼 이름을 입력",
  /** family.invites_open 이 거짓인 때(제안) */
  invitesClosed: "지금은 초대를 만들 수 없음",
  // 보낼 글
  codeOnce: "코드는 지금만 보임",
  copy: "글 복사",
  copied: "복사함",
  /** (제안) */
  copyFailed: "복사하지 못함 · 글을 길게 눌러 복사",
  revokeInvite: "초대 거두기",
  revokeNote: "보낸 코드로 들어올 수 없음",
  revoke: "거두기",
  // 시작 전인 집
  newCode: "새 코드 만들기",
  newCodeInviteNote: "코드를 잊었거나 기한이 지났을 때 · 앞 코드는 못 씀",
  back: "뒤로",
  // 쓰는 집
  monthCost: "이번 달 비용",
  monthLessons: "이번 달 끝낸 수업",
  lastUsed: "마지막 쓴 날",
  consent: "보호자 동의",
  copyConfirm: "확인 문자 글 복사",
  code: "가족 코드",
  newCodeNote: "새로 만들면 그 집의 모든 기기에서 새 코드를 넣어야 열림",
  recovery: "부모 PIN 을 잊었을 때",
  recoveryNote: (hours: number) => `${hours}시간 동안 한 번 쓰는 복구 코드`,
  makeRecovery: "복구 코드 만들기",
  pause: "멈추기",
  pauseNote: "기록은 그대로 두고 앱만 열리지 않음",
  resume: "다시 열기",
  resumeNote: "멈추기 전의 기록 그대로 이어짐",
  erase: "기록 모두 지우기",
  eraseNote: "되돌릴 수 없음",
  eraseGo: "지우기",
  /** 지우기 둘째 확인(제안). 요청자는 별명을 넣어야 한다(spec 설계 6). */
  eraseLabel: "알아볼 이름을 그대로 입력",
  eraseMismatch: "알아볼 이름과 다름",
  eraseSure: "모두 지우기",
  /** (제안) */
  failed: "처리하지 못함 · 잠시 뒤 다시 시도",
} as const;

/** 모든 집의 설정 탭에 있는 '우리 가족' 칸(그림 10). 우리 집에는 지우기가 없다. */
export const FAMILY_SELF_TEXT = {
  title: "우리 가족",
  code: FAMILY_TEXT.code,
  codeNote: "새로 만들면 다른 기기에서는 새 코드를 넣어야 열림",
  newCode: FAMILY_TEXT.newCode,
  codeOnce: FAMILY_TEXT.codeOnce,
  consent: "아이의 기록을 다루는 방법",
  view: "보기",
  erase: FAMILY_TEXT.erase,
  eraseNote: "아이 기록과 이 가족을 모두 지움 · 되돌릴 수 없음",
  eraseGo: FAMILY_TEXT.eraseGo,
  eraseSure: FAMILY_TEXT.eraseSure,
  /** AI 가 쉴 때 초대받은 집에 계정 안내 대신 보이는 글(spec 우려 6). */
  aiRest: "앱을 돌보는 사람이 확인하고 있어요",
} as const;

/** 멈춘 집의 화면(그림 11). */
export const PAUSED_TEXT = {
  title: "지금은 모모를 쓸 수 없어요",
  note: "부모님께 알려 주세요. 공부한 기록은 그대로 있어요",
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
  lastUsedAt,
  inviteExpiresAt,
  timeZone,
}: {
  state: FamilyState;
  children: number;
  lastUsedAt: Date | null;
  inviteExpiresAt: Date | null;
  timeZone: string;
}): string {
  if (state === "invited" || state === "invite_expired") {
    if (!inviteExpiresAt) return FAMILY_STATE_NAME.invite_expired;
    const until = inviteUntilText(inviteExpiresAt, timeZone);
    return state === "invited" ? `${until} 시작` : `${until}였음`;
  }
  const last = lastUsedAt
    ? `마지막 ${monthDayText(lastUsedAt, timeZone)}`
    : "쓴 날 없음";
  return `아이 ${children}명 · ${last}`;
}

// ── 보낼 글 ── 문단 사이는 한 줄을 띄운다. 주소에는 코드를 넣지 않는다.

const paragraphs = (...parts: string[]) => parts.join("\n\n");
const KEEP_CODE = "코드는 다른 집에 알려 주지 마세요.";
const INTRO = "모모 잉글리시 아카데미";

/** 초대하며 보낼 글(그림 3). */
export function inviteMessage({
  address,
  code,
  expiresAt,
  timeZone,
}: {
  /** 앱의 주소. */
  address: string;
  code: FamilyCode;
  expiresAt: Date;
  timeZone: string;
}): string {
  return paragraphs(
    `${INTRO}에 초대해요.`,
    `1. 아이가 쓸 아이패드의 Safari 에서 이 주소를 열어 주세요.\n${address}`,
    `2. 가족 코드를 넣어 주세요.\n${formatFamilyCode(code)}`,
    `${inviteUntilText(expiresAt, timeZone)} 시작해 주세요. ${KEEP_CODE}`,
  );
}

/** 이미 쓰는 집에 새 코드를 만들어 준 때 보낼 글(제안). */
export function newCodeMessage({
  address,
  code,
}: {
  address: string;
  code: FamilyCode;
}): string {
  return paragraphs(
    `${INTRO}의 가족 코드가 바뀌었어요. 앞 코드는 쓸 수 없어요.`,
    `1. 쓰던 기기에서 이 주소를 열어 주세요.\n${address}`,
    `2. 새 가족 코드를 넣어 주세요.\n${formatFamilyCode(code)}`,
    `공부한 기록은 그대로 있어요. ${KEEP_CODE}`,
  );
}

/** PIN 을 잊은 부모에게 보낼 글(제안). */
export function recoveryMessage({
  code,
  expiresAt,
  timeZone,
}: {
  code: FamilyCode;
  expiresAt: Date;
  timeZone: string;
}): string {
  return paragraphs(
    `${INTRO}의 부모 PIN 을 다시 정하는 코드예요.`,
    `1. 부모 화면에서 '${DOOR_TEXT.forgot}'를 눌러 주세요.`,
    `2. ${DOOR_TEXT.recoveryCode}를 넣고 새 PIN 을 정해 주세요.\n${formatFamilyCode(code)}`,
    `${instantText(expiresAt, timeZone)}까지 한 번만 쓸 수 있어요. 아이에게는 알려 주지 마세요.`,
  );
}
