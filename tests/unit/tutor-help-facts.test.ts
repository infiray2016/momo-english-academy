// 도움을 답이 든 글의 문장마다 세는 셈과, 선생님이 짚은 곳이 종이에 그려지는지. 시제품 read1-exp 의 시험 가운데 엔진이 쓰는 함수의 것이다.
import { expect, it } from "vitest";
import { causesOf } from "@/core/tutor/reading/causes";
import {
  type Act1,
  type Desk1,
  eventOf,
  judge1,
  openTable1,
  pointedOn,
} from "@/core/tutor/reading/desk";
import { outcome1Of } from "@/core/tutor/reading/facts";
import type { FactStep1 } from "@/core/tutor/reading/spots";
import { parseTurn1, type Stage1 } from "@/core/tutor/reading/turn-schema";
import type { Category } from "@/core/tutor/reading/words";
import {
  baseSource,
  describeBase,
  inBasePack,
} from "../fixtures/tutor/engine/base-pack";
import { fakeStage, turn1ToWire } from "../fixtures/tutor/engine/fake-wire";
import { MATERIALS, STORY } from "../fixtures/tutor/engine/past-material";

inBasePack();
const { lexicon } = baseSource;
const shelf = new Map(MATERIALS.map((m) => [m.id, m]));
const deskOf = (id: string): Desk1 => openTable1(shelf, id, STORY).desk;
const madeOf = (
  id: string,
  stage: Stage1,
  category: Category = "other",
): Desk1 => openTable1(new Map([[id, { stage, category }]]), id, STORY).desk;
const answer = (desk: Desk1, text: string): Act1 => ({
  type: "answer",
  kind: "choose",
  answer: text,
  text,
  verdict: judge1(desk.stage, text) ?? "wrong",
  seconds: 1,
});
/** 차례 하나. 적지 않은 것은 '도움 없음, 말 없음, 책상 그대로'다. */
const stepOf = (
  desk: Desk1,
  act: Act1,
  more: Partial<FactStep1> = {},
): FactStep1 => ({
  turn: 1,
  desk,
  event: eventOf(act, true),
  mark: act.type === "answer" ? act.verdict : null,
  say: [],
  help: "none",
  point: null,
  deskAfter: desk,
  ...more,
});
const readAct: Act1 = { type: "read", kind: "story", words: [], seconds: 1 };
const outcome = (past: FactStep1[], desk: Desk1, text: string) =>
  outcome1Of(
    past,
    { desk, event: eventOf(answer(desk, text), true) },
    "right",
    lexicon,
  );
const at = (sentenceId: string | null, word: string | null = null) => ({
  sentenceId,
  word,
});
const whyOf = (desk: Desk1, point: ReturnType<typeof at>) =>
  pointedOn(desk, point).whyKo;

describeBase("기록의 셈: 도움을 답이 든 글의 문장마다 센다", () => {
  const bus = deskOf("m2");
  const drink = deskOf("m3");
  const newBus = madeOf(
    "t1",
    fakeStage("choose", {
      stemEn: null,
      stemKo: "형은 무엇을 타고 학교에 가나요?",
      options: ["버스", "자전거"],
      answer: "버스",
    }),
  );

  it("답을 보여 준 뒤 같은 내용의 새 문항을 맞히면 '도움 뒤'다", () => {
    const past = [
      stepOf(bus, answer(bus, "걸어서"), {
        help: "show_answer_next",
        deskAfter: newBus,
      }),
    ];
    expect(outcome(past, newBus, "버스")).toBe("aided");
  });

  it.each([
    ["한국어로", { ko: "형은 버스를 타고 가요.", en: null }],
    [
      "영어 문장으로",
      { ko: "이 문장이에요.", en: "He takes the bus to school." },
    ],
  ])(
    "%s 답을 말하고 도움을 '없음'으로 적은 뒤 맞히면 '도움 뒤'다",
    (_, line) => {
      const past = [
        stepOf(deskOf("m1"), readAct, { say: [line], deskAfter: bus }),
      ];
      expect(outcome(past, bus, "버스를 타고")).toBe("aided");
      expect(outcome(past, newBus, "버스")).toBe("aided");
    },
  );

  it.each<[string, FactStep1]>([
    ["틀림", stepOf(bus, answer(bus, "걸어서"))],
    ["모름", stepOf(bus, { type: "stuck", text: "모르겠어요." })],
    ["물음", stepOf(bus, { type: "asked", text: "He 가 누구예요?" })],
    [
      "답을 알려 달라고 함",
      stepOf(bus, { type: "wantsAnswer", text: "그냥 답 알려 주세요." }),
    ],
    [
      "짚음",
      stepOf(deskOf("m1"), readAct, {
        point: { sentenceId: "s5", word: null },
      }),
    ],
    [
      "쪽지에 그 문장을 보여 줌",
      stepOf(deskOf("m1"), readAct, { deskAfter: deskOf("m10") }),
    ],
  ])("%s 뒤에는 다른 활동이라도 그 문장에 닿으면 '도움 뒤'다", (_, step) => {
    expect(outcome([step], newBus, "버스")).toBe("aided");
    expect(outcome([step], deskOf("m8"), "일찍 버스를 타요")).toBe("aided");
  });

  it("다른 문장의 도움은 세지 않는다", () => {
    const past = [stepOf(bus, answer(bus, "걸어서"), { help: "narrow" })];
    expect(outcome(past, drink, "우유")).toBe("unaided");
    expect(outcome([], bus, "버스를 타고")).toBe("unaided");
  });

  it("글의 낱말이 아니어도 그 문항의 답을 말했으면 '도움 뒤'다", () => {
    const odd = madeOf(
      "t1",
      fakeStage("choose", {
        stemEn: null,
        stemKo: "이 이야기는 언제 있었던 일이에요?",
        options: ["아침", "저녁"],
        answer: "아침",
      }),
    );
    const say = [{ ko: "이건 아침 이야기예요.", en: null }];
    const past = [stepOf(deskOf("m1"), readAct, { say, deskAfter: odd })];
    expect(outcome(past, odd, "아침")).toBe("aided");
  });

  it("어느 문장에 닿는지 알 수 없는 문항은 도움이 하나라도 있었으면 '도움 뒤'다", () => {
    const odd = madeOf(
      "t1",
      fakeStage("choose", {
        stemEn: null,
        stemKo: "이 이야기의 주인공은 누구예요?",
        options: ["형", "누나"],
        answer: "형",
      }),
    );
    expect(outcome([], odd, "형")).toBe("unaided");
    expect(outcome([stepOf(bus, answer(bus, "걸어서"))], odd, "형")).toBe(
      "aided",
    );
  });
});

describeBase("도움을 받은 정답이 '도움 없이'로 적히지 않는다", () => {
  const m1 = deskOf("m1");
  const ko = (text: string) => [{ ko: text, en: null }];
  const none = {
    taskKo: null,
    story: null,
    find: null,
    choose: null,
    build: null,
    compare: null,
    speak: null,
    note: null,
  };
  const oneLine = (en: string, meaning: string) => ({
    title: "다시",
    sentences: [{ id: "s1", en, ko: meaning }],
    glossary: [],
  });
  const BUS = "He takes the bus to school.";
  const BUS_KO = "형은 버스를 타고 학교에 가요.";
  const repeat = {
    mode: "repeat" as const,
    modelEn: BUS,
    questionEn: null,
    questionKo: null,
    chunks: [],
  };

  it.each<[string, Stage1, string, string]>([
    [
      "새 글과 뜻",
      { ...none, kind: "story", story: oneLine(BUS, BUS_KO) },
      "m2",
      "버스를 타고",
    ],
    [
      "새 글과 뜻(우유)",
      {
        ...none,
        kind: "story",
        story: oneLine("My brother drinks milk.", "우리 형은 우유를 마셔요."),
      },
      "m3",
      "우유",
    ],
    [
      "쪽지의 할 일",
      {
        ...none,
        kind: "note",
        taskKo: "형은 버스를 타고 가요. 기억해 봐요.",
        note: { linesKo: ["잘 봐요."], examples: [] },
      },
      "m2",
      "버스를 타고",
    ],
    [
      "따라 말할 문장",
      { ...none, kind: "speak", speak: repeat },
      "m2",
      "버스를 타고",
    ],
    [
      "find 의 물음",
      {
        ...none,
        kind: "find",
        find: {
          questionKo: "형이 버스를 타고 학교에 가는 문장을 찾아요.",
          answerId: "s5",
        },
      },
      "m2",
      "버스를 타고",
    ],
    [
      "choose 의 물음",
      {
        ...none,
        kind: "choose",
        choose: {
          stemEn: null,
          stemKo: "버스를 타고 학교에 가는 사람은 누구예요?",
          options: ["형", "나"],
          answer: "형",
        },
      },
      "m2",
      "버스를 타고",
    ],
    [
      "write 의 할 일",
      {
        kind: "write",
        taskKo: "형은 버스를 타고 우유를 마셔요. 따라 써 봐요.",
        write: { promptKo: "형의 아침을 써 봐요." },
      },
      "m3",
      "우유",
    ],
  ])("가. %s에 답을 적어 준 뒤", (_, stage, id, text) => {
    const made = { ...madeOf("t1", stage), isMade: true };
    const past = [
      stepOf(m1, readAct, { deskAfter: made }),
      stepOf(made, readAct, { turn: 2, deskAfter: deskOf(id) }),
    ];
    expect(outcome(past, deskOf(id), text)).toBe("aided");
  });

  it.each(["word_meaning", "narrow", "reread", "show_answer_next"] as const)(
    "나. 책상이 글이거나 종이일 때 적은 도움 %s",
    (help) => {
      for (const desk of [m1, deskOf("m7")])
        for (const say of [
          ko("그 낱말은 '타다'라는 뜻이에요."),
          ko("잘 봐요."),
        ]) {
          const past = [
            stepOf(desk, readAct, { help, say }),
            stepOf(desk, readAct, { turn: 2, deskAfter: deskOf("m2") }),
          ];
          expect(outcome(past, deskOf("m2"), "버스를 타고")).toBe("aided");
        }
    },
  );

  it("나. 말에서 도운 문장을 알 수 있으면 그 문장에만 남긴다", () => {
    const past = [
      stepOf(m1, readAct, { help: "narrow", say: ko("달걀 문장을 봐요.") }),
    ];
    expect(outcome(past, deskOf("m2"), "버스를 타고")).toBe("unaided");
  });

  it.each<[string, FactStep1[]]>([
    [
      "놓으면서",
      [
        stepOf(m1, readAct, {
          say: ko("이 문장에서는 고양이가 마시죠."),
          deskAfter: deskOf("m9"),
        }),
      ],
    ],
    [
      "놓은 뒤에",
      [stepOf(deskOf("m9"), readAct, { say: ko("마시는 건 고양이예요.") })],
    ],
    [
      "놓기 전에",
      [
        stepOf(m1, readAct, { say: ko("고양이가 마시는 문장이에요.") }),
        stepOf(m1, readAct, { turn: 2, deskAfter: deskOf("m9") }),
      ],
    ],
  ])("다. m9 를 %s 답의 낱말을 말한 뒤", (_, past) => {
    expect(outcome(past, deskOf("m9"), "우리 고양이")).toBe("aided");
  });

  it("다. 낱말 뜻을 말하고 도움을 '없음'으로 적은 뒤", () => {
    const past = [
      stepOf(deskOf("m2"), readAct, { say: ko("그건 '타다'라는 뜻이에요.") }),
    ];
    expect(outcome(past, deskOf("m2"), "버스를 타고")).toBe("aided");
  });

  it("도움이 없던 m2 · m3 · m8 · m9 의 첫 정답은 그대로 '도움 없이'다", () => {
    const answers = [
      ["m2", "버스를 타고"],
      ["m3", "우유"],
      ["m8", "일찍 버스를 타요"],
      ["m9", "우리 고양이"],
    ] as const;
    const past: FactStep1[] = [];
    let desk = m1;
    let act: Act1 = readAct;
    for (const [id, text] of answers) {
      const next = deskOf(id);
      past.push(
        stepOf(desk, act, {
          turn: past.length + 1,
          say: ko("잘 읽었어요."),
          deskAfter: next,
        }),
      );
      expect([id, outcome(past, next, text)]).toEqual([id, "unaided"]);
      desk = next;
      act = answer(next, text);
    }
  });
});

describeBase("짚기", () => {
  it("견주기 종이의 두 문장에서 낱말을 짚을 수 있다", () => {
    for (const id of ["m5", "m6"])
      for (const word of ["I", "drink", "drinks", "brother", "milk"])
        expect([id, word, whyOf(deskOf(id), at(null, word))]).toEqual([
          id,
          word,
          null,
        ]);
    expect(pointedOn(deskOf("m5"), at(null, "I")).lines).toEqual([
      { id: null, en: "I drink juice." },
    ]);
    expect(whyOf(deskOf("m5"), at(null, "bus"))).toMatch(/없는 낱말/);
    expect(whyOf(deskOf("m5"), at("s2"))).toMatch(/없는 문장/);
  });

  it("시안처럼 쪽지의 예문 · 빈칸 문장 · 따라 말할 문장 · 카드도 짚고, 빈 종이에는 짚을 것이 없다", () => {
    const stem = madeOf(
      "t1",
      fakeStage("choose", {
        stemEn: "My sister ___ books.",
        stemKo: "우리 누나는 책을 읽어요.",
        options: ["read", "reads"],
        answer: "reads",
      }),
    );
    const speak = madeOf(
      "t1",
      fakeStage("speak", {
        mode: "answer",
        modelEn: "He wakes up early.",
        questionEn: "When does he wake up?",
        questionKo: "그는 언제 일어나나요?",
        chunks: [],
      }),
    );
    const build = madeOf(
      "t1",
      fakeStage("build", {
        frameEn: null,
        tiles: ["My brother", "plays"],
        answerEn: "My brother plays.",
        alsoOk: [],
      }),
    );
    expect(whyOf(deskOf("m11"), at(null, "My brother"))).toBeNull();
    expect(whyOf(stem, at(null, "sister"))).toBeNull();
    expect(whyOf(speak, at(null, "wake"))).toBeNull();
    // 답의 예는 아이가 힌트를 눌러야 보인다
    expect(whyOf(speak, at(null, "early"))).toMatch(/없는 낱말/);
    expect(whyOf(build, at(null, "plays"))).toBeNull();
    // 카드는 한 장 전체가 같아야 그려진다
    expect(whyOf(build, at(null, "my brother"))).toBeNull();
    for (const word of ["brother", "play"])
      expect(whyOf(build, at(null, word))).toMatch(/없는 낱말/);
    expect(whyOf(build, at("s1", "plays"))).toMatch(/없는 문장/);
    expect(whyOf(deskOf("m7"), at("s5"))).toMatch(/짚을 영어가 없다/);
  });

  it("글에서는 낱말의 바뀐 꼴도 짚는다(take → takes)", () => {
    expect(
      pointedOn(deskOf("m2"), at(null, "take")).lines.map((l) => l.id),
    ).toEqual(["s5"]);
    expect(whyOf(deskOf("m2"), at("s1", "take"))).toMatch(/없는 낱말/);
  });

  it("새 활동을 올리면서 짚은 곳은 새로 올린 종이로 센다", () => {
    const pointed = (step: FactStep1) =>
      causesOf(step, lexicon)
        .filter((c) => c.kind === "pointed")
        .map((c) => c.sentence);
    expect(
      pointed(
        stepOf(deskOf("m7"), readAct, {
          point: at("s5"),
          deskAfter: deskOf("m1"),
        }),
      ),
    ).toEqual(["s5"]);
  });
});

describeBase("갈래가 없는 응답", () => {
  it("버리지 않고 '그 밖'으로 세며 걸린 것에 적는다", () => {
    const wire = turn1ToWire({
      read: { signal: "other", guessKo: "", confidence: "mid" },
      move: { nameKo: "물음", whyKo: "까닭" },
      help: "none",
      say: [],
      useMaterial: null,
      stage: fakeStage("note", { linesKo: ["쪽지예요."], examples: [] }),
      demand: null,
      category: "comprehension",
      point: null,
      done: false,
    });
    const good = parseTurn1(JSON.stringify(wire));
    expect(good.ok && [good.value.category, good.issues]).toEqual([
      "comprehension",
      [],
    ]);
    const { category: _, ...stage } = wire.stage;
    for (const odd of [stage, { ...stage, category: "문법" }]) {
      const read = parseTurn1(JSON.stringify({ ...wire, stage: odd }));
      expect(read.ok && read.value.category).toBe("other");
      expect(read.issues.join()).toContain("갈래(category)");
    }
  });
});
