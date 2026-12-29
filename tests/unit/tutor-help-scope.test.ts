// 읽기 시제품이 앞선 도움을 세는 범위의 시험: 맞힌 답을 되풀이한 말 · 활동이 처음부터 보이는 앞 물음의 답 · 오늘 글에 없는 새 문장 · 도움 기록의 세 가지 · 다시 볼 것.
// 사람이 직접 한 첫 실제 수업(live-20261227-145556)의 차례들을 작게 옮긴 것이 뼈대다. 네트워크를 쓰지 않는다.
import { describe, expect, it } from "vitest";
import type { DidStep } from "@/core/tutor/reading/chain";
import type { LiveAct, Stage1 } from "@/core/tutor/reading/contract";
import { type Desk1, openTable1 } from "@/core/tutor/reading/desk";
import { eventOfLive, readTalkAs } from "@/core/tutor/reading/input";
import { recapOf } from "@/core/tutor/reading/recap";
import { isAnswerGiven } from "@/core/tutor/reading/spots";
import { againTextOf } from "@/core/tutor/reading/teacher-text";
import { MATERIALS } from "../fixtures/tutor/engine/base-material";
import {
  COUNT_RULES,
  describeBase,
  inBasePack,
  loadLiveSource,
} from "../fixtures/tutor/engine/base-pack";
import { fakeStage } from "../fixtures/tutor/engine/fake-wire";
import { STORY } from "../fixtures/tutor/engine/past-material";

inBasePack();

const source = loadLiveSource();
const shelf = new Map(MATERIALS.map((m) => [m.id, m]));
const deskOf = (id: string): Desk1 => openTable1(shelf, id, STORY).desk;
const madeOf = (id: string, stage: Stage1): Desk1 => ({
  ...openTable1(new Map([[id, { stage, category: "other" }]]), id, STORY).desk,
  isMade: true,
});
const onDesk = (on: string | Desk1) =>
  typeof on === "string" ? deskOf(on) : on;
type Bare<T> = T extends unknown
  ? Omit<T, "lessonId" | "deskId" | "turn" | "clickedAt">
  : never;
const pick = (answer: string) =>
  ({ kind: "answer", answer, text: answer, seconds: 1 }) as const;
const SEEN: Bare<LiveAct> = { kind: "seen", words: [], seconds: 1 };
const STUCK = { kind: "stuck" } as const;
const ask = (text: string) => ({ kind: "talk", text }) as const;
/** 물음도 모른다는 말도 아닌 말(선생님이 이야기로 읽은 것). */
const chat = (text: string) => ({ ...ask(text), signal: "chat" }) as const;
const ko = (text: string) => ({ ko: text, en: null });

/** 걸음마다 [책상, 한 일, 그 뒤의 책상, 선생님이 한 것]. '질문하기' 칸의 말은 signal 이 없으면 물음으로 읽는다. */
type Row = [
  string | Desk1,
  Bare<LiveAct> & { signal?: string },
  string | Desk1,
  Partial<Pick<DidStep, "say" | "help" | "point" | "noReply">>?,
];
const stepsOf = (...rows: Row[]): DidStep[] =>
  rows.map(([on, { signal = "question", ...act }, after, more], i) => {
    const desk = onDesk(on);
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
      event: act.kind === "talk" ? readTalkAs(event, signal) : event,
      mark,
      noReply: null,
      say: [],
      help: "none",
      point: null,
      deskAfter: onDesk(after),
      ...more,
    };
  });
const recapIn = (...rows: Row[]) =>
  recapOf(stepsOf(...rows), deskOf("m1"), "person", source);
const lastIn = (...rows: Row[]) => recapIn(...rows).items.at(-1);

const BUS = pick("버스를 타고");
const MILK = pick("우유");
const CAT = pick("우리 고양이");
const TOLD_BUS = ko("맞아요, 형은 버스를 타고 학교에 가요.");
const MILK_LINE = {
  en: "My brother drinks milk.",
  ko: "우리 형은 우유를 마셔요.",
};

/** 사람의 수업의 차례 1 ~ 8. */
const PERSON: Row[] = [
  [
    "m1",
    { kind: "seen", words: ["wake up"], seconds: 114 },
    "m2",
    {
      help: "word_meaning",
      say: [
        ko("wake up 을 눌러 봤군요! '잠에서 깨어 일어나다'라는 뜻이에요."),
        { en: "My brother wakes up early.", ko: "우리 형은 일찍 일어나요." },
      ],
    },
  ],
  ["m2", BUS, "m4", { say: [TOLD_BUS] }],
  [
    "m4",
    pick("s5"),
    "m3",
    { say: [ko("정확히 찾았어요! He 는 앞에 나온 형이에요.")] },
  ],
  [
    "m3",
    STUCK,
    "m3",
    {
      help: "narrow",
      point: { sentenceId: "s3", word: null },
      say: [
        ko("마시는 이야기가 두 번 나와요. 하나는 I 문장이에요."),
        ko("My brother 로 시작하는 문장의 drinks 가 '마셔요'예요."),
      ],
    },
  ],
  [
    "m3",
    MILK,
    "m9",
    {
      say: [
        ko("맞아요, 형은 우유를 마셔요. 주스를 마시는 건 I 문장이에요."),
        MILK_LINE,
      ],
    },
  ],
  [
    "m9",
    CAT,
    "m7",
    { say: [ko("맞아요, My cat 으로 시작하니까 고양이가 마셔요.")] },
  ],
  ["m7", STUCK, "m13", { help: "narrow", say: [ko("괜찮아요, 쉽지 않아요.")] }],
  ["m13", STUCK, "m13", { help: "narrow", say: [ko("괜찮아요.")] }],
];

describeBase("사람이 직접 한 첫 실제 수업의 꼴", () => {
  const recap = recapIn(...PERSON);

  it("스스로 맞힌 m4 와 m9 는 도움 없이, 모르겠다고 한 뒤 맞힌 m3 은 도움 뒤다", () => {
    const right = recap.items.filter((i) => i.childText !== null);
    expect(right.map((i) => [i.turn, i.deskId, i.outcome])).toEqual([
      [2, "m2", "unaided"],
      [3, "m4", "unaided"],
      [5, "m3", "aided"],
      [6, "m9", "unaided"],
    ]);
    expect(recap.totals).toEqual({
      unaided: 3,
      aided: 1,
      wrong: 0,
      dontKnow: 3,
    });
  });

  it("도움마다 어느 활동에서 · 어느 차례에 · 답이 드러났는지가 남는다", () => {
    const helpsAt = (turn: number) =>
      recap.items.find((i) => i.turn === turn)?.helps;
    expect(helpsAt(3)).toEqual([]);
    expect(helpsAt(6)).toEqual([]);
    const at = { turn: 4, deskId: "m3" };
    expect(helpsAt(5)).toEqual([
      { ...at, kind: "stuck", answerShown: false },
      { ...at, kind: "helped", answerShown: false },
      { ...at, kind: "told", answerShown: false },
      { ...at, kind: "pointed", answerShown: true },
    ]);
    // 답이 든 문장을 앱이 알 수 없는 활동은 모름이다
    expect(helpsAt(7)).toBeNull();
  });

  it("모르겠다고 한 쓰기 둘은 선생님에게 알리는 '다시 볼 것'에 오르지 않는다", () => {
    const steps = stepsOf(...PERSON);
    const now = steps.at(-1) as DidStep;
    const text = againTextOf(steps.slice(0, -1), now, deskOf("m1"), source);
    expect(text).toBe("");
    expect(recap.left).toEqual([]);
  });
});

describeBase("맞힌 답을 되풀이한 말", () => {
  const S5 = {
    en: "He takes the bus to school.",
    ko: "형은 버스를 타고 학교에 가요.",
  };
  const M2: Row = ["m2", BUS, "m4", { say: [TOLD_BUS] }];

  it("뒤 활동의 답을 그대로 드러냈으면 도움이다: 찾을 영어 문장 · 뒤 활동의 답 낱말 · 물을 문장의 뜻", () => {
    expect(
      lastIn(["m2", BUS, "m4", { say: [S5] }], ["m4", pick("s5"), "m4"]),
    ).toMatchObject({
      outcome: "aided",
      helps: [{ turn: 1, deskId: "m2", kind: "told", answerShown: true }],
    });
    // 같은 답을 다시 묻는 만든 활동
    const again = madeOf(
      "t1",
      fakeStage("find", { questionKo: "어느 문장인가요?", answerId: "s5" }),
    );
    expect(lastIn(M2, [again, pick("s5"), again])?.priorHelp).toBe(true);
    const find = ["m4", pick("s5"), "m2", { say: [TOLD_BUS] }] as Row;
    expect(lastIn(find, ["m2", BUS, "m2"])?.outcome).toBe("aided");
    const wrote = { kind: "write", text: "버스 이야기", seconds: 1 } as const;
    expect(
      lastIn(["m2", BUS, "m15", { say: [TOLD_BUS] }], ["m15", wrote, "m15"])
        ?.priorHelp,
    ).toBe(true);
  });

  it("그 답이 도움 뒤였으면 앞의 도움은 뒤 활동에 이어지고, 되풀이한 말만 빠진다", () => {
    expect(
      lastIn(["m2", STUCK, "m2"], M2, ["m4", pick("s5"), "m4"]),
    ).toMatchObject({
      outcome: "aided",
      helps: [{ turn: 1, deskId: "m2", kind: "stuck", answerShown: false }],
    });
  });

  it("틀린 답 뒤에 말한 것과, 맞힌 답에 덧붙인 도움은 그대로 센다", () => {
    const m4 = ["m4", pick("s5"), "m4"] as Row;
    const wrong: Row = ["m2", pick("걸어서"), "m4", { say: [TOLD_BUS] }];
    expect(lastIn(wrong, m4)?.outcome).toBe("aided");
    const more: Row = [
      "m2",
      BUS,
      "m4",
      { say: [TOLD_BUS], point: { sentenceId: "s5", word: null } },
    ];
    expect(lastIn(more, m4)).toMatchObject({
      outcome: "aided",
      helps: [{ kind: "pointed", deskId: "m4", answerShown: true }],
    });
  });
});

describeBase("활동이 처음부터 보이는 앞 물음과 그 답(m4)", () => {
  it("그 활동 자신에게는 도움이 아니고, 다른 활동의 정답에는 센다", () => {
    const put: Row = ["m1", SEEN, "m4"];
    expect(lastIn(put, ["m4", pick("s5"), "m4"])).toMatchObject({
      outcome: "unaided",
      helps: [],
    });
    expect(
      lastIn(put, ["m4", pick("s5"), "m2"], ["m2", BUS, "m2"]),
    ).toMatchObject({
      outcome: "aided",
      helps: [{ turn: 1, deskId: "m4", kind: "shown", answerShown: true }],
    });
  });
});

describeBase("오늘 글에 없는 새 문장으로 묻는 활동", () => {
  const DRINK = ko("drink 는 '마시다'예요.");
  /** 오늘 글에서 틀리고 모르겠다고 한 뒤 m9 가 놓이기까지. */
  const PAST: Row[] = [
    ["m3", pick("주스"), "m3", { help: "narrow", say: [DRINK] }],
    ["m3", STUCK, "m3", { help: "reread", say: [MILK_LINE] }],
    ["m3", MILK, "m9", { say: [MILK_LINE] }],
  ];
  const DID: Row = ["m9", CAT, "m9"];

  it("오늘 글의 문장과 낱말이 겹치는 앞 활동의 도움은 넘겨받지 않는다: m9 · m8", () => {
    expect(lastIn(...PAST, DID)).toMatchObject({
      outcome: "unaided",
      helps: [],
    });
    const m8 = ["m8", pick("일찍 버스를 타요"), "m8"] as Row;
    const bus: Row[] = [
      ["m2", pick("걸어서"), "m2", { help: "reread", say: [TOLD_BUS] }],
      ["m2", BUS, "m8", { say: [ko("버스를 타고 가지요.")] }],
    ];
    // 놓는 차례에 답의 낱말(버스)을 말한 것은 지금처럼 센다
    expect(lastIn(...bus, m8)?.outcome).toBe("aided");
    const quiet = bus.with(1, ["m2", BUS, "m8", { say: [ko("맞아요!")] }]);
    expect(lastIn(...quiet, m8)?.outcome).toBe("unaided");
  });

  it.each<[string, Row, string]>([
    ["모르겠어요", ["m9", STUCK, "m9"], "stuck"],
    ["틀림", ["m9", pick("나"), "m9"], "wrong"],
    ["그 문장의 낱말을 물음", ["m9", ask("drinks 가 뭐예요?"), "m9"], "asked"],
    ["선생님의 도움", ["m9", chat("음"), "m9", { help: "narrow" }], "helped"],
    [
      "새 문장을 짚음",
      ["m9", chat("음"), "m9", { point: { sentenceId: "s1", word: null } }],
      "pointed",
    ],
    ["덮은 쪽지에서 물음", ["m18", ask("milk 가 뭐예요?"), "m9"], "asked"],
  ])("책상에 놓인 뒤 그 활동을 두고 생긴 것은 센다: %s", (_, row, kind) => {
    const put: Row[] =
      row[0] === "m18" ? [...PAST, ["m9", chat("네"), "m18"]] : PAST;
    const item = lastIn(...put, row, DID);
    expect(item?.outcome).toBe("aided");
    // 이름의 까닭이 그 차례에 남는다
    expect(item?.helps).toContainEqual(
      expect.objectContaining({ turn: put.length + 1, deskId: row[0], kind }),
    );
  });

  it("책상의 활동과 상관없는 것을 물은 것은 세지 않는다(R4)", () => {
    const aside: Row = [
      "m9",
      ask("egg 가 뭐예요?"),
      "m9",
      { help: "word_meaning", say: [ko("egg 는 '달걀'이에요.")] },
    ];
    expect(lastIn(...PAST, aside, DID)?.outcome).toBe("unaided");
    const onM2: Row = [
      "m2",
      ask("egg 가 뭐예요?"),
      "m2",
      { help: "word_meaning", say: [ko("egg 는 '달걀'이에요.")] },
    ];
    expect(lastIn(onM2, ["m2", BUS, "m2"])?.outcome).toBe("unaided");
  });

  it("놓는 차례의 도움과, 그 앞에 새 문장이나 그 뜻을 말한 것은 센다", () => {
    const put = (more: Row[3]): Row[] => [["m1", SEEN, "m9", more], DID];
    expect(
      lastIn(...put({ help: "word_meaning", say: [DRINK] }))?.outcome,
    ).toBe("aided");
    expect(lastIn(...put({ help: "narrow" }))?.outcome).toBe("aided");
    expect(lastIn(...put({}))?.outcome).toBe("unaided");
    for (const line of [
      { en: "My cat drinks milk.", ko: "뜻이에요." },
      ko("우리 고양이는 우유를 마셔요."),
    ])
      expect(
        lastIn(["m1", SEEN, "m2", { say: [line] }], ["m2", BUS, "m9"], DID),
      ).toMatchObject({
        outcome: "aided",
        helps: [{ turn: 1, deskId: "m1", kind: "told", answerShown: true }],
      });
    // 고양이가 나오는 오늘 글의 다른 문장은 이 활동의 답이 아니다
    const sleeps = {
      en: "My cat sleeps on his bed.",
      ko: "우리 고양이는 형 침대에서 자요.",
    };
    expect(
      lastIn(["m1", SEEN, "m2", { say: [sleeps] }], ["m2", BUS, "m9"], DID)
        ?.outcome,
    ).toBe("unaided");
  });

  const M4: Row = ["m4", pick("s5"), "m4"];
  const TAKES = ko("takes the bus 는 '버스를 탄다'예요.");
  it.each<[string, Row, Row]>([
    ["모르겠어요: m8 → m4", ["m8", STUCK, "m4"], M4],
    ["모르겠어요: m9 → m3", ["m9", STUCK, "m3"], ["m3", MILK, "m3"]],
    ["틀림: m8 → m4", ["m8", pick("우유를 마셔요"), "m4"], M4],
    ["새 문장의 낱말을 물음", ["m8", ask("bus 가 뭐예요?"), "m4"], M4],
    ["적은 도움", ["m8", chat("음"), "m8", { help: "narrow" }], M4],
    [
      "맞힌 답을 되풀이함",
      [
        "m8",
        pick("일찍 버스를 타요"),
        "m4",
        {
          say: [
            {
              en: "My brother takes the bus early.",
              ko: "우리 형은 일찍 버스를 타요.",
            },
          ],
        },
      ],
      M4,
    ],
    ["새 문장이 놓임", ["m1", SEEN, "m8"], M4],
  ])(
    "거기서 생긴 것은 낱말이 겹치는 오늘 글의 활동에 넘어가지 않는다: %s",
    (_, row, next) => {
      expect(lastIn(row, next)).toMatchObject({
        outcome: "unaided",
        helps: [],
      });
    },
  );

  it("거기서 선생님이 오늘 글의 답이나 답 문장을 말하거나 짚은 것은 넘어간다", () => {
    const told = { kind: "told", answerShown: true };
    for (const act of [STUCK, chat("음")]) {
      expect(
        lastIn(["m9", act, "m2", { say: [TOLD_BUS] }], ["m2", BUS, "m2"]),
      ).toMatchObject({ outcome: "aided", helps: [told] });
      expect(
        lastIn(["m9", act, "m2", { say: [TAKES] }], ["m2", BUS, "m2"])?.outcome,
      ).toBe("aided");
      const line = {
        en: "He takes the bus to school.",
        ko: "이 문장이에요.",
      };
      expect(lastIn(["m8", act, "m4", { say: [line] }], M4)).toMatchObject({
        outcome: "aided",
        helps: [told],
      });
    }
    const point = { sentenceId: "s5", word: null };
    expect(lastIn(["m8", STUCK, "m4", { point }], M4)?.outcome).toBe("aided");
  });

  const M3: Row = ["m3", MILK, "m3"];
  const EARLY = pick("일찍 버스를 타요");
  const BUS_LINE = [{ en: "He takes the bus.", ko: "형은 버스를 타요." }];
  it.each<[string, Row, Row]>([
    [
      "맞힌 뒤 답 문장의 낱말",
      [
        "m8",
        EARLY,
        "m4",
        { say: [ko("bus 라는 낱말이 있는 문장이 답이에요.")] },
      ],
      M4,
    ],
    [
      "맞힌 뒤 낱말의 뜻",
      ["m8", EARLY, "m4", { say: [ko("takes the bus 는 '버스를 탄다'예요.")] }],
      M4,
    ],
    ["맞힌 뒤 문장의 한 부분", ["m8", EARLY, "m4", { say: BUS_LINE }], M4],
    [
      "틀린 뒤 문장의 한 부분",
      ["m8", pick("우유를 마셔요"), "m4", { say: BUS_LINE }],
      M4,
    ],
    [
      "모르겠다고 한 뒤 문장의 한 부분",
      ["m8", STUCK, "m4", { say: BUS_LINE }],
      M4,
    ],
    [
      "모르겠다고 한 뒤 범위 좁히기",
      [
        "m8",
        STUCK,
        "m4",
        { help: "narrow", say: [ko("글에서 bus 가 든 문장을 찾아봐요.")] },
      ],
      M4,
    ],
    [
      "m9 를 맞힌 뒤",
      [
        "m9",
        CAT,
        "m3",
        { say: [ko("오늘 글에서 drinks milk 가 있는 문장을 봐요.")] },
      ],
      M3,
    ],
  ])(
    "새 문장에도 든 낱말로 오늘 글의 답 문장을 귀띔한 것은 넘어간다: %s",
    (_, row, next) => {
      const found = lastIn(row, next);
      expect(found?.outcome).toBe("aided");
      expect(found?.helps?.map((h) => h.kind)).toContain("told");
    },
  );

  it("새 문장 전체를 되풀이한 말은 부호나 대소문자가 달라도 넘어가지 않는다", () => {
    for (const text of [
      "맞아요, My brother takes the bus early. 라는 문장이에요.",
      "맞아요, 'my brother takes the bus early'였어요!",
    ])
      expect(
        lastIn(["m8", EARLY, "m4", { say: [ko(text)] }], M4),
        text,
      ).toMatchObject({ outcome: "unaided", helps: [] });
  });

  it("거기서 틀린 뒤 선생님이 그 답을 말한 것은 그 활동의 도움이다: m8", () => {
    const m8 = pick("일찍 버스를 타요");
    const say = [ko("버스를 타요. 버스를 타는 이야기예요.")];
    expect(
      lastIn(["m8", pick("우유를 마셔요"), "m8", { say }], ["m8", m8, "m8"]),
    ).toMatchObject({
      outcome: "aided",
      helps: [{ kind: "wrong" }, { kind: "told" }],
    });
  });

  it("거기서 오늘 글의 다른 낱말을 물은 것은 지금처럼 그 낱말이 든 문장에 남는다", () => {
    expect(lastIn(["m9", ask("bus 가 뭐예요?"), "m2"], M4)?.outcome).toBe(
      "aided",
    );
  });

  describe("만든 새 문장 활동", () => {
    const eats = madeOf(
      "t5",
      fakeStage("choose", {
        stemEn: "My cat ___ fish.",
        stemKo: "우리 고양이는 생선을 먹어요.",
        options: ["eat", "eats"],
        answer: "eats",
      }),
    );
    const egg = madeOf(
      "t6",
      fakeStage("find", { questionKo: "어느 문장인가요?", answerId: "s4" }),
    );
    const FISH = {
      en: "My cat eats fish.",
      ko: "우리 고양이는 생선을 먹어요.",
    };
    const asksEgg: Row = [egg, pick("s4"), egg];

    it("맞힌 답을 되풀이한 말도, 틀린 뒤 그 문장을 두고 한 말도 오늘 글의 활동에 넘어가지 않는다", () => {
      const say = [ko("고양이가 먹으니까 eats 예요!"), FISH];
      for (const answer of ["eats", "eat"])
        expect(
          lastIn([eats, pick(answer), egg, { say, help: "none" }], asksEgg),
        ).toMatchObject({ outcome: null, priorHelp: false, helps: [] });
    });

    it("같은 새 문장을 다시 묻는 활동에는 틀림이 남는다", () => {
      const again = { ...deskOf("m8"), id: "m8b" };
      expect(
        lastIn(
          ["m8", pick("우유를 마셔요"), again],
          [again, pick("일찍 버스를 타요"), again],
        ),
      ).toMatchObject({ outcome: "aided", helps: [{ kind: "wrong" }] });
    });
  });
});

describeBase("맞힌 차례의 귀띔은 되풀이가 아니다(F1)", () => {
  const M4: Row = ["m4", pick("s5"), "m4"];
  const S5 = {
    en: "He takes the bus to school.",
    ko: "형은 버스를 타고 학교에 가요.",
  };
  it.each<[string, DidStep["say"]]>([
    [
      "답 문장의 영어 낱말",
      [ko("맞아요, 버스예요. bus 라는 낱말이 있는 문장이 답이에요.")],
    ],
    [
      "문장의 한 부분(영어 줄)",
      [{ en: "He takes the bus.", ko: "형은 버스를 타요." }],
    ],
    [
      "문장의 한 부분(우리말 줄)",
      [ko("맞아요, 글에는 He takes the bus 라고 나와요. 찾아봐요.")],
    ],
  ])("m2 를 맞힌 차례에 말한 %s 은 m4 의 도움이다", (_, say) => {
    expect(lastIn(["m2", BUS, "m4", { say }], M4)?.outcome).toBe("aided");
  });

  it("우리말로 답을 되풀이하기만 했으면 아니다(사람의 수업 차례 2 의 말)", () => {
    const say = [
      ko(
        "맞아요, 형은 버스를 타고 학교에 가요. 걸어가거나 차를 타는 게 아니었네요.",
      ),
    ];
    expect(lastIn(["m2", BUS, "m4", { say }], M4)?.outcome).toBe("unaided");
  });

  const FOUND = "'He takes the bus to school.'을 찾아 눌렀네요.";
  const M2: Row = ["m2", BUS, "m2"];
  it.each<[string, DidStep["say"]]>([
    ["문장 전체", [ko(FOUND)]],
    ["문장의 한 부분", [ko("맞아요, He takes the bus 를 찾았네요.")]],
    ["영어 줄", [{ en: S5.en, ko: "" }]],
  ])("찾기에서 아이가 누른 문장을 다시 읽은 것은 되풀이다: %s", (_, say) => {
    expect(lastIn(["m4", pick("s5"), "m2", { say }], M2)).toMatchObject({
      outcome: "unaided",
      helps: [],
    });
  });

  it("누른 문장을 다시 읽었어도 뒤 활동의 답을 드러냈거나, 아이의 답이 틀렸거나, 짚었으면 도움이다", () => {
    const say = [ko(FOUND)];
    const meant = ko("형이 버스를 타고 학교에 간다는 문장이에요.");
    const point = { sentenceId: "s5", word: null };
    const rows: Row[] = [
      ["m4", pick("s5"), "m2", { say: [...say, meant] }],
      ["m4", pick("s2"), "m2", { say }],
      ["m4", pick("s5"), "m2", { say, point }],
    ];
    for (const row of rows) expect(lastIn(row, M2)?.outcome).toBe("aided");
    // 같은 문장을 다시 찾는 활동에는 그 문장이 곧 답이다
    const again = madeOf(
      "t1",
      fakeStage("find", { questionKo: "어느 문장인가요?", answerId: "s5" }),
    );
    // 사이에 다른 활동이 있어도 같다
    const put: Row = ["m4", pick("s5"), "m3", { say }];
    expect(
      lastIn(put, ["m3", MILK, again], [again, pick("s5"), again]),
    ).toMatchObject({ priorHelp: true, helps: [{ turn: 1, kind: "told" }] });
  });

  it("고르기에서 아이가 고른 영어 보기를 다시 말한 것도 되풀이고, 그 문장의 다른 낱말까지 말했으면 도움이다", () => {
    const bus = madeOf(
      "t1",
      fakeStage("choose", {
        stemEn: "He takes the ___ to school.",
        stemKo: "형은 학교에 무엇을 타고 가요?",
        options: ["bus", "car"],
        answer: "bus",
      }),
    );
    const saying = (text: string) =>
      lastIn([bus, pick("bus"), "m4", { say: [ko(text)] }], M4)?.outcome;
    expect(saying("맞아요, bus 예요!")).toBe("unaided");
    expect(saying("맞아요, takes the bus 예요!")).toBe("aided");
  });

  it("답 문장 전체를 읽어 준 것은 사이에 다른 활동이 있어도 m4 의 도움이다", () => {
    expect(
      lastIn(["m2", BUS, "m3", { say: [S5] }], ["m3", MILK, "m4"], M4),
    ).toMatchObject({
      outcome: "aided",
      helps: [{ turn: 1, deskId: "m2", kind: "told", answerShown: true }],
    });
  });
});

describeBase("가리킨 것이 없는 모름과 물음(F2)", () => {
  const M2: Row = ["m2", BUS, "m2"];
  const M3: Row = ["m3", MILK, "m3"];
  const M4: Row = ["m4", pick("s5"), "m4"];
  const M9: Row = ["m9", CAT, "m9"];
  const NEXT: Record<string, Row> = { m2: M2, m3: M3, m4: M4 };

  it.each(["m7", "m13", "m14"])(
    "글 전체를 묻는 %s 에서 모르겠다고 한 것은 뒤 활동의 도움이 아니다",
    (id) => {
      for (const [next, row] of Object.entries(NEXT))
        for (const more of [
          { help: "none" },
          { help: "narrow", say: [ko("괜찮아요.")] },
        ] as const) {
          expect(lastIn([id, STUCK, next, more], row)).toMatchObject({
            outcome: "unaided",
            helps: [],
          });
          expect(
            lastIn(
              [id, STUCK, "m13", more],
              ["m13", { kind: "write", text: "음", seconds: 1 }, next],
              row,
            )?.outcome,
          ).toBe("unaided");
        }
      // 그 활동 자신의 기록은 모름으로 남지만, 못한 것으로는 남지 않는다
      const { items, left } = recapIn([id, STUCK, "m2"], M2);
      expect(items[0]?.outcome).toBe("dontKnow");
      expect(left).toEqual([]);
    },
  );

  it.each<[string, Row[], Row]>([
    ["m7 에서 쓰는 법", [["m7", ask("이거 어떻게 써요?"), "m2"]], M2],
    ["m1 에서 이름 → m2", [["m1", ask("선생님은 이름이 뭐예요?"), "m2"]], M2],
    [
      "m1 에서 이름 → m3",
      [["m1", ask("선생님은 이름이 뭐예요?"), "m2"], M2.with(2, "m3") as Row],
      M3,
    ],
    ["m2 에서 날짜", [["m2", ask("오늘 며칠이에요?"), "m2"]], M2],
    [
      "m2 에서 숙제 → m4",
      [["m2", ask("왜 숙제가 있어요?"), "m2"], M2.with(2, "m4") as Row],
      M4,
    ],
    [
      "m9 에서 날짜",
      [
        ["m1", SEEN, "m9"],
        ["m9", ask("오늘 며칠이에요?"), "m9"],
      ],
      M9,
    ],
  ])(
    "어느 문장도 보기도 가리키지 않은 물음은 남지 않는다: %s",
    (_, past, now) => {
      expect(lastIn(...past, now)).toMatchObject({
        outcome: "unaided",
        helps: [],
      });
    },
  );

  it("책상에 답 문장이 있으면 모르겠어요와, 막연히 물은 차례에 적은 도움은 남는다", () => {
    expect(lastIn(["m3", STUCK, "m3"], M3)?.outcome).toBe("aided");
    const vague = ask("이거 어려워요?");
    expect(lastIn(["m2", vague, "m2", { help: "narrow" }], M2)).toMatchObject({
      outcome: "aided",
      helps: [{ kind: "helped" }],
    });
    // 그 차례에 말한 답과 짚음도 그대로다
    expect(lastIn(["m2", vague, "m2", { say: [TOLD_BUS] }], M2)?.outcome).toBe(
      "aided",
    );
    const point = { sentenceId: "s5", word: null };
    expect(lastIn(["m2", vague, "m2", { point }], M2)?.outcome).toBe("aided");
  });

  it("보기나 글의 낱말을 가리킨 물음은 남는다", () => {
    expect(lastIn(["m3", ask("주스예요?"), "m3"], M3)?.outcome).toBe("aided");
    expect(lastIn(["m1", ask("bus 가 뭐예요?"), "m2"], M2)?.outcome).toBe(
      "aided",
    );
    expect(lastIn(["m7", ask("bus 가 뭐예요?"), "m2"], M2)?.outcome).toBe(
      "aided",
    );
  });
});

describeBase("적은 도움은 닿은 문장에 남는다(F3)", () => {
  const M4: Row = ["m4", pick("s5"), "m4"];
  const LATE = {
    en: "My sister wakes up late.",
    ko: "우리 누나는 늦게 일어나요.",
  };
  it("낱말의 뜻을 푼 도움은 책상의 답이 아니라 그 낱말이 든 문장의 것이다", () => {
    const story = chat("우리 누나는 맨날 늦게 일어나요");
    const say = [
      ko("일찍 일어나는 형이랑 반대네요. late 는 '늦게'예요."),
      LATE,
    ];
    expect(
      lastIn(["m4", story, "m4", { help: "word_meaning", say }], M4),
    ).toMatchObject({ outcome: "unaided", helps: [] });
    // 푼 낱말이 답 문장에 있거나, 어느 낱말인지 찾지 못했으면 그대로 센다
    for (const own of [ko("bus 는 '버스'예요."), ko("이런 뜻이에요.")])
      expect(
        lastIn(["m4", story, "m4", { help: "word_meaning", say: [own] }], M4)
          ?.outcome,
      ).toBe("aided");
  });

  it.each(["reread", "compare_sentences"] as const)(
    "활동을 놓는 차례의 %s 는 말에서 찾은 문장에만 남고, 찾지 못했으면 새 활동에 남는다",
    (help) => {
      const text = "형이 학교에 버스타고 간대요";
      const wrote = { kind: "write", text, seconds: 1 } as const;
      const EARLY = {
        en: "My brother wakes up early.",
        ko: "우리 형은 일찍 일어나요.",
      };
      const outcomeOf = (say: DidStep["say"]) =>
        lastIn(["m15", wrote, "m3", { help, say }], ["m3", MILK, "m3"])
          ?.outcome;
      expect(outcomeOf([EARLY, ko("late 는 '늦게'예요."), LATE])).toBe(
        "unaided",
      );
      expect(outcomeOf([ko("다시 읽어 봐요.")])).toBe("aided");
      expect(outcomeOf([EARLY, MILK_LINE])).toBe("aided");
    },
  );
});

describeBase("아이가 스스로 먼저 적은 답(F5)", () => {
  const M4: Row = ["m4", pick("s5"), "m4"];
  const WROTE = ask("버스요! 근데 고양이는 왜 형 침대에서 자요?");
  const CAT_LINE = {
    en: "My cat sleeps on his bed.",
    ko: "우리 고양이는 형 침대에서 자요.",
  };
  const SAW = ko("'버스요'라고 쓴 것 봤어요!");
  const M2: Row = ["m2", BUS, "m4", { say: [TOLD_BUS] }];
  it("그 말과, 그 답을 되풀이한 선생님의 말은 같은 문장을 묻는 뒤 활동에도 세지 않는다", () => {
    const more = {
      help: "reread",
      point: { sentenceId: "s7", word: null },
      say: [SAW, CAT_LINE],
    } as const;
    expect(lastIn(["m2", WROTE, "m2", more], M2, M4)).toMatchObject({
      outcome: "unaided",
      helps: [],
    });
  });
  it("그 차례에 선생님이 그 문장에 준 도움이나 짚음, 귀띔이 있으면 센다", () => {
    for (const more of [
      { help: "narrow", say: [SAW] },
      { point: { sentenceId: "s5", word: null } },
      { say: [ko("bus 라는 낱말이 있는 문장이 답이에요.")] },
    ] as const)
      expect(lastIn(["m2", WROTE, "m2", more], M2, M4)?.outcome).toBe("aided");
  });
});

describeBase("다시 볼 것", () => {
  it("응답을 받지 못했어도 맞힌 물음이면 오르지 않는다", () => {
    const steps = stepsOf(
      ["m2", pick("걸어서"), "m2", { noReply: "failed" }],
      ["m2", BUS, "m2", { noReply: "failed" }],
    );
    const now = steps.at(-1) as DidStep;
    expect(againTextOf(steps.slice(0, -1), now, deskOf("m1"), source)).toBe("");
  });

  describe("활동마다 마지막 결과로 정한다(F7)", () => {
    const made = madeOf(
      "t1",
      fakeStage("find", { questionKo: "어느 문장인가요?", answerId: "s5" }),
    );
    const ASK = "어느 문장인가요?";
    const BUS_ASK = "형은 학교에 어떻게 가나요?";
    it.each<[string, Row[], string[]]>([
      [
        "만든 활동에서 모르겠다고 한 뒤 정답과 다르게 답함",
        [
          [made, STUCK, made],
          [made, pick("s1"), "m1"],
        ],
        [ASK],
      ],
      [
        "만든 활동에서 모르겠다고 한 뒤 정답과 같게 답함",
        [
          [made, STUCK, made],
          [made, pick("s5"), "m1"],
        ],
        [],
      ],
      ["만든 활동에서 한 번 다르게 답함", [[made, pick("s1"), "m1"]], []],
      [
        "맞힌 활동이 다시 놓여 틀림",
        [
          ["m2", BUS, "m2"],
          ["m2", pick("걸어서"), "m1"],
        ],
        [BUS_ASK],
      ],
      [
        "도움을 받고 맞힌 활동이 다시 놓여 틀림",
        [
          ["m2", STUCK, "m2"],
          ["m2", BUS, "m2"],
          ["m2", pick("걸어서"), "m1"],
        ],
        [BUS_ASK],
      ],
      [
        "틀린 뒤 맞힘",
        [
          ["m2", pick("걸어서"), "m2"],
          ["m2", BUS, "m1"],
        ],
        [],
      ],
    ])("%s", (_, rows, again) => {
      const all: Row[] = [...rows, ["m1", SEEN, "m1"]];
      const recap = recapIn(...all);
      const steps = stepsOf(...all);
      expect(recap.left).toEqual(again);
      const now = steps.at(-1) as DidStep;
      const text = againTextOf(steps.slice(0, -1), now, deskOf("m1"), source);
      expect(text.match(/"[^"]+"/g) ?? []).toEqual(again.map((a) => `"${a}"`));
    });
  });
});

describeBase("'답이 드러남' 표시(F8)", () => {
  const helpsAfter = (say: DidStep["say"], ...rows: Row[]) =>
    lastIn(["m1", chat("네"), rows[0]?.[0] ?? "m1", { say }], ...rows)?.helps;
  it("답 전체나 답 문장이 나온 때에만 참이다. 셈(aided)은 그대로다", () => {
    const M2: Row = ["m2", BUS, "m2"];
    for (const [text, answerShown] of [
      ["형은 버스를 타고 학교에 가요.", true],
      ["버스가 나오는 문장이 있어요.", false],
    ] as const) {
      expect(
        lastIn(["m1", chat("네"), "m2", { say: [ko(text)] }], M2),
      ).toMatchObject({
        outcome: "aided",
        helps: [{ kind: "told", answerShown }],
      });
    }
    const line = { en: "He takes the bus to school.", ko: "이 문장이에요." };
    expect(helpsAfter([line], M2)).toMatchObject([
      { kind: "told", answerShown: true },
    ]);
  });

  it("앞 두 글자나 한 글자가 겹친 것은 드러난 것이 아니다(실제 수업의 두 꼴)", () => {
    const early = madeOf(
      "t1",
      fakeStage("choose", {
        stemEn: null,
        stemKo: "형은 학교에 언제 도착하나요?",
        options: ["늦게 도착해요", "일찍 도착해요"],
        answer: "일찍 도착해요",
      }),
    );
    const who = madeOf(
      "t1",
      fakeStage("choose", {
        stemEn: "___ drink juice.",
        stemKo: "누가 마시나요?",
        options: ["나", "형"],
        answer: "나",
      }),
    );
    const step = stepsOf([
      "m1",
      chat("네"),
      "m1",
      { say: [ko("우리 형은 일찍 일어나요."), ko("글에 나온 이야기예요.")] },
    ])[0] as DidStep;
    for (const desk of [early, who])
      expect(isAnswerGiven({ kind: "told" }, step, desk, COUNT_RULES)).toBe(
        false,
      );
  });
});
