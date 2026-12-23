// 회화 대화 기록 고르기 · 기록 칸(회화 plan 묶음 10 — 정본 03 4절 '대화 기록' · '인식 확인 · 아이 말풍선' 행 · 3.3 소리 줄 · T2 · C119 · C164).
// 증명: AC-15q 단위 몫(1~3단계 기록에 따라 할 말 · 선택지 · 받침의 답 글이 없음, '잘 모르겠어요' · 회색 '못 들었어요'가 남음, 이어 하기 때
// talk_turns 로 다시 그림 — 화면 자료 lessonLogOf → talkLogOf). 기록 칸 그림은 정적 그림(renderToStaticMarkup)으로 본다.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ChildBubble } from "@/components/conversation/child-turn";
import { TalkLog } from "@/components/conversation/talk-log";
import {
  childLogEntryOf,
  childSaidOfInput,
  koLogEntryOf,
  koLogReplayOf,
  liveTeacherEntryOf,
  type TalkLogEntry,
  talkLogAppend,
  talkLogOf,
  talkLogReplayOf,
  talkLogWithKoOf,
} from "@/core/conversation/log";
import { type TalkChat, talkMoveOf } from "@/core/conversation/move";
import { lessonLogOf, type TalkLessonLogRow } from "@/server/conversation";
import type { TalkTurnRow } from "@/server/conversation/state";
import { CARD3 } from "../fixtures/talk-lesson";

vi.mock("client-only", () => ({}));

const teacherRow = (
  turnNo: number,
  lines: { en: string; ko?: string; app: boolean }[],
  segment: TalkLessonLogRow["segment"] = "talk",
): TalkLessonLogRow => ({
  speaker: "teacher",
  turnNo,
  segment,
  kind: "ai",
  lines,
});
const childRow = (
  turnNo: number,
  over: Partial<Extract<TalkLessonLogRow, { speaker: "child" }>> = {},
  segment: TalkLessonLogRow["segment"] = "talk",
): TalkLessonLogRow => ({
  speaker: "child",
  turnNo,
  segment,
  text: "I like soccer.",
  input: "speech",
  nospeech: false,
  stuck: false,
  ...over,
});

describe("대화 기록 고르기 talkLogOf", () => {
  it("AC-15q 선생님 화면 글 줄 · 뜻 · 아이 말 · '잘 모르겠어요' · '못 들었어요'를 차례대로 남긴다", () => {
    const log = talkLogOf(
      [
        teacherRow(
          1,
          [{ en: "How are you today?", ko: "오늘 기분 어때?", app: true }],
          "greeting",
        ),
        childRow(1, { text: "I'm good." }, "greeting"),
        teacherRow(2, [
          { en: "Great!", ko: "좋아!", app: false },
          { en: "What do you do on Sunday?", ko: "일요일에 뭐 해?", app: true },
        ]),
        childRow(2, { text: null, input: "dont_know" }),
        teacherRow(3, [{ en: "That's okay!", app: false }]),
        childRow(3, { text: null, input: "dont_know", nospeech: true }),
      ],
      { koMeaning: true },
    );
    expect(log.map((e) => e.who)).toEqual([
      "teacher",
      "child",
      "teacher",
      "child",
      "teacher",
      "child",
    ]);
    expect(log[0]).toMatchObject({
      who: "teacher",
      turnNo: 1,
      lines: [{ en: "How are you today?", ko: "오늘 기분 어때?" }],
    });
    expect(log[1]).toMatchObject({
      who: "child",
      said: { kind: "speech", text: "I'm good." },
    });
    expect(log[2]).toMatchObject({
      lines: [
        { en: "Great!", ko: "좋아!" },
        { en: "What do you do on Sunday?", ko: "일요일에 뭐 해?" },
      ],
    });
    expect(log[3]).toMatchObject({ said: { kind: "dont_know" } });
    expect(log[5]).toMatchObject({ said: { kind: "not_heard" } });
  });

  it("AC-15q 뜻은 1~4단계(koMeaning)만 남기고 5단계부터는 영어 줄만이다", () => {
    const log = talkLogOf(
      [teacherRow(2, [{ en: "Great!", ko: "좋아!", app: false }])],
      { koMeaning: false },
    );
    expect(log[0]).toMatchObject({ lines: [{ en: "Great!" }] });
    expect(
      (log[0] as Extract<TalkLogEntry, { who: "teacher" }>).lines[0],
    ).not.toHaveProperty("ko");
  });

  it("AC-15q 짧은 준비 · 정리 토막의 행은 기록 칸에 들지 않는다(정본 03 4절 '짧은 준비 · 바닥선 듣기 활동 화면에는 기록 칸이 없다')", () => {
    const log = talkLogOf(
      [
        teacherRow(1, [{ en: "Hi!", app: true }], "greeting"),
        teacherRow(2, [{ en: "Sunday.", app: true }], "prep"),
        teacherRow(3, [{ en: "Do you want to talk more?", app: true }]),
        childRow(3, {}, "more_talk"),
        teacherRow(4, [{ en: "Today we talked.", app: true }], "wrap_up"),
      ],
      { koMeaning: true },
    );
    expect(
      log.flatMap((e) =>
        e.who === "teacher" ? e.lines.map((l) => l.en) : [e.who],
      ),
    ).toEqual(["Hi!", "Do you want to talk more?", "child"]);
  });

  it("AC-15q 글이 빈 선생님 줄 · 빈 인식 글은 그리지 않고 같은 턴 번호가 겹쳐도 열쇠가 겹치지 않는다", () => {
    const log = talkLogOf(
      [
        teacherRow(2, [{ en: "  ", app: false }]),
        childRow(2, { text: " " }),
        childRow(2, { text: null, input: "dont_know" }),
        childRow(2, { text: null, input: "dont_know", nospeech: true }),
      ],
      { koMeaning: true },
    );
    expect(log.map((e) => e.who)).toEqual(["child", "child"]);
    expect(new Set(log.map((e) => e.key)).size).toBe(log.length);
  });

  it("AC-15q 이어 하기: talk_turns → 화면 자료(lessonLogOf) → 기록에 1~3단계 소리 줄(따라 할 말 · 받침의 답 · 선택지)도 글로 남는다(13절 C272)", () => {
    const row = (over: Partial<TalkTurnRow>): TalkTurnRow =>
      ({
        sessionId: "s",
        turnNo: 1,
        segment: "talk",
        speaker: "tori",
        text: "",
        inputMode: null,
        toriKo: null,
        clientListen: null,
        move: null,
        ...over,
      }) as TalkTurnRow;
    const rows = lessonLogOf(
      [
        row({
          turnNo: 2,
          text: "Good job! Listen and say!\nWhat do you do on Sunday?",
          toriKo: "잘했어! 듣고 말해 봐!",
          move: talkMoveOf({
            kind: "card_slot",
            item: { kind: "required", no: 1 },
            sound: {
              model: "I play soccer.",
              choices: ["I play soccer.", "I play games."],
              answer: "I go to the park.",
            },
          }),
        }),
        row({
          turnNo: 2,
          speaker: "child",
          text: "I play soccer.",
          inputMode: "speech",
        }),
      ],
      { card: CARD3, koMeaning: true },
    );
    const log = talkLogOf(rows, { koMeaning: true });
    expect(log[0]).toMatchObject({
      who: "teacher",
      lines: [
        {
          en: "Good job! Listen and say! I play soccer. I go to the park.",
          ko: "잘했어! 듣고 말해 봐!",
          app: false,
        },
        { en: "I play soccer.", app: false },
        { en: "I play games.", app: false },
        { en: "What do you do on Sunday?", app: true },
      ],
    });
    expect(log.at(-1)).toMatchObject({
      who: "child",
      said: { kind: "speech", text: "I play soccer." },
    });
  });
});

describe("13절 C272 이야기 방식 지난 차례의 글: 이어 하기와 살아 있는 턴이 같다", () => {
  const rowOf = (over: Partial<TalkTurnRow>): TalkTurnRow =>
    ({
      sessionId: "s",
      turnNo: 5,
      segment: "talk",
      speaker: "tori",
      inputMode: null,
      clientListen: null,
      ...over,
    }) as TalkTurnRow;
  const chat = (soundAt?: { model?: number; answer?: number }) =>
    ({
      level: {},
      madeUp: [],
      facts: [],
      run: 1,
      ...(soundAt ? { soundAt } : {}),
    }) as TalkChat;
  const resumed = (row: TalkTurnRow) =>
    talkLogOf(lessonLogOf([row], { card: CARD3, koMeaning: true }), {
      koMeaning: true,
    });

  it("C272 막힌 뒤 고르기 물음은 글 뒤에, 받은 뜻과 함께 남는다", () => {
    const ko = "괜찮아! 고양이가 좋아, 강아지가 좋아?";
    const log = resumed(
      rowOf({
        text: "That's okay!",
        toriKo: ko,
        move: talkMoveOf({
          kind: "ai",
          sound: { answer: "Do you like cats or dogs?" },
          chat: chat(),
        }),
      }),
    );
    expect(log).toEqual([
      {
        who: "teacher",
        key: "teacher:5",
        turnNo: 5,
        lines: [
          { en: "That's okay! Do you like cats or dogs?", ko, app: false },
        ],
      },
    ]);
    expect(
      liveTeacherEntryOf({
        turnNo: 5,
        koMeaning: true,
        content: {
          lines: [
            { t: "s", en: "That's okay!" },
            { t: "sound", kind: "answer", say: "Do you like cats or dogs?" },
          ],
          ko,
        },
      }),
    ).toEqual(log[0]);
  });

  it("C272 글 사이에서 읽은 따라 할 말은 그 자리에 남는다", () => {
    const text = "Soccer is fun! Say: What else do you do?";
    const log = resumed(
      rowOf({
        text,
        toriKo: null,
        move: talkMoveOf({
          kind: "ai",
          sound: { model: "I play soccer." },
          chat: chat({ model: "Soccer is fun! Say:".length }),
        }),
      }),
    );
    const en = "Soccer is fun! Say: I play soccer. What else do you do?";
    expect(log[0]).toMatchObject({ lines: [{ en, app: false }] });
    expect(
      liveTeacherEntryOf({
        turnNo: 5,
        koMeaning: true,
        content: {
          lines: [
            { t: "s", en: "Soccer is fun!" },
            { t: "s", en: "Say:" },
            { t: "sound", kind: "model", say: "I play soccer." },
            { t: "s", en: "What else do you do?" },
          ],
        },
      }),
    ).toEqual(log[0]);
  });
});

describe("살아 있는 턴을 기록에 더하기", () => {
  it("AC-15q 지금 선생님 말풍선을 기록 줄로 바꿀 때 소리 줄도 글로 남고 뜻이 붙는다(13절 C272)", () => {
    const entry = liveTeacherEntryOf({
      turnNo: 4,
      koMeaning: true,
      content: {
        lines: [
          { t: "s", en: "Nice!" },
          { t: "s", en: "Listen and say!" },
          { t: "sound", kind: "model", say: "I play soccer." },
          {
            t: "sound",
            kind: "choices",
            answers: ["I play soccer.", "I play games."],
          },
          {
            t: "add",
            kind: "question",
            en: "What do you do on Sunday?",
            ko: "일요일에 뭐 해?",
          },
        ],
        ko: "좋아! 듣고 말해 봐!",
        done: true,
      },
    });
    expect(entry).toEqual({
      who: "teacher",
      key: "teacher:4",
      turnNo: 4,
      lines: [
        {
          en: "Nice! Listen and say! I play soccer.",
          ko: "좋아! 듣고 말해 봐!",
          app: false,
        },
        { en: "I play soccer.", app: false },
        { en: "I play games.", app: false },
        { en: "What do you do on Sunday?", ko: "일요일에 뭐 해?", app: true },
      ],
    });
  });

  it("AC-15q 소리 줄뿐인 말풍선도 기록에 남고(C272), 되묻는 차례에 그대로 둔 앞 차례의 말은 겹쳐 남기지 않으며, 5단계부터는 뜻을 남기지 않는다", () => {
    expect(
      liveTeacherEntryOf({
        turnNo: 1,
        koMeaning: true,
        content: {
          lines: [{ t: "sound", kind: "answer", say: "I'm fine." }],
          done: true,
        },
      }),
    ).toMatchObject({ lines: [{ en: "I'm fine.", app: false }] });
    expect(
      liveTeacherEntryOf({
        turnNo: 1,
        koMeaning: true,
        content: {
          lines: [
            {
              t: "sound",
              kind: "model",
              say: "I'm fine.",
              lead: { kept: true },
            },
          ],
          done: true,
        },
      }),
    ).toBeNull();
    expect(
      liveTeacherEntryOf({
        turnNo: 1,
        koMeaning: false,
        content: { lines: [{ t: "s", en: "Hi!" }], ko: "안녕!", done: true },
      }),
    ).toEqual({
      who: "teacher",
      key: "teacher:1",
      turnNo: 1,
      lines: [{ en: "Hi!", app: false }],
    });
  });

  it("AC-15q 보낸 아이 말: 말은 인식 글, '잘 모르겠어요' 단추는 dont_know, 말소리 없음 '모름'은 not_heard, 빈 글은 없음", () => {
    expect(childSaidOfInput({ mode: "speech", text: " I like it. " })).toEqual({
      kind: "speech",
      text: "I like it.",
    });
    expect(childSaidOfInput({ mode: "dont_know" })).toEqual({
      kind: "dont_know",
    });
    expect(childSaidOfInput({ mode: "dont_know", nospeech: true })).toEqual({
      kind: "not_heard",
    });
    expect(childSaidOfInput({ mode: "speech", text: "" })).toBeNull();
  });

  it("AC-15q 1~3단계에서 기다리지 않고 바로 보낸 턴도 확인한 턴과 같이 기록 줄이 된다(정본 03 4절 '인식 확인' 행 '필수')", () => {
    const sent = { mode: "speech" as const, text: "I play soccer." };
    expect(childLogEntryOf(3, sent)).toEqual({
      who: "child",
      key: "child:3",
      turnNo: 3,
      said: { kind: "speech", text: "I play soccer." },
    });
    expect(childLogEntryOf(3, { mode: "dont_know", nospeech: true })).toEqual({
      who: "child",
      key: "child:3",
      turnNo: 3,
      said: { kind: "not_heard" },
    });
    expect(childLogEntryOf(3, { mode: "speech", text: " " })).toBeNull();
  });

  it("AC-15q 더하기는 같은 열쇠를 두 번 넣지 않는다(다시 흘림 · 다시 보내기)", () => {
    const a: TalkLogEntry = {
      who: "child",
      key: "child:2",
      turnNo: 2,
      said: { kind: "dont_know" },
    };
    const once = talkLogAppend([], a);
    expect(talkLogAppend(once, a)).toBe(once);
    expect(talkLogAppend(once, { ...a, key: "child:3" })).toHaveLength(2);
  });
});

describe("지난 선생님 말 다시 읽기(fix 1 M-1 — C125 · 정한 것 10)", () => {
  it("C125 지난 말은 문장마다 나눠 읽기 줄에 넣어 문장 사이 쉼이 들고, 앱이 붙인 줄은 card · 선생님 문장은 tori 다", () => {
    expect(
      talkLogReplayOf({
        who: "teacher",
        key: "teacher:4",
        turnNo: 4,
        lines: [
          { en: "Nice! Listen and say!", app: false },
          { en: "What do you do on Sunday?", app: true },
        ],
      }),
    ).toEqual([
      { text: "Nice!", w: "tori" },
      { text: "Listen and say!", w: "tori" },
      { text: "What do you do on Sunday?", w: "card" },
    ]);
  });

  it("AC-15q 지난 말을 누르면 글로 남은 소리 줄까지 읽는다(13절 C272)", () => {
    const entry = liveTeacherEntryOf({
      turnNo: 2,
      koMeaning: true,
      content: {
        lines: [
          { t: "s", en: "Listen and say!" },
          { t: "sound", kind: "model", say: "I play soccer." },
        ],
      },
    });
    expect(entry).not.toBeNull();
    const texts = talkLogReplayOf(
      entry as Extract<TalkLogEntry, { who: "teacher" }>,
    ).map((i) => i.text);
    expect(texts).toEqual(["Listen and say!", "I play soccer."]);
  });
});

describe("대화 기록 칸 TalkLog", () => {
  const entries: TalkLogEntry[] = [
    {
      who: "teacher",
      key: "teacher:1",
      turnNo: 1,
      lines: [{ en: "Hi, {NAME}!", ko: "안녕, {NAME}!", app: false }],
    },
    {
      who: "child",
      key: "child:1",
      turnNo: 1,
      said: { kind: "speech", text: "Hi!" },
    },
    { who: "child", key: "child:1#1", turnNo: 1, said: { kind: "dont_know" } },
    { who: "child", key: "child:1#2", turnNo: 1, said: { kind: "not_heard" } },
  ];
  const html = () =>
    renderToStaticMarkup(
      createElement(
        TalkLog,
        {
          entries,
          englishName: "Momo",
          teacherName: "미나",
          onReplay: () => {},
        },
        createElement("div", { "data-now": "" }, "지금 턴"),
      ),
    );

  it("AC-15q 기록 칸 표지(data-talk-log)가 있고 위로 넘겨 보는 칸이며 지금 턴은 맨 아래다", () => {
    const out = html();
    expect(out).toContain("data-talk-log");
    expect(out).toContain("overflow-y-auto");
    expect(out.indexOf("data-now")).toBeGreaterThan(out.lastIndexOf("Hi!"));
    expect(out.indexOf("data-now")).toBeGreaterThan(
      out.lastIndexOf("data-child-said"),
    );
  });

  it("fix 1 M-4 알림 칸(role log)은 지난 줄만 감싸고 흘러나오는 지금 턴은 알림 밖(aria-live off)이다", () => {
    const out = html();
    expect(out).not.toMatch(/data-talk-log=""[^>]*role="log"/);
    expect(out).toContain('role="log"');
    expect(out).toMatch(/data-talk-log-now=""[^>]*aria-live="off"/);
    // 지금 턴은 알림 칸이 닫힌 뒤에 온다
    const logClose = out.indexOf("</div>", out.lastIndexOf("data-child-said"));
    expect(out.indexOf("data-talk-log-now")).toBeGreaterThan(logClose);
  });

  it("AC-15q 지난 선생님 말은 누르는 단추('[이름] 말 다시 듣기')이고 {NAME} 은 영어 이름으로 채운다", () => {
    const out = html();
    expect(out).toContain('aria-label="미나 말 다시 듣기"');
    expect(out).toContain("data-talk-log-teacher");
    expect(out).toContain("Hi, Momo!");
    expect(out).toContain("안녕, Momo!");
    expect(out).not.toContain("{NAME}");
  });

  it("AC-15q 아이 말 · '잘 모르겠어요' · 회색 '못 들었어요'가 말풍선으로 남는다", () => {
    const out = html();
    expect(out).toContain('data-child-said="speech"');
    expect(out).toContain('data-child-said="dont_know"');
    expect(out).toContain("잘 모르겠어요");
    expect(out).toContain('data-child-said="not_heard"');
    expect(out).toContain("못 들었어요");
  });

  it("AC-15q '못 들었어요'는 회색 말풍선이고 영어 글 꼴이 아니다", () => {
    const out = renderToStaticMarkup(
      createElement(ChildBubble, { said: { kind: "not_heard" } }),
    );
    expect(out).toContain("border-ink-off-edge");
    expect(out).toContain("text-ink-soft");
    expect(out).not.toContain('lang="en"');
  });
});

// 한국어로 묻기 묶음 5-나 — 두 표(talk_turns · talk_ko_helps)를 합친 대화 기록(AC-25i 단위 몫 · AC-N26 · T2).
describe("AC-25i 대화 기록에 한국어 문답을 그 턴의 자리에 합쳐 그린다(묶음 5-나)", () => {
  const t = (turnNo: number, en: string): TalkLogEntry => ({
    who: "teacher",
    key: `teacher:${turnNo}`,
    turnNo,
    lines: [{ en, app: false }],
  });
  const c = (turnNo: number, text: string): TalkLogEntry => ({
    who: "child",
    key: `child:${turnNo}`,
    turnNo,
    said: { kind: "speech", text },
  });
  const help = (
    turnNo: number,
    seq: number,
    over: Partial<Parameters<typeof koLogEntryOf>[0]> = {},
  ): Parameters<typeof koLogEntryOf>[0] => ({
    turnNo,
    seq,
    question: "조개는 영어로 뭐야?",
    sayKo: "이렇게 말하면 돼.",
    teachEn: "I found a shell.",
    ...over,
  });
  const base = [
    t(1, "Hi!"),
    c(1, "Hi."),
    t(2, "What did you find?"),
    c(2, "A shell."),
  ];

  it("AC-25i 턴 N 의 문답은 그 턴 선생님 말 뒤 · 아이 말 앞이고 같은 턴 안에서는 순번 차례다", () => {
    const out = talkLogWithKoOf(base, [help(2, 2), help(2, 1)], {
      lowBand: false,
    });
    expect(out.map((e) => e.key)).toEqual([
      "teacher:1",
      "child:1",
      "teacher:2",
      "ko:2:1",
      "ko:2:2",
      "child:2",
    ]);
  });

  it("AC-25i 그 턴의 아이 말이 아직 없으면 다음 턴 첫 줄 앞, 그것도 없으면 맨 끝이다", () => {
    const open = [t(1, "Hi!"), c(1, "Hi."), t(2, "What did you find?")];
    expect(
      talkLogWithKoOf(open, [help(2, 1)], { lowBand: false }).map((e) => e.key),
    ).toEqual(["teacher:1", "child:1", "teacher:2", "ko:2:1"]);
    const skipped = [t(1, "Hi!"), t(3, "Tell me more.")];
    expect(
      talkLogWithKoOf(skipped, [help(1, 1)], { lowBand: false }).map(
        (e) => e.key,
      ),
    ).toEqual(["teacher:1", "ko:1:1", "teacher:3"]);
  });

  it("AC-25i 답이 아직 없는 항목(sayKo null · 빈 글)은 물은 말만 남기고 도움 말풍선 · 표현 글은 없다(정본 03 대화 기록 · rev-b5b I-1 (나))", () => {
    for (const sayKo of [null, "  "]) {
      for (const lowBand of [false, true]) {
        const entry = koLogEntryOf(help(2, 1, { sayKo }), { lowBand });
        expect(entry).toEqual({
          who: "ko",
          key: "ko:2:1",
          turnNo: 2,
          seq: 1,
          question: "조개는 영어로 뭐야?",
        });
      }
    }
    const out = talkLogWithKoOf(base, [help(2, 1, { sayKo: null })], {
      lowBand: false,
    });
    expect(out.map((e) => e.key)).toEqual([
      "teacher:1",
      "child:1",
      "teacher:2",
      "ko:2:1",
      "child:2",
    ]);
    const html = renderToStaticMarkup(
      createElement(TalkLog, {
        entries: out,
        englishName: "Momo",
        onReplay: () => {},
      }),
    );
    expect(html).toContain("data-ko-question");
    expect(html).toContain("조개는 영어로 뭐야?");
    expect(html).not.toContain("data-ko-badge");
    expect(html).not.toContain("data-ko-say");
    expect(html).not.toContain("I found a shell.");
    expect(html).not.toContain("data-ko-log-replay");
  });

  it("AC-25i 질문 글도 비면 기록 줄이 없다", () => {
    expect(
      koLogEntryOf(help(2, 1, { question: " ", sayKo: null }), {
        lowBand: false,
      }),
    ).toBe(null);
  });

  it("AC-25i 4단계부터 지난 한국어 도움 말풍선을 누르면 가르친 표현 하나만 다시 읽고(한국어 답은 읽지 않음), 1~3단계의 옛 행과 표현이 없는 답 · 물은 말만 있는 행은 누를 것이 없다(rev-b5b I-1 (가))", () => {
    const high = koLogEntryOf(help(2, 1, { teachEn: "I am {NAME}." }), {
      lowBand: false,
    });
    expect(high && koLogReplayOf(high)).toEqual([
      { text: "I am {NAME}.", w: "tori" },
    ]);
    const low = koLogEntryOf(help(2, 1), { lowBand: true });
    expect(low && koLogReplayOf(low)).toEqual([]);
    const meaning = koLogEntryOf(help(2, 1, { teachEn: undefined }), {
      lowBand: false,
    });
    expect(meaning && koLogReplayOf(meaning)).toEqual([]);
    const asked = koLogEntryOf(help(2, 1, { sayKo: null }), { lowBand: false });
    expect(asked && koLogReplayOf(asked)).toEqual([]);
    const render = (lowBand: boolean, listening: boolean) =>
      renderToStaticMarkup(
        createElement(TalkLog, {
          entries: talkLogWithKoOf(base, [help(2, 1)], { lowBand }),
          englishName: "Momo",
          listening,
          onReplay: () => {},
        }),
      );
    const on = render(false, false);
    expect(on).toMatch(/<button[^>]*data-ko-log-replay=""/);
    expect(on).toContain("I found a shell.");
    // 듣는 동안은 끈다(지난 선생님 말과 같다)
    expect(render(false, true)).toMatch(
      /<button[^>]*data-ko-log-replay=""[^>]*disabled=""|<button[^>]*disabled=""[^>]*data-ko-log-replay=""/,
    );
    expect(render(true, false)).not.toContain("data-ko-log-replay");
  });

  it("AC-25i 1~3단계의 옛 행(소리로만 준 표현)은 지난 차례에 가르친 표현 글이 없고 4단계부터는 남는다", () => {
    const low = koLogEntryOf(help(2, 1), { lowBand: true });
    expect(low).not.toBeNull();
    expect(low && "shownEn" in low).toBe(false);
    expect(JSON.stringify(low)).not.toContain("I found a shell.");
    expect(koLogEntryOf(help(2, 1), { lowBand: false })?.shownEn).toBe(
      "I found a shell.",
    );
    // 뜻 · 대신 줄처럼 가르친 표현이 없는 답은 4단계부터도 글이 없다
    expect(
      koLogEntryOf(help(2, 1, { teachEn: undefined }), { lowBand: false }),
    ).not.toHaveProperty("shownEn");
  });

  it("C266 글로 보인 도움은 1~3단계도 기록 칸에 영어 글과 그 바로 아래 한국어 뜻이 남고, 눌러서 영어만 다시 듣는다", () => {
    const shown = { teachKo: "나는 조개를 찾았어.", textShown: true };
    for (const lowBand of [true, false]) {
      const entry = koLogEntryOf(help(2, 1, shown), { lowBand });
      expect(entry).toMatchObject({
        shownEn: "I found a shell.",
        shownKo: "나는 조개를 찾았어.",
      });
      expect(entry && koLogReplayOf(entry)).toEqual([
        { text: "I found a shell.", w: "tori" },
      ]);
      const html = renderToStaticMarkup(
        createElement(TalkLog, {
          entries: talkLogWithKoOf(base, [help(2, 1, shown)], { lowBand }),
          englishName: "Momo",
          onReplay: () => {},
        }),
      );
      expect(html).toContain("data-ko-log-replay");
      expect(html.indexOf("이렇게 말하면 돼.")).toBeLessThan(
        html.indexOf("I found a shell."),
      );
      expect(html.indexOf("I found a shell.")).toBeLessThan(
        html.indexOf("나는 조개를 찾았어."),
      );
      // 고침 1 M-1 · M-2: 영어 글과 뜻은 한 묶음(사이 4px)이고, 누르는 말풍선에 스피커 그림과 '다시 듣기' 이름이 붙는다
      const button = /<button[^>]*data-ko-log-replay=""[\s\S]*?<\/button>/.exec(
        html,
      )?.[0];
      expect(button).toMatch(
        /<span class="[^"]*gap-1[^"]*"><span lang="en" data-ko-log-taught=""[^>]*>I found a shell\.<\/span><span lang="ko" data-ko-taught-ko=""/,
      );
      expect(button).toMatch(/<svg[^>]*aria-hidden="true"/);
      expect(button).toContain('<span class="sr-only">다시 듣기</span>');
    }
    // 뜻이 비면 영어 글만 남는다
    expect(
      koLogEntryOf(help(2, 1, { textShown: true }), { lowBand: true }),
    ).not.toHaveProperty("shownKo");
  });

  it("AC-N26 도움이 없는 수업은 받은 기록 줄을 그대로 돌려준다(같은 목록)", () => {
    expect(talkLogWithKoOf(base, [], { lowBand: true })).toBe(base);
  });

  it("AC-25i 같은 열쇠는 두 번 넣지 않는다(살아 있는 턴에서 이미 더한 문답)", () => {
    const once = talkLogWithKoOf(base, [help(2, 1)], { lowBand: false });
    const twice = talkLogWithKoOf(once, [help(2, 1)], { lowBand: false });
    expect(twice.filter((e) => e.key === "ko:2:1")).toHaveLength(1);
  });

  it("AC-25i 기록 칸은 질문과 '한국어 도움' 딱지의 답을 그리고 {NAME} 은 곁 말풍선과 같이 영어 이름으로 채운다", () => {
    const entries = talkLogWithKoOf(
      base,
      [
        help(2, 1, {
          question: "{NAME} 은 영어로 뭐야?",
          sayKo: "{NAME}, 이렇게 말해 봐.",
          teachEn: "I am {NAME}.",
        }),
      ],
      { lowBand: false },
    );
    const out = renderToStaticMarkup(
      createElement(TalkLog, {
        entries,
        englishName: "Momo",
        teacherName: "미나",
        onReplay: () => {},
      }),
    );
    expect(out).toContain("data-ko-log");
    expect(out).toContain("한국어 도움");
    expect(out).toContain("Momo 은 영어로 뭐야?");
    expect(out).toContain("Momo, 이렇게 말해 봐.");
    expect(out).toContain("I am Momo.");
    expect(out).not.toContain("{NAME}");
    // 차례: 선생님 말 → 한국어 문답 → 아이 말
    expect(out.indexOf("What did you find?")).toBeLessThan(
      out.indexOf("data-ko-log"),
    );
    expect(out.indexOf("data-ko-log")).toBeLessThan(out.indexOf("A shell."));
  });

  it("AC-25i 1~3단계의 옛 행은 기록 칸의 한국어 문답에 영어 글 · 듣기 단추가 없다", () => {
    const entries = talkLogWithKoOf(base, [help(2, 1)], { lowBand: true });
    const out = renderToStaticMarkup(
      createElement(TalkLog, {
        entries,
        englishName: "Momo",
        onReplay: () => {},
      }),
    );
    expect(out).toContain("data-ko-log");
    expect(out).not.toContain("I found a shell.");
    expect(out).not.toContain("data-ko-replay");
    expect(out).not.toContain("data-ko-taught");
  });
});
