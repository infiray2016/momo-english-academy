// 회화 6단계 단원 1 '분실물 센터'를 이야기 방식으로 여는 재료(13절 C346 · C349): 1 ~ 5단계 안내문이 고치기 전과 글자까지 같은 것(고정 파일),
// 6단계 안내문에서만 다른 네 곳(첫 줄의 아이 수준 · 단계 문단 · 말하는 범위 · 낱말 수), 설정 talk.chat_turn_words.6 과 그 행이 없을 때의
// 4-6 값, 기록용 문장 수 자, 6-1 을 여는 판단 · 단계 규격 · 단원 목표 · 카드. 실제 AI 를 부르지 않는다.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CallSettingError } from "@/core/ai/calls/common";
import {
  CHAT_LANGUAGE_TEMPLATE,
  CHAT_LEVEL_PARAGRAPHS,
  CHAT_QUESTION_MAX,
  CHAT_SENTENCE_MAX,
  chatSentenceMaxOf,
  type TalkChatInput,
  talkChatLanguageOf,
  talkChatTopicOf,
  talkChatTurnSpec,
} from "@/core/ai/calls/talk-chat";
import { talkLeadTextOf } from "@/core/ai/calls/talk-lead";
import { chatHintTiersOf } from "@/core/conversation/chat-hints";
import { lessonStartModeOf } from "@/core/conversation/chat-start";
import type { LessonHintSpec } from "@/core/conversation/hints";
import {
  isChatSession,
  isLeadSession,
  leadModeStartField,
} from "@/core/conversation/lead-mode";
import {
  TALK_CHAT_KEYS,
  TALK_CHAT_OPTIONAL_KEYS,
  talkLessonSettingsFrom,
} from "@/core/conversation/lesson-turns";
import { TalkLessonSchema } from "@/core/seed/schema/lesson";
import { chatMaterialOf } from "@/core/teacher/roster";
import { rosterOf } from "@/server/teacher";
import { testSettingValues } from "../fixtures/settings";

const ROOT = join(__dirname, "../..");
const read = (path: string) => readFileSync(join(ROOT, path), "utf8");
const readJson = (path: string) => JSON.parse(read(path));

const KEY_6 = "talk.chat_turn_words.6";
const KEY_46 = "talk.chat_turn_words.4-6";

/** 13절 C349 의 글(작업 장부 2026-12-28-회화-6단계 draft/level-voice.md 1 · 2 · 3 · 5절 그대로). */
const LEARNER = "who is just beginning English";
const LEARNER_6 = "who has been learning English for a few years";
const LEVEL_6 =
  'Where this child is in English: a few years in, no longer a beginner. By ear they can follow a short story, more than they could tell themselves. In their own speech one sentence comes easily, and a second one or a reason is a new stretch; they can ask you things too. So trade little stories: tell a bit of yours, and when they tell you something, be curious about what makes it a story ("Then what happened?", "Why did she laugh?") more than about facts like its color or size. When you do ask, an open question suits them better than two answers to pick from. But when only a word or two comes back, keep your next turn small and plain: one little thing of your own, easy to laugh at or to say yes to. Let them hear real sentences: say what you think and why, and join ideas with because, when, so and but. They may wonder about you as well, so sometimes tell only half of something interesting. If the talk runs dry, you can ask if they would like to play out the unit\'s scene together, each of you someone in it; a story the child is telling comes first. A short answer is still a good answer; never press for a longer one.';
const LANGUAGE_6 =
  'The child is listening, not reading, and can follow easy everyday English at the pace of a story. Keep every turn short enough to take in by ear: about {TURN_WORDS} words in all, in one to three short sentences ("Oh, a cartoon!" counts as one), and about half that after a one-word answer or a quiet turn. When the child says a lot, still answer short. At most one question or request in a turn, so a guess or a choice goes inside it, not after it ("Did you leave it on the bus?", not "What happened? Did you leave it?"). Use everyday words, and let a sentence carry two ideas when that is how you would say it to a friend ("I like rainy days because the rain sounds like drums."). Past, future and "would" are fine. The child also sees a Korean translation on screen.';
const TOPIC_6_1 =
  "things people lose and find, and the lost and found desk where they ask about them";

const values: Record<string, unknown> = testSettingValues();
const without = (key: string): Record<string, unknown> =>
  Object.fromEntries(Object.entries(values).filter(([k]) => k !== key));

type UnitSpecRow = {
  area: string;
  level: number;
  unit: number;
  words: string[];
  goals?: { id: string }[];
};
const UNIT_SPECS = readJson("seed/unit-specs.json").unitSpecs as UnitSpecRow[];
const unitOf = (level: number): UnitSpecRow => {
  const row = UNIT_SPECS.find(
    (u) => u.area === "talk" && u.level === level && u.unit === 1,
  );
  if (!row) throw new Error(`시드에 회화 ${level}단계 단원 1 규격이 없다`);
  return row;
};
const roster = rosterOf();

/** 고정 파일을 뜬 때와 같은 입력(4단계는 4-1, 다른 단계는 3-1 의 단원 단어 · 주제). */
function inputOf(
  key: string,
  level: number,
  over: Partial<TalkChatInput> = {},
): TalkChatInput {
  const teacher = roster.find((t) => t.key === key);
  const material = teacher ? chatMaterialOf(teacher) : null;
  if (!teacher || !material) throw new Error(`${key} 의 재료가 없다`);
  return {
    level,
    unitWords: unitOf(level === 4 ? 4 : 3).words,
    teacher: {
      nameEn: teacher.nameEn,
      chatPersonaEn: material.personaEn,
      chatFavoritesEn: material.favoritesEn,
    },
    topicEn: level === 4 ? "friends and what people do" : "weekends and nature",
    history: [],
    message: {
      facts: [],
      input: {
        kind: "start",
        clock: { weekday: "Friday", dayPart: "afternoon" },
        met: 0,
      },
    },
    ...over,
  };
}
const systemOf = (input: TalkChatInput, from = values): string =>
  talkChatTurnSpec.system(input, talkChatTurnSpec.rulesOf(from, input));
const fixture = (level: number, key: string) =>
  read(`tests/fixtures/talk-chat-system-levels/level-${level}-${key}.txt`);

describe("1 ~ 5단계의 안내문은 그대로다(13절 C349 (가))", () => {
  for (const key of ["mina", "leo"])
    for (const level of [1, 2, 3, 4, 5])
      it(`AC-27b C349 ${level}단계(${key}) 안내문이 6단계를 더하기 전에 떠 둔 고정 파일과 글자까지 같다`, () => {
        const before = fixture(level, key);
        expect(before).toContain(LEARNER);
        expect(systemOf(inputOf(key, level))).toBe(before);
        // 6단계 설정 행이 있든 없든 다른 단계의 글은 달라지지 않는다
        expect(systemOf(inputOf(key, level), without(KEY_6))).toBe(before);
      });
});

describe("6단계 안내문(13절 C349)", () => {
  it("AC-27b C349 6단계는 5단계 글에서 네 곳(첫 줄의 아이 수준 · 단계 문단 · 말하는 범위 · 낱말 수)만 다르다", () => {
    for (const key of ["mina", "leo"]) {
      const five = fixture(5, key);
      const scopeAt = five.indexOf("How you speak: ");
      const safetyAt = five.indexOf("\n\nSafety: ");
      expect(scopeAt).toBeGreaterThan(0);
      expect(safetyAt).toBeGreaterThan(scopeAt);
      const expected = `${five.slice(0, scopeAt).replace(LEARNER, LEARNER_6)}${LEVEL_6}\n\nHow you speak: ${LANGUAGE_6.replace("{TURN_WORDS}", "18")}${five.slice(safetyAt)}`;
      const system = systemOf(inputOf(key, 6));
      expect(system).toBe(expected);
      expect(system).not.toContain("just beginning English");
      expect(system).toContain("about 18 words in all, in one to three short");
      // 채우지 않은 자리도 남는 빈 줄도 없다(이름 자리 {NAME} 은 남긴다)
      expect(system.match(/\{[A-Z_]+\}/g)).toEqual(["{NAME}", "{NAME}"]);
      expect(system).not.toContain("\n\n\n");
    }
  });

  it("AC-27b C349 6단계의 단계 문단과 말하는 범위는 정한 글 그대로이고, 말하는 범위의 글은 단계를 넘기지 않으면 앞의 글이다", () => {
    expect(CHAT_LEVEL_PARAGRAPHS[6]).toBe(LEVEL_6);
    expect(talkChatLanguageOf(18, 6)).toBe(
      LANGUAGE_6.replace("{TURN_WORDS}", "18"),
    );
    for (const level of [undefined, 1, 2, 3, 4, 5])
      expect(talkChatLanguageOf(8, level)).toBe(
        CHAT_LANGUAGE_TEMPLATE.replace("{TURN_WORDS}", "8"),
      );
    expect(() => talkChatLanguageOf(0, 6)).toThrow(RangeError);
  });

  it("AC-27d C349 기록용 문장 수 자는 6단계만 3 이고 나머지는 2 이며, 두 수 모두 그 단계의 글과 같다. 물음 수 자는 1 그대로다", () => {
    for (const level of [1, 2, 3, 4, 5])
      expect(chatSentenceMaxOf(level), `${level}단계`).toBe(CHAT_SENTENCE_MAX);
    expect(CHAT_SENTENCE_MAX).toBe(2);
    expect(talkChatLanguageOf(8, 5)).toContain("in one or two sentences");
    expect(chatSentenceMaxOf(6)).toBe(3);
    expect(talkChatLanguageOf(18, 6)).toContain("in one to three short");
    expect(CHAT_QUESTION_MAX).toBe(1);
    expect(talkChatLanguageOf(18, 6)).toContain("At most one question");
  });
});

describe("설정 talk.chat_turn_words.6(13절 C349 (나))", () => {
  it("AC-27b C349 6단계는 자기 행을 읽고, 그 행이 없으면 4-6 의 값을 읽는다. 다른 단계는 그 행을 읽지 않는다", () => {
    expect(values[KEY_6]).toBe(18);
    const turnWords = (level: number, from: Record<string, unknown>) =>
      talkChatTurnSpec.rulesOf(from, inputOf("mina", level)).turnWords;
    expect(turnWords(6, values)).toBe(18);
    expect(turnWords(6, without(KEY_6))).toBe(values[KEY_46]);
    expect(turnWords(5, values)).toBe(values[KEY_46]);
    // 4-6 행이 없어도 6단계는 자기 행으로 돌고, 둘 다 없으면 오류다
    expect(turnWords(6, without(KEY_46))).toBe(18);
    expect(() => turnWords(6, { [TALK_CHAT_KEYS.turnWords]: 8 })).toThrow(
      CallSettingError,
    );
  });

  it("AC-27b C349 6단계 행이 있는데 꼴이 틀리면 4-6 의 값으로 넘어가지 않고 오류다", () => {
    for (const bad of ["18", 0, -1, 1.5, null])
      expect(
        () =>
          talkChatTurnSpec.rulesOf(
            { ...values, [KEY_6]: bad },
            inputOf("mina", 6),
          ),
        JSON.stringify(bad),
      ).toThrow(CallSettingError);
  });

  it("AC-27a C349 수업 설정도 같은 규칙으로 읽는다: 행이 없으면 4-6 의 값, 꼴이 틀리면 던진다. 없어도 되는 키는 이 하나다", () => {
    const chatOf = (from: Record<string, unknown>) =>
      talkLessonSettingsFrom((k) => from[k], "4-6").chat;
    expect(TALK_CHAT_KEYS.turnWords6).toBe(KEY_6);
    expect([...TALK_CHAT_OPTIONAL_KEYS]).toEqual([KEY_6]);
    expect(chatOf(values).turnWords6).toBe(18);
    expect(chatOf(without(KEY_6)).turnWords6).toBe(values[KEY_46]);
    for (const bad of ["18", 0, 1.5, null])
      expect(() => chatOf({ ...values, [KEY_6]: bad })).toThrow(
        /talk\.chat_turn_words\.6/,
      );
  });

  it("AC-27b C349 행이 없어도 되는 것은 호출 규격에서도 6단계 키뿐이다", () => {
    const optional = Object.entries(talkChatTurnSpec.settingSchemas)
      .filter(([, schema]) => schema.safeParse(undefined).success)
      .map(([key]) => key);
    expect(optional).toEqual([KEY_6]);
  });
});

describe("수업의 판과 단계 규격의 판(검토 task8 C1)", () => {
  it("시드의 모든 수업은 판(revision)이 그 영역 · 단계 규격의 판 이상이다 — 낮으면 세션이 시작 판 이하의 규격을 찾지 못해 수업이 열리지 않는다", () => {
    const specs = readJson("seed/level-specs.json").levelSpecs as {
      area: string;
      level: number;
      revision: number;
    }[];
    const files = readdirSync(join(ROOT, "seed/lessons"), { recursive: true })
      .map(String)
      .filter((path) => /^[a-z]+\/\d+\/\d+\.json$/.test(path));
    expect(files).toContain("talk/6/1.json");
    const low: string[] = [];
    let seen = 0;
    for (const path of files) {
      const file = readJson(`seed/lessons/${path}`) as {
        area: string;
        level: number;
        lessons: { kind: string; lessonNo: number; revision: number }[];
      };
      const spec = specs.find(
        (s) => s.area === file.area && s.level === file.level,
      );
      if (!spec) throw new Error(`${path} 의 단계 규격이 없다`);
      for (const lesson of file.lessons) {
        seen += 1;
        // 부정으로 견주어 판이 빠진 수업도 걸리게 한다
        if (!(lesson.revision >= spec.revision))
          low.push(
            `${path} ${lesson.kind} ${lesson.lessonNo}: ${lesson.revision} < ${spec.revision}`,
          );
      }
    }
    expect(seen).toBeGreaterThan(0);
    expect(low).toEqual([]);
  });
});

describe("회화 6단계 단원 1 을 여는 재료(13절 C346)", () => {
  it("AC-27a C346 설정 chat 이면 시드 선생님 모두 6단계 단원 1 을 이야기 방식으로 열고, 6단계의 다른 단원은 기존 방식이다", () => {
    for (const teacher of roster) {
      const modes = [1, 2, 3, 4, 5].map((unit) =>
        lessonStartModeOf({ mode: "chat", level: 6, unit, teacher }),
      );
      expect(modes, teacher.key).toEqual(["chat", "app", "app", "app", "app"]);
      const start = leadModeStartField("chat");
      expect(isChatSession({ start, level: 6 })).toBe(true);
      expect(isLeadSession({ start, level: 6 })).toBe(false);
      for (const mode of ["app", "claude"] as const)
        expect(lessonStartModeOf({ mode, level: 6, unit: 1, teacher })).toBe(
          "app",
        );
    }
    expect(talkLeadTextOf(6, 1)).toBeNull();
  });

  it("AC-27b C346 6-1 의 안내문은 정한 주제와 단원 규격의 낱말 서른으로 조립된다", () => {
    expect(talkChatTopicOf(6, 1)).toBe(TOPIC_6_1);
    const words = unitOf(6).words;
    expect(words).toHaveLength(30);
    const system = systemOf(
      inputOf("mina", 6, { unitWords: words, topicEn: TOPIC_6_1 }),
    );
    expect(system).toContain(
      `this unit is about ${TOPIC_6_1} (words such as ${words.join(", ")}).`,
    );
  });

  it("AC-27g C346 (마) 6단계 규격은 한국어 뜻을 보이고 힌트 단이 뜻 → 영어 틀 → 영어 문장이다", () => {
    const spec = (
      readJson("seed/level-specs.json").levelSpecs as (LessonHintSpec & {
        area: string;
        level: number;
        koMeaning: boolean;
      })[]
    ).find((s) => s.area === "talk" && s.level === 6);
    if (!spec) throw new Error("시드에 회화 6단계 규격이 없다");
    expect(spec.koMeaning).toBe(true);
    expect(spec.hintTiers).toEqual(["ko", "frame", "sentence"]);
    const tiers = chatHintTiersOf({
      output: {
        hint_ko: "내 모자는 갈색이었어.",
        hint_en: "My hat was brown.",
        explain_ko: "",
      },
      spec,
      unitWords: unitOf(6).words,
      lemmaOf: (s: string) => s.toLowerCase(),
    });
    expect(tiers.map((t) => t.kind)).toEqual(["ko", "frame", "sentence"]);
  });

  it("C346 (나) 6-1 은 배정 수업 두 장과 다지기 한 장이고, 첫 장의 새 낱말은 단원 규격의 앞 넷이며 카드의 목표는 단원 목표 셋이다", () => {
    const file = readJson("seed/lessons/talk/6/1.json") as {
      area: string;
      level: number;
      unit: number;
      lessons: {
        kind: string;
        newWords: string[];
        card: { goals: string[] };
      }[];
    };
    expect([file.area, file.level, file.unit]).toEqual(["talk", 6, 1]);
    expect(file.lessons.map((l) => l.kind)).toEqual([
      "assigned",
      "assigned",
      "reinforce",
    ]);
    const [lesson] = file.lessons;
    expect(lesson?.newWords).toEqual(unitOf(6).words.slice(0, 4));
    expect(unitOf(6).goals?.map((g) => g.id)).toEqual([
      "talk-6-1-1",
      "talk-6-1-2",
      "talk-6-1-3",
    ]);
    expect(lesson?.card.goals).toEqual(unitOf(6).goals?.map((g) => g.id));
    expect(TalkLessonSchema.safeParse(lesson).success).toBe(true);
  });
});
