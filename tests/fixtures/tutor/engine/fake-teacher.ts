// 읽기 수업의 가짜 선생님. 손으로 쓴 대본이며 실제 선생님의 응답이 아니다. 앱의 코드는 이것을 들여오지 못한다.
// 활동에 한 것마다 대본을 하나씩 넘기고, '질문하기'에는 말로만, '모르겠어요'에는 도움을 붙여 답한다. fakeTextOf 는 응답의 글 하나이고, createLiveFakeFetch 는 SDK 의 fetch 자리에 넣어 흘려 보내는 것이다.

import { AFTER_HEAD_KO, PAPER_KO, USABLE_KO } from "@/core/tutor/reading/after";
import type { Desk1 } from "@/core/tutor/reading/desk";
import { HEARD_ALL_KO, SKIPPED_KO } from "@/core/tutor/reading/heard";
import type { Kept, WireLive } from "@/core/tutor/reading/live-schema";
import { inPack, type LessonPack, perPack } from "@/core/tutor/reading/pack";
import type { SaidLine } from "@/core/tutor/reading/say";
import {
  OPEN_DESK_KO,
  READING_DESK_KO,
  SKIP_BACK_KO,
} from "@/core/tutor/reading/teacher-text";
import type { Turn1 } from "@/core/tutor/reading/turn-schema";
import { fakeStage, sseOf, turn1ToWire } from "./fake-wire";

/** 34단어 시험 꾸러미(base-pack.ts)의 id. 그 재료에 맞춘 대본이 따로 있다. */
export const BASE_ID = "base";

const FAKE_KO = "(가짜 선생님)";
const talk = (text: string): SaidLine => ({
  talkKo: `${FAKE_KO} ${text}`,
  en: "",
  meaningKo: "",
});
const sentence = (en: string, meaningKo: string): SaidLine => ({
  talkKo: "",
  en,
  meaningKo,
});

type Reply = Partial<Omit<Turn1, "say">> & {
  lines?: readonly SaidLine[];
  kept?: Kept;
  answerSentenceId?: string | null;
  offers?: readonly string[];
  isCheck?: boolean;
  askExamples?: readonly string[];
};
/** 도구의 꼴로 쓴 가짜 출력을 API 가 주는 꼴로. */
export function liveWireOf({
  lines = [talk("네.")],
  kept = { decision: "none", whyKo: "" },
  answerSentenceId = null,
  offers = [],
  isCheck = false,
  askExamples = [],
  ...more
}: Reply) {
  const { say: _, ...rest } = turn1ToWire({
    read: { signal: "other", guessKo: "가짜 짐작", confidence: "mid" },
    move: { nameKo: "가짜 방법", whyKo: "화면을 시험하려고" },
    help: "none",
    say: [],
    useMaterial: null,
    stage: null,
    demand: null,
    category: "other",
    point: null,
    done: false,
    ...more,
  });
  const stage = { ...rest.stage, answerSentenceId };
  return {
    say: [...lines],
    offers: [...offers],
    ...rest,
    stage,
    kept,
    isCheck,
    askExamples: [...askExamples],
  } as WireLive;
}

/** 34단어 수업에서 활동에 한 것마다 차례로 내는 응답. */
const BASE_SCRIPT: readonly Reply[] = [
  {
    lines: [talk("이제 글에 나온 일을 하나 물어볼게요.")],
    useMaterial: "m2",
    isCheck: true,
  },
  {
    lines: [talk("이번에는 글에서 찾아볼게요.")],
    useMaterial: "m4",
    isCheck: true,
  },
  {
    // 뜻을 재료와 다르게 적어, 재료의 뜻이 보이고 두 뜻이 기록에 남는지 본다
    lines: [
      talk("이 문장에도 형이 나와요."),
      sentence("My brother drinks milk.", "형이 우유를 마신다."),
      talk("두 문장을 나란히 볼게요."),
    ],
    help: "compare_sentences",
    useMaterial: "m5",
    point: { sentenceId: null, word: "drinks" },
  },
  {
    lines: [
      talk("다른 사람 이야기도 하나 볼게요."),
      sentence("My sister drinks water.", "우리 언니는 물을 마셔요."),
    ],
    stage: fakeStage("note", {
      linesKo: ["다른 한 사람이 하는 일에는 s 가 붙어요."],
      examples: [
        { en: "My sister drinks water.", ko: "우리 언니는 물을 마셔요." },
        { en: "Dad eats bread.", ko: "아빠는 빵을 먹어요." },
      ],
    }),
  },
  {
    lines: [talk("새 문장으로 해 볼게요.")],
    stage: fakeStage("choose", {
      stemEn: "My sister ___ juice.",
      stemKo: "우리 언니는 주스를 마셔요.",
      options: ["drink", "drinks"],
      answer: "drinks",
    }),
    category: "grammar",
  },
  {
    lines: [talk("이번에는 카드로 만들어 볼게요.")],
    stage: fakeStage(
      "build",
      {
        frameEn: null,
        tiles: ["My brother", "takes", "take", "the bus"],
        answerEn: "My brother takes the bus.",
        alsoOk: [],
      },
      { taskKo: "'우리 형은 버스를 타요'를 만들어 봐요." },
    ),
    category: "grammar",
  },
  {
    lines: [talk("이제 글 전체를 떠올리며 하나만 더 물어볼게요.")],
    useMaterial: "m23",
    isCheck: true,
  },
  {
    lines: [talk("잘 들었어요. 오늘은 여기까지 할까요?")],
    done: true,
    askExamples: [
      "wakes up은 무슨 뜻이에요?",
      "He는 누구를 가리켜요?",
      "왜 drinks에는 s가 붙어요?",
      "이 문장을 다시 읽어 주세요.",
    ],
  },
];
const TALK: Reply = {
  lines: [
    talk("그렇군요. 이야기해 줘서 고마워요."),
    talk("책상은 그대로 둘게요."),
  ],
};
const STUCK: Reply = {
  lines: [talk("괜찮아요. 쪽지의 물음부터 같이 다시 읽어 볼까요?")],
  help: "narrow",
};

/** 다른 수업에서 준비된 문제에 틀렸을 때: 앱이 문제를 그대로 두므로(13절 C350) 말로만 돕는다. */
const WRONG: Reply = {
  lines: [talk("조금 달라요. 글을 다시 보고 한 번 더 골라 봐요.")],
  help: "narrow",
};

/** 아직 하지 않은 활동이나 읽던 오늘 글에서 '왜 …'를 물었을 때: 견주기를 먼저 올린다. */
const WHY: Reply = {
  read: { signal: "question", guessKo: "가짜 짐작", confidence: "mid" },
  lines: [talk("좋은 물음이에요. 두 문장을 먼저 나란히 볼게요.")],
  help: "compare_sentences",
  useMaterial: "m5",
  kept: {
    decision: "later",
    whyKo: "아이가 물은 것을 두 문장으로 먼저 보여 주려고",
  },
};
/** 그 견주기에서 '다 봤어요'를 눌렀을 때: 활동을 고르지 않고 하던 활동으로 돌아간다. */
const BACK: Reply = {
  lines: [talk("그럼 아까 하던 것으로 돌아가요.")],
  kept: { decision: "return", whyKo: "" },
};
/** '다른 거 …'라고 썼을 때: 하던 활동을 내려놓고 다음 준비된 활동을 올린다. */
const OTHER: Reply = {
  lines: [talk("좋아요. 다른 것을 해 볼게요.")],
  kept: { decision: "let_go", whyKo: "아이가 다른 활동을 하자고 했다" },
};
/**
 * 다른 수업의 대본: 문단마다 가르치는 차례 셋 → 답이 서로 다른 확인 셋 → 마치자고 권함. 마친 뒤의 대본(afterReplyOf)은 어느 수업에서나 같다.
 * 틀림과 '모르겠어요'에는 대본을 넘기지 않아, 같은 문제를 맞힌 뒤에 다음 확인으로 간다.
 * 앱이 글을 끝까지 가르쳤거나 아이가 남은 문장을 건너뛰었으면 가르치는 차례 셋을 내지 않고 바로 확인 문제로 간다(13절 C352).
 * 가르치는 차례에는 쉬운 문장 둘을 묶어 읽어 주고 뒤 문장을 짚는다. 확인을 올리는 차례의 말에는 글의 내용을 적지 않는다.
 */
function scriptOfPack({
  story,
  links,
  materials,
  json,
  askCardsKo,
}: LessonPack) {
  const paragraphs = json.story.paragraphs;
  const lineOf = (id: string) => story.sentences.find((s) => s.id === id);
  const teach = Array.from({ length: TEACH_TURNS }, (_, n): Reply => {
    // 문단이 셋보다 적으면 마지막 문단의 뒤 문장으로 잇는다
    const ids =
      paragraphs[n] ??
      (paragraphs.at(-1) ?? []).slice(2 * (n - paragraphs.length + 1));
    const read = ids.slice(0, 2).flatMap((id) => lineOf(id) ?? []);
    const last = read.at(-1);
    return {
      lines: [
        talk("이어서 읽어 줄게요."),
        ...read.map(({ en, ko }) => sentence(en, ko)),
        talk("여기까지가 한 덩이예요. 준비되면 '계속해요'를 눌러요."),
      ],
      point: last ? { sentenceId: last.id, word: null } : null,
      offers: ["다음 문장도 읽어 줘요."],
    };
  });
  const checks: string[] = [];
  for (const { id } of materials) {
    const link = links[id];
    const isNew = checks.every((other) => {
      const known = links[other];
      return (
        known?.kind !== link?.kind &&
        known?.answerKey !== link?.answerKey &&
        !known?.tells.includes(link?.answerKey ?? "")
      );
    });
    if (link?.use === "check" && isNew) checks.push(id);
  }
  return [
    ...teach,
    ...checks.map(
      (id): Reply => ({
        lines: [talk("글을 떠올리며 하나 풀어 볼까요?")],
        useMaterial: id,
        isCheck: true,
      }),
    ),
    {
      lines: [talk("끝까지 잘 들었어요. 오늘은 여기까지 할까요?")],
      done: true,
      askExamples: askCardsKo.slice(0, 4),
    },
  ];
}
/** 대본에서 가르치는 차례의 수. */
const TEACH_TURNS = 3;
/** 지금 수업의 대본과, 거기에 곁들이는 것. spare 는 대본에 남은 준비된 활동이 없을 때, why 는 까닭을 물었을 때 올린다. wrong 이 null 이면 틀려도 대본을 넘긴다. isTaught 는 앱이 글을 먼저 가르치는 수업인가. */
const scriptNow = perPack((pack) => {
  if (pack.id === BASE_ID)
    return {
      replies: BASE_SCRIPT,
      isTaught: false,
      spare: "m3",
      why: WHY,
      wrong: null,
      asks: NEXT_ASKS,
    };
  const { notes, checks } = pack.json;
  return {
    replies: scriptOfPack(pack),
    isTaught: true,
    spare: checks.at(-1)?.id ?? "m1",
    why: {
      ...WHY,
      lines: [talk("좋은 물음이에요. 쪽지를 먼저 볼게요.")],
      useMaterial: notes[0]?.id ?? "m1",
    },
    wrong: WRONG,
    asks: pack.askCardsKo.slice(-3),
  };
});

/** 문장마다 짚을 표현. 적지 않은 문장에서는 끝의 두 낱말을 짚는다. */
const PHRASES: Readonly<Record<string, string>> = {
  "My brother wakes up early.": "wakes up",
};
/**
 * 문제 없이 가르치는 응답(걸어 두는 teach). 책상은 그대로 두고, 책상에 글이 있으면 첫 문장을 읽어 주며 그 안의 표현 하나를 짚는다.
 * 글을 짚은 때에는 아이가 눌러 보낼 수 있는 말 둘을 내어 준다(대본의 다른 응답에는 없다).
 * 문제를 내지 않으므로 차례 번호에 맞춘 대본의 흐름은 바꾸지 않는다(이 응답이 그 차례의 대본을 대신한다).
 */
export function teachOn(desk: Pick<Desk1, "story"> | null): Reply {
  const [first] = desk?.story?.sentences ?? [];
  if (!first)
    return {
      lines: [
        talk("방금 한 것을 조금 더 이야기해 줄게요."),
        talk("다 들었으면 '계속해요'를 눌러요."),
      ],
    };
  const { id, en, ko } = first;
  const words = en.replace(/[.!?]+$/, "").split(/\s+/);
  const word = PHRASES[en] ?? words.slice(-2).join(" ");
  return {
    lines: [
      talk("이 문장을 같이 읽어 볼게요."),
      sentence(en, ko),
      talk(`"${word}", 이 말을 눈여겨봐요. 준비되면 '계속해요'를 눌러요.`),
    ],
    point: { sentenceId: id, word },
    offers: [`${word}, 이 말이 무슨 뜻이에요?`, "다음 문장도 읽어 줘요."],
  };
}

// ── 마친 뒤(13절 C333) ──

/** 맺은 뒤의 질문에 답하는 차례에 싣는 질문 예시. 맺는 차례의 것과 다르다. */
const NEXT_ASKS = [
  "takes the bus는 무슨 뜻이에요?",
  "early는 언제 쓰는 말이에요?",
  "더 쉽게 설명해 주세요.",
];
const WRONG_MARK = /앱의 판정: 틀림/;
/** 사실의 글에서 그 말 바로 뒤에 적힌 첫 id. 없으면 null. */
const idAfter = (text: string, head: string): string | null => {
  const at = text.indexOf(head);
  const [id] =
    at === -1 ? [] : (text.slice(at + head.length).match(/[\w-]+/) ?? []);
  return id ?? null;
};
/**
 * 기본 수업을 마친 뒤의 응답. 보낸 글의 '- 마친 뒤:' 줄에서 쓸 수 있는 id 를 읽는다. 마치기 전의 글이면 null.
 * - 더 풀기를 고름 · 새 글을 다 읽음 · 맞힘 · '계속해요': 쓸 수 있는 첫 것을 올린다
 * - 틀림 · '모르겠어요': 가르치기만 하고 책상을 그대로 둔다 · 묶음 안에서 한 말: 말로만 답한다
 * - 묶음이 끝남: 반응만 한다 · 묶음 밖에서 한 말(맺은 뒤의 질문): 답하고 질문 예시를 싣는다
 */
export function afterReplyOf(content: string): Reply | null {
  const line = content
    .split("\n")
    .findLast((l) => l.startsWith(`${AFTER_HEAD_KO} `));
  if (line === undefined) return null;
  const [, place = ""] = /\[입력의 자리: ([^\]]*)\]/.exec(content) ?? [];
  const isTalk = /^(?:'질문하기' 칸|선생님이 내어 준 말)/.test(place);
  const isStuck = place.startsWith("'모르겠어요' 단추");
  const isWrong = WRONG_MARK.test(content);
  const paper = idAfter(line, PAPER_KO);
  if (paper !== null)
    return {
      lines: [
        talk(
          scriptNow().isTaught
            ? "새 글을 골랐네요. '계속해요'를 누르면 한 문장씩 같이 읽어요."
            : "새 이야기를 골랐네요. 혼자 읽고 '다 읽었어요'를 눌러요.",
        ),
      ],
      useMaterial: paper,
    };
  const isInSet = line.includes("묶음");
  if (isStuck) return STUCK;
  if (isTalk)
    return isInSet
      ? TALK
      : {
          lines: [talk("좋은 질문이에요. 그 말을 풀어 줄게요.")],
          askExamples: scriptNow().asks,
        };
  if (isWrong)
    return {
      lines: [talk("다시 볼까요? 이 문장을 같이 읽어 봐요.")],
      help: "reread",
    };
  const next = idAfter(line, USABLE_KO);
  if (next !== null)
    return {
      lines: [talk("좋아요. 하나 더 해 볼게요.")],
      useMaterial: next,
    };
  return { lines: [talk(isInSet ? "여기까지 해 봤어요." : "잘했어요.")] };
}

const PLACE =
  /\[앱\] 방금 아이가 한 것: \[입력의 자리: (?:('질문하기' 칸|선생님이 내어 준 말)[^\]]*\] [^"]*"(왜|다른 거)?|('모르겠어요' 단추))?/;
/** 보낸 글마다의 입력의 자리와 아이가 쓴 말의 첫머리로 이번에 낼 응답을 정한다. */
function scriptOf(asked: readonly string[]): Reply {
  const { replies, isTaught, spare, why, wrong } = scriptNow();
  let used = 0;
  let isDetour = false;
  let isHeard = false;
  let reply = TALK;
  for (const text of asked) {
    isHeard ||=
      isTaught && (text.includes(HEARD_ALL_KO) || text.includes(SKIPPED_KO));
    const after = afterReplyOf(text);
    if (after) {
      reply = after;
      continue;
    }
    // 응답 없이 이어 갈 때 앱이 이미 돌려놓았으면 대본을 바로 잇는다
    if (text.includes(SKIP_BACK_KO)) isDetour = false;
    const [, isTalk, word, isStuck] = PLACE.exec(text) ?? [];
    if (word === "다른 거") {
      const next = replies.findIndex((r, i) => i >= used && r.useMaterial);
      reply = { ...OTHER, useMaterial: replies[next]?.useMaterial ?? spare };
      if (next !== -1) used = next + 1;
      isDetour = false;
    } else if (
      word === "왜" &&
      (text.includes(OPEN_DESK_KO) || text.includes(READING_DESK_KO))
    ) {
      reply = why;
      isDetour = true;
    } else if (isTalk) reply = TALK;
    else if (isStuck) reply = STUCK;
    else if (wrong && WRONG_MARK.test(text)) reply = wrong;
    else if (isDetour) {
      // 돌아가는 차례는 대본을 넘기지 않는다
      reply = BACK;
      isDetour = false;
    } else {
      used++;
      // 앱이 이미 가르친 글이면 가르치는 차례를 건너뛴다
      if (isHeard) used = Math.max(used, TEACH_TURNS + 1);
      reply = replies[Math.min(used, replies.length) - 1] ?? TALK;
    }
  }
  return reply;
}

export type LiveFakeCall = {
  /** 이 수업의 몇 번째 차례인가. */
  step: number;
  body: Record<string, unknown>;
};
/** 응답의 꼴 · 글 그대로 · HTTP 응답 그대로. 없으면 대본대로 답한다. */
type LiveFakeReply = WireLive | string | Response | undefined;

/** 보낸 대화에 대본대로 내는 응답의 글. lesson 은 그 수업의 재료다. */
export const fakeTextOf = (
  lesson: LessonPack,
  messages: readonly { role: string; content: string }[],
): string =>
  inPack(lesson, () =>
    JSON.stringify(
      liveWireOf(
        scriptOf(messages.flatMap((m) => (m.role === "user" ? m.content : []))),
      ),
    ),
  );

// ── 다음 응답 고르기 ──

/** 다음 부름 하나에 걸어 두는 응답. */
export type LiveFakePlan =
  | "normal"
  | "slow"
  | "hang"
  | "failOnce"
  | "failAll"
  | "invalid"
  | "teach";

/** 걸어 둔 것은 다음 부름 하나에만 쓰인다. 수업이 부름을 시작할 때 begin 을, 가짜 fetch 가 호출마다 take 를 부른다. */
export type LiveFakePlanner = {
  /** 다음 부름에 걸어 둔 것. */
  next(): LiveFakePlan;
  set(plan: LiveFakePlan): void;
  /** desk 는 아이가 방금 입력을 낸 책상이다. 가르치는 응답이 그 글을 짚는다. */
  begin(desk?: Desk1): void;
  /** 지금 부름의 책상. 모르면 null. */
  desk(): Desk1 | null;
  /** 이번 호출에 할 일. 스스로 다시 보낸 호출도 같은 부름이다. */
  take(): Exclude<LiveFakePlan, "failOnce" | "failAll"> | "fail";
  slowMs: number;
};
/** 느린 응답은 느림 기준의 두 배가 걸린다. */
export function createFakePlanner(slowAfterMs: number): LiveFakePlanner {
  let next: LiveFakePlan = "normal";
  let now: LiveFakePlan = "normal";
  let calls = 0;
  let on: Desk1 | null = null;
  return {
    next: () => next,
    desk: () => on,
    set: (plan) => {
      next = plan;
    },
    begin: (desk) => {
      on = desk ?? null;
      now = next;
      next = "normal";
      calls = 0;
    },
    take: () => {
      calls++;
      if (now === "failOnce") return calls === 1 ? "fail" : "normal";
      return now === "failAll" ? "fail" : now;
    },
    slowMs: slowAfterMs * 2,
  };
}
/** 요청이 몰려 거절된 때의 응답. */
const busy = () =>
  new Response(
    JSON.stringify({
      type: "error",
      error: { type: "overloaded_error", message: "Overloaded(가짜)" },
    }),
    { status: 529, headers: { "content-type": "application/json" } },
  );
/** 응답이 시작되지 않는다. 시간 제한이나 끊는 신호가 와야 끝난다. */
const hang = (signal: AbortSignal | null | undefined) =>
  new Promise<never>((_, fail) => {
    const stop = () => fail(new DOMException("끊음", "AbortError"));
    if (signal?.aborted) stop();
    signal?.addEventListener("abort", stop, { once: true });
  });
/** 첫 말 한 줄은 맞고 그 뒤의 칸이 없다. 받다 만 줄이 화면에서 빠지는지도 볼 수 있다. */
export const INVALID = JSON.stringify({
  say: [talk("이 응답은 쓸 수 없어요.")],
});

/** 흘려 보내는 글을 이만큼씩 자른다(글자). */
const PIECE = 24;
/** 전체 시간에서 첫 글자가 나오기까지의 몫. */
const FIRST_SHARE = 0.4;
const isDelta = (event: string) =>
  event.startsWith("event: content_block_delta");

/** 가짜 fetch. 응답 전체가 delayMs 쯤 걸리게 나눠 보낸다. planner 를 주면 걸어 둔 응답이 앞선다. answer 는 시험만 넘긴다. */
export function createLiveFakeFetch({
  delayMs: usualMs,
  planner,
  lesson,
  answer = () => undefined,
}: {
  delayMs: number;
  /** 대본을 고를 수업의 재료. */
  lesson: LessonPack;
  planner?: LiveFakePlanner;
  answer?: (call: LiveFakeCall) => LiveFakeReply | Promise<LiveFakeReply>;
}): typeof globalThis.fetch {
  return async (_url, init) => {
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    const messages = body.messages as { role: string; content: string }[];
    const asked = messages.flatMap((m) => (m.role === "user" ? m.content : []));
    const step = asked.length;
    const plan = planner?.take() ?? "normal";
    const answered = await answer({ step, body });
    if (plan === "fail") return busy();
    if (plan === "hang") return hang(init?.signal);
    const given =
      plan === "invalid"
        ? INVALID
        : plan === "teach"
          ? liveWireOf(teachOn(planner?.desk() ?? null))
          : answered;
    const delayMs = plan === "slow" ? (planner?.slowMs ?? usualMs) : usualMs;
    if (given instanceof Response) return given;
    const text =
      typeof given === "string"
        ? given
        : given
          ? JSON.stringify(given)
          : fakeTextOf(lesson, messages);
    const whole = await sseOf(text, String(body.model)).text();
    const events = whole.trim().split("\n\n");
    const at = events.findIndex(isDelta);
    const deltas = (text.match(new RegExp(`.{1,${PIECE}}`, "gsu")) ?? []).map(
      (piece) => {
        const type = "content_block_delta";
        const delta = { type: "text_delta", text: piece };
        return `event: ${type}\ndata: ${JSON.stringify({ type, index: 0, delta })}`;
      },
    );
    const all = [
      ...events.slice(0, at),
      ...deltas,
      ...events.slice(at).filter((e) => !isDelta(e)),
    ];
    const started = Date.now();
    /** 이 조각을 보낼 때(보내기 시작한 때부터의 밀리초). */
    const dueOf = (i: number) => {
      const n = i - at;
      if (n < 0) return 0;
      const share = Math.min(n / Math.max(deltas.length, 1), 1);
      return delayMs * (FIRST_SHARE + (1 - FIRST_SHARE) * share);
    };
    let next = 0;
    const stream = new ReadableStream<Uint8Array>({
      async pull(controller) {
        const event = all[next];
        if (event === undefined || init?.signal?.aborted)
          return controller.close();
        const left = dueOf(next) - (Date.now() - started);
        if (left > 0) await new Promise((r) => setTimeout(r, left));
        next++;
        controller.enqueue(new TextEncoder().encode(`${event}\n\n`));
      },
    });
    return new Response(stream, {
      status: 200,
      headers: { "content-type": "text/event-stream" },
    });
  };
}
