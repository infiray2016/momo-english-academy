import { afterEach, describe, expect, it } from "vitest";
import type { DidStep } from "@/core/tutor/reading/chain";
import type {
  LiveAct,
  LiveNoReply,
  LiveView,
  Stage1,
} from "@/core/tutor/reading/contract";
import { type Desk1, openTable1 } from "@/core/tutor/reading/desk";
import { eventOfLive } from "@/core/tutor/reading/input";
import { keepOf, trailOf } from "@/core/tutor/reading/keep";
import { recapOf } from "@/core/tutor/reading/recap";
import type { SaidLine } from "@/core/tutor/reading/say";
import { keepTextOf } from "@/core/tutor/reading/teacher-text";
import { englishInKoOf, writtenOf } from "@/core/tutor/reading/written";
import { MATERIALS } from "../fixtures/tutor/engine/base-material";
import { inBasePack, loadLiveSource } from "../fixtures/tutor/engine/base-pack";
import { liveWireOf } from "../fixtures/tutor/engine/fake-teacher";
import { fakeStage } from "../fixtures/tutor/engine/fake-wire";
import { STORY } from "../fixtures/tutor/engine/past-material";
import {
  closeAll,
  fitting,
  readIn,
  step as send,
  serve,
} from "../fixtures/tutor/engine/testkit";

inBasePack();
/** 마지막 걸음에 적힌 것. */
const issuesIn = (s: Parameters<typeof readIn>[0], view: LiveView): string[] =>
  JSON.parse(readIn(s, view, "chains/lesson.json")).steps.at(-1).issues;

const source = loadLiveSource();
const shelf = new Map(MATERIALS.map((m) => [m.id, m]));
const deskOf = (id: string): Desk1 => openTable1(shelf, id, STORY).desk;
const madeOf = (id: string, stage: Stage1): Desk1 => ({
  ...openTable1(new Map([[id, { stage, category: "other" }]]), id, STORY).desk,
  isMade: true,
});
type Bare<T> = T extends unknown
  ? Omit<T, "lessonId" | "deskId" | "turn" | "clickedAt">
  : never;
const TALK = { kind: "talk", text: "네" } as const;
const SEEN: Bare<LiveAct> = { kind: "seen", words: [], seconds: 1 };
const wrote = (text: string) => ({ kind: "write", text, seconds: 1 }) as const;
/** 걸음마다 [책상, 한 일, 그 뒤의 책상, 선생님의 말, 응답 없는 까닭]. 차례 번호는 적힌 차례대로다. */
type Row = [
  Desk1,
  Bare<LiveAct>,
  Desk1,
  DidStep["say"]?,
  (LiveNoReply | null)?,
];
const stepsOf = (...rows: Row[]): DidStep[] =>
  rows.map(([desk, act, deskAfter, say = [], noReply = null], i) => {
    const turn = i + 1;
    const input = {
      ...act,
      lessonId: "live-1",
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
      noReply,
      say,
      help: null,
      point: null,
      deskAfter,
    };
  });
const ko = (text: string) => [{ ko: text, en: null }];
const [m1, m5, m7, m8, m15] = ["m1", "m5", "m7", "m8", "m15"].map(deskOf) as [
  Desk1,
  Desk1,
  Desk1,
  Desk1,
  Desk1,
];
/** 마지막 걸음의 쓴 글을 견준 것. */
const last = (...rows: Row[]) => writtenOf(stepsOf(...rows), rows.length - 1);
/** m7 이 놓인 바로 뒤에 text 를 쓴다. say 는 그때 말풍선에 있는 말이다. */
const right = (text: string, say: DidStep["say"] = [], on = m7) =>
  last([m1, SEEN, on, say], [on, wrote(text), on]);

describe("쓴 글과 보인 글의 견줌", () => {
  it("말풍선에 남은 선생님의 말과 같으면 now 다: 한국어 줄 · 영어 문장 · 그 뜻", () => {
    const line = "맞아요, 형은 버스를 타고 학교에 가요. 잘 찾았어요.";
    expect(right("형은 버스를 타고 학교에 가요", ko(line))).toMatchObject({
      match: "now",
      at: { turn: 1, from: "say", deskId: null, text: line },
    });
    const say = [{ en: "My dog runs fast.", ko: "우리 개는 빨리 달려요." }];
    for (const text of ["my dog runs fast", "우리개는 빨리달려요!!"])
      expect(right(text, say)?.match).toBe("now");
  });
  it("응답 없이 닫힌 걸음 뒤에는 앞 차례의 말이 그대로 보인다", () => {
    const say = ko("형은 버스를 타고 가요.");
    expect(
      last(
        [m1, SEEN, m7, say],
        [m7, TALK, m7, [], "cancelled"],
        [m7, wrote("형은 버스를 타고 가요"), m7],
      ),
    ).toMatchObject({ match: "now", at: { turn: 1, from: "say" } });
  });
  it("그 종이의 물음에 든 문장과, 하던 활동의 쪽지에 보이는 글도 now 다", () => {
    expect(right("He takes the bus to school.", [], m15)).toMatchObject({
      match: "now",
      at: { turn: 1, from: "ask", deskId: "m15" },
    });
    // 물음의 문장에 제 말을 덧붙여도 같은 글이 들어 있다
    expect(right("He takes the bus to school 버스", [], m15)?.match).toBe(
      "now",
    );
    const kept = madeOf(
      "t1",
      fakeStage("choose", {
        stemEn: "My sister ___ to school.",
        stemKo: "우리 언니는 학교에 걸어가요.",
        options: ["walk", "walks"],
        answer: "walks",
      }),
    );
    expect(
      last(
        [m1, SEEN, kept],
        [kept, TALK, m7],
        [m7, wrote("우리 언니는 학교에 걸어가요"), m7],
      ),
    ).toMatchObject({ match: "now", at: { from: "ask", deskId: "t1" } });
  });
  it("오늘 글의 문장과 같으면 earlier 다", () => {
    expect(right("i drink juice")).toMatchObject({
      match: "earlier",
      at: { turn: 0, from: "paper", deskId: "m1", text: "I drink juice." },
    });
  });
  it("앞 차례의 말과 앞에 놓인 종이의 글도 earlier 이고, 가장 나중에 보인 것을 적는다", () => {
    const say = ko("형은 버스를 타고 가요.");
    const bus = wrote("형은 버스를 타고 가요");
    expect(
      last([m1, SEEN, m5, say], [m5, SEEN, m7, ko("좋아요.")], [m7, bus, m7]),
    ).toMatchObject({ match: "earlier", at: { turn: 1, from: "say" } });
    expect(
      last(
        [m1, SEEN, m5],
        [m5, SEEN, m7],
        [m7, wrote("우리 형은 우유를 마셔요"), m7],
      ),
    ).toMatchObject({
      match: "earlier",
      at: { turn: 1, from: "paper", deskId: "m5" },
    });
  });
  it("어디에도 없으면 none 이다. 토씨가 다르면 같은 글이 아니다", () => {
    for (const text of [
      "나는 아침에 빵을 먹어요",
      "형은 버스 타고 학교 가요",
      "My brother drink milk",
    ])
      expect(
        right(text, [
          { en: "My brother drinks milk.", ko: "우리 형은 우유를 마셔요." },
          ...ko("형은 버스를 타고 학교에 가요."),
        ]),
        text,
      ).toMatchObject({ match: "none", at: null });
  });
  it("같은 글이 두 차례에 보였으면 뒤의 차례를 적는다", () => {
    const say = ko("형은 버스를 타고 가요.");
    const m3 = deskOf("m3");
    expect(
      last(
        [m1, SEEN, m5, say],
        [m5, SEEN, m3, say],
        [m3, TALK, m7, ko("좋아요.")],
        [m7, wrote("형은 버스를 타고 가요"), m7],
      ),
    ).toMatchObject({ match: "earlier", at: { turn: 2, from: "say" } });
  });
  it("보인 영어 낱말의 중간에서 끊긴 글은 담긴 것이 아니다", () => {
    const say = [{ en: "My brother drinks milk.", ko: "" }];
    expect(right("My brother drink", say)).toMatchObject({
      match: "none",
      at: null,
    });
    // 낱말의 끝에서 끊긴 것은 담긴 것이다
    expect(right("My brother drinks", say)?.match).toBe("now");
  });
  it("눌러야 보이는 이야기의 뜻과만 같으면 none 이고, 무엇과 같은지를 함께 적는다", () => {
    expect(right("형은 달걀도 먹어요")).toMatchObject({
      match: "none",
      at: {
        turn: 0,
        from: "tap",
        deskId: "m1",
        text: "형은 달걀도 먹어요.",
      },
    });
  });
  it("문장을 고르는 종이에서는 뜻이 펴지지 않으므로 뜻은 이야기를 읽는 종이의 것만 적는다", () => {
    const m4 = deskOf("m4");
    const pick = {
      kind: "answer",
      answer: "s5",
      text: "",
      seconds: 1,
    } as const;
    const found = last(
      [m1, SEEN, m4],
      [m4, pick, m7],
      [m7, wrote("형은 달걀도 먹어요"), m7],
    );
    expect(found?.at).toMatchObject({ turn: 0, from: "tap", deskId: "m1" });
    expect(found?.overlap.tap).toMatchObject({ turn: 0, deskId: "m1" });
  });
  it("글이 놓인 쓰기 종이에서도 눌러야 보이는 뜻은 쓸 때 보이던 글이 아니다", () => {
    const on: Desk1 = { ...m15, story: STORY };
    const bus = "형은 버스를 타고 학교에 가요";
    // 도움 없이 제 말로 바르게 쓴 글이다
    const alone = right(bus, [], on);
    expect(alone).toMatchObject({
      match: "none",
      at: { turn: 1, from: "tap", deskId: "m15", text: `${bus}.` },
    });
    expect(alone?.overlap.now?.from).not.toBe("tap");
    expect(alone?.overlap.tap).toMatchObject({ deskId: "m15", share: 1 });
    // 앞에서 선생님이 같은 말을 했으면 그 말이다
    expect(
      last(
        [m1, SEEN, m5, ko(`${bus}.`)],
        [m5, SEEN, on, ko("좋아요.")],
        [on, wrote(bus), on],
      ),
    ).toMatchObject({ match: "earlier", at: { turn: 1, from: "say" } });
    // 종이에 영어로 놓인 글은 그대로 쓸 때 보이던 글이다
    expect(right("I drink juice.", [], on)).toMatchObject({
      match: "now",
      at: { turn: 1, from: "paper", deskId: "m15" },
    });
  });
  it("너무 짧은 글은 견주지 않는다(null). 짧은 보인 글이 쓴 글에 들어 있는 것도 세지 않는다", () => {
    const say = ko("우유를 마셔요. 버스를 타요. drinks milk");
    for (const text of ["우유를 마셔요", "버스를 타요", "drinks milk", "버스"])
      expect(right(text, say), text).toBeNull();
    // 활동의 보기 "우유를 마셔요"는 여섯 글자다
    expect(
      last(
        [m1, SEEN, m8],
        [
          m8,
          {
            kind: "answer",
            answer: "일찍 일어나요",
            text: "일찍 일어나요",
            seconds: 1,
          },
          m7,
        ],
        [m7, wrote("형은 일찍 일어나고 우유를 마셔요"), m7],
      )?.match,
    ).toBe("none");
  });
  it("글로 쓰는 종이에 쓴 것만 견준다. 끝 종이의 칸은 늘 있다", () => {
    const steps = stepsOf(
      [m1, SEEN, m7, ko("형은 버스를 타고 가요.")],
      [m7, { kind: "talk", text: "형은 버스를 타고 가요" }, m7],
      [m7, { kind: "stuck" }, m7],
      [m7, wrote("형은 버스를 타고 가요"), m7],
    );
    const { items } = recapOf(steps, m1, "person", source);
    expect(items.map((i) => [i.turn, i.written?.match ?? null])).toEqual([
      [1, null],
      [3, null],
      [4, "earlier"],
    ]);
    // 응답의 말이 비어 있으면 말풍선도 비므로 차례 1 의 말은 앞에서 보인 글이다
    for (const item of items) expect(item).toHaveProperty("written");
    // 맞고 틀림은 여전히 정하지 않는다
    expect(items.at(-1)?.outcome).toBeNull();
  });
});

describe("글자 겹침의 정도", () => {
  const BUS = "형은 버스를 타고 학교에 가요.";
  it("쓴 글의 두 글자 묶음 가운데 그 글에도 있는 것의 비율이고, 토씨가 빠져도 드러난다", () => {
    // 형은 은버 버스 스타 타고 고학 학교 교가 가요 가운데 스타 · 교가 둘만 없다
    expect(right("형은 버스 타고, 학교 가요!", ko(BUS))).toEqual({
      match: "none",
      at: null,
      overlap: {
        now: { turn: 1, from: "say", deskId: null, text: BUS, share: 0.778 },
        earlier: null,
        tap: { turn: 0, from: "tap", deskId: "m1", text: BUS, share: 0.778 },
      },
    });
  });
  it("지금 보이던 글과 앞에서 보인 글을 가르고, 같은 글을 두 번 세지 않는다", () => {
    const rows = (last: string): Row[] => [
      [m1, SEEN, m5, ko(BUS)],
      [m5, SEEN, m7, ko(last)],
      [m7, wrote("형은 버스 타고 학교 가요"), m7],
    ];
    expect(last(...rows("좋아요."))?.overlap).toMatchObject({
      now: null,
      earlier: { turn: 1, from: "say", text: BUS },
    });
    const again = last(...rows(BUS))?.overlap;
    expect(again?.now).toMatchObject({ turn: 2, share: 0.778 });
    expect(again?.earlier?.text).not.toBe(BUS);
  });
  it("같은 글이면 1 이고 대소문자를 가리지 않는다. 수가 높아도 match 는 바뀌지 않는다", () => {
    const say = [{ en: "My brother drinks milk.", ko: "" }];
    expect(right("MY BROTHER DRINKS MILK", say)).toMatchObject({
      match: "now",
      overlap: { now: { share: 1 } },
    });
    const near = right("My brother drink milk", say);
    expect(near?.match).toBe("none");
    expect(near?.overlap.now?.share).toBeGreaterThan(0.9);
  });
});

describe("답이 문장의 뜻인 쓰기 활동(m15)의 answerShown", () => {
  const TOLD = ko("맞아요, 형이 버스를 타고 학교에 간다는 문장이에요.");
  const wroteOn = (desk: Desk1, say: DidStep["say"]) =>
    stepsOf(
      [m1, SEEN, desk, say],
      [desk, wrote("형은 버스 타고 학교 가요"), desk],
    );
  const itemIn = (steps: DidStep[]) =>
    recapOf(steps, m1, "person", source).items.at(-1);

  it("뜻이 말에 보인 채로 쓰면 참이고, 맞고 틀림은 비워 둔다", () => {
    expect(itemIn(wroteOn(m15, TOLD))).toMatchObject({
      outcome: null,
      answerShown: true,
      priorHelp: true,
    });
    const line = [
      {
        en: "He takes the bus to school.",
        ko: "형은 버스를 타고 학교에 가요.",
      },
    ];
    expect(itemIn(wroteOn(m15, line))?.answerShown).toBe(true);
  });
  it("영어 문장만 말했거나 다른 문장의 뜻이면 거짓이다. 물음에 이미 적힌 영어는 답이 아니다", () => {
    for (const text of [
      "'He takes the bus to school.'을 찾아 눌렀네요.",
      "우리 형은 우유를 마셔요.",
    ])
      expect(itemIn(wroteOn(m15, ko(text)))?.answerShown, text).toBe(false);
  });
  it("쓴 뒤에 나온 말은 세지 않는다", () => {
    const steps = stepsOf([m1, SEEN, m15], [m15, wrote("버스"), m15, TOLD]);
    expect(itemIn(steps)?.answerShown).toBe(false);
  });
  it("답을 앱이 모르는 쓰기 활동은 거짓이고 견줌만 남는다", () => {
    const made = madeOf("t1", {
      kind: "write",
      taskKo: null,
      write: { promptKo: "무슨 이야기예요?" },
    });
    for (const desk of [m7, made]) {
      const item = itemIn(wroteOn(desk, TOLD));
      expect(item?.answerShown).toBe(false);
      expect(item?.written?.match).toBe("none");
    }
  });
  it("수업 도중의 화면과 선생님에게 보내는 글은 바뀌지 않는다", () => {
    const [first, second] = wroteOn(m15, TOLD) as [DidStep, DidStep];
    const { shownAt, meaningShownAt } = keepOf([first]);
    expect([...meaningShownAt]).toEqual([["m15", 1]]);
    expect(shownAt.size).toBe(0);
    const talking = { ...second, ...stepsOf([m15, TALK, m15])[0] } as DidStep;
    expect(keepTextOf([first], talking)).not.toContain("답이 보인");
    expect(keepTextOf([first, second], talking)).not.toContain("답이 보인");
    const trail = trailOf(
      wroteOn(m15, TOLD).map((s) => ({ ...s, live: [] })) as never,
    );
    expect(trail.map((t) => t.desk.answerShown)).toEqual([false, false]);
  });
});

describe("한국어를 적는 칸의 영어 문장", () => {
  const talk = (talkKo: string): SaidLine[] => [
    { talkKo, en: "", meaningKo: "" },
  ];
  it.each([
    [
      "My brother drinks milk. 는 형이 마시는 것이라 drinks 예요.",
      ["My brother drinks milk."],
    ],
    ["'He eats an egg, too.'를 눌렀네요.", ["He eats an egg, too."]],
    [
      "I drink juice. 는 나이고, Our dog runs! 는 개예요.",
      ["I drink juice.", "Our dog runs!"],
    ],
    // 문장 부호가 없어도 재료에 있는 문장이거나, 말이 문장이라고 부른 것
    ["my brother drinks milk 는 형 이야기예요.", ["my brother drinks milk"]],
    ["맞아요, I water 문장은 내가 마시는 것이에요.", ["I water"]],
    ["Good job!", ["Good job!"]],
  ])("말의 한국어 줄에서 찾는다: %s", (text, found) => {
    expect(englishInKoOf(talk(text))).toEqual([
      `한국어 말의 줄에 영어 문장이 들어 있다: ${found.map((f) => `"${f}"`).join(", ")}`,
    ]);
  });
  it.each([
    "그래서 drinks 예요.",
    "He 는 앞에 나온 형이고, takes the bus 는 '버스를 탄다'예요.",
    "My brother 를 또 말하지 않고 He 라고 줄여 쓴 거예요.",
    "'버스를 타요'는 takes the bus.",
    "이 문장은 고양이가 마시는 것이라 drinks 예요.",
    "My brother 문장은 drinks 예요.",
    "",
  ])("영어 낱말이나 이어진 말을 섞은 것은 잡지 않는다: %s", (text) => {
    expect(englishInKoOf(talk(text))).toEqual([]);
  });
  it("뜻을 적는 칸은 따로 적는다. 영어 칸의 문장은 잡지 않는다", () => {
    const line = { talkKo: "들어 봐요.", en: "My dog runs." };
    expect(
      englishInKoOf([{ ...line, meaningKo: "우리 개는 달려요." }]),
    ).toEqual([]);
    expect(englishInKoOf([{ ...line, meaningKo: "My dog runs" }])).toEqual([
      '영어 문장의 뜻을 적는 칸에 영어 문장이 들어 있다: "My dog runs"',
    ]);
  });
});

describe("끝 종이의 '다음에 다시 볼 것'에 남는 글", () => {
  const WHY = "이제 그만하고 싶다고 해서 다음 수업에서 다시 본다";
  type Kept = NonNullable<NonNullable<DidStep["output"]>["kept"]>;
  const LET_GO: Kept = { decision: "let_go", whyKo: ` ${WHY} ` };
  const [m2, m3] = ["m2", "m3"].map(deskOf) as [Desk1, Desk1];
  /** 마지막 걸음에서 선생님이 kept 를 적고 맺은 수업의 unfinished. */
  const leftIn = (
    kept: Kept,
    rows: Row[],
    closing: DidStep["closing"] = "offered",
  ) => {
    const steps = stepsOf(...rows);
    const end = steps.pop() as DidStep;
    const all = [...steps, { ...end, output: { kept }, closing }];
    return recapOf(all, m1, "teacher", source).unfinished.map((u) => [
      u.deskId,
      u.state,
      u.whyKo,
    ]);
  };

  it("맺는 차례의 let_go 까닭이 책상에 놓인 활동에 남고, 상태는 kept 그대로다", () => {
    const rows: Row[] = [
      [m1, SEEN, m2],
      [m2, TALK, m2],
    ];
    expect(leftIn(LET_GO, rows)).toEqual([["m2", "kept", WHY]]);
    // 까닭이 비었거나, 정한 것이 없다고 적었거나, 맺는 차례가 아니면 비워 둔다
    expect(leftIn({ ...LET_GO, whyKo: " " }, rows)[0]?.[2]).toBeNull();
    expect(leftIn({ ...LET_GO, decision: "none" }, rows)[0]?.[2]).toBeNull();
    expect(leftIn(LET_GO, rows, "none")[0]?.[2]).toBeNull();
  });
  it("마치자고 권한 차례에 처음 놓인 활동은 아이가 만난 활동이다", () => {
    const rows: Row[] = [[m1, SEEN, m2]];
    const NONE: Kept = { decision: "none", whyKo: "" };
    expect(leftIn(NONE, rows, "offered")).toEqual([["m2", "kept", null]]);
  });
  it("그 까닭이 앞서 지키던 활동을 내려놓는 데 쓰였으면 책상의 활동에는 적지 않는다", () => {
    expect(
      leftIn(LET_GO, [
        [m1, SEEN, m2],
        [m2, TALK, m3],
        [m3, TALK, m3],
      ]),
    ).toEqual([
      ["m3", "kept", null],
      ["m2", "letGo", WHY],
    ]);
  });
  it("기다리는 활동이 있을 때 맺는 차례의 later 까닭은 책상에 놓인 활동의 것이 아니다", () => {
    const LATER: Kept = { decision: "later", whyKo: WHY };
    const left = leftIn(LATER, [
      [m1, SEEN, m2],
      [m2, TALK, m3],
      [m3, TALK, m3],
    ]);
    expect(left.find(([id]) => id === "m3")?.[2]).toBeNull();
    // 기다리는 활동이 없으면 later 의 까닭도 책상에 놓인 활동에 남는다
    expect(
      leftIn(LATER, [
        [m1, SEEN, m2],
        [m2, TALK, m2],
      ]),
    ).toEqual([["m2", "kept", WHY]]);
  });
  it("모르겠다고 한 활동을 떠나며 적은 까닭은 다시 놓인 활동의 것이 아니다", () => {
    expect(
      leftIn(LET_GO, [
        [m1, SEEN, m2],
        [m2, TALK, m3],
        [m3, { kind: "stuck" }, m2],
      ]),
    ).toEqual([["m2", "kept", null]]);
  });

  it("쪽지는 예문의 영어로 적고, 활동의 목록과 다시 볼 것의 글이 같다. 예문이 없으면 쪽지의 줄이다", () => {
    const m18 = deskOf("m18");
    const bare = madeOf(
      "t1",
      fakeStage("note", {
        linesKo: ["첫 줄이에요.", "둘째 줄이에요."],
        examples: [],
      }) as Stage1,
    );
    for (const [desk, text] of [
      [m18, "I drink juice. / My brother drinks milk."],
      [bare, "첫 줄이에요. 둘째 줄이에요."],
    ] as const) {
      const steps = stepsOf([m1, SEEN, desk], [desk, { kind: "stuck" }, desk]);
      const { items, left } = recapOf(steps, m1, "person", source);
      expect(items.at(-1)).toMatchObject({ outcome: "dontKnow", askKo: text });
      expect(left).toEqual([text]);
    }
  });
});

describe("서버를 거친 기록", () => {
  afterEach(closeAll);
  const EN = "My brother drinks milk.";
  const NOTE = `한국어 말의 줄에 영어 문장이 들어 있다: "${EN}"`;
  const say = [
    { talkKo: `${EN} 는 형 이야기예요.`, en: "", meaningKo: "" },
    { talkKo: "형은 버스를 타고 학교에 가요.", en: "", meaningKo: "" },
  ];

  it("찾은 것과 견준 것이 걸음과 끝 종이에 남고, 선생님을 다시 부르지 않는다", async () => {
    const s = await serve(
      {},
      {
        answer: () => liveWireOf({ useMaterial: "m15", lines: say }),
      },
    );
    const { after } = await send(s, fitting(await s.start()));
    expect(after.desk?.id).toBe("m15");
    expect(issuesIn(s, after)).toContain(NOTE);
    // 답이 말에 보였어도 수업 도중의 화면은 그대로다
    expect(after.desk?.answerShown).toBe(false);
    const { after: next } = await send(s, {
      ...fitting(after),
      kind: "write",
      text: "형은 버스를 타고 학교에 가요",
      seconds: 1,
    } as LiveAct);
    expect(s.calls).toHaveLength(2);
    const { recap } = await s.end(next);
    expect(recap?.items.at(-1)).toMatchObject({
      deskId: "m15",
      outcome: null,
      answerShown: true,
      written: { match: "now", at: { turn: 1, from: "say", deskId: null } },
    });
    expect(JSON.parse(readIn(s, next, "recap.json"))).toEqual(recap);
  });
});

describe("재료의 뜻으로 바뀐 줄", () => {
  afterEach(closeAll);
  it("아이에게 보이지 않은 뜻 칸의 영어 문장도 걸음에 남는다", async () => {
    const EN = "My brother drinks milk.";
    const NOTE = `영어 문장의 뜻을 적는 칸에 영어 문장이 들어 있다: "${EN}"`;
    const lines = [{ talkKo: "이 문장이에요.", en: EN, meaningKo: EN }];
    const s = await serve({}, { answer: () => liveWireOf({ lines }) });
    const { after } = await send(s, fitting(await s.start()));
    expect(after.say.at(-1)).toMatchObject({
      meaningKo: "우리 형은 우유를 마셔요.",
      meaningFrom: "material",
    });
    expect(issuesIn(s, after).filter((i) => i === NOTE)).toHaveLength(1);
    expect(s.calls).toHaveLength(1);
  });
});
