// AI 읽기 수업의 기록에서 부모에게 보일 것을 꺼내는 규칙과 그 글(정본 4절 '최근 기록' · 13절 C325 ⑤ · AC-R21).
// 아이의 끝 종이와 갈래가 같은지는 진짜 엔진으로 되풀이한 지난 수업 넷(past-lessons.json)으로 견준다.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { RecentView } from "@/app/(parent)/parent/panels/recent";
import { ReadingRecordView } from "@/app/(parent)/parent/records/reading/[sessionId]/page";
import { isTaught, recapPartsOf } from "@/components/tutor/recap-parts";
import type { Activity } from "@/core/parent/activity";
import {
  isReadingErased,
  type ReadingCounts,
  type ReadingRecord,
  type ReadingTurn,
  readingLineOf,
  readingViewOf,
} from "@/core/parent/reading-record";
import {
  outcomeText,
  readingResultText,
  READING_RECORD_TEXT as TEXT,
} from "@/core/parent/text/reading-record";
import { USAGE_LEARNING_TEXT } from "@/core/parent/text/usage-learning";
import type { LiveHelp, LiveRecapItem } from "@/core/tutor/reading/contract";
import { engine } from "@/core/tutor/reading/engine";
import type { TutorTurn } from "@/core/tutor/reading/shape";
import { liveWireOf } from "../fixtures/tutor/engine/fake-teacher";
import PAST from "../fixtures/tutor/engine/past-lessons.json";
import { type PastLesson, replayOps } from "../fixtures/tutor/engine/replay";
import {
  contentOf,
  type SeedLessonId,
  seedSource,
} from "../fixtures/tutor/engine/seed-lesson";
import { itemOf } from "../fixtures/tutor/screen/views";

const content = contentOf("six-story");
const [c1, c3] = ["c1", "c3"].map((id) =>
  content.checks.find((c) => c.id === id),
);
if (c1?.kind !== "find" || c3?.kind !== "choose")
  throw new Error("시험에 쓰는 문항의 종류가 다르다");

const turn = (
  turnNo: number,
  input: ReadingTurn["input"],
  over: Partial<ReadingTurn> = {},
): ReadingTurn => ({
  turnNo,
  inputKind: (input as { kind?: string } | null)?.kind ?? "answer",
  deskKind: "choose",
  materialId: "c3",
  input,
  desk: null,
  say: null,
  result: null,
  ...over,
});
const answer = (text: string) => ({ kind: "answer", answer: text, text });
const record = (
  turns: ReadingTurn[],
  over: Partial<ReadingRecord> = {},
): ReadingRecord => ({ turns, closedItems: null, peeks: [], content, ...over });
const item = (at: number, over: Partial<LiveRecapItem>) =>
  itemOf(at, "choose", "물음", { deskId: "c3", ...over });
const help = (over: Partial<LiveHelp>): LiveHelp => ({
  turn: 1,
  deskId: "m1",
  kind: "told",
  answerShown: false,
  ...over,
});

describe("푼 문제", () => {
  it("AC-R21 영어로 묻는 수업의 물음은 영어 그대로이고, 다시 낸 답은 한 문제에 차례대로 모은다", () => {
    const wrong = c3.options.find((o) => o !== c3.answer) ?? "";
    const { problems } = readingViewOf(
      record([
        turn(1, answer(wrong), { result: "wrong" }),
        turn(2, { kind: "stuck" }, { result: "dontKnow" }),
        turn(3, answer(c3.answer), { result: "aided" }),
      ]),
    );
    expect(problems).toEqual([
      {
        key: "c3",
        prompt: c3.askEn,
        answers: [wrong, null, c3.answer],
        outcome: "aided",
      },
    ]);
  });

  it("우리말로 묻는 수업의 물음은 우리말이다", () => {
    const own = record([turn(1, answer(c3.answer), { result: "unaided" })], {
      content: { ...content, askIn: "ko" },
    });
    expect(readingViewOf(own).problems[0]?.prompt).toBe(c3.askKo);
  });

  it("끝 종이가 있으면 배운 뒤에 맞힌 것과 도움을 받고 맞힌 것을 가르고, 없으면 가르지 않는다", () => {
    const turns = [turn(2, answer(c3.answer), { result: "aided" })];
    const outcomeWith = (helps: LiveHelp[]) =>
      readingViewOf(
        record(turns, { closedItems: [item(2, { outcome: "aided", helps })] }),
      ).problems[0]?.outcome;
    expect(outcomeWith([help({})])).toBe("taught");
    expect(outcomeWith([help({ deskId: "c3", kind: "asked" })])).toBe("helped");
    expect(outcomeWith([help({ kind: "peeked" })])).toBe("helped");
    expect(readingViewOf(record(turns)).problems[0]?.outcome).toBe("aided");
  });

  it("끝 종이가 없어도, 푸는 동안 답이 든 문장의 뜻을 펴 보고 맞힌 것은 스스로 답한 것이 아니다", () => {
    const [sentenceId] = c1.answerLines;
    const outcomeWith = (peek: object) =>
      readingViewOf(
        record(
          [
            turn(3, answer("답"), {
              materialId: "c1",
              deskKind: "find",
              result: "unaided",
            }),
          ],
          { peeks: [{ deskId: "c1", sentenceId, afterTurn: 2, ...peek }] },
        ),
      ).problems[0]?.outcome;
    expect(outcomeWith({})).toBe("aided");
    // 답한 뒤 · 글을 읽을 때 · 다른 문장
    expect(outcomeWith({ afterTurn: 3 })).toBe("alone");
    expect(outcomeWith({ deskId: "m1" })).toBe("alone");
    expect(outcomeWith({ sentenceId: "s0" })).toBe("alone");
  });

  it("선생님이 만든 활동은 앞 차례에 놓인 물음을 쓰고 채점하지 않은 것으로 둔다", () => {
    const desk = {
      id: "t1",
      kind: "choose",
      stage: {
        taskKo: "골라요",
        choose: { stemKo: "무엇일까요?", stemEn: "" },
      },
    };
    const { problems } = readingViewOf(
      record([
        turn(1, { kind: "seen", words: [] }, { deskKind: "story", desk }),
        turn(2, answer("a"), { materialId: null, desk: { id: "t1" } }),
        turn(3, answer("b"), { materialId: null }),
      ]),
    );
    expect(problems).toEqual([
      { key: "t1", prompt: "무엇일까요?", answers: ["a", "b"], outcome: null },
    ]);
  });

  it("글로 쓰는 종이는 쓴 글만 두고, 적지 않은 것은 두지 않는다", () => {
    const write = { materialId: null, deskKind: "write" };
    const view = (...turns: ReadingTurn[]) =>
      readingViewOf(record(turns)).problems;
    const stuck = turn(1, { kind: "stuck" }, { ...write, result: "dontKnow" });
    expect(view(stuck)).toEqual([]);
    expect(
      view(
        { ...stuck, desk: { id: "w1" } },
        turn(2, { kind: "write", text: "그래서요" }, write),
      ),
    ).toMatchObject([{ answers: ["그래서요"], outcome: null }]);
  });

  it("수업 파일을 읽을 수 없거나 저장된 꼴이 달라도 오류 없이 아이의 답을 낸다", () => {
    const view = readingViewOf(
      record(
        [
          turn(1, answer("a"), { result: "unaided", desk: 3, say: ["옛 꼴"] }),
          turn(2, { kind: "모름" }),
          turn(3, "글"),
        ],
        { content: { titleKo: "x" }, peeks: null, closedItems: [{}] },
      ),
    );
    expect(view).toMatchObject({
      stories: null,
      problems: [{ prompt: null, answers: ["a"], outcome: "alone" }],
      questions: [],
    });
  });
});

describe("읽은 글과 물은 것", () => {
  it("넘긴 글만 오늘의 글부터 적고, 눌러 보낸 말은 물은 것에 들지 않는다", () => {
    const seen = { kind: "seen", words: [] };
    const say = [
      { type: "talk", ko: "좋은 질문이에요." },
      { type: "sentence", en: "It is flour.", meaningKo: "밀가루예요." },
    ];
    const view = readingViewOf(
      record([
        turn(1, seen, { deskKind: "story", materialId: "n1" }),
        turn(2, seen, { deskKind: "story", materialId: "m1" }),
        turn(
          3,
          { kind: "talk", text: "더 읽어 주세요", isOffer: true },
          { say },
        ),
        turn(4, { kind: "talk", text: "왜 하얘요?" }, { say }),
        turn(5, { kind: "talk", text: "또요?" }),
      ]),
    );
    expect(view.stories).toEqual([
      content.story.title,
      content.newStories.find((n) => n.id === "n1")?.story.title,
    ]);
    expect(view.questions).toEqual([
      { key: "4", text: "왜 하얘요?", answer: say },
      { key: "5", text: "또요?", answer: [] },
    ]);
  });

  it("오늘 글의 문제를 풀었으면, 글을 넘긴 차례가 없어도 오늘의 글을 읽은 글에 적는다", () => {
    const storiesOf = (...turns: ReadingTurn[]) =>
      readingViewOf(record(turns)).stories;
    const today = content.story.title;
    const [more] = content.more;
    const [added] = content.newStories;
    const solved = (materialId: string) =>
      turn(2, answer("a"), { materialId, result: "wrong" });
    expect(storiesOf(solved("c3"))).toEqual([today]);
    expect(storiesOf(solved(more.id))).toEqual([today]);
    expect(storiesOf(solved(added.items[0].id))).toEqual([]);
    expect(storiesOf(turn(1, { kind: "talk", text: "뭐예요?" }))).toEqual([]);
  });

  it("입력이 모두 비어 있으면 지운 원문이다", () => {
    expect(isReadingErased([turn(1, null), turn(2, null)])).toBe(true);
    expect(isReadingErased([turn(1, null), turn(2, answer("a"))])).toBe(false);
  });
});

/** 진짜 엔진으로 되풀이한 수업을 저장된 꼴로 만들고, 문제마다의 갈래 · 물은 것 · 읽은 글이 아이의 끝 종이와 같은지 견준다. */
function sameAsRecap(past: PastLesson): ReadingCounts {
  const turns: TutorTurn[] = [];
  let closed: ReturnType<typeof engine.close> | undefined;
  let peeks: unknown = [];
  const { answered, skip, close } = engine;
  const spies = [
    vi.spyOn(engine, "answered").mockImplementation((...args) => {
      const next = answered(...args);
      if (next.type === "answered") turns.push(next.turn);
      return next;
    }),
    vi.spyOn(engine, "skip").mockImplementation((...args) => {
      const next = skip(...args);
      turns.push(next.turn);
      return next;
    }),
    vi.spyOn(engine, "close").mockImplementation((...args) => {
      peeks = args[1].peeks;
      closed = close(...args);
      if (closed.turn) turns.push(closed.turn);
      return closed;
    }),
  ];
  const id = past.lesson as SeedLessonId;
  try {
    replayOps(seedSource(id), past);
  } finally {
    for (const spy of spies) spy.mockRestore();
  }
  const view = closed?.recap;
  if (!view?.recap) throw new Error("끝 종이가 없다");
  const { recap } = view;
  const { did } = recapPartsOf(recap, view.trail as never);
  // DB 를 지난 것과 같게 JSON 으로 한 번 옮긴다
  const saved: ReadingRecord = JSON.parse(
    JSON.stringify({
      turns: turns.map(({ output, ...own }) => ({
        ...own,
        desk: output?.desk ?? null,
        say: output?.say ?? null,
      })),
      closedItems: recap.items,
      peeks,
      content: contentOf(id),
    }),
  );
  const own = readingViewOf(saved);
  const asksOf = (outcome: string) => {
    const keys = own.problems.flatMap((p) =>
      p.outcome === outcome ? [p.key] : [],
    );
    return new Set(
      recap.items.flatMap((i) => (keys.includes(i.deskId) ? [i.askKo] : [])),
    );
  };
  expect(own.problems.length).toBeGreaterThan(0);
  expect(asksOf("alone")).toEqual(new Set(did.alone));
  expect(asksOf("taught")).toEqual(new Set(did.taught));
  expect(asksOf("helped")).toEqual(
    new Set(did.helped.filter((ask) => !did.taught.includes(ask))),
  );
  expect(asksOf("again")).toEqual(new Set(recap.left.filter(Boolean)));
  expect(asksOf("aided").size).toBe(0);
  expect(own.questions.map((q) => q.text)).toEqual(did.talks);
  // 네 수업 모두 오늘 글의 문제를 풀었다
  expect(own.stories?.[0]).toBe(contentOf(id).story.title);
  expect(own.stories).toContain(recap.storyTitle);
  const { counts } = readingLineOf(saved);
  const { problems: all, ...byOutcome } = counts;
  for (const [outcome, count] of Object.entries(byOutcome))
    expect(count, outcome).toBe(
      own.problems.filter((p) => p.outcome === outcome).length,
    );
  expect(all).toBe(sumOf(counts));
  expect(all).toBe(own.problems.filter((p) => p.outcome !== null).length);

  // 닫히지 않은 때에는 차례만으로 센다. 문제의 수와 남은 것이 같고, 스스로 답한 것을 끝 종이보다 많이 세지 않는다
  const open = readingViewOf({ ...saved, closedItems: null });
  const keysOf = (view: typeof own, outcome: string) =>
    view.problems.flatMap((p) => (p.outcome === outcome ? [p.key] : []));
  expect(open.problems.map((p) => p.answers)).toEqual(
    own.problems.map((p) => p.answers),
  );
  expect(keysOf(open, "again")).toEqual(keysOf(own, "again"));
  expect(keysOf(open, "alone")).toEqual(keysOf(own, "alone"));
  return counts;
}
/** 갈래마다의 수를 더한 것. */
const sumOf = ({ problems: _, ...byOutcome }: ReadingCounts) =>
  Object.values(byOutcome).reduce((sum, count) => sum + count, 0);

/** 이야기를 넘기고 문제 다섯을 푼 수업: 셋은 스스로, 하나는 틀린 뒤에 맞히고, 하나는 모르겠다고 한 채 마친다. */
function fiveChecks(): PastLesson {
  const lessonId = "live-19700101-090009";
  const find = (id: string) => {
    const found = content.checks.find((c) => c.id === id);
    if (!found) throw new Error(`문항이 없다: ${id}`);
    return found;
  };
  const right = (id: string) => {
    const check = find(id);
    return check.kind === "choose" ? check.answer : check.answerLines[0];
  };
  const wrong = (id: string) => {
    const check = find(id);
    if (check.kind !== "choose") throw new Error(`고르는 문항이 아니다: ${id}`);
    return check.options.find((o) => o !== check.answer) ?? "";
  };
  const steps: { deskId: string; input: object; next: string | null }[] = [
    { deskId: "m1", input: { kind: "seen", words: [] }, next: "c1" },
    { deskId: "c1", input: answer(right("c1")), next: "c3" },
    { deskId: "c3", input: answer(right("c3")), next: "c5" },
    // c4 와 같은 문장을 보므로 먼저 푼다. c4 를 틀린 뒤이면 도움을 받은 것이 된다
    { deskId: "c5", input: answer(right("c5")), next: "c4" },
    { deskId: "c4", input: answer(wrong("c4")), next: null },
    { deskId: "c4", input: answer(right("c4")), next: "c6" },
    { deskId: "c6", input: { kind: "stuck" }, next: null },
  ];
  const ops = steps.flatMap(({ deskId, input, next }, i): PastLesson["ops"] => [
    {
      kind: "act",
      at: 2 * i,
      body: {
        ...input,
        seconds: 1,
        lessonId,
        deskId,
        turn: i + 1,
        clickedAt: 0,
      },
    },
    {
      kind: "answered",
      at: 2 * i + 1,
      text: JSON.stringify(
        liveWireOf(next ? { useMaterial: next, isCheck: true } : {}),
      ),
    },
  ]);
  return {
    lesson: "six-story",
    lessonId,
    parent: PAST[0].parent as PastLesson["parent"],
    turns: steps.length,
    ops: [...ops, { kind: "end", at: 100 }],
    state: "",
    recap: "",
  };
}

describe("아이의 끝 종이와 같은 갈래", () => {
  it.each(PAST as PastLesson[])(
    "지난 수업 $lesson $turns 차례: 스스로 답한 것 · 배운 뒤에 맞힌 것 · 도움을 받은 것 · 남은 것 · 물은 것이 같다",
    { timeout: 60_000 },
    (past) => {
      sameAsRecap(past);
    },
  );

  it("스스로 답한 문제가 여럿인 수업도 닫힌 때와 닫히기 전에 끝 종이와 같다", () => {
    expect(sameAsRecap(fiveChecks())).toEqual({
      problems: 5,
      alone: 3,
      taught: 0,
      helped: 1,
      aided: 0,
      again: 1,
    });
  });

  it("배운 것만으로 맞혔는지를 끝 종이와 같은 규칙으로 가른다", () => {
    const kinds = [
      "wrong",
      "stuck",
      "asked",
      "helped",
      "told",
      "shown",
      "pointed",
      "peeked",
    ] as const;
    const one = kinds.flatMap((kind) =>
      ["m1", "c3"].map((deskId) => help({ kind, deskId })),
    );
    const lists = [[], ...one.map((h) => [h])].concat(
      one.flatMap((a) => one.map((b) => [a, b])),
    );
    for (const answerShown of [true, false])
      for (const helps of lists) {
        const own = item(1, { outcome: "aided", answerShown, helps });
        const [problem] = readingViewOf(
          record([turn(1, answer("a"))], { closedItems: [own] }),
        ).problems;
        expect(problem?.outcome, JSON.stringify(own)).toBe(
          isTaught(own) ? "taught" : "helped",
        );
      }
  });
});

const activity: Activity = {
  sessionId: "r1",
  area: "reading",
  kind: "tutor",
  status: "completed",
  day: "2026-12-23",
  minutes: 12,
  minutesByHour: [],
  spoken: 0,
  result: null,
  title: "부엌의 하얀 고양이",
};
const plain = (html: string) => html.replace(/<[^>]*>/g, "");

const NONE = {
  problems: 0,
  alone: 0,
  taught: 0,
  helped: 0,
  aided: 0,
  again: 0,
};

describe("기록 줄과 전체 보기의 글", () => {
  it("AC-R21 줄의 문제 수는 결과가 있는 것만 세고, 갈래의 수를 더하면 문제 수다", () => {
    const made = { materialId: null, desk: { id: "t1" } };
    const { counts } = readingLineOf(
      record([
        turn(1, { kind: "seen", words: [] }, { deskKind: "story", ...made }),
        turn(2, answer("a"), { materialId: null }),
        turn(3, answer("b"), { result: "aided" }),
        turn(4, answer("c"), { materialId: "c1", result: "unaided" }),
        turn(5, { kind: "stuck" }, { materialId: "c4", result: "dontKnow" }),
      ]),
    );
    expect(counts).toEqual({
      ...NONE,
      problems: 3,
      alone: 1,
      aided: 1,
      again: 1,
    });
  });

  it("AC-R21 결과는 시간 · 문제 수 · 0 이 아닌 갈래이고 정답률이 없다. 끝내지 않았으면 상태를 붙인다", () => {
    const counts = { ...NONE, problems: 5, alone: 3, taught: 2 };
    expect(readingResultText(activity, counts)).toBe(
      "12분 · 문제 5개 · 스스로 답한 것 3개 · 배운 뒤에 맞힌 것 2개",
    );
    expect(
      readingResultText(activity, { ...NONE, problems: 3, taught: 3 }),
    ).toBe("12분 · 문제 3개 · 배운 뒤에 맞힌 것 3개");
    expect(
      readingResultText(activity, {
        problems: 10,
        alone: 1,
        taught: 2,
        helped: 3,
        aided: 0,
        again: 4,
      }),
    ).toBe(
      "12분 · 문제 10개 · 스스로 답한 것 1개 · 배운 뒤에 맞힌 것 2개 · 도움을 받고 맞힌 것 3개 · 더 볼 문제 4개",
    );
    expect(
      readingResultText(
        { minutes: 12, status: "aborted" },
        { ...NONE, problems: 3, aided: 2, again: 1 },
      ),
    ).toBe(
      "12분 · 문제 3개 · 설명이나 도움을 받고 맞힌 것 2개 · 더 볼 문제 1개 · 중단",
    );
    expect(readingResultText(activity, NONE)).toBe("12분");
    expect(readingResultText(activity, null)).toBe("12분");
  });

  it("줄은 수업의 전체 보기로 가고, 지운 원문은 삭제된 기록이며 보기가 없다", () => {
    const row = {
      activity,
      firstLine: "왜 하얘요?",
      erased: false,
      itemId: null,
      reading: { ...NONE, problems: 5, alone: 3, taught: 2 },
    };
    const view = (records: Parameters<typeof RecentView>[0]["records"]) =>
      renderToStaticMarkup(createElement(RecentView, { records }));
    const html = view([row]);
    expect(html).toContain('href="/parent/records/reading/r1"');
    for (const text of ["부엌의 하얀 고양이", "왜 하얘요?", "문제 5개"])
      expect(plain(html)).toContain(text);
    const erased = view([
      { activity, firstLine: null, erased: true, itemId: null },
    ]);
    expect(erased).toContain(USAGE_LEARNING_TEXT.erased);
    expect(erased).not.toContain("href=");
  });

  const item = {
    activity,
    counts: { ...NONE, problems: 1, again: 1 },
    erased: false,
    stories: ["The White Cat"],
    problems: [
      {
        key: "c3",
        prompt: "Why was Dad at the store?",
        answers: ["For milk.", null],
        outcome: "again" as const,
      },
    ],
    questions: [{ key: "4", text: "왜 하얘요?", answer: [] }],
  };
  const pageOf = (over: Partial<typeof item> = {}) =>
    renderToStaticMarkup(
      createElement(ReadingRecordView, { item: { ...item, ...over } }),
    );

  it("AC-R21 읽은 글 · 푼 문제 · 물은 것이 차례대로 있고, 맨 아래에 연습 기록임을 적는다", () => {
    // 결과 줄에도 '더 볼 문제'가 있어, 그 아래의 토막부터 본다
    const page = plain(pageOf());
    const text = page.slice(page.indexOf(TEXT.stories));
    const places = [
      TEXT.stories,
      "The White Cat",
      TEXT.problems,
      "Why was Dad at the store?",
      TEXT.stuck,
      outcomeText("again"),
      TEXT.questions,
      "왜 하얘요?",
      TEXT.noAnswer,
      TEXT.practice,
    ].map((part) => text.indexOf(part));
    expect(places).not.toContain(-1);
    expect(places).toEqual([...places].sort((a, b) => a - b));
    expect(text).not.toMatch(/정답|%/);
  });

  it("푼 문제가 있으면 글을 보다가 멈췄다고 적지 않는다", () => {
    const text = plain(pageOf({ stories: [] }));
    expect(text).not.toContain(TEXT.noStory);
    expect(text).not.toContain(TEXT.stories);
  });

  it("한 것이 없는 자리는 없다고 적고, 지운 원문은 삭제된 기록만 보인다", () => {
    const none = plain(pageOf({ stories: [], problems: [], questions: [] }));
    for (const text of [TEXT.noStory, TEXT.noProblem, TEXT.noQuestion])
      expect(none).toContain(text);
    const erased = plain(pageOf({ erased: true }));
    expect(erased).toContain(USAGE_LEARNING_TEXT.erased);
    expect(erased).not.toContain(TEXT.problems);
  });
});
