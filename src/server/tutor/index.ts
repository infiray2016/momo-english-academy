import "server-only";

// AI 읽기 수업의 끝점이 쓰는 것(src/app/api/tutor). 수업을 만들고 닫는 자리(수업 시작 · 24시간 닫기 · 단계 바꾸기)는 ./lesson-row 를 바로 쓴다.
import { slimOf } from "@/core/tutor/reading/wire";
import type { AccessFamily } from "@/server/access/family";
import { now } from "@/server/clock";
import { getDb } from "@/server/db";
import type { TutorDeps } from "./lesson";
import { tutorKit } from "./source";

export { answerMove, answerOpen, answerPeek, answerTurn } from "./http";
/** family 는 끝점의 requireAccess() 가 돌려준 가족이다. */
export const tutorDeps = (family: AccessFamily): TutorDeps => ({
  db: getDb(),
  family,
  now,
  kit: tutorKit,
  slimOf,
});
