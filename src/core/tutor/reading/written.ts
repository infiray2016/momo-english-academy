// 아이가 쓴 글과, 그 앞에 보였던 글의 견줌. 글자가 같은지만 본다.

import { splitSentences } from "@/core/seed/text";
import { sameText } from "./answer";
import type { DidStep, Keep } from "./chain";
import type { LiveOverlap, LiveSay, LiveSeen, LiveWritten } from "./contract";
import type { Desk1 } from "./desk";
import { isReading } from "./heard";
import { keepOf, wordsIn } from "./keep";
import { packNow, perPack } from "./pack";
import { isPeekTold, openedIn, type PeekLog, peekLogOf } from "./peeks";
import { type SaidLine, sayLinesOf } from "./say";
import type { SayLine } from "./stage-schema";
import {
  allSaidIn,
  askOf,
  deskPutAtOf,
  isPutAfter,
  offerLines,
  offersAfter,
} from "./steps";

// ── 쓴 글과 보인 글의 견줌 ──
// 글자가 같은지만 본다. 아이가 보고 썼는지, 스스로 떠올려 썼는지는 앱이 모른다.

/**
 * 견주는 글의 가장 짧은 길이. 이보다 짧으면 우연히 겹치기 쉬워 견주지 않는다.
 * 오늘 글의 가장 짧은 문장은 영어 세 낱말(I drink juice.), 우리말 여덟 글자(나는 주스를 마셔요)다. "우유를 마셔요" 같은 여섯 글자의 말은 제 말로 간추린 글에도 들어간다.
 */
const LEAST_WORDS = 3;

const LEAST_HANGUL = 7;

const isLongEnough = (text: string) =>
  wordsIn(text).length >= LEAST_WORDS ||
  (text.match(/[가-힣]/g)?.length ?? 0) >= LEAST_HANGUL;

/** 띄어쓰기 · 문장 부호 · 대소문자를 뺀 글. starts 는 낱말이 시작하던 자리다. */
function bareOf(text: string) {
  const starts = new Set<number>();
  let bare = "";
  const words = text.normalize("NFC").toLowerCase().replace(/['‘’]/g, "");
  for (const [word] of words.matchAll(/[\p{L}\p{N}]+/gu)) {
    starts.add(bare.length);
    bare += word;
  }
  return { bare, starts };
}

/** 글이 다른 글을 통째로 담았는가. 영어 낱말의 중간에서 끊긴 것(drinks 에 든 drink)은 담은 것이 아니다. */
function holds(whole: string, part: string): boolean {
  const { bare, starts } = bareOf(whole);
  const { bare: own } = bareOf(part);
  const isCut = (at: number) =>
    !starts.has(at) && /^[a-z0-9]{2}$/.test(bare.slice(at - 1, at + 1));
  for (let at = bare.indexOf(own); at >= 0; at = bare.indexOf(own, at + 1))
    if (!(at > 0 && isCut(at)) && !isCut(at + own.length)) return own !== "";
  return false;
}

/** 쓴 글과 보인 글이 같거나, 한쪽이 다른 쪽을 통째로 담았는가. 보인 글은 문장마다, 우리말에 섞인 영어마다도 견준다. */
const isSameWriting = (wrote: string, shown: string) =>
  holds(shown, wrote) ||
  [shown, ...splitSentences(shown), ...englishRunsOf(shown).map((r) => r.text)]
    .filter(isLongEnough)
    .some((part) => holds(wrote, part));

/** 글자 두 개씩의 묶음. 띄어쓰기 · 문장 부호 · 대소문자를 뺀 글에서 뽑는다. */
const pairsOf = (text: string) => {
  const chars = [...bareOf(text).bare];
  return chars.slice(1).map((c, i) => `${chars[i]}${c}`);
};

/** 쓴 글과 가장 많이 겹친 글. 비율이 같으면 앞에 적힌 것이다. 판정에 쓰지 않는다. */
function mostSharedOf(
  wrote: string,
  seen: readonly LiveSeen[],
): LiveOverlap | null {
  const own = pairsOf(wrote);
  let most: LiveOverlap | null = null;
  for (const one of seen) {
    const theirs = new Set(pairsOf(one.text));
    const shared = own.filter((pair) => theirs.has(pair)).length;
    const share = Math.round((shared / own.length) * 1000) / 1000;
    if (share > (most?.share ?? 0)) most = { ...one, share };
  }
  return most;
}

const seenSay = (turn: number, say: readonly SayLine[]): LiveSeen[] =>
  say
    .flatMap(({ ko, en }) => [en, ko])
    .flatMap((text) =>
      text ? [{ turn, from: "say", deskId: null, text }] : [],
    );

/** 종이에 보이는 글. 정답 칸과 아이가 쓰거나 고른 것은 뺀다. */
function seenPaper(turn: number, { id, stage, story }: Desk1): LiveSeen[] {
  const of = (
    from: LiveSeen["from"],
    texts: readonly (string | null | undefined)[],
  ) =>
    texts.flatMap((text) => (text ? [{ turn, from, deskId: id, text }] : []));
  // 쓰기 종이에는 글이 영어로 함께 놓인다. 문장의 뜻은 도움을 받은 뒤에 눌러야 보이므로 tap 이다
  if (stage.kind === "write")
    return [
      ...of("ask", [stage.write.promptKo, stage.taskKo]),
      ...of("paper", [
        story?.title,
        ...(story?.sentences.map((s) => s.en) ?? []),
      ]),
      ...of("tap", story?.sentences.map((s) => s.ko) ?? []),
    ];
  const { find, choose, build, compare, note } = stage;
  return [
    ...of("ask", [
      packNow().askedKo[id],
      find?.questionKo,
      choose?.stemKo,
      compare?.askKo,
      stage.taskKo,
    ]),
    ...of("paper", [
      story?.title,
      ...(story?.sentences.map((s) => s.en) ?? []),
      choose?.stemEn,
      ...(choose?.options ?? []),
      build?.frameEn,
      ...(build?.tiles ?? []),
      ...(compare
        ? [compare.leftEn, compare.leftKo, compare.rightEn, compare.rightKo]
        : []),
      ...(note?.linesKo ?? []),
      ...(note?.examples.flatMap((e) => [e.en, e.ko]) ?? []),
    ]),
    // 문장을 눌러 뜻을 펴는 것은 이야기를 읽는 종이와 쓰기 종이(위)다. 문장을 고르거나 물음에 답하는 종이에서는 뜻이 나오지 않는다
    ...of(
      "tap",
      stage.kind === "story" ? (story?.sentences.map((s) => s.ko) ?? []) : [],
    ),
  ];
}

/** 덮인 채 기다리는 활동의 쪽지에 보이는 글(화면은 맨 앞 하나만 보인다). */
const seenKept = ({ waiting: [front] }: Keep): LiveSeen[] => {
  if (!front) return [];
  const { desk, coveredAt } = front;
  const text = isReading(desk) ? (desk.story?.title ?? "") : askOf(desk);
  return [{ turn: coveredAt, from: "ask", deskId: desk.id, text }];
};

/** 글로 쓰는 종이에 쓴 글을 그때까지 보인 글과 견준다. 쓴 글이 아니거나 짧으면 null. 같은 글이 여럿이면 가장 나중에 보인 것을 적는다. open 은 그 수업을 연 첫 말이다. */
export function writtenOf(
  steps: readonly Pick<
    DidStep,
    | "turn"
    | "desk"
    | "input"
    | "event"
    | "deskAfter"
    | "say"
    | "noReply"
    | "output"
  >[],
  at: number,
  log: PeekLog = peekLogOf({ steps }),
  open: readonly LiveSay[] = packNow().opening,
): LiveWritten | null {
  const step = steps[at];
  const [first] = steps;
  if (step?.event.act.type !== "wrote" || !first) return null;
  const { text } = step.event.act;
  if (!isLongEnough(text)) return null;
  const past = steps.slice(0, at);
  // 응답 없는 걸음에서는 앞 차례의 말이 말풍선에 그대로 남는다
  const last = past.findLast((s) => !s.noReply);
  const opening = seenSay(0, sayLinesOf(open));
  const isTap = (s: LiveSeen) => s.from === "tap";
  const paper = seenPaper(deskPutAtOf(past), step.desk);
  const now = [
    ...(last ? seenSay(last.turn, last.say) : opening),
    // 내어 준 말은 말풍선의 말과 달리 응답 없는 걸음 뒤에는 화면에 없다
    ...(last ? seenSay(last.turn, offerLines(offersAfter(past))) : []),
    ...paper.filter((s) => !isTap(s)),
    ...seenKept(keepOf(past)),
  ];
  const earlier = [
    ...opening,
    ...seenPaper(0, first.desk),
    ...past.flatMap((s) => [
      ...(isPutAfter(s) ? seenPaper(s.turn, s.deskAfter) : []),
      ...seenSay(s.turn, allSaidIn(s)),
    ]),
  ].reverse();
  // 눌러야 보이는 뜻은 지금 종이의 것도 보인 글로 세지 않고, 따로 적는다. 화면이 편 문장을 알린 기록에서는 실제로 편 것만 본다
  const opened = new Set(
    openedIn(steps, log)
      .filter(({ note }) => !note.word && note.afterTurn < step.turn)
      .map(({ note, ko }) => `${note.deskId} ${ko}`),
  );
  const isTold = isPeekTold(log, step.turn);
  const tap = [...paper, ...earlier].filter(
    (s) => isTap(s) && (!isTold || opened.has(`${s.deskId} ${s.text}`)),
  );
  // 쓸 때도 보이던 글은 앞에서 보인 글로 다시 세지 않는다
  const shown = earlier.filter(
    (s) => !isTap(s) && !now.some((n) => n.text === s.text),
  );
  const overlap = {
    now: mostSharedOf(text, now),
    earlier: mostSharedOf(text, shown),
    tap: mostSharedOf(text, tap),
  };
  const find = (seen: readonly LiveSeen[]) =>
    seen.find((s) => isSameWriting(text, s.text)) ?? null;
  const inNow = find(now);
  if (inNow) return { match: "now", at: inNow, overlap };
  const inEarlier = find(shown);
  if (inEarlier) return { match: "earlier", at: inEarlier, overlap };
  return { match: "none", at: find(tap), overlap };
}

// ── 한국어를 적는 칸의 영어 문장 ──

/** 글에 이어진 영어 낱말들과, 그 바로 뒤의 글. */
const englishRunsOf = (text: string) =>
  [
    ...text.matchAll(
      /[A-Za-z][A-Za-z0-9'’-]*(?:[\s,]+[A-Za-z0-9][A-Za-z0-9'’-]*)*[.!?]*/g,
    ),
  ].map((m) => ({ text: m[0], after: text.slice(m.index + m[0].length) }));

/**
 * 한국어를 적는 칸에 든 영어 문장. 다음 가운데 하나면 문장으로 본다. 영어 낱말이나 이어진 말(takes the bus)을 섞어 말하는 것은 정상이다.
 * 대문자로 시작해 문장 부호로 끝나는 세 낱말 이상 · 재료나 같은 줄에 있는 문장 · 사람을 가리키는 말(I, He …)로 시작하고 뒤에 '문장'이라고 부른 것 · 한글이 하나도 없는 칸의 두 낱말 이상.
 */
function sentencesInKo(text: string, en: string): string[] {
  const known = [en, ...preparedLines().map((l) => l.en)];
  const isAllEnglish = !/[가-힣]/.test(text);
  return englishRunsOf(text)
    .filter(({ text: run, after }) => {
      const { length } = wordsIn(run);
      if (length < 2) return false;
      return (
        isAllEnglish ||
        (length >= LEAST_WORDS &&
          ((/^[A-Z]/.test(run) && /[.!?]$/.test(run)) ||
            known.some((line) => sameText(line, run)))) ||
        (/^(?:I|You|He|She|It|We|They)\s/.test(run) &&
          /^['"’”]?\s*문장/.test(after))
      );
    })
    .map(({ text: run }) => run);
}

/** 이 차례의 말에서 한국어를 적는 칸(말의 한국어 줄, 영어 문장의 뜻)에 영어 문장이 들어간 것. 기록에만 적고, 말을 고치거나 선생님을 다시 부르지 않는다. */
export function englishInKoOf(lines: readonly SaidLine[]): string[] {
  const issue = (nameKo: string, found: readonly string[]) =>
    found.length === 0
      ? []
      : [
          `${nameKo}에 영어 문장이 들어 있다: ${found.map((f) => `"${f}"`).join(", ")}`,
        ];
  return [
    ...issue(
      "한국어 말의 줄",
      lines.flatMap((l) => sentencesInKo(l.talkKo, l.en)),
    ),
    ...issue(
      "영어 문장의 뜻을 적는 칸",
      lines.flatMap((l) => sentencesInKo(l.meaningKo, l.en)),
    ),
  ];
}

// ── 선생님이 만든 문장 ──

const preparedLines = perPack(({ shelf }) =>
  shelf.flatMap(({ stage }) =>
    stage.kind === "write" ? [] : (stage.story?.sentences ?? []),
  ),
);
