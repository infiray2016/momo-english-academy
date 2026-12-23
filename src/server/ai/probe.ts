import "server-only";
// 'AI 쉬는 중'을 푸는 확인 호출의 자리(정본 8절, 부모 화면 1차 plan). 묶음 0 은 이름만 두고, 몸통은 묶음 가가 채운다.

/** 다음 확인 시각이 지났으면 확인 호출 하나를 보내고 상태를 고친다. */
export async function probeAiIfDue(): Promise<void> {}
