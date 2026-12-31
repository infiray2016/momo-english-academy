import "server-only";
// 주간 평가의 자리(부모 화면 1차 plan '접점'). 묶음 0 은 부르는 이름과 꼴만 두고, 몸통은 묶음 아가 채운다.
import type { Tx } from "@/server/db";

/** 끝난 주의 주간 평가가 없으면 만든다. 들어올 때 일(runEntryWork)이 응답 뒤에 부르므로 쿠키를 읽지 않고 이 집의 아이만 본다. */
export async function createWeeklyReviewIfDue(_: {
  familyId: string;
}): Promise<void> {}

/** 그 대화를 인용한 주간 평가 항목을 지운다. 대화 지우기와 같은 거래 안에서 부른다. */
export async function eraseReviewItems(
  _tx: Tx,
  _sessionId: string,
): Promise<void> {}
