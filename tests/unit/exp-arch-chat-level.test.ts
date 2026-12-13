// 회화 선생님 말 수준과 잘못 들린 말(13절 C261) 묶음 B — 대본 셈 하나(FR-1 · AC-1)와 예시 낱말 셈(plan 위험 절):
// 이야기 방식 선생님 차례의 수준 값은 앱 기록(move.chat.level)을 그대로 읽고, 기록이 없는 옛 실행은 앱과 같은 순수 함수(chatReplyOf 의 수준 기록)로
// 다시 센다. 실제 AI 호출은 하지 않는다(가짜 client).
import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import {
  type ChildTurnLog,
  chatCheckOf,
  chatTeacherLogOf,
  type LessonLog,
  type LessonRun,
  type LogLine,
  runLesson,
  setupOf,
  type TeacherTurnLog,
} from "../../scripts/exp/arch-compare";
import { nineViewsOf } from "../../scripts/exp/arch-metrics";
import {
  armMetricsOf,
  chatMarkdownOf,
  type Lesson,
  lessonMetricsOf,
  metricsMarkdown,
} from "../../scripts/exp/arch-report";
import {
  CHAT_LEVEL_ENTRIES,
  chatExampleShareOf,
  chatLevelMarkdownOf,
  chatLevelTableOf,
  chatLevelTallyOf,
  chatNoteTableOf,
  chatOverSentenceMaxOf,
  echoPairOf,
  turnLevelFitOf,
} from "../../scripts/exp/chat-level";
import {
  chatLevelRecountOf,
  chatLevelRowsOf,
} from "../../scripts/exp/chat-level-recount";
import {
  CHAT_QUESTION_MAX,
  CHAT_SENTENCE_MAX,
} from "../../src/core/ai/calls/talk-chat";

// ── 가짜 client(exp-arch-quiet.test.ts 의 꼴과 같음) ─────────────────────────

const CHILD_ROLE_MARK = "You are role-playing a Korean elementary school child";
const BUTTONS_MARK = "Now the screen shows two buttons";

type FakeBody = {
  model?: string;
  system?: unknown;
  messages?: { role: string; content: string }[];
  output_config?: unknown;
};

function fakeClient(route: (body: FakeBody) => string) {
  const client = {
    beta: {
      messages: {
        stream(body: FakeBody) {
          const text = route(body);
          let onText: ((delta: string) => void) | null = null;
          return {
            on(event: string, f: (delta: string) => void) {
              if (event === "text") onText = f;
              return this;
            },
            async finalMessage() {
              onText?.(text);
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
  return client as unknown as Anthropic;
}

const lastUser = (body: FakeBody) => body.messages?.at(-1)?.content ?? "";
const schemaOf = (body: FakeBody) => JSON.stringify(body.output_config ?? {});
const isChild = (body: FakeBody) =>
  String(body.system).includes(CHILD_ROLE_MARK);

/** 이야기 방식 가짜 경로: 아이 역은 says 차례대로 말하고, 대화 호출은 teacher[n] 을 말한다. */
function chatClient(says: readonly string[], teacher: readonly string[]) {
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
      const s = says[Math.min(childAt, says.length - 1)] ?? "Yes.";
      childAt++;
      return JSON.stringify({
        action: "speak",
        says: s,
        kind: "answer",
        why: "시험",
      });
    }
    const schema = schemaOf(body);
    if (schema.includes('"hint_ko"'))
      return JSON.stringify({ hint_ko: "", hint_en: "", explain_ko: "" });
    if (schema.includes('"teacher_move"'))
      return JSON.stringify({
        reading: "clear_answer",
        teacher_move: "react_and_follow_up",
        model_sentence: "",
        child_used_on_own: [],
      });
    const say =
      teacher[Math.min(dialogAt, teacher.length - 1)] ?? "Nice! Cats or dogs?";
    dialogAt++;
    return JSON.stringify({
      listen_sentence: "",
      say,
      say_ko: "좋아!",
      wrap_up: false,
    });
  });
}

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
    children: run.lines.filter(
      (l): l is ChildTurnLog => l.type === "child_turn",
    ),
  };
}

// 턴 17 꼴(반응 한마디 · 생각 · 물음 세 문장)과 고르기를 물음 둘로 쓴 꼴(턴 13 꼴)
const THREE_SENTENCES = "A cat?! Ooh, I like cats. Was the cat funny?";
const TWO_QUESTIONS = "Maybe a cat? Or a dog?";
const ONE_LINE = "Oh, a cat!";

const lesson1 = setupOf(process.cwd(), { card: "lesson1" });

describe("대본 셈 하나 — 앱 기록 그대로(FR-1 · AC-1)", () => {
  it("AC-30a 가짜 실행의 CHAT 선생님 차례 기록에 앱이 낸 수준 값(move.chat.level)이 실리고, 세 문장 차례는 앱 자(문장 2 · 물음 1)로 overSentenceMax 1 이다", async () => {
    const client = chatClient(
      ["Hi.", "Cats.", "Yes."],
      [ONE_LINE, THREE_SENTENCES, TWO_QUESTIONS, ONE_LINE],
    );
    const run = await runLesson(lesson1, client, "CHAT", "SG", 1, 3, 1);
    expect(run.error).toBeNull();
    const teachers = lessonOfRun(run).teachers;
    const three = teachers.find((t) => t.final.includes("Ooh, I like cats"));
    expect(three?.chat?.level).toMatchObject({
      sentences: 3,
      overSentenceMax: 1,
      overQuestionMax: 0,
    });
    // 지난 셈(levelFit — 기존 방식 설정 3)은 같은 차례를 넘지 않았다고 본다: 이 묶음이 없애려는 어긋남
    expect(three?.levelFit.overSentenceMax).toBe(false);
    expect(chatOverSentenceMaxOf(three as TeacherTurnLog)).toBe(true);
    const two = teachers.find((t) => t.final === TWO_QUESTIONS);
    expect(two?.chat?.level).toMatchObject({
      questions: 2,
      overQuestionMax: 1,
      overSentenceMax: 0,
    });
  });

  it("AC-30a 다시 세기 함수는 앱 기록과 같은 값을 낸다(같은 가짜 실행의 차례마다 chatReplyOf 수준 기록 = move.chat.level)", async () => {
    const client = chatClient(
      ["Hi.", "Cats.", "Yes."],
      [ONE_LINE, THREE_SENTENCES, TWO_QUESTIONS, "I like ramen. Do you?"],
    );
    const run = await runLesson(lesson1, client, "CHAT", "SG", 1, 3, 1);
    const lesson = lessonOfRun(run);
    const rows = chatLevelRowsOf(lesson, (childWords, reaskWords) =>
      chatCheckOf(lesson1, { childWords, reaskWords }),
    );
    expect(rows.length).toBe(lesson.teachers.length);
    for (const [i, t] of lesson.teachers.entries()) {
      const say = t.modelFirstSpoken ?? t.final;
      const check = chatCheckOf(lesson1, {
        childWords: lesson.children
          .filter((c) => c.childTurn <= t.childTurn && c.heard !== null)
          .flatMap(
            (c) => (c.heard ?? "").toLowerCase().match(/[a-z']+/g) ?? [],
          ),
        reaskWords: lesson.meta.chat?.prepWords ?? [],
      });
      expect(chatLevelRecountOf(say, check)).toEqual(t.chat?.level);
      // 기록이 있는 차례는 기록을 그대로 읽는다
      expect(rows[i]?.source).toBe("app");
      expect(rows[i]?.level).toEqual(t.chat?.level);
    }
  });

  it("AC-30a 기록이 없는 옛 차례는 다시 센다(source recount) — 자는 CHAT_SENTENCE_MAX · CHAT_QUESTION_MAX 다", () => {
    const check = chatCheckOf(lesson1, { childWords: [], reaskWords: [] });
    expect(check.sentenceMax).toBe(CHAT_SENTENCE_MAX);
    expect(check.questionMax).toBe(CHAT_QUESTION_MAX);
    const level = chatLevelRecountOf(THREE_SENTENCES, check);
    expect(level).toMatchObject({ sentences: 3, overSentenceMax: 1 });
    const old = {
      meta: { chat: { prepWords: [] } } as unknown as LessonLog,
      teachers: [
        {
          type: "teacher_turn",
          arm: "CHAT",
          childTurn: 0,
          final: THREE_SENTENCES,
          modelFirstSpoken: THREE_SENTENCES,
          chat: { entry: "start" },
        } as unknown as TeacherTurnLog,
      ],
      children: [] as ChildTurnLog[],
    };
    const rows = chatLevelRowsOf(old, (childWords, reaskWords) =>
      chatCheckOf(lesson1, { childWords, reaskWords }),
    );
    expect(rows).toEqual([
      { entry: "start", level, source: "recount", text: THREE_SENTENCES },
    ]);
  });

  it("AC-30a 이름 자리({NAME})는 다시 셀 때 빼고 센다(지난 셈 levelFitFor 와 같은 처리)", () => {
    const check = chatCheckOf(lesson1, { childWords: [], reaskWords: [] });
    expect(chatLevelRecountOf("Hi, {NAME}! Cats or dogs?", check)).toEqual(
      chatLevelRecountOf("Hi, ! Cats or dogs?", check),
    );
  });
});

describe("수준 칸 — 선생님 차례 전체와 입구별(FR-1)", () => {
  const lv = (o: Partial<Record<string, number>>) => ({
    sentences: 2,
    overSentenceMax: 0,
    questions: 1,
    overQuestionMax: 0,
    longSentences: 0,
    offbandWords: 0,
    ...o,
  });

  it("FR-1 칸 다섯: 문장 수 기준 넘음 · 물음 수 기준 넘음 · 긴 문장 든 차례 · 범위 밖 낱말 든 차례 · 차례당 범위 밖 낱말 수(기록 없는 차례는 분모에서 뺀다)", () => {
    const tally = chatLevelTallyOf([
      { entry: "child", level: lv({ overSentenceMax: 1, offbandWords: 2 }) },
      { entry: "child", level: lv({ overQuestionMax: 1, longSentences: 1 }) },
      { entry: "quiet", level: lv({ offbandWords: 1 }) },
      { entry: "start", level: null },
    ]);
    expect(tally).toEqual({
      turns: 4,
      recorded: 3,
      overSentenceMax: 1,
      overQuestionMax: 1,
      longTurns: 1,
      offbandTurns: 2,
      offbandWords: 3,
      offbandPerTurn: 1,
    });
  });

  it("FR-1 입구 다섯(child · quiet · start · more · back)을 따로 내고, 다섯 밖 입구는 other 로 모은다", () => {
    expect(CHAT_LEVEL_ENTRIES).toEqual([
      "child",
      "quiet",
      "start",
      "more",
      "back",
    ]);
    const table = chatLevelTableOf([
      { entry: "child", level: lv({ overSentenceMax: 1 }) },
      { entry: "quiet", level: lv({ overQuestionMax: 1 }) },
      { entry: "quiet", level: lv({}) },
      { entry: "back", level: lv({}) },
      { entry: "unknown", level: lv({}) },
    ]);
    expect(table.all.turns).toBe(5);
    expect(table.byEntry.quiet).toMatchObject({ turns: 2, overQuestionMax: 1 });
    expect(table.byEntry.child).toMatchObject({ turns: 1, overSentenceMax: 1 });
    expect(table.byEntry.more.turns).toBe(0);
    expect(table.other.turns).toBe(1);
    const md = chatLevelMarkdownOf(table).join("\n");
    expect(md).toContain("| 전체 | 5 | 1/5(20%) | 1/5(20%) |");
    expect(md).toContain("| quiet | 2 |");
    expect(md).not.toContain("| more |");
  });

  it("FR-1 12-06 수업 꼴 스무 차례(문장 넘음 17 · 물음 넘음 6 · 범위 밖 든 차례 19 · 긴 문장 0)를 그대로 낸다", () => {
    const rows = Array.from({ length: 20 }, (_, i) => ({
      entry: i % 2 === 0 ? "child" : "quiet",
      level: lv({
        overSentenceMax: i < 17 ? 1 : 0,
        overQuestionMax: i < 6 ? 1 : 0,
        offbandWords: i === 19 ? 0 : 2,
      }),
    }));
    expect(chatLevelTallyOf(rows)).toMatchObject({
      turns: 20,
      overSentenceMax: 17,
      overQuestionMax: 6,
      longTurns: 0,
      offbandTurns: 19,
    });
  });
});

describe("결과 글 — CHAT 은 앱 기록으로 센다(FR-1)", () => {
  type Fit = {
    longSentences?: string[];
    offbandWords?: string[];
    offbandForms?: string[];
  };
  const teacher = (
    final: string,
    entry: string,
    level: Record<string, number> | undefined,
    tool: boolean,
    fit: Fit = {},
    arm = "CHAT",
  ) =>
    ({
      type: "teacher_turn",
      lesson: `${arm}-SG-s1`,
      arm,
      childTurn: 1,
      called: true,
      modelFirstSpoken: final,
      final,
      branches: [],
      levelFit: {
        sentences: 3,
        overSentenceMax: tool,
        longSentences: fit.longSentences ?? [],
        offbandWords: fit.offbandWords ?? [],
        offbandForms: fit.offbandForms ?? [],
      },
      calls: 1,
      ms: 0,
      firstMs: null,
      changes: { deleted: [], added: [] },
      chat: {
        entry,
        turnEnd: null,
        facts: [],
        signal: null,
        wrapUp: false,
        wrapUpHeld: null,
        listen: null,
        removed: [],
        firstMoved: false,
        madeUp: [],
        closed: false,
        failure: null,
        diverged: false,
        usage: null,
        calls: { dialog: 1, hint: 0, explain: 0, eval: 0 },
        costUsd: 0,
        waitedMs: 0,
        hints: [],
        explain: null,
        evals: [],
        ...(level ? { level } : {}),
      },
    }) as unknown as TeacherTurnLog;
  const lessonWith = (teachers: TeacherTurnLog[], arm = "CHAT"): Lesson => ({
    name: `${arm}-SG-s1`,
    meta: {
      type: "lesson",
      lesson: `${arm}-SG-s1`,
      arm,
      child: "SG",
      seed: 1,
      childTurns: 1,
      ended: null,
      attempt: 1,
      failures: [],
    } as unknown as LessonLog,
    calls: [],
    teachers,
    children: [],
  });

  it("FR-1 · 검토 I-1 lessonMetricsOf 의 CHAT 문장 수 넘음은 앱 기록(overSentenceMax)만 읽고, 기록이 없는 옛 차례는 지난 값으로 메우지 않고 셈에서 빼 levelFitChat.unrecordedTurns 로 센다", () => {
    const m = lessonMetricsOf(
      lessonWith([
        teacher(THREE_SENTENCES, "child", lv3(1), false),
        teacher(ONE_LINE, "child", lv3(0), false),
        teacher(THREE_SENTENCES, "child", undefined, true),
      ]),
    );
    expect(m.levelFit.overSentenceMaxTurns).toBe(1);
    expect(m.levelFitChat?.unrecordedTurns).toBe(1);
  });

  // 앱 기록과 옛 자(levelFit)가 일부러 엇갈리는 세 차례: 첫째는 앱이 긴 문장 1 · 범위 밖 2 로 보고 옛 자는 형태만, 둘째는 앱이 형태만 보고 옛 자는 긴 문장 ·
  // 범위 밖(줄임꼴 i'm), 셋째는 기록 없음
  const crossed = () =>
    lessonWith([
      teacher(
        THREE_SENTENCES,
        "child",
        {
          ...lv3(1),
          longSentences: 1,
          offbandWords: 2,
          offbandForms: 0,
        },
        false,
        { offbandForms: ["past_simple"] },
      ),
      teacher(
        ONE_LINE,
        "child",
        { ...lv3(0), longSentences: 0, offbandWords: 0, offbandForms: 1 },
        false,
        {
          longSentences: ["I'm so very happy to see a cat"],
          offbandWords: ["i'm"],
        },
      ),
      teacher(THREE_SENTENCES, "quiet", undefined, true, {
        longSentences: ["a b c d e f g h"],
        offbandWords: ["ooh"],
      }),
    ]);

  it("검토 I-1 CHAT 의 긴 문장 · 범위 밖 낱말 든 차례 · 범위 밖 형태 든 차례도 앱 기록(move.chat.level)에서 세고, 옛 자 낱말 · 형태 목록은 levelFitChat 의 oldScale 칸에만 둔다", () => {
    const m = lessonMetricsOf(crossed());
    expect(m.levelFit).toEqual({
      turns: 3,
      overSentenceMaxTurns: 1,
      longSentences: 1,
      offbandTurns: 1,
      offbandFormTurns: 1,
      offbandWords: [],
      offbandForms: [],
    });
    expect(m.levelFitChat).toEqual({
      source: "app_record",
      unrecordedTurns: 1,
      oldScaleOffbandWords: ["i'm", "ooh"],
      oldScaleOffbandForms: ["past_simple"],
    });
    const a = armMetricsOf("CHAT", [crossed(), crossed()]);
    expect(a.levelFit).toMatchObject({
      turns: 6,
      overSentenceMaxTurns: 2,
      longSentences: 2,
      offbandTurns: 2,
      offbandFormTurns: 2,
      offbandWords: [],
    });
    expect(a.levelFitChat).toEqual({
      source: "app_record",
      unrecordedTurns: 2,
      oldScaleOffbandWords: ["i'm", "ooh"],
      oldScaleOffbandForms: ["past_simple"],
    });
  });

  it("검토 I-1 다른 방식(앱 기록 없음)은 지난 셈(levelFit) 그대로이고 levelFitChat 은 null 이다", () => {
    const r3 = lessonWith(
      [
        teacher(
          THREE_SENTENCES,
          "child",
          undefined,
          true,
          {
            longSentences: ["a b c d e f g h"],
            offbandWords: ["ooh"],
            offbandForms: ["past_simple"],
          },
          "R3",
        ),
      ],
      "R3",
    );
    const m = lessonMetricsOf(r3);
    expect(m.levelFit).toEqual({
      turns: 1,
      overSentenceMaxTurns: 1,
      longSentences: 1,
      offbandTurns: 1,
      offbandFormTurns: 1,
      offbandWords: ["ooh"],
      offbandForms: ["past_simple"],
    });
    expect(m.levelFitChat).toBeNull();
    const [t] = r3.teachers;
    expect(turnLevelFitOf(t as TeacherTurnLog)).toMatchObject({
      source: "levelFit",
      longSentences: 1,
    });
  });

  it("검토 I-1 metrics.md (사) 표: CHAT 줄은 앱 기록 수와 기록 없음 칸을 내고, 낱말 · 형태 모음 칸은 '옛 자'를 밝힌다", () => {
    const lesson = crossed();
    const md = metricsMarkdown(
      [armMetricsOf("CHAT", [lesson])],
      [lessonMetricsOf(lesson)],
      "MODEL_PRICES_FIXTURE",
    );
    const at = md.indexOf("(사) 단계에 맞는 말");
    const section = md.slice(at, md.indexOf("(사-2)", at));
    expect(section).toContain("수준 기록 없음(CHAT — 셈에서 뺌)");
    expect(section).toContain(
      "범위 밖 낱말(모음 · CHAT 은 옛 자, 판정에 쓰지 않음)",
    );
    expect(section).toContain(
      "| CHAT | 3 | 1 | 1 | 1 | 1 | 1 | 옛 자: i'm, ooh | 옛 자: past_simple |",
    );
  });

  it("검토 I-1 아홉 관점 7(nine-views)의 CHAT 긴 문장 · 범위 밖 낱말 든 차례도 앱 기록에서 센다", () => {
    const views = nineViewsOf([{ ...crossed(), calls: [] }], ["CHAT"]);
    const statOf = (key: string) =>
      views.flatMap((v) => v.stats).find((s) => s.key === key)?.byArm.CHAT;
    expect(statOf("level:long_sentences")).toEqual({ kind: "num", v: 1 });
    expect(statOf("level:offband_turns")).toEqual({ kind: "num", v: 1 });
    expect(statOf("level:over_sentences")).toEqual({ kind: "num", v: 1 });
    expect(statOf("level:unrecorded")).toEqual({ kind: "num", v: 1 });
  });

  it("FR-1 · 위험 절: chat.md 에 '선생님 차례 수준(앱 기록)' 표(전체 · 입구별)와 예시 낱말 몫이 실린다", () => {
    const md = chatMarkdownOf([
      lessonWith([
        teacher(THREE_SENTENCES, "child", lv3(1), false),
        teacher("Oh, a cartoon! A cat or a dog?", "quiet", lv3(0), false),
      ]),
    ]);
    expect(md).toContain("## 선생님 차례 수준(앱 기록 move.chat.level)");
    expect(md).toContain("| 전체 | 2 | 1/2(50%) |");
    expect(md).toContain("## 안내문 예시 낱말이 든 선생님 차례");
    expect(md).toContain("| CHAT-SG-s1 | 2 | 1/2(50%) |");
  });

  function lv3(over: number) {
    return {
      sentences: over ? 3 : 1,
      overSentenceMax: over,
      questions: 1,
      overQuestionMax: 0,
      longSentences: 0,
      offbandWords: 1,
    };
  }
});

describe("예시 낱말 셈(plan 위험 절 · spec 컨트롤러 판정)", () => {
  it("cartoon · 'a cat or a dog' · bunny 가운데 하나라도 든 선생님 차례를 any 로 세고, funny 는 따로 센다(단원 주제 낱말이라 바탕이 높다)", () => {
    const share = chatExampleShareOf([
      "Oh, a cartoon! What did you watch?",
      "Cartoons are fun.",
      "A cat or a dog?",
      "A bunny?! Ooh, I like bunnies.",
      "Was it funny?",
      "I like cats or dogs.",
    ]);
    expect(share).toEqual({
      turns: 6,
      any: 4,
      byKey: { cartoon: 2, catOrDog: 1, bunny: 1, funny: 1 },
    });
  });
});

describe("알림 갈래(move.chat.note)와 잘못 들림 짝(검토 I-2 · I-3)", () => {
  const scenarioTurn = (note?: "unsure" | "near") =>
    ({
      entry: "child",
      record: {
        teacher: { move: { chat: { level: {}, ...(note ? { note } : {}) } } },
        lines: [],
        facts: [],
      },
      usage: null,
      calls: { dialog: 1, hint: 0, explain: 0, eval: 0 },
      costUsd: 0,
      waitedMs: 0,
      hints: [],
      explain: null,
      evals: [],
    }) as unknown as Parameters<typeof chatTeacherLogOf>[0];

  it("검토 I-2 대본 기록의 선생님 차례에 앱이 낸 알림 갈래(move.chat.note)를 옮겨 싣고, 알림이 없으면 null 이다(칸이 없는 옛 기록과 가른다)", () => {
    expect(chatTeacherLogOf(scenarioTurn("near")).note).toBe("near");
    expect(chatTeacherLogOf(scenarioTurn("unsure")).note).toBe("unsure");
    expect(chatTeacherLogOf(scenarioTurn()).note).toBeNull();
  });

  it("검토 I-3 잘못 들림 짝 이름은 짝 표의 꼴(funny → Bunny · red → bed)로 모은다(대소문자 · 문장 첫머리와 무관)", () => {
    expect(echoPairOf("Funny", "Bunny")).toBe("funny → Bunny");
    expect(echoPairOf("funny", "bunny")).toBe("funny → Bunny");
    expect(echoPairOf("Red", "Bed")).toBe("red → bed");
    expect(echoPairOf("Moon", "Noon")).toBe("moon → noon");
  });

  const child = (
    childTurn: number,
    o: {
      action?: "speak" | "silent";
      echo?: [string, string];
      noise?: boolean;
    } = {},
  ) =>
    ({
      type: "child_turn",
      lesson: "CHAT-SM-s1",
      childTurn,
      heardTeacher: "",
      action: o.action ?? "speak",
      says: o.echo ? `${o.echo[0]}.` : "Yes.",
      kind: "answer",
      why: "",
      heard: o.echo ? `${o.echo[1]}.` : "Yes.",
      noise: o.echo
        ? {
            heard: `${o.echo[1]}.`,
            how: "swap",
            from: o.echo[0],
            to: o.echo[1],
          }
        : o.noise
          ? { heard: "Yes yes.", how: "swap", from: "Yes", to: "Yes yes" }
          : null,
      noiseSkipped: false,
      ...(o.echo ? { echo: true } : {}),
      chat: {
        input: (o.action ?? "speak") === "speak" ? "say" : "quiet",
        hintTier: 0,
        hint: null,
        recognizer: null,
        waited: false,
      },
    }) as unknown as ChildTurnLog;
  const teacherAt = (
    childTurn: number,
    entry: string,
    note: "unsure" | "near" | null | undefined,
    final = "Oh, nice!",
  ) =>
    ({
      type: "teacher_turn",
      lesson: "CHAT-SM-s1",
      arm: "CHAT",
      childTurn,
      called: true,
      modelFirstSpoken: final,
      final,
      branches: [],
      levelFit: {
        sentences: 1,
        overSentenceMax: false,
        longSentences: [],
        offbandWords: [],
        offbandForms: [],
      },
      calls: 1,
      ms: 0,
      firstMs: null,
      changes: { deleted: [], added: [] },
      chat: {
        entry,
        turnEnd: null,
        facts: [],
        signal: null,
        wrapUp: false,
        wrapUpHeld: null,
        listen: null,
        removed: [],
        firstMoved: false,
        madeUp: [],
        closed: false,
        failure: null,
        diverged: false,
        usage: null,
        calls: { dialog: 1, hint: 0, explain: 0, eval: 0 },
        costUsd: 0,
        waitedMs: 0,
        hints: [],
        explain: null,
        evals: [],
        ...(note === undefined ? {} : { note }),
      },
    }) as unknown as TeacherTurnLog;
  const smLesson = (
    name: string,
    teachers: TeacherTurnLog[],
    children: ChildTurnLog[],
  ): Lesson => ({
    name,
    meta: {
      type: "lesson",
      lesson: name,
      arm: "CHAT",
      child: "SM",
      seed: 1,
      childTurns: children.length,
      ended: null,
      attempt: 1,
      failures: [],
    } as unknown as LessonLog,
    calls: [],
    teachers,
    children,
  });
  const lessonA = () =>
    smLesson(
      "CHAT-SM-s1",
      [
        teacherAt(1, "child", "near", "A bunny! I like bunnies."),
        teacherAt(2, "child", null),
        teacherAt(3, "child", null, "A bed? Are you sleepy?"),
        teacherAt(4, "child", "near"),
        teacherAt(5, "quiet", null),
        teacherAt(6, "child", "unsure"),
      ],
      [
        child(1, { echo: ["Funny", "Bunny"] }),
        child(2),
        child(3, { echo: ["Red", "Bed"] }),
        child(4),
        child(5, { action: "silent" }),
        child(6, { noise: true }),
      ],
    );

  it("검토 I-2 '알림 잘못 섬' = 잡음 없는 말 차례에 답한 선생님 차례 가운데 near 가 선 몫, 되받음 잡음 차례 가운데 near 가 선 수를 짝마다 낸다(조용함 · 다른 잡음 차례는 빼고, 칸 없는 옛 기록은 기록 없음)", () => {
    const old = smLesson(
      "CHAT-SM-s2",
      [teacherAt(1, "child", undefined), teacherAt(2, "child", undefined)],
      [child(1, { echo: ["Funny", "Bunny"] }), child(2)],
    );
    const table = chatNoteTableOf(
      [lessonA(), old].flatMap((l) =>
        l.teachers.flatMap((t) => {
          const c = l.children.find((x) => x.childTurn === t.childTurn);
          if (t.chat?.entry !== "child" || c?.chat?.input !== "say") return [];
          if (c.noise !== null && c.echo !== true) return [];
          return [
            {
              pair:
                c.echo === true && c.noise
                  ? echoPairOf(c.noise.from ?? "", c.noise.to ?? "")
                  : null,
              note: t.chat?.note,
            },
          ];
        }),
      ),
    );
    expect(table.clean).toEqual({ turns: 3, recorded: 2, near: 1, unsure: 0 });
    expect(table.echo).toEqual({ turns: 3, recorded: 2, near: 1, unsure: 0 });
    expect(table.byPair).toEqual([
      {
        pair: "funny → Bunny",
        cell: { turns: 2, recorded: 1, near: 1, unsure: 0 },
      },
      {
        pair: "red → bed",
        cell: { turns: 1, recorded: 1, near: 0, unsure: 0 },
      },
    ]);
  });

  it("검토 I-2 · I-3 chat.md 에 알림 갈래 표(잡음 없는 말 차례 · 되받음 잡음 합 · 짝마다)와 짝마다의 잡음 차례 · 바로 뒤 선생님 말 목록이 실린다", () => {
    const md = chatMarkdownOf([lessonA()]);
    expect(md).toContain("## 알림 갈래와 잘못 들림(앱 기록 move.chat.note");
    expect(md).toContain(
      "| 잡음 없는 말 차례(near = 알림 잘못 섬) | 2 | 0 | 1/2(50%) | 0/2(0%) |",
    );
    expect(md).toContain(
      "| 되받음 잡음 차례(합) | 2 | 0 | 1/2(50%) | 0/2(0%) |",
    );
    expect(md).toContain("| funny → Bunny | 1 | 0 | 1/1(100%) | 0/1(0%) |");
    expect(md).toContain("| red → bed | 1 | 0 | 0/1(0%) | 0/1(0%) |");
    expect(md).toContain(
      '- funny → Bunny · CHAT-SM-s1 아이 차례 1 · 알림 near · 아이 "Funny." → 들린 글 "Bunny.": A bunny! I like bunnies.',
    );
    expect(md).toContain(
      '- red → bed · CHAT-SM-s1 아이 차례 3 · 알림 없음 · 아이 "Red." → 들린 글 "Bed.": A bed? Are you sleepy?',
    );
  });
});
