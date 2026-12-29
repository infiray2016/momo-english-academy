// 홈에서 한 번 보이는 안내(부모 화면 1차 묶음 라 — 정본 3.2 끝 문단 · AC-12b). 바뀐 영역의 색 쪽지에 한 문장만 보인다. 응답을 보낸 뒤에 본 것으로
// 적어서, 홈을 다시 열면 보이지 않는다. 시각은 읽기 전에 정한다. 그 사이에 단계가 또 바뀌면 다음에 홈을 열 때 그 안내가 보인다.
import { after } from "next/server";
import { PostIt } from "@/components/board/board";
import { now } from "@/server/clock";
import { markHomeNotice, readHomeNotice } from "@/server/home/notice";

export async function HomeNotice({ profileId }: { profileId: string }) {
  const at = now();
  const notice = await readHomeNotice(profileId);
  if (!notice) return null;
  after(() => markHomeNotice(profileId, notice, { at }));
  return (
    <div data-home-notice={notice.area} className="flex">
      <PostIt tone={notice.area} tilt="slight" className="p-5 pt-8">
        <p className="font-heading text-2xl">{notice.text}</p>
      </PostIt>
    </div>
  );
}
