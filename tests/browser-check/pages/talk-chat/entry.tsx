// 점검 틀: 이야기 방식 화면(회화 대화 구조 R plan 묶음 W — spec 설계 6 · 7 · 11). 실제 수업 틀(TalkLessonFrame — talk-frame · child-turn · tori ·
// talk-log)을 앱의 실제 스타일로 그리고, 서버 액션 · 턴 요청(fetch) · 음성(가짜 Web Speech)만 쪽 안의 가짜로 바꾼다. 장면은 열기 전에
// window.__chatConfig 로 서버 응답 · 끝 줄 신호 · 음성 대본을 정하고(addInitScript), 연 뒤 window.__chat 의 기록(턴 요청 · 힌트 · 설명 호출 ·
// 인식 객체의 maxAlternatives · 인식 세션이 열린 동안의 읽기)을 읽는다. 시계는 장면이 Playwright 가짜 시계로 움직인다.
// mode old 는 기존 두 방식의 화면(끝 줄 · 이어 하기 자료에 chat 칸이 없음)이다 — 고친 틀에서도 아무 기능이 켜지지 않는지 본다.
import { createRoot } from "react-dom/client";
import { TalkLessonFrame } from "@/components/conversation/talk-frame";
import {
  chatHintRecordOf,
  chatHintReplyOf,
} from "@/core/conversation/chat-hints";
import { chatListenLiteralOf } from "@/core/conversation/chat-reply";
import type { ChatEndSignal } from "@/core/conversation/chat-turn-core";
import type { LessonHintSpec } from "@/core/conversation/hints";
import { koAskSettingsFrom } from "@/core/conversation/ko-ask";
import { talkSpeechSettingsFrom } from "@/core/conversation/listen";
import { TALK_LOW_BAND } from "@/core/seed/structure";
import { discardSettingsFrom } from "@/core/speech/discard-settings";
import { speechSettingsFrom } from "@/core/speech/listen";
import type { SpeechScript } from "@/core/speech/script";
import { MIC_NOTICE_KEY } from "@/lib/mic-state";
import { installFakeWebSpeech } from "@/lib/speech/fake-web-speech";
import { TALK_KO_HELP_PATH } from "@/lib/talk-stream";
import type { TalkLessonView } from "@/server/conversation";
import levelSpecsSeed from "../../../../seed/level-specs.json";
import settingsSeed from "../../../../seed/settings.json";

/** 턴 요청 응답 하나. delayMs 는 첫 줄(또는 거절 · 오류 줄) 앞 늦춤(ms — 조용함 요청 뒤 기다림 칸 장면). */
type Reply = ReplyBody & { delayMs?: number };
type ReplyBody =
  /** 보통 응답: 선생님 문장 하나 · 뜻 · 끝 줄(신호는 chat 이 있으면 그것, 없으면 설정의 신호). */
  | {
      kind: "turn";
      chat?: ChatEndSignal | null;
      stuck?: number;
      choice?: "closing" | "suggestion" | null;
      /** 끝 줄의 대화 첫 질문 차례 값(짧은 준비 없는 이야기 방식 수업에서 참으로 남는 꼴). */
      firstQuestionDue?: boolean;
      /** 모든 줄(문장 · 뜻 · 끝 줄)을 한 덩이로 보냄(서버 다시 흘림 replayChat · 잡아 둔 줄과 끝 줄이 망에서 붙은 꼴 — 처리기가 한 번에 돎). */
      burst?: boolean;
      /**
       * 대화 중 짧은 준비를 연 차례(끝 줄의 prep — 화면이 자료를 다시 읽으면 할 일이 짧은 준비이고 쪽지 낱말은 없음, 그래서 쪽지가 곧바로 끝나
       * 토막 넘김을 부름). 토막 넘김은 이야기 방식이면 돌아옴(leadTurn back) 입구를, 기존 방식이면 새 선생님 행을 돌려준다(S5 fix 9 — m-2).
       */
      prep?: boolean;
    }
  /** 서버가 받지 않음(stale — 상한 등). */
  | { kind: "stale" }
  /**
   * 줄 없이 끊김(망 오류). saved 면 서버는 그 차례를 끝내 선생님 행을 저장했고(화면 자료가 새 행), orphan 이면 조용함 아이 행만 남겼다(화면 자료의
   * retryLead quiet).
   */
  | { kind: "offline"; saved?: boolean; orphan?: boolean }
  /** 선생님 줄 둘(문장 · 뜻)을 흘린 뒤 끝 줄 없이 끊김(서버는 그 차례를 저장함). */
  | { kind: "cut" }
  /** 안전 상한 차례: 문장 줄 없이 닫는 줄 하나(끝인사의 이름 자리 {NAME}). */
  | { kind: "close-safety" }
  /** 오류 줄. */
  | { kind: "error" }
  /** 'AI 쉬는 중'(쉼 줄). */
  | { kind: "resting" }
  /**
   * 참여 완료 뒤 쉬는 중 닫기(닫는 줄 close resting — 서버 lessonRestCloseLineOf 꼴). cfg.wrap 의 farewellOnly 가 참이면 이야기 방식 꼴(lines 빈 목록 ·
   * 표지), 아니면 기존 방식 꼴(되짚을 말 둘). 화면은 뒤이어 마무리 자료를 읽는다(readTalkLessonWrap — cfg.wrap 이 있으면 그 자료).
   */
  | { kind: "close-rest" }
  /** 끝 줄 없이 오래 기다림(응답이 오지 않음). */
  | { kind: "hang" };

type HintStep = { delayMs?: number; reply: unknown };

/**
 * 한국어 질문(POST /api/talk/ko-help) 응답 하나(묶음 5-다). reply 가 없으면 표현 답(ok · expression)이다. ok 의 help 는 지금 선생님 차례 번호 ·
 * 질문 글을 채워 돌려준다(help 칸은 덮어씀). offline 은 연결 끊김(fetch 가 던짐)이다.
 */
type KoStep = {
  delayMs?: number;
  reply?:
    | { t: "ok"; help?: Record<string, unknown> }
    | { t: "resting" | "stale" | "off" | "error" }
    | { t: "offline" };
};

type ChatConfig = {
  mode: "chat" | "old";
  /** 처음 자료 · 보통 응답의 끝 줄 신호(mode old 면 쓰지 않음). */
  signal: ChatEndSignal;
  /** 처음 자료의 이어진 막힘 수(stuckInSlot — 둘째 막힘 저절로 열림). */
  stuck: number;
  /** 선생님 읽기 한 번의 길이(ms, 가짜 읽어 주기). */
  readMs: number;
  /** 흘림 줄 사이(ms). */
  gapMs: number;
  /** speech.discard_mode(off · all). */
  discard: "off" | "all";
  /** 턴 요청마다 차례로 쓸 응답(모자라면 보통 응답). */
  replies: Reply[];
  /** 힌트 호출마다 차례로 쓸 응답(모자라면 보통 성공). */
  hints: HintStep[];
  /** 보통 힌트의 단 수(2 · 3) · 늦음(ms). */
  hintTiers: 2 | 3;
  hintDelayMs: number;
  /** 막힌 뒤 설명 응답: 늦음(ms) · 성공(글) 또는 실패. */
  explain: { delayMs: number; ok: boolean };
  /** 가짜 인식 대본(누름마다 차례로). */
  recognitions: SpeechScript["recognitions"];
  /** 처음 기록 칸의 지난 차례 쌍 수(넘김 장면). */
  pairs: number;
  /** 선생님 차례마다 붙일 따라 할 문장(1~3단계 소리 줄 — 없으면 null). */
  sound: string | null;
  /** 시드 설정값 가운데 장면이 바꿀 것(speech.deaf_detect 등). */
  settings: Record<string, unknown>;
  /** 처음 기록 칸의 아이 말(차례 i 의 글 — 모자라면 'I like it.', 정리의 반짝이는 줄 장면). */
  childTexts: string[];
  /**
   * 있으면 '그만하기'가 확인 쪽지 없이 이 오늘 쓸 말로 정리를 연다(stopTalkLesson ok — S5 fix 9 · D-8). 없으면 확인 쪽지(needs_confirm). farewellOnly 면
   * 이야기 방식의 마무리 자료(되짚을 말 빈 목록 · 표지 farewellOnly — 회화 수업 다듬기 묶음 B3 · 13절 C258)다. confirmFirst 면 확인하지 않은 첫
   * 그만하기는 확인 쪽지(needs_confirm)이고 확인한 그만하기만 받아들인다.
   */
  wrap: {
    words: string[];
    farewellOnly?: boolean;
    confirmFirst?: boolean;
  } | null;
  /** 수업 단계(1~3 이면 소리 줄 꼴 구간 TALK_LOW_BAND, 4 부터는 4-6 구간 — 한국어 도움의 가르친 표현 글을 보이는가). */
  level: number;
  /** 한국어 질문마다 차례로 쓸 응답(모자라면 표현 답). */
  koHelps: KoStep[];
  /**
   * 있으면 아이 차례 응답의 선생님 말이 이 글이다(4단계 장면 — 13절 C254). 따라 할 문장(listen)을 글에서 빼 소리 줄로 낼지는 서버와 같은 판단
   * (core chat-reply chatListenLiteralOf, 단계로 가름)으로 정한다: 빼는 단계(1~3단계)면 뺀 글 + 소리 줄, 아니면(4단계부터) 글 한 줄 그대로.
   */
  follow: { say: string; listen: string } | null;
  /** 있으면 막힌 뒤 고르기 물음 차례 꼴로 답한다(1~3단계 — 물음은 글에서 빼 소리 줄 answer 로, 뜻은 물음까지 담은 전체 뜻. 13절 C272). */
  choice: { say: string; ask: string; ko: string } | null;
  /**
   * 있으면 힌트 응답을 이 힌트 호출 출력(검사를 지난 세 칸)으로 core 의 단 만들기(chat-hints chatHintRecordOf · chatHintReplyOf)에 넣어 만든다 — 단
   * 차례 · 뜻 단의 영어 문장 거르기 · 문장 단의 듣기 단추가 단계 규격(시드 level-specs 의 회화 그 단계)대로다. 없으면 손으로 쓴 보통 힌트(hintTiers).
   */
  hintOutput: { hint_ko: string; hint_en: string; explain_ko: string } | null;
  /** 힌트 틀 단의 재료가 되는 단원 단어(hintOutput 과 함께 — 서버는 단원 규격의 단어). */
  unitWords: string[];
  /** 이어 열 때 되살릴 한국어 문답(화면 자료 koHelps — b5-fix2 장면 chat-ko-resume, 없으면 처음 여는 수업). */
  resumeKoHelps: TalkLessonView["koHelps"];
  /** 이 글의 읽기를 시작 전에 실패시킨다(times 번, error 는 onerror 의 코드 — interrupted · canceled 는 끊김, 그 밖은 들려주지 못함). */
  speakFails: { text: string; error: string; times: number }[];
  /** 마무리 자료 읽기(readTalkLessonWrap)의 늦춤(ms — 쉬는 중 닫는 줄을 받은 뒤 그 응답까지의 틈을 넓혀 층을 닫는 때를 본다, 묶음 C 고침 1). */
  wrapReadDelayMs: number;
};

const params = new URLSearchParams(location.search);
const given =
  (window as unknown as { __chatConfig?: Partial<ChatConfig> }).__chatConfig ??
  {};
const cfg: ChatConfig = {
  mode: (params.get("mode") as ChatConfig["mode"] | null) ?? "chat",
  signal: { quietSeconds: 8, hint: true, alternatives: 2 },
  stuck: 0,
  readMs: 600,
  gapMs: 100,
  discard: "off",
  replies: [],
  hints: [],
  hintTiers: 3,
  hintDelayMs: 1500,
  explain: { delayMs: 2000, ok: true },
  recognitions: [
    {
      events: [
        { at: 50, type: "start" },
        { at: 80, type: "audiostart" },
        { at: 300, type: "soundstart" },
        { at: 400, type: "speechstart" },
        {
          at: 900,
          type: "result",
          results: [{ transcript: "I like it", isFinal: true }],
        },
        { at: 950, type: "speechend" },
      ],
    },
  ],
  pairs: 3,
  sound: null,
  settings: {},
  childTexts: [],
  wrap: null,
  level: 3,
  koHelps: [],
  follow: null,
  choice: null,
  hintOutput: null,
  unitWords: [],
  resumeKoHelps: [],
  speakFails: [],
  wrapReadDelayMs: 0,
  ...given,
};
const chatMode = cfg.mode === "chat";

// ── 단계 규격(시드 level-specs 의 회화 그 단계 — 뜻 줄 · 힌트 단) ──
const levelSpec = (
  levelSpecsSeed as {
    levelSpecs: (LessonHintSpec & {
      area: string;
      level: number;
      koMeaning: boolean;
    })[];
  }
).levelSpecs.find((s) => s.area === "talk" && s.level === cfg.level);
if (!levelSpec) throw new Error(`시드에 회화 ${cfg.level}단계 규격이 없다`);
/** 뜻 줄을 보이는 단계인가(서버는 koMeaning 이 거짓이면 뜻 줄 · 기록 뜻을 보내지 않는다). */
const koMeaning = levelSpec.koMeaning;

// ── 설정(시드 값 그대로 — speech.discard_mode 만 장면이 정함) ──
const values = new Map<string, unknown>(
  (
    settingsSeed as { settings: { key: string; value: unknown }[] }
  ).settings.map((s) => [s.key, s.value]),
);
values.set("speech.discard_mode", cfg.discard);
for (const [key, value] of Object.entries(cfg.settings)) values.set(key, value);
const read = (key: string) => values.get(key);

// ── 기록 ──
type Rec = {
  at: number;
  body: Record<string, unknown>;
};
const SESSION = "00000000-0000-4000-8000-0000000000aa";
const TEACHER = {
  key: "mina",
  nameKo: "미나",
  introKo: "",
  traitsKo: [],
  greetingEn: "Hi!",
  color: { room: "#e8fbd8", accent: "#7cc35b" },
  modelPath: "",
  portraitPath:
    "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==",
  voice: { pitch: 1, prefer: [] },
};
const SENTENCES = [
  "That sounds fun!",
  "I went to the lake once.",
  "It was so sunny that day.",
  "Do you like the water?",
  "I like ducks a lot.",
];
const HINT_TEXT = [
  "나는 오리가 좋아요.",
  "I like ___.",
  "I like ducks, {NAME}.",
];

/** 지금 선생님 행 번호(처음 기록 칸의 지난 차례 뒤). */
let turnNo = cfg.pairs + 1;
/** 서버에 끊긴 조용함 아이 행이 남았는가(화면 자료의 retryLead quiet). */
let orphan = false;
/** 짧은 준비를 연 차례를 보냈고 아직 토막을 넘기지 않았는가(화면 자료의 할 일이 짧은 준비). */
let prepOpen = false;
/** 안전 상한 차례의 카드 끝인사(이름 자리). */
const FAREWELL = "Thank you for talking with me, {NAME}. Bye!";
let replyAt = 0;
let hintAt = 0;
const clock = () => performance.now();
const wait = (ms: number) =>
  new Promise<void>((resolve) => window.setTimeout(resolve, ms));

function lessonNext(
  no: number,
  stuck: number,
  choice: "closing" | "suggestion" | null,
) {
  return {
    segment: "talk",
    greetingDone: true,
    talkCount: no,
    choice,
    closingAsked: false,
    moreRound: 0,
    moreInRound: 0,
    targets: [],
    hints: [],
    flashDontKnow: false,
    silentBlocked: false,
    prep: null,
    firstQuestionDue: false,
    completed: false,
    stuckInSlot: stuck,
    turnNo: no,
  };
}

const chat = {
  cfg,
  requests: [] as Rec[],
  hintCalls: [] as Rec[],
  explainCalls: [] as Rec[],
  /** 인식 객체를 start 할 때의 maxAlternatives(차례대로). */
  maxAlts: [] as number[],
  /** 인식 세션이 열려 있는 수(start ~ end) · 읽기를 시작한 때 열린 세션이 없던 읽기의 글(세션 없이 읽음). */
  liveSessions: 0,
  bareReads: [] as { at: number; text: string }[],
  /** 시작 전에 실패시킨 읽기(cfg.speakFails). */
  failedReads: [] as { at: number; text: string; error: string }[],
  reads: [] as { at: number; text: string; live: number }[],
  router: { refresh: 0, push: [] as string[] },
  actions: [] as { at: number; name: string; input: unknown }[],
  pageErrors: [] as string[],
  /** 한국어 질문 요청(본문). */
  koCalls: [] as Rec[],
  /** 닫는 줄(t close)을 흘려 보낸 때(없으면 null — 묶음 C 고침 1). */
  closeLineAt: null as number | null,
  async action(name: string, input: unknown): Promise<unknown> {
    chat.actions.push({ at: clock(), name, input });
    if (name === "revealTalkLessonHint") {
      const body = (input ?? {}) as Record<string, unknown>;
      if (body.explain === true) {
        chat.explainCalls.push({ at: clock(), body });
        await wait(cfg.explain.delayMs);
        return cfg.explain.ok
          ? { ok: true, text: "선생님이 호수에 간 이야기를 했어요." }
          : { ok: false };
      }
      chat.hintCalls.push({ at: clock(), body });
      if (!chatMode) return { ok: false };
      const step = cfg.hints[hintAt];
      hintAt += 1;
      const tier = typeof body.tier === "number" ? body.tier : 0;
      await wait(step?.delayMs ?? cfg.hintDelayMs);
      if (step) return step.reply;
      if (cfg.hintOutput)
        return chatHintReplyOf({
          record: chatHintRecordOf({
            output: cfg.hintOutput,
            spec: levelSpec,
            unitWords: cfg.unitWords,
            lemmaOf: (surface) => surface.toLowerCase(),
          }),
          tier,
          retriesUsed: 0,
          retryMax: 1,
          aiResting: false,
        });
      const kinds =
        cfg.hintTiers === 3
          ? [
              { kind: "ko" },
              { kind: "frame" },
              { kind: "sentence", listen: true },
            ]
          : [{ kind: "ko" }, { kind: "sentence", listen: true }];
      const text =
        cfg.hintTiers === 3
          ? HINT_TEXT[tier]
          : [HINT_TEXT[0], HINT_TEXT[2]][tier];
      return text === undefined
        ? { ok: false, retry: false }
        : { ok: true, tiers: kinds, tier, text };
    }
    if (name === "loadTalkLessonView") return viewOf();
    if (name === "advanceTalkLesson") return advanceOf();
    if (name === "markTalkNotice") return { ok: true };
    if (name === "stopTalkLesson") {
      const confirmed = (input as { confirmed?: boolean } | undefined)
        ?.confirmed;
      return cfg.wrap && !(cfg.wrap.confirmFirst && confirmed !== true)
        ? { ok: true, wrap: wrapOf(cfg.wrap) }
        : { ok: false, reason: "needs_confirm" };
    }
    if (name === "readTalkLessonWrap") {
      if (cfg.wrapReadDelayMs > 0) await wait(cfg.wrapReadDelayMs);
      return cfg.wrap
        ? { ok: true, wrap: wrapOf(cfg.wrap) }
        : { ok: false, reason: "unavailable" };
    }
    if (name === "leaveTalkLesson") return { ok: true, closed: false };
    if (name === "talkClosingStatus") return { ok: true, closing: "none" };
    if (name === "reportSessionMic" || name === "recheckAiRest")
      return { ok: true };
    return { ok: false, reason: "unavailable" };
  },
};
(window as unknown as { __chat: typeof chat }).__chat = chat;
window.addEventListener("error", (e) =>
  chat.pageErrors.push(String(e.message)),
);

// ── 가짜 턴 요청(흘림 줄을 되돌려 틀기) ──
function streamOf(
  lines: object[],
  { cut, burst = false }: { cut: boolean; burst?: boolean },
) {
  const encoder = new TextEncoder();
  let i = 0;
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      await wait(cfg.gapMs);
      if (burst && i < lines.length) {
        controller.enqueue(
          encoder.encode(lines.map((l) => `${JSON.stringify(l)}\n`).join("")),
        );
        i = lines.length;
        return;
      }
      if (i >= lines.length) {
        if (cut) controller.error(new TypeError("network"));
        else controller.close();
        return;
      }
      const line = lines[i] as { t?: string };
      if (line.t === "close") chat.closeLineAt = clock();
      controller.enqueue(encoder.encode(`${JSON.stringify(line)}\n`));
      i += 1;
    },
  });
}

/** 선생님 말 줄: follow 가 있으면 서버와 같은 판단으로 따라 할 문장을 글에 두거나 소리 줄로 뺀다, 없으면 차례의 문장 하나. */
function sayLines(sentence: string): object[] {
  if (cfg.choice)
    return [
      { t: "s", en: cfg.choice.say },
      { t: "sound", kind: "answer", say: cfg.choice.ask, lead: { ask: true } },
    ];
  if (!cfg.follow) return [{ t: "s", en: sentence }];
  const { say, listen } = cfg.follow;
  const literal = chatListenLiteralOf(say, listen, cfg.level);
  if (literal === null) return [{ t: "s", en: say }];
  const rest = say.replace(literal, "").replace(/\s+/g, " ").trim();
  return [
    ...(rest === "" ? [] : [{ t: "s", en: rest }]),
    { t: "sound", kind: "model", say: literal },
  ];
}

function turnLines(reply: Extract<Reply, { kind: "turn" }>): object[] {
  turnNo += 1;
  if (reply.prep) prepOpen = true;
  const sentence = SENTENCES[(turnNo - 2) % SENTENCES.length] as string;
  const signal = reply.chat === undefined ? cfg.signal : reply.chat;
  return [
    ...sayLines(sentence),
    ...(koMeaning ? [{ t: "ko", ko: cfg.choice?.ko ?? "재미있겠다!" }] : []),
    ...(cfg.sound ? [{ t: "sound", kind: "model", say: cfg.sound }] : []),
    {
      t: "end",
      lesson: {
        ...lessonNext(turnNo, reply.stuck ?? 0, reply.choice ?? null),
        firstQuestionDue: reply.firstQuestionDue === true,
        ...(reply.prep ? { prep: ["duck"] } : {}),
      },
      ...(chatMode && signal ? { chat: signal } : {}),
    },
  ];
}

/** 표현 답(1~3단계는 글 없이 소리로만, 4단계부터 글과 읽기). */
const KO_TAUGHT = "I like ducks.";
const KO_TAUGHT_KO = "나는 오리를 좋아해.";
let koAt = 0;
async function koHelpReply(body: Record<string, unknown>): Promise<Response> {
  chat.koCalls.push({ at: clock(), body });
  const step = cfg.koHelps[koAt] ?? {};
  koAt += 1;
  await wait(step.delayMs ?? 800);
  const reply = step.reply ?? { t: "ok" };
  if (reply.t === "offline") throw new TypeError("network");
  const json =
    reply.t === "ok"
      ? {
          t: "ok",
          help: {
            turnNo,
            seq: koAt,
            question: String(body.question ?? ""),
            kind: "expression",
            sayKo: "'오리를 좋아해요'는 이렇게 말해요. 잘 듣고 따라 해 봐요.",
            teachEn: KO_TAUGHT,
            teachKo: KO_TAUGHT_KO,
            textShown: true,
            fallback: "none",
            replay: "taught",
            ...("help" in reply ? reply.help : {}),
          },
        }
      : reply;
  return new Response(JSON.stringify(json), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

window.fetch = (async (
  url: unknown,
  init?: { body?: string; signal?: AbortSignal },
) => {
  const body = JSON.parse(init?.body ?? "{}") as Record<string, unknown>;
  if (String(url) === TALK_KO_HELP_PATH) return koHelpReply(body);
  chat.requests.push({ at: clock(), body });
  const reply: Reply = cfg.replies[replyAt] ?? { kind: "turn" };
  replyAt += 1;
  if (reply.delayMs !== undefined) await wait(reply.delayMs);
  if (reply.kind === "offline") {
    if (reply.saved) turnNo += 1;
    if (reply.orphan) orphan = true;
    await wait(cfg.gapMs);
    throw new TypeError("network");
  }
  if (reply.kind === "cut")
    return new Response(
      streamOf(turnLines({ kind: "turn" }).slice(0, 2), { cut: true }),
    );
  if (reply.kind === "close-safety")
    return new Response(
      streamOf(
        [
          {
            t: "close",
            reason: "safety",
            farewell: { en: FAREWELL, ko: "오늘 고마워, {NAME}!" },
          },
        ],
        { cut: false },
      ),
    );
  if (reply.kind === "close-rest") {
    const only = cfg.wrap?.farewellOnly === true;
    const wrap = wrapOf({ words: [], farewellOnly: only });
    return new Response(
      streamOf(
        [
          {
            t: "close",
            reason: "resting",
            lines: wrap.lines.map(({ en, ko }) => ({ en, ko })),
            farewell: wrap.farewell,
            ...(only ? { farewellOnly: true } : {}),
          },
        ],
        { cut: false },
      ),
    );
  }
  if (reply.kind === "hang")
    return new Response(
      new ReadableStream({ pull: () => new Promise(() => {}) }),
    );
  const lines =
    reply.kind === "stale"
      ? [{ t: "stale" }]
      : reply.kind === "error"
        ? [{ t: "error" }]
        : reply.kind === "resting"
          ? [{ t: "resting" }]
          : turnLines(reply);
  return new Response(
    streamOf(lines, {
      cut: false,
      burst: reply.kind === "turn" && reply.burst === true,
    }),
  );
}) as typeof fetch;

// ── 가짜 음성(인식 · 읽어 주기) — 인식 객체의 maxAlternatives 와 열린 세션 동안의 읽기를 남긴다 ──
installFakeWebSpeech({
  name: "talk-chat-check",
  source: "손으로 씀 — 브라우저 점검 talk-chat 쪽",
  expose: { recognition: "webkit", synthesis: true },
  recognitions: cfg.recognitions,
  synthesis: {
    voices: [
      { name: "Samantha", lang: "en-US", localService: true, default: true },
    ],
    utterances: [{ startAfter: 0, endAfter: cfg.readMs }],
  },
});
{
  const w = window as unknown as Record<string, unknown>;
  const Base = w.webkitSpeechRecognition as {
    new (): EventTarget & { maxAlternatives: number; start(): void };
  };
  class Watched extends Base {
    start() {
      chat.maxAlts.push(this.maxAlternatives);
      let open = false;
      const onStart = () => {
        if (!open) {
          open = true;
          chat.liveSessions += 1;
        }
      };
      const onEnd = () => {
        if (open) {
          open = false;
          chat.liveSessions -= 1;
        }
        this.removeEventListener("end", onEnd);
      };
      // start() 를 부른 때부터 end 까지를 열린 세션으로 본다(audiostart 전에도 세션은 열려 있음)
      onStart();
      this.addEventListener("end", onEnd);
      super.start();
    }
  }
  Object.defineProperty(window, "webkitSpeechRecognition", {
    value: Watched,
    configurable: true,
    writable: true,
  });
  const synth = window.speechSynthesis;
  const speak = synth.speak.bind(synth);
  synth.speak = (u: SpeechSynthesisUtterance) => {
    const fail = cfg.speakFails.find((f) => f.text === u.text && f.times > 0);
    if (fail) {
      // 시작 알림 전에 실패(기기 읽기 중단 · 들려주지 못함) — 가짜 읽어 주기 줄에 넣지 않는다
      fail.times -= 1;
      chat.failedReads.push({ at: clock(), text: u.text, error: fail.error });
      window.setTimeout(() => {
        const ev = new Event("error");
        Object.defineProperty(ev, "error", { value: fail.error });
        u.onerror?.call(u, ev as SpeechSynthesisErrorEvent);
      }, 30);
      return;
    }
    const entry = { at: clock(), text: u.text, live: chat.liveSessions };
    chat.reads.push(entry);
    if (entry.live === 0) chat.bareReads.push({ at: entry.at, text: u.text });
    speak(u);
  };
}
try {
  window.localStorage.setItem(MIC_NOTICE_KEY, "2026-11-13T00:00:00.000Z");
} catch {
  // 저장소를 못 쓰면 마이크 안내가 한 번 뜬다(장면이 누른다)
}

// ── 화면 자료 ──
function logOf(pairs: number) {
  return Array.from({ length: pairs }, (_, i) => [
    {
      speaker: "teacher",
      turnNo: i + 1,
      segment: "talk",
      kind: null,
      lines: [
        koMeaning
          ? { en: "Nice! I like it too.", ko: "좋아! 나도 그거 좋아." }
          : { en: "Nice! I like it too." },
      ],
    },
    {
      speaker: "child",
      turnNo: i + 1,
      segment: "talk",
      text: cfg.childTexts[i] ?? "I like it.",
      input: "speech",
    },
  ]).flat();
}

function viewOf(): TalkLessonView {
  const no = turnNo;
  return {
    sessionId: SESSION,
    version: `${no}`,
    level: cfg.level,
    unit: 1,
    lessonNo: 1,
    kind: "regular",
    retry: false,
    title: "가족과 호수 나들이",
    englishName: "Momo",
    card: { topic: "lake", todayTopicsKo: ["호수에 가기", "오리 보기"] },
    spec: { band: cfg.level <= 3 ? TALK_LOW_BAND : "4-6", koMeaning },
    segment: "talk",
    step: orphan
      ? { kind: "retry" }
      : prepOpen
        ? { kind: "prep" }
        : { kind: "child" },
    position: {
      phase: "talk",
      greetingDone: true,
      talkCount: no,
      moreCount: 0,
      moreRound: 0,
      moreInRound: 0,
      choice: null,
      closingAsked: false,
      closingAnswered: false,
      prepPending: false,
      flashDontKnow: false,
      silentBlocked: false,
      lastCause: null,
      childTurns: cfg.pairs,
      stuckInSlot: cfg.stuck,
    },
    log: logOf(cfg.pairs),
    current: {
      turnNo: no,
      kind: null,
      lines: [
        koMeaning
          ? { en: "Hi Momo! What did you do today?", ko: "안녕! 오늘 뭐 했어?" }
          : { en: "Hi Momo! What did you do today?" },
      ],
      sound: cfg.sound ? { model: cfg.sound } : null,
      app: [],
      item: null,
      hints: [],
      ...(chatMode ? { chat: cfg.signal } : {}),
    },
    retryTurn: null,
    retryLead: orphan ? "quiet" : null,
    prep: prepOpen ? { place: "talk", words: [], done: [] } : null,
    waitLines: ["Hmm, let me think."],
    talkShortLines: {
      again: [{ en: "Can you say that again?", ko: "다시 말해 줄래?" }],
      mic: [{ en: "One moment.", ko: "잠깐만." }],
    },
    settings: {
      speech: speechSettingsFrom(read),
      talkSpeech: talkSpeechSettingsFrom(read),
      discard: discardSettingsFrom(read),
      maxRetries: read("speech.max_retries") as number,
      silentItemsMax: read("speech.silent_items_max") as number,
      ui: {
        waitHintSeconds: read("ui.wait_hint_seconds") as [number, number],
        matchPhraseLevels: read("ui.match_phrase_levels") as [number, number],
        autoNextSeconds: read("ui.auto_next_seconds") as number,
      },
      talk: {
        confirmSeconds: read("talk.confirm_seconds") as number,
        hintReadMatch: read("talk.hint_read_match") as number,
        dontknowMax: read("talk.dontknow_max") as number,
        moreRoundTurns: read("talk.more_talk_round_turns") as number,
        nospeechDontknowCount: read("talk.nospeech_dontknow_count") as number,
        waitLineSeconds: read("talk.wait_line_seconds") as number,
      },
      feedbackTimeoutSeconds: read("ai.timeout_seconds.feedback") as number,
      // 수업 안 한국어로 묻기(묶음 5-가 — 시드 값 그대로, talk.ko_ask_mode 는 장면이 settings 로 바꿀 수 있음)
      koAsk: koAskSettingsFrom(read),
    },
    pictures: {},
    homophones: [],
    lemmaEntries: [],
    friendship: { value: 1, max: 10 },
    // 이어 열 때 되살릴 한국어 문답(묶음 5-나 — 장면이 resumeKoHelps 로 줌, 없으면 처음 여는 수업)
    koHelps: cfg.resumeKoHelps,
    noticesSeen: {
      talk_intro: true,
      talk_hint_nudge: true,
      talk_answer_tip: true,
      // 첫 안내 '모르는 말은 한국어로 물어봐요'(묶음 5-나)는 본 것으로 연다 — 장면의 배치를 그 앞 판과 같게
      talk_ko_ask_tip: true,
    },
    resting: false,
    teacher: TEACHER,
    teacherChoices: [],
    teacherSettings: {
      render: "portrait",
      loadTimeoutSeconds: 5,
      praiseSeconds: 2,
    },
  } as unknown as TalkLessonView;
}

/**
 * 토막 넘김(짧은 준비 쪽지 뒤 대화로): 이야기 방식은 서버가 행을 붙이지 않고 돌아옴 입구(leadTurn back)를 돌려주고, 기존 방식은 새 선생님 행을
 * 붙여 돌려준다(서버 advanceTalkLesson 꼴).
 */
function advanceOf() {
  prepOpen = false;
  if (!chatMode) turnNo += 1;
  const view = viewOf();
  return {
    ok: true,
    segment: view.segment,
    step: { kind: "child" },
    position: view.position,
    current: chatMode
      ? view.current
      : {
          ...view.current,
          lines: [{ en: "Now let's talk.", ko: "이제 이야기하자." }],
        },
    prep: null,
    ...(chatMode ? { leadTurn: "back" } : {}),
  };
}

/**
 * 정리 자료(WrapView 꼴 — 오늘 쓸 말 words, 되짚을 말 둘 · 끝인사). farewellOnly 면 이야기 방식 꼴(서버 lessonWrapContentOf — 되짚을 말 빈 목록 ·
 * 맨 끝 칸 표지 farewellOnly).
 */
function wrapOf({
  words,
  farewellOnly = false,
}: {
  words: string[];
  farewellOnly?: boolean;
}) {
  return {
    lines: farewellOnly
      ? []
      : [
          {
            en: "You talked about the lake.",
            ko: "호수 이야기를 했어요.",
            source: "card",
          },
          {
            en: "You said, I like ducks.",
            ko: "오리가 좋다고 말했어요.",
            source: "recast",
          },
        ],
    farewell: { en: "Bye, {NAME}!", ko: "안녕!" },
    aborted: false,
    retry: false,
    kind: "regular",
    starsPerLesson: 1,
    metWords: words.map((word) => ({
      word,
      meaningKo: "오리",
      example: `I like ${word}s.`,
      inTalk: true,
    })),
    friendship: null,
    nextLesson: null,
    ...(farewellOnly ? { farewellOnly: true } : {}),
  };
}

createRoot(document.getElementById("root") as HTMLElement).render(
  <TalkLessonFrame view={viewOf()} />,
);
