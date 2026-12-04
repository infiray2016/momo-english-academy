"use server";
// 첫 실행 서버 액션(4절 첫 실행 행, plan-p10a 파일별 값 8). 모든 함수의 첫 문장은 requireAccess() 다(P3b 훑기 시험).
// 입력은 화면에서 온 그대로 받아 서버에서 다시 본다(src/server/profile 의 Zod · 규칙). PIN · 이름을 로그에 내지 않는다.
// 이름 화면의 영어 이름 · 닉네임 확인은 화면이 거부 검사 순수 함수(name-check)로 하고 저장이 같은 함수로 다시 본다 — 이름 화면 단계의
// vocab 확인 액션(checkEnglishName)은 수업 낱말 거부를 걷으며 없앴다(AI 음성 spec 설계 6 · C237).
import { requireAccess } from "@/server/access/guard";
import { type FirstRunOutcome, saveFirstRun } from "@/server/profile";

/** 첫 실행 마지막 한 번 저장. */
export async function completeFirstRun(
  input: unknown,
): Promise<FirstRunOutcome> {
  await requireAccess();
  return saveFirstRun(input);
}
