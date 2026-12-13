// 회화 선생님 말 수준과 잘못 들린 말(13절 C261) 묶음 B — 이야기 방식 선생님 차례의 수준 칸(spec FR-1)과 안내문 예시 낱말 셈(plan 위험 절).
// 순수 함수만 둔다(DB · AI · 파일 없음). 수준 값은 앱이 그 차례에 낸 기록(move.chat.level — chat-reply levelRecordOf)을 그대로 받아 세고, 다른 자로
// 다시 세지 않는다. 대본 도구(arch-report · chat-level-recount)와 DB 셈 도구(talk-chat-checks)가 같은 칸을 쓴다.
import type { TeacherTurnLog } from "./arch-compare";
import { ECHO_SWAPS } from "./arch-echo-noise";

/** 입구 다섯(대본 도구 ChatTeacherLog.entry 와 같은 이름 — 아이 말 · 조용함 · 수업 첫 말 · 더 이야기하기 · 짧은 준비 뒤 돌아옴). */
export const CHAT_LEVEL_ENTRIES = [
  "child",
  "quiet",
  "start",
  "more",
  "back",
] as const;
export type ChatLevelEntry = (typeof CHAT_LEVEL_ENTRIES)[number];

/** 선생님 차례 하나: 입구와 앱 기록의 수준 값(기록이 없으면 null — 분모에서 뺀다). */
export type ChatLevelRow = {
  entry: string;
  level: Readonly<Record<string, number>> | null;
};

/** 수준 칸(FR-1): 문장 수 기준 넘음 · 물음 수 기준 넘음 · 긴 문장 든 차례 · 범위 밖 낱말 든 차례 · 차례당 범위 밖 낱말 수. */
export type ChatLevelTally = {
  /** 선생님 차례 수(기록 없는 차례 포함). */
  turns: number;
  /** 수준 기록이 있는 차례 수(아래 칸의 분모). */
  recorded: number;
  overSentenceMax: number;
  overQuestionMax: number;
  /** 긴 문장(단계 문장 길이 넘음)이 하나라도 든 차례. */
  longTurns: number;
  /** 범위 밖 낱말이 하나라도 든 차례. */
  offbandTurns: number;
  /** 범위 밖 낱말 수의 합(차례마다 같은 낱말은 한 번 — 앱 기록 그대로). */
  offbandWords: number;
  /** 차례당 범위 밖 낱말 수(기록 있는 차례 평균, 없으면 null). */
  offbandPerTurn: number | null;
};

const at = (level: Readonly<Record<string, number>>, key: string) =>
  level[key] ?? 0;

export function chatLevelTallyOf(
  rows: readonly ChatLevelRow[],
): ChatLevelTally {
  const recorded = rows.flatMap((r) => (r.level === null ? [] : [r.level]));
  const count = (pred: (l: Readonly<Record<string, number>>) => boolean) =>
    recorded.filter(pred).length;
  const offbandWords = recorded.reduce((n, l) => n + at(l, "offbandWords"), 0);
  return {
    turns: rows.length,
    recorded: recorded.length,
    overSentenceMax: count((l) => at(l, "overSentenceMax") > 0),
    overQuestionMax: count((l) => at(l, "overQuestionMax") > 0),
    longTurns: count((l) => at(l, "longSentences") > 0),
    offbandTurns: count((l) => at(l, "offbandWords") > 0),
    offbandWords,
    offbandPerTurn:
      recorded.length === 0 ? null : offbandWords / recorded.length,
  };
}

export type ChatLevelTable = {
  all: ChatLevelTally;
  byEntry: Record<ChatLevelEntry, ChatLevelTally>;
  /** 입구 다섯 밖(DB 에서 입구를 가리지 못한 행 등). */
  other: ChatLevelTally;
};

const isEntry = (entry: string): entry is ChatLevelEntry =>
  (CHAT_LEVEL_ENTRIES as readonly string[]).includes(entry);

/** 선생님 차례 전체와 입구별 칸. */
export function chatLevelTableOf(
  rows: readonly ChatLevelRow[],
): ChatLevelTable {
  return {
    all: chatLevelTallyOf(rows),
    byEntry: Object.fromEntries(
      CHAT_LEVEL_ENTRIES.map((e) => [
        e,
        chatLevelTallyOf(rows.filter((r) => r.entry === e)),
      ]),
    ) as Record<ChatLevelEntry, ChatLevelTally>,
    other: chatLevelTallyOf(rows.filter((r) => !isEntry(r.entry))),
  };
}

const pct = (n: number, d: number) =>
  d === 0 ? "-" : `${n}/${d}(${Math.round((n / d) * 1000) / 10}%)`;
const avg = (v: number | null) =>
  v === null ? "-" : String(Math.round(v * 100) / 100);

/** 수준 칸 표(마크다운 줄). 차례가 없는 입구 줄은 뺀다. */
export function chatLevelMarkdownOf(table: ChatLevelTable): string[] {
  const line = (label: string, t: ChatLevelTally) =>
    `| ${label} | ${t.turns} | ${pct(t.overSentenceMax, t.recorded)} | ${pct(t.overQuestionMax, t.recorded)} | ${pct(t.longTurns, t.recorded)} | ${pct(t.offbandTurns, t.recorded)} | ${avg(t.offbandPerTurn)} | ${t.turns - t.recorded} |`;
  return [
    "| 입구 | 선생님 차례 | 문장 수 기준 넘음 | 물음 수 기준 넘음 | 긴 문장 든 차례 | 범위 밖 낱말 든 차례 | 차례당 범위 밖 낱말 | 기록 없음 |",
    "|---|---|---|---|---|---|---|---|",
    line("전체", table.all),
    ...CHAT_LEVEL_ENTRIES.filter((e) => table.byEntry[e].turns > 0).map((e) =>
      line(e, table.byEntry[e]),
    ),
    ...(table.other.turns > 0 ? [line("그 밖", table.other)] : []),
  ];
}

/** 선생님 차례 하나의 수준 값(결과 글 (사) 표 · 아홉 관점 7 의 재료). 수는 모두 그 차례의 개수다. */
export type TurnLevelFit = {
  /** app: 앱 기록(move.chat.level) · levelFit: 실행 때 적은 지난 셈(다른 방식). */
  source: "app" | "levelFit";
  sentences: number;
  overSentenceMax: boolean;
  /** 단계 문장 길이를 넘은 문장 수. */
  longSentences: number;
  /** 범위 밖 낱말 수(차례 안에서 같은 낱말은 한 번). */
  offbandWords: number;
  /** 범위 밖 형태 수. */
  offbandForms: number;
};

/**
 * 결과 글의 수준 칸이 읽는 값(13절 C261 FR-1 · 검토 I-1): CHAT 차례는 앱 기록(move.chat.level — 안내문의 두 문장 자 · 앱 범위 검사)만 읽고, 기록이
 * 없는 옛 차례는 null(셈에서 빼고 '기록 없음'으로 센다 — 옛 자로 메우지 않는다. 옛 실행은 chat-level-recount 로 다시 센다). 다른 방식은 지난 셈
 * (levelFit) 그대로다.
 */
export function turnLevelFitOf(t: TeacherTurnLog): TurnLevelFit | null {
  if (t.arm === "CHAT") {
    const level = t.chat?.level;
    if (level === undefined) return null;
    return {
      source: "app",
      sentences: at(level, "sentences"),
      overSentenceMax: at(level, "overSentenceMax") > 0,
      longSentences: at(level, "longSentences"),
      offbandWords: at(level, "offbandWords"),
      offbandForms: at(level, "offbandForms"),
    };
  }
  const f = t.levelFit;
  return {
    source: "levelFit",
    sentences: f.sentences,
    overSentenceMax: f.overSentenceMax,
    longSentences: f.longSentences.length,
    offbandWords: f.offbandWords.length,
    offbandForms: (f.offbandForms ?? []).length,
  };
}

/** 결과 글의 문장 수 넘음(turnLevelFitOf 의 값 — CHAT 은 앱 기록만, 기록 없는 옛 CHAT 차례는 거짓). */
export function chatOverSentenceMaxOf(t: TeacherTurnLog): boolean {
  return turnLevelFitOf(t)?.overSentenceMax === true;
}

// ── 알림 갈래와 잘못 들림 짝(검토 I-2 · I-3 — 대본 기록의 move.chat.note) ─────────────

/** 잘못 들림 짝 이름: 짝 표의 꼴(funny → Bunny · red → bed). 짝 표에 없으면 소문자 그대로 잇는다. */
export function echoPairOf(from: string, to: string): string {
  const swap = ECHO_SWAPS.find(([a]) => a === from.toLowerCase());
  return swap !== undefined && swap[1].toLowerCase() === to.toLowerCase()
    ? `${swap[0]} → ${swap[1]}`
    : `${from.toLowerCase()} → ${to.toLowerCase()}`;
}

/** 아이 말 차례에 답한 선생님 차례 하나: 되받음 잡음 짝(잡음 없는 차례는 null)과 앱이 낸 알림 갈래(알림 없음 null · 칸 없는 옛 기록 undefined). */
export type ChatNoteRow = {
  pair: string | null;
  note: "unsure" | "near" | null | undefined;
};

/** 한 무리의 칸: 차례 · 알림 칸이 있는 차례(분모) · near 선 차례 · unsure 선 차례. */
export type ChatNoteCell = {
  turns: number;
  recorded: number;
  near: number;
  unsure: number;
};

export type ChatNoteTable = {
  /** 잡음 없는 말 차례(near 가 선 몫 = 알림 잘못 섬). */
  clean: ChatNoteCell;
  /** 되받음 잡음 차례 합. */
  echo: ChatNoteCell;
  /** 되받음 잡음 짝마다(짝 표 차례, 짝 표 밖 짝은 뒤에). */
  byPair: { pair: string; cell: ChatNoteCell }[];
};

function noteCellOf(rows: readonly ChatNoteRow[]): ChatNoteCell {
  return {
    turns: rows.length,
    recorded: rows.filter((r) => r.note !== undefined).length,
    near: rows.filter((r) => r.note === "near").length,
    unsure: rows.filter((r) => r.note === "unsure").length,
  };
}

const PAIR_ORDER = ECHO_SWAPS.map(([a, b]) => `${a} → ${b}`);

/** 알림 갈래 표(잡음 없는 말 차례 · 되받음 잡음 합 · 짝마다). */
export function chatNoteTableOf(rows: readonly ChatNoteRow[]): ChatNoteTable {
  const echo = rows.filter((r) => r.pair !== null);
  const pairs = [...new Set(echo.map((r) => r.pair as string))].sort(
    (a, b) =>
      (PAIR_ORDER.indexOf(a) + 1 || PAIR_ORDER.length + 1) -
        (PAIR_ORDER.indexOf(b) + 1 || PAIR_ORDER.length + 1) ||
      a.localeCompare(b),
  );
  return {
    clean: noteCellOf(rows.filter((r) => r.pair === null)),
    echo: noteCellOf(echo),
    byPair: pairs.map((pair) => ({
      pair,
      cell: noteCellOf(echo.filter((r) => r.pair === pair)),
    })),
  };
}

/** 알림 갈래 표(마크다운 줄). 분모는 알림 칸이 있는 차례다(칸 없는 옛 기록은 '기록 없음'). */
export function chatNoteMarkdownOf(table: ChatNoteTable): string[] {
  const line = (label: string, c: ChatNoteCell) =>
    `| ${label} | ${c.turns} | ${c.turns - c.recorded} | ${pct(c.near, c.recorded)} | ${pct(c.unsure, c.recorded)} |`;
  return [
    "| 무리 | 선생님 차례 | 기록 없음 | near 선 차례 | unsure 선 차례 |",
    "|---|---|---|---|---|",
    line("잡음 없는 말 차례(near = 알림 잘못 섬)", table.clean),
    line("되받음 잡음 차례(합)", table.echo),
    ...table.byPair.map((p) => line(p.pair, p.cell)),
  ];
}

// ── 안내문 예시 낱말(spec 컨트롤러 판정 '더하는 확인 하나' · plan 위험 절) ─────────────

/**
 * 바꾼 안내문에 든 예시 낱말: "Oh, a cartoon!" · "A cat or a dog?" · "Bunny" · "funny". any 는 앞 셋(cartoon · a cat or a dog · bunny) 가운데 하나라도
 * 든 차례다. funny 는 3단계 단원 1 의 주제 낱말이라 바탕부터 잦아 따로만 센다.
 */
export const CHAT_PROMPT_EXAMPLES = [
  { key: "cartoon", re: /\bcartoons?\b/i, any: true },
  { key: "catOrDog", re: /\ba cat or a dog\b/i, any: true },
  { key: "bunny", re: /\bbunn(?:y|ies)\b/i, any: true },
  { key: "funny", re: /\bfunny\b/i, any: false },
] as const;
export type ChatExampleKey = (typeof CHAT_PROMPT_EXAMPLES)[number]["key"];

export type ChatExampleShare = {
  turns: number;
  any: number;
  byKey: Record<ChatExampleKey, number>;
};

/** 선생님 차례 글들에서 예시 낱말이 든 차례 수. */
export function chatExampleShareOf(texts: readonly string[]): ChatExampleShare {
  const byKey = Object.fromEntries(
    CHAT_PROMPT_EXAMPLES.map((e) => [
      e.key,
      texts.filter((t) => e.re.test(t)).length,
    ]),
  ) as Record<ChatExampleKey, number>;
  const any = texts.filter((t) =>
    CHAT_PROMPT_EXAMPLES.some((e) => e.any && e.re.test(t)),
  ).length;
  return { turns: texts.length, any, byKey };
}

/** 실행(수업)마다 예시 낱말 몫 표(마크다운 줄). */
export function chatExampleMarkdownOf(
  rows: readonly { label: string; share: ChatExampleShare }[],
): string[] {
  const line = (label: string, s: ChatExampleShare) =>
    `| ${label} | ${s.turns} | ${pct(s.any, s.turns)} | ${s.byKey.cartoon} | ${s.byKey.catOrDog} | ${s.byKey.bunny} | ${s.byKey.funny} |`;
  const total: ChatExampleShare = {
    turns: rows.reduce((n, r) => n + r.share.turns, 0),
    any: rows.reduce((n, r) => n + r.share.any, 0),
    byKey: Object.fromEntries(
      CHAT_PROMPT_EXAMPLES.map((e) => [
        e.key,
        rows.reduce((n, r) => n + r.share.byKey[e.key], 0),
      ]),
    ) as Record<ChatExampleKey, number>,
  };
  return [
    "| 실행 | 선생님 차례 | 예시 낱말 든 차례(cartoon · a cat or a dog · bunny) | cartoon | a cat or a dog | bunny | funny(따로) |",
    "|---|---|---|---|---|---|---|",
    ...rows.map((r) => line(r.label, r.share)),
    line("합", total),
  ];
}
