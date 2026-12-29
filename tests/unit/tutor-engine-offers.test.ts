// 요청 28 의 서버 쪽 시험(13절 C325): 선생님이 내어 준 말, 누를 때의 듣기 상태, 꼭 하지 않아도 되는 쓰기 종이. 가짜 선생님으로만 돌고, 네트워크를 쓰지 않는다.
import { afterEach, describe, expect, it } from "vitest";
import { causesOf } from "@/core/tutor/reading/causes";
import type { LiveChain, LiveStep } from "@/core/tutor/reading/chain";
import type { LiveAct, LiveView } from "@/core/tutor/reading/contract";
import { OFFERS_MAX, offersOf } from "@/core/tutor/reading/live-schema";
import {
  COUNT_RULES,
  inBasePack,
  loadLiveSource,
} from "../fixtures/tutor/engine/base-pack";
import { liveWireOf } from "../fixtures/tutor/engine/fake-teacher";
import { STORY } from "../fixtures/tutor/engine/past-material";
import {
  at,
  type Body,
  closeAll,
  fitting,
  passing,
  readIn,
  type Served,
  serve,
  step,
} from "../fixtures/tutor/engine/testkit";

inBasePack();

afterEach(closeAll);
const EGG = STORY.sentences.find((s) => s.en === "He eats an egg, too.");
const { lexicon } = loadLiveSource();

type Wire = ReturnType<typeof liveWireOf>;
type Heard = NonNullable<LiveAct["heard"]>;
const put = (id: string) => liveWireOf({ useMaterial: id });
const stay = () => liveWireOf({});
const OFFERS = ["He 가 누구예요?", "다음 문장도 읽어 줘요."];
const offering = () => liveWireOf({ offers: OFFERS });

/** 차례마다 정해 둔 응답을 내는 수업. */
async function lessonOf(...replies: Wire[]) {
  const s = await serve({}, { answer: ({ step: no }) => replies[no - 1] });
  let view = await s.start();
  const go = async (act: LiveAct = fitting(view)) => {
    view = (await step(s, act)).after;
    return view;
  };
  return { s, go, view: () => view };
}
const talk = (view: LiveView, text = "왜요?"): LiveAct => ({
  kind: "talk",
  text,
  ...at(view),
});
const tap = (view: LiveView, text = OFFERS[0] ?? ""): LiveAct => ({
  kind: "talk",
  text,
  isOffer: true,
  ...at(view),
});
const stuck = (view: LiveView): LiveAct => ({ kind: "stuck", ...at(view) });
/** 가장 나중에 선생님에게 보낸 글. */
const told = ({ calls }: Served) =>
  (calls.at(-1)?.body as Body | undefined)?.messages.at(-1)?.content ?? "";
const chainOf = (s: Served, view: LiveView) =>
  JSON.parse(readIn(s, view, "chains/lesson.json")) as LiveChain;

describe("선생님이 내어 준 말", () => {
  it("아이의 차례에 가장 최근 응답의 것만 보이고, 여는 말과 다음 입력 뒤와 끝난 뒤에는 비어 있다", async () => {
    const s = await serve(
      {},
      { answer: ({ step: no }) => (no === 1 ? offering() : stay()) },
    );
    const opened = await s.start();
    expect(opened.offers).toEqual([]);
    const { now, after } = await step(s, passing(opened));
    expect(now).toMatchObject({ phase: "teacher", offers: [] });
    expect(after).toMatchObject({ phase: "child", offers: OFFERS });
    const next = await step(s, tap(after));
    expect(next.now.offers).toEqual([]);
    expect(next.after.offers).toEqual([]);

    const other = await lessonOf(offering());
    const child = await other.go();
    expect(child.offers).toEqual(OFFERS);
    expect(await other.s.end(child)).toMatchObject({
      phase: "closed",
      offers: [],
    });
  });

  it("응답을 받지 못한 동안과, 응답 없는 차례로 닫힌 뒤에도 비어 있다", async () => {
    const { s, go, view } = await lessonOf(offering());
    await go();
    await s.plan(view(), "failAll");
    const stalled = await go(tap(view()));
    expect(stalled).toMatchObject({ phase: "stalled", offers: [] });
    const skipped = await s.hold("skip", stalled);
    expect(skipped).toMatchObject({ phase: "child", offers: [] });
    expect((await s.post("/api/act", tap(skipped))).status).toBe(400);
  });

  it("되살린 수업에서도 같은 말이 보이고 눌러 보낼 수 있다", async () => {
    const { s, go } = await lessonOf(offering());
    await go();
    await s.close();
    const again = await serve({ root: s.root }, { answer: stay });
    const back = await again.state();
    expect(back).toMatchObject({ resumed: true, offers: OFFERS });
    expect((await step(again, tap(back))).after.offers).toEqual([]);
  });

  it("내어 준 말과 글자까지 같지 않으면 400 이고, 수업은 그대로다", async () => {
    const { s, go, view } = await lessonOf(offering(), stay());
    // 아직 내어 준 말이 없다
    expect((await s.post("/api/act", tap(view()))).status).toBe(400);
    await go();
    for (const text of ["He 가 누구예요", "다른 말"])
      expect((await s.post("/api/act", tap(view(), text))).status).toBe(400);
    expect(await s.state()).toMatchObject({
      phase: "child",
      turn: 1,
      offers: OFFERS,
    });
    // 자판으로 쓴 말은 견주지 않는다
    expect((await go(talk(view(), "다른 말"))).turn).toBe(2);
  });

  it("자판으로 쓴 말과 가려 남고, 그 밖에는 '질문하기'의 말과 같이 다룬다", async () => {
    const asked = liveWireOf({
      read: { signal: "question", guessKo: "", confidence: "mid" },
      offers: OFFERS,
    });
    const { s, go, view } = await lessonOf(offering(), asked, stay());
    const [text = ""] = OFFERS;
    await go();
    await go(tap(view()));
    const place =
      "선생님이 내어 준 말 가운데 하나를 누름. 지금 책상의 활동 m1(story)에 낸 답이 아니다";
    expect(told(s)).toContain(
      `[입력의 자리: ${place}] 아이가 이 말을 눌러 보냈다: "${text}"`,
    );
    expect(told(s)).not.toContain("'질문하기' 칸.");
    await go(talk(view(), text));
    expect(told(s)).toContain("[입력의 자리: '질문하기' 칸.");

    const { steps } = chainOf(s, view());
    expect(steps[1]).toMatchObject({
      place: "talk",
      placeKo: place,
      input: { isOffer: true },
      event: { did: false, act: { type: "asked", text } },
    });
    const given = { kind: "talk", text };
    expect(view().trail.map((t) => t.given)).toEqual([
      { kind: "seen", words: [] },
      { ...given, isOffer: true },
      given,
    ]);
    const { recap } = await s.end(view());
    expect(recap).toMatchObject({ offerTaps: 1, talks: [text, text] });
  });

  it("누르면 받지 못할 만큼 긴 말은 처음부터 내어 주지 않는다", async () => {
    const longest = "가".repeat(300);
    expect(offersOf([`${longest}가`, "하나", longest, "둘", "셋"])).toEqual([
      "하나",
      longest,
      "둘",
    ]);
    expect(OFFERS_MAX).toBe(3);
    // 가장 긴 말도 누르면 받는다
    const { go, view } = await lessonOf(
      liveWireOf({ offers: [`${longest}가`, longest] }),
      stay(),
    );
    await go();
    expect(view().offers).toEqual([longest]);
    expect((await go(tap(view(), longest))).turn).toBe(2);
  });

  it("답이 들어 있으면 말에 든 것과 같게, 도움 없이 맞힌 것으로 세지 않는다", async () => {
    const answer = "버스를 타고";
    const said = (lines: string[], offers: string[]) =>
      liveWireOf({
        useMaterial: "m2",
        lines: lines.map((talkKo) => ({ talkKo, en: "", meaningKo: "" })),
        offers,
      });
    const endOf = async (reply: Wire) => {
      const { s, go, view } = await lessonOf(reply, stay());
      await go();
      expect(view().desk).toMatchObject({
        id: "m2",
        answerShown: reply.offers.length > 0 || reply.say.length > 1,
      });
      await go();
      const { recap } = await s.end(view());
      return { item: recap?.items.at(-1), totals: recap?.totals };
    };
    const inSay = await endOf(said(["네.", answer], []));
    const inOffer = await endOf(said(["네."], [answer]));
    expect(inOffer.item).toMatchObject({
      deskId: "m2",
      outcome: "aided",
      answerShown: true,
      priorHelp: true,
    });
    expect(inOffer).toEqual(inSay);
    // 보기를 모두 부른 물음은 답을 알려 준 말이 아니다
    const asking = "걸어서, 버스를 타고, 자동차로 가운데 뭐예요?";
    const { s, go, view } = await lessonOf(said(["네."], [asking]), stay());
    await go();
    await go();
    expect((await s.end(view())).recap?.items.at(-1)).toMatchObject({
      outcome: "unaided",
      answerShown: false,
    });
  });

  it("활동이 다른 종이에 덮여 기다리는 동안 내어 준 말에 답이 보여도, 도움 없이 맞힌 것으로 세지 않는다", async () => {
    const cover = liveWireOf({ useMaterial: "m5", offers: ["버스를 타고?"] });
    const { s, go, view } = await lessonOf(put("m2"), cover, stay(), stay());
    await go();
    await go(talk(view()));
    expect(view().desk?.id).toBe("m5");
    await go(passing(view()));
    expect(view().desk?.id).toBe("m2");
    await go();
    const { recap } = await s.end(view());
    expect(recap?.items.find((i) => i.deskId === "m2")).toMatchObject({
      outcome: "aided",
      answerShown: true,
    });
  });

  it("쓴 글을 보인 글과 견줄 때 내어 준 말도 보인 글이다. 다음 입력 뒤에는 앞에서 보인 글이다", async () => {
    const text = "아침마다 버스를 타는 형 이야기예요";
    const offered = liveWireOf({ useMaterial: "m7", offers: [text] });
    const write = (view: LiveView): LiveAct => ({
      kind: "write",
      text,
      seconds: 1,
      ...at(view),
    });
    const seen = { turn: 1, from: "say", deskId: null, text };
    const now = await lessonOf(offered, stay());
    await now.go();
    await now.go(write(now.view()));
    const atOnce = (await now.s.end(now.view())).recap?.items.at(-1)?.written;
    expect(atOnce).toMatchObject({ match: "now", at: seen });

    const later = await lessonOf(offered, stay(), stay());
    await later.go();
    await later.go(talk(later.view()));
    await later.go(write(later.view()));
    const after = (await later.s.end(later.view())).recap?.items.at(-1);
    expect(after?.written).toMatchObject({ match: "earlier", at: seen });

    // 응답 없는 차례 뒤에는 말풍선의 말만 화면에 남는다
    const skipped = await lessonOf(offered, stay(), stay());
    await skipped.go();
    await skipped.s.plan(skipped.view(), "failAll");
    const stalled = await skipped.go(talk(skipped.view()));
    const back = await skipped.s.hold("skip", stalled);
    const end = await skipped.go(write(back));
    const last = (await skipped.s.end(end)).recap?.items.at(-1);
    expect(last?.written).toMatchObject({ match: "earlier", at: seen });
  });

  it("대본의 가르치는 차례가 말 둘을 내어 주고, 누르면 '질문하기'처럼 답한다", async () => {
    const s = await serve();
    const opened = await s.start();
    await s.plan(opened, "teach");
    const taught = (await step(s, passing(opened))).after;
    expect(taught.offers).toHaveLength(2);
    for (const text of taught.offers ?? []) expect(text).not.toBe("");
    const after = (await step(s, tap(taught, taught.offers?.[0]))).after;
    expect(after).toMatchObject({ phase: "child", offers: [] });
    expect(after.desk?.id).toBe("m1");
    // 대본의 흐름은 넘어가지 않았다
    expect((await step(s, passing(after))).after.desk?.id).toBe("m4");
  });
});

describe("누를 때의 듣기 상태", () => {
  const LINE = "- 네 지난 말: ";
  const ENDED: Heard = {
    parts: 5,
    played: 5,
    soundMs: 24_300,
    state: "ended",
  };
  const PLAYING: Heard = {
    parts: 6,
    played: 2,
    soundMs: 9100,
    state: "playing",
  };
  const EARLY: Heard = { ...PLAYING, played: 0, soundMs: null };
  const SILENT: Heard = { parts: 4, played: 0, soundMs: null, state: "silent" };
  const CUT: Heard = { parts: 6, played: 2, soundMs: 9100, state: "silent" };
  const FIRST_CUT: Heard = { ...CUT, played: 0, soundMs: 3200 };
  const threeLines = () =>
    liveWireOf({
      lines: [
        { talkKo: "가나 다", en: "", meaningKo: "" },
        { talkKo: "", en: "He eats an egg.", meaningKo: "달걀을 먹어요." },
        { talkKo: "라마.", en: "", meaningKo: "" },
      ],
    });

  it.each<[Heard, string]>([
    [ENDED, "3줄, 소리로 약 24초. 아이는 소리가 끝까지 난 뒤에 눌렀다."],
    [
      PLAYING,
      "3줄. 아이는 소리가 다 나기 전에 눌렀다(6토막 가운데 2토막까지 다 남, 누를 때까지 소리로 약 9초).",
    ],
    [EARLY, "3줄. 아이는 소리가 나기 전에 눌렀다."],
    [SILENT, "3줄. 소리가 나지 않아 화면에 글로만 보였다."],
    [
      CUT,
      "3줄. 소리는 6토막 가운데 2토막까지만 나고 끊겼다(약 9초). 나머지는 화면에 글로만 보였다.",
    ],
    [
      FIRST_CUT,
      "3줄. 소리는 첫 토막이 나다가 끊겼다(약 3초). 나머지는 화면에 글로만 보였다.",
    ],
  ])("사실과 차례별 기록에 한 줄로 적는다: %o", async (heard, text) => {
    const { s, go, view } = await lessonOf(threeLines(), stay());
    await go();
    await go({ ...passing(view()), heard });
    expect(told(s).split("\n")).toContain(`${LINE}${text}`);
    expect(chainOf(s, view()).steps[1]?.input.heard).toEqual(heard);
  });

  it("줄 수는 선생님이 적은 줄로 센다. 말과 영어 문장을 함께 적은 줄도 한 줄이고, 첫 말은 준비된 두 줄이다", async () => {
    const pair = {
      talkKo: "이 문장을 볼게요.",
      en: "He eats an egg.",
      meaningKo: "달걀을 먹어요.",
    };
    const blank = { talkKo: " ", en: "", meaningKo: "" };
    const { s, go, view } = await lessonOf(
      liveWireOf({ lines: [pair, blank, pair] }),
      stay(),
    );
    await go({ ...passing(view()), heard: ENDED });
    expect(told(s)).toContain(`${LINE}2줄, 소리로`);
    // 화면에는 말과 문장이 따로 보인다
    expect(view().say).toHaveLength(4);
    await go({ ...passing(view()), heard: { ...ENDED, soundMs: 9100 } });
    const text = "2줄, 소리로 약 9초. 아이는 소리가 끝까지 난 뒤에 눌렀다.";
    expect(told(s)).toContain(`${LINE}${text}`);
  });

  it("알리지 않은 입력에는 줄이 없다", async () => {
    const { s, go } = await lessonOf(threeLines(), stay());
    await go();
    await go();
    expect(told(s)).not.toContain(LINE);
  });

  it.each([
    { ...ENDED, state: "done" },
    { ...ENDED, played: 6 },
    { ...ENDED, played: 2 },
    { ...PLAYING, played: 7 },
    { ...ENDED, soundMs: -1 },
    { ...ENDED, parts: 1.5 },
    "ended",
    null,
  ])(
    "꼴이 어긋나면 입력은 받고 그 칸만 빼며, 기록에 적는다: %o",
    async (heard) => {
      const { s, go, view } = await lessonOf(stay());
      await go({ ...passing(view()), heard } as unknown as LiveAct);
      expect(view().turn).toBe(1);
      expect(told(s)).not.toContain(LINE);
      const [first] = chainOf(s, view()).steps;
      expect(first?.input).not.toHaveProperty("heard");
      expect(first?.input.isHeardBroken).toBe(true);
    },
  );
});

describe("꼭 하지 않아도 되는 쓰기 종이", () => {
  const PLACE =
    "쓰기 종이에서 적지 않고 '넘어갈래요'를 누름. 책상의 활동 m7(write)";

  it("적지 않고 넘길 수 있고, 답이나 한 활동으로 세지 않는다", async () => {
    const { s, go, view } = await lessonOf(put("m7"), stay(), put("m2"));
    await go();
    expect(view().desk).toMatchObject({ id: "m7", canPass: true, done: false });
    const before = told(s).match(/- 아이가 한 활동: .*/)?.[0];
    await go(passing(view()));
    expect(told(s)).toContain(
      `[입력의 자리: ${PLACE}] 아이가 아무것도 적지 않고`,
    );
    // 틀림이나 모름으로 세지 않는다
    expect(told(s)).toContain(
      "- 방금 아이의 답: 답이 아님. 지금까지: 도움 없이 맞힘 0, 도움 뒤 맞힘 0, 틀림 0, 모름 0\n",
    );
    expect(told(s).match(/- 아이가 한 활동: .*/)?.[0]).toBe(before);
    expect(told(s)).toContain(
      "- 지금 책상의 쓰기 종이: 아이가 적지 않고 넘겼다.",
    );
    // 선생님이 종이를 그대로 두면 아직 적지 않은 채이고, 또 넘길 수 있다
    expect(view().desk).toMatchObject({ id: "m7", canPass: true, done: false });
    await go(passing(view()));
    expect(view().desk?.id).toBe("m2");

    const { steps } = chainOf(s, view());
    expect(steps[1]).toMatchObject({
      place: "seen",
      placeKo: PLACE,
      event: { did: false },
      mark: null,
    });
    const { recap } = await s.end(view());
    expect(recap?.items.map((i) => i.deskId)).toEqual(["m1"]);
    expect(recap).toMatchObject({
      left: [],
      writes: { shown: 1, written: 0, skipped: 1 },
      // '계속해요'는 처음의 이야기 종이에서만 눌렀다
      passes: 1,
    });
    expect(recap?.unfinished.map((u) => u.deskId)).toEqual(["m2"]);
  });

  it("손대지 않은 채 바뀌면 앱이 지키지 않고, 바뀐 종이로 기록에만 남는다", async () => {
    const { s, go, view } = await lessonOf(put("m7"), put("m5"), stay());
    await go();
    await go(talk(view()));
    expect(told(s)).toContain(
      "- 지금 책상의 쓰기 종이: 아이가 아직 적지 않았다.",
    );
    expect(told(s)).not.toContain("앱이 이 활동을 하던 활동으로 지키고");
    expect(view()).toMatchObject({ desk: { id: "m5" }, kept: [] });
    await go();
    expect(view()).toMatchObject({ desk: { id: "m5" }, deskIsBack: false });
    expect(told(s)).toContain(
      "- 적기 전에 바뀐 종이: m7(write). 아이가 적지 않았다.",
    );
    expect(told(s)).not.toContain("하다가 만 활동");
    const { recap } = await s.end(view());
    expect(recap).toMatchObject({
      left: [],
      unfinished: [],
      writes: { shown: 1, written: 0, skipped: 0 },
    });
  });

  it("다른 활동 위에 놓인 쓰기 종이를 넘기면 지키던 활동이 돌아온다. 응답이 없어도 같다", async () => {
    const first = await lessonOf(put("m2"), put("m7"), stay());
    await first.go();
    await first.go(talk(first.view()));
    expect(first.view()).toMatchObject({
      desk: { id: "m7" },
      kept: [{ deskId: "m2" }],
    });
    await first.go(passing(first.view()));
    expect(told(first.s)).toContain(
      "아이가 지금 책상에서 '넘어갈래요' 단추를 눌렀다. 네가 다른 것을 정하지 않으면 이번 차례 뒤에 앱이 이 활동을 다시 놓는다.",
    );
    expect(first.view()).toMatchObject({
      desk: { id: "m2" },
      deskIsBack: true,
    });

    const { s, go, view } = await lessonOf(put("m2"), put("m7"));
    await go();
    await go(talk(view()));
    await s.plan(view(), "failAll");
    const stalled = await go(passing(view()));
    expect(stalled.phase).toBe("stalled");
    expect(await s.hold("skip", stalled)).toMatchObject({
      desk: { id: "m2" },
      deskIsBack: true,
    });
  });

  it("쓰기 종이를 두고 적은 let_go 는 앞서 지키던 활동을 내려놓지 않고, 그 까닭은 쓰기 종이의 기록에 남는다", async () => {
    const whyKo = "아이가 쓰기 대신 다른 것을 하자고 했다";
    const letGo = liveWireOf({
      useMaterial: "m5",
      kept: { decision: "let_go", whyKo },
    });
    const { s, go, view } = await lessonOf(put("m2"), put("m7"), letGo, stay());
    await go();
    await go(talk(view()));
    await go(talk(view(), "쓰기 싫어요"));
    expect(view()).toMatchObject({
      desk: { id: "m5" },
      kept: [{ deskId: "m2" }],
    });
    // m5 를 마치면 지키던 고르기가 돌아온다
    expect(await go()).toMatchObject({ desk: { id: "m2" }, deskIsBack: true });
    const { recap } = await s.end(view());
    expect(recap?.unfinished).toMatchObject([
      { deskId: "m2", state: "kept", whyKo: null },
    ]);

    // 쓰기 종이를 그대로 둔 채 적은 let_go 는 전처럼 지키던 활동의 이야기다
    const stayed = await lessonOf(
      put("m2"),
      put("m7"),
      liveWireOf({ kept: { decision: "let_go", whyKo } }),
    );
    await stayed.go();
    await stayed.go(talk(stayed.view()));
    await stayed.go(talk(stayed.view()));
    expect(stayed.view()).toMatchObject({ desk: { id: "m7" }, kept: [] });
  });

  it("글을 낸 종이가 같은 id 로 다시 놓이면, 다시 놓인 뒤로 적은 글이 없다고 알린다", async () => {
    const { s, go, view } = await lessonOf(
      put("m7"),
      put("m2"),
      put("m7"),
      stay(),
      stay(),
    );
    await go();
    await go(talk(view()));
    // 아직 쓴 적이 없을 때
    expect(told(s)).toContain("m7(write). 아이가 적은 글이 없다.");
    await go(talk(view()));
    await go();
    expect(told(s)).toContain("m7(write). 아이가 이미 했다.");

    const again = await lessonOf(put("m7"), put("m2"), put("m7"), stay());
    await again.go();
    await again.go();
    await again.go();
    expect(again.view().desk).toMatchObject({ id: "m7", done: false });
    await again.go(talk(again.view()));
    expect(told(again.s)).toContain(
      "m7(write). 아이가 앞에서 글을 썼고, 다시 놓인 뒤로는 적은 글이 없다.",
    );
  });

  it("손대지 않은 채 수업이 끝나도, 모르겠다고 한 뒤 넘겼거나 넘기지 않았어도 못한 것으로 남지 않는다", async () => {
    const untouched = await lessonOf(put("m7"));
    await untouched.go();
    expect((await untouched.s.end(untouched.view())).recap).toMatchObject({
      left: [],
      unfinished: [],
      writes: { shown: 1, written: 0, skipped: 0 },
    });

    const passed = await lessonOf(put("m7"), stay(), put("m2"), stay());
    await passed.go();
    await passed.go(stuck(passed.view()));
    await passed.go(passing(passed.view()));
    await passed.go();
    expect(told(passed.s)).not.toContain("- 모른다고 한 활동:");
    expect((await passed.s.end(passed.view())).recap).toMatchObject({
      left: [],
      unfinished: [],
      writes: { shown: 1, written: 0, skipped: 1 },
    });

    // 넘길 기회 없이 바뀌었거나 그대로 끝났어도 같다. 누른 횟수는 그대로 센다
    for (const next of [put("m5"), stay()]) {
      const { s, go, view } = await lessonOf(put("m7"), next, stay());
      await go();
      await go(stuck(view()));
      await go(passing(view()));
      expect(told(s)).not.toContain("'다음에 다시 볼 것'에 오를 물음");
      const { recap } = await s.end(view());
      expect(recap).toMatchObject({
        left: [],
        unfinished: [],
        totals: { dontKnow: 1 },
      });
    }
  });

  it("넘긴 뒤에 들려준 글의 문장은 그 문장의 도움이고, 쓰기 종이의 도움으로 세지 않는다", async () => {
    const { s, go, view } = await lessonOf(
      put("m15"),
      liveWireOf({
        help: "reread",
        lines: [{ talkKo: "", en: EGG?.en ?? "", meaningKo: EGG?.ko ?? "" }],
      }),
    );
    await go();
    await go(passing(view()));
    const skipped = chainOf(s, view()).steps[1] as LiveStep;
    const helped = causesOf(skipped, lexicon, COUNT_RULES).filter(
      (c) => c.kind === "helped",
    );
    expect(helped.map((c) => c.sentence)).toEqual([EGG?.id]);
  });

  it("글을 낸 쓰기 종이는 전과 같다", async () => {
    const { s, go, view } = await lessonOf(put("m7"), stay(), stay());
    await go();
    await go();
    expect(view().desk).toMatchObject({ id: "m7", canPass: true, done: true });
    await go(passing(view()));
    expect(told(s)).toContain(
      "[입력의 자리: 책상의 활동 m7(write)에서 '계속해요'를 누름. 이 활동의 답은 앞에서 이미 냈다]",
    );
    const { recap } = await s.end(view());
    expect(recap).toMatchObject({
      left: [],
      unfinished: [],
      passes: 2,
      writes: { shown: 1, written: 1, skipped: 0 },
    });
    expect(recap?.items.at(-1)).toMatchObject({
      deskId: "m7",
      childText: "형은 버스를 타요",
      outcome: null,
      written: { match: expect.any(String) },
    });
  });
});
