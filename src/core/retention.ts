// 보관 기간이 지난 원문을 고르는 규칙(정본 5.1 개인정보 목록, 설정 data.text_retention_months). DB · 시계가 없다.
// 지운 글은 되돌릴 수 없으므로 값이 이상하면 기간을 짐작하지 않는다. 규격에 맞지 않으면 부르는 쪽이 아무것도 지우지 않는다.
import { z } from "zod";
import type { AttemptKind } from "@/core/session/attempt";

/** 보관 기간으로 받는 가장 짧은 값과 가장 긴 값(개월, 안전 값). 12 를 1 로 잘못 적은 것 같은 실수에 기록이 사라지지 않게 한다. */
export const RETENTION_MONTHS_MIN = 6;
export const RETENTION_MONTHS_MAX = 1200;
export const RetentionMonthsSchema = z
  .int()
  .min(RETENTION_MONTHS_MIN)
  .max(RETENTION_MONTHS_MAX);

/** 이 시각보다 앞선 글을 지운다. 그 달에 같은 날이 없으면 그 달의 마지막 날이다(넘겨 세면 기간보다 일찍 지운다). */
export function retentionCutoff(now: Date, months: number): Date {
  const cutoff = new Date(now);
  cutoff.setUTCMonth(cutoff.getUTCMonth() - months);
  if (cutoff.getUTCDate() !== now.getUTCDate()) cutoff.setUTCDate(0);
  return cutoff;
}

/**
 * 아이의 글도 답도 없는 시도(넘겨 본 활동과 앱이 보여 준 낱말). 지우지 않는다: 미리보기의 낱말은 '만난 단어'의 출처라 비우면 아이가 배운 낱말을
 * 처음 보는 것으로 다시 센다. 여기에 없는 갈래와 모르는 꼴은 모두 지운다.
 */
export const KEPT_ATTEMPT_KINDS = [
  "today",
  "model",
  "preview",
  "reading-passage",
  "writing-task",
  "feedback-praise",
  "feedback-correction",
  "model-answer",
] as const satisfies readonly AttemptKind[];
