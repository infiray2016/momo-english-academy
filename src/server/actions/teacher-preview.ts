"use server";
// 관찰 쪽(/dev/teacher-probe — 프리뷰 배포만) 서버 액션(선생님 화면 plan 값 6 · 16, 컨트롤러 덧 2026-10-23 '단원 바로 가기',
// AI 음성 plan 묶음 바-1 '호칭 칸').
// 모든 함수의 첫 문장은 requireAccess() 다(P3b 훑기 시험). 운영 빌드에는 이 파일을 가져오는 쪽이 없고(관찰 쪽만 가져옴), 몸
// (src/server/preview)이 운영 배포(VERCEL_ENV=production)면 아무것도 쓰지 않는다 — 깊이 방어. 요청자의 집에서만 열린다(다른 집이면 404, 13절 C366).
import { requireAccess } from "@/server/access/guard";
import { now } from "@/server/clock";
import { requireHomeFamily } from "@/server/family/admin";
import {
  clearTeacherForPreviewFor,
  type JumpUnitOutcome,
  jumpUnitForPreviewFor,
  type NicknameOutcome,
  saveNicknameForPreviewFor,
} from "@/server/preview";

/** 이 프로필의 선생님 지우기 — 다음 회화에서 다시 고른다. */
export async function clearTeacherForPreview(): Promise<{ ok: boolean }> {
  await requireAccess();
  await requireHomeFamily();
  return clearTeacherForPreviewFor();
}

/** 단원 바로 가기 — 영역 하나의 지금 단원을 고른 단계 · 단원으로(newRound 면 새 회차). 입력 검사는 몸(서버)이 한다. */
export async function jumpUnitForPreview(
  input: unknown,
): Promise<JumpUnitOutcome> {
  await requireAccess();
  await requireHomeFamily();
  return jumpUnitForPreviewFor(input, { now });
}

/** 호칭 칸 — 닉네임 넣기 · 고치기 · 비우기(빈 글이면 비움). 거부 검사는 몸(서버)이 한다. 다음에 여는 수업부터 호칭이 바뀐다. */
export async function saveNicknameForPreview(
  input: unknown,
): Promise<NicknameOutcome> {
  await requireAccess();
  await requireHomeFamily();
  return saveNicknameForPreviewFor(input);
}
