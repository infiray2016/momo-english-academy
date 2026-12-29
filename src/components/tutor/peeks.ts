// 아이가 뜻을 편 것을 편 그때 서버에 알린다(POST /api/peek). 답에 닿는지와 답하기 전인지는 서버가 가르고, 여기서는 무엇을 언제 폈는지만 알린다.
import type { LivePeek, LivePeeks } from "@/core/tutor/reading/contract";
import type { LessonState } from "./lesson-state";

/** 서버가 받는 한도(live1-contract.ts 의 LivePeeks). 넘는 것이 하나라도 있으면 함께 보낸 것이 모두 거절될 수 있어 화면이 먼저 지킨다. */
const PEEKS_MAX = 50;
const TEXT_MAX = 40;
const isShort = ({ deskId, sentenceId, word = "" }: LivePeek) =>
  [deskId, sentenceId, word].every((text) => text.length <= TEXT_MAX);

/**
 * 뜻을 편 때: 화면이 알던 마지막 입력의 차례와, 보낸 입력의 답을 기다리는 중이었는지.
 * 서버에 닿지 않아 아이가 다시 낼 수 있게 된 입력은 기다리는 것이 아니다. 그때 편 뜻은 다시 낼 답보다 앞선다.
 */
export function peekTimeOf({
  view,
  sent,
  isSending,
}: Pick<LessonState, "view" | "sent" | "isSending">): Pick<
  LivePeek,
  "afterTurn" | "waiting"
> {
  const waitingFor = isSending && sent ? sent.turn : view?.pending?.turn;
  return waitingFor === undefined
    ? { afterTurn: view?.turn ?? 0 }
    : { afterTurn: waitingFor, waiting: true };
}

/**
 * 알리는 자리. 받지 못한 것은 메모리에만 들고 있다가 다음에 함께 보내고, 수업이 바뀌면 버린다.
 * send 는 서버가 받았는지를 돌려주고, 던지지 않는다.
 */
export function peekBoxOf(send: (body: LivePeeks) => Promise<boolean>) {
  let lessonId: string | null = null;
  let unsent: LivePeek[] = [];
  const enter = (id: string) => {
    if (id !== lessonId) unsent = [];
    lessonId = id;
  };
  /** 들고 있는 것을 보낸다. 입력을 늦추지 않으려면 돌려준 것을 기다리지 않는다. */
  const flush = async (id: string): Promise<void> => {
    enter(id);
    const batches: LivePeek[][] = [];
    while (unsent.length > 0) batches.push(unsent.splice(0, PEEKS_MAX));
    await Promise.all(
      batches.map(async (peeks) => {
        const isTaken = await send({ lessonId: id, peeks });
        if (!isTaken && id === lessonId) unsent.push(...peeks);
      }),
    );
  };
  /** 지금 편 것을 알린다. */
  const tell = (id: string, peeks: readonly LivePeek[]): Promise<void> => {
    enter(id);
    unsent.push(...peeks.filter(isShort));
    return flush(id);
  };
  return { tell, flush };
}
