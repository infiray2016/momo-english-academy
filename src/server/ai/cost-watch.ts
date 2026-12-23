import "server-only";
// 비용 알림 판정의 자리(정본 6.6 · AC-8e, 부모 화면 1차 plan). 묶음 0 은 이름만 두고, 몸통은 묶음 가가 채운다.

/** 하루 · 달 비용과 호출 수가 알림 기준을 넘었으면 부모 알림을 남긴다. */
export async function raiseCostAlertsIfDue(): Promise<void> {}
