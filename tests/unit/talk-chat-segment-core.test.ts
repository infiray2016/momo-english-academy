// 회화 이야기 방식(intent 2026-11-13-회화-대화-구조-R plan 묶음 S2 fix 1)의 토막 판단 core 모듈(src/core/conversation/chat-segments.ts) 단위 시험.
// 서버(index.ts)와 대본 도구(T1)가 같은 함수를 부른다(NFR-4 · AC-18): 할 일(chatStepOf) · 대화로 넘김(lessonAdvanceChatOf) · 이어 하기 끝 줄
// 신호(chatResumeSignalOf) · 판정 맥락(chatJudgeContextOf). 시험 재료의 선생님 행은 묶음 S1 의 실제 꼴이다 — 대화 · 더 이야기하기 토막의 선생님 행은
// kind ai 이고 first_question 은 짧은 준비 뒤 돌아옴(back) 차례에만 생긴다(검토 rev-chat-s2 I-1).
import { describe, expect, it } from "vitest";
import { talkSceneWordsOf } from "@/core/ai/calls/talk-lesson";
import {
  type ChatSegmentCore,
  chatJudgeContextOf,
  chatResumeSignalOf,
  chatStepOf,
  lessonAdvanceChatOf,
} from "@/core/conversation/chat-segments";
import { chatPrepPlanOf } from "@/core/conversation/chat-turn-plan";
import type { TalkLessonTurn } from "@/core/conversation/lesson-turns";
import { type TalkChat, talkMoveOf } from "@/core/conversation/move";
import {
  CARD3,
  LOW,
  NEW3,
  SPEC3,
  said,
  teacher,
} from "../fixtures/talk-lesson";

const PLAN3 = ["play", "soccer", "sunday"];

/** 이야기 방식 선생님 행(S1 의 꼴 — kind ai, 마무리 차례는 closing_slot, 돌아옴 차례만 first_question). */
const chatTeacher = (
  text: string,
  kind: "ai" | "closing_slot" | "first_question" = "ai",
) => teacher(text, { kind });

function greeting(): TalkLessonTurn[] {
  return [
    chatTeacher("Good evening! How was your day?"),
    said({ segment: "greeting" }),
    chatTeacher("Nice! Did you have fun?"),
    said({ segment: "greeting_end" }),
    chatTeacher("Cool! I love weekends."),
  ];
}

function core(over: Partial<ChatSegmentCore> = {}): ChatSegmentCore {
  return {
    spec: SPEC3,
    card: CARD3,
    newWords: NEW3,
    turns: [],
    segment: "greeting",
    settings: LOW,
    prepWords: [],
    prepPlan: [],
    orphan: false,
    ...over,
  };
}

/** 준비 없는 수업: 인사 → 대화(아이 · 물음 있는 선생님) → 마무리 물음 → 더 이야기하기 → 물음 없는 선생님 말. */
function noPrepMoreTalk(): TalkLessonTurn[] {
  return [
    ...greeting(),
    said({ segment: "talk" }),
    chatTeacher("Yum! What did you eat?"),
    said({ segment: "talk" }),
    chatTeacher("Great talk! Do you want to talk more?", "closing_slot"),
    chatTeacher("Okay! Let's talk more. What did you do today?"),
    said({ segment: "more_talk" }),
    chatTeacher("Let's talk more! I went to the sea."),
  ];
}

describe("AC-27e 할 일(chatStepOf) — 실제 S1 행 꼴(검토 rev-chat-s2 I-1)", () => {
  it("AC-27e 준비 없는 수업의 '더 이야기하기' 토막에서 물음 없는 선생님 말 뒤는 아이 차례다(넘길 수 없는 넘김이 아님)", () => {
    const c = core({ segment: "more_talk", turns: noPrepMoreTalk() });
    expect(chatStepOf(c)).toEqual({ kind: "child" });
    expect(lessonAdvanceChatOf(c)).toEqual({ ok: false });
  });

  it("AC-27e 준비 없는 수업의 대화 토막에서 물음 없는 선생님 말 뒤도 아이 차례다", () => {
    const c = core({
      segment: "talk",
      turns: [
        ...greeting(),
        said({ segment: "talk" }),
        chatTeacher("I like rice."),
      ],
    });
    expect(chatStepOf(c)).toEqual({ kind: "child" });
  });

  it("AC-27e 수업 첫 말 차례(인사 토막 · 선생님 행 없음)는 넘김이고 신호 start", () => {
    expect(chatStepOf(core())).toEqual({ kind: "advance", to: "talk" });
    expect(lessonAdvanceChatOf(core())).toEqual({
      ok: true,
      segment: "greeting",
      lead: "start",
    });
  });

  it("AC-27e 준비가 열린 수업은 돌아옴 차례 전까지 대화 토막의 할 일이 넘김(back)이고, 돌아옴 행(first_question) 뒤에는 기존 판정으로 간다", () => {
    const opened = core({
      segment: "talk",
      turns: greeting(),
      prepPlan: PLAN3,
      prepWords: PLAN3,
    });
    expect(chatStepOf(opened)).toEqual({ kind: "advance", to: "talk" });
    expect(lessonAdvanceChatOf(opened)).toEqual({
      ok: true,
      segment: "talk",
      lead: "back",
    });
    const back = core({
      ...opened,
      turns: [
        ...greeting(),
        chatTeacher("Welcome back! What did you eat?", "first_question"),
      ],
    });
    expect(chatStepOf(back)).toBeNull();
    expect(lessonAdvanceChatOf(back)).toEqual({ ok: false });
  });

  it("AC-27e 준비 없는 수업의 인사 끝은 신호 없이 대화 토막으로 · 준비를 열고 보인 낱말이 없으면 신호 없이", () => {
    expect(lessonAdvanceChatOf(core({ turns: greeting() }))).toEqual({
      ok: true,
      segment: "talk",
      lead: null,
    });
    expect(
      lessonAdvanceChatOf(
        core({ turns: greeting(), segment: "prep", prepPlan: PLAN3 }),
      ),
    ).toEqual({ ok: true, segment: "talk", lead: null });
    expect(
      lessonAdvanceChatOf(
        core({
          turns: greeting(),
          segment: "prep",
          prepPlan: PLAN3,
          prepWords: PLAN3,
        }),
      ),
    ).toEqual({ ok: true, segment: "talk", lead: "back" });
  });

  it("AC-27e 끊긴 아이 행 · 정리 토막에서는 갈래가 없다(기존 판정)", () => {
    expect(chatStepOf(core({ segment: "wrap_up" }))).toBeNull();
    expect(lessonAdvanceChatOf(core({ orphan: true }))).toEqual({ ok: false });
  });
});

// ── 이어 하기 끝 줄 신호 ─────────────────────────────────────────────

type Row = Parameters<typeof chatResumeSignalOf>[0]["liveRows"][number];

const rowOf = (over: Partial<Row>): Row =>
  ({
    id: "00000000-0000-4000-8000-000000000001",
    turnNo: 1,
    segment: "talk",
    speaker: "tori",
    text: null,
    inputMode: null,
    hintLevel: null,
    clientListen: null,
    sentUserMessage: null,
    toriRewrite: null,
    aiQuestion: null,
    move: null,
    chatJudge: null,
    stuckPhrase: null,
    ...over,
  }) as Row;

const chatMove = (chat: Partial<TalkChat> = {}) =>
  talkMoveOf({
    kind: "ai",
    chat: { level: {}, madeUp: [], facts: [], run: 0, ...chat },
  });

describe("AC-27f 이어 하기 끝 줄 신호(chatResumeSignalOf — S1 chatSignalOfRows 와 같은 판단)", () => {
  it("AC-27f 첫 말 실패 · 'AI 쉬는 중'의 카드 인사 첫 줄 행(S1 꼴: kind ai · move.chat · 기록 글 없음) 뒤의 신호", () => {
    const opening = rowOf({
      speaker: "tori",
      segment: "greeting",
      text: "How are you today?",
      toriRewrite: null,
      sentUserMessage:
        "(The chat starts now. It is Sunday evening.) Say hello.",
      move: chatMove(),
    });
    expect(
      chatResumeSignalOf({ liveRows: [opening], settings: LOW }, false),
    ).toEqual({
      quietSeconds: LOW.chat.quietSeconds,
      hint: true,
      alternatives: LOW.chat.alternatives,
    });
    // 쉬는 중이면 조용함 기다림이 없다(힌트 단추는 있음 — 저장된 단은 쉬는 중에도 낸다)
    expect(
      chatResumeSignalOf({ liveRows: [opening], settings: LOW }, true),
    ).toEqual({ hint: true, alternatives: LOW.chat.alternatives });
  });

  it("AC-27f 마무리 물음 행 · 짧은 준비 앞 행은 빈 신호", () => {
    const closing = rowOf({
      move: talkMoveOf({
        kind: "closing_slot",
        chat: { level: {}, madeUp: [], facts: [], run: 0 },
      }),
    });
    expect(
      chatResumeSignalOf({ liveRows: [closing], settings: LOW }, false),
    ).toEqual({});
    // 짧은 준비 앞 행은 지금 준비가 열릴 때(상태의 준비 계획이 비지 않음 — 배포 때 이미 준비 토막에 든 수업)만 빈 신호다(회화 수업 다듬기 B2 접점 라)
    const prepNext = rowOf({ move: chatMove({ facts: ["prep_next"] }) });
    expect(
      chatResumeSignalOf(
        { liveRows: [prepNext], settings: LOW, start: { prepPlan: PLAN3 } },
        false,
      ),
    ).toEqual({});
  });

  it("AC-29n 인사 끝 행에 prep_next 가 이미 나간 이야기 방식 수업을 다시 열면(상태의 준비 계획이 비었음 — prepOpens 거짓) 첫 아이 차례에 힌트 · 조용함 기다림이 실린다", () => {
    const prepNext = rowOf({
      segment: "greeting",
      move: chatMove({ facts: ["prep_next"] }),
    });
    const opened = {
      quietSeconds: LOW.chat.quietSeconds,
      hint: true,
      alternatives: LOW.chat.alternatives,
    };
    expect(
      chatResumeSignalOf(
        { liveRows: [prepNext], settings: LOW, start: { prepPlan: [] } },
        false,
      ),
    ).toEqual(opened);
    // 처음 스냅숏이 없는 상태도 준비가 열리지 않는 것으로 읽는다
    expect(
      chatResumeSignalOf({ liveRows: [prepNext], settings: LOW }, false),
    ).toEqual(opened);
    expect(
      chatResumeSignalOf(
        { liveRows: [prepNext], settings: LOW, start: null },
        false,
      ),
    ).toEqual(opened);
  });
});

// ── 준비 계획 거름(회화 수업 다듬기 B2 접점 다) ─────────────────────────────

describe("AC-29a 준비 계획 거름(chatPrepPlanOf — 서버 처음 열기 · 상태 읽기와 대본 도구가 같은 함수)", () => {
  it("AC-29a 이야기 방식 수업의 인사 토막은 짧은 준비 계획이 빈 목록이다", () => {
    expect(
      chatPrepPlanOf({ chat: true, segment: "greeting", prepPlan: PLAN3 }),
    ).toEqual([]);
  });

  it("AC-29n 이야기 방식 수업이 이미 준비 토막에 들었으면 계획을 그대로 둔다(지금 길대로 끝내고 돌아옴)", () => {
    expect(
      chatPrepPlanOf({ chat: true, segment: "prep", prepPlan: PLAN3 }),
    ).toEqual(PLAN3);
    expect(
      chatPrepPlanOf({ chat: true, segment: "talk", prepPlan: PLAN3 }),
    ).toEqual(PLAN3);
  });

  it("AC-29n 고침 1: 준비를 건너뛰고(보인 준비 낱말 없음) 대화 · 더 이야기하기 토막에 든 이야기 방식 수업은 계획이 빈 목록이고, 준비 토막에서 낱말을 보인 수업만 계획을 둔다", () => {
    for (const segment of ["talk", "more_talk"] as const) {
      expect(
        chatPrepPlanOf({ chat: true, segment, prepPlan: PLAN3, prepShown: [] }),
      ).toEqual([]);
      expect(
        chatPrepPlanOf({
          chat: true,
          segment,
          prepPlan: PLAN3,
          prepShown: PLAN3,
        }),
      ).toEqual(PLAN3);
    }
    // 준비 토막 안이면 아직 보인 낱말이 없어도 계획을 둔다(쪽지 낱말을 계획에서 읽음)
    expect(
      chatPrepPlanOf({
        chat: true,
        segment: "prep",
        prepPlan: PLAN3,
        prepShown: [],
      }),
    ).toEqual(PLAN3);
    // 기존 방식은 보인 낱말과 상관없이 그대로
    expect(
      chatPrepPlanOf({
        chat: false,
        segment: "talk",
        prepPlan: PLAN3,
        prepShown: [],
      }),
    ).toEqual(PLAN3);
  });

  it("AC-29n 고침 1: 배포 전 판의 인사 끝 행(prep_next)을 남긴 채 준비 없이 대화 토막으로 넘어간 수업을 다시 열면 첫 아이 차례 신호에 힌트 · 조용함 기다림이 실린다", () => {
    const prepNext = rowOf({
      segment: "greeting",
      move: chatMove({ facts: ["prep_next"] }),
    });
    const prepPlan = chatPrepPlanOf({
      chat: true,
      segment: "talk",
      prepPlan: PLAN3,
      prepShown: [],
    });
    expect(
      chatResumeSignalOf(
        { liveRows: [prepNext], settings: LOW, start: { prepPlan } },
        false,
      ),
    ).toEqual({
      quietSeconds: LOW.chat.quietSeconds,
      hint: true,
      alternatives: LOW.chat.alternatives,
    });
    // 준비 토막에서 낱말을 보이고 넘어와 돌아옴 차례가 아직 없으면 지금 길대로 빈 신호(화면은 돌아옴 넘김을 부름)
    const shown = chatPrepPlanOf({
      chat: true,
      segment: "talk",
      prepPlan: PLAN3,
      prepShown: PLAN3,
    });
    expect(
      chatResumeSignalOf(
        { liveRows: [prepNext], settings: LOW, start: { prepPlan: shown } },
        false,
      ),
    ).toEqual({});
  });

  it("AC-N36 기존 방식(app · claude) 수업의 계획은 토막과 상관없이 그대로이고, 돌려준 목록은 사본이다", () => {
    const greetingPlan = chatPrepPlanOf({
      chat: false,
      segment: "greeting",
      prepPlan: PLAN3,
    });
    expect(greetingPlan).toEqual(PLAN3);
    expect(greetingPlan).not.toBe(PLAN3);
    expect(
      chatPrepPlanOf({ chat: false, segment: "prep", prepPlan: PLAN3 }),
    ).toEqual(PLAN3);
  });

  it("AC-29n 계획을 비운 인사 토막의 이야기 방식 수업은 인사 끝에서 신호 없이 대화 토막으로 넘긴다(준비 없음 · 돌아옴 없음)", () => {
    const c = core({
      turns: greeting(),
      prepPlan: chatPrepPlanOf({
        chat: true,
        segment: "greeting",
        prepPlan: PLAN3,
      }),
    });
    expect(lessonAdvanceChatOf(c)).toEqual({
      ok: true,
      segment: "talk",
      lead: null,
    });
    const talking = core({ ...c, segment: "talk" });
    expect(chatStepOf(talking)).toEqual({ kind: "child" });
  });
});

// ── 판정 맥락(검토 rev-chat-s2 I-2) ───────────────────────────────────

describe("AC-27i 판정 맥락은 넘긴 단원 단어(단계 맥락의 값 — 턴 길과 같은 출처)로 만든다", () => {
  /** 장면 낱말이 읽는 카드 칸만(목표 표현 · 오늘 쓸 말 · 필수 · 더 이야기할 거리). */
  const sceneCard = {
    targetExpressions: ["I see the sky."],
    todayWords: [],
    required: [],
    more: [],
  } as unknown as Parameters<typeof chatJudgeContextOf>[0]["card"];
  const lesson = {
    lemmaOf: (w: string) => (w === "seas" ? "sea" : undefined),
    card: sceneCard,
    spec: { band: "1-3" as const },
    teacher: { nameEn: "Mina" },
  };

  it("AC-27i 단원 단어 · 장면 낱말은 인자의 단원 단어에서 오고, 선생님 이름은 시드 nameEn 이다(아이 이름 없음)", () => {
    const unitWords = ["see", "sky", "sea", "eat"];
    const ctx = chatJudgeContextOf(lesson, {
      unitWords,
      homophones: [["sea", "see"]],
    });
    expect(ctx.unitWords).toEqual(unitWords);
    expect([...ctx.sceneWords].sort()).toEqual(
      [...talkSceneWordsOf({ card: sceneCard, unitWords })].sort(),
    );
    expect(ctx.homophones).toEqual([["sea", "see"]]);
    expect(ctx.spec).toEqual({ band: "1-3" });
    expect(ctx.teacherName).toBe("Mina");
    expect(ctx.lemmaOf("seas")).toBe("sea");
    expect(
      chatJudgeContextOf(
        { ...lesson, teacher: null },
        { unitWords, homophones: [] },
      ).teacherName,
    ).toBeNull();
  });
});
