// 가족 줄과 지금 시각으로 하는 판정(다른 가족 spec 설계 2 · 3 · 10, 13절 C366). DB · 시계를 가져오지 않는다. 기한은 그 순간이 되면 지난 것이다.
import type { FamilyPass } from "@/core/family/token";

/** 가족 줄에 적는 상태: 초대함 · 쓰는 중 · 멈춤. */
export type FamilyStatus = "invited" | "active" | "paused";
/** 화면과 접근 확인이 쓰는 상태. 기한이 지난 초대를 가른다. */
export type FamilyState = FamilyStatus | "invite_expired";

export type FamilyRow = {
  status: FamilyStatus;
  /** 초대 기한. 시작한 가족에는 뜻이 없다. */
  inviteExpiresAt: Date | null;
};
export type FamilyRecovery = {
  recoveryLookup: string | null;
  recoveryExpiresAt: Date | null;
};

const MS_PER_HOUR = 60 * 60 * 1000;

const isBefore = (now: Date, end: Date | null) =>
  end !== null && now.getTime() < end.getTime();

/** 가족의 상태. 기한이 적히지 않은 초대는 지난 것으로 본다(닫힌 쪽). */
export function familyStateOf(row: FamilyRow, now: Date): FamilyState {
  if (row.status !== "invited") return row.status;
  return isBefore(now, row.inviteExpiresAt) ? "invited" : "invite_expired";
}

/** 쿠키가 지금 코드로 받은 것인가. 새 코드를 만들면 세대가 늘어 앞 쿠키가 모두 맞지 않는다. */
export const isCurrentGeneration = (
  pass: Pick<FamilyPass, "generation">,
  family: { codeGeneration: number },
) => pass.generation === family.codeGeneration;

/** 복구 코드가 있고 기한 안인가. 쓴 코드는 저장하는 쪽이 두 칸을 비운다(한 번만). */
export const isRecoveryOpen = (
  { recoveryLookup, recoveryExpiresAt }: FamilyRecovery,
  now: Date,
) => Boolean(recoveryLookup) && isBefore(now, recoveryExpiresAt);

/** 복구 코드의 기한. hours 는 family.recovery_hours. */
export const recoveryExpiryOf = (now: Date, hours: number) =>
  new Date(now.getTime() + hours * MS_PER_HOUR);

/** 그 순간 그 시간대의 벽시계를 UTC 로 읽은 ms. */
function wallClockMs(at: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    hourCycle: "h23",
  }).formatToParts(at);
  const of = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value);
  return Date.UTC(
    of("year"),
    of("month") - 1,
    of("day"),
    of("hour"),
    of("minute"),
  );
}

/**
 * 초대 기한: 오늘부터 days(family.invite_days)일 뒤 날이 끝나는 순간. 보낼 글에 '1월 12일까지'라고 적으므로 그날 밤까지 열려야 한다.
 * 날은 학습일이 아니라 그 시간대의 달력 날이다.
 */
export function inviteExpiryOf(
  now: Date,
  days: number,
  timeZone: string,
): Date {
  const wall = new Date(wallClockMs(now, timeZone));
  const midnight = Date.UTC(
    wall.getUTCFullYear(),
    wall.getUTCMonth(),
    wall.getUTCDate() + days + 1,
  );
  const offset = wallClockMs(new Date(midnight), timeZone) - midnight;
  return new Date(midnight - offset);
}
