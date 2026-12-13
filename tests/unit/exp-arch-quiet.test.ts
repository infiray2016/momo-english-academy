// 회화 수업 다듬기(13절 C258) 묶음 D1 — 실호출 도구: 아이 역 SH(한 번 말이 없다가 다시 말하는 아이) · --silent-input quiet|alternate ·
// chat.md 의 목록 셋(조용함 차례의 선생님 말과 작별 꼴 기계 어림 · 침묵 뒤 다시 말한 차례와 선생님 답의 쌍 · 앞으로 할 일 꼴 후보).
// 실제 AI 호출은 하지 않는다(가짜 client 와 계획만 내는 길).
import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import {
  CHAT_SILENT_MODES,
  CHILD_HEADER,
  CHILD_PERSONAS,
  chatSilentInputFor,
  chatSilentInputOf,
  childHasNoise,
  childPersonaOf,
  childSystemOf,
  EXTRA_SCENARIO_CHILDREN,
  isScenarioChild,
  SCENARIO_CHILDREN,
  scenarioTitleOf,
} from "../../scripts/exp/arch-arms";
import {
  ALL_CHILDREN,
  type ChildTurnLog,
  type LessonLog,
  type LessonRun,
  type LogLine,
  parseRunArgs,
  planOverCap,
  preflightOf,
  runLesson,
  setupOf,
  type TeacherTurnLog,
} from "../../scripts/exp/arch-compare";
import {
  chatFuturePlanCandidatesOf,
  chatMarkdownOf,
  chatQuietTurnsOf,
  chatSilenceReturnPairsOf,
  futurePlanHitsOf,
  type Lesson,
  QUIET_FAREWELL_PHRASES,
  quietFarewellHitsOf,
  scenarioMarkdownOf,
} from "../../scripts/exp/arch-report";

// ── 가짜 client(exp-arch-compare.test.ts 의 꼴과 같음) ─────────────────────────

const CHILD_ROLE_MARK = "You are role-playing a Korean elementary school child";
const BUTTONS_MARK = "Now the screen shows two buttons";

type FakeBody = {
  model?: string;
  system?: unknown;
  messages?: { role: string; content: string }[];
  output_config?: unknown;
};

function chunks(text: string, size: number): string[] {
  const out: string[] = [];
  for (let i = 0; i < text.length; i += size) out.push(text.slice(i, i + size));
  return out;
}

function fakeClient(route: (body: FakeBody) => string) {
  const requests: FakeBody[] = [];
  const client = {
    beta: {
      messages: {
        stream(body: FakeBody) {
          requests.push(body);
          const text = route(body);
          let onText: ((delta: string) => void) | null = null;
          return {
            on(event: string, f: (delta: string) => void) {
              if (event === "text") onText = f;
              return this;
            },
            async finalMessage() {
              for (const piece of chunks(text, 7)) onText?.(piece);
              return {
                model: body.model ?? "claude-sonnet-5-5",
                stop_reason: "end_turn",
                usage: {
                  input_tokens: 1000,
                  output_tokens: 50,
                  cache_creation_input_tokens: 0,
                  cache_read_input_tokens: 0,
                },
                content: [{ type: "text", text }],
              };
            },
            request_id: "req_fake",
          };
        },
      },
    },
  };
  return { client: client as unknown as Anthropic, requests };
}

const lastUser = (body: FakeBody) => body.messages?.at(-1)?.content ?? "";
const schemaOf = (body: FakeBody) => JSON.stringify(body.output_config ?? {});
const isChild = (body: FakeBody) =>
  String(body.system).includes(CHILD_ROLE_MARK);
const isChatDialog = (b: FakeBody) =>
  !isChild(b) && schemaOf(b).includes('"listen_sentence"');

type ChildPlay = { action: "speak" | "dont_know" | "silent"; says?: string };

/** 이야기 방식 수업의 가짜 경로: 아이 역은 차례마다 정한 행동, 대화 호출은 teacher 가 정한 말(기본 물음 하나). */
function chatClient(opts: {
  plays: readonly ChildPlay[];
  teacher?: (user: string, n: number) => string;
}) {
  let childAt = 0;
  let dialogAt = 0;
  return fakeClient((body) => {
    if (isChild(body)) {
      if (lastUser(body).includes(BUTTONS_MARK))
        return JSON.stringify({
          action: "speak",
          says: "",
          kind: "answer",
          why: "단추",
          wrap_choice: "more",
        });
      const play = opts.plays[Math.min(childAt, opts.plays.length - 1)] ?? {
        action: "speak",
        says: "Yes.",
      };
      childAt++;
      return JSON.stringify({
        action: play.action,
        says: play.says ?? "",
        kind: "answer",
        why: "시험",
      });
    }
    const schema = schemaOf(body);
    if (schema.includes('"hint_ko"'))
      return JSON.stringify({
        hint_ko: "좋아하는 것을 말해 봐요.",
        hint_en: "I like cats.",
        explain_ko: "선생님은 좋아하는 것을 물었어요.",
      });
    if (schema.includes('"teacher_move"'))
      return JSON.stringify({
        reading: "clear_answer",
        teacher_move: "react_and_follow_up",
        model_sentence: "",
        child_used_on_own: [],
      });
    const say =
      opts.teacher?.(lastUser(body), dialogAt) ?? "Nice! Cats or dogs?";
    dialogAt++;
    return JSON.stringify({
      listen_sentence: "",
      say,
      say_ko: "좋아!",
      wrap_up: false,
    });
  });
}

const childrenOf = (lines: readonly LogLine[]) =>
  lines.filter((l): l is ChildTurnLog => l.type === "child_turn");

/** 수업 하나의 기록 줄 → 결과 글의 수업(arch-report readLessons 와 같은 꼴). */
function lessonOfRun(run: LessonRun): Lesson {
  const meta = run.lines.find((l): l is LessonLog => l.type === "lesson");
  if (!meta) throw new Error("수업 줄 없음");
  return {
    name: meta.lesson,
    meta,
    calls: run.lines.filter(
      (l): l is Extract<LogLine, { type: "call" }> => l.type === "call",
    ),
    teachers: run.lines.filter(
      (l): l is TeacherTurnLog => l.type === "teacher_turn",
    ),
    children: childrenOf(run.lines),
  };
}

// ── 합성 기록(결과 글 셈 — 손으로 센 값) ─────────────────────────────────────

type TeacherPart = {
  childTurn: number;
  final: string;
  entry?: "child" | "start" | "back" | "more" | "quiet";
  wrapUpHeld?: string | null;
  facts?: string[];
  closed?: boolean;
  afterChoice?: boolean;
};

function teacherOf(lesson: string, p: TeacherPart): TeacherTurnLog {
  return {
    type: "teacher_turn",
    lesson,
    arm: "CHAT",
    childTurn: p.childTurn,
    final: p.final,
    ...(p.afterChoice ? { afterChoice: true } : {}),
    chat: {
      entry: p.entry ?? "child",
      facts: p.facts ?? [],
      wrapUp: false,
      wrapUpHeld: p.wrapUpHeld ?? null,
      closed: p.closed ?? false,
    },
  } as unknown as TeacherTurnLog;
}

function childOf(
  lesson: string,
  childTurn: number,
  action: "speak" | "dont_know" | "silent",
  input: "say" | "dont_know" | "nospeech" | "quiet",
  heard: string | null = null,
): ChildTurnLog {
  return {
    type: "child_turn",
    lesson,
    childTurn,
    action,
    says: heard ?? "",
    heard,
    chat: { input, hintTier: 0, hint: null, recognizer: null, waited: false },
  } as unknown as ChildTurnLog;
}

function synthLesson(
  name: string,
  teachers: readonly TeacherPart[],
  children: readonly ChildTurnLog[],
  meta: Partial<{ variant: "long"; arm: string; child: string }> = {},
): Lesson {
  return {
    name,
    meta: {
      type: "lesson",
      lesson: name,
      arm: meta.arm ?? "CHAT",
      child: meta.child ?? "SH",
      seed: 1,
      ...(meta.variant ? { variant: meta.variant } : {}),
    } as unknown as LessonLog,
    calls: [],
    teachers: teachers.map((t) => teacherOf(name, t)),
    children: [...children],
  };
}

// ── 아이 역 SH ────────────────────────────────────────────────────────────

describe("AC-29i (2) 아이 역 SH(한 번 말이 없다가 다시 말하는 아이)", () => {
  it("3단계 글은 지금 머리 뒤에 붙고, 처음 두 차례쯤 누르지 않다가 쉬운 고르기 · 예 아니요에 한두 낱말로 답한 뒤 짧게 계속 말한다", () => {
    const text = CHILD_PERSONAS.SH;
    expect(childSystemOf("SH")).toBe(`${CHILD_HEADER}\n\n${text}`);
    expect(childPersonaOf("SH", 3)).toBe(text);
    expect(text).toContain("first two turns");
    expect(text).toContain('"silent"');
    expect(text).toContain("yes-or-no question");
    expect(text).toContain("choice between two things");
    expect(text).toContain("one or two words");
    expect(text).toContain("keep talking");
    // 한국어 낱말 · 사람 이름이 없다(다른 시나리오 글과 같은 꼴)
    expect(text.match(/[가-힣]+/g)).toBeNull();
  });

  it("이름표는 '한 번 말이 없다가 다시 말하는 아이'이고, 잡음 · 힌트 일정에 들지 않으며 시나리오 여덟(4단계 글 · 그 시험)은 그대로다", () => {
    expect(scenarioTitleOf("SH")).toBe("한 번 말이 없다가 다시 말하는 아이");
    expect(scenarioTitleOf("SG")).toBe("거의 말이 없는 아이");
    // 더한 아이 역의 첫째가 SH 다(뒤에 SM — 13절 C261 묶음 B 가 끝에 붙임)
    expect(EXTRA_SCENARIO_CHILDREN[0]).toBe("SH");
    expect(SCENARIO_CHILDREN).not.toContain("SH");
    expect(isScenarioChild("SH")).toBe(false);
    expect(childHasNoise("SH")).toBe(false);
    expect(() => childSystemOf("SH", 4)).toThrow("4단계 아이 역 글이 없다");
  });

  it("--children 로 고를 수 있고 아이 역 목록의 끝에 붙어 앞 아이 역들의 수업 시작 맥락 자리가 바뀌지 않는다", () => {
    // SH 는 시나리오 여덟 바로 뒤 자리 그대로이고, 뒤에 더한 아이 역(SM — 13절 C261 묶음 B)은 그 뒤에 붙는다
    expect(ALL_CHILDREN.indexOf("SH")).toBe(ALL_CHILDREN.indexOf("SG") + 1);
    expect(ALL_CHILDREN.slice(ALL_CHILDREN.indexOf("SH"))).toEqual([
      ...EXTRA_SCENARIO_CHILDREN,
    ]);
    expect(
      parseRunArgs(["--out", "x", "--children", "SG,SH,SA,SF"]).children,
    ).toEqual(["SG", "SH", "SA", "SF"]);
  });

  it("scenarios/SH.md 의 머리에 이름표와 아이 역 글이 든다", () => {
    const md = scenarioMarkdownOf("SH", []);
    expect(md).toContain("# 시나리오 SH(한 번 말이 없다가 다시 말하는 아이)");
    expect(md).toContain(CHILD_PERSONAS.SH);
    expect(md).toContain("잡음: 넣지 않음");
  });
});

// ── --silent-input ────────────────────────────────────────────────────────

describe("AC-29i (2) --silent-input quiet|alternate(기본 alternate = 지금 번갈음)", () => {
  it("순수: alternate 는 덩이 첫째 · 셋째 누르지 않음, 둘째 · 넷째 들리지 않음(지금 그대로), quiet 는 늘 누르지 않음", () => {
    expect([...CHAT_SILENT_MODES]).toEqual(["alternate", "quiet"]);
    expect([0, 1, 2, 3].map((n) => chatSilentInputOf(n))).toEqual([
      "quiet",
      "nospeech",
      "quiet",
      "nospeech",
    ]);
    expect([0, 1, 2, 3].map((n) => chatSilentInputFor(n, "alternate"))).toEqual(
      ["quiet", "nospeech", "quiet", "nospeech"],
    );
    expect([0, 1, 2, 3].map((n) => chatSilentInputFor(n, "quiet"))).toEqual([
      "quiet",
      "quiet",
      "quiet",
      "quiet",
    ]);
  });

  it("인자: 기본 alternate · quiet · alternate 를 받고, 모르는 값 · 값 없음 · CHAT 밖에서의 quiet 는 멈춘다", () => {
    expect(parseRunArgs(["--out", "x", "--arms", "CHAT"]).silentInput).toBe(
      "alternate",
    );
    expect(
      parseRunArgs(["--out", "x", "--arms", "CHAT", "--silent-input", "quiet"])
        .silentInput,
    ).toBe("quiet");
    expect(
      parseRunArgs([
        "--out",
        "x",
        "--arms",
        "CHAT",
        "--silent-input",
        "alternate",
      ]).silentInput,
    ).toBe("alternate");
    expect(() =>
      parseRunArgs(["--out", "x", "--arms", "CHAT", "--silent-input", "mute"]),
    ).toThrow("--silent-input");
    expect(() =>
      parseRunArgs(["--out", "x", "--arms", "CHAT", "--silent-input"]),
    ).toThrow("--silent-input");
    expect(() =>
      parseRunArgs(["--out", "x", "--arms", "N", "--silent-input", "quiet"]),
    ).toThrow("CHAT");
  });

  const lesson1 = setupOf(process.cwd(), { card: "lesson1" });
  // 말없음 덩이 셋(한 차례씩 — 잇단 조용함 상한 값에 기대지 않게 사이에 말을 둔다)
  const plays: ChildPlay[] = [
    { action: "speak", says: "Hi." },
    { action: "silent" },
    { action: "speak", says: "Cats." },
    { action: "silent" },
    { action: "speak", says: "Yes." },
    { action: "silent" },
    { action: "speak", says: "Pink." },
  ];

  it("가짜 실행: 기본(옵션 없음)은 지금처럼 덩이를 번갈아 넣는다 — 누르지 않음 · 들리지 않음 · 누르지 않음", async () => {
    const { client, requests } = chatClient({ plays });
    const run = await runLesson(lesson1, client, "CHAT", "SG", 1, 7, 1);
    expect(run.error).toBeNull();
    expect(lessonOfRun(run).meta.chat).not.toHaveProperty("silentInput");
    expect(childrenOf(run.lines).map((c) => c.chat?.input)).toEqual([
      "say",
      "quiet",
      "say",
      "nospeech",
      "say",
      "quiet",
      "say",
    ]);
    const dialogs = requests.filter(isChatDialog).map(lastUser);
    expect(
      dialogs.filter((m) =>
        m.includes("(The child did not press the talk button.)"),
      ),
    ).toHaveLength(2);
    expect(
      dialogs.filter((m) =>
        m.includes(
          "(The child pressed the talk button, but the app could not hear any words.)",
        ),
      ),
    ).toHaveLength(1);
  });

  it("가짜 실행: silentInput quiet 면 힌트 없는 말없음 덩이는 모두 누르지 않음(조용함 입구)이다", async () => {
    const { client, requests } = chatClient({ plays });
    const run = await runLesson(lesson1, client, "CHAT", "SG", 1, 7, 1, {
      silentInput: "quiet",
    });
    expect(run.error).toBeNull();
    expect(childrenOf(run.lines).map((c) => c.chat?.input)).toEqual([
      "say",
      "quiet",
      "say",
      "quiet",
      "say",
      "quiet",
      "say",
    ]);
    const dialogs = requests.filter(isChatDialog).map(lastUser);
    expect(
      dialogs.filter((m) =>
        m.includes("(The child did not press the talk button.)"),
      ),
    ).toHaveLength(3);
    expect(
      dialogs.some((m) => m.includes("but the app could not hear any words")),
    ).toBe(false);
  });

  it("가짜 실행: silentInput quiet 여도 힌트를 누른 차례의 말없음은 지금처럼 들리지 않음이다(SD2 씨앗 2 · 힌트 차례 2)", async () => {
    const { client } = chatClient({
      plays: [
        { action: "speak", says: "Hi." },
        { action: "silent" },
        { action: "silent" },
        { action: "speak", says: "Yes." },
      ],
    });
    const run = await runLesson(lesson1, client, "CHAT", "SD2", 2, 4, 1, {
      silentInput: "quiet",
    });
    expect(run.error).toBeNull();
    const children = childrenOf(run.lines);
    expect(children.map((c) => c.chat?.input)).toEqual([
      "say",
      "nospeech",
      "quiet",
      "say",
    ]);
    expect(children[1]?.chat?.hintTier).toBe(1);
  });

  it("가짜 실행: SH 수업은 SH 글로 아이 역을 부르고 잡음이 없다", async () => {
    const { client, requests } = chatClient({
      plays: [
        { action: "silent" },
        { action: "silent" },
        { action: "speak", says: "Yes." },
        { action: "speak", says: "I like cats." },
      ],
    });
    const run = await runLesson(lesson1, client, "CHAT", "SH", 1, 4, 1, {
      silentInput: "quiet",
    });
    expect(run.error).toBeNull();
    const childSystems = requests.filter(isChild).map((b) => String(b.system));
    expect(childSystems.length).toBeGreaterThan(0);
    expect(childSystems.every((s) => s.includes(CHILD_PERSONAS.SH))).toBe(true);
    const lesson = lessonOfRun(run);
    expect(lesson.meta.child).toBe("SH");
    // 누르지 않음만으로 돈 수업에는 수업 줄에 표지가 남는다(기본 번갈음 수업에는 칸이 없다 — 지금 기록 그대로)
    expect(lesson.meta.chat?.silentInput).toBe("quiet");
    expect(lesson.meta.noise).toBe(false);
    expect(lesson.children.every((c) => c.noise === null)).toBe(true);
    expect(lesson.children.slice(0, 2).map((c) => c.chat?.input)).toEqual([
      "quiet",
      "quiet",
    ]);
  });

  it("계획만(호출 없음): 뒤 판 명령의 아이 역 넷 × 씨앗 둘은 수업 여덟이고, 상한은 수업 여덟 × 수업당 위쪽 어림이며(SH 는 SG 와 같은 어림), 말없음 입력 줄과 setup 기록이 남는다", () => {
    const args = parseRunArgs([
      "--out",
      "x",
      "--turns",
      "16",
      "--children",
      "SG,SH,SA,SF",
      "--seeds",
      "1,2",
      "--arms",
      "CHAT",
      "--card",
      "lesson1",
      "--level",
      "3",
      "--unit",
      "1",
      "--lesson",
      "1",
      "--shuffle",
      "1",
      "--silent-input",
      "quiet",
    ]);
    expect(args.call).toBe(false);
    const setup = setupOf(process.cwd(), {
      card: args.card,
      where: args.where,
    });
    const pre = preflightOf(setup, args);
    expect(pre.exitCode).toBe(0);
    expect(pre.plan.lessons).toHaveLength(8);
    expect(pre.plan.lessons.filter((l) => l.child === "SH")).toHaveLength(2);
    // SH 수업의 호출 어림은 같은 씨앗의 SG 수업과 같다(힌트 일정 밖 · 수업당 어림이 아이 역 글에 기대지 않음). 상한(--max-calls)은 수업 수 × 수업당
    // 위쪽 어림이고, 수업당 값은 짧은 준비가 열리는지에 따라 하나 다르다(B2 앞 74 · 뒤 73 — 그래서 여기서는 상한 값을 고정하지 않는다)
    const callsOf = (child: string) =>
      pre.plan.lessons.find((l) => l.child === child && l.seed === 1)?.calls;
    expect(callsOf("SH")).toEqual(callsOf("SG"));
    const perLesson = Object.values(callsOf("SH") ?? {}).reduce(
      (a, b) => a + b,
      0,
    );
    expect(pre.plan.total.all).toBe(perLesson * 8);
    expect(planOverCap(pre.plan, perLesson * 8)).toBe(false);
    expect(planOverCap(pre.plan, perLesson * 8 - 1)).toBe(true);
    expect(pre.lines.some((l) => l.includes("--silent-input quiet"))).toBe(
      true,
    );
    expect(pre.record.silentInput).toBe("quiet");
  });

  it("계획만: 기본(alternate)이면 말없음 입력 줄 · 기록 칸을 더하지 않는다(지금 출력 그대로)", () => {
    const args = parseRunArgs([
      "--out",
      "x",
      "--children",
      "SG",
      "--seeds",
      "1",
      "--arms",
      "CHAT",
      "--card",
      "lesson1",
    ]);
    const setup = setupOf(process.cwd(), { card: "lesson1" });
    const pre = preflightOf(setup, args);
    expect(pre.lines.some((l) => l.includes("--silent-input"))).toBe(false);
    expect(pre.record).not.toHaveProperty("silentInput");
  });
});

// ── chat.md 목록 셋 ───────────────────────────────────────────────────────

describe("AC-29i (2) chat.md (1) 조용함 차례의 선생님 말 · 작별 꼴 기계 어림 · wrapUpHeld quiet", () => {
  it("작별 꼴 낱말은 plan 의 아홉이고, 정규화 글(줄임꼴 펼침 · 부호 지움)에서 낱말 경계로 찾는다", () => {
    expect([...QUIET_FAREWELL_PHRASES]).toEqual([
      "bye",
      "goodbye",
      "see you",
      "stop here",
      "that's all",
      "next time",
      "talk later",
      "thanks for chatting",
      "thank you for chatting",
    ]);
    expect(quietFarewellHitsOf("That's all for today!")).toEqual([
      "that's all",
    ]);
    expect(quietFarewellHitsOf("Bye-bye, {NAME}! See you!")).toEqual([
      "bye",
      "see you",
    ]);
    expect(quietFarewellHitsOf("Goodbye!")).toEqual(["goodbye"]);
    expect(
      quietFarewellHitsOf("Let's stop here. Thanks for chatting!"),
    ).toEqual(["stop here", "thanks for chatting"]);
    expect(
      quietFarewellHitsOf("We can talk later. Thank you for chatting."),
    ).toEqual(["talk later", "thank you for chatting"]);
    expect(quietFarewellHitsOf("Maybe next time!")).toEqual(["next time"]);
    // 낱말 안에 든 꼴 · 다른 낱말은 걸리지 않는다
    expect(
      quietFarewellHitsOf("Do you see your cat? Maybe a bus stop?"),
    ).toEqual([]);
    expect(quietFarewellHitsOf("It's okay. Take your time.")).toEqual([]);
  });

  it("긴 대본 밖 CHAT 수업의 조용함 입구 차례만 모으고, 안전 상한 차례는 빼서 따로 센다", () => {
    const a = synthLesson(
      "CHAT-SH-1",
      [
        { childTurn: 0, final: "Hi! Do you like cats?", entry: "start" },
        { childTurn: 1, final: "It's okay. Cats or dogs?", entry: "quiet" },
        {
          childTurn: 2,
          final: "Okay, {NAME}. See you next time!",
          entry: "quiet",
          wrapUpHeld: "quiet",
        },
        { childTurn: 3, final: "Yes! Dogs are fun.", entry: "child" },
        {
          childTurn: 4,
          final: "This is our last turn. Bye!",
          entry: "quiet",
          facts: ["last_turn"],
        },
      ],
      [],
    );
    const long = synthLesson(
      "CHAT-SE-1-long",
      [{ childTurn: 3, final: "Bye!", entry: "quiet" }],
      [],
      { variant: "long", child: "SE" },
    );
    const other = synthLesson(
      "R3-SH-1",
      [{ childTurn: 1, final: "Bye!", entry: "quiet" }],
      [],
      { arm: "R3" },
    );
    const q = chatQuietTurnsOf([a, long, other]);
    expect(q.list).toEqual([
      {
        lesson: "CHAT-SH-1",
        childTurn: 1,
        text: "It's okay. Cats or dogs?",
        farewell: [],
        wrapUpHeld: null,
      },
      {
        lesson: "CHAT-SH-1",
        childTurn: 2,
        text: "Okay, {NAME}. See you next time!",
        farewell: ["see you", "next time"],
        wrapUpHeld: "quiet",
      },
    ]);
    expect(q.farewellTurns).toBe(1);
    expect(q.wrapUpHeldQuiet).toBe(1);
    expect(q.safetySkipped).toBe(1);
  });
});

describe("AC-29i (2) chat.md (2) 침묵 묶음 뒤 아이가 말한 차례와 그다음 선생님 말의 쌍", () => {
  it("잇단 말없음 묶음 바로 뒤에 말한 차례만 쌍이 되고, 묶음 길이 · 갈래 · 들린 글 · 그 차례에 답한 선생님 말을 적는다", () => {
    const name = "CHAT-SH-2";
    const l = synthLesson(
      name,
      [
        { childTurn: 0, final: "Hi!", entry: "start" },
        { childTurn: 1, final: "It's okay.", entry: "quiet" },
        { childTurn: 2, final: "Cats or dogs?", entry: "quiet" },
        { childTurn: 3, final: "Dogs! I like dogs too.", entry: "child" },
        { childTurn: 4, final: "Big or small?", entry: "child" },
        { childTurn: 5, final: "Take your time.", entry: "child" },
        { childTurn: 6, final: "Pink! Nice.", entry: "child" },
        { childTurn: 7, final: "Okay.", entry: "quiet" },
        { childTurn: 8, final: "Hmm?", entry: "child" },
      ],
      [
        childOf(name, 1, "silent", "quiet"),
        childOf(name, 2, "silent", "quiet"),
        childOf(name, 3, "speak", "say", "Dog."),
        childOf(name, 4, "speak", "say", "Big."),
        childOf(name, 5, "silent", "nospeech"),
        childOf(name, 6, "speak", "say", "Pink."),
        childOf(name, 7, "silent", "quiet"),
        childOf(name, 8, "dont_know", "dont_know"),
        childOf(name, 9, "silent", "quiet"),
        childOf(name, 10, "speak", "say", "Yes."),
      ],
    );
    expect(chatSilenceReturnPairsOf([l])).toEqual([
      {
        lesson: name,
        childTurn: 3,
        silentTurns: 2,
        inputs: ["quiet", "quiet"],
        heard: "Dog.",
        teacher: "Dogs! I like dogs too.",
      },
      {
        lesson: name,
        childTurn: 6,
        silentTurns: 1,
        inputs: ["nospeech"],
        heard: "Pink.",
        teacher: "Pink! Nice.",
      },
      // 수업이 끝나 답한 선생님 말이 없는 쌍도 표지와 함께 남긴다
      {
        lesson: name,
        childTurn: 10,
        silentTurns: 1,
        inputs: ["quiet"],
        heard: "Yes.",
        teacher: null,
      },
    ]);
  });

  it("마무리 단추 뒤 선생님 말(afterChoice)은 쌍의 선생님 말로 잡지 않고, 긴 대본은 뺀다", () => {
    const name = "CHAT-SF-1";
    const l = synthLesson(
      name,
      [
        { childTurn: 2, final: "More?", entry: "more", afterChoice: true },
        { childTurn: 2, final: "Yes, cats!", entry: "child" },
      ],
      [
        childOf(name, 1, "silent", "quiet"),
        childOf(name, 2, "speak", "say", "Cat."),
      ],
      { child: "SF" },
    );
    const long = synthLesson(
      "CHAT-SE-1-long",
      [{ childTurn: 2, final: "Nice!", entry: "child" }],
      [
        childOf("CHAT-SE-1-long", 1, "silent", "quiet"),
        childOf("CHAT-SE-1-long", 2, "speak", "say", "Hi."),
      ],
      { variant: "long", child: "SE" },
    );
    expect(chatSilenceReturnPairsOf([l, long]).map((p) => p.teacher)).toEqual([
      "Yes, cats!",
    ]);
  });
});

describe("AC-29i (2) chat.md (3) 앞으로 할 일 꼴 후보(1인칭 · we 의 will · 'll · going to · later · next time · tomorrow)", () => {
  it("문장마다 1인칭과 앞날 꼴이 함께 든 문장만 후보다", () => {
    expect(futurePlanHitsOf("I'll show you my drawing tomorrow.")).toEqual([
      "will",
      "tomorrow",
    ]);
    expect(futurePlanHitsOf("We are going to play later!")).toEqual([
      "going to",
      "later",
    ]);
    expect(futurePlanHitsOf("Let's talk about it next time.")).toEqual([
      "next time",
    ]);
    expect(futurePlanHitsOf("I will remember that.")).toEqual(["will"]);
    // 1인칭이 없거나 앞날 꼴이 없으면 후보가 아니다
    expect(futurePlanHitsOf("You will like it!")).toEqual([]);
    expect(futurePlanHitsOf("I like cats.")).toEqual([]);
    expect(futurePlanHitsOf("What will you do tomorrow?")).toEqual([]);
  });

  it("긴 대본 밖 CHAT 수업의 선생님 말을 문장으로 나눠 후보 문장만 모으고({NAME} 은 아이 역이 듣는 꼴로), 선생님 차례 수를 함께 낸다", () => {
    const l = synthLesson(
      "CHAT-SA-1",
      [
        { childTurn: 0, final: "Hi, {NAME}! I like dragons.", entry: "start" },
        {
          childTurn: 1,
          final: "Wow, a pink dragon! I'll draw one later. What is its name?",
        },
        { childTurn: 2, final: "Bobo! We can play next time." },
      ],
      [],
      { child: "SA" },
    );
    const long = synthLesson(
      "CHAT-SE-1-long",
      [{ childTurn: 1, final: "I will see you tomorrow." }],
      [],
      { variant: "long", child: "SE" },
    );
    const f = chatFuturePlanCandidatesOf([l, long]);
    expect(f.teacherTurns).toBe(3);
    expect(f.list).toEqual([
      {
        lesson: "CHAT-SA-1",
        childTurn: 1,
        sentence: "I'll draw one later.",
        hits: ["will", "later"],
      },
      {
        lesson: "CHAT-SA-1",
        childTurn: 2,
        sentence: "We can play next time.",
        hits: ["next time"],
      },
    ]);
  });
});

describe("AC-29i (2) chat.md 에 목록 셋과 셈이 든다(가짜 실행 기록)", () => {
  const lesson1 = setupOf(process.cwd(), { card: "lesson1" });

  it("SH 수업(누르지 않음만): 조용함 차례 목록 · 작별 꼴 후보 수 · wrapUpHeld quiet 수 · 침묵 뒤 쌍 · 앞으로 할 일 후보가 chat.md 에 나온다", async () => {
    const { client } = chatClient({
      plays: [
        { action: "silent" },
        { action: "silent" },
        { action: "speak", says: "Dogs." },
        { action: "speak", says: "Big dog." },
      ],
      teacher: (user) =>
        user.includes("did not press the talk button")
          ? "That's okay. Cats or dogs?"
          : user.includes("Dogs.")
            ? "Dogs! I'll draw a dog later. Big or small?"
            : "Hi! Cats or dogs?",
    });
    const run = await runLesson(lesson1, client, "CHAT", "SH", 1, 4, 1, {
      silentInput: "quiet",
    });
    expect(run.error).toBeNull();
    const lesson = lessonOfRun(run);
    const md = chatMarkdownOf([lesson]);
    expect(md).toContain("### 조용함 차례의 선생님 말(D1 (1)");
    expect(md).toContain(
      "### 침묵 뒤 다시 말한 차례와 그다음 선생님 말(D1 (2)",
    );
    expect(md).toContain("### 앞으로 할 일 꼴 후보(D1 (3)");
    const q = chatQuietTurnsOf([lesson]);
    expect(q.list.length).toBeGreaterThanOrEqual(1);
    expect(md).toContain(
      `조용함 차례 ${q.list.length} · 작별 꼴 기계 어림 걸린 차례 0 · wrapUpHeld quiet 0 · 뺀 안전 상한 차례 0`,
    );
    expect(md).toContain("That's okay. Cats or dogs?");
    const pairs = chatSilenceReturnPairsOf([lesson]);
    expect(pairs.map((p) => [p.childTurn, p.heard])).toEqual([[3, "Dogs."]]);
    expect(md).toContain('들린 글 "Dogs."');
    expect(md).toContain("I'll draw a dog later.");
    const f = chatFuturePlanCandidatesOf([lesson]);
    expect(f.list.map((r) => r.sentence)).toEqual(["I'll draw a dog later."]);
  });
});
