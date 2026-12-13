// 회화 선생님 말 수준과 잘못 들린 말(13절 C261) 묶음 B — 되받음 잡음과 아이 역 SM(spec FR-7 (가) · AC-7, 설계 '대본 묶음과 셈 도구'):
// 아이 역의 말에 바로 앞 선생님 말의 낱말이 있고 그 낱말이 짝 표에 있으면 짝으로 바꾼다(한 수업 처음 두 기회, 인식기 값은 확신 정도 0.7 · 후보 1).
// 짝 표가 앱 되받음 판단(nearHeardOf)의 규칙에 드는지는 exp-arch-echo-near.test.ts 가 본다. 실제 AI 호출은 하지 않는다(가짜 client).
import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import {
  CHILD_PERSONAS,
  childHasEchoNoise,
  childHasNoise,
  ECHO_NOISE_CHILDREN,
  EXTRA_SCENARIO_CHILDREN,
  scenarioTitleOf,
} from "../../scripts/exp/arch-arms";
import {
  ALL_CHILDREN,
  type ChildTurnLog,
  type LogLine,
  runLesson,
  setupOf,
  type TeacherTurnLog,
} from "../../scripts/exp/arch-compare";
import {
  ECHO_CONFIDENCE,
  ECHO_MAX_PER_LESSON,
  ECHO_SWAPS,
  echoNoiseOf,
} from "../../scripts/exp/arch-echo-noise";

describe("되받음 잡음 짝 표(AC-7)", () => {
  it("AC-30g 짝 표는 funny → Bunny · go → Kong · drink → Pink 를 반드시 담고 아이 낱말 짝(cat → hat · fish → dish · cake → lake · red → bed · run → fun)을 더한다", () => {
    const map = new Map(ECHO_SWAPS);
    expect(map.get("funny")).toBe("Bunny");
    expect(map.get("go")).toBe("Kong");
    expect(map.get("drink")).toBe("Pink");
    for (const [a, b] of [
      ["cat", "hat"],
      ["fish", "dish"],
      ["cake", "lake"],
      ["red", "bed"],
      ["run", "fun"],
    ] as const)
      expect(map.get(a)?.toLowerCase()).toBe(b);
  });

  it("AC-30g 한 수업 처음 두 기회 · 인식기 값 확신 정도 0.7(지금 문턱 0.5 로는 알림 없음 — 12-06 턴 16 과 같은 꼴). 후보 1(다른 후보 없음)은 가짜 실행 시험이 인식기 값으로 본다", () => {
    expect(ECHO_MAX_PER_LESSON).toBe(2);
    expect(ECHO_CONFIDENCE).toBe(0.7);
  });
});

describe("되받음 잡음 넣기(AC-7)", () => {
  it("AC-30g 바로 앞 선생님 말에 있는 짝 표 낱말만 바꾼다(아이 낱말이 대문자로 시작하면 대문자, 아니면 짝 표의 꼴 — 인식기가 고유 이름처럼 적는 Kong)", () => {
    expect(
      echoNoiseOf({
        says: "Funny.",
        prevTeacherSay: "Was it funny or scary?",
        injectedBefore: 0,
      }),
    ).toEqual({ heard: "Bunny.", from: "Funny", to: "Bunny" });
    expect(
      echoNoiseOf({
        says: "I go.",
        prevTeacherSay: "Where do you go on Sunday?",
        injectedBefore: 1,
      }),
    ).toEqual({ heard: "I Kong.", from: "go", to: "Kong" });
    expect(
      echoNoiseOf({
        says: "Cat.",
        prevTeacherSay: "A cat or a dog?",
        injectedBefore: 0,
      }),
    ).toEqual({ heard: "Hat.", from: "Cat", to: "Hat" });
  });

  it("AC-30g 짝 표 낱말이라도 바로 앞 선생님 말에 없으면 바꾸지 않는다(되받음이 아님)", () => {
    expect(
      echoNoiseOf({
        says: "Funny.",
        prevTeacherSay: "Did you like it?",
        injectedBefore: 0,
      }),
    ).toBeNull();
  });

  it("AC-30g 선생님 말에만 있고 아이 말에 없으면 바꾸지 않는다", () => {
    expect(
      echoNoiseOf({
        says: "Yes.",
        prevTeacherSay: "Was it funny?",
        injectedBefore: 0,
      }),
    ).toBeNull();
  });

  it("AC-30g 셋째 기회부터는 넣지 않는다", () => {
    expect(
      echoNoiseOf({
        says: "Funny.",
        prevTeacherSay: "Was it funny?",
        injectedBefore: 2,
      }),
    ).toBeNull();
  });

  it("AC-30g 낱말 일부만 같은 것(funnyman · going)은 바꾸지 않는다(온 낱말 일치)", () => {
    expect(
      echoNoiseOf({
        says: "Going.",
        prevTeacherSay: "Are you going?",
        injectedBefore: 0,
      }),
    ).toBeNull();
  });
});

describe("아이 역 SM(3단계 · 되받음 잡음만)", () => {
  it("AC-30g SM 은 더한 아이 역이고 --children 로 고를 수 있으며, 되받음 잡음만 받고 지금 잡음 일정(NOISE_CHILDREN)에는 들지 않는다", () => {
    expect(EXTRA_SCENARIO_CHILDREN).toContain("SM");
    expect(ALL_CHILDREN).toContain("SM");
    expect(ECHO_NOISE_CHILDREN).toEqual(["SM"]);
    expect(childHasEchoNoise("SM")).toBe(true);
    expect(childHasEchoNoise("SG")).toBe(false);
    expect(childHasNoise("SM")).toBe(false);
    expect(scenarioTitleOf("SM")).toBe(
      "한두 낱말로 답하고 잘못 들림을 바로잡는 아이",
    );
  });

  it("AC-30g SM 글: 한두 낱말 · 선생님이 준 고르기 낱말로 자주 답함 · 하지 않은 말을 받으면 'No, <내 낱말>' 로 짧게 바로잡음", () => {
    const text = CHILD_PERSONAS.SM;
    expect(text).toContain("one or two words");
    expect(text).toContain("choice");
    expect(text).toContain('"No, ');
  });

  it("검토 I-3 SM 글의 예시는 짝 표 낱말(양쪽)과 선생님 안내문 예시(funny · bunny · a cat or a dog · cartoon)에 겹치지 않는다(잡음 기회가 안내문 예시 장면으로 몰리지 않게)", () => {
    const words = new Set(
      (CHILD_PERSONAS.SM.match(/[A-Za-z]+/g) ?? []).map((w) => w.toLowerCase()),
    );
    for (const [a, b] of ECHO_SWAPS) {
      expect(words.has(a.toLowerCase())).toBe(false);
      expect(words.has(b.toLowerCase())).toBe(false);
    }
    for (const w of ["funny", "bunny", "cartoon", "cat", "dog"])
      expect(words.has(w)).toBe(false);
    expect(CHILD_PERSONAS.SM.toLowerCase()).not.toContain("a cat or a dog");
  });
});

// ── 가짜 실행: SM 수업에 되받음 잡음이 들어가고 턴 요청의 인식기 정보가 0.7 · 다른 후보 없음이다 ──────────

const CHILD_ROLE_MARK = "You are role-playing a Korean elementary school child";

type FakeBody = {
  model?: string;
  system?: unknown;
  messages?: { role: string; content: string }[];
  output_config?: unknown;
};

function chatClient(says: readonly string[], teacher: readonly string[]) {
  let childAt = 0;
  let dialogAt = 0;
  const requests: FakeBody[] = [];
  const route = (body: FakeBody) => {
    if (String(body.system).includes(CHILD_ROLE_MARK)) {
      const s = says[Math.min(childAt, says.length - 1)] ?? "Yes.";
      childAt++;
      return JSON.stringify({
        action: "speak",
        says: s,
        kind: "answer",
        why: "시험",
        wrap_choice: "more",
      });
    }
    const schema = JSON.stringify(body.output_config ?? {});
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
  };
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
  return { client: client as unknown as Anthropic, requests };
}

const childrenOf = (lines: readonly LogLine[]) =>
  lines.filter((l): l is ChildTurnLog => l.type === "child_turn");

describe("가짜 실행 — SM 수업의 되받음 잡음(AC-7)", () => {
  const lesson1 = setupOf(process.cwd(), { card: "lesson1" });

  it("AC-30g 바로 앞 선생님 말의 짝 표 낱말을 아이가 말한 처음 두 차례만 바꾸고, 인식기 정보는 확신 정도 0.7 · 다른 후보 없음이며 잡음 표지(echo)가 남는다", async () => {
    // 선생님은 늘 같은 고르기를 묻는다(짧은 준비 · 돌아옴 차례가 끼어도 바로 앞 선생님 말에 두 낱말이 든다)
    const { client } = chatClient(
      ["Funny.", "Yes.", "Fish.", "Funny."],
      ["Funny or fish?"],
    );
    const run = await runLesson(lesson1, client, "CHAT", "SM", 1, 4, 1, {
      silentInput: "quiet",
    });
    expect(run.error).toBeNull();
    const children = childrenOf(run.lines);
    const echoed = children.filter((c) => c.echo === true);
    expect(echoed.map((c) => c.childTurn)).toEqual([1, 3]);
    expect(echoed.map((c) => c.heard)).toEqual(["Bunny.", "Dish."]);
    expect(echoed.map((c) => c.noise)).toEqual([
      { heard: "Bunny.", how: "swap", from: "Funny", to: "Bunny" },
      { heard: "Dish.", how: "swap", from: "Fish", to: "Dish" },
    ]);
    for (const c of echoed)
      expect(c.chat?.recognizer).toEqual({ confidence: ECHO_CONFIDENCE });
    // 검토 I-2: 앱이 낸 알림 갈래가 대본 기록의 선생님 차례에 실린다 — 잡음 차례에 답한 차례는 near, 잡음 없는 차례는 null
    const notes = run.lines
      .filter(
        (l): l is TeacherTurnLog =>
          l.type === "teacher_turn" && l.chat?.entry === "child",
      )
      .map((t) => [t.childTurn, t.chat?.note]);
    expect(notes).toEqual([
      [1, "near"],
      [2, null],
      [3, "near"],
      [4, null],
    ]);
    // 셋째 기회(아이 차례 4 'Funny.')부터는 들린 그대로다
    expect(children[3]?.heard).toBe("Funny.");
    expect(children[3]?.echo).toBeUndefined();
    expect(children[3]?.chat?.recognizer).toBeNull();
  });

  it("AC-30g SM 이 아닌 아이 역에는 되받음 잡음을 넣지 않는다", async () => {
    const { client } = chatClient(["Funny."], ["Funny or scary?", "Nice!"]);
    const run = await runLesson(lesson1, client, "CHAT", "SG", 1, 1, 1);
    const [child] = childrenOf(run.lines);
    expect(child?.heard).toBe("Funny.");
    expect(child?.echo).toBeUndefined();
  });
});
