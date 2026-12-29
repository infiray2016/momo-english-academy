// 긴 글을 처음부터 끝까지 이어서 듣는 일(13절 C350 ~ C352). 문장마다 선생님이 영어를 읽고, 뜻을 말하고, 낱말과 문법을 풀어 준다. 하는 말은 말풍선에 보인다. '계속해요'로 시작하는 것(LiveView.readFirst)과
// 종이 머리의 '글 전체 듣기'가 같은 길이다. 어디까지 들었는지와 큰 단추가 할 일을 순수 함수로 정하고, 소리를 내는 것은 재생기(voice-player.ts)에 맡긴다.
// 한 줄에 한 문장인 종이(34단어 수업)에서는 아무것도 하지 않는다.

import { useMemo, useRef, useState } from "react";
import type { LiveAct, LiveSay, LiveView } from "@/core/tutor/reading/contract";
import type { Paper } from "../parts/player";
import type { Sentence } from "../parts/types";
import { isPassage, type PassageStory } from "../passage";
import {
  type DeviceStorage,
  type SessionStore,
  sessionStoreOf,
} from "./device-store";
import { useCanHear, useSpeech } from "./speech";
import { type Part, splitParts } from "./voice-parts";
import type { ReadReport } from "./voice-player";

/** 듣기가 끝난 뒤에 말풍선에 보일 말과, 그때 말풍선에 있던 말의 차례. */
export type After = { ko: string; turn: number };
/** 듣기가 끝나면 할 말: 끝까지 들은 뒤의 것과 다 듣지 못한 뒤의 것(LiveView.readFirst). */
export type Closing = { afterKo: string; cutKo?: string; turn: number };
export type Listening = {
  /** 글의 문장을 읽는 중인가(첫 소리를 기다리는 동안도 든다). */
  isReading: boolean;
  /** 다 들었거나 소리를 거듭 내지 못했는가. 한 번 참이 되면 다시 들어도 그대로다. 아이가 멈춘 것은 끝난 것이 아니라 이어 들을 수 있는 것이다. */
  isOver: boolean;
  /** 읽는 중인 문장(0부터). 끊긴 뒤에는 이어 읽을 문장이다. */
  at: number;
  /** 맨 앞부터 이어서 설명까지 끝까지 난 문장의 수. 다시 들어도 줄지 않는다. */
  played: number;
  /** 맨 앞부터 이어서 뜻까지 난 문장의 수(LiveAct.readAll 의 played). 설명을 듣다가 멈춘 문장도 뜻까지 들었으면 든다. */
  meant: number;
  /** 글의 문장 수. 듣기를 시작한 적이 없으면 0. */
  total: number;
  /** 소리를 내지 못한 문장(0부터). */
  failedAt: number | null;
  after: After | null;
  /** 듣기를 시작한 때에 말풍선에 있던 말의 차례. 선생님이 새 말을 하면 멈춘 문장 대신 그 말을 보인다. */
  turn: number;
};
export const NOT_YET: Listening = {
  isReading: false,
  isOver: false,
  at: 0,
  played: 0,
  meant: 0,
  total: 0,
  failedAt: null,
  after: null,
  turn: 0,
};
export type ListenEvent =
  | { type: "start"; from: number; total: number; turn: number }
  /** 앞에서부터 at 문장까지 설명의 소리도, meant 문장까지 뜻의 소리도 끝까지 났다. closing 은 듣기가 끝난 뒤에 할 말이고, 없으면 null 이다. */
  | { type: "played"; at: number; meant: number; closing: Closing | null }
  /** 아이가 '그만 듣기'를 눌렀다. */
  | { type: "stop" }
  /** 재생기가 끝났다고 알렸다. 아이가 멈춘 것과 다 읽은 것은 그 전에 이미 적혀 있다. */
  | { type: "end"; result: ReadReport["result"]; closing: Closing | null };

const afterOf = (
  { played, total }: Listening,
  { afterKo, cutKo = afterKo, turn }: Closing,
): After => ({ ko: played < total ? cutKo : afterKo, turn });
function over(now: Listening, closing: Closing | null): Listening {
  const { after } = now;
  // 다시 들은 뒤에는, 그 사이에 선생님이 한 다른 말을 이 말로 덮지 않는다
  const isLate = now.isOver && after?.turn !== closing?.turn;
  return {
    ...now,
    isReading: false,
    isOver: true,
    after: isLate || !closing ? after : afterOf(now, closing),
  };
}
export function heardOn(now: Listening, event: ListenEvent): Listening {
  if (event.type === "start")
    return {
      ...now,
      isReading: true,
      at: event.from,
      total: event.total,
      turn: event.turn,
    };
  if (!now.isReading) return now;
  if (event.type === "stop") return { ...now, isReading: false };
  if (event.type === "played") {
    const next = {
      ...now,
      at: event.at,
      played: Math.max(now.played, event.at),
      meant: Math.max(now.meant, event.meant),
    };
    return event.at >= now.total ? over(next, event.closing) : next;
  }
  // 낱말이나 문장을 눌렀거나 쪽이 숨어 끊긴 것은 이어 읽는다
  if (event.result === "stopped") return { ...now, isReading: false };
  // 소리를 내지 못한 문장은 한 번만 다시 읽어 본다. 되풀이하면 다음으로 갈 수 없다
  return now.failedAt === now.at
    ? over(now, event.closing)
    : { ...now, isReading: false, failedAt: now.at };
}

/** 큰 단추가 할 일. send: 지금처럼 선생님에게 보낸다. */
export const mainOf = (
  now: Listening,
  canHear: boolean,
): "listen" | "stop" | "send" =>
  !canHear || (now.isOver && !now.isReading)
    ? "send"
    : now.isReading
      ? "stop"
      : "listen";
/** 듣기를 시작했다가 끊겨, 큰 단추가 끊긴 문장부터 이어 읽는 동안인가. */
export const isCutOf = (
  main: ReturnType<typeof mainOf>,
  { total }: Listening,
): boolean => main === "listen" && total > 0;
/**
 * 입력에 함께 넣을 것(LiveAct.readAll). 어느 쪽으로도 듣기를 시작한 적이 없으면 없다.
 * 뜻은 두 가지 듣기에서 다 나므로 더 멀리 간 쪽을 세고, 설명은 '계속해요'로 들은 것만 센다.
 */
export const readAllOf = (
  taught: Listening,
  heard: Listening,
): LiveAct["readAll"] => {
  const parts = taught.total || heard.total;
  return parts > 0
    ? {
        parts,
        played: Math.max(taught.meant, heard.meant),
        withKo: true,
        taught: taught.played,
      }
    : undefined;
};

// ── 이 기기에 남기는 것 ──
/** 듣기마다의 상태(열쇠는 wayKeyOf). */
type Listened = Readonly<Record<string, Listening>>;
const isCount = (value: unknown): value is number =>
  Number.isInteger(value) && (value as number) >= 0;
const isAfter = (value: unknown): value is After => {
  const { ko, turn } = (value ?? {}) as Record<keyof After, unknown>;
  return typeof ko === "string" && isCount(turn);
};
function isListening(value: unknown): value is Listening {
  if (typeof value !== "object" || value === null) return false;
  const now = value as Record<keyof Listening, unknown>;
  return (
    typeof now.isReading === "boolean" &&
    typeof now.isOver === "boolean" &&
    [now.at, now.played, now.meant, now.total, now.turn].every(isCount) &&
    (now.failedAt === null || isCount(now.failedAt)) &&
    (now.after === null || isAfter(now.after))
  );
}
const isListened = (value: unknown): value is Listened =>
  typeof value === "object" &&
  value !== null &&
  Object.values(value).every(isListening);
/** 이 수업에서 어디까지 들었는지를 두는 자리. */
export const listenedStoreOf = (
  open: () => DeviceStorage,
  sessionId: string,
): SessionStore<Listened> =>
  sessionStoreOf(open, "momo-tutor-listened", sessionId, isListened);
/** 되살린 듣기. 읽던 것은 그 문장에서 멈춘 것이고, 다 들은 것은 다 들은 채다. */
export const pausedOf = (saved: Listened | null): Listened =>
  Object.fromEntries(
    Object.entries(saved ?? {}).map(([key, now]) => [
      key,
      { ...now, isReading: false },
    ]),
  );

type Text = Pick<PassageStory, "sentences" | "teach">;
/** 문장마다 말할 것: 영어, 바로 뒤에 그 뜻, 이어서 낱말과 문법의 설명(teach 를 주었을 때). */
export const spokenOf = ({ sentences, teach = {} }: Text): Part[][] =>
  sentences.map(({ id, en, ko }) => [
    { text: en, lang: "en" },
    ...[ko, ...(teach[id] ?? [])].map((text): Part => ({ text, lang: "ko" })),
  ]);
/** 문장 하나를 읽어 주는 동안 말풍선에 보일 말. 선생님이 차례마다 하는 말과 같은 꼴이다. */
export const lineSayOf = (
  { teach = {} }: Pick<Text, "teach">,
  { id, en, ko }: Sentence,
): LiveSay[] => [
  { type: "sentence", en, meaningKo: ko, meaningFrom: "material" },
  ...(teach[id] ?? []).map((text): LiveSay => ({ type: "talk", ko: text })),
];
/**
 * 말풍선에 설명하며 읽는 문장의 말을 보이는가. 멈춘 동안에도 남지만(소리를 꺼도 그렇다),
 * 다 들었거나 선생님이 새 말을 했거나(isBegun 이 거짓) '글 전체 듣기'로 읽는 동안에는 치운다.
 */
export const isToldShown = (
  told: Pick<Listening, "isReading" | "isOver">,
  plain: Pick<Listening, "isReading">,
  isBegun: boolean,
): boolean => !told.isOver && (told.isReading || (isBegun && !plain.isReading));
/** 문장마다 말할 것 가운데 영어와 뜻까지의 수(spokenOf). */
const TO_MEANING = 2;
/** 끝까지 난 토막의 수로, 다 난 문장을 센다. upTo 를 주면 문장마다 앞의 그만큼만 났으면 난 것으로 본다. 재생기는 우리말 하나를 여러 토막으로 나눌 수 있다. */
export function linesDone(
  lines: readonly (readonly Part[])[],
  played: number,
  upTo?: number,
): number {
  let left = played;
  const at = lines.findIndex((line) => {
    const isShort = left < splitParts(line.slice(0, upTo)).length;
    left -= splitParts(line).length;
    return isShort;
  });
  return at < 0 ? lines.length : at;
}

export const readAllKeyOf = ({ key }: Pick<Paper, "key">) => `all:${key}`;
/** 듣기가 끝난 뒤의 말에 붙이는 차례. 그 전의 말과 이름이 달라야 새 말로 나오고, 다시 들어도 앞의 말을 들은 것으로 세지 않는다. */
export const afterNoOf = (no: number) => no + 1000;
/** 읽어 주는 문장마다의 이름. 문장이 바뀌면 말풍선이 새 말로 넘어간다. */
export const lineNoOf = (no: number, at: number) => afterNoOf(no) * (at + 2);

/** 이 종이에서 이어 읽을 글. 문단으로 이은 이야기 종이가 아니면 null. */
const textOf = (paper: Paper | undefined): PassageStory | null =>
  paper?.stage.kind === "story" && paper.story && isPassage(paper.story)
    ? paper.story
    : null;

/**
 * 두 가지 듣기. teach: '계속해요'로 시작하는, 선생님이 한 문장씩 읽고 설명하는 것(하는 말은 말풍선에 보인다) ·
 * plain: 종이 머리의 '글 전체 듣기'로 시작하는, 설명 없이 영어와 뜻만 이어서 읽는 것(뜻은 글 아래의 띠에 보인다).
 */
type Way = "teach" | "plain";
const wayKeyOf = (way: Way, { key }: Paper) => `${way}:${key}`;

export function useReadFirst(
  {
    lessonId,
    readFirst,
    trail,
  }: Pick<LiveView, "lessonId" | "readFirst" | "trail">,
  {
    top,
    old,
    no,
    onMeaning,
  }: {
    /** 지금 책상의 종이. */
    top: Paper | undefined;
    /** 펴 보고 있는 지나온 종이. */
    old: Paper | undefined;
    /** 말풍선에 보이는 말의 차례. */
    no: number;
    /** 지나온 종이에서 이 문장을 읽기 시작해 뜻이 띠에 보였다. 한 번 듣는 동안 문장마다 한 번이다. */
    onMeaning: (sentenceId: string) => void;
  },
) {
  const { readAll, stop } = useSpeech();
  const canHear = useCanHear();
  const [store] = useState(() =>
    listenedStoreOf(() => window.localStorage, lessonId ?? ""),
  );
  /** 놓인 종이의 듣기마다의 상태. 같은 글이라도 새로 놓이면 처음부터다. 새로 고치면 듣던 데서 멈춘 채로 되살린다. */
  const [all, setAll] = useState(() => pausedOf(store.read()));
  /** 소리의 알림은 그려지기 전에도 이어서 온다. 언제나 마지막 값에 더한다. */
  const latest = useRef(all);
  const lastOf = (way: Way, paper: Paper) =>
    latest.current[wayKeyOf(way, paper)] ?? NOT_YET;
  const tell = (way: Way, paper: Paper, event: ListenEvent) => {
    latest.current = {
      ...latest.current,
      [wayKeyOf(way, paper)]: heardOn(lastOf(way, paper), event),
    };
    setAll(latest.current);
    store.write(latest.current);
  };
  const nowOf = (way: Way, paper: Paper | undefined) =>
    (paper && all[wayKeyOf(way, paper)]) ?? NOT_YET;
  /** 말풍선에 있는 말을 한 차례. 응답 없이 닫힌 차례 뒤에는 앞의 말이 그대로 있다. */
  const turn = trail.findLast((s) => s.noReply === null)?.turn ?? 0;
  const now = nowOf("teach", top);
  const shown = old ?? top;
  const plain = nowOf("plain", shown);
  /** 선생님이 읽고 설명할 글이 책상에 있는가. 아직 듣지 않았거나, 듣는 중이거나, 다 듣고 아직 넘기지 않은 동안이다. */
  const isAtHand = readFirst !== undefined && textOf(top) !== null;
  const main =
    readFirst && textOf(top)
      ? mainOf(
          { ...now, isReading: now.isReading || nowOf("plain", top).isReading },
          canHear,
        )
      : ("send" as const);

  const listen = (way: Way, paper: Paper, from: number) => {
    const text = textOf(paper);
    if (!text) return;
    // 다 듣거나 소리를 내지 못한 뒤에 할 말. '글 전체 듣기' 뒤에는 앞의 말이 그대로 있다
    const closing: Closing | null =
      way === "teach" && readFirst ? { ...readFirst, turn } : null;
    const { sentences } = text;
    const rest = spokenOf(way === "teach" ? text : { sentences }).slice(from);
    /** 읽는 문장이 바뀌면 그 뜻이 보인다. 소리가 늦게 와도 보인 것은 보인 것이다. */
    const meet = (at: number) => {
      const line = sentences[at];
      if (paper === old && line) onMeaning(line.id);
    };
    // 앞에서 나던 소리가 끊긴 것을 이번 듣기가 끊긴 것으로 세지 않게, 먼저 멈춘다
    stop();
    tell(way, paper, { type: "start", from, total: sentences.length, turn });
    meet(from);
    readAll(readAllKeyOf(paper), rest.flat(), {
      onPart: (played) => {
        const was = lastOf(way, paper).at;
        const at = from + linesDone(rest, played);
        const meant = from + linesDone(rest, played, TO_MEANING);
        tell(way, paper, { type: "played", at, meant, closing });
        if (at !== was) meet(at);
      },
      onEnd: ({ result }) => tell(way, paper, { type: "end", result, closing }),
      ...(closing && {
        tail: {
          key: `say:${afterNoOf(no)}`,
          parts: [{ text: closing.afterKo, lang: "ko" }],
        },
      }),
    });
  };
  const quit = (paper: Paper) => {
    for (const way of ["teach", "plain"] as const)
      tell(way, paper, { type: "stop" });
    stop();
  };
  const text = textOf(top);
  const allSay = useMemo(
    () => text?.sentences.map((s) => lineSayOf(text, s)) ?? [],
    [text],
  );
  const lineSay = allSay[now.at];
  const isBegun = isAtHand && now.total > 0 && now.turn === turn;
  const lineId = textOf(top)?.sentences[now.at]?.id;
  const reading = now.isReading ? now : plain.isReading ? plain : null;
  return {
    main,
    isAtHand,
    isCut: isCutOf(main, now),
    /** 지금 말풍선에 앞의 말 대신 보일, 설명하며 읽는 문장의 말. key 는 그 말을 읽는 동안의 재생기의 이름이고, 멈춘 동안에는 null 이다. */
    line:
      top && lineSay && lineId && isToldShown(now, nowOf("plain", top), isBegun)
        ? {
            at: now.at,
            id: lineId,
            say: lineSay,
            key: now.isReading ? readAllKeyOf(top) : null,
          }
        : null,
    /** 지금 선생님의 말이 나온 뒤에 설명을 듣기 시작한 적이 있는가. 그러면 그 말로 돌아와도 이미 다 한 말이다. */
    isBegun,
    /** 이 글의 문장마다의 말. 말풍선의 자리를 가장 긴 것에 맞추는 데 쓴다. */
    allSay,
    /** 지금 보이는 종이의 글을 읽는 중인가. */
    isReading: reading !== null,
    /** 읽는 문장의 뜻을 글 아래의 띠에 보이는가. */
    isCaptioned: reading !== null && reading === plain,
    /** 지금 읽는 문장. 소리의 글을 견주지 않고 듣기의 상태로 정한다. */
    readingId: (reading && textOf(shown)?.sentences[reading.at]?.id) || null,
    /** 큰 단추. main 이 send 이면 부르지 않는다. */
    press: () => {
      if (!top) return;
      if (main === "stop") quit(top);
      else listen("teach", top, lastOf("teach", top).at);
    },
    /** 보이는 종이의 머리에 있는 '글 전체 듣기'. 언제나 처음부터 읽는다. 문단으로 이은 이야기 종이가 아니면 null. */
    pressHead:
      shown && textOf(shown)
        ? () => (reading ? quit(shown) : listen("plain", shown, 0))
        : null,
    /** 지금 말풍선에 앞의 말 대신 보일 말. */
    afterKo: now.after?.turn === turn ? now.after.ko : null,
    /** 부른 때까지 지금 책상의 종이에서 들은 것. 책상이 이야기 종이가 아니면 없다. */
    readAll: () =>
      top && textOf(top)
        ? readAllOf(lastOf("teach", top), lastOf("plain", top))
        : undefined,
  };
}
