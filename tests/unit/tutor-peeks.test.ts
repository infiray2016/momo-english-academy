// 요청 24 의 서버 쪽 시험: 뜻을 편 그때 받아 기록하고(/api/peek), 문제를 푸는 동안 답에 닿는 것 · 문제가 나오기 전의 것 · 답한 뒤의 복습 · 관계없는 것으로 가른다. 네트워크를 쓰지 않는다.
import { afterEach, describe, expect, it } from "vitest";
import type { DidStep, LiveChain } from "@/core/tutor/reading/chain";
import type {
  LiveAct,
  LivePeek,
  LiveRecapItem,
  LiveView,
  Story,
} from "@/core/tutor/reading/contract";
import { type Desk1, openTable1 } from "@/core/tutor/reading/desk";
import { eventOfLive, readPeeks } from "@/core/tutor/reading/input";
import { type PeekNote, peekLogOf } from "@/core/tutor/reading/peeks";
import { recapOf } from "@/core/tutor/reading/recap";
import { Refused } from "@/core/tutor/reading/shape";
import { MATERIALS } from "../fixtures/tutor/engine/base-material";
import { inBasePack, loadLiveSource } from "../fixtures/tutor/engine/base-pack";
import { liveWireOf } from "../fixtures/tutor/engine/fake-teacher";
import { fakeStage } from "../fixtures/tutor/engine/fake-wire";
import { STORY } from "../fixtures/tutor/engine/past-material";
import {
  type Answer,
  at,
  closeAll,
  fitting,
  readIn,
  type Served,
  serve,
  step,
} from "../fixtures/tutor/engine/testkit";

inBasePack();

afterEach(closeAll);
const source = loadLiveSource();
const shelf = new Map(MATERIALS.map((m) => [m.id, m]));
const deskOf = (id: string): Desk1 => {
  const { desk } = openTable1(shelf, id, STORY);
  // 쓰기 종이에는 수업에서처럼 오늘 글이 함께 놓인다
  return desk.stage.kind === "write" ? { ...desk, story: STORY } : desk;
};
const [m1, m2, m3, m4, m7, m9, m15] = [
  "m1",
  "m2",
  "m3",
  "m4",
  "m7",
  "m9",
  "m15",
].map(deskOf) as [Desk1, Desk1, Desk1, Desk1, Desk1, Desk1, Desk1];
const madeOf = (
  id: string,
  stage: Desk1["stage"],
  story: Story | null = STORY,
): Desk1 => ({
  id,
  stage,
  category: "comprehension",
  story,
  isMade: true,
  done: false,
});
const storyOf = (
  title: string,
  sentences: [string, string][],
  glossary: Story["glossary"] = [],
): Story => ({
  title,
  sentences: sentences.map(([en, ko], i) => ({ id: `s${i + 1}`, en, ko })),
  glossary,
});

type Row = [Desk1, "seen" | "right" | "stuck" | "talk" | string, Desk1];
/** 손으로 적은 걸음. 글이 'right' 이면 정답, 그 밖의 글은 그대로 답이나 쓴 글이다. */
const stepsOf = (...rows: Row[]): DidStep[] =>
  rows.map(([desk, did, deskAfter], i) => {
    const turn = i + 1;
    const { stage } = desk;
    const answer =
      did !== "right" || stage.kind === "write"
        ? did
        : (stage.find?.answerId ?? stage.choose?.answer ?? "");
    const given =
      did === "seen"
        ? { kind: "seen", words: [], seconds: 1 }
        : did === "stuck"
          ? { kind: "stuck" }
          : did === "talk"
            ? { kind: "talk", text: "네" }
            : stage.kind === "write"
              ? { kind: "write", text: did, seconds: 1 }
              : { kind: "answer", answer, text: answer, seconds: 1 };
    const input = {
      ...given,
      lessonId: "a",
      deskId: desk.id,
      turn,
      clickedAt: 0,
    } as LiveAct;
    const { event, mark } = eventOfLive(desk, input);
    return {
      turn,
      desk,
      input,
      event,
      mark,
      noReply: null,
      say: [],
      help: null,
      point: null,
      deskAfter,
    };
  });
const peek = (
  afterTurn: number,
  deskId: string,
  sentenceId: string,
  word?: string,
): PeekNote => ({
  deskId,
  sentenceId,
  ...(word === undefined ? {} : { word }),
  afterTurn,
});
const recapWith = (steps: DidStep[], peeks?: PeekNote[]) =>
  recapOf(
    steps,
    m1,
    "person",
    source,
    peekLogOf(peeks ? { steps, peeks } : { steps }),
  );
const itemOn = (steps: DidStep[], turn: number, peeks?: PeekNote[]) =>
  recapWith(steps, peeks).items.find((i) => i.turn === turn) as LiveRecapItem;
const told = (turn: number, deskId = "m1") => ({
  turn,
  deskId,
  kind: "peeked",
  answerShown: true,
});

const countsOf = (some: Partial<Record<string, number>>) => ({
  direct: 0,
  before: 0,
  review: 0,
  other: 0,
  ...some,
});

describe("편 뜻의 가름", () => {
  const ride = stepsOf([m1, "seen", m2], [m2, "right", m2]);

  it("활동이 놓인 뒤 답하기 전에 답이 든 문장의 뜻을 폈으면 스스로 한 것이 아니다", () => {
    const s5 = peek(1, "m1", "s5");
    expect(itemOn(ride, 2, [s5])).toMatchObject({
      outcome: "aided",
      priorHelp: true,
      helps: [told(1)],
      peeked: [s5],
      peekedBefore: [],
    });
    const { totals, peekCounts } = recapWith(ride, [s5]);
    expect(totals).toEqual({ unaided: 0, aided: 1, wrong: 0, dontKnow: 0 });
    expect(peekCounts).toEqual(countsOf({ direct: 1 }));
  });
  it("활동이 놓이기 전에 편 것은 답에 닿아도 결과와 도움을 바꾸지 않고 따로 적는다", () => {
    const s5 = peek(0, "m1", "s5");
    const none = recapWith(ride, []);
    const early = recapWith(ride, [s5]);
    expect(early.items[1]).toEqual({ ...none.items[1], peekedBefore: [s5] });
    expect(early.items[1]?.outcome).toBe("unaided");
    expect(early.totals).toEqual(none.totals);
    expect(early.peekCounts).toEqual(countsOf({ before: 1 }));
    // 덮였다가 돌아온 활동은 처음 놓인 때부터 본다
    const m5 = deskOf("m5");
    const back = stepsOf(
      [m1, "seen", m2],
      [m2, "talk", m5],
      [m5, "seen", m2],
      [m2, "right", m2],
    );
    for (const at of [1, 2, 3])
      expect(itemOn(back, 4, [peek(at, "m1", "s5")]).outcome).toBe("aided");
    expect(itemOn(back, 4, [s5])).toMatchObject({
      outcome: "unaided",
      peeked: [],
      peekedBefore: [s5],
    });
  });
  it("응답을 기다리는 중에 편 것은, 그 응답으로 놓인 활동에는 놓이기 전의 것이고 전부터 놓여 있던 활동에는 도움이다", () => {
    const waited = { ...peek(1, "m1", "s5"), waiting: true };
    expect(itemOn(ride, 2, [waited])).toMatchObject({
      outcome: "unaided",
      priorHelp: false,
      helps: [],
      peeked: [],
      peekedBefore: [waited],
    });
    expect(recapWith(ride, [waited]).peekCounts).toEqual(
      countsOf({ before: 1 }),
    );
    // 응답이 온 뒤에도 펴져 있어 화면이 다시 알렸거나 아이가 다시 폈으면 도움이다. 같은 열람이므로 한 번으로 센다
    const again = peek(1, "m1", "s5");
    expect(itemOn(ride, 2, [waited, again])).toMatchObject({
      outcome: "aided",
      peeked: [again],
      peekedBefore: [],
    });
    expect(recapWith(ride, [waited, again]).peekCounts).toEqual(
      countsOf({ direct: 1 }),
    );
    // 다른 문장이나 다른 차례에 다시 편 것과는 합치지 않는다
    for (const other of [peek(1, "m1", "s1"), peek(0, "m1", "s5")]) {
      const counts = recapWith(ride, [waited, other]).peekCounts;
      expect(Object.values(counts ?? {}).reduce((a, b) => a + b, 0)).toBe(2);
    }
    const retry = stepsOf(
      [m1, "seen", m2],
      [m2, "걸어서", m2],
      [m2, "right", m2],
    );
    const between = { ...peek(2, "m1", "s5"), waiting: true };
    expect(itemOn(retry, 3, [between])).toMatchObject({
      outcome: "aided",
      peeked: [between],
      peekedBefore: [],
    });
    // 답한 뒤의 판정은 그대로다
    expect(recapWith(ride, [between]).peekCounts).toEqual(
      countsOf({ review: 1 }),
    );
  });
  it("관계없는 문장과 낱말의 뜻은 결과를 바꾸지 않는다", () => {
    const peeks = [
      peek(0, "m1", "s2"),
      peek(0, "m1", "s1", "wakes up"),
      peek(1, "m1", "s5", "takes"),
      peek(1, "m1", "", "early"),
      // 글에 없는 문장 · 낱말과 놓인 적 없는 종이는 어디에도 닿지 않는다
      peek(1, "m1", "s99"),
      peek(1, "m1", "s1", "bus"),
      peek(1, "m99", "s5"),
    ];
    const none = recapWith(ride, []);
    expect(none.items[1]).toMatchObject({
      outcome: "unaided",
      priorHelp: false,
      helps: [],
      peeked: [],
      peekedBefore: [],
    });
    const { peekCounts, ...same } = recapWith(ride, peeks);
    expect(peekCounts).toEqual(countsOf({ other: 7 }));
    expect(same).toEqual({ ...same, items: none.items, totals: none.totals });
  });
  it("답한 뒤에 편 것은 복습이다. 그 뒤에 같은 문장을 묻는 활동에 답하면 그 답의 앞이다", () => {
    const s5 = peek(2, "m1", "s5");
    const { items, peekCounts } = recapWith(ride, [s5]);
    expect(items[1]).toMatchObject({ outcome: "unaided", peeked: [] });
    expect(peekCounts).toEqual(countsOf({ review: 1 }));
    const more = stepsOf(
      [m1, "seen", m2],
      [m2, "right", m4],
      [m4, "right", m4],
    );
    const { items: all, peekCounts: counts } = recapWith(more, [s5]);
    expect(all[1]?.outcome).toBe("unaided");
    expect(all[2]).toMatchObject({ outcome: "aided", peeked: [s5] });
    expect(counts).toEqual(countsOf({ direct: 1 }));
    // 여러 답에 닿아도 앞의 가름으로 한 번만 센다: m2 를 푸는 동안의 것은 m4 에는 놓이기 전의 것이다
    const first = recapWith(more, [peek(1, "m1", "s5")]);
    expect(first.items.map((i) => i.outcome)).toEqual([
      null,
      "aided",
      "unaided",
    ]);
    expect(first.items[2]?.peekedBefore).toHaveLength(1);
    expect(first.peekCounts).toEqual(countsOf({ direct: 1 }));
  });
  it("틀린 답과 '모르겠어요'는 그대로 세고, '모르겠어요'를 누르기 전에 편 것도 푸는 동안의 것으로 센다", () => {
    const s5 = peek(1, "m1", "s5");
    const steps = stepsOf(
      [m1, "seen", m2],
      [m2, "걸어서", m2],
      [m2, "stuck", m2],
    );
    const { items, totals, peekCounts } = recapWith(steps, [s5]);
    expect(totals).toEqual({ unaided: 0, aided: 0, wrong: 1, dontKnow: 1 });
    expect(items.map((i) => i.outcome)).toEqual([null, "wrong", "dontKnow"]);
    expect(items.map((i) => i.peeked)).toEqual([[], [s5], [s5]]);
    expect(peekCounts?.direct).toBe(1);
    // 틀린 뒤 '모르겠어요'를 누르기 전에 편 것은 답한 뒤의 복습이 아니다
    expect(recapWith(steps, [peek(2, "m1", "s5")]).peekCounts).toEqual(
      countsOf({ direct: 1 }),
    );
    const stuck = stepsOf([m1, "seen", m2], [m2, "stuck", m2]);
    expect(recapWith(stuck, [s5]).peekCounts).toEqual(countsOf({ direct: 1 }));
    // '모르겠어요'를 누른 뒤에 편 것은 그 뒤의 것이고, 입력 없이 지나간 활동의 것은 관계없는 것이다
    expect(recapWith(stuck, [peek(2, "m1", "s5")]).peekCounts).toEqual(
      countsOf({ review: 1 }),
    );
    expect(recapWith(stepsOf([m1, "seen", m2]), [s5]).peekCounts).toEqual(
      countsOf({ other: 1 }),
    );
  });
  it("답을 알려 주는 낱말 뜻은 닿는다. 사전의 우리말 뜻으로만 보고 영어 낱말은 견주지 않는다", () => {
    const words = [...STORY.glossary, { en: "milk", ko: "우유" }];
    const open = { ...m1, story: { ...STORY, glossary: words } };
    const steps = stepsOf([open, "seen", m3], [m3, "right", m3]);
    const milk = peek(1, "m1", "s3", "milk");
    expect(itemOn(steps, 2, [milk])).toMatchObject({
      outcome: "aided",
      helps: [told(1)],
      peeked: [milk],
    });
    const drinks = peek(1, "m1", "s3", "drinks");
    expect(itemOn(steps, 2, [drinks])).toMatchObject({
      outcome: "unaided",
      peeked: [],
    });
    // 답이 영어인 활동에 그 영어 낱말을 눌렀다는 것만으로는 닿지 않는다
    const m6 = deskOf("m6");
    const verb = stepsOf([m1, "seen", m6], [m6, "drinks", m6]);
    expect(itemOn(verb, 2, [peek(1, "m1", "s3", "drinks")]).peeked).toEqual([]);
  });
  it("문장은 id 가 아니라 그 종이에 놓였던 글의 영어로 견준다", () => {
    const lunch = storyOf("Lunch", [
      ["We eat rice.", "우리는 밥을 먹어요."],
      ["My brother drinks milk.", "우리 형은 우유를 마셔요."],
      ["We go home.", "우리는 집에 가요."],
    ]);
    const news = madeOf("t1", fakeStage("story", lunch), lunch);
    const steps = stepsOf(
      [m1, "seen", news],
      [news, "seen", m3],
      [m3, "right", m3],
    );
    const s3 = peek(2, "t1", "s3");
    const same = peek(2, "t1", "s2");
    expect(itemOn(steps, 3, [s3, same]).peeked).toEqual([same]);
  });
  it("새 문장으로 묻는 활동은 그 새 문장만 본다. 낱말이 겹치는 오늘 글의 문장은 닿지 않는다", () => {
    const steps = stepsOf([m1, "seen", m9], [m9, "right", m9]);
    for (const { id } of STORY.sentences)
      expect(itemOn(steps, 2, [peek(1, "m1", id)]).outcome, id).toBe("unaided");
    expect(itemOn(steps, 2, [peek(1, "m9", "s1")]).outcome).toBe("aided");
  });

  it("답이 든 문장을 앱이 모르는 활동에서는, 편 뜻이 답을 알려 줄 때만 닿는다", () => {
    const all = STORY.sentences.map(({ id }) => peek(1, "m1", id));
    const idsOn = (desk: Desk1, did: string, peeks: PeekNote[]) =>
      itemOn(
        stepsOf([m1, "seen", desk], [desk, did, desk]),
        2,
        peeks,
      ).peeked?.map((p) => p.sentenceId);
    const whole = madeOf(
      "t1",
      fakeStage("choose", {
        stemEn: null,
        stemKo: "이 이야기는 무엇을 말하나요?",
        options: ["우유를 마셔요", "산에 올라가요"],
        answer: "우유를 마셔요",
      }),
    );
    expect(idsOn(whole, "right", all)).toEqual(["s3"]);
    // 한 글자인 답은 아무 글에나 들어 있어 그것만으로 닿는다고 보지 않는다
    const who = madeOf(
      "t1",
      fakeStage("choose", {
        stemEn: null,
        stemKo: "누구의 이야기인가요?",
        options: ["형", "개"],
        answer: "형",
      }),
    );
    expect(idsOn(who, "right", all)).toEqual([]);
    // 규칙에 답 문장이 적히지 않은 쓰기(m7)와, 적힌 쓰기(m15)
    expect(idsOn(m7, "형은 바빠요", all)).toEqual([]);
    expect(idsOn(m15, "버스를 타요", all)).toEqual(["s5"]);
    // 새 글 전체를 묻는 활동도 그 글의 모든 문장으로 넓히지 않는다
    const luna = storyOf("Luna", [
      ["Luna eats stars.", "루나는 별을 먹어요."],
      ["Luna sleeps on the moon.", "루나는 달에서 잠을 자요."],
    ]);
    const read = madeOf("t2", fakeStage("story", luna), luna);
    const where = madeOf(
      "t3",
      fakeStage("choose", {
        stemEn: null,
        stemKo: "루나는 어디에서 쉬나요?",
        options: ["달에서", "집에서"],
        answer: "달에서",
      }),
      luna,
    );
    const steps = stepsOf(
      [m1, "seen", read],
      [read, "seen", where],
      [where, "right", where],
    );
    const { peeked, outcome } = itemOn(steps, 3, [
      peek(2, "t2", "s1"),
      peek(2, "t2", "s2"),
    ]);
    expect(peeked).toEqual([peek(2, "t2", "s2")]);
    expect(outcome).toBeNull();
  });

  it("선생님이 답이 든 문장을 적은 만든 활동은 그 문장만 본다. 결과는 정하지 않고 도움으로만 적는다", () => {
    const stage = fakeStage("choose", {
      stemEn: null,
      stemKo: "형은 언제 일어나요?",
      options: ["일찍", "늦게"],
      answer: "일찍",
    });
    const made = madeOf("t1", stage);
    const steps = stepsOf([m1, "seen", made], [made, "right", made]);
    const put = {
      ...(steps[0] as DidStep),
      output: { stage, answerSentenceId: "s1" },
    } as DidStep;
    const all = ["s1", "s6"].map((id) => peek(1, "m1", id));
    expect(itemOn([put, steps[1] as DidStep], 2, all)).toMatchObject({
      outcome: null,
      priorHelp: true,
      helps: [told(1)],
      peeked: [all[0]],
    });
  });
});

describe("옛 꼴의 기록", () => {
  const s5: LivePeek = { deskId: "m1", sentenceId: "s5" };
  const rows = (...peeked: (LivePeek[] | undefined)[]) =>
    stepsOf([m1, "seen", m2], [m2, "right", m3], [m3, "right", m3]).map(
      (step, i) => {
        const own = peeked[i];
        return own
          ? { ...step, input: { ...step.input, peeked: own } as LiveAct }
          : step;
      },
    );

  it("input.peeked 는 그 입력 바로 앞에 편 문장 뜻으로 풀어 같은 가름을 탄다", () => {
    const { items, peekCounts } = recapWith(rows([], [s5, s5], [s5]));
    expect(items[1]).toMatchObject({
      outcome: "aided",
      helps: [told(1)],
      peeked: [{ ...s5, afterTurn: 1 }],
    });
    expect(items[2]).toMatchObject({ outcome: "unaided", peeked: [] });
    expect(peekCounts).toEqual(countsOf({ direct: 1, review: 1 }));
  });
  it("알리지 않은 차례가 든 동안만 모른다고 한다", () => {
    const { items, peekCounts } = recapWith(rows([s5], undefined, []));
    expect(items.map((i) => i.peeked)).toEqual([[], null, []]);
    expect(items.map((i) => i.peekedBefore)).toEqual([
      [],
      [{ ...s5, afterTurn: 0 }],
      null,
    ]);
    expect(peekCounts).toBeNull();
  });
  it("목록도 input.peeked 도 없는 기록은 null 이고, 셈은 열람이 없는 수업과 같다", () => {
    const steps = rows();
    const old = recapWith(steps);
    expect(old.peekCounts).toBeNull();
    expect(old.items.map((i) => i.peeked)).toEqual([null, null, null]);
    const none = recapWith(steps, []);
    expect(old.totals).toEqual(none.totals);
  });
});

describe("길 /api/peek", () => {
  const inOrder =
    (...replies: Parameters<typeof liveWireOf>[0][]): Answer =>
    ({ step: no }) =>
      liveWireOf(replies[no - 1] ?? {});
  const chainOf = (s: Served, view: LiveView) =>
    JSON.parse(readIn(s, view, "chains/lesson.json")) as Pick<
      LiveChain,
      "steps"
    > & {
      peeks: PeekNote[];
    };
  const send = async (
    s: Served,
    { lessonId }: Pick<LiveView, "lessonId">,
    ...peeks: LivePeek[]
  ) => {
    const res = await s.post("/api/peek", { lessonId, peeks });
    expect(res.status).toBe(204);
  };
  const bare = ({ at: _, ...note }: PeekNote) => note;

  it("본문을 본다: 앞의 50개만 받고, 긴 것과 빈 문장은 버리고, 꼴이 다르면 받지 않는다", () => {
    const read = (peeks: unknown) => readPeeks({ lessonId: "a", peeks }).peeks;
    const many = Array.from({ length: 51 }, (_, i) => peek(0, "m1", `s${i}`));
    expect(read(many)).toEqual(many.slice(0, 50));
    const long = "가".repeat(41);
    const good = peek(0, "m1", "", "early");
    expect(
      read([
        peek(0, long, "s1"),
        peek(0, "m1", long),
        peek(0, "m1", "s1", long),
        peek(0, "m1", ""),
        good,
      ]),
    ).toEqual([good]);
    for (const bad of [
      undefined,
      {},
      [{ deskId: "m1" }],
      [{ ...good, word: 1 }],
    ])
      expect(() => read(bad)).toThrow(Refused);
  });

  it("열린 수업이 없거나 다른 수업이거나 끝난 수업이면 버리고 204 다", async () => {
    const s = await serve({}, { answer: inOrder({ useMaterial: "m2" }) });
    const s5 = peek(0, "m1", "s5");
    await send(s, { lessonId: "live-1" }, s5);
    const view = await s.start();
    await send(s, { lessonId: "live-1" }, s5);
    expect(chainOf(s, view).peeks).toEqual([]);
    const { recap } = await s.end(view);
    expect(recap?.peekCounts).toEqual(countsOf({}));
    const before = readIn(s, view, "chains/lesson.json");
    await send(s, view, s5);
    expect(readIn(s, view, "chains/lesson.json")).toBe(before);
  });

  it("차례를 받은 입력까지로 맞추고, 같은 것은 한 번만, 받은 때와 함께 적는다. 기다리는 동안에도 받는다", async () => {
    let reply = () => {};
    const wait = new Promise<void>((done) => {
      reply = done;
    });
    const s = await serve(
      {},
      {
        answer: async () => {
          await wait;
          return liveWireOf({ useMaterial: "m2" });
        },
      },
    );
    const view = await s.start();
    const { afterTurn: _, ...bus } = peek(0, "m1", "s5");
    await send(s, view, peek(9, "m1", "s1"), peek(-3, "m1", "s1"), bus);
    await s.post("/api/act", fitting(view));
    await send(s, view, peek(9, "m1", "s1"), bus, peek(0, "m1", "s5"));
    await send(s, view, peek(1, "m1", "s1", "early"));
    // 기다리는 중에 편 것은 다른 열람이다. 참이 아닌 값은 적지 않는다
    const waited = { ...peek(1, "m1", "s5"), waiting: true };
    await send(s, view, waited, waited, { ...waited, waiting: false });
    await send(s, view, { ...waited, waiting: "네" } as unknown as LivePeek);
    // 기다리는 중에만 편 것은 기록의 표에 그렇게 적힌다(같은 차례에 다시 알려진 s5 는 뒤의 것 하나로 적힌다)
    const alone = { ...peek(1, "m1", "s2"), waiting: true };
    await send(s, view, alone);
    // 응답을 옮기는 중에는 되살릴 파일만 쓰고, 기록 글은 그 차례가 끝날 때 만든다
    expect(chainOf(s, view).peeks?.map(bare)).toContainEqual(waited);
    reply();
    await s.settled();
    const { peeks } = chainOf(s, view);
    expect(peeks?.map(bare)).toEqual([
      peek(0, "m1", "s1"),
      peek(0, "m1", "s5"),
      peek(1, "m1", "s1"),
      peek(1, "m1", "s5"),
      peek(1, "m1", "s1", "early"),
      waited,
      alone,
    ]);
    expect(peeks?.every((p) => (p.at ?? 0) > 0)).toBe(true);
  });

  it("2,000개를 넘으면 버리고 기록에 한 줄 남긴다", async () => {
    const s = await serve();
    const view = await s.start();
    for (let i = 0; i < 41; i++)
      await send(
        s,
        view,
        ...Array.from({ length: 50 }, (_, k) => peek(0, "m1", `s${i}-${k}`)),
      );
    expect(chainOf(s, view).peeks).toHaveLength(2000);
  }, 30_000);

  it("서버를 다시 띄워도 목록이 이어지고, 걸음 · 표 · 셈 · 끝 종이에 남는다", async () => {
    const answer = inOrder({ useMaterial: "m2" }, { useMaterial: "m3" });
    const s = await serve({}, { answer });
    let view = await s.start();
    await send(s, view, peek(0, "m1", "s5"), peek(0, "m1", "s1", "wake up"));
    view = (await step(s, fitting(view))).after;
    await send(s, view, peek(1, "m1", "s5"));
    await s.close();
    const again = await serve({ root: s.root }, { answer });
    view = (await step(again, fitting(await again.state()))).after;
    // 마지막 입력 뒤에 편 것도 남는다
    await send(again, view, peek(2, "m1", "s5"));
    const { recap } = await again.end(view);
    expect(recap?.items.at(-1)).toMatchObject({
      deskId: "m2",
      outcome: "aided",
      helps: [told(1)],
      peeked: [peek(1, "m1", "s5")],
      peekedBefore: [peek(0, "m1", "s5")],
    });
    expect(recap?.peekCounts).toEqual({
      direct: 1,
      before: 1,
      review: 1,
      other: 1,
    });
  });

  it("입력에 실려 온 옛 꼴도 끝 종이의 셈에 든다", async () => {
    const answer = inOrder({ useMaterial: "m2" }, {});
    const s = await serve({}, { answer });
    const s5: LivePeek = { deskId: "m1", sentenceId: "s5" };
    let view = await s.start();
    view = (await step(s, { ...fitting(view), peeked: [s5, s5] })).after;
    await s.close();
    const again = await serve({ root: s.root }, { answer });
    view = (await step(again, fitting(await again.state()))).after;
    const { recap } = await again.end(view);
    expect(recap?.items.at(-1)).toMatchObject({
      outcome: "unaided",
      peekedBefore: [{ ...s5, afterTurn: 0 }],
    });
    expect(recap?.peekCounts).toEqual(countsOf({ before: 1 }));
  });

  it("선생님에게 보내는 요청과 수업 도중의 화면은 열람이 있든 없든 같다", async () => {
    const script = inOrder(
      { useMaterial: "m2" },
      { useMaterial: "m4" },
      { useMaterial: "m15" },
      { useMaterial: "m3" },
      {},
      { useMaterial: "m9" },
      {},
    );
    const run = async (isPeeking: boolean) => {
      const s = await serve({}, { answer: script });
      let view = await s.start();
      const seen: unknown[] = [];
      for (let i = 0; i < 7; i++) {
        const deskId = view.desk?.id ?? "";
        if (isPeeking)
          await send(
            s,
            view,
            ...STORY.sentences.map((l) => peek(i, "m1", l.id)),
            peek(i, "m1", "s5", "take"),
            peek(i, deskId, "s1"),
          );
        const act: LiveAct =
          i === 4 ? { kind: "stuck", ...at(view) } : fitting(view);
        const old = isPeeking ? { peeked: [peek(0, deskId, "s5")] } : {};
        const { now, after } = await step(s, { ...act, ...old });
        view = after;
        for (const v of [now, after]) {
          const { lessonId, pending, ...rest } = v;
          seen.push(rest);
        }
      }
      const { recap } = await s.end(view);
      return { seen, recap, bodies: s.calls.map((c) => c.body) };
    };
    const [none, all] = [await run(false), await run(true)];
    expect(JSON.stringify(all.bodies)).toBe(JSON.stringify(none.bodies));
    expect(all.bodies).toHaveLength(7);
    expect(all.seen).toEqual(none.seen);
    expect(none.recap?.totals.unaided).toBeGreaterThan(0);
    expect(all.recap?.totals.unaided).toBe(0);
  });
});
