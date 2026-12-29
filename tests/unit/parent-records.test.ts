// 저장된 시도에서 아이의 글을 꺼내는 규칙(부모 화면 1차 묶음 바 · spec 설계 2-5 '최근 기록').
import { describe, expect, it } from "vitest";
import {
  firstLineOf,
  type RecordAttempt,
  type RecordLesson,
  recordFeedbackOf,
  recordLinesOf,
} from "@/core/parent/records";
import type { Activity } from "@/core/session/preview";

const at = (minute: number) => new Date(Date.UTC(2026, 11, 23, 9, minute));
const attempt = (
  activityNo: number,
  input: object,
  minute = activityNo,
): RecordAttempt => ({
  activityNo,
  input: { v: 2, step: "final", ...input },
  at: at(minute),
});
/** 시험에 쓰는 칸만 든 수업. */
const lesson = (
  content: object,
  activities: Activity[],
  teach?: object,
): RecordLesson => ({
  lesson: { content, teach } as unknown as RecordLesson["lesson"],
  activities,
});
const linesOf = (rows: RecordAttempt[], from: RecordLesson | null = null) =>
  recordLinesOf(rows, from).map(({ prompt, answers, right }) => ({
    prompt,
    answers,
    right,
  }));

describe("쓴 글", () => {
  const composition = lesson({ shape: "composition", task: "내 방 소개" }, [
    { kind: "preview" },
    { kind: "draft" },
  ]);

  it("초고는 과제와 글 전체이고, 끝 시도가 있으면 쓰던 글은 쓰지 않는다", () => {
    const progress = attempt(
      2,
      { kind: "draft", step: "progress", text: "My" },
      1,
    );
    const late = attempt(2, { kind: "draft", step: "progress", text: "X" }, 9);
    const done = attempt(2, { kind: "draft", text: "My room.\nI like it." }, 5);
    expect(linesOf([late, done, progress], composition)).toEqual([
      { prompt: "내 방 소개", answers: ["My room.\nI like it."], right: null },
    ]);
    // 끝내지 않은 초고는 마지막으로 쓰던 글이다
    expect(linesOf([progress], composition)[0]?.answers).toEqual(["My"]);
  });

  it("문장 틀은 문장마다 한 줄이고, 짝은 짝의 틀을 물음으로 쓴다", () => {
    const sentences = [
      { frame: "I have ___.", spare: { frame: "You have ___." } },
      { frame: "It is ___.", spare: { frame: "She is ___." } },
    ];
    const from = lesson({ shape: "guided", sentences }, [
      { kind: "writing-guided" },
      { kind: "spare", base: "writing-guided", index: 0 },
    ]);
    const rows = [
      attempt(1, {
        kind: "writing-guided",
        sentences: ["I have a cat.", "It is"],
      }),
      attempt(2, {
        kind: "writing-guided",
        slot: "spare",
        items: [1],
        sentences: ["She is tall."],
      }),
    ];
    expect(linesOf(rows, from)).toEqual([
      { prompt: "I have ___.", answers: ["I have a cat."], right: null },
      { prompt: "It is ___.", answers: ["It is"], right: null },
      { prompt: "She is ___.", answers: ["She is tall."], right: null },
    ]);
  });

  it("카드 답은 채점과 같이 잇고, 첫 답이 틀리면 정답을 낸다", () => {
    const from = lesson(
      {
        shape: "items",
        items: [
          {
            type: "assemble-sentence",
            cards: ["I", "run", "."],
            meaningKo: "나는 달려요.",
            accepted: ["I run."],
          },
          { type: "copy-tiles", word: "ship", tiles: [], accepted: ["ship"] },
        ],
      },
      [
        { kind: "writing-item", index: 0 },
        { kind: "writing-item", index: 1 },
      ],
    );
    const tiles = (...pieces: string[]) => ({ kind: "tiles", pieces });
    const rows = [
      attempt(1, {
        kind: "writing-item",
        tries: [tiles("run", "I", "."), tiles("I", "run", ".")],
      }),
      attempt(2, { kind: "writing-item", tries: [tiles("sh", "i", "p")] }),
    ];
    expect(linesOf(rows, from)).toEqual([
      {
        prompt: "나는 달려요.",
        answers: ["run I.", "I run."],
        right: "I run.",
      },
      { prompt: "ship", answers: ["ship"], right: null },
    ]);
  });
});

describe("고친 문장", () => {
  const from = lesson({ shape: "guided", sentences: [{ frame: "I ___." }] }, [
    { kind: "writing-guided" },
  ]);
  const wrote = attempt(1, {
    kind: "writing-guided",
    sentences: ["I runs.", "I eat."],
  });
  const fix = (minute: number, ...fixed: string[]) =>
    attempt(1, { kind: "writing-guided-fix", step: "progress", fixed }, minute);

  it("마지막으로 고친 문장이 그 문장의 둘째 답이고, 고치지 않은 문장에는 붙지 않는다", () => {
    expect(
      linesOf(
        [fix(9, "I run.", "I eat."), wrote, fix(5, "I ran.", "I eat.")],
        from,
      ).map((l) => l.answers),
    ).toEqual([["I runs.", "I run."], ["I eat."]]);
    // 내용을 모르는 옛 수업에서도 같다
    expect(linesOf([wrote, fix(5, "I run.", "I eat.")])[0]?.answers).toEqual([
      "I runs.",
      "I run.",
    ]);
  });
});

describe("짝과 정답", () => {
  const choice = (name: string, answerNo: number) => ({
    options: [`${name} 하나`, `${name} 둘`],
    answerNo,
  });
  const reading = lesson(
    {
      passage: "",
      questions: [
        {
          prompt: "혼자 물음",
          ...choice("혼자", 1),
          spare: { prompt: "짝 물음", ...choice("짝", 2) },
        },
      ],
    },
    [
      { kind: "reading-question", index: 0 },
      { kind: "spare", base: "reading-question", index: 0 },
    ],
  );
  const speaking = lesson(
    {
      repeat: {
        words: ["cow"],
        sentences: ["I see a cow."],
        spares: { words: ["pig"], sentences: ["I see a pig."] },
      },
      listening: [
        {
          script: "혼자 소리",
          ...choice("혼자", 1),
          spare: { script: "짝 소리", ...choice("짝", 2) },
        },
        { script: "소리", prompt: "듣기 물음", ...choice("혼자", 1) },
      ],
      questions: [],
    },
    [
      { kind: "listening", index: 0 },
      { kind: "spare", base: "listening", index: 0 },
      { kind: "listening", index: 1 },
      { kind: "repeat-word", index: 0 },
      { kind: "spare", base: "repeat-word", index: 0 },
      { kind: "repeat-sentence", index: 0 },
      { kind: "spare", base: "repeat-sentence", index: 0 },
    ],
  );
  const heard = (kind: string, text: string, over: object = {}) => ({
    kind,
    heard: [text],
    failures: 0,
    ...over,
  });
  const spare = { slot: "spare" };

  it("읽기의 짝은 짝의 물음과 보기를 쓰고 한 번 더 한 줄로 표시된다", () => {
    const rows = [
      attempt(1, { kind: "reading-question", tries: [2, 1] }),
      attempt(2, { kind: "reading-question", ...spare, tries: [1, 2] }),
    ];
    expect(recordLinesOf(rows, reading)).toEqual([
      {
        key: "1-0",
        prompt: "혼자 물음",
        answers: ["혼자 둘", "혼자 하나"],
        right: "혼자 하나",
        graded: true,
        spare: false,
      },
      {
        key: "2-0",
        prompt: "짝 물음",
        answers: ["짝 하나", "짝 둘"],
        right: "짝 둘",
        graded: true,
        spare: true,
      },
    ]);
  });

  it("듣기의 물음은 물음 글이고 없으면 들려준 말이며, 짝은 짝의 것이다", () => {
    const rows = [
      attempt(1, { kind: "listening", tries: [1] }),
      attempt(2, { kind: "listening", ...spare, tries: [1] }),
      attempt(3, { kind: "listening", tries: [2] }),
    ];
    expect(linesOf(rows, speaking)).toEqual([
      { prompt: "혼자 소리", answers: ["혼자 하나"], right: null },
      { prompt: "짝 소리", answers: ["짝 하나"], right: "짝 둘" },
      { prompt: "듣기 물음", answers: ["혼자 둘"], right: "혼자 하나" },
    ]);
  });

  it("따라 말하기의 짝은 짝의 낱말과 문장이 물음이다", () => {
    const rows = [
      attempt(4, heard("repeat-word", "cow")),
      attempt(5, heard("repeat-word", "pig", spare)),
      attempt(6, heard("repeat-sentence", "a cow")),
      attempt(7, heard("repeat-sentence", "a pig", spare)),
    ];
    expect(
      recordLinesOf(rows, speaking).map((l) => [l.prompt, l.spare, l.graded]),
    ).toEqual([
      ["cow", false, false],
      ["pig", true, false],
      ["I see a cow.", false, false],
      ["I see a pig.", true, false],
    ]);
  });

  it("소리가 나지 않은 듣기는 틀린 보기를 골랐어도 정답을 매기지 않는다", () => {
    const rows = [
      attempt(1, { kind: "listening", tries: [2], techError: "speak_fail" }),
    ];
    expect(recordLinesOf(rows, speaking)[0]).toMatchObject({
      answers: ["혼자 둘"],
      right: null,
      graded: false,
    });
  });
});

describe("첨삭", () => {
  const value = {
    praise: "잘 썼어요.",
    corrections: [
      { original: "I has", corrected: "I have", reason: "I 뒤에는 have" },
    ],
    modelAnswer: "I have a dog.",
    rubric: { task: 3, grammar: 3, vocabulary: 3 },
  };
  const draft = {
    ...attempt(3, { kind: "draft", text: "I has a dog." }),
    aiFeedback: { state: "ready", value } as unknown,
  };
  const shown = {
    spare: false,
    failed: false,
    praise: "잘 썼어요.",
    fixes: value.corrections,
  };

  it("칭찬과 고칠 곳은 늘 내고, 모범 답안은 고쳐 쓴 뒤에만 낸다", () => {
    expect(recordFeedbackOf([draft], { rewritten: false })).toEqual([
      { key: "3", ...shown, modelAnswer: null },
    ]);
    expect(recordFeedbackOf([draft], { rewritten: true })[0]?.modelAnswer).toBe(
      "I have a dog.",
    );
  });

  it("첨삭을 기다리거나 하지 못한 글과 원문을 지운 글에는 없다", () => {
    for (const aiFeedback of [
      null,
      { state: "pending", failures: 0, refusals: 0 },
      { state: "failed", reason: "refusal", failures: 0, refusals: 2 },
    ])
      expect(
        recordFeedbackOf([{ ...draft, aiFeedback }], { rewritten: false }),
      ).toEqual([]);
    const gone = { ...draft, input: null };
    expect(recordFeedbackOf([gone], { rewritten: true })).toEqual([]);
    expect(
      recordFeedbackOf([{ ...gone, aiFeedback: null }], {
        source: value,
        rewritten: true,
      }),
    ).toEqual([]);
  });

  it("고쳐 쓰는 세션은 그 첨삭을 받아 보인다", () => {
    const rows = [
      {
        ...attempt(3, { kind: "rewrite", text: "I have a dog." }),
        aiFeedback: null,
      },
    ];
    expect(
      recordFeedbackOf(rows, { source: value, rewritten: true }),
    ).toMatchObject([{ ...shown, modelAnswer: "I have a dog." }]);
  });

  it("쓰기 확인(4 · 5단계)은 활동마다 하나이고, 짝과 하지 못한 확인을 가른다", () => {
    const fix = { original: "runs", corrected: "run", reason: "I 뒤에는 run" };
    const ok = (praise: string) => ({
      state: "ok",
      value: {
        praise,
        sentences: [],
        fixes: [{ sentenceIndex: 0, distractors: ["ran"], ...fix }],
      },
    });
    const guided = (no: number, aiFeedback: object, over: object = {}) => ({
      ...attempt(no, {
        kind: "writing-guided",
        sentences: ["I runs."],
        ...over,
      }),
      aiFeedback,
    });
    expect(
      recordFeedbackOf(
        [
          guided(3, { state: "failed", reason: "error" }),
          guided(2, ok("한 번 더 잘 썼어요."), { slot: "spare" }),
          guided(1, ok("잘 썼어요.")),
        ],
        { rewritten: false },
      ),
    ).toEqual([
      {
        key: "1",
        spare: false,
        failed: false,
        praise: "잘 썼어요.",
        fixes: [fix],
        modelAnswer: null,
      },
      {
        key: "2",
        spare: true,
        failed: false,
        praise: "한 번 더 잘 썼어요.",
        fixes: [fix],
        modelAnswer: null,
      },
      {
        key: "3",
        spare: false,
        failed: true,
        praise: "",
        fixes: [],
        modelAnswer: null,
      },
    ]);
  });
});

describe("말한 내용", () => {
  const from = lesson(
    {
      repeat: { words: ["cow"], sentences: [] },
      listening: [],
      questions: [{ en: "What is it?", spare: { en: "Who is he?" } }],
    },
    [
      { kind: "together", index: 0 },
      { kind: "question", index: 0 },
      { kind: "spare", base: "question", index: 0 },
    ],
    { together: [{ en: "Do you see it?" }] },
  );

  it("질문마다 물음과 말한 글을 모두 내고, 짝은 짝의 질문이다", () => {
    const rows = [
      attempt(1, {
        kind: "together",
        index: 0,
        tries: [{ choice: 1 }, { heard: "Yes." }],
      }),
      attempt(2, {
        kind: "question",
        heard: ["A cow", ""],
        echo: "It is a cow.",
        failures: 0,
      }),
      attempt(3, {
        kind: "question",
        slot: "spare",
        heard: ["He is Tom."],
        failures: 0,
      }),
    ];
    expect(linesOf(rows, from)).toEqual([
      { prompt: "Do you see it?", answers: ["Yes."], right: null },
      {
        prompt: "What is it?",
        answers: ["A cow", "It is a cow."],
        right: null,
      },
      { prompt: "Who is he?", answers: ["He is Tom."], right: null },
    ]);
  });

  it("말하지 않았거나 꼴을 읽을 수 없는 시도는 줄이 없다", () => {
    const rows = [
      attempt(2, {
        kind: "question",
        heard: [],
        failures: 1,
        skipped: "no_mic",
      }),
      { activityNo: 3, input: null, at: at(3) },
      { activityNo: 4, input: { kind: "모르는 꼴" }, at: at(4) },
    ];
    expect(linesOf(rows, from)).toEqual([]);
  });
});

describe("수업 내용과 맞지 않는 시도", () => {
  it("활동의 종류가 다르면 물음 없이 아이의 말만 내고, 고른 번호는 뜻이 없어 내지 않는다", () => {
    const from = lesson(
      { passage: "", questions: [] },
      [{ kind: "preview" }, { kind: "preview" }, { kind: "preview" }],
      { together: [{ en: "Do you see it?" }] },
    );
    const rows = [
      attempt(1, { kind: "repeat-word", heard: ["cow"], failures: 0 }),
      attempt(2, { kind: "reading-question", tries: [2] }),
      attempt(3, { kind: "together", index: 0, tries: [{ heard: "Yes." }] }),
    ];
    const speaking = lesson(
      { repeat: { words: [], sentences: [] }, listening: [], questions: [] },
      [...from.activities],
      { together: [{ en: "Do you see it?" }] },
    );
    expect(linesOf(rows, speaking)).toEqual(linesOf(rows, from));
    expect(linesOf(rows, from)).toEqual([
      { prompt: null, answers: ["cow"], right: null },
      { prompt: null, answers: ["Yes."], right: null },
    ]);
  });
});

describe("수업 내용을 모르는 쓰기 문항", () => {
  it("자판으로 쓴 글만 물음 없이 내고, 카드와 번호는 내지 않는다", () => {
    const rows = [
      attempt(1, {
        kind: "writing-item",
        tries: [{ kind: "text", text: "ship" }],
      }),
      attempt(2, {
        kind: "writing-item",
        tries: [{ kind: "tiles", pieces: ["sh", "ip"] }],
      }),
      attempt(3, { kind: "writing-item", tries: [{ kind: "choice", no: 1 }] }),
    ];
    expect(linesOf(rows)).toEqual([
      { prompt: null, answers: ["ship"], right: null },
    ]);
  });
});

describe("첫 문장", () => {
  it("낱말보다 문장을 먼저 고르고, 긴 글은 첫 문장만 낸다", () => {
    expect(firstLineOf(["apple", "I like apples. They are red."])).toBe(
      "I like apples.",
    );
    expect(firstLineOf(["My room\nI have a bed."])).toBe("My room");
    expect(firstLineOf(["It is 3.5 m long. Wow."])).toBe("It is 3.5 m long.");
    expect(firstLineOf(["apple"])).toBe("apple");
    expect(firstLineOf(["", "  "])).toBeNull();
  });
});
