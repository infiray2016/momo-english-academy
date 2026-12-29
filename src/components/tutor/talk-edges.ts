// 가로 화면의 말풍선은 안에서 굴린다. 말이 자리보다 길어 잘린 쪽에 말이 더 있다고 알린다(글은 passage.css).
// 세로와 휴대폰의 좁은 띠에는 '앞의 말도 보기'가 있어 두지 않는다.
import { type RefObject, useEffect } from "react";
import { useSpeech } from "./voice/speech";
import { sayKeyOf } from "./voice/teacher-voice";

/** 말풍선의 위아래에 있는 빈 자리(px). 이만큼만 밀린 것은 글이 가려진 것이 아니다. */
const REST = 22;
/** 안 보이는 말이 있는 쪽. */
export const edgesOf = ({
  scrollTop,
  scrollHeight,
  clientHeight,
}: Pick<Element, "scrollTop" | "scrollHeight" | "clientHeight">) => ({
  above: scrollTop > REST,
  below: scrollHeight - clientHeight - scrollTop > REST,
});

/** 선생님의 말(차례 no)을 소리로 읽는 동안에는 말풍선이 읽는 줄을 따라가므로 알리지 않는다. */
export function useTalkEdges(
  root: RefObject<HTMLElement | null>,
  {
    no,
    isOn,
  }: {
    no: number;
    /** 말풍선 안에서 굴리는 배치인가. 앱이 글을 한 문장씩 가르치는 동안에도 말하는 줄을 따라가므로 거짓이다. */
    isOn: boolean;
  },
) {
  const { playing } = useSpeech();
  const isReading = playing !== null && playing === sayKeyOf(no);
  // 말이 한 줄씩 더해질 때마다 다시 재야 해서, 그릴 때마다 돈다. 새 줄로 굴린 뒤의 자리를 재게 useFollowReading 의 뒤에 부른다
  useEffect(() => {
    const talk = root.current?.querySelector(".talk");
    if (!talk) return;
    const mark = () => {
      const { above, below } = edgesOf(talk);
      talk.toggleAttribute("data-above", isOn && !isReading && above);
      talk.toggleAttribute("data-below", isOn && !isReading && below);
    };
    mark();
    const watch = new ResizeObserver(mark);
    for (const node of [talk, ...talk.children]) watch.observe(node);
    talk.addEventListener("scroll", mark, { passive: true });
    return () => {
      watch.disconnect();
      talk.removeEventListener("scroll", mark);
    };
  });
}
