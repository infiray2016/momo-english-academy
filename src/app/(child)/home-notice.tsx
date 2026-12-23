// 홈에서 한 번 보이는 안내의 자리(부모 화면 1차 묶음 0). 지금은 안내가 없어 아무것도 그리지 않고, 그림과 '한 번'은 묶음 라가 채운다.
import { readHomeNotice } from "@/server/home/notice";

export async function HomeNotice({ profileId }: { profileId: string }) {
  const notice = await readHomeNotice(profileId);
  return notice ? <p>{notice.text}</p> : null;
}
