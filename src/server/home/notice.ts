import "server-only";
// 홈에서 한 번 보이는 안내의 자리(부모 화면 1차 plan). 묶음 0 은 이름과 꼴만 두고, 몸통은 묶음 라가 채운다(단계가 바뀐 뒤 안내 둘).

export type HomeNoticeView = { text: string };

/** 아직 보지 않은 안내 하나. 없으면 null. */
export async function readHomeNotice(
  _profileId: string,
): Promise<HomeNoticeView | null> {
  return null;
}
