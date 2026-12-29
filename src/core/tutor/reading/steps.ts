// 걸음에서 화면과 셈이 함께 읽는 것: 책상의 화면 꼴, 아이가 한 일, 내어 준 말, 물음의 글.
import type { KeepStep, LiveStep } from "./chain";
import type { LiveDesk, LiveGiven, LiveSay } from "./contract";
import { type Desk1, isViewOnly } from "./desk";
import { isMarked, isNewPaper } from "./input";
import { isEnAsk, packNow, shelfNow } from "./pack";
import { isMainStory } from "./spots";
import type { SayLine } from "./stage-schema";
import type { Stage1 } from "./turn-schema";

/** 아이가 보는 쪽지의 글(물음과 할 일). */
function slipOf(stage: Stage1): string {
  const parts =
    stage.kind === "write"
      ? [stage.write.promptKo, stage.taskKo]
      : [
          stage.find?.questionKo ??
            stage.choose?.stemKo ??
            stage.compare?.askKo ??
            stage.speak?.questionEn,
          stage.taskKo,
        ];
  return parts.filter(Boolean).join(" / ") || "(없음)";
}

// ── 지나온 걸음 ──

/** isShown 은 그 활동의 답이 선생님의 말에 이미 보였는가(keepOf 의 shownAt 에서 읽는다), canPass 는 답 없이 넘길 수 있는가(canPassOn)다. */
export const liveDeskOf = (
  desk: Desk1,
  isShown: boolean,
  canPass: boolean = isViewOnly(desk.stage),
): LiveDesk => ({
  ...desk,
  isMarked: isMarked(desk),
  isViewOnly: isViewOnly(desk.stage),
  canPass,
  answerShown: isShown,
  ...(isNewPaper(desk.id) ? { isNewStory: true } : {}),
});

/** 아이가 한 일의 내용. 답의 글은 화면이 보낸 것이 아니라 앱이 책상에서 읽은 것이다. */
export function givenOf({
  input,
  event,
}: Pick<LiveStep, "input" | "event">): LiveGiven {
  switch (input.kind) {
    case "answer": {
      const text = event.act.type === "answer" ? event.act.text : input.text;
      return { kind: "answer", answer: input.answer, text };
    }
    case "seen":
      return { kind: "seen", words: input.words };
    case "stuck":
      return { kind: "stuck" };
    case "talk": {
      const { text, isOffer, cardKo } = input;
      return {
        kind: "talk",
        text,
        ...(isOffer ? { isOffer } : {}),
        ...(cardKo === undefined ? {} : { cardKo }),
      };
    }
    case "write":
      return { kind: "write", text: input.text };
    case "practice":
      return { kind: "practice", from: input.from };
  }
}

/**
 * 선생님의 응답이 책상을 새로 놓았는가. 다른 활동이 놓였거나, 아이가 한 활동이 안 한 것으로 돌아왔으면 새로 놓은 것이다.
 * 하지 않은 책상에 같은 활동을 다시 놓은 것은 가를 수 없지만, 그때는 가르지 않아도 지나온 종이가 같다.
 */
export const isPutAfter = ({
  desk,
  event,
  deskAfter,
}: Pick<LiveStep, "desk" | "event" | "deskAfter">) =>
  deskAfter.id !== desk.id || ((desk.done || event.did) && !deskAfter.done);

/** 이 걸음들 뒤의 책상이 놓인 차례. 수업을 열 때 놓인 책상이면 0. */
export const deskPutAtOf = (
  steps: readonly Pick<LiveStep, "turn" | "desk" | "event" | "deskAfter">[],
): number => steps.reduce((at, step) => (isPutAfter(step) ? step.turn : at), 0);

// ── 선생님이 내어 준 말과, 누를 때의 듣기 상태 ──

/** 이 걸음들 뒤의 아이의 차례에 눌러 보낼 수 있는 말. 응답 없이 닫힌 걸음 뒤와 이 칸이 없던 때의 기록이면 빈 목록이다. */
export const offersAfter = (
  steps: readonly Pick<KeepStep, "output">[],
): string[] => [...(steps.at(-1)?.output?.offers ?? [])];

/** 내어 준 말을 말풍선의 말과 같은 꼴로. 선생님이 쓴 글이고 말풍선과 같은 때에 보인다. */
export const offerLines = (offers: readonly string[]): SayLine[] =>
  offers.map((ko) => ({ ko, en: null }));

/** 이 차례에 아이에게 보인 선생님의 말 모두: 말풍선의 말과 내어 준 말. 답이 보였는지와 쓴 글의 견줌에 쓴다. */
export const allSaidIn = ({
  say,
  output,
}: Pick<KeepStep, "say" | "output">): SayLine[] => [
  ...say,
  ...offerLines(output?.offers ?? []),
];

/** 선생님이 적은 말의 줄 수. 말과 영어 문장을 함께 적은 줄도 한 줄이다(화면에서는 두 줄로 보인다). 아이에게 보이지 않는 빈 줄은 세지 않고, 적은 줄이 남지 않은 지난 기록이면 화면의 줄을 센다. */
const lineCountOf = ({
  output,
  live,
}: Pick<LiveStep, "output" | "live">): number =>
  output?.lines?.filter((l) => `${l.talkKo}${l.en}`.trim() !== "").length ??
  // 손으로 적은 옛 걸음에는 말의 칸이 없다
  live?.length ??
  0;

/** 이 걸음들 뒤에 화면에 남아 있는 선생님의 말의 줄 수. 응답 없는 걸음은 앞의 말을 바꾸지 않는다. 준비된 첫 말은 적힌 줄이 그대로 화면의 줄이다. */
export function lineCountAfter(
  steps: readonly Pick<LiveStep, "noReply" | "live" | "output">[],
  opening: readonly LiveSay[],
): number {
  const last = steps.findLast((s) => s.noReply === null);
  return last ? lineCountOf(last) : opening.length;
}

// ── 끝 종이 ──

/**
 * 그 활동의 쪽지에 보인 말. 종이에 앞 물음이 함께 보이는 활동(m4)은 그 물음을 앞에 붙여, 무엇의 답을 찾는지 알 수 있게 한다. 물음도 할 일도 없는 글은 거기 적힌 글이고, 쪽지는 예문의 영어(없으면 쪽지의 줄)다.
 * 새 영어 문장을 보고 고르는 활동은 그 문장(빈칸이 있으면 빈칸 그대로)을 뒤에 붙여, 물음만 보고도 어느 문장인지 알 수 있게 한다.
 * 글을 읽기만 하는 활동은 쪽지의 안내(누르면 뜻이 나와요 같은 것)가 아니라 무엇을 읽었는지를 적는다.
 */
export function askOf({ id, stage }: Desk1): string {
  const asked = packNow().askedKo[id];
  if (asked !== undefined) return `${asked} ${slipOf(stage)}`;
  if (stage.kind === "story" && stage.story?.title) {
    const name = packNow().asksInEn ? shelfNow().get(id)?.nameKo : undefined;
    return `${name ?? "이야기 읽기"}: ${stage.story.title}`;
  }
  // 영어로 묻는 고르기는 물음이 영어 칸에 있다
  const slip =
    stage.kind === "choose" && isEnAsk(stage)
      ? (stage.choose?.stemEn ?? "")
      : slipOf(stage);
  const seen = seenEnOf(stage);
  if (slip !== "(없음)")
    return seen === null || slip.includes(seen) ? slip : `${slip} / ${seen}`;
  if (stage.kind === "note") {
    const examples = stage.note?.examples.map((e) => e.en).filter(Boolean);
    return examples?.join(" / ") || (stage.note?.linesKo ?? []).join(" ");
  }
  return stage.kind === "write" ? "" : (stage.story?.title ?? "");
}

/** 고르기의 물음과 함께 보이는 영어: 물음 문장이나, 오늘 글이 아닌 새 글. 새 글이 여러 문장이면 제목을 쓴다. */
function seenEnOf(stage: Desk1["stage"]): string | null {
  if (stage.kind !== "choose") return null;
  if (stage.choose?.stemEn && !isEnAsk(stage)) return stage.choose.stemEn;
  if (!stage.story || isMainStory(stage.story)) return null;
  const { title, sentences } = stage.story;
  const [only, ...rest] = sentences;
  return (only && rest.length === 0 ? only.en : title) || null;
}
