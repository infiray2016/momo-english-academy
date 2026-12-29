import { afterEach, describe, expect, it } from "vitest";
import type { DidStep, LiveChain } from "@/core/tutor/reading/chain";
import type {
  LiveAct,
  LivePeek,
  LiveRecapItem,
  LiveView,
} from "@/core/tutor/reading/contract";
import { type Desk1, openTable1 } from "@/core/tutor/reading/desk";
import { eventOfLive, readAct } from "@/core/tutor/reading/input";
import { recapOf } from "@/core/tutor/reading/recap";
import { Refused } from "@/core/tutor/reading/shape";
import { oneTaskOf } from "@/core/tutor/reading/task";
import { MATERIALS } from "../fixtures/tutor/engine/base-material";
import { inBasePack, loadLiveSource } from "../fixtures/tutor/engine/base-pack";
import { liveWireOf } from "../fixtures/tutor/engine/fake-teacher";
import { fakeStage } from "../fixtures/tutor/engine/fake-wire";
import { STORY } from "../fixtures/tutor/engine/past-material";
import {
  type Answer,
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
const chainOf = (s: Served, view: LiveView) =>
  JSON.parse(readIn(s, view, "chains/lesson.json")) as LiveChain;
/** 대본의 차례대로 답한다. */
const inOrder =
  (...replies: ReturnType<typeof liveWireOf>[]): Answer =>
  ({ step: no }) =>
    replies[no - 1];

const peek = (deskId: string, sentenceId: string): LivePeek => ({
  deskId,
  sentenceId,
});

describe("뜻을 펴 본 기록", () => {
  const seen = { kind: "seen", words: [], seconds: 1 };
  const base = { lessonId: "a", deskId: "m1", turn: 1, clickedAt: 1 };
  it("없어도 받고, 50개를 넘으면 앞의 50개만 받는다. id 가 길면 받지 않는다.", () => {
    const read = (peeked?: unknown) => readAct({ ...seen, ...base, peeked });
    expect(read().peeked).toBeUndefined();
    const many = (n: number) =>
      Array.from({ length: n }, (_, i) => peek("m1", `s${i}`));
    expect(read(many(50)).peeked).toEqual(many(50));
    expect(read(many(51)).peeked).toEqual(many(50));
    for (const bad of [[peek("m1", "s".repeat(41))], [{ deskId: "m1" }]])
      expect(() => read(bad)).toThrow(Refused);
  });

  // 여기부터는 걸음을 손으로 적어 셈만 본다
  const shelf = new Map(MATERIALS.map((m) => [m.id, m]));
  const deskOf = (id: string): Desk1 => ({
    ...openTable1(shelf, id, STORY).desk,
    ...(id === "m7" ? { story: STORY } : {}),
  });
  const [m1, m2, m5, m7] = ["m1", "m2", "m5", "m7"].map(deskOf) as [
    Desk1,
    Desk1,
    Desk1,
    Desk1,
  ];
  type Given = { kind: LiveAct["kind"]; [key: string]: unknown };
  type Row = [Desk1, Given, Desk1, LivePeek[]?];
  const stepsOf = (...rows: Row[]): DidStep[] =>
    rows.map(([desk, given, deskAfter, peeked], i) => {
      const turn = i + 1;
      const input = {
        ...given,
        ...base,
        deskId: desk.id,
        turn,
        ...(peeked ? { peeked } : {}),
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
  const SEEN: Given = { kind: "seen", words: [], seconds: 1 };
  const TALK: Given = { kind: "talk", text: "네" };
  const how = m2.stage.kind === "choose" ? (m2.stage.choose?.answer ?? "") : "";
  const ride: Given = { kind: "answer", answer: how, text: how, seconds: 1 };
  const lastOf = (steps: DidStep[]) =>
    recapOf(steps, m1, "person", source).items.at(-1) as LiveRecapItem;

  it("그 활동이 처음 놓인 뒤부터 그 입력까지 편 것 가운데 답이 든 문장만 모은다. 덮인 동안의 것도 든다", () => {
    const rows = (...peeks: (LivePeek[] | undefined)[]): Row[] => [
      [m1, SEEN, m2, peeks[0]],
      [m2, TALK, m5, peeks[1]],
      [m5, SEEN, m2, peeks[2]],
      [m2, ride, m2, peeks[3]],
    ];
    const s5 = peek("m1", "s5");
    const other = [peek("m1", "s2")];
    const itemWith = (...peeks: (LivePeek[] | undefined)[]) =>
      lastOf(stepsOf(...rows(...peeks)));
    for (const afterTurn of [1, 2, 3]) {
      const peeks: LivePeek[][] = [[], [], [], []];
      peeks[afterTurn] = [s5, ...other];
      const { peeked, outcome } = itemWith(...peeks);
      expect(peeked).toEqual([{ ...s5, afterTurn }]);
      expect(outcome).toBe("aided");
    }
    const none = itemWith([], [], [], []);
    expect(none).toMatchObject({ peeked: [], outcome: "unaided" });
    expect(itemWith(other, [], other, [])).toEqual(none);
    expect(itemWith([s5], [], [], [])).toMatchObject({
      peeked: [],
      outcome: "unaided",
    });
    // 알리지 않은 차례가 있으면 펴지 않았다고 말하지 않는다. 놓이기 전의 차례는 상관없다
    expect(itemWith([], undefined, other, []).peeked).toBeNull();
    expect(itemWith(undefined, [], other, []).peeked).toEqual([]);
  });

  it("쓴 글은 실제로 편 문장의 뜻과만 견준다. 알리지 않은 기록은 지금까지와 같다", () => {
    const bus = { kind: "write", text: "형은 버스를 타고 학교에 가요" };
    const tapOf = (first?: LivePeek[], then?: LivePeek[]) =>
      lastOf(
        stepsOf(
          [m1, SEEN, m7, first],
          [m7, { ...bus, seconds: 1 } as Given, m7, then],
        ),
      ).written;
    const old = tapOf();
    expect(old?.overlap.tap).toMatchObject({ from: "tap", share: 1 });
    const none = tapOf([], []);
    expect(none).toMatchObject({ match: "none", at: null });
    expect(none?.overlap.tap).toBeNull();
    const other = tapOf([peek("m1", "s2")], []);
    expect(other?.overlap.tap?.share ?? 0).toBeLessThan(0.5);
    const line = STORY.sentences.find((l) => l.ko.includes("버스"));
    const own = tapOf([], [peek("m7", line?.id ?? "")]);
    expect(own).toMatchObject({
      match: "none",
      at: { from: "tap", deskId: "m7" },
      overlap: { tap: { deskId: "m7", share: 1 } },
    });
  });

  it("같은 활동이 새 글과 함께 다시 놓이면, 앞의 글에서 편 문장을 새 글의 문장으로 세지 않는다", () => {
    const luna = {
      title: "Luna",
      glossary: [],
      sentences: [
        { id: "s1", en: "Luna eats stars.", ko: "루나는 별을 먹어요." },
        {
          id: "s2",
          en: "Luna sleeps on the moon.",
          ko: "루나는 달에서 잠을 자요.",
        },
      ],
    };
    const again = { ...m7, story: luna };
    const wrote = (text: string): Given => ({
      kind: "write",
      text,
      seconds: 1,
    });
    const s2 = peek("m7", "s2");
    const stepsWith = (then: LivePeek[]) =>
      stepsOf(
        [m1, SEEN, m7, []],
        [m7, wrote("형은 아침에 일찍 일어나요"), m1, [s2]],
        [m1, SEEN, again, []],
        [again, wrote("루나는 달에서 잠을 자요"), again, then],
      );
    const none = lastOf(stepsWith([]));
    expect(none.peeked).toEqual([]);
    expect(none.written).toMatchObject({ match: "none", at: null });
    expect(none.written?.overlap.tap?.text).not.toBe(luna.sentences[1]?.ko);
    // 새 글에서도 폈으면 그 뜻이다
    expect(lastOf(stepsWith([s2])).written).toMatchObject({
      at: { from: "tap", deskId: "m7" },
      overlap: { tap: { share: 1 } },
    });
  });

  it("서버를 거쳐 걸음과 끝 종이에 남고, 되살려도 같으며, 선생님에게는 보내지 않는다", async () => {
    const answer = inOrder(liveWireOf({ useMaterial: "m2" }), liveWireOf({}));
    const s = await serve({}, { answer });
    const s5 = peek("m1", "s5");
    let view = await s.start();
    view = (await step(s, { ...fitting(view), peeked: [s5, s5] })).after;
    await s.close();
    const again = await serve({ root: s.root }, { answer });
    view = (await step(again, { ...fitting(view), peeked: [s5] })).after;
    const { recap } = await again.end(view);
    expect(recap?.items.map((i) => i.peeked)).toEqual([
      [],
      [{ ...s5, afterTurn: 1 }],
    ]);
    const { steps } = chainOf(again, view);
    expect(steps[0]?.input.peeked).toEqual([s5, s5]);
    for (const { body } of [...s.calls, ...again.calls])
      expect(JSON.stringify(body.messages)).not.toMatch(
        /peek|편 뜻|뜻을 편|펴 본/,
      );
  });
});

describe("과제는 물음 한 곳에만", () => {
  const taskKo = "글을 보고 형이 아침에 하는 일을 골라요.";
  const compare = {
    leftEn: "I drink milk.",
    leftKo: "나는 우유를 마셔요.",
    rightEn: "He drinks milk.",
    rightKo: "그는 우유를 마셔요.",
    focus: ["drink", "drinks"],
    askKo: "어느 낱말이 달라요?",
    answerWord: "drinks",
  };
  const find = (questionKo: string) =>
    fakeStage(
      "find",
      { questionKo, answerId: "s5", demand: "sentence" } as never,
      { taskKo },
    );
  const choose = (stemKo: string) =>
    fakeStage(
      "choose",
      { stemEn: null, stemKo, options: ["가", "나"], answer: "가" },
      { taskKo },
    );

  it("물음이 있는 활동은 지시문을 비우고, 비운 글을 돌려준다", () => {
    for (const stage of [
      choose("형은 학교에 언제 도착하나요?"),
      fakeStage("compare", compare, { taskKo }),
      { kind: "write", taskKo, write: { promptKo: "무엇을 해요?" } } as const,
    ])
      expect(oneTaskOf(stage), stage.kind).toEqual({
        stage: { ...stage, taskKo: null },
        unusedTaskKo: taskKo,
      });
  });
  it("찾기의 물음이 묻기만 할 때만 앱의 글을 잇는다", () => {
    const askOf = (text: string) => {
      const { stage } = oneTaskOf(find(text));
      return stage.kind === "find" ? stage.find?.questionKo : null;
    };
    expect(askOf("형은 학교에 어떻게 가요?")).toBe(
      "형은 학교에 어떻게 가요? 알맞은 문장을 찾아 눌러요.",
    );
    for (const whole of [
      "형이 학교에 가는 법을 알려 주는 문장을 눌러요.",
      "He 로 시작하는 문장을 찾아요.",
      "어느 문장일까요? 찾아서 눌러요.",
      "어느 문장을 눌러 볼까요?",
      "어느 문장을 누를까요?",
    ])
      expect(askOf(whole), whole).toBe(whole);
  });
  it("물음 칸이 없거나 빈 활동은 그대로다", () => {
    for (const stage of [
      find(" "),
      choose(""),
      fakeStage("compare", { ...compare, askKo: null }, { taskKo }),
      fakeStage("note", { linesKo: ["쪽지"], examples: [] }, { taskKo }),
      fakeStage("story", STORY, { taskKo }),
      fakeStage(
        "build",
        { frameEn: null, tiles: ["I"], answerEn: "I", alsoOk: [] },
        { taskKo },
      ),
    ])
      expect(oneTaskOf(stage), stage.kind).toEqual({
        stage,
        unusedTaskKo: null,
      });
  });

  it("책상 · 쪽지 · 끝 종이에는 물음만 있고, 뺀 지시문은 걸음에 남는다. 다시 올려도 같다", async () => {
    const stemKo = "형은 학교에 언제 도착하나요?";
    const s = await serve(
      {},
      {
        answer: inOrder(
          liveWireOf({ stage: choose(stemKo) }),
          liveWireOf({ useMaterial: "m2" }),
          liveWireOf({ useMaterial: "t1" }),
          liveWireOf({}),
        ),
      },
    );
    let view = (await step(s, fitting(await s.start()))).after;
    expect(view.desk).toMatchObject({ id: "t1", stage: { taskKo: null } });
    const first = view.desk;
    view = (await step(s, fitting(view))).after;
    // 준비된 활동은 그대로다
    expect(view.desk?.stage).toEqual(
      MATERIALS.find((m) => m.id === "m2")?.stage,
    );
    view = (await step(s, fitting(view))).after;
    expect(view.desk).toEqual(first);
    view = (await step(s, fitting(view))).after;
    const { recap } = await s.end(view);
    expect(
      recap?.items.map((i) => i.askKo).filter((a) => a === stemKo),
    ).toEqual([stemKo, stemKo]);
    const { steps } = chainOf(s, view);
    expect(steps.map((x) => x.unusedTaskKo)).toEqual([
      taskKo,
      undefined,
      undefined,
      undefined,
    ]);
  });
});
