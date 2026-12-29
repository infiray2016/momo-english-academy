// 선생님의 말을 소리로 읽는 동안, 말풍선이 지금 읽는 줄을 보인다(13절 C324). 쪽은 굴리지 않는다.
// 말이 모두 남는 가로 화면에서는 말풍선 안의 굴림이 따라가고, 끝의 줄만 두는 좁은 띠에서는 읽는 줄까지만 넘긴다.

import { type RefObject, useEffect, useRef, useState } from "react";
import type { LiveSay } from "@/core/tutor/reading/contract";
import type { VoiceLine } from "../parts/player";
import type { Layout } from "../room";
import { useNowReading, useSpeech } from "./speech";
import { partOf, sayKeyOf } from "./teacher-voice";
import { type Part, splitParts } from "./voice-parts";
import type { NowReading } from "./voice-player";

/** 지금 읽는 토막이 든 줄. 같은 글이 여러 줄에 있으면 앞에서 읽던 줄(from)부터 찾는다. 없으면 null. */
export function readingLineOf(
  say: readonly LiveSay[],
  { text, lang }: Part,
  from: number,
): number | null {
  const has = (line: LiveSay) =>
    splitParts([partOf(line)]).some((p) => p.lang === lang && p.text === text);
  const next = say.findIndex((line, i) => i >= from && has(line));
  const at = next < 0 ? say.findIndex(has) : next;
  return at < 0 ? null : at;
}

/**
 * 말풍선에 넘길 줄의 수. 좁은 띠(세로 · 휴대폰)의 말풍선은 받은 말의 끝 줄만 보이므로, 읽는 동안에는 읽는 줄까지만 넘긴다.
 * 읽지 않거나, 앞의 줄을 접지 않는 배치이면 모두 넘긴다. 한 문장씩 가르치는 동안에는 어느 배치에서나 말하는 데까지만 나온다.
 */
export const seatLinesOf = (
  total: number,
  {
    layout,
    focus,
    line,
    isTeaching = false,
  }: {
    layout: Layout;
    focus: string;
    /** 앱이 글을 한 문장씩 가르치는 중인가(read-first.ts). */
    isTeaching?: boolean;
    /** 지금 읽는 줄. 읽지 않으면 null. */
    line: number | null;
  },
): number =>
  (layout === "land" && !isTeaching) || focus === "ask" || line === null
    ? total
    : Math.min(total, line + 1);

/** 한 문장을 가르치는 동안 말풍선에 나온 줄의 수. no 는 그 문장의 말의 이름이다(lineNoOf). */
export type Told = { no: number; lines: number };
/** 가르치다가 멈춘 문장에서 말풍선에 남길 말. 아직 하지 않은 설명은 보이지 않는다. */
export const toldSayOf = (
  say: readonly LiveSay[],
  { no: toldNo, lines }: Told,
  no: number,
): LiveSay[] => say.slice(0, toldNo === no ? lines : 1);

/**
 * 앞의 lines 줄만 말풍선에 적는다. 뒤의 줄은 빼지 않고 시안의 '적지 않고 소리로만 읽는 줄'(slipKo)로 넘겨,
 * 줄인 동안에 누른 '듣기'도 말 전체를 읽는다. 시안의 isTaskOnPaper 와 함께 쓴다.
 */
export const seatSayOf = (
  say: readonly VoiceLine[],
  lines: number,
): VoiceLine[] =>
  say.map((line, i) => (i < lines ? line : { ...line, slipKo: "뒤의 말" }));

export type Follow = {
  /** 읽는 것의 이름(재생기의 playing). */
  playing: string | null;
  /** 지금 읽는 줄. 읽지 않으면 null. 영어 카드의 소리가 나는 동안에는 누르기 전에 읽던 줄이다. */
  line: number | null;
  /** 아이가 이 읽기 동안 '끝까지 보기'를 눌렀는가. */
  isWhole: boolean;
};
/** 앞의 것(was)에 이어, 차례 no 의 말에서 지금 따라갈 줄을 정한다. */
export function followOf(
  was: Follow,
  {
    playing,
    reading,
    no,
    say,
    isNarrow,
    allKey = null,
  }: {
    playing: string | null;
    reading: NowReading | null;
    no: number;
    say: readonly LiveSay[];
    /** 읽는 줄까지만 넘기는 좁은 띠(세로 · 휴대폰)인가. */
    isNarrow: boolean;
    /** 글을 읽어 주는 동안 이 말을 읽는 재생기의 이름(read-first.ts). 그 밖에는 null. */
    allKey?: string | null;
  },
): Follow {
  const isSame = was.playing === playing;
  const isWhole = isSame && was.isWhole;
  const at = (line: number | null): Follow => ({ playing, line, isWhole });
  if (playing === null) return at(null);
  if (playing === allKey) {
    // 뜻은 영어와 한 줄에 있다. 뜻을 읽는 동안에는 그 줄에 머문다.
    // 글 끝까지 재생기의 이름이 하나라, 앞의 읽기에서 누른 '끝까지 보기'를 잇지 않는다
    const line = reading && readingLineOf(say, reading, 0);
    return { playing, line: line ?? 0, isWhole: false };
  }
  if (playing === sayKeyOf(no)) {
    // 같은 글이 뒤에 또 나올 때에는 읽던 줄부터 찾는다
    if (reading)
      return at(readingLineOf(say, reading, isSame ? (was.line ?? 0) : 0));
    // 첫 소리를 기다리는 동안에도 첫 줄로 본다. 둘째 줄이 나왔다가 첫 소리와 함께 사라지지 않게 한다
    return at(isNarrow ? 0 : null);
  }
  // 말풍선의 영어 카드를 누르면, 그 소리가 나는 동안 줄이는 자리를 누르기 전 그대로 둔다. 보이던 줄이 움직이거나 사라지지 않는다
  const isCard = say.some((_, i) => playing === `line:${no}:${i}`);
  return at(isNarrow && isCard && (isSame || !was.isWhole) ? was.line : null);
}

/** 차례 no 의 말에서 지금 소리로 읽는 줄(followOf). */
export function useReadingLine(
  no: number,
  say: readonly LiveSay[],
  isNarrow: boolean,
  allKey: string | null = null,
) {
  const { playing } = useSpeech();
  const reading = useNowReading();
  const [kept, setKept] = useState<Follow>({
    playing: null,
    line: null,
    isWhole: false,
  });
  const now = followOf(kept, {
    playing,
    reading,
    no,
    say,
    isNarrow,
    allKey,
  });
  // 다음에 이어서 정할 수 있게, 그리는 동안 바로 적어 둔다
  if (
    now.playing !== kept.playing ||
    now.line !== kept.line ||
    now.isWhole !== kept.isWhole
  )
    setKept(now);
  return { ...now, showWhole: () => setKept({ ...now, isWhole: true }) };
}

/** 굴려서 보이는 줄의 위에 남기는 틈(px). */
export const GAP = 8;
/** 그 줄이 다 보이지 않을 때에만, 줄의 위가 보이게 굴린다. */
function showLine(talk: Element, line: Element) {
  const view = talk.getBoundingClientRect();
  const { top, bottom } = line.getBoundingClientRect();
  if (top < view.top || bottom > view.bottom)
    talk.scrollTop += top - view.top - GAP;
}

/** 시안의 말풍선은 새 줄이 나올 때마다 맨 아래로 굴린다. 부모의 effect 는 그 뒤에 돌므로, 읽는 줄을 보이는 쪽이 앞선다. */
export function useFollowReading(
  root: RefObject<HTMLElement | null>,
  {
    line,
    count,
    isOn,
  }: {
    /** 지금 읽는 줄(useReadingLine). */
    line: number | null;
    /** 말풍선이 받은 줄의 수. */
    count: number;
    isOn: boolean;
  },
) {
  const { playing } = useSpeech();
  const now = useRef({ playing, isByHand: false });
  useEffect(() => {
    const node = root.current;
    if (!node) return;
    // 아이가 손으로 굴렸으면 그 읽기가 끝날 때까지 따라가지 않는다
    const onHand = ({ target }: Event) => {
      if (target instanceof Element && target.closest(".talk"))
        now.current.isByHand = true;
    };
    const how = { passive: true } as const;
    node.addEventListener("wheel", onHand, how);
    node.addEventListener("touchmove", onHand, how);
    return () => {
      node.removeEventListener("wheel", onHand);
      node.removeEventListener("touchmove", onHand);
    };
  }, [root]);
  // 줄이 더해지거나 읽는 토막이 바뀌거나 자리가 달라질 때마다 다시 맞춘다
  useEffect(() => {
    if (now.current.playing !== playing)
      now.current = { playing, isByHand: false };
    // 영어 카드의 소리가 나는 동안에는 누른 자리 그대로 둔다
    if (!isOn || line === null || playing?.startsWith("line:")) return;
    const talk = root.current?.querySelector(".talk");
    const lines = talk?.querySelector(".bubble-text")?.children;
    if (!talk || !lines || now.current.isByHand) return;
    // 앞의 줄을 접어 둔 말풍선(세로 화면)에는 뒤의 줄만 있다
    const shown = lines[line - (count - lines.length)];
    if (shown) showLine(talk, shown);
  });
}
