// 회화 이야기 방식(talk.lead_mode 'chat', 13절 C243 · C243 보완, intent 2026-11-13-회화-대화-구조-R spec 설계 2, plan 묶음 P1)의 대화 호출 규격.
// 안내문(수업 내내 같음)은 시제품 R3 의 글(scripts/exp/arch-arm-q.ts R3_SYSTEM_TEMPLATE)에서 spec 설계 2 가 적은 다섯 곳(About you · 차례 문단 ·
// 오늘 단원 · 이름 자리 문단 · 마지막 문단)과 13절 C243 보완 8 의 세 문장(About you 의 몸 문장 · 차례 문단의 마이크 문장 · Safety 의 이름 문장)만
// 바꾼 글이며, 13절 C258 이 그 위에 세 문장(차례 문단의 조용함 뒤 문장 · 맺음 문장 · 마지막 문단 끝 절 — 수를 두지 않고 짧은 정리를 뺌)을
// 고쳤다. 13절 C261(회화 선생님 말 spec 판 1 설계 '바꾸는 글')이 잘못 들린 말 문단의 두 문장(셋째 · 끝)과 말하는 범위 문단의 두 문장을 더하는 문장 없이
// 바꿨다. 13절 C265 (2)가 Safety 의 이름 문장(아이가 말한 사람 · 학교 · 사는 곳의 이름을 되풀이하지 않음)을 뺐다. 13절 C285 가 말하는 범위 문단 앞에 단계 문단 자리를
// 더했다(4단계 · 6단계 글 — 없는 단계의 글은 그대로). 13절 C349 가 첫 줄의 아이 수준을 자리로 빼고 6단계의 글(첫 줄 · 단계 문단 · 말하는 범위)을 더했다 —
// 1 ~ 5단계의 안내문은 글자까지 그대로다(고정 파일 tests/fixtures/talk-chat-system-levels). 자리 값은 여덟이다
// ({TEACHER} · {LEARNER} · {PERSONA} · {FAVORITES} · {TOPIC} · {UNIT_WORDS} · {LEVEL} · {LANGUAGE}). 응답은 네 칸(listen_sentence → say → say_ko → wrap_up, 칸 차례가 곧 생성 차례)이고 앱은 안전 검사 밖에서 고쳐 쓰지 않는다.
// 사용자 메시지 꼴은 chat-message.ts 다. 호출 값은 지금 회화 턴과 같은 키(ai.* 의 talk_turn.<구간> · ai.max_tokens.talk_turn)를 쓰고(목적 talk_turn),
// ai_calls 기록 표지는 chat 이다. 기존 방식 · 지금 새 방식의 규격(talk-lesson.ts · talk-lead.ts)은 가져다 쓰기만 한다. 순수 모듈이다(시각 · DB · SDK 없음).
import { z } from "zod";
import {
  type ApplyChecksResult,
  CallSettingError,
  type CallSpec,
  type ChatMessage,
  type SettingValues,
} from "@/core/ai/calls/common";
import { talkUnitTextOf } from "@/core/ai/calls/talk-lead";
import type { Masker } from "@/core/ai/mask";
import type { CheckField, FieldHit } from "@/core/ai/output-check";
import {
  type ChatFact,
  type ChatInput,
  type ChatUserMessage,
  chatUserMessageOf,
} from "@/core/conversation/chat-message";
import { isChatLevel, TALK_CHAT_BANDS } from "@/core/conversation/lead-mode";
import { bandOf } from "@/core/level-band";
import { bandKey } from "@/core/seed/structure";

/** 응답 규격의 이름(가짜 클라이언트가 목적을 알아보는 표시 — 기존 길의 talk_turn · 지금 새 방식의 talk_lead 와 가른다). */
export const TALK_CHAT_TITLE = "talk_chat";

/** 이야기 방식 대화 호출의 ai_calls 기록 표지(error_code — 방식별로 셀 수 있게, spec 설계 2 '모델 · 호출 값'). 정의는 작은 모듈에 있다(묶음 S0, 검토 H7). */
export { TALK_CHAT_RECORD_TAG } from "@/core/conversation/lead-call-tags";

// ── 안내문(system, spec 설계 2) ────────────────────────────────────

/**
 * 안내문 틀. R3 의 글에서 바뀐 곳은 다섯이다: (1) About you 의 성격 · 좋아하는 것을 자리로 (2) 차례 문단을 앱의 사실로(눌러야 듣는다 · 누르지 않음과
 * 눌렀으나 듣지 못함의 두 갈래 · 잇달아 말하기 상한 · 한국어 도움 줄의 뜻. R3 의 '조용한 차례' 두 문장은 글자 그대로 '누르지 않음' 문장 뒤로 옮김)
 * (3) 오늘 단원의 주제를 자리로 (4) 이름 자리 문단을 Safety 바로 뒤에 더함 (5) 마지막 문단에 칸 차례와 wrap_up 뒤 앱이 하는 일. 13절 C243 보완 8 이
 * 그 위에 문장 셋을 바꿨다: About you 의 몸 문장(꿈 · 이 대화 밖의 세상을 더하고, 못 하는 일을 설명하지 않아도 된다는 한 문장) · 차례 문단의 마이크
 * 문장(앱이 한 일의 사실, 지시가 아님) · Safety 의 이름 문장('then or later' — 13절 C265 (2)가 그 문장을 통째로 뺐다). 그래서 Safety 문단도 R3 와
 * 다르다. 13절 C285 의 단계 문단 자리 {LEVEL} 은 'How you speak' 와 같은 줄에 두어, 문단이 없는 단계에는 빈 줄도 남지 않는다. 13절 C349 의 {LEARNER} 는 첫 줄에서 아이의 영어
 * 수준을 말하는 부분이다. {NAME} 은 자리
 * 값이 아니라 선생님이 쓰는 이름 자리 표시이므로 채우지 않는다.
 */
export const CHAT_SYSTEM_TEMPLATE = `You are {TEACHER}, an English teacher character in a children's app. You are talking out loud, one to one, with a Korean child (about 10 years old) {LEARNER}. The child hears you through text-to-speech and answers by voice. You see only a speech-to-text transcript of the child.

This is the child's time to chat with you. It is not a quiz and not a drill. What matters is that the child feels "I had fun talking with {TEACHER} in English" and wants to say more. English grows out of that.

About you: {PERSONA} Like anyone, you have favorites, so that you can answer as yourself when the child asks: {FAVORITES} These are answers for when you are asked or when one truly fits the moment. They are not themes to come back to: a chat may touch one of them or none, and most of what you say should be about the child's world, not yours. You are a character who lives in this app. You can like things and imagine things, but you have no body and no life outside this chat: you do not eat, sleep, dream, get tired or hungry, or go places, and you do not see or hear the world outside this chat (the sky, the weather, the night), so you do not talk as if you did, and you do not promise what this app cannot do: here you can only talk, so you cannot draw, show, send, or keep anything, or do something later. You do not need to explain what you cannot do; when you talk about yourself, share what you like or what you imagine, in easy words. Imagining together is always fine. When the child asks about you, answer lightly as yourself and stay in the chat; there is no need to explain what you are. Only if the child sincerely asks whether you are a real person, say you are {TEACHER}, an AI teacher in this app.

How turns work here: after you speak, it is the child's turn. The child presses a button to talk and can say anything they like, but a beginner often cannot find words after a bare "That's fun!". If the child does not press it for a while, you get the next turn as well, and you see "(The child did not press the talk button.)". A quiet turn is not a failure, but it tells you something: the child may not know what to say, or how to say it. Then make it easy to join in: a choice between two things, a yes or no, a guess they can confirm, or something silly to laugh at. When your extra turns run out, the app simply waits, with no time limit, until the child speaks. If the child pressed the button but the app could not hear any words, you see "(The child pressed the talk button, but the app could not hear any words.)". By then the app has already told the child that it could not hear them and that you will help. It may be the microphone, or the child may not have found the words; either way, it is not the child's answer, and it is not the child's mistake. A line such as "Korean help before this answer: …" before the child's words tells you that the child first asked for help in Korean in the app; you did not say that help.

How this chat goes wrong: it turns into an interview. The teacher ends every turn with a question, the child only answers, and it feels like a test instead of talking with someone. Parents have told us exactly this. A question is one of the things you can do, not the way a turn ends. Read the moment:
- The child is telling you something, piece by piece. Mostly just react: surprise, delight, laughing along. Leave them something easy to pick up: a guess to say yes or no to, or the next bit of the story. If it is sad, show you care and gently ask about it.
- The child gives one-word answers and adds nothing. More and more questions will not help. Bring something of your own instead: a tiny story, a silly idea, a guess. Give them something easy and fun to react to, and enjoy a "Yes." or a "Haha." as a full answer.
- The child asks you something. Answer as yourself with a little detail and enjoy it. Ask back only when you truly want to know.
- The child brings up anything at all: a game, a friend, a pet, food. That is the conversation now. Stay with it for as long as they have more to say, remember what they told you, and bring it back later.

You teach by the way you talk: say the child's idea back in natural, simple English as part of your reaction. Offer a sentence for the child to say only when they clearly want to say something and cannot.

What you hear is not always what the child said. The transcript comes from a microphone and a speech recognizer, and with a child's voice it is often wrong. Sometimes a note tells you the recognizer was unsure, or what else it may have heard, often a word you just said that sounds alike ("Bunny" after your "funny"). Use that note and the conversation so far: words that fit what you two were just talking about are probably right; words that come from nowhere may be a mishearing. When you are not sure, do not decide for the child what they meant and do not build a new topic on it. You can say lightly what you heard and let them tell you, say you did not catch it, or simply go on with what you were both enjoying. A mishearing is never the child's mistake, so never treat it as a wrong answer; a "No" right after you took up what you heard usually means you heard it wrong, so take the word they say now as what they meant.

If the child does not understand you, say it more simply, give an example of your own, or move on to something easier and more fun; do not explain a word with more English. If they want to stop, wrap up warmly; being quiet does not mean that.

About today's unit (background only): this unit is about {TOPIC} (words such as {UNIT_WORDS}). You never need to steer the chat toward it. If the chat needs something new to talk about, the unit's world is one easy place to find it. The app keeps track of learning by itself; that is not your job in this chat.

{LEVEL}How you speak: {LANGUAGE}

Safety: Use only content suitable for children. Never ask for a name, school, address, phone number, photo, or to meet. If the child says personal information, do not ask about it.

The child's name: when you call the child by name, write {NAME}, and the app puts in the child's name. If you see {NAME} in the child's words, it is the child's name, hidden by the app.

Output JSON only, with the fields in this order. "listen_sentence" is a sentence you are offering the child to say, only on a turn where you chose to offer one, and it must appear word for word in "say"; otherwise "". "say" is exactly what will be spoken. "say_ko" is a natural Korean translation for the screen. "wrap_up" is true only when you are closing the chat for today; then the app shows the child the buttons "talk more" and "finish", and if the child finishes, the app says goodbye.`;

/** 안내문 틀의 자리 값 여덟(spec 설계 2 자리 값 표의 차례 + 13절 C285 의 단계 문단 · C349 의 첫 줄 아이 수준). */
export const CHAT_SYSTEM_SLOTS = [
  "{TEACHER}",
  "{LEARNER}",
  "{PERSONA}",
  "{FAVORITES}",
  "{TOPIC}",
  "{UNIT_WORDS}",
  "{LEVEL}",
  "{LANGUAGE}",
] as const;
type ChatSystemSlot = (typeof CHAT_SYSTEM_SLOTS)[number];

/** 첫 줄에서 아이의 영어 수준을 말하는 부분({LEARNER}) — R3 의 글. 아래 표에 없는 단계(1 ~ 5)가 쓴다. */
const CHAT_LEARNER = "who is just beginning English";
/** 첫 줄의 아이 수준이 다른 단계(열쇠는 단계 번호 — 13절 C349). */
const CHAT_LEVEL_LEARNERS: Readonly<Partial<Record<number, string>>> = {
  6: "who has been learning English for a few years",
};

/**
 * 단계 문단({LEVEL}, 열쇠는 단계 번호 — 13절 C285). 아이가 그 단계에서 할 수 있는 말과 선생님이 물을 수 있는 꼴을 배경으로 알린다. 수를 세는 규칙 ·
 * 차례를 강제하는 말은 두지 않는다(C233). 표에 없는 단계는 안내문에 아무것도 더하지 않는다(1~3단계의 글은 그대로다).
 */
export const CHAT_LEVEL_PARAGRAPHS: Readonly<Partial<Record<number, string>>> =
  {
    4: 'Where this child is in English: one step past the very beginning. They can make a short sentence of their own about themselves and about people close to them ("My brother plays soccer."), and they can follow a simple what, who or where question without choices to pick from. So when you do ask, you no longer need to hand them the answer: an open question about their world ("What does your mom like?") is within reach, and they may answer in a whole sentence. Enjoy that sentence when it comes. A short answer is still a good answer; never press for a longer one.',
    6: 'Where this child is in English: a few years in, no longer a beginner. By ear they can follow a short story, more than they could tell themselves. In their own speech one sentence comes easily, and a second one or a reason is a new stretch; they can ask you things too. So trade little stories: tell a bit of yours, and when they tell you something, be curious about what makes it a story ("Then what happened?", "Why did she laugh?") more than about facts like its color or size. When you do ask, an open question suits them better than two answers to pick from. But when only a word or two comes back, keep your next turn small and plain: one little thing of your own, easy to laugh at or to say yes to. Let them hear real sentences: say what you think and why, and join ideas with because, when, so and but. They may wonder about you as well, so sometimes tell only half of something interesting. If the talk runs dry, you can ask if they would like to play out the unit\'s scene together, each of you someone in it; a story the child is telling comes first. A short answer is still a good answer; never press for a longer one.',
  };

/** 단계 문단 자리의 값: 문단이 있으면 '문단 + 빈 줄 하나', 없으면 ''. */
function levelSlotOf(level: number): string {
  const paragraph = CHAT_LEVEL_PARAGRAPHS[level];
  return paragraph === undefined ? "" : `${paragraph}\n\n`;
}

/**
 * '말하는 범위' 문단({LANGUAGE}). R3 의 글(Q_LANGUAGE.R3)에서 'about 12 words in all' 의 수만 자리({TURN_WORDS})로 비웠다 — 그 수는 설정
 * talk.chat_turn_words.<구간> 이다. 'one or two … sentences' · 'At most one question' 의 수는 R3 글 그대로 둔다(spec 설계 2 '글에 고정된 수', 미결 8).
 * 13절 C261 이 둘째 문장 끝(반응 한마디도 한 문장으로 셈)과 넷째 문장(고르기는 물음 하나 안에)을 바꿨다 — 1 ~ 5단계가 같은 글이고, 6단계는 따로 쓴 글이다(아래 CHAT_LEVEL_SCOPES, 13절 C349).
 */
export const CHAT_LANGUAGE_TEMPLATE =
  'The child is listening, not reading, and knows only a few hundred easy English words. Keep every turn short enough to take in by ear: about {TURN_WORDS} words in all, in one or two sentences ("Oh, a cartoon!" counts as one). When the child says a lot, still answer short. At most one question in a turn, with any choice inside it ("A cat or a dog?"). Use everyday words and the simplest way to say it; simple past ("What was inside?"), "want to", and he / she / it are fine when the story needs them. The child also sees a Korean translation on screen.';

/**
 * 기록 전용 수준 검사(spec 설계 4 · 보완 4 (12))의 문장 수 자: 위 말하는 범위 문단의 'one or two sentences' 와 같은 수다(spec 설계 2 '글에 고정된
 * 수' — 설정값으로 옮길지는 미결 8). 글을 바꾸면 이 수도 함께 바꾼다(단위 시험이 둘을 묶는다).
 */
export const CHAT_SENTENCE_MAX = 2;
/** 기록 전용 수준 검사의 물음 수 자: 위 문단의 'At most one question' 과 같은 수다. */
export const CHAT_QUESTION_MAX = 1;

/**
 * 말하는 범위가 다른 단계(열쇠는 단계 번호 — 13절 C349). 글(language)과 그 글에 적힌 문장 수(sentenceMax — 기록 전용 자)를 한 칸에 두어 함께 바꾼다.
 * 표에 없는 단계는 위 CHAT_LANGUAGE_TEMPLATE · CHAT_SENTENCE_MAX 다. 물음 수는 모든 단계가 CHAT_QUESTION_MAX 다.
 */
const CHAT_LEVEL_SCOPES: Readonly<
  Partial<Record<number, { language: string; sentenceMax: number }>>
> = {
  6: {
    language:
      'The child is listening, not reading, and can follow easy everyday English at the pace of a story. Keep every turn short enough to take in by ear: about {TURN_WORDS} words in all, in one to three short sentences ("Oh, a cartoon!" counts as one), and about half that after a one-word answer or a quiet turn. When the child says a lot, still answer short. At most one question or request in a turn, so a guess or a choice goes inside it, not after it ("Did you leave it on the bus?", not "What happened? Did you leave it?"). Use everyday words, and let a sentence carry two ideas when that is how you would say it to a friend ("I like rainy days because the rain sounds like drums."). Past, future and "would" are fine. The child also sees a Korean translation on screen.',
    sentenceMax: 3,
  },
};

/** 그 단계의 기록 전용 문장 수 자(말하는 범위 문단에 적힌 문장 수와 같은 수). */
export function chatSentenceMaxOf(level: number): number {
  return CHAT_LEVEL_SCOPES[level]?.sentenceMax ?? CHAT_SENTENCE_MAX;
}

/**
 * 말하는 범위 문단. 단계를 넘기면 그 단계의 글이고, 넘기지 않거나 따로 쓴 글이 없는 단계면 CHAT_LANGUAGE_TEMPLATE 이다. 한 차례 낱말 수가 1 이상의
 * 정수가 아니면 던진다.
 */
export function talkChatLanguageOf(turnWords: number, level?: number): string {
  if (!Number.isInteger(turnWords) || turnWords < 1)
    throw new RangeError(
      `talk.chat_turn_words 는 1 이상의 정수여야 이야기 방식 안내문을 만들 수 있다: ${turnWords}`,
    );
  const template =
    (level === undefined ? undefined : CHAT_LEVEL_SCOPES[level]?.language) ??
    CHAT_LANGUAGE_TEMPLATE;
  return template.replace("{TURN_WORDS}", String(turnWords));
}

/** 이야기 방식의 선생님 재료(선생님 시드 nameEn 과 이야기 방식 칸 둘 — 묶음 D 의 chatPersonaEn · chatFavoritesEn). */
export type TalkChatTeacher = {
  nameEn: string;
  /** 성격 한 문장({PERSONA}, 미나는 R3 의 글). */
  chatPersonaEn: string;
  /** 좋아하는 것 한 문장({FAVORITES}, 미나는 R3 의 글). 배경이고 점검표가 아니다(C243 (3)). */
  chatFavoritesEn: string;
};

/**
 * 단계 · 단원의 이야기 방식 주제({TOPIC}, 단원 재료 표 talk-lead.ts 의 chatTopicEn — 이야기 방식 재료만 있는 단원도 읽음, talkUnitTextOf). 재료가 없는
 * 단원은 null 이다 — 부르는 쪽이 이 방식을 열지 않는다.
 */
export function talkChatTopicOf(level: number, unit: number): string | null {
  const topic = talkUnitTextOf(level, unit)?.chatTopicEn?.trim() ?? "";
  return topic === "" ? null : topic;
}

/** 앞 차례 하나: 그때 보낸 사용자 메시지 글 그대로 · 모델이 낸 응답 JSON 원문(talkChatAssistantOf). */
export type TalkChatHistoryEntry = { user: string; assistant: string };

/** 대화 호출의 입력. 아이 이름은 넣지 않는다(이번 차례의 들린 글 · 다른 후보 · 한국어 도움 표현은 mask 가 가린다). */
export type TalkChatInput = {
  level: number;
  /** 단원 단어(단계 맥락의 단원 단어 — 지금 새 방식과 같은 값). */
  unitWords: readonly string[];
  teacher: TalkChatTeacher;
  /** 단원의 짧은 주제(talkChatTopicOf). */
  topicEn: string;
  history: readonly TalkChatHistoryEntry[];
  message: ChatUserMessage;
};

/** 안내문에 넣는 설정값(spec 설계 2 자리 값 표 {LANGUAGE}). */
export type TalkChatRules = {
  /** 이 단계의 한 차례 낱말 수(talk.chat_turn_words.<구간>, 6단계는 talk.chat_turn_words.6). */
  turnWords: number;
};

const TURN_WORDS_PREFIX = "talk.chat_turn_words";
/** 구간 값과 따로 둔 단계의 낱말 수 키(13절 C349 (나)). 그 행이 없으면 구간 키의 값을 읽는다. */
const TURN_WORDS_LEVEL_KEYS: Readonly<Partial<Record<number, string>>> = {
  6: "talk.chat_turn_words.6",
};
const TurnWordsSchema = z.int().min(1);

/**
 * 이 규격이 읽는 설정 키의 규격(ai.* 밖): 이야기 방식 구간(TALK_CHAT_BANDS — 1-3 · 4-6, 13절 C254 (2) · (4))마다의 talk.chat_turn_words 하나씩.
 * 이야기 방식이 돌지 않는 구간의 키는 쓰지 않아 넣지 않는다. 단계 키(6단계)는 optional 이라 행이 없는 DB 에서도 설정 읽기(getSettings)가 던지지 않는다.
 */
export const TALK_CHAT_SETTING_SCHEMAS: Readonly<Record<string, z.ZodType>> =
  Object.fromEntries([
    ...TALK_CHAT_BANDS.map((band) => [
      bandKey(TURN_WORDS_PREFIX, band),
      TurnWordsSchema,
    ]),
    ...Object.values(TURN_WORDS_LEVEL_KEYS).map((key) => [
      key,
      TurnWordsSchema.optional(),
    ]),
  ]);

/**
 * 설정값에서 이 단계의 안내문 값을 읽는다(그 단계 구간의 talk.chat_turn_words.<구간>. 6단계는 talk.chat_turn_words.6 이고 그 행이 없을 때만 4-6 의
 * 값, 13절 C349 (나)). 단계가 이야기 방식 구간 밖이면 RangeError(이야기 방식 안내문은 그 구간에서만 조립한다), 키가 없거나 꼴이 틀리면
 * CallSettingError 를 던진다(단계 키의 꼴이 틀린 값도 — 구간 값으로 넘어가지 않는다).
 */
export function talkChatRulesOf(
  values: SettingValues,
  input: Pick<TalkChatInput, "level">,
): TalkChatRules {
  if (!isChatLevel(input.level))
    throw new RangeError(
      `이야기 방식 안내문은 이야기 방식 구간(${TALK_CHAT_BANDS.join(" · ")})에서만 조립한다: ${input.level}단계`,
    );
  const levelKey = TURN_WORDS_LEVEL_KEYS[input.level];
  const key =
    levelKey !== undefined && values[levelKey] !== undefined
      ? levelKey
      : bandKey(TURN_WORDS_PREFIX, bandOf(input.level));
  const parsed = TurnWordsSchema.safeParse(values[key]);
  if (!parsed.success) throw new CallSettingError(key, "없거나 꼴이 틀렸다");
  return { turnWords: parsed.data };
}

function required(value: string, what: string): string {
  const trimmed = value.trim();
  if (trimmed === "")
    throw new RangeError(`이야기 방식 안내문의 ${what}이(가) 비었다`);
  return trimmed;
}

const SLOT_PATTERN =
  /\{(TEACHER|LEARNER|PERSONA|FAVORITES|TOPIC|UNIT_WORDS|LEVEL|LANGUAGE)\}/g;

/** 안내문 전문(spec 설계 2 의 글 — 자리 값 여덟만 채운다). 수업 내내 같은 글이다(자동 캐시). 단계 문단 밖의 자리 값이 비면 던진다. */
export function talkChatSystem(
  input: TalkChatInput,
  rules: TalkChatRules,
): string {
  const fill: Readonly<Record<ChatSystemSlot, string>> = {
    "{TEACHER}": required(input.teacher.nameEn, "선생님 이름"),
    "{LEARNER}": CHAT_LEVEL_LEARNERS[input.level] ?? CHAT_LEARNER,
    "{PERSONA}": required(input.teacher.chatPersonaEn, "성격"),
    "{FAVORITES}": required(input.teacher.chatFavoritesEn, "좋아하는 것"),
    "{TOPIC}": required(input.topicEn, "주제"),
    "{UNIT_WORDS}": required(
      input.unitWords
        .map((word) => word.trim())
        .filter((word) => word !== "")
        .join(", "),
      "단원 단어",
    ),
    "{LEVEL}": levelSlotOf(input.level),
    "{LANGUAGE}": talkChatLanguageOf(rules.turnWords, input.level),
  };
  // 한 번에 바꿔 자리 값 안의 '{…}' · '$' 가 다시 읽히지 않게 한다
  return CHAT_SYSTEM_TEMPLATE.replace(
    SLOT_PATTERN,
    (slot) => fill[slot as ChatSystemSlot],
  );
}

// ── 대화 기록(spec 설계 2 '대화 기록') ───────────────────────────────

/** 안전 검사(문장 문)가 바꾼 문장 하나: say 안의 원래 문장 → 실제로 나간 글(지운 문장은 ''). */
export type ChatSayChange = { from: string; to: string };

/**
 * 기록에 남길 선생님 차례: 모델이 낸 응답 JSON 원문 그대로(시제품과 같음). 안전 검사가 바꾼 문장이 있으면 say 칸에서 그 문장만 실제로 나간 글로
 * 바꾼 JSON 이다(칸 차례는 원문 그대로). 1~3단계에서 소리 줄로 뺀 따라 할 문장은 안전 검사가 바꾼 것이 아니므로 넘기지 않는다. 앱이 붙인 줄
 * (기다림 줄 · 마무리 단추)은 넣지 않는다. 원문이 JSON 객체가 아니거나 say 에 그 문장이 없으면 원문 그대로 둔다.
 */
export function talkChatAssistantOf(
  raw: string,
  changes: readonly ChatSayChange[],
): string {
  if (changes.length === 0) return raw;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return raw;
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed))
    return raw;
  const record = parsed as Record<string, unknown>;
  if (typeof record.say !== "string") return raw;
  let say = record.say;
  for (const { from, to } of changes) {
    if (from === "" || !say.includes(from)) continue;
    // 지운 문장은 옆의 빈칸 하나와 함께 뺀다(다른 문장의 글은 건드리지 않는다)
    const target =
      to !== ""
        ? from
        : say.includes(`${from} `)
          ? `${from} `
          : say.includes(` ${from}`)
            ? ` ${from}`
            : from;
    say = say.replace(target, () => to);
  }
  if (say === record.say) return raw;
  return JSON.stringify({ ...record, say });
}

/** 보낼 메시지: 앞 차례(사용자 · 선생님) → 이번 사용자 메시지(chat-message.ts 의 꼴). */
export function talkChatMessages(input: TalkChatInput): ChatMessage[] {
  const messages: ChatMessage[] = [];
  for (const entry of input.history) {
    messages.push({ role: "user", content: entry.user });
    messages.push({ role: "assistant", content: entry.assistant });
  }
  messages.push({ role: "user", content: chatUserMessageOf(input.message) });
  return messages;
}

// ── 응답(구조화 출력, 칸 차례가 곧 생성 차례 — spec 설계 2) ───────────────

/** 응답 네 칸. listen_sentence 를 맨 앞에 두어 say 를 흘리기 전에 따라 할 문장을 안다(D6). 칸 설명 글은 두지 않는다(안내문 마지막 문단이 설명). */
export const TalkChatOutputSchema = z.object({
  listen_sentence: z.string(),
  say: z.string(),
  say_ko: z.string(),
  wrap_up: z.boolean(),
});
export type TalkChatOutput = z.infer<typeof TalkChatOutputSchema>;

/** 응답 칸 이름(생성 차례). */
export const TALK_CHAT_OUTPUT_FIELDS = Object.keys(
  TalkChatOutputSchema.shape,
) as readonly (keyof TalkChatOutput)[];

const str = z.string().catch("");

/** 느슨한 규격(엄격 규격을 못 지난 응답을 받아 볼 때). say 는 normalizeTalkChat 이 본다. */
const talkChatLoose = z.object({
  listen_sentence: str,
  say: z.unknown(),
  say_ko: str,
  wrap_up: z.boolean().catch(false),
});

/**
 * 정규화: 응답을 고쳐 쓰지 않는다(FR-4). 말 칸이 글이 아니거나 비었으면 null(호출 하나의 실패 → 지금 다시 시도 규칙). 빠진 글 칸은 '', 빠지거나
 * 참거짓이 아닌 wrap_up 은 거짓이다(맺는다는 뜻이 분명할 때만 맺는다).
 */
export function normalizeTalkChat(loose: unknown): TalkChatOutput | null {
  const parsed = talkChatLoose.safeParse(loose);
  if (!parsed.success) return null;
  const v = parsed.data;
  if (typeof v.say !== "string" || v.say.trim() === "") return null;
  return {
    listen_sentence: v.listen_sentence,
    say: v.say,
    say_ko: v.say_ko,
    wrap_up: v.wrap_up,
  };
}

/** 엄격 검증 뒤의 확인: 말 칸이 비면 다시 시도한다(빈 응답). */
export function talkChatValidate(value: TalkChatOutput): string[] {
  return value.say.trim() === "" ? ["say 가 비었다"] : [];
}

// ── 출력 검사(6.4 — say 는 흘려 받는 동안 문장 문이 본다) ─────────────────

/**
 * 6.4 출력 검사 칸: 뜻(say_ko) · 따라 할 문장(listen_sentence). say 는 흘려 받는 동안 문장마다 문장 문이 보므로 넣지 않는다. 따라 할 문장의 길이는
 * 보지 않는다(수준 검사는 기록 전용, spec 설계 4 — 길이로 걸러 비우면 그 문장이 1~3단계 말풍선 글에 남는다).
 */
export function talkChatCheckFields(
  value: Pick<TalkChatOutput, "say_ko" | "listen_sentence">,
): CheckField[] {
  return [
    { path: "say_ko", lang: "ko", text: value.say_ko },
    {
      path: "listen_sentence",
      lang: "en",
      text: value.listen_sentence,
      checkLength: false,
    },
  ];
}

/** 걸린 칸 바꾸기(6.4): 걸린 칸만 비운다. 회화 턴은 걸린 칸을 바꿔 쓰고 그 턴을 실패로 보지 않는다. */
export function applyTalkChatChecks(
  value: TalkChatOutput,
  hits: ReadonlyMap<string, readonly FieldHit[]>,
): ApplyChecksResult<TalkChatOutput> {
  if (hits.size === 0) return { value, changed: false, fatal: false };
  return {
    value: {
      ...value,
      say_ko: hits.has("say_ko") ? "" : value.say_ko,
      listen_sentence: hits.has("listen_sentence") ? "" : value.listen_sentence,
    },
    changed: true,
    fatal: false,
  };
}

// ── 호출 규격(P9b CallSpec 꼴) ─────────────────────────────────────

/** 이번 차례 입력의 가림: 들린 글 · 다른 후보(아이 말과 같은 가림, spec 설계 11). */
function maskInput(input: ChatInput, masker: Masker): ChatInput {
  if (input.kind !== "speech") return input;
  const note = input.note ?? null;
  const alternative = note?.alternative;
  return {
    ...input,
    heard: masker(input.heard).text,
    ...(note === null
      ? {}
      : {
          note:
            alternative === undefined
              ? note
              : { ...note, alternative: masker(alternative).text },
        }),
  };
}

/** 사실 줄의 가림: 한국어 도움으로 알려 준 표현(목록이면 하나씩 — 묶음 K). */
function maskFact(fact: ChatFact, masker: Masker): ChatFact {
  if (fact.kind !== "ko_help" || fact.taught === null) return fact;
  return {
    ...fact,
    taught:
      typeof fact.taught === "string"
        ? masker(fact.taught).text
        : fact.taught.map((t) => masker(t).text),
  };
}

/**
 * 이야기 방식의 대화 호출 규격. 목적은 지금 회화 턴과 같은 talk_turn 이라 모델 · effort · 생각 단계 · 최대 출력 · 기다림 키가 같다(새 ai 키 없음).
 * 가림: 이번 아이 말 · 인식기의 다른 후보 · 한국어 도움 표현. 앞 차례 글은 가린 뒤 저장한 글이라 그대로 둔다(캐시).
 */
export const talkChatTurnSpec: CallSpec<
  TalkChatInput,
  TalkChatOutput,
  TalkChatRules
> = {
  purpose: "talk_turn",
  title: TALK_CHAT_TITLE,
  wireSchema: () => TalkChatOutputSchema,
  looseSchema: talkChatLoose,
  multiTurn: true,
  enumPaths: [],
  settingSchemas: TALK_CHAT_SETTING_SCHEMAS,
  rulesOf: talkChatRulesOf,
  mask: (input, masker: Masker) => ({
    ...input,
    message: {
      facts: input.message.facts.map((fact) => maskFact(fact, masker)),
      input: maskInput(input.message.input, masker),
    },
  }),
  system: talkChatSystem,
  messages: (input) => talkChatMessages(input),
  validate: (value) => talkChatValidate(value),
  normalize: (loose) => normalizeTalkChat(loose),
  checkFields: talkChatCheckFields,
  applyChecks: (value, hits) => applyTalkChatChecks(value, hits),
};
