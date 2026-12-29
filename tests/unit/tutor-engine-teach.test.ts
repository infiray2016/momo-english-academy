// 요청 27 의 서버 쪽 시험: 답 없이 넘기는 입력(계속해요), 시제품의 여는 말, 문제 없이 가르치는 대본 응답, 끝 종이의 새 칸. 네트워크를 쓰지 않는다.
import { afterEach, describe, expect, it } from "vitest";
import { causesOf } from "@/core/tutor/reading/causes";
import type { DidStep, LiveChain } from "@/core/tutor/reading/chain";
import type { LiveAct } from "@/core/tutor/reading/contract";
import { type Desk1, openTable1, pointedOn } from "@/core/tutor/reading/desk";
import { canPassOn, eventOfLive } from "@/core/tutor/reading/input";
import { recapOf } from "@/core/tutor/reading/recap";
import { Refused } from "@/core/tutor/reading/shape";
import type { SayLine } from "@/core/tutor/reading/stage-schema";
import { writtenOf } from "@/core/tutor/reading/written";
import { MATERIALS } from "../fixtures/tutor/engine/base-material";
import {
  COUNT_RULES,
  inBasePack,
  loadLiveSource,
  OPENING,
} from "../fixtures/tutor/engine/base-pack";
import { liveWireOf, teachOn } from "../fixtures/tutor/engine/fake-teacher";
import { fakeStage } from "../fixtures/tutor/engine/fake-wire";
import { STORY, TOLD } from "../fixtures/tutor/engine/past-material";
import {
  type Answer,
  type Body,
  closeAll,
  fitting,
  passing,
  readIn,
  serve,
  step,
} from "../fixtures/tutor/engine/testkit";

inBasePack();

afterEach(closeAll);
const source = loadLiveSource();
const shelf = new Map(MATERIALS.map((m) => [m.id, m]));
const deskOf = (id: string): Desk1 => {
  const { desk } = openTable1(shelf, id, STORY);
  return desk.stage.kind === "write" ? { ...desk, story: STORY } : desk;
};
const madeOf = (id: string, stage: Desk1["stage"]): Desk1 => ({
  id,
  stage,
  category: "comprehension",
  story: STORY,
  isMade: true,
  done: false,
});
const doneOf = (desk: Desk1): Desk1 => ({ ...desk, done: true });
const [m1, m2, m3, m4, m5, m7, m15, m18] = [
  "m1",
  "m2",
  "m3",
  "m4",
  "m5",
  "m7",
  "m15",
  "m18",
].map(deskOf) as [Desk1, Desk1, Desk1, Desk1, Desk1, Desk1, Desk1, Desk1];
const t1 = madeOf(
  "t1",
  fakeStage("choose", {
    stemEn: null,
    stemKo: "고양이는 어디에서 자요?",
    options: ["형 침대", "학교"],
    answer: "형 침대",
  }),
);
const t2 = madeOf("t2", {
  kind: "write",
  taskKo: null,
  write: { promptKo: "무엇이 재미있었어요?" },
});

type Bare<T> = T extends unknown
  ? Omit<T, "lessonId" | "deskId" | "turn" | "clickedAt">
  : never;
type Given = Bare<LiveAct>;
const SEEN: Given = { kind: "seen", words: [], seconds: 5 };
const STUCK: Given = { kind: "stuck" };
const pick = (answer: string): Given => ({
  kind: "answer",
  answer,
  text: answer,
  seconds: 3,
});
const wrote = (text: string): Given => ({ kind: "write", text, seconds: 9 });
const inputOn = (desk: Desk1, given: Given, turn = 1) =>
  ({
    ...given,
    lessonId: "a",
    deskId: desk.id,
    turn,
    clickedAt: 0,
  }) as LiveAct;
type Row = [
  Desk1,
  Given,
  Desk1,
  Partial<Pick<DidStep, "say" | "help" | "point">>?,
];
/** 손으로 적은 걸음. 수업에서처럼 앞의 걸음을 보고 입력을 받는다. */
const stepsOf = (...rows: Row[]): DidStep[] =>
  rows.reduce<DidStep[]>((steps, [desk, given, deskAfter, more]) => {
    const turn = steps.length + 1;
    const input = inputOn(desk, given, turn);
    const { event, mark } = eventOfLive(desk, input, steps);
    const now = { turn, desk, input, event, mark, noReply: null, deskAfter };
    steps.push({ ...now, say: [], help: null, point: null, ...more });
    return steps;
  }, []);
const recap = (...rows: Row[]) =>
  recapOf(stepsOf(...rows), m1, "person", source);
const inOrder =
  (...replies: ReturnType<typeof liveWireOf>[]): Answer =>
  ({ step: no }) =>
    replies[no - 1];
const RIGHT = pick("버스를 타고");
const WRONG = pick("걸어서");

describe("답 없이 넘길 수 있는 종이", () => {
  it("보기만 하는 종이와 쓰기 종이는 늘, 답을 내는 활동은 답한 뒤 마지막 답이 틀림 표시를 받지 않았을 때만이다", () => {
    for (const desk of [m1, m5, m18, m7, t2])
      expect(canPassOn(desk, []), desk.id).toBe(true);
    for (const desk of [m2, m4, t1])
      expect(canPassOn(desk, []), desk.id).toBe(false);
    const done = doneOf(m2);
    expect(canPassOn(done, stepsOf([m2, RIGHT, done]))).toBe(true);
    expect(canPassOn(done, stepsOf([m2, WRONG, done]))).toBe(false);
    // 가장 최근 답으로 정한다. 다른 활동에서 틀린 것은 상관없다
    expect(
      canPassOn(done, stepsOf([m2, WRONG, done], [done, RIGHT, done])),
    ).toBe(true);
    expect(
      canPassOn(done, stepsOf([m2, RIGHT, done], [done, WRONG, done])),
    ).toBe(false);
    expect(
      canPassOn(done, stepsOf([m2, RIGHT, done], [m4, pick("s1"), done])),
    ).toBe(true);
    // 넘긴 것과 모르겠다고 한 것은 답이 아니다
    expect(
      canPassOn(done, stepsOf([m2, RIGHT, done], [done, SEEN, done])),
    ).toBe(true);
    // 다시 놓여 아직 하지 않은 활동은 넘길 수 없다
    expect(canPassOn(m2, stepsOf([m2, RIGHT, m2]))).toBe(false);
    // 앱이 표시하지 않는 활동은 답했으면 넘길 수 있다
    expect(canPassOn(doneOf(t1), stepsOf([t1, pick("학교"), doneOf(t1)]))).toBe(
      true,
    );
    expect(
      canPassOn(doneOf(m7), stepsOf([m7, wrote("버스"), doneOf(m7)])),
    ).toBe(true);
  });

  it("이미 답한 활동에서 넘긴 것은 답도 모름도 아니고, 선생님에게 그렇게 알린다", () => {
    const { event, mark, placeKo, didKo } = eventOfLive(
      doneOf(m2),
      inputOn(m2, SEEN),
    );
    expect(event).toMatchObject({ did: false, act: { type: "read" } });
    expect(mark).toBeNull();
    expect(placeKo).toBe(
      "책상의 활동 m2(choose)에서 '계속해요'를 누름. 이 활동의 답은 앞에서 이미 냈다",
    );
    expect(event.textKo).toBe(
      `[입력의 자리: ${placeKo}] 아이가 답을 더 내지 않고 다음으로 넘어가자고 했다. 알아들었다는 뜻은 아니다.`,
    );
    expect(didKo).toBe(
      "choose 에서 '계속해요'를 눌렀다. 걸린 시간 5초. 답을 더 내지 않았다.",
    );
  });

  it("눌러 본 낱말은 함께 전하고, 그 종이에 없는 낱말은 받지 않는다. 쓰기 종이의 글도 그 종이의 글이다", () => {
    const look = (desk: Desk1, word: string) =>
      eventOfLive(
        doneOf(desk),
        inputOn(desk, { kind: "seen", words: [word], seconds: 1 }),
      ).event.textKo;
    for (const desk of [m2, m7])
      expect(look(desk, "wakes up")).toContain(
        '아이가 낱말 "wakes up"의 뜻을 눌러 보고 답을 더 내지 않고',
      );
    expect(() => look(m2, "zebra")).toThrow(Refused);
  });

  it("쪽지와 견주기는 '다 봤어요' 그대로다", () => {
    for (const desk of [m5, m18]) {
      const { event, placeKo } = eventOfLive(desk, inputOn(desk, SEEN));
      expect(event.did).toBe(true);
      expect(placeKo).toMatch(/에서 '다 봤어요'를 누름$/);
      expect(event.textKo).not.toContain("계속해요");
    }
  });
});

describe("수업에서 넘기기", () => {
  it("답하기 전과 틀린 뒤에는 400 이고, 답한 뒤에는 받아 선생님을 한 번 부른다. 셈은 그대로다", async () => {
    const stay = liveWireOf({});
    const s = await serve(
      {},
      { answer: inOrder(liveWireOf({ useMaterial: "m2" }), stay, stay, stay) },
    );
    const start = await s.start();
    expect(start.desk?.canPass).toBe(true);
    let view = (await step(s, fitting(start))).after;
    expect(view.desk).toMatchObject({ id: "m2", canPass: false });
    expect((await s.post("/api/act", passing(view))).status).toBe(400);
    view = (await step(s, fitting(view, "걸어서"))).after;
    expect(view.desk).toMatchObject({ done: true, canPass: false });
    expect((await s.post("/api/act", passing(view))).status).toBe(400);
    expect(s.calls).toHaveLength(2);

    const { now, after } = await step(s, fitting(view));
    expect(now.desk?.canPass).toBe(true);
    expect(after.desk).toMatchObject({ id: "m2", canPass: true });
    view = (await step(s, passing(after))).after;
    expect(view).toMatchObject({ phase: "child", turn: 4, mark: null });
    expect(view.desk).toMatchObject({ id: "m2", done: true, canPass: true });
    expect(s.calls).toHaveLength(4);
    expect(view.trail.map((t) => t.desk.canPass)).toEqual([
      true,
      false,
      true,
      true,
    ]);
    expect(view.trail.at(-1)).toMatchObject({
      given: { kind: "seen", words: [] },
      mark: null,
      deskPutAt: 1,
    });
    const { steps } = JSON.parse(
      readIn(s, view, "chains/lesson.json"),
    ) as LiveChain;
    const [, , answered, passed] = steps;
    const { activities, newWords, totals } = answered?.facts ?? {};
    expect(passed?.facts).toMatchObject({
      activities,
      newWords,
      totals,
      answer: "none",
    });
    const sent = (s.calls.at(-1)?.body as Body | undefined)?.messages.at(
      -1,
    )?.content;
    expect(sent).toContain("책상의 활동 m2(choose)에서 '계속해요'를 누름.");
    expect(sent).toContain("[앱] 지금 책상: m2(choose). 아이가 이미 했다.");
    const end = await s.end(view);
    expect(end.recap).toMatchObject({
      totals: { unaided: 0, aided: 1, wrong: 1, dontKnow: 0 },
      passes: 2,
      retried: 1,
    });
    expect(end.recap?.items.map((i) => i.turn)).toEqual([1, 2, 3]);
  });

  it("넘긴 걸음이 끼어도 끝 종이의 셈 · 도움 · 뜻 열람의 가름이 바뀌지 않는다", () => {
    const story: Row = [m1, SEEN, m2];
    const done = doneOf(m2);
    const last: Row = [m4, pick("s5"), doneOf(m4)];
    const peeked = (afterTurn: number) => ({
      deskId: "m4",
      sentenceId: "s5",
      afterTurn,
    });
    const bare = stepsOf(story, [m2, RIGHT, m4], last);
    const passed = stepsOf(
      story,
      [m2, RIGHT, done],
      [done, SEEN, done],
      [done, SEEN, m4],
      last,
    );
    const of = (steps: DidStep[], turn: number) =>
      recapOf(steps, m1, "person", source, {
        notes: [peeked(turn)],
        untold: [],
        isOld: false,
      });
    const a = of(bare, 2);
    const b = of(passed, 4);
    for (const key of [
      "totals",
      "peekCounts",
      "words",
      "left",
      "unfinished",
      "made",
      "retried",
    ] as const)
      expect(b[key], key).toEqual(a[key]);
    expect(b.items.map((i) => [i.deskId, i.outcome])).toEqual(
      a.items.map((i) => [i.deskId, i.outcome]),
    );
    expect([a.passes, b.passes]).toEqual([1, 3]);
  });
});

describe("시제품의 여는 말", () => {
  it("화면과 선생님에게 보내는 첫 글에 새 두 줄이 들고, 지난 실험의 말은 그대로 남아 있다", async () => {
    const s = await serve();
    const view = await s.start();
    expect(view.say).toEqual([
      {
        type: "talk",
        ko: "오늘은 형의 아침 이야기를 같이 읽어 볼 거예요. 고양이도 한 번 나와요.",
      },
      {
        type: "talk",
        ko: "먼저 혼자 훑어봐도 되고, '계속해요'를 누르면 제가 첫 문장부터 읽어 줄게요.",
      },
    ]);
    expect(s.calls).toHaveLength(0);
    await step(s, fitting(view));
    const first =
      (s.calls[0]?.body as Body | undefined)?.messages[0]?.content ?? "";
    const own = OPENING.map((l) => (l.type === "talk" ? l.ko : "")).join(" ");
    expect(first).toContain(`m1 을 올리며 말했다(help: none): "${own}"`);
    for (const { ko } of TOLD.read) expect(first).not.toContain(ko);
    expect(TOLD.read[1].ko).toBe("읽는 동안 저는 기다릴게요.");
  });

  it("쓴 글은 그 수업을 연 말과 견준다", () => {
    const ko = "읽는 동안 저는 기다릴게요.";
    const steps = stepsOf([m1, SEEN, m7], [m7, wrote(ko), doneOf(m7)]);
    const log = { notes: [], untold: [], isOld: false };
    expect(writtenOf(steps, 1, log)?.match).toBe("none");
    expect(writtenOf(steps, 1, log, [{ type: "talk", ko }])?.match).not.toBe(
      "none",
    );
  });
});

describe("문제 없이 가르치는 대본 응답(teach)", () => {
  it("책상은 그대로 두고 글의 한 문장과 그 안의 두 낱말 표현을 짚으며, 다음 응답은 보통으로 돌아간다", async () => {
    const s = await serve();
    let view = await s.start();
    s.plan(view, "teach");
    view = (await step(s, passing(view))).after;
    expect(view).toMatchObject({
      phase: "child",
      closeOffer: false,
      help: "none",
      desk: { id: "m1", done: true, canPass: true },
      deskPutAt: 0,
      point: { sentenceId: "s1", word: "wakes up" },
    });
    expect(view.say.map((l) => l.type)).toEqual(["talk", "sentence", "talk"]);
    expect(view.say[1]).toMatchObject({
      en: "My brother wakes up early.",
      meaningKo: "우리 형은 일찍 일어나요.",
      meaningFrom: "material",
    });
    view = (await step(s, passing(view))).after;
    expect(view.desk?.id).not.toBe("m1");
    expect((await s.end(view)).recap?.explained).toEqual(["wakes up"]);
  });

  it("답한 활동에서도 이어지고, 글이 없는 책상에서는 짚지 않고 말만 한다", async () => {
    const s = await serve();
    let view = (await step(s, fitting(await s.start()))).after;
    await s.plan(view, "teach");
    view = (await step(s, fitting(view))).after;
    expect(view).toMatchObject({
      desk: { id: "m2", canPass: true },
      point: { sentenceId: "s1", word: "wakes up" },
    });
    expect((await s.post("/api/act", passing(view))).status).toBe(200);
    await s.settled();
    const { lines, point } = teachOn({ story: null });
    expect(point).toBeUndefined();
    expect(lines?.every((l) => l.en === "")).toBe(true);
  });

  it("두 낱말 표현은 글이 있는 종이에서 짚을 수 있다", () => {
    for (const word of ["wakes up", "wake up"])
      for (const desk of [m1, m2, m4, m7])
        expect(pointedOn(desk, { sentenceId: "s1", word }).whyKo).toBeNull();
    // 다른 문장에 있는 표현은 그 문장을 짚을 때 그려지지 않는다
    expect(pointedOn(m1, { sentenceId: "s2", word: "wakes up" }).lines).toEqual(
      [],
    );
  });
});

describe("끝 종이의 새 칸", () => {
  const done1 = doneOf(t1);
  const say = (ko: string, en: string | null = null): SayLine[] => [{ ko, en }];

  it("만든 활동의 답은 선생님이 적은 답과 견주기만 하고, 맞고 틀림의 셈에 넣지 않는다", () => {
    const { items, made, totals } = recap(
      [m1, SEEN, t1],
      [t1, pick("학교"), done1],
      [done1, pick("형 침대"), t2],
      [t2, STUCK, t2],
      [t2, wrote("고양이가 재미있어요"), m2],
      [m2, RIGHT, m2],
    );
    expect(items.map((i) => [i.deskId, i.madePick, i.outcome])).toEqual([
      ["m1", null, null],
      ["t1", "other", null],
      ["t1", "same", null],
      ["t2", null, "dontKnow"],
      ["t2", null, null],
      ["m2", null, "unaided"],
    ]);
    expect(made).toEqual({ tried: 2, same: 1, other: 1, noKey: 1 });
    expect(totals).toEqual({ unaided: 1, aided: 0, wrong: 0, dontKnow: 1 });
  });

  it("넘긴 횟수는 이야기 종이와 이미 답한 활동만 세고, 쪽지와 견주기는 세지 않는다", () => {
    const done = doneOf(m2);
    const { passes } = recap(
      [m1, SEEN, doneOf(m1)],
      [doneOf(m1), SEEN, m5],
      [m5, SEEN, m18],
      [m18, SEEN, m2],
      [m2, RIGHT, done],
      [done, SEEN, done],
    );
    expect(passes).toBe(3);
  });

  it("도움 뒤에 다시 낸 답: 같은 활동을 이미 해 보았고 그 사이에 도움이 있었던 답만 센다", () => {
    const done = doneOf(m2);
    const count = (...rows: Row[]) => recap(...rows).retried;
    // 틀린 뒤 · 모르겠다고 한 뒤
    expect(count([m2, WRONG, done], [done, RIGHT, done])).toBe(1);
    expect(count([m2, STUCK, m2], [m2, RIGHT, done])).toBe(1);
    // 앱이 표시하지 않는 활동은 선생님이 도움을 적었거나 답을 말한 뒤다
    const other = (more: Row[3] = {}): Row => [t1, pick("학교"), done1, more];
    const again: Row = [done1, pick("형 침대"), done1];
    expect(count(other(), again)).toBe(0);
    expect(count(other({ help: "none" }), again)).toBe(0);
    expect(count(other({ help: "reread" }), again)).toBe(1);
    expect(
      count(other({ say: say("고양이는 형 침대에서 자요.") }), again),
    ).toBe(1);
    // 아무 답도 내지 않고 도움만 받은 뒤의 첫 답은 다시 낸 답이 아니다
    const asked: Given = { kind: "talk", text: "이게 뭐예요?" };
    expect(count([m2, asked, m2, { help: "reread" }], [m2, RIGHT, done])).toBe(
      0,
    );
    // 다른 활동의 틀림과 넘긴 것은 상관없다
    expect(count([m4, pick("s1"), m2], [m2, RIGHT, done])).toBe(0);
    expect(count([m2, STUCK, m2], [m2, RIGHT, done], [done, SEEN, done])).toBe(
      1,
    );
    // 쓰기도 같다
    expect(
      count([m15, STUCK, m15], [m15, wrote("버스를 타요"), doneOf(m15)]),
    ).toBe(1);
  });

  it("짚어 준 표현은 그려진 것만 차례대로 한 번씩 든다", () => {
    const pointing = (word: string | null) => ({
      point: { sentenceId: "s1", word },
    });
    const { explained } = recap(
      [m1, SEEN, m1, pointing("wakes up")],
      [m1, SEEN, m1, pointing(null)],
      [m1, SEEN, m1],
      [m1, SEEN, m1, pointing("early")],
      [m1, SEEN, m1, pointing("Wakes up")],
    );
    expect(explained).toEqual(["wakes up", "early"]);
  });

  it("그려지지 않은 짚기는 들지 않고, 만든 활동의 답은 견주어 세기만 한다", async () => {
    const made = fakeStage("choose", {
      stemEn: null,
      stemKo: "고양이는 어디에서 자요?",
      options: ["형 침대", "학교"],
      answer: "형 침대",
    });
    const s = await serve(
      {},
      {
        answer: inOrder(
          liveWireOf({ point: { sentenceId: "s1", word: "zebra" } }),
          liveWireOf({
            stage: made,
            point: { sentenceId: null, word: "bed" },
          }),
          liveWireOf({ point: { sentenceId: "s7", word: "sleeps on" } }),
        ),
      },
    );
    let view = await s.start();
    for (let i = 0; i < 2; i++) view = (await step(s, passing(view))).after;
    expect(view.desk?.id).toBe("t1");
    view = (await step(s, fitting(view, "학교"))).after;
    const end = await s.end(view);
    expect(end.recap).toMatchObject({
      made: { tried: 1, same: 0, other: 1, noKey: 0 },
      totals: { unaided: 0, aided: 0, wrong: 0, dontKnow: 0 },
      passes: 2,
      explained: ["bed", "sleeps on"],
    });
  });
});

describe("가르친 차례의 도움이 남는 문장", () => {
  const { lexicon } = source;
  const ko = (text: string): SayLine => ({ ko: text, en: null });
  const EGG: SayLine = {
    ko: "형은 달걀도 먹어요.",
    en: "He eats an egg, too.",
  };
  /** 다음에 볼 문장(s5)의 예고. */
  const NEXT = ko("'계속해요'를 누르면 형이 학교에 어떻게 가는지 볼게요.");
  /** 07:52 의 사람 수업 차례 4: 글 종이를 그대로 두고 한 문장을 읽어 주고 풀었다. */
  const TAUGHT = [
    ko("이번에는 형이 먹는 것이에요."),
    EGG,
    ko("too 는 '~도'라는 뜻이에요."),
    NEXT,
  ];
  type Said = Partial<Pick<DidStep, "say" | "help" | "point">>;
  const spotsIn = (row: Row, kind = "helped", rules = COUNT_RULES) =>
    stepsOf(row)
      .flatMap((s) => causesOf(s, lexicon, rules))
      .filter((c) => c.kind === kind)
      .map((c) => c.sentence);
  const taught = (more: Said, after = m1): Row => [m1, SEEN, after, more];

  it("글의 문장을 들려주었으면 그 문장에만 남고, 예고한 문장에는 남지 않는다", () => {
    const row = taught({ help: "reread", say: TAUGHT });
    expect(spotsIn(row)).toEqual(["s4"]);
    expect(spotsIn(row, "told")).toEqual(["s4"]);
    // 이 규칙이 없으면 예고의 '학교'가 s5 · s6 을 도운 것이 된다
    const before = { ...COUNT_RULES, isReadScoped: false };
    expect(spotsIn(row, "helped", before)).toEqual(["s4", "s5", "s6"]);
    // 부호와 대소문자가 달라도 같은 문장이고, 한 줄에 두 문장을 들려주면 둘 다다
    const two = { ...EGG, en: "he eats an egg too. My brother drinks milk." };
    expect(spotsIn(taught({ help: "reread", say: [two, NEXT] }))).toEqual([
      "s3",
      "s4",
    ]);
  });

  it("그 뒤 예고한 문장을 묻는 활동을 스스로 맞히면 도움 없이 맞힌 것이고, 들려준 문장을 물으면 도움 뒤다", () => {
    const { totals } = recap(
      taught({ help: "reread", say: TAUGHT }),
      taught({ help: "none", say: [ko("글에서 찾아봐요.")] }, m2),
      [m2, RIGHT, m4],
      [m4, pick("s5"), doneOf(m4)],
    );
    expect(totals).toMatchObject({ unaided: 2, aided: 0 });
    const milk = {
      ko: "우리 형은 우유를 마셔요.",
      en: "My brother drinks milk.",
    };
    const again = recap(taught({ help: "reread", say: [milk, NEXT] }, m3), [
      m3,
      pick("우유"),
      doneOf(m3),
    ]);
    expect(again.totals).toMatchObject({ unaided: 0, aided: 1 });
  });

  it("들려주며 새 활동을 놓으면 들려준 문장의 활동에만 남고, 좁히기는 새 활동에도 남는다", () => {
    for (const help of ["reread", "word_meaning"] as const)
      expect(spotsIn(taught({ help, say: TAUGHT }, m2)), help).toEqual(["s4"]);
    const hint = [ko("글의 끝에서 셋째 문장을 봐요."), EGG];
    const narrow = taught({ help: "narrow", say: hint }, m2);
    expect(spotsIn(narrow)).toEqual(["s4", "s5"]);
    expect(recap(narrow, [m2, RIGHT, doneOf(m2)]).totals).toMatchObject({
      unaided: 0,
      aided: 1,
    });
    const bus = {
      ko: "형은 버스를 타고 학교에 가요.",
      en: "He takes the bus to school.",
    };
    expect(spotsIn(taught({ help: "reread", say: [bus] }, m2))).toEqual(["s5"]);
  });

  it("이미 답한 종이에서 넘긴 차례에 다른 문장을 들려주었으면 그 문장에만 남는다", () => {
    const done = doneOf(m2);
    const say = [
      { ko: "형은 학교에 일찍 도착해요.", en: "He arrives at school early." },
      ko("early 는 '일찍'이에요."),
    ];
    const passed: Row = [done, SEEN, done, { help: "reread", say }];
    expect(spotsIn(passed)).toEqual(["s6"]);
    const { items, totals } = recap(
      [m2, RIGHT, done],
      passed,
      [done, SEEN, m4],
      [m4, pick("s5"), doneOf(m4)],
    );
    expect(items.at(-1)).toMatchObject({ deskId: "m4", outcome: "unaided" });
    expect(totals).toMatchObject({ unaided: 2, aided: 0 });
    // 들려준 문장이 그 종이의 답 문장이면 그 문장에 남고, 들려준 문장이 없으면 전처럼 그 종이의 답 문장에 남는다
    const bus = {
      ko: "형은 버스를 타고 학교에 가요.",
      en: "He takes the bus to school.",
    };
    for (const own of [[bus], [ko("다시 볼까요?")]])
      expect(spotsIn([done, SEEN, done, { help: "reread", say: own }])).toEqual(
        ["s5"],
      );
  });

  it("그 종이에서 아이가 답하거나 모르겠다고 하거나 물은 차례는 전과 같다", () => {
    const done = doneOf(m2);
    const before = { ...COUNT_RULES, isReadScoped: false };
    const say = [
      { ko: "형은 학교에 일찍 도착해요.", en: "He arrives at school early." },
    ];
    const asked: Given = { kind: "talk", text: "이게 뭐예요?" };
    for (const on of [m2, done])
      for (const given of [RIGHT, WRONG, STUCK, asked]) {
        const row: Row = [on, given, done, { help: "reread", say }];
        expect(spotsIn(row), given.kind).toEqual(["s5"]);
        expect(spotsIn(row, "helped", before)).toEqual(["s5"]);
      }
  });

  it("들려준 문장이 없는 차례, 답을 정하는 활동이 있는 책상, 답을 말하거나 짚은 것은 전과 같다", () => {
    const before = { ...COUNT_RULES, isReadScoped: false };
    const point = { sentenceId: "s5", word: null };
    const rows: Row[] = [
      taught({ help: "reread", say: [NEXT] }),
      taught({
        help: "reread",
        say: [{ ko: "", en: "He eats an apple." }, NEXT],
      }),
      taught({ help: "none", say: TAUGHT }),
      taught({ help: "show_answer_next", say: TAUGHT }),
      [m2, STUCK, m2, { help: "reread", say: TAUGHT }],
    ];
    for (const row of rows)
      for (const kind of ["helped", "told", "shown", "pointed"])
        expect(spotsIn(row, kind)).toEqual(spotsIn(row, kind, before));
    expect(spotsIn(rows[0] as Row)).toEqual(["s5", "s6"]);
    const told = [...TAUGHT, ko("형은 버스를 타요.")];
    const row = taught({ help: "reread", say: told, point });
    expect(spotsIn(row)).toEqual(["s4"]);
    expect(spotsIn(row, "told")).toEqual(["s4", "s5"]);
    expect(spotsIn(row, "pointed")).toEqual(["s5"]);
  });
});
