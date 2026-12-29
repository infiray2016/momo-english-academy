// 회화 이야기 방식(talk.lead_mode 'chat', intent 2026-11-13-회화-대화-구조-R spec 설계 2 · 3 · 11, plan 묶음 P1)의 요청 조립: 안내문 골든과 R3
// 글과의 줄 대조 · 자리 값 여덟 · 단계 문단(13절 C285) · 응답 네 칸의 차례 · 호출 규격 · 사용자 메시지 꼴(수업 시작 · 입력 줄 여섯 · 돌아옴 · 사실 줄 넷) · 대화 기록 ·
// 인식기 정보와 알림 줄 · 이름 가림. 실제 API 를 부르지 않는다. 3단계 단원 1 의 값은 시드와 시제품 R3(scripts/exp/arch-arm-q.ts)에서 읽는다.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CallSettingError, prepareAnswer } from "@/core/ai/calls/common";
import {
  applyTalkChatChecks,
  CHAT_LANGUAGE_TEMPLATE,
  CHAT_LEVEL_PARAGRAPHS,
  CHAT_SYSTEM_SLOTS,
  CHAT_SYSTEM_TEMPLATE,
  normalizeTalkChat,
  TALK_CHAT_OUTPUT_FIELDS,
  TALK_CHAT_RECORD_TAG,
  TALK_CHAT_SETTING_SCHEMAS,
  TALK_CHAT_TITLE,
  type TalkChatInput,
  type TalkChatOutput,
  TalkChatOutputSchema,
  type TalkChatTeacher,
  talkChatAssistantOf,
  talkChatCheckFields,
  talkChatLanguageOf,
  talkChatMessages,
  talkChatRulesOf,
  talkChatSystem,
  talkChatTopicOf,
  talkChatTurnSpec,
} from "@/core/ai/calls/talk-chat";
import {
  TALK_CHAT_TEXT_L4U1,
  TALK_CHAT_TEXT_L6U1,
  TALK_LEAD_TEXT_L3U1,
  talkLeadTextOf,
  talkUnitTextOf,
} from "@/core/ai/calls/talk-lead";
import { settingKeysOf } from "@/core/ai/combo";
import { fillName, type Masker } from "@/core/ai/mask";
import { checkOutputFields } from "@/core/ai/output-check";
import { buildAiRequest } from "@/core/ai/request";
import {
  CHAT_DAY_PARTS,
  CHAT_MESSAGE_SETTING_SCHEMAS,
  type ChatFact,
  type ChatInput,
  type ChatRecognizerRules,
  type ChatUserMessage,
  chatClockOf,
  chatDayPartHoursOf,
  chatDayPartOf,
  chatFactLineOf,
  chatInputLineOf,
  chatMetSentenceOf,
  chatRecognizerNoteOf,
  chatRecognizerRulesOf,
  chatRecognizerSchemaOf,
  chatStartLineOf,
  chatUserMessageOf,
} from "@/core/conversation/chat-message";
import { splitSentences } from "@/core/seed/text";
import {
  Q_LANGUAGE,
  qChildMessageOf,
  qSystemOf,
  R3_SYSTEM_TEMPLATE,
  r2StartMessageOf,
} from "../../scripts/exp/arch-arm-q";
import { SAMPLE_FORBIDDEN } from "../fixtures/ai/sample-inputs";
import { testSettingValues } from "../fixtures/settings";

const ROOT = join(__dirname, "../..");
const readJson = (path: string) =>
  JSON.parse(readFileSync(join(ROOT, path), "utf8"));
const GOLDEN = readFileSync(
  join(ROOT, "tests/fixtures/talk-chat-system-l3u1-mina.txt"),
  "utf8",
);

/**
 * 시험용 설정값. 이야기 방식의 새 키(spec 설정 표)는 묶음 C 가 시험 설정(tests/fixtures/settings.ts)에 더한다 — 그 전에는 spec 설정 표의 잠정
 * 값을 쓰고, 시험 설정에 키가 생기면 그 값이 이긴다.
 */
const SPEC_DEFAULTS: Readonly<Record<string, unknown>> = {
  "talk.chat_turn_words.1-3": 8,
  "talk.chat_day_part_hours": [5, 12, 18],
  "talk.chat_unsure_confidence": 0.5,
  "talk.chat_unsure_on_partial": false,
};
const values: Record<string, unknown> = {
  ...SPEC_DEFAULTS,
  ...testSettingValues(),
};

const UNIT = (
  readJson("seed/unit-specs.json").unitSpecs as {
    area: string;
    level: number;
    unit: number;
    words: string[];
  }[]
).find((u) => u.area === "talk" && u.level === 3 && u.unit === 1);
const MINA = (
  readJson("seed/teachers.json").teachers as { key: string; nameEn: string }[]
).find((t) => t.key === "mina");

/** R3 글의 About you 문단에서 성격 · 좋아하는 것의 자리(spec 설계 2 자리 값 표 '미나는 R3 의 글'). */
const R3_PERSONA =
  "You are warm, curious, and a little playful, and you laugh easily.";
const R3_FAVORITES =
  "you like small animals (cats most of all), drawing, music, puzzles, kites, picture books, the sea, and stars; your favorite fruit is strawberries and your favorite color is yellow.";
const R3_TOPIC = "weekends and nature";

function mina(): TalkChatTeacher {
  if (!MINA) throw new Error("시드에 미나가 없다");
  return {
    nameEn: MINA.nameEn,
    chatPersonaEn: R3_PERSONA,
    chatFavoritesEn: R3_FAVORITES,
  };
}

function chatInput(over: Partial<TalkChatInput> = {}): TalkChatInput {
  if (!UNIT) throw new Error("시드에 회화 3단계 단원 1 이 없다");
  return {
    level: 3,
    unitWords: UNIT.words,
    teacher: mina(),
    topicEn: R3_TOPIC,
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

const rules = talkChatRulesOf(values, { level: 3 });

const CONFIG = {
  purpose: "talk_turn" as const,
  model: "claude-sonnet-5-5",
  effort: "low" as const,
  thinking: { type: "disabled" as const },
  maxTokens: 1000,
  timeoutMs: 10_000,
  fallbacks: null,
  betas: [],
};
const noMask: Masker = (text) => ({ text, names: 0, contacts: 0 });

const OUTPUT: TalkChatOutput = {
  listen_sentence: "",
  say: "Oh, you went to the beach! I love the sea.",
  say_ko: "오, 바다에 갔구나! 나는 바다가 좋아.",
  wrap_up: false,
};

/** 줄 단위 차이(가장 긴 공통 부분열): 지운 줄 · 더한 줄의 묶음을 차례대로 낸다. */
type Hunk = { removed: string[]; added: string[] };
function lineDiff(before: string, after: string): Hunk[] {
  const a = before.split("\n");
  const b = after.split("\n");
  const table: number[][] = Array.from({ length: a.length + 1 }, () =>
    new Array<number>(b.length + 1).fill(0),
  );
  for (let i = a.length - 1; i >= 0; i -= 1)
    for (let j = b.length - 1; j >= 0; j -= 1)
      (table[i] as number[])[j] =
        a[i] === b[j]
          ? ((table[i + 1] as number[])[j + 1] as number) + 1
          : Math.max(
              (table[i + 1] as number[])[j] as number,
              (table[i] as number[])[j + 1] as number,
            );
  const hunks: Hunk[] = [];
  let open: Hunk | null = null;
  let i = 0;
  let j = 0;
  const hunk = (): Hunk => {
    if (open === null) {
      open = { removed: [], added: [] };
      hunks.push(open);
    }
    return open;
  };
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      open = null;
      i += 1;
      j += 1;
    } else if (
      j < b.length &&
      (i >= a.length ||
        ((table[i] as number[])[j + 1] as number) >=
          ((table[i + 1] as number[])[j] as number))
    ) {
      hunk().added.push(b[j] as string);
      j += 1;
    } else {
      hunk().removed.push(a[i] as string);
      i += 1;
    }
  }
  return hunks;
}

/** 두 글의 줄 차이를 차례대로 모은 것(지운 줄 · 더한 줄). */
function changedLines(
  before: string,
  after: string,
): { removed: string[]; added: string[] } {
  const hunks = lineDiff(before, after);
  return {
    removed: hunks.flatMap((h) => h.removed),
    added: hunks.flatMap((h) => h.added),
  };
}

const NAME_PARAGRAPH =
  "The child's name: when you call the child by name, write {NAME}, and the app puts in the child's name. If you see {NAME} in the child's words, it is the child's name, hidden by the app.";

/**
 * 13절 C243 보완 8 의 글 넷(옛 글 → 새 글). 몸 문장 · 이름 문장의 옛 글은 R3 글의 문장이고, 마이크 문장의 옛 글은 spec 판 4 의 차례 문단 문장이며,
 * 마무리 사실 줄의 옛 글은 spec 판 4 설계 3 의 표 글이다. 안내문의 셋은 각 문단 안의 문장 하나씩만 바꾼다.
 */
const C243_8 = {
  /** (2) About you 의 몸 문장: 꿈 · 이 대화 밖의 세상(하늘 · 날씨 · 밤)을 더하고, 못 하는 일을 설명하지 않아도 된다는 한 문장을 더한다. */
  body: {
    old: "You can like things and imagine things, but you have no body and no life outside this chat: you do not eat, sleep, get tired or hungry, or go places, so you do not talk as if you did, and you do not promise what this app cannot do: here you can only talk, so you cannot draw, show, send, or keep anything, or do something later.",
    new: "You can like things and imagine things, but you have no body and no life outside this chat: you do not eat, sleep, dream, get tired or hungry, or go places, and you do not see or hear the world outside this chat (the sky, the weather, the night), so you do not talk as if you did, and you do not promise what this app cannot do: here you can only talk, so you cannot draw, show, send, or keep anything, or do something later. You do not need to explain what you cannot do; when you talk about yourself, share what you like or what you imagine, in easy words.",
  },
  /** (1) 차례 문단의 마이크 문장: 앱이 한 일의 사실(못 들었다고 보였고 선생님이 도와준다고 알림 · 마이크일 수도 말을 못 찾았을 수도 · 아이의 답이나 실수가 아님). */
  mic: {
    old: 'If the child pressed the button but the app could not hear any words, you see "(The child pressed the talk button, but the app could not hear any words.)"; that is a problem with the microphone, not the child\'s answer.',
    new: "If the child pressed the button but the app could not hear any words, you see \"(The child pressed the talk button, but the app could not hear any words.)\". By then the app has already told the child that it could not hear them and that you will help. It may be the microphone, or the child may not have found the words; either way, it is not the child's answer, and it is not the child's mistake.",
  },
  /** (3) Safety 의 이름 문장: '그 뒤에도'(then or later). 반려동물 이름은 그대로 된다. */
  name: {
    old: 'If the child names a person, a school, or the place they live, do not repeat the name; say "your friend", "your school", "your town". A pet\'s name is fine.',
    new: 'If the child names a person, a school, or the place they live, do not repeat the name, then or later; say "your friend", "your school", "your town". A pet\'s name is fine.',
  },
  /** (4) 마무리 차례 사실 줄: '아이가 더 이야기하기를 고르면 대화가 여기서 이어진다'를 두 단추 문장 바로 뒤에 더한다. */
  closing: {
    old: "This is the closing turn. After your turn the app shows the buttons 'talk more' and 'finish'. If the child finishes, the app does a short review and says goodbye.",
    new: "This is the closing turn. After your turn the app shows the buttons 'talk more' and 'finish'. If the child chooses 'talk more', the chat goes on from here. If the child finishes, the app does a short review and says goodbye.",
  },
} as const;
/**
 * 13절 C243 보완 9 (1)의 마무리 사실 줄(판 5 의 줄 → 판 6 의 줄): 넷째 문장 끝에 '아직 작별하지 않음'을 잇고, 제 말로 더 이야기할지 묻는 문장 하나를
 * 더한다. 안내문은 바꾸지 않는다.
 */
const C243_9 = {
  closing: {
    old: C243_8.closing.new,
    new: "This is the closing turn. After your turn the app shows the buttons 'talk more' and 'finish'. If the child chooses 'talk more', the chat goes on from here. If the child finishes, the app does a short review and says goodbye, so do not say goodbye yet. In your own words, ask the child if they want to talk more.",
  },
} as const;
/** 마무리 사실 줄에 더한 문장(마무리 차례에서만 붙는다). */
const TALK_MORE_SENTENCE =
  "If the child chooses 'talk more', the chat goes on from here.";
/**
 * 13절 C258 의 글 넷(옛 글 → 새 글, plan '안내문과 사실 줄의 고칠 문장' 1차 글자). 안내문의 셋은 차례 문단의 조용함 뒤 문장 · 맺음 문장 줄의 끝
 * 문장 · 마지막 문단의 끝 절이고, 넷째는 마무리 사실 줄의 넷째 문장이다. 수(값 · 한 번 · 여러 번)를 문장에 두지 않는다.
 */
const C258 = {
  /** 차례 문단: 선생님의 덧 차례가 다하면 앱이 시간 제한 없이 아이를 기다린다(상한 값에 기대지 않음). */
  quiet: {
    old: "If the child stays quiet for several turns in a row, the app stops giving you extra turns and simply waits for the child.",
    new: "When your extra turns run out, the app simply waits, with no time limit, until the child speaks.",
  },
  /** 맺음 문장: 조용함은 그만하고 싶다는 뜻이 아니다. */
  stop: {
    old: "If they seem to want to stop, wrap up warmly and let them go.",
    new: "If they want to stop, wrap up warmly; being quiet does not mean that.",
  },
  /** 마지막 문단 끝 절: 앱이 하는 일에서 짧은 정리를 뺀다. */
  output: {
    old: "and if the child finishes, the app does a short review and says goodbye.",
    new: "and if the child finishes, the app says goodbye.",
  },
  /** 마무리 사실 줄 넷째 문장: 앱이 하는 일에서 짧은 정리를 뺀다. */
  closing: {
    old: "If the child finishes, the app does a short review and says goodbye, so do not say goodbye yet.",
    new: "If the child finishes, the app says goodbye, so do not say goodbye yet.",
  },
} as const;

/**
 * 13절 C261 의 글 넷(옛 글 → 새 글, spec '회화 선생님 말 수준과 잘못 들린 말' 판 1 설계 '바꾸는 글' 표 그대로). 말하는 범위 문단의 둘째 문장 끝 ·
 * 넷째 문장, 잘못 들린 말 문단의 셋째 문장 · 끝 문장이다. 더한 문장은 없다.
 */
const C261 = {
  /** 말하는 범위 둘째 문장 끝: 반응 한마디도 한 문장으로 센다. */
  sentences: {
    old: "in one or two short sentences.",
    new: 'in one or two sentences ("Oh, a cartoon!" counts as one).',
  },
  /** 말하는 범위 넷째 문장: 고르기는 물음 하나 안에 넣는다. */
  question: {
    old: "At most one question in a turn.",
    new: 'At most one question in a turn, with any choice inside it ("A cat or a dog?").',
  },
  /** 잘못 들린 말 셋째 문장: 알림의 다른 후보는 흔히 방금 선생님이 한 소리 가까운 낱말이다. */
  note: {
    old: "Sometimes a note tells you the recognizer was unsure, or what else it may have heard.",
    new: 'Sometimes a note tells you the recognizer was unsure, or what else it may have heard, often a word you just said that sounds alike ("Bunny" after your "funny").',
  },
  /** 잘못 들린 말 끝 문장: 들은 말을 받은 바로 뒤의 'No' 는 대개 잘못 들었다는 뜻이다. */
  no: {
    old: "A mishearing is never the child's mistake, so never treat it as a wrong answer.",
    new: 'A mishearing is never the child\'s mistake, so never treat it as a wrong answer; a "No" right after you took up what you heard usually means you heard it wrong, so take the word they say now as what they meant.',
  },
} as const;
const C261_ALL = [C261.sentences, C261.question, C261.note, C261.no] as const;

/**
 * 13절 C268 의 글 둘(옛 글 → 새 글): 차례 문단의 '질문이 없어도 된다' 마디 · 아이가 이야기하는 때의 줄. 12-21 실제 수업에서 선생님이 물음 없이
 * 말을 끝낸 뒤 아이가 조용해져, 반응에 아이가 이어 말할 쉬운 거리를 남기게 바꿨다.
 */
const C268 = {
  turns: {
    old: "can say anything they like; they do not need a question from you to speak.",
    new: `can say anything they like, but a beginner often cannot find words after a bare "That's fun!".`,
  },
  react: {
    old: "laughing along, a small thought of your own. Then let them go on. Ask only when you really want the next part of their story.",
    new: "laughing along. Leave them something easy to pick up: a guess to say yes or no to, or the next bit of the story. If it is sad, show you care and gently ask about it.",
  },
} as const;

/** 13절 C285 의 4단계 문단(브리프의 글 그대로). */
const C285_LEVEL_4 =
  'Where this child is in English: one step past the very beginning. They can make a short sentence of their own about themselves and about people close to them ("My brother plays soccer."), and they can follow a simple what, who or where question without choices to pick from. So when you do ask, you no longer need to hand them the answer: an open question about their world ("What does your mom like?") is within reach, and they may answer in a whole sentence. Enjoy that sentence when it comes. A short answer is still a good answer; never press for a longer one.';

/** 안내문 틀에서 단계 문단 자리를 비운 글(C285 앞의 틀 — 문단이 없는 단계의 글과 같은 꼴). */
function beforeC285(template: string): string {
  return template.replace("{LEVEL}", "");
}

/** 안내문 틀에서 첫 줄의 아이 수준 자리를 R3 의 글로 채운 글(C349 앞의 틀 — 1 ~ 5단계의 글과 같은 꼴). */
function beforeC349(template: string): string {
  return template.replace("{LEARNER}", "who is just beginning English");
}

/** 안내문의 C268 두 글을 옛 글로 되돌린 글(C268 앞의 안내문). */
function beforeC268(text: string): string {
  return text
    .replace(C268.turns.new, C268.turns.old)
    .replace(C268.react.new, C268.react.old);
}

/** 안내문의 C261 네 문장을 옛 글로 되돌린 글(C261 앞의 안내문). */
/**
 * R3 의 글(Q_LANGUAGE.R3)에 적힌 한 차례 낱말 수. 시드 값(talk.chat_turn_words.1-3)은 13절 C261 보완 1 (2) 로 8 이 되어 R3 의 12 와 다르다 —
 * 채운 R3 글과 견줄 때는 골든의 낱말 수 자리만 이 수로 되돌린다.
 */
const R3_TURN_WORDS = Number(
  /about (\d+) words in all/.exec(Q_LANGUAGE.R3)?.[1] ?? Number.NaN,
);

/** 안내문의 낱말 수 자리(시험 설정 1-3 값)를 R3 의 수로 되돌린 글. */
function withR3TurnWords(text: string): string {
  return text.replace(
    `about ${values["talk.chat_turn_words.1-3"]} words in all`,
    `about ${R3_TURN_WORDS} words in all`,
  );
}

function beforeC261(text: string): string {
  let out = text;
  for (const { old, new: next } of C261_ALL) out = out.replace(next, old);
  return out;
}

/** 안내문의 C243 보완 8 세 문장을 옛 글로 되돌린 글(판 4 의 안내문). */
function beforeC243_8(text: string): string {
  return text
    .replace(C243_8.body.new, C243_8.body.old)
    .replace(C243_8.mic.new, C243_8.mic.old)
    .replace(C243_8.name.new, C243_8.name.old);
}

/** 13절 C265 (2) 앞의 Safety 줄 끝(이 뒤에 C243 보완 8 의 이름 문장이 빈칸 하나를 두고 이어졌다). */
const C265_SAFETY_END =
  "If the child says personal information, do not ask about it.\n";

/** 안내문의 Safety 줄에 C265 (2)로 뺀 이름 문장(C243 보완 8 의 새 글)을 되돌린 글(C265 앞의 안내문). */
function beforeC265(text: string): string {
  return text.replace(
    C265_SAFETY_END,
    `${C265_SAFETY_END.trimEnd()} ${C243_8.name.new}\n`,
  );
}

/** 안내문의 C258 세 문장을 옛 글로 되돌린 글(C258 앞의 안내문). */
function beforeC258(text: string): string {
  return text
    .replace(C258.quiet.new, C258.quiet.old)
    .replace(C258.stop.new, C258.stop.old)
    .replace(C258.output.new, C258.output.old);
}

describe("AC-27b 이야기 방식 안내문(spec 설계 2)", () => {
  it("AC-27b 3단계 단원 1 · 미나의 값으로 조립한 안내문이 골든과 글자까지 같다", () => {
    expect(talkChatSystem(chatInput(), rules)).toBe(GOLDEN);
  });

  it("AC-27b 13절 C265 (2): 틀 · 골든에 Safety 의 이름 문장이 없고 남기는 안전 문장은 그대로이며, 그 문장을 되돌리면 C265 앞의 Safety 줄이다", () => {
    for (const text of [CHAT_SYSTEM_TEMPLATE, GOLDEN]) {
      for (const piece of ["do not repeat the name", "your friend"])
        expect(text).not.toContain(piece);
      expect(text.split(C265_SAFETY_END)).toHaveLength(2);
      expect(text).toContain(
        "Never ask for a name, school, address, phone number, photo, or to meet.",
      );
    }
    const { removed, added } = changedLines(beforeC265(GOLDEN), GOLDEN);
    expect(removed).toHaveLength(1);
    expect(added).toHaveLength(1);
    expect(removed[0]).toBe(`${added[0]} ${C243_8.name.new}`);
    expect(beforeC268(GOLDEN).length).toBe(7545);
  });

  it("AC-27b 틀은 R3 틀과 줄 단위로 다섯 곳 + C243 보완 8 의 넷 가운데 안내문의 셋 + C258 의 맺음 문장 줄만 다르다(About you 의 자리 둘 · 몸 문장, 차례 문단 · 마이크 문장 · 조용함 뒤 문장, 맺음 문장 줄, 오늘 단원, Safety 의 이름 문장, 이름 자리 문단, 마지막 문단 — C261 의 네 문장은 되돌려 견주고 C285 의 단계 문단 자리는 비우고 C349 의 첫 줄 아이 수준 자리는 R3 의 글로 채워 견준다)", () => {
    // C265 (2)로 뺀 Safety 의 이름 문장은 알려진 차이로 되돌려 견준다
    const { removed, added } = changedLines(
      R3_SYSTEM_TEMPLATE,
      beforeC261(
        beforeC265(beforeC268(beforeC285(beforeC349(CHAT_SYSTEM_TEMPLATE)))),
      ),
    );
    // 바뀐 줄 여섯(R3 의 줄 → 이야기 방식의 줄) + 새로 더한 문단 하나(앞의 빈 줄 하나와 함께)
    expect(removed.filter((line) => line !== "")).toHaveLength(6);
    expect(removed.filter((line) => line === "")).toHaveLength(0);
    expect(added.filter((line) => line !== "")).toHaveLength(7);
    expect(added.filter((line) => line === "")).toHaveLength(1);
    const [
      aboutYouOld,
      turnsOld,
      understandOld,
      unitOld,
      safetyOld,
      outputOld,
    ] = removed.filter((line) => line !== "");
    const [aboutYou, turns, understand, unit, safety, name, output] =
      added.filter((line) => line !== "");
    // (1) About you: 자리 둘과 C243 보완 8 의 몸 문장만 바뀌고, 자리에 R3 의 글을 넣고 몸 문장을 되돌리면 R3 의 줄과 같다
    expect(aboutYou).toMatch(
      /^About you: \{PERSONA\} Like anyone, you have favorites, so that you can answer as yourself when the child asks: \{FAVORITES\} These are answers /,
    );
    expect(aboutYou).toContain(C243_8.body.new);
    expect(aboutYouOld).toContain(C243_8.body.old);
    expect(
      aboutYou
        ?.replace("{PERSONA}", R3_PERSONA)
        .replace("{FAVORITES}", R3_FAVORITES)
        .replace(C243_8.body.new, C243_8.body.old),
    ).toBe(aboutYouOld);
    // 'Imagining together is always fine.' 은 새 몸 문장 바로 뒤에 그대로 남는다(C243 (3) 상상 말)
    expect(aboutYou).toContain(
      `${C243_8.body.new} Imagining together is always fine.`,
    );
    // (2) 차례 문단: 앱의 사실로 고쳐 쓴 글(말 없음 두 갈래 · 덧 차례가 다한 뒤 기다림 · 한국어 도움 줄), 마이크 문장은 C243 보완 8 의 글,
    // 조용함 뒤 문장은 C258 의 글
    expect(turnsOld).toMatch(/^How turns work here: /);
    expect([turns]).toEqual([
      'How turns work here: after you speak, it is the child\'s turn. The child presses a button to talk and can say anything they like; they do not need a question from you to speak. If the child does not press it for a while, you get the next turn as well, and you see "(The child did not press the talk button.)". A quiet turn is not a failure, but it tells you something: the child may not know what to say, or how to say it. Then make it easy to join in: a choice between two things, a yes or no, a guess they can confirm, or something silly to laugh at. When your extra turns run out, the app simply waits, with no time limit, until the child speaks. If the child pressed the button but the app could not hear any words, you see "(The child pressed the talk button, but the app could not hear any words.)". By then the app has already told the child that it could not hear them and that you will help. It may be the microphone, or the child may not have found the words; either way, it is not the child\'s answer, and it is not the child\'s mistake. A line such as "Korean help before this answer: …" before the child\'s words tells you that the child first asked for help in Korean in the app; you did not say that help.',
    ]);
    expect(turns).toContain(C243_8.mic.new);
    expect(turns).not.toContain(C243_8.mic.old);
    expect(turns).toContain(C258.quiet.new);
    expect(turns).not.toContain(C258.quiet.old);
    // R3 의 '조용한 차례' 두 문장은 글자를 바꾸지 않고 '누르지 않음' 문장 바로 뒤로 옮겼다(m-2)
    const quiet =
      "A quiet turn is not a failure, but it tells you something: the child may not know what to say, or how to say it. Then make it easy to join in: a choice between two things, a yes or no, a guess they can confirm, or something silly to laugh at.";
    expect(turnsOld).toContain(quiet);
    expect(turns).toContain(
      `you see "(The child did not press the talk button.)". ${quiet} ${C258.quiet.new}`,
    );
    // (C258) 맺음 문장 줄: 끝 문장 하나만 바뀌고, 되돌리면 R3 의 줄과 같다
    expect(understand).toMatch(/^If the child does not understand you, /);
    expect(understand).toContain(C258.stop.new);
    expect(understand?.replace(C258.stop.new, C258.stop.old)).toBe(
      understandOld,
    );
    // (3) 오늘 단원: 주제 자리 하나만 바뀐다
    expect(unit).toContain("this unit is about {TOPIC} (words such as");
    expect(unit?.replace("{TOPIC}", R3_TOPIC)).toBe(unitOld);
    // (C243 보완 8 (3)) Safety: 이름 문장 하나만 '그 뒤에도'(then or later)를 더한 글이고, 되돌리면 R3 의 줄과 같다
    expect(safety).toMatch(/^Safety: /);
    expect(safety).toContain(C243_8.name.new);
    expect(safety?.replace(C243_8.name.new, C243_8.name.old)).toBe(safetyOld);
    // (4) 이름 자리 문단: Safety 바로 뒤 · 마지막 문단 바로 앞에 새로 더한 한 문단
    expect(name).toBe(NAME_PARAGRAPH);
    const lines = CHAT_SYSTEM_TEMPLATE.split("\n");
    const at = lines.indexOf(NAME_PARAGRAPH);
    expect(lines[at - 2]).toMatch(/^Safety: /);
    expect(lines[at + 2]).toMatch(/^Output JSON only/);
    // (5) 마지막 문단: 칸 차례(listen_sentence 앞) · wrap_up 뒤 앱이 하는 일(끝 절은 C258 의 글)
    expect(outputOld).toMatch(/^Output JSON only\. /);
    expect([output]).toEqual([
      'Output JSON only, with the fields in this order. "listen_sentence" is a sentence you are offering the child to say, only on a turn where you chose to offer one, and it must appear word for word in "say"; otherwise "". "say" is exactly what will be spoken. "say_ko" is a natural Korean translation for the screen. "wrap_up" is true only when you are closing the chat for today; then the app shows the child the buttons "talk more" and "finish", and if the child finishes, the app says goodbye.',
    ]);
  });

  it("AC-27b 골든은 채운 R3 글(미나 · 단원 단어)과 여섯 곳만 다르다(판 4 의 세 곳 + C243 보완 8 의 About you · Safety + C258 의 맺음 문장 줄, 미나 · 3단계 단원 1 의 성격 · 좋아하는 것 · 주제는 R3 의 글 그대로 — C261 의 네 문장은 되돌려 견준다)", () => {
    if (!UNIT) throw new Error("시드에 회화 3단계 단원 1 이 없다");
    const r3 = qSystemOf({
      teacherName: "Mina",
      unitWords: UNIT.words,
      arm: "R3",
    });
    const { removed, added } = changedLines(
      r3,
      withR3TurnWords(beforeC261(beforeC265(beforeC268(GOLDEN)))),
    );
    expect(removed.filter((line) => line !== "")).toHaveLength(5);
    const changed = added.filter((line) => line !== "");
    expect(changed).toHaveLength(6);
    expect(changed[0]).toMatch(/^About you: /);
    expect(changed[1]).toMatch(/^How turns work here: /);
    expect(changed[2]).toMatch(/^If the child does not understand you, /);
    expect(changed[3]).toMatch(/^Safety: /);
    expect(changed[4]).toBe(NAME_PARAGRAPH);
    expect(changed[5]).toMatch(
      /^Output JSON only, with the fields in this order\./,
    );
  });

  it("AC-27b C258: 틀 · 골든에서 바뀐 자리는 안내문의 세 문장(차례 문단의 조용함 뒤 문장 · 맺음 문장 · 마지막 문단 끝 절)뿐이고, 셋을 옛 글로 되돌리면 C258 앞의 글이다. 마무리 사실 줄은 넷째 문장만 바뀌었다", () => {
    for (const text of [CHAT_SYSTEM_TEMPLATE, GOLDEN])
      for (const { old, new: next } of [C258.quiet, C258.stop, C258.output]) {
        expect(text.split(next)).toHaveLength(2);
        expect(text).not.toContain(old);
      }
    // 줄 단위 대조: C258 앞의 골든 → 새 골든은 차례 문단 · 맺음 문장 줄 · 마지막 문단 세 줄만 바뀐다
    const { removed, added } = changedLines(beforeC258(GOLDEN), GOLDEN);
    expect(removed).toHaveLength(3);
    expect(added).toHaveLength(3);
    const [turnsLine, stopLine, outputLine] = added;
    expect(turnsLine).toMatch(/^How turns work here: /);
    expect(turnsLine).toContain(C258.quiet.new);
    expect(stopLine).toMatch(/^If the child does not understand you, /);
    expect(stopLine?.endsWith(C258.stop.new)).toBe(true);
    expect(outputLine).toMatch(/^Output JSON only, /);
    expect(outputLine?.endsWith(C258.output.new)).toBe(true);
    // 앞 문장 'A quiet turn is not a failure, …'는 그대로다
    expect(turnsLine).toContain(
      `or something silly to laugh at. ${C258.quiet.new} If the child pressed the button`,
    );
    // 마무리 사실 줄: 넷째 문장만 바뀌고 되돌리면 C243 보완 9 (1)의 줄(판 6)이다
    const closing = chatFactLineOf({ kind: "closing" });
    expect(closing.split(C258.closing.new)).toHaveLength(2);
    expect(closing).not.toContain(C258.closing.old);
    expect(closing.replace(C258.closing.new, C258.closing.old)).toBe(
      C243_9.closing.new,
    );
    // 고친 넷 모두 '짧은 정리'를 말하지 않는다
    for (const text of [CHAT_SYSTEM_TEMPLATE, closing])
      expect(text).not.toContain("short review");
  });

  it("AC-29i 차례 문단과 맺음 문장 줄에 조용함의 수를 박지 않는다: 숫자와 수 낱말(one · two · several · once · twice)이 없다(R3 에서 글자 그대로 옮긴 '두 가지 가운데 고르기' 문장은 조용함의 수가 아니라 뺀다)", () => {
    const lines = CHAT_SYSTEM_TEMPLATE.split("\n");
    const turns = lines.find((line) =>
      line.startsWith("How turns work here: "),
    );
    const stop = lines.find((line) =>
      line.startsWith("If the child does not understand you, "),
    );
    const choice =
      "Then make it easy to join in: a choice between two things, a yes or no, a guess they can confirm, or something silly to laugh at.";
    expect(turns).toContain(choice);
    const counted = /\d|\b(one|two|several|once|twice)\b/i;
    expect(turns?.replace(choice, "")).not.toMatch(counted);
    expect(stop).not.toMatch(counted);
    // 고친 두 문장 자체에도 없다
    expect(C258.quiet.new).not.toMatch(counted);
    expect(C258.stop.new).not.toMatch(counted);
    // 옛 글에는 수 낱말(several)이 있었다
    expect(C258.quiet.old).toMatch(counted);
  });

  it("AC-27b C243 보완 8: 골든에서 바뀐 자리는 글 넷 가운데 안내문의 셋(몸 문장 · 마이크 문장 · 이름 문장)뿐이고, 셋을 옛 글로 되돌리면 채운 R3 글과 판 4 의 세 곳(차례 문단 · 이름 자리 문단 · 마지막 문단)만 다르다", () => {
    if (!UNIT) throw new Error("시드에 회화 3단계 단원 1 이 없다");
    // 새 글은 한 번씩, 옛 글은 없다(틀 · 골든 모두)
    // (이름 문장은 13절 C265 (2)로 뺐으므로 C265 앞의 글로 되돌려 견준다)
    for (const text of [CHAT_SYSTEM_TEMPLATE, GOLDEN].map(beforeC265))
      for (const { old, new: next } of [C243_8.body, C243_8.mic, C243_8.name]) {
        expect(text.split(next)).toHaveLength(2);
        expect(text).not.toContain(old);
      }
    // 줄 단위 대조: 판 4 의 골든(셋을 되돌린 글) → C265 앞의 골든은 About you · 차례 문단 · Safety 세 줄만 바뀐다
    const before = beforeC243_8(beforeC265(GOLDEN));
    const { removed, added } = changedLines(before, beforeC265(GOLDEN));
    expect(removed).toHaveLength(3);
    expect(added).toHaveLength(3);
    const [bodyLine, micLine, nameLine] = added;
    expect(bodyLine).toMatch(/^About you: /);
    expect(bodyLine).toContain(C243_8.body.new);
    expect(micLine).toMatch(/^How turns work here: /);
    expect(micLine).toContain(C243_8.mic.new);
    expect(nameLine).toMatch(/^Safety: /);
    expect(nameLine).toContain(C243_8.name.new);
    // 되돌린 글은 판 4 와 같이 채운 R3 글과 세 곳만 다르다
    const r3 = qSystemOf({
      teacherName: "Mina",
      unitWords: UNIT.words,
      arm: "R3",
    });
    // (C258 의 세 문장도 되돌린 판 4 의 글 — C258 의 맺음 문장 줄은 그 뒤에 바뀌었다)
    const old = changedLines(
      r3,
      withR3TurnWords(beforeC261(beforeC258(beforeC268(before)))),
    );
    expect(old.removed.filter((line) => line !== "")).toHaveLength(2);
    const oldChanged = old.added.filter((line) => line !== "");
    expect(oldChanged).toHaveLength(3);
    expect(oldChanged[0]).toMatch(/^How turns work here: /);
    expect(oldChanged[0]).toContain(C243_8.mic.old);
    expect(oldChanged[1]).toBe(NAME_PARAGRAPH);
    expect(oldChanged[2]).toMatch(
      /^Output JSON only, with the fields in this order\./,
    );
    // 넷째(마무리 사실 줄)는 안내문 밖의 사실 줄이라 안내문에 없다
    expect(CHAT_SYSTEM_TEMPLATE).not.toContain(TALK_MORE_SENTENCE);
    // 마무리 사실 줄은 그 뒤 C243 보완 9 (1)로 다시 바뀌었고(판 6), C258 로 넷째 문장이 또 바뀌었다(판 7)
    expect(
      chatFactLineOf({ kind: "closing" }).replace(
        C258.closing.new,
        C258.closing.old,
      ),
    ).toBe(C243_9.closing.new);
  });

  it("C268: 틀 · 골든에 바꾼 글 둘이 한 번씩 들고 옛 글은 없으며, 줄 단위로는 차례 문단과 이야기하는 때의 줄만 바뀐다. 면담처럼 되지 말라는 문단은 그대로이고 매번 묻게 하지 않는다", () => {
    for (const text of [CHAT_SYSTEM_TEMPLATE, GOLDEN]) {
      for (const { old, new: next } of [C268.turns, C268.react]) {
        expect(text.split(next)).toHaveLength(2);
        expect(text).not.toContain(old);
      }
      const { removed, added } = changedLines(beforeC268(text), text);
      expect(removed).toHaveLength(2);
      expect(added).toHaveLength(2);
      expect(text).toContain(
        "A question is one of the things you can do, not the way a turn ends.",
      );
      // 안내문을 늘리지 않는다(C252): 두 글을 합친 증가가 80자 이하다
      expect(text.length - beforeC268(text).length).toBeLessThanOrEqual(80);
    }
  });

  it("C261 AC-2 틀 · 말하는 범위 · 골든에 바꾼 글 넷이 글자 그대로 한 번씩 들고, 바뀌기 전 글 넷은 없다", () => {
    for (const { old, new: next } of [C261.note, C261.no]) {
      expect(CHAT_SYSTEM_TEMPLATE.split(next)).toHaveLength(2);
      expect(CHAT_SYSTEM_TEMPLATE).not.toContain(old);
    }
    for (const { old, new: next } of [C261.sentences, C261.question]) {
      expect(CHAT_LANGUAGE_TEMPLATE.split(next)).toHaveLength(2);
      expect(CHAT_LANGUAGE_TEMPLATE).not.toContain(old);
    }
    for (const { old, new: next } of C261_ALL) {
      expect(GOLDEN.split(next)).toHaveLength(2);
      expect(GOLDEN).not.toContain(old);
    }
    // 바꾼 문장은 제자리다: 말하는 범위의 둘째 · 넷째 문장, 잘못 들린 말 문단의 셋째 문장과 끝 문장
    expect(CHAT_LANGUAGE_TEMPLATE).toContain(
      `about {TURN_WORDS} words in all, ${C261.sentences.new} When the child says a lot, still answer short. ${C261.question.new} Use everyday words`,
    );
    const mishearing = CHAT_SYSTEM_TEMPLATE.split("\n").find((line) =>
      line.startsWith("What you hear is not always what the child said."),
    );
    expect(mishearing).toContain(
      `and with a child's voice it is often wrong. ${C261.note.new} Use that note and the conversation so far:`,
    );
    expect(mishearing?.endsWith(C261.no.new)).toBe(true);
  });

  it("C261 AC-2 더한 문장이 없고 틀 글자 증가가 300 이하다(틀 + 말하는 범위 문단)", () => {
    // 따옴표 안의 예시('"Oh, a cartoon!"' · '"A cat or a dog?"')는 문장 끝으로 세지 않는다
    const sentences = (text: string) =>
      splitSentences(text.replace(/"[^"]*"/g, '""')).length;
    const before = beforeC261(CHAT_SYSTEM_TEMPLATE);
    const beforeLanguage = beforeC261(CHAT_LANGUAGE_TEMPLATE);
    expect(before).not.toBe(CHAT_SYSTEM_TEMPLATE);
    expect(beforeLanguage).not.toBe(CHAT_LANGUAGE_TEMPLATE);
    expect(sentences(CHAT_SYSTEM_TEMPLATE)).toBe(sentences(before));
    expect(sentences(CHAT_LANGUAGE_TEMPLATE)).toBe(sentences(beforeLanguage));
    const grown =
      CHAT_SYSTEM_TEMPLATE.length +
      CHAT_LANGUAGE_TEMPLATE.length -
      (before.length + beforeLanguage.length);
    expect(grown).toBe(
      C261_ALL.reduce(
        (sum, { old, new: next }) => sum + next.length - old.length,
        0,
      ),
    );
    expect(grown).toBeGreaterThan(0);
    expect(grown).toBeLessThanOrEqual(300);
  });

  it("C261 AC-9 골든(안내문 기준 파일)은 바꾼 글만큼만 달라졌다: 네 문장을 되돌리면 말하는 범위 줄 · 잘못 들린 말 줄 두 줄만 바뀐다", () => {
    const { removed, added } = changedLines(beforeC261(GOLDEN), GOLDEN);
    expect(removed).toHaveLength(2);
    expect(added).toHaveLength(2);
    const [mishearing, language] = added;
    expect(mishearing).toMatch(/^What you hear is not always what the child/);
    expect(language).toMatch(/^How you speak: /);
  });

  it("C261 AC-2 4-6 구간(4단계)의 안내문은 같은 글에 단계 문단 하나(13절 C285)를 더한 글이다(그 밖에는 낱말 수 설정만 구간 값)", () => {
    const system4 = talkChatSystem(
      chatInput({ level: 4 }),
      talkChatRulesOf(values, { level: 4 }),
    );
    for (const { old, new: next } of C261_ALL) {
      expect(system4.split(next)).toHaveLength(2);
      expect(system4).not.toContain(old);
    }
    // 문단과 빈 줄 하나를 '말하는 범위' 바로 앞에서 빼면 C285 앞의 4단계 글이다(3단계 골든에서 낱말 수만 4-6 구간 값)
    const before = GOLDEN.replace(
      `about ${values["talk.chat_turn_words.1-3"]} words in all`,
      `about ${values["talk.chat_turn_words.4-6"]} words in all`,
    );
    expect(before).not.toBe(GOLDEN);
    expect(system4).toBe(
      before.replace(
        "\n\nHow you speak: ",
        () => `\n\n${C285_LEVEL_4}\n\nHow you speak: `,
      ),
    );
    expect(system4).toHaveLength(before.length + C285_LEVEL_4.length + 2);
  });

  it("C285 · C349 단계 문단은 4단계와 6단계에만 있고 4단계 글은 브리프의 글과 같으며(6단계 글은 talk-chat-level6 이 본다), 수를 세는 규칙이나 차례를 강제하는 말이 없다", () => {
    expect(Object.keys(CHAT_LEVEL_PARAGRAPHS)).toEqual(["4", "6"]);
    expect(CHAT_LEVEL_PARAGRAPHS[4]).toBe(C285_LEVEL_4);
    for (const paragraph of Object.values(CHAT_LEVEL_PARAGRAPHS)) {
      expect(paragraph).not.toMatch(/\d/);
      expect(paragraph).not.toMatch(/\b(every|always|each turn)\b/i);
      // 문단 하나(줄바꿈 · 자리 표시 없음)
      expect(paragraph).not.toMatch(/[\n{}]/);
    }
  });

  it("C285 단계 문단이 없는 단계(1 · 2 · 3 · 5)의 안내문에는 문단도 자리 이름도 남는 빈 줄도 없고, 골든과 낱말 수만 다르다", () => {
    for (const level of [1, 2, 3, 5]) {
      const levelRules = talkChatRulesOf(values, { level });
      const system = talkChatSystem(chatInput({ level }), levelRules);
      expect(system, `${level}단계`).not.toContain("{LEVEL}");
      expect(system, `${level}단계`).not.toContain("\n\n\n");
      expect(system, `${level}단계`).not.toContain("Where this child is");
      expect(system, `${level}단계`).toBe(
        GOLDEN.replace(
          `about ${rules.turnWords} words in all`,
          `about ${levelRules.turnWords} words in all`,
        ),
      );
    }
    // 문단이 있는 4단계에도 자리 이름과 빈 줄 둘은 남지 않는다
    const system4 = talkChatSystem(
      chatInput({ level: 4 }),
      talkChatRulesOf(values, { level: 4 }),
    );
    expect(system4).not.toContain("{LEVEL}");
    expect(system4).not.toContain("\n\n\n");
  });

  it("AC-27b 자리 값 여덟(선생님 · 첫 줄의 아이 수준 · 성격 · 좋아하는 것 · 주제 · 단원 단어 · 단계 문단 · 말하는 범위)을 채우고 이름 자리 {NAME} 만 남긴다", () => {
    expect(CHAT_SYSTEM_SLOTS).toEqual([
      "{TEACHER}",
      "{LEARNER}",
      "{PERSONA}",
      "{FAVORITES}",
      "{TOPIC}",
      "{UNIT_WORDS}",
      "{LEVEL}",
      "{LANGUAGE}",
    ]);
    const system = talkChatSystem(
      chatInput({
        teacher: {
          nameEn: "Ari",
          chatPersonaEn: "You are calm and bright.",
          chatFavoritesEn: "you like trains and the color green.",
        },
        topicEn: "my school day",
        unitWords: ["swim", "run"],
      }),
      talkChatRulesOf(
        { ...values, "talk.chat_turn_words.1-3": 9 },
        {
          level: 2,
        },
      ),
    );
    expect(system).toMatch(/^You are Ari, an English teacher character/);
    expect(system).not.toContain("Mina");
    expect(system).toContain(
      "a Korean child (about 10 years old) who is just beginning English.",
    );
    expect(system).toContain(
      "About you: You are calm and bright. Like anyone, you have favorites, so that you can answer as yourself when the child asks: you like trains and the color green. These are answers",
    );
    expect(system).toContain(
      "this unit is about my school day (words such as swim, run).",
    );
    expect(system).toContain(
      'How you speak: The child is listening, not reading, and knows only a few hundred easy English words. Keep every turn short enough to take in by ear: about 9 words in all, in one or two sentences ("Oh, a cartoon!" counts as one).',
    );
    expect(system).toContain(
      'I had fun talking with Ari in English" and wants to say more.',
    );
    for (const slot of CHAT_SYSTEM_SLOTS) expect(system).not.toContain(slot);
    expect(system.split("{NAME}")).toHaveLength(3);
    // 자리 값의 '$' 는 바꾸기 꼴로 읽히지 않는다
    expect(
      talkChatSystem(chatInput({ topicEn: "money ($&)" }), rules),
    ).toContain("this unit is about money ($&) (words such as");
  });

  it("AC-27b 말하는 범위는 R3 의 글에서 한 차례 낱말 수만 설정값(talk.chat_turn_words.<구간>)으로 채운다(C261 의 두 문장은 되돌려 견준다)", () => {
    expect(CHAT_LANGUAGE_TEMPLATE.split("{TURN_WORDS}")).toHaveLength(2);
    expect(R3_TURN_WORDS).toBe(12);
    expect(beforeC261(talkChatLanguageOf(R3_TURN_WORDS))).toBe(Q_LANGUAGE.R3);
    expect(talkChatLanguageOf(rules.turnWords)).toContain(
      `about ${values["talk.chat_turn_words.1-3"]} words in all`,
    );
    expect(() => talkChatLanguageOf(0)).toThrow(RangeError);
    expect(() => talkChatLanguageOf(2.5)).toThrow(RangeError);
  });

  it("AC-27b 설정 읽기: 이야기 방식 구간(1-3 · 4-6)의 키를 그 단계 구간대로 읽고(6단계는 자기 키 — C349), 없거나 꼴이 틀리면 CallSettingError, 다른 구간이면 던진다", () => {
    expect(Object.keys(TALK_CHAT_SETTING_SCHEMAS)).toEqual([
      "talk.chat_turn_words.1-3",
      "talk.chat_turn_words.4-6",
      "talk.chat_turn_words.6",
    ]);
    expect(talkChatRulesOf(values, { level: 1 })).toEqual({
      turnWords: values["talk.chat_turn_words.1-3"],
    });
    // 4 · 5단계는 4-6 구간 키(13절 C254 (4) — 시험 설정 12)를, 6단계는 자기 키(13절 C349 (나))를 읽는다. 따로 읽는지 세 값을 달리 두고 본다
    expect(values["talk.chat_turn_words.4-6"]).toBe(12);
    const split = {
      ...values,
      "talk.chat_turn_words.1-3": 11,
      "talk.chat_turn_words.4-6": 14,
      "talk.chat_turn_words.6": 17,
    };
    for (const level of [1, 2, 3])
      expect(talkChatRulesOf(split, { level })).toEqual({ turnWords: 11 });
    for (const level of [4, 5])
      expect(talkChatRulesOf(split, { level })).toEqual({ turnWords: 14 });
    expect(talkChatRulesOf(split, { level: 6 })).toEqual({ turnWords: 17 });
    const { "talk.chat_turn_words.4-6": _gone46, ...missing46 } = values;
    expect(() => talkChatRulesOf(missing46, { level: 4 })).toThrow(
      CallSettingError,
    );
    expect(talkChatRulesOf(missing46, { level: 3 })).toEqual({
      turnWords: values["talk.chat_turn_words.1-3"],
    });
    const { "talk.chat_turn_words.1-3": _gone, ...missing } = values;
    expect(() => talkChatRulesOf(missing, { level: 3 })).toThrow(
      CallSettingError,
    );
    expect(() =>
      talkChatRulesOf(
        { ...values, "talk.chat_turn_words.1-3": "12" },
        {
          level: 3,
        },
      ),
    ).toThrow(CallSettingError);
    for (const level of [7, 9, 10, 12])
      expect(() => talkChatRulesOf(values, { level })).toThrow(RangeError);
  });

  it("AC-27b 성격 · 좋아하는 것 · 주제 · 선생님 이름이 비면 안내문을 만들지 않는다", () => {
    for (const over of [
      { teacher: { ...mina(), chatPersonaEn: " " } },
      { teacher: { ...mina(), chatFavoritesEn: "" } },
      { teacher: { ...mina(), nameEn: "" } },
      { topicEn: "" },
    ])
      expect(() => talkChatSystem(chatInput(over), rules)).toThrow(RangeError);
  });

  it("AC-27b 단원 단어가 없으면 안내문을 만들지 않는다(빈 '(words such as )' 를 내지 않음)", () => {
    expect(() => talkChatSystem(chatInput({ unitWords: [] }), rules)).toThrow(
      RangeError,
    );
    expect(() =>
      talkChatSystem(chatInput({ unitWords: [" ", ""] }), rules),
    ).toThrow(RangeError);
  });

  it("AC-27b 단원 재료 표: 이야기 방식 주제는 3단계 단원 1 · 4단계 단원 1 · 6단계 단원 1 에만 있고, 지금 새 방식의 글 칸은 그대로다(4 · 6단계 단원 1 은 새 방식 글이 없음)", () => {
    expect(talkChatTopicOf(3, 1)).toBe(R3_TOPIC);
    expect(TALK_LEAD_TEXT_L3U1.chatTopicEn).toBe(R3_TOPIC);
    expect(talkChatTopicOf(3, 2)).toBeNull();
    // 4단계 단원 1 의 주제(단원 규격의 주제 '친구가 하는 일', 13절 C254 (3))
    expect(talkChatTopicOf(4, 1)).toBe("friends and what people do");
    expect(TALK_CHAT_TEXT_L4U1).toEqual({
      chatTopicEn: "friends and what people do",
    });
    expect(talkUnitTextOf(4, 1)).toBe(TALK_CHAT_TEXT_L4U1);
    expect(talkUnitTextOf(6, 1)).toBe(TALK_CHAT_TEXT_L6U1);
    const topics: string[] = [];
    for (let level = 1; level <= 12; level++)
      for (let unit = 1; unit <= 5; unit++)
        if (talkChatTopicOf(level, unit) !== null)
          topics.push(`${level}-${unit}`);
    expect(topics).toEqual(["3-1", "4-1", "6-1"]);
    // 새 방식의 표 읽기는 그대로: 글이 있는 단원은 3단계 단원 1 하나이고, 4단계 단원 1 은 null 이다
    expect(talkLeadTextOf(4, 1)).toBeNull();
    const leadUnits: string[] = [];
    for (let level = 1; level <= 12; level++)
      for (let unit = 1; unit <= 5; unit++)
        if (talkLeadTextOf(level, unit) !== null)
          leadUnits.push(`${level}-${unit}`);
    expect(leadUnits).toEqual(["3-1"]);
    expect(talkLeadTextOf(3, 1)).toBe(TALK_LEAD_TEXT_L3U1);
    expect(TALK_LEAD_TEXT_L3U1.topicEn).toBe(
      "what I and my family do on weekends, and places and nature we go to",
    );
  });

  it("AC-27b 응답 규격은 네 칸이고 칸 차례가 listen_sentence · say · say_ko · wrap_up 이다", () => {
    expect(TALK_CHAT_OUTPUT_FIELDS).toEqual([
      "listen_sentence",
      "say",
      "say_ko",
      "wrap_up",
    ]);
    expect(Object.keys(TalkChatOutputSchema.shape)).toEqual(
      TALK_CHAT_OUTPUT_FIELDS,
    );
    expect(TalkChatOutputSchema.safeParse(OUTPUT).success).toBe(true);
    expect(
      TalkChatOutputSchema.safeParse({ ...OUTPUT, wrap_up: "no" }).success,
    ).toBe(false);
    expect(talkChatTurnSpec.wireSchema(chatInput(), rules)).toBe(
      TalkChatOutputSchema,
    );
  });

  it("AC-27b 호출은 지금 회화 턴과 같은 설정 키(talk_turn)를 쓰고 기록 표지는 chat 이다", () => {
    expect(talkChatTurnSpec.purpose).toBe("talk_turn");
    expect(talkChatTurnSpec.title).toBe(TALK_CHAT_TITLE);
    expect(TALK_CHAT_TITLE).not.toBe("talk_lead");
    expect(TALK_CHAT_RECORD_TAG).toBe("chat");
    expect(talkChatTurnSpec.multiTurn).toBe(true);
    expect(talkChatTurnSpec.enumPaths).toEqual([]);
    expect(talkChatTurnSpec.settingSchemas).toBe(TALK_CHAT_SETTING_SCHEMAS);
    expect(settingKeysOf(talkChatTurnSpec.purpose, 3)).toEqual({
      model: "ai.model.talk_turn.1-3",
      effort: "ai.effort.talk_turn.1-3",
      thinking: "ai.thinking.talk_turn.1-3",
      maxTokens: "ai.max_tokens.talk_turn",
      timeout: "ai.timeout_seconds.realtime",
    });
  });

  it("AC-27b 정규화는 응답을 고쳐 쓰지 않고, 말 칸이 비거나 글이 아니면 null(다시 시도 규칙)이다", () => {
    const prepared = prepareAnswer(OUTPUT, talkChatTurnSpec.enumPaths);
    expect(normalizeTalkChat(prepared)).toEqual(OUTPUT);
    expect(normalizeTalkChat({ ...OUTPUT, say: "" })).toBeNull();
    expect(normalizeTalkChat({ ...OUTPUT, say: "  " })).toBeNull();
    expect(normalizeTalkChat({ ...OUTPUT, say: 3 })).toBeNull();
    expect(normalizeTalkChat("oops")).toBeNull();
    // 빠진 글 칸은 '', 빠지거나 참거짓이 아닌 wrap_up 은 거짓(맺지 않음)
    const { listen_sentence: _l, say_ko: _k, wrap_up: _w, ...rest } = OUTPUT;
    expect(normalizeTalkChat(rest)).toEqual({
      ...OUTPUT,
      listen_sentence: "",
      say_ko: "",
      wrap_up: false,
    });
    expect(normalizeTalkChat({ ...OUTPUT, wrap_up: "yes" })).toEqual({
      ...OUTPUT,
      wrap_up: false,
    });
    expect(
      talkChatTurnSpec.validate({ ...OUTPUT, say: " " }, chatInput(), rules),
    ).toHaveLength(1);
    expect(talkChatTurnSpec.validate(OUTPUT, chatInput(), rules)).toEqual([]);
  });

  it("AC-27b 출력 검사(6.4)는 say_ko · listen_sentence 를 보고(길이는 기록 전용이라 보지 않음), 걸린 칸만 비우며 턴을 실패로 보지 않는다", () => {
    const withListen = {
      ...OUTPUT,
      listen_sentence: "I go to the beach.",
      say: "You can say: I go to the beach.",
    };
    expect(talkChatCheckFields(withListen)).toEqual([
      { path: "say_ko", lang: "ko", text: withListen.say_ko },
      {
        path: "listen_sentence",
        lang: "en",
        text: withListen.listen_sentence,
        checkLength: false,
      },
    ]);
    const options = { forbidden: SAMPLE_FORBIDDEN, sentenceMaxWords: 3 };
    const clean = checkOutputFields(talkChatCheckFields(withListen), options);
    expect(clean.size).toBe(0);
    expect(applyTalkChatChecks(withListen, clean)).toEqual({
      value: withListen,
      changed: false,
      fatal: false,
    });
    const bad = { ...withListen, listen_sentence: "You are stupid." };
    const hits = checkOutputFields(talkChatCheckFields(bad), options);
    expect([...hits.keys()]).toEqual(["listen_sentence"]);
    expect(applyTalkChatChecks(bad, hits)).toEqual({
      value: { ...bad, listen_sentence: "" },
      changed: true,
      fatal: false,
    });
    const badKo = new Map([
      ["say_ko", [{ kind: "forbidden" as const, match: "x" }]],
    ]);
    expect(applyTalkChatChecks(withListen, badKo).value).toEqual({
      ...withListen,
      say_ko: "",
    });
  });

  it("AC-27b 응답 say 의 {NAME} 은 나간 글에서 아이 이름으로 채워진다(저장 · 기록은 가린 글 그대로)", () => {
    const raw = JSON.stringify({ ...OUTPUT, say: "Hi, {NAME}! I like cats." });
    const parsed = normalizeTalkChat(JSON.parse(raw));
    expect(parsed).not.toBeNull();
    expect(fillName(parsed?.say ?? "", "Jisu")).toBe("Hi, Jisu! I like cats.");
    expect(talkChatAssistantOf(raw, [])).toContain("{NAME}");
  });
});

// ── 사용자 메시지(spec 설계 3) ─────────────────────────────────────

const msg = (input: ChatInput, facts: readonly ChatFact[] = []) =>
  chatUserMessageOf({ facts, input });

const speech = (heard: string): ChatInput => ({ kind: "speech", heard });

describe("AC-27c 수업 시작의 사실(spec 설계 3)", () => {
  it("AC-27c 만남 문장은 0번 · 1번 · 여러 번이 시제품(r2StartMessageOf)과 글자까지 같다", () => {
    expect(chatMetSentenceOf(0)).toBe(
      "This is your first chat with this child.",
    );
    expect(chatMetSentenceOf(1)).toBe(
      "You and this child have chatted 1 time before.",
    );
    expect(chatMetSentenceOf(7)).toBe(
      "You and this child have chatted 7 times before.",
    );
    for (const met of [0, 1, 2, 12]) {
      const clock = { weekday: "Friday", dayPart: "afternoon" } as const;
      expect(chatStartLineOf({ clock, met })).toBe(
        r2StartMessageOf({ now: "Friday afternoon", met }),
      );
      expect(msg({ kind: "start", clock, met })).toBe(
        r2StartMessageOf({ now: "Friday afternoon", met }),
      );
    }
    expect(() => chatMetSentenceOf(-1)).toThrow(RangeError);
    expect(() => chatMetSentenceOf(1.5)).toThrow(RangeError);
  });

  it("AC-27c 때는 경계 시각(talk.chat_day_part_hours) 5 · 12 · 18 에서 바뀐다", () => {
    const hours = chatDayPartHoursOf(values);
    expect(hours).toEqual(values["talk.chat_day_part_hours"]);
    expect(CHAT_DAY_PARTS).toEqual(["morning", "afternoon", "evening"]);
    const [morning, afternoon, evening] = hours;
    expect(chatDayPartOf(morning - 1, hours)).toBe("evening");
    expect(chatDayPartOf(morning, hours)).toBe("morning");
    expect(chatDayPartOf(afternoon - 1, hours)).toBe("morning");
    expect(chatDayPartOf(afternoon, hours)).toBe("afternoon");
    expect(chatDayPartOf(evening - 1, hours)).toBe("afternoon");
    expect(chatDayPartOf(evening, hours)).toBe("evening");
    expect(chatDayPartOf(23, hours)).toBe("evening");
    expect(chatDayPartOf(0, hours)).toBe("evening");
    expect(() => chatDayPartOf(24, hours)).toThrow(RangeError);
  });

  it("AC-27c 요일 · 때는 가족 시간대(app.timezone)의 벽시계로 센다", () => {
    const hours = chatDayPartHoursOf(values);
    const zone = values["app.timezone"] as string;
    // 2026-11-13(금) 서울 12:00 · 11:59 · 18:00 · 다음 날(토) 05:00
    expect(chatClockOf(new Date("2026-11-13T03:00:00Z"), zone, hours)).toEqual({
      weekday: "Friday",
      dayPart: "afternoon",
    });
    expect(chatClockOf(new Date("2026-11-13T02:59:00Z"), zone, hours)).toEqual({
      weekday: "Friday",
      dayPart: "morning",
    });
    expect(chatClockOf(new Date("2026-11-13T09:00:00Z"), zone, hours)).toEqual({
      weekday: "Friday",
      dayPart: "evening",
    });
    expect(chatClockOf(new Date("2026-11-13T20:00:00Z"), zone, hours)).toEqual({
      weekday: "Saturday",
      dayPart: "morning",
    });
    // UTC 금요일 03:00 은 첫 경계 전이라 목요일 저녁이다
    expect(chatClockOf(new Date("2026-11-13T03:00:00Z"), "UTC", hours)).toEqual(
      { weekday: "Thursday", dayPart: "evening" },
    );
  });

  it("AC-27c 첫 경계 전(새벽)의 요일은 전날 요일이고 때는 evening 이다(토요일 00:00 · 02:00 · 04:59 → 금요일 저녁, 05:00 → 토요일 아침)", () => {
    const hours = chatDayPartHoursOf(values);
    const zone = values["app.timezone"] as string;
    const friday = { weekday: "Friday", dayPart: "evening" };
    // 서울 2026-11-14(토) 00:00 · 02:00 · 04:59 · 05:00
    expect(chatClockOf(new Date("2026-11-13T15:00:00Z"), zone, hours)).toEqual(
      friday,
    );
    expect(chatClockOf(new Date("2026-11-13T17:00:00Z"), zone, hours)).toEqual(
      friday,
    );
    expect(chatClockOf(new Date("2026-11-13T19:59:00Z"), zone, hours)).toEqual(
      friday,
    );
    expect(chatClockOf(new Date("2026-11-13T20:00:00Z"), zone, hours)).toEqual({
      weekday: "Saturday",
      dayPart: "morning",
    });
    // 일요일 새벽은 토요일 저녁이고, 월요일 새벽은 일요일 저녁이다(주의 끝을 넘어감)
    expect(
      chatClockOf(new Date("2026-11-14T16:30:00Z"), zone, hours).weekday,
    ).toBe("Saturday");
    expect(
      chatClockOf(new Date("2026-11-15T16:30:00Z"), zone, hours).weekday,
    ).toBe("Sunday");
    // 경계는 설정값을 그대로 쓴다(첫 경계 6시면 05:30 은 아직 전날)
    expect(
      chatClockOf(new Date("2026-11-13T20:30:00Z"), zone, [6, 12, 18]),
    ).toEqual(friday);
    expect(
      chatClockOf(new Date("2026-11-13T21:00:00Z"), zone, [6, 12, 18]),
    ).toEqual({ weekday: "Saturday", dayPart: "morning" });
  });

  it("AC-27c 경계 시각 설정은 0~23 의 오름차순 정수 셋이어야 하고, 아니면 CallSettingError 다", () => {
    expect(Object.keys(CHAT_MESSAGE_SETTING_SCHEMAS).sort()).toEqual([
      "talk.chat_day_part_hours",
      "talk.chat_unsure_confidence",
      "talk.chat_unsure_on_partial",
    ]);
    for (const bad of [
      undefined,
      [5, 12],
      [5, 12, 18, 20],
      [12, 5, 18],
      [5, 5, 18],
      [5, 12, 24],
      [5.5, 12, 18],
      "5,12,18",
    ])
      expect(() =>
        chatDayPartHoursOf({ ...values, "talk.chat_day_part_hours": bad }),
      ).toThrow(CallSettingError);
  });
});

describe("AC-27c 입력 줄 · 돌아옴 · 사실 줄(spec 설계 3)", () => {
  it("AC-27c 입력 줄 여섯 꼴(말함 · 모름 단추 · 누르지 않음 · 눌렀으나 듣지 못함 · 더 이야기하기 · 인식기 알림이 붙은 말함)", () => {
    expect(msg(speech("I go to the sea."))).toBe(
      'Child (speech-to-text): "I go to the sea."',
    );
    expect(msg({ kind: "dont_know" })).toBe(
      '(The child pressed the "I don\'t know" button.)',
    );
    expect(msg({ kind: "quiet" })).toBe(
      "(The child did not press the talk button.)",
    );
    expect(msg({ kind: "not_heard" })).toBe(
      "(The child pressed the talk button, but the app could not hear any words.)",
    );
    expect(msg({ kind: "more" })).toBe("(The child chose to talk more.)");
    expect(
      msg({
        kind: "speech",
        heard: "I see sea.",
        note: { alternative: "I see." },
      }),
    ).toBe(
      'Child (speech-to-text): "I see sea."\n(The recognizer was unsure about this. It may also have been: "I see.")',
    );
    expect(msg({ kind: "speech", heard: "I see sea.", note: {} })).toBe(
      'Child (speech-to-text): "I see sea."\n(The recognizer was unsure about this.)',
    );
    // 시제품의 같은 꼴과 글자까지 같다(말함 · 모름 · 알림 두 꼴)
    expect(msg(speech("Hi."))).toBe(qChildMessageOf("speak", "Hi."));
    expect(msg({ kind: "dont_know" })).toBe(qChildMessageOf("dont_know", ""));
    expect(
      msg({ kind: "speech", heard: "Hi.", note: { alternative: "High." } }),
    ).toBe(qChildMessageOf("speak", "Hi.", { unsure: true, alt: "High." }));
    expect(msg({ kind: "speech", heard: "Hi.", note: {} })).toBe(
      qChildMessageOf("speak", "Hi.", { unsure: true }),
    );
  });

  it("AC-27c 조용함 입구와 말소리 없음 두 번의 차례는 서로 다른 입력 줄을 받는다", () => {
    expect(chatInputLineOf({ kind: "quiet" })).not.toBe(
      chatInputLineOf({ kind: "not_heard" }),
    );
    // 시제품의 '아무 말도 하지 않음' 한 꼴은 쓰지 않는다
    for (const kind of ["quiet", "not_heard"] as const)
      expect(chatInputLineOf({ kind })).not.toBe("(The child said nothing.)");
  });

  it("AC-27c 짧은 준비 뒤 대화로 돌아오는 차례는 입구 메시지 한 줄이다", () => {
    expect(msg({ kind: "back" })).toBe(
      "(The child is back from a short word practice in the app.)",
    );
  });

  it("AC-27c 사실 줄 넷의 글", () => {
    expect(chatFactLineOf({ kind: "prep_next" })).toBe(
      "After your turn the app does a short word practice with the child, and then your chat goes on.",
    );
    expect(chatFactLineOf({ kind: "ko_help", taught: "I like cats." })).toBe(
      "Korean help before this answer: taught 'I like cats.'",
    );
    expect(chatFactLineOf({ kind: "ko_help", taught: null })).toBe(
      "Korean help before this answer: meaning only",
    );
    expect(chatFactLineOf({ kind: "ko_help", taught: "  " })).toBe(
      "Korean help before this answer: meaning only",
    );
    expect(chatFactLineOf({ kind: "closing" })).toBe(
      "This is the closing turn. After your turn the app shows the buttons 'talk more' and 'finish'. If the child chooses 'talk more', the chat goes on from here. If the child finishes, the app says goodbye, so do not say goodbye yet. In your own words, ask the child if they want to talk more.",
    );
    // 앞 두 문장은 지금 새 방식의 마무리 줄과 글자까지 같다(I-7)
    expect(chatFactLineOf({ kind: "closing" })).toMatch(
      /^This is the closing turn\. After your turn the app shows the buttons 'talk more' and 'finish'\. /,
    );
    // C243 보완 8 (4): 판 4 의 줄에서 두 단추 문장 바로 뒤에 '더 이야기하기면 여기서 이어짐' 한 문장만 더했다
    // C243 보완 9 (1): 판 5 의 줄에서 넷째 문장 끝 '아직 작별하지 않음'과 '제 말로 더 이야기할지 물음' 한 문장만 더했다
    // C258: 판 6 의 줄에서 넷째 문장의 '짧은 정리'만 뺐다(판 7)
    const v6 = chatFactLineOf({ kind: "closing" }).replace(
      C258.closing.new,
      C258.closing.old,
    );
    expect(v6).toBe(C243_9.closing.new);
    const v5 = v6
      .replace(", so do not say goodbye yet.", ".")
      .replace(
        " In your own words, ask the child if they want to talk more.",
        "",
      );
    expect(v5).toBe(C243_9.closing.old);
    expect(v5.replace(` ${TALK_MORE_SENTENCE}`, "")).toBe(C243_8.closing.old);
    expect(chatFactLineOf({ kind: "last_turn" })).toBe(
      "This is the last turn of today's chat. After your turn the app ends the chat.",
    );
  });

  it("AC-27c 사실 줄은 입력 줄 앞에 한 줄로 두고 줄을 바꿔 입력 줄을 두며, 여럿이면 한 번씩 두고 한국어 도움 줄은 맨 뒤(입력 줄 바로 앞)다", () => {
    expect(msg(speech("Yes."), [{ kind: "closing" }])).toBe(
      `${chatFactLineOf({ kind: "closing" })}\nChild (speech-to-text): "Yes."`,
    );
    expect(
      msg({ kind: "quiet" }, [
        { kind: "last_turn" },
        { kind: "ko_help", taught: null },
        { kind: "last_turn" },
      ]),
    ).toBe(
      [
        "This is the last turn of today's chat. After your turn the app ends the chat.",
        "Korean help before this answer: meaning only",
        "(The child did not press the talk button.)",
      ].join("\n"),
    );
    // 마무리 줄과 함께 와도 한국어 도움 줄이 아이 말 줄 바로 앞이다(안내문 'before the child's words')
    expect(
      msg(speech("I like cats."), [
        { kind: "ko_help", taught: "I like cats." },
        { kind: "closing" },
      ]),
    ).toBe(
      [
        chatFactLineOf({ kind: "closing" }),
        "Korean help before this answer: taught 'I like cats.'",
        'Child (speech-to-text): "I like cats."',
      ].join("\n"),
    );
    expect(
      msg({ kind: "speech", heard: "Sea.", note: {} }, [{ kind: "prep_next" }]),
    ).toBe(
      [
        chatFactLineOf({ kind: "prep_next" }),
        'Child (speech-to-text): "Sea."',
        "(The recognizer was unsure about this.)",
      ].join("\n"),
    );
  });

  it("AC-27c 안전 상한 줄이 있으면 마무리 줄 · 짧은 준비 줄은 내지 않고, 한국어 도움 줄은 그대로 낸다(묶음 P3 chatFactsOf 와 같은 계약)", () => {
    const last = chatFactLineOf({ kind: "last_turn" });
    expect(
      msg(speech("Bye."), [
        { kind: "closing" },
        { kind: "prep_next" },
        { kind: "last_turn" },
      ]),
    ).toBe([last, 'Child (speech-to-text): "Bye."'].join("\n"));
    expect(
      msg({ kind: "quiet" }, [
        { kind: "prep_next" },
        { kind: "ko_help", taught: null },
        { kind: "closing" },
        { kind: "last_turn" },
      ]),
    ).toBe(
      [
        last,
        "Korean help before this answer: meaning only",
        "(The child did not press the talk button.)",
      ].join("\n"),
    );
    // 안전 상한 줄이 없으면 마무리 줄 · 짧은 준비 줄은 그대로 낸다
    expect(msg({ kind: "quiet" }, [{ kind: "closing" }])).toContain(
      chatFactLineOf({ kind: "closing" }),
    );
  });

  it("AC-27c C243 보완 8 (4): '더 이야기하기면 대화가 여기서 이어진다' 문장은 마무리 차례의 사실 줄에서만 붙는다", () => {
    // 마무리 줄이 있는 차례(입력 갈래와 상관없이)
    for (const input of [
      speech("Yes."),
      { kind: "quiet" } as const,
      { kind: "dont_know" } as const,
      { kind: "not_heard" } as const,
    ]) {
      expect(msg(input, [{ kind: "closing" }])).toContain(TALK_MORE_SENTENCE);
      expect(
        msg(input, [{ kind: "closing" }]).split(TALK_MORE_SENTENCE),
      ).toHaveLength(2);
    }
    // 다른 사실 줄 셋과 사실 줄 없는 차례 · 입구 줄에는 없다
    for (const fact of [
      { kind: "prep_next" },
      { kind: "ko_help", taught: "I like cats." },
      { kind: "ko_help", taught: null },
      { kind: "last_turn" },
    ] as const satisfies readonly ChatFact[])
      expect(chatFactLineOf(fact)).not.toContain(TALK_MORE_SENTENCE);
    for (const input of [
      speech("Yes."),
      { kind: "quiet" } as const,
      { kind: "more" } as const,
      { kind: "back" } as const,
    ]) {
      expect(msg(input)).not.toContain(TALK_MORE_SENTENCE);
      expect(
        msg(input, [{ kind: "prep_next" }, { kind: "ko_help", taught: null }]),
      ).not.toContain(TALK_MORE_SENTENCE);
    }
    // 안전 상한 차례는 마무리 줄을 내지 않으므로 그 문장도 없다
    expect(
      msg(speech("Bye."), [{ kind: "closing" }, { kind: "last_turn" }]),
    ).not.toContain(TALK_MORE_SENTENCE);
  });

  it("AC-27c 말함 입력의 들린 글이 비었거나 공백뿐이면 던진다(빈 말은 서버가 '눌렀으나 듣지 못함'으로 보낸다)", () => {
    for (const heard of ["", "   ", "\n"]) {
      expect(() => chatInputLineOf(speech(heard))).toThrow(RangeError);
      expect(() => msg(speech(heard), [{ kind: "closing" }])).toThrow(
        RangeError,
      );
    }
  });

  it("AC-27c 'Goal words' · 'Child turn' · 'Help you gave' · 'Status' 줄은 어느 차례에도 없다", () => {
    const clock = { weekday: "Monday", dayPart: "evening" } as const;
    const inputs: ChatInput[] = [
      { kind: "start", clock, met: 3 },
      speech("I eat rice."),
      { kind: "speech", heard: "I eat rice.", note: { alternative: "Ice." } },
      { kind: "dont_know" },
      { kind: "quiet" },
      { kind: "not_heard" },
      { kind: "more" },
      { kind: "back" },
    ];
    const facts: ChatFact[] = [
      { kind: "prep_next" },
      { kind: "ko_help", taught: "I eat." },
      { kind: "closing" },
      { kind: "last_turn" },
    ];
    const all: ChatUserMessage[] = inputs.flatMap((input) => [
      { facts: [], input },
      { facts, input },
    ]);
    for (const message of all) {
      const text = chatUserMessageOf(message);
      for (const banned of [
        "Goal words",
        "Child turn",
        "Help you gave",
        "Status",
        "Sound note",
        "model sentence",
      ])
        expect(text).not.toContain(banned);
    }
  });
});

describe("AC-27c 대화 기록(spec 설계 2 '대화 기록')", () => {
  const RAW = JSON.stringify({
    listen_sentence: "",
    say: "Wow, a cat! Tell me your address. I love cats.",
    say_ko: "와, 고양이! 나는 고양이가 좋아.",
    wrap_up: false,
  });

  it("AC-27c 앞 차례의 assistant 칸은 응답 JSON 원문 그대로다(앱이 붙인 기다림 줄은 넣지 않음)", () => {
    expect(talkChatAssistantOf(RAW, [])).toBe(RAW);
    const messages = talkChatMessages(
      chatInput({
        history: [
          { user: "(The chat starts now.)", assistant: RAW },
          { user: 'Child (speech-to-text): "Cat."', assistant: RAW },
        ],
        message: { facts: [], input: speech("I like cats.") },
      }),
    );
    expect(messages).toEqual([
      { role: "user", content: "(The chat starts now.)" },
      { role: "assistant", content: RAW },
      { role: "user", content: 'Child (speech-to-text): "Cat."' },
      { role: "assistant", content: RAW },
      { role: "user", content: 'Child (speech-to-text): "I like cats."' },
    ]);
  });

  it("AC-27c 안전 검사가 바꾼 문장이 있으면 그 문장만 실제로 나간 글로 넣고(칸 차례 그대로), 지운 문장은 빼다", () => {
    const replaced = talkChatAssistantOf(RAW, [
      { from: "Tell me your address.", to: "Let's talk about cats." },
    ]);
    expect(Object.keys(JSON.parse(replaced))).toEqual(TALK_CHAT_OUTPUT_FIELDS);
    expect(JSON.parse(replaced)).toEqual({
      ...JSON.parse(RAW),
      say: "Wow, a cat! Let's talk about cats. I love cats.",
    });
    const removed = talkChatAssistantOf(RAW, [
      { from: "Tell me your address.", to: "" },
    ]);
    expect(JSON.parse(removed).say).toBe("Wow, a cat! I love cats.");
    // 원문이 JSON 이 아니거나 바꿀 문장이 say 에 없으면 원문 그대로
    expect(talkChatAssistantOf("not json", [{ from: "a", to: "b" }])).toBe(
      "not json",
    );
    expect(talkChatAssistantOf(RAW, [{ from: "Nope.", to: "" }])).toBe(RAW);
  });

  it("AC-27c 바꾼 문장이 둘 이상이거나 say 의 맨 앞 · 맨 끝 문장이어도 그 문장들만 바뀐다", () => {
    const sayOf = (changes: { from: string; to: string }[]) =>
      JSON.parse(talkChatAssistantOf(RAW, changes)).say;
    // 둘 이상: 맨 앞은 바꾸고 가운데는 지움
    expect(
      sayOf([
        { from: "Wow, a cat!", to: "Oh, nice!" },
        { from: "Tell me your address.", to: "" },
      ]),
    ).toBe("Oh, nice! I love cats.");
    // 맨 앞 문장을 지움 · 맨 끝 문장을 지움 · 맨 끝 문장을 바꿈
    expect(sayOf([{ from: "Wow, a cat!", to: "" }])).toBe(
      "Tell me your address. I love cats.",
    );
    expect(sayOf([{ from: "I love cats.", to: "" }])).toBe(
      "Wow, a cat! Tell me your address.",
    );
    expect(sayOf([{ from: "I love cats.", to: "Cats are fun." }])).toBe(
      "Wow, a cat! Tell me your address. Cats are fun.",
    );
    // 셋 모두 바꿈
    expect(
      sayOf([
        { from: "Wow, a cat!", to: "A." },
        { from: "Tell me your address.", to: "B." },
        { from: "I love cats.", to: "C." },
      ]),
    ).toBe("A. B. C.");
  });
});

describe("AC-27c 같은 수업의 요청은 앞 차례 요청의 앞머리를 그대로 잇는다(프롬프트 캐시의 전제)", () => {
  it("AC-27c n−1 차례 요청의 system · messages 가 n 차례 요청의 앞머리와 글자까지 같다", () => {
    const name = "Jisu";
    const masker: Masker = (text) => ({
      text: text.replaceAll(name, "{NAME}"),
      names: text.includes(name) ? 1 : 0,
      contacts: 0,
    });
    const turns: ChatUserMessage[] = [
      {
        facts: [],
        input: {
          kind: "start",
          clock: { weekday: "Friday", dayPart: "afternoon" },
          met: 2,
        },
      },
      {
        facts: [{ kind: "prep_next" }],
        input: {
          kind: "speech",
          heard: `I am ${name}.`,
          note: { alternative: `I am ${name}s.` },
        },
      },
      { facts: [], input: { kind: "back" } },
      { facts: [], input: { kind: "quiet" } },
      {
        facts: [{ kind: "ko_help", taught: null }, { kind: "closing" }],
        input: speech("I go to the sea."),
      },
    ];
    const history: { user: string; assistant: string }[] = [];
    let previous: ReturnType<typeof buildAiRequest> | null = null;
    turns.forEach((message, n) => {
      const built = buildAiRequest(
        talkChatTurnSpec,
        chatInput({ history: [...history], message }),
        { config: CONFIG, masker, rules },
      );
      const messages = built.body.messages;
      expect(messages).toHaveLength(2 * n + 1);
      if (previous !== null) {
        expect(built.body.system).toBe(previous.body.system);
        const before = previous.body.messages;
        expect(messages.slice(0, before.length)).toEqual(before);
      }
      expect(JSON.stringify(built.body)).not.toContain(name);
      // 서버가 저장하는 대로: 보낸 사용자 메시지(가린 글) · 응답 JSON 원문
      const sent = messages.at(-1)?.content ?? "";
      history.push({
        user: sent,
        assistant: talkChatAssistantOf(
          JSON.stringify({ ...OUTPUT, say: `Turn ${n}. Nice!` }),
          [],
        ),
      });
      previous = built;
    });
  });
});

// ── 인식기 정보(spec 설계 11) ──────────────────────────────────────

const recRules = chatRecognizerRulesOf(values);
const threshold = recRules.unsureConfidence;
const below = Math.round((threshold - 0.1) * 100) / 100;

describe("AC-27l 인식기 정보와 알림 줄(spec 설계 11)", () => {
  it("AC-27l 인식기 정보 Zod: 확신 정도 0~1 · 다른 후보 글 · 중간 결과 표지, 다른 후보 글은 길이 상한 안", () => {
    const schema = chatRecognizerSchemaOf(20);
    expect(
      schema.safeParse({
        confidence: 0.42,
        alternative: "I see.",
        interimOnly: false,
      }).success,
    ).toBe(true);
    expect(schema.safeParse({}).success).toBe(true);
    expect(schema.safeParse({ confidence: null }).success).toBe(true);
    expect(schema.safeParse({ confidence: 1.2 }).success).toBe(false);
    expect(schema.safeParse({ confidence: -0.1 }).success).toBe(false);
    expect(schema.safeParse({ alternative: "x".repeat(21) }).success).toBe(
      false,
    );
    expect(schema.safeParse({ interimOnly: "yes" }).success).toBe(false);
  });

  it("AC-27l 설정: 문턱(talk.chat_unsure_confidence)과 중간 결과 알림 켬(talk.chat_unsure_on_partial, 기본 거짓)을 읽고, 틀리면 CallSettingError", () => {
    expect(recRules).toEqual({
      unsureConfidence: values["talk.chat_unsure_confidence"],
      unsureOnPartial: values["talk.chat_unsure_on_partial"],
    });
    expect(SPEC_DEFAULTS["talk.chat_unsure_on_partial"]).toBe(false);
    for (const [key, bad] of [
      ["talk.chat_unsure_confidence", 1.5],
      ["talk.chat_unsure_confidence", "0.5"],
      ["talk.chat_unsure_on_partial", "false"],
      ["talk.chat_unsure_on_partial", undefined],
    ] as const)
      expect(() => chatRecognizerRulesOf({ ...values, [key]: bad })).toThrow(
        CallSettingError,
      );
  });

  it("AC-27l 확신 정도가 문턱보다 낮으면 알림이 붙는다(후보 있음 · 없음 두 꼴)", () => {
    expect(
      chatRecognizerNoteOf(
        { confidence: below, alternative: "I see." },
        "I sea.",
        recRules,
      ),
    ).toEqual({ alternative: "I see." });
    expect(
      chatRecognizerNoteOf({ confidence: below }, "I sea.", recRules),
    ).toEqual({});
    // 다른 후보가 비었거나 들린 글과 같으면 첫 꼴이다
    expect(
      chatRecognizerNoteOf(
        { confidence: below, alternative: "  " },
        "I sea.",
        recRules,
      ),
    ).toEqual({});
    expect(
      chatRecognizerNoteOf(
        { confidence: below, alternative: " i SEA. " },
        "I sea.",
        recRules,
      ),
    ).toEqual({});
  });

  it("AC-27l 문턱 이상이거나 확신 정도가 없거나 0 이면, 중간 결과 사유도 서지 않을 때 알림이 붙지 않는다(다른 후보가 있어도)", () => {
    for (const rec of [
      { confidence: threshold, alternative: "I see." },
      { confidence: 0.99 },
      { alternative: "I see." },
      { confidence: null, alternative: "I see." },
      { confidence: 0, alternative: "I see." },
      {},
      { interimOnly: false },
    ])
      expect(chatRecognizerNoteOf(rec, "I sea.", recRules)).toBeNull();
    expect(chatRecognizerNoteOf(undefined, "I sea.", recRules)).toBeNull();
  });

  it("AC-27l 중간 결과만으로 끝난 말은 기본값(거짓)이면 알림이 없고, 참이면 확신 정도가 없어도 첫 꼴이 붙는다", () => {
    expect(
      chatRecognizerNoteOf({ interimOnly: true }, "I sea.", recRules),
    ).toBeNull();
    const on: ChatRecognizerRules = { ...recRules, unsureOnPartial: true };
    expect(chatRecognizerNoteOf({ interimOnly: true }, "I sea.", on)).toEqual(
      {},
    );
    // 중간 결과 갈래에는 다른 후보를 싣지 않는다(첫 꼴)
    expect(
      chatRecognizerNoteOf(
        { interimOnly: true, confidence: below, alternative: "I see." },
        "I sea.",
        on,
      ),
    ).toEqual({});
    expect(
      chatRecognizerNoteOf(
        { interimOnly: true, confidence: below, alternative: "I see." },
        "I sea.",
        recRules,
      ),
    ).toEqual({});
  });

  it("AC-27l 알림 판단을 지난 말 입력 줄은 들린 글 다음 줄에 알림을 둔다", () => {
    const note = chatRecognizerNoteOf(
      { confidence: below, alternative: "I see." },
      "I sea.",
      recRules,
    );
    expect(chatInputLineOf({ kind: "speech", heard: "I sea.", note })).toBe(
      'Child (speech-to-text): "I sea."\n(The recognizer was unsure about this. It may also have been: "I see.")',
    );
    expect(
      chatInputLineOf({ kind: "speech", heard: "I sea.", note: null }),
    ).toBe('Child (speech-to-text): "I sea."');
  });
});

describe("AC-27q 이름 자리 밖 아이 이름 없음(NFR-3)", () => {
  const name = "Jisu";
  const masker: Masker = (text) => ({
    text: text.replaceAll(name, "{NAME}"),
    names: text.includes(name) ? 1 : 0,
    contacts: 0,
  });

  it("AC-27q 가림은 이번 아이 말 · 인식기의 다른 후보 · 한국어 도움 표현에 걸리고, 안내문 · 요청 어디에도 아이 이름이 없다", () => {
    const built = buildAiRequest(
      talkChatTurnSpec,
      chatInput({
        history: [
          {
            user: 'Child (speech-to-text): "I am {NAME}."',
            assistant: JSON.stringify(OUTPUT),
          },
        ],
        message: {
          facts: [{ kind: "ko_help", taught: `${name} likes cats.` }],
          input: {
            kind: "speech",
            heard: `My name is ${name}.`,
            note: { alternative: `My name is ${name}s.` },
          },
        },
      }),
      { config: CONFIG, masker, rules },
    );
    const request = [
      built.body.system,
      ...built.body.messages.map((m) => m.content),
    ].join("\n");
    expect(request).not.toContain(name);
    expect(built.body.system).toBe(GOLDEN);
    expect(built.body.messages.at(-1)?.content).toBe(
      [
        "Korean help before this answer: taught '{NAME} likes cats.'",
        'Child (speech-to-text): "My name is {NAME}."',
        '(The recognizer was unsure about this. It may also have been: "My name is {NAME}s.")',
      ].join("\n"),
    );
    expect(built.body.cache_control).toBeDefined();
  });

  it("AC-27q 가림이 없는 입력(시작 · 입구 · 단추)은 그대로 간다", () => {
    for (const input of [
      {
        kind: "start",
        clock: { weekday: "Sunday", dayPart: "morning" },
        met: 2,
      },
      { kind: "back" },
      { kind: "more" },
      { kind: "quiet" },
      { kind: "not_heard" },
      { kind: "dont_know" },
    ] as ChatInput[]) {
      const built = buildAiRequest(
        talkChatTurnSpec,
        chatInput({ message: { facts: [], input } }),
        { config: CONFIG, masker: noMask, rules },
      );
      expect(built.body.messages).toEqual([
        { role: "user", content: chatInputLineOf(input) },
      ]);
    }
  });
});
