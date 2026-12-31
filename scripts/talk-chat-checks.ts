// 회화 수업 다듬기의 확인 셋 도구(13절 C258 · intent 2026-12-07-회화-수업-다듬기 spec FR-13 · 설계 4, plan 묶음 E · 접점 아 · AC-29m).
// 이야기 방식 수업의 기록에서 '아이가 스스로 말한 횟수 · 대화가 이어진 길이 · 침묵 뒤 재참여'와 끝난 길을 센다. 학습 근거 · 통과 · 승급의
// 입력이 아니고 새 DB 칸도 없다. 셈은 spec 설계 4 그대로다.
//  - 말한 차례 = 말 입력 행. 도움 없이 = 그 가운데 힌트 종류가 없고(none 포함) 그 차례에 한국어 도움이 없는 행.
//  - 선생님 말 바로 다음 = 바로 앞 아이 행이 조용함이 아닌 말 입력 행(수업 첫 아이 행이면 앞이 선생님 말뿐이라 든다).
//  - 이어진 길이 = 조용함 행이 끼지 않고 이어진 말 입력 행 수. 모름 단추 · 눌렀으나 듣지 못함(· 입력 방식이 빈) 행은 끊지도 세지도 않는다.
//  - 침묵 묶음 = 이어진 조용함 행 묶음. 묶음 뒤 다음 아이 행이 있으면(조용함이 아니면) 다시 참여, 그 가운데 말 입력이면 다시 말함.
//  - 듣지 못한 듣기 = 아이 행과 한국어 문답 행의 듣기 사건 기록에서 결과 종류가 result 가 아닌 것(행이 남지 않은 듣기는 세지 못한다).
//  - 끝난 길 = 세션 상태와 끝맺음 기록의 까닭.
// .superpowers/tools/dbcheck.mjs 의 셈과 두 곳 다르다(plan 어긋남 10): 모름 · 듣지 못함 행이 길이를 끊지 않고, 한국어 문답 행의 듣기도 센다.
// 회화 선생님 말 수준과 잘못 들린 말(13절 C261 spec FR-7 (나) · AC-7): 선생님 행의 수준 기록(move.chat.level — 대본 도구 chat-level 과 같은 칸:
// 문장 수 기준 넘음 · 물음 수 기준 넘음 · 긴 문장 · 범위 밖 낱말 든 차례 · 차례당 범위 밖 낱말, 선생님 차례 전체와 입구별), 알림 갈래(move.chat.note 의
// unsure · near 수), 되받음 의심(near 차례 바로 뒤 선생님 말에 잘못 들린 낱말 h 가 들고 선생님이 앞서 한 낱말 t 는 들지 않음 — h · t 는 앱 되받음
// 판단 nearHeardOf 로 다시 찾고, 바로 앞 선생님 말 · 앞 차례 글은 서버와 같은 재료 함수 chatNearSourceOf(기록 글 toriRewrite 의 say · 시드 동음이의어
// 묶음)로 만든다)도 센다. 입구는 기록에서 가린다(chatTeacherEntryOf). 되받음 의심을 보려고 아이 · 선생님 행의 글을 메모리에서만 읽고 내지 않는다.
// 사용(워크트리 뿌리에서, Node 24): pnpm talk:checks --db [--db-env <이름>] [--since <YYYY-MM-DD>] [--session <id 앞부분>]…
//        pnpm talk:checks --fixture <고정 표본 파일>
// 출력은 수만이다: 아이 말 · 선생님 말 · 이름 · 프로필 id 를 내지 않고 세션 id 는 앞 여덟 자만 낸다. DB 는 읽기 전용 거래로만 읽고 접속 값은 환경
// 변수에서 받는다. 띄우기: node --conditions=react-server --import tsx(server-only 를 빈 모듈로 풀어 src/server/db 를 가져온다, talk-chat-compare 와 같다).
// 종료 코드: 0 냄, 2 인자 · 환경 · 읽기 오류. 순수 꼴(셈 · 행 → 입력 · 출력 줄 · 분포 · 인자)을 내보내고 접속 · 출력은 직접 실행될 때만 한다.
import { readFileSync, realpathSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { chatNearSourceOf } from "../src/core/conversation/chat-turn-plan";
import { nearHeardOf } from "../src/core/conversation/near-heard";
import {
  CHAT_LEVEL_ENTRIES,
  type ChatLevelTable,
  type ChatLevelTally,
  chatLevelMarkdownOf,
  chatLevelTableOf,
} from "./exp/chat-level";

/** 끝난 길의 세션 상태(sessions.status 열거와 같은 값). */
export const CHAT_CHECKS_STATUSES = [
  "in_progress",
  "completed",
  "aborted",
  "archived",
] as const;
export type ChatChecksStatus = (typeof CHAT_CHECKS_STATUSES)[number];

/** 듣기 결과 종류 가운데 들은 것(client-listen 의 result). 나머지(no-result · stalled · deaf · error:… · interrupted:…)는 듣지 못한 듣기다. */
const HEARD = "result";
/** 출력에 내는 세션 id 앞부분의 길이. */
const SESSION_PREFIX_LENGTH = 8;

const ChatChecksRowSchema = z.strictObject({
  turnNo: z.number().int(),
  inputMode: z.enum(["speech", "dont_know", "quiet"]).nullable(),
  nospeech: z.boolean(),
  hintKind: z.string().nullable(),
  koHelpBefore: z.boolean(),
  listens: z.array(z.string()),
});

/** 선생님 행의 입구(대본 도구의 다섯 + 기록에서 가리지 못한 other). */
export const CHAT_TEACHER_ENTRIES = [...CHAT_LEVEL_ENTRIES, "other"] as const;
export type ChatTeacherEntry = (typeof CHAT_TEACHER_ENTRIES)[number];

/** 알림 갈래(move.chat.note — 13절 C261 FR-6). */
const CHAT_NOTES = ["unsure", "near"] as const;

const ChatTeacherRowSchema = z.strictObject({
  turnNo: z.number().int(),
  entry: z.enum(CHAT_TEACHER_ENTRIES),
  level: z.record(z.string(), z.number()).nullable(),
  note: z.enum(CHAT_NOTES).nullable(),
  echoSuspect: z.boolean(),
});
export type ChatTeacherRow = z.infer<typeof ChatTeacherRowSchema>;

export const ChatChecksInputSchema = z.strictObject({
  rows: z.array(ChatChecksRowSchema),
  koListens: z.array(z.string()),
  status: z.enum(CHAT_CHECKS_STATUSES),
  closingReason: z.string().nullable(),
  /** 선생님 행(수만 — 13절 C261). 이 칸이 생기기 전 고정 표본에는 없다. */
  teachers: z.array(ChatTeacherRowSchema).optional(),
});
export type ChatChecksInput = z.infer<typeof ChatChecksInputSchema>;

/** 고정 표본 파일의 꼴(구조만 — 글 칸 · 이름 · id 없음). */
export const ChatChecksFixtureSchema = z.strictObject({
  note: z.string(),
  lessons: z.array(
    z.strictObject({ label: z.string(), input: ChatChecksInputSchema }),
  ),
});

export type ChatChecks = {
  /** 말할 차례(아이 행) 수. */
  turns: number;
  /** 말한 차례(말 입력 행) 수. */
  spoke: number;
  /** 도움 없이 말한 차례 수. */
  spokeUnaided: number;
  /** 선생님 말 바로 다음에 말한 차례 수. */
  spokeRightAfter: number;
  /** 조용함이 끼지 않고 이어진 말의 가장 긴 길이. */
  longestRun: number;
  /** 침묵 묶음 수. */
  quietEpisodes: number;
  /** 침묵 묶음 뒤 다시 참여한 수. */
  rejoined: number;
  /** 그 가운데 다시 말한 수. */
  respoke: number;
  /** 조용함 차례 수. */
  quiet: number;
  /** 모름 단추 차례 수(눌렀으나 듣지 못함 밖). */
  dontKnow: number;
  /** 눌렀으나 듣지 못함 차례 수. */
  nospeech: number;
  /** 듣지 못한 듣기 수(아이 행 + 한국어 문답 행). */
  missedListens: number;
  /** 듣지 못한 듣기의 결과 종류별 수(처음 나온 차례). */
  missedByKind: Record<string, number>;
  ending: { status: ChatChecksStatus; closingReason: string | null };
};

/** 수업 기록 → 확인 셋 · 끝난 길(순수). */
export function chatChecksOf(input: ChatChecksInput): ChatChecks {
  const { rows } = input;
  let spoke = 0;
  let spokeUnaided = 0;
  let spokeRightAfter = 0;
  let longestRun = 0;
  let run = 0;
  let quietEpisodes = 0;
  let rejoined = 0;
  let respoke = 0;
  let quiet = 0;
  let dontKnow = 0;
  let nospeech = 0;
  // 입력 방식이 빈 행은 말도 조용함도 다시 참여도 아니다(spec 설계 4: 다시 참여는 말 입력 · 모름 단추 · 눌렀으나 듣지 못함 셋).
  // 그런 행은 건너뛰고, '침묵 묶음 바로 뒤'는 건너뛴 행을 뺀 바로 앞 행으로 본다(코드 검토 m1).
  let prevMode: ChatChecksInput["rows"][number]["inputMode"] = null;
  rows.forEach((r) => {
    if (r.inputMode === null) return;
    const afterQuiet = prevMode === "quiet";
    prevMode = r.inputMode;
    if (r.inputMode === "quiet") {
      quiet += 1;
      run = 0;
      if (!afterQuiet) quietEpisodes += 1;
      return;
    }
    if (afterQuiet) {
      rejoined += 1;
      if (r.inputMode === "speech") respoke += 1;
    }
    if (r.inputMode === "dont_know") {
      if (r.nospeech) nospeech += 1;
      else dontKnow += 1;
    }
    if (r.inputMode !== "speech") return;
    spoke += 1;
    if ((r.hintKind === null || r.hintKind === "none") && !r.koHelpBefore)
      spokeUnaided += 1;
    if (!afterQuiet) spokeRightAfter += 1;
    run += 1;
    longestRun = Math.max(longestRun, run);
  });
  const missedByKind: Record<string, number> = {};
  for (const kind of [...rows.flatMap((r) => r.listens), ...input.koListens])
    if (kind !== HEARD) missedByKind[kind] = (missedByKind[kind] ?? 0) + 1;
  return {
    turns: rows.length,
    spoke,
    spokeUnaided,
    spokeRightAfter,
    longestRun,
    quietEpisodes,
    rejoined,
    respoke,
    quiet,
    dontKnow,
    nospeech,
    missedListens: Object.values(missedByKind).reduce((n, v) => n + v, 0),
    missedByKind,
    ending: { status: input.status, closingReason: input.closingReason },
  };
}

/** 듣기 요약(client_listen jsonb)의 결과 종류 목록. 꼴이 다르면 빈 목록. */
function listenKindsOf(clientListen: unknown): string[] {
  const listens = (clientListen as { listens?: unknown } | null | undefined)
    ?.listens;
  if (!Array.isArray(listens)) return [];
  return listens.flatMap((l) => {
    const o = (l as { o?: unknown } | null)?.o;
    return typeof o === "string" ? [o] : [];
  });
}

export type ChatChecksChildRecord = {
  turnNo: number;
  inputMode: "speech" | "dont_know" | "quiet" | null;
  hintKind: string | null;
  clientListen: unknown;
};
export type ChatChecksKoRecord = { turnNo: number; clientListen: unknown };

/**
 * DB 행 → 셈 입력(순수). 아이 행은 기록된 차례대로, 한국어 문답 행은 물은 차례대로 받는다. 눌렀으나 듣지 못함은 '모름' 행의 듣기 요약 출처가
 * nospeech 인 것(chat-turn-plan 의 nospeechOf 와 같은 읽기), 그 차례 한국어 도움은 같은 턴 번호의 한국어 문답 행이 있는 것이다.
 */
export function chatChecksInputOfRecords({
  childRows,
  koRows,
  status,
  closingReason,
  turnRows,
  teacherOptions,
}: {
  childRows: readonly ChatChecksChildRecord[];
  koRows: readonly ChatChecksKoRecord[];
  status: ChatChecksStatus;
  closingReason: string | null;
  /** 선생님 · 아이 행 전부(기록된 차례대로). 주면 선생님 행 셈 입력(teachers)을 더한다. */
  turnRows?: readonly ChatChecksTurnRecord[];
  /** 선생님 행 셈의 재료(동음이의어 묶음). */
  teacherOptions?: ChatTeacherRowsOptions;
}): ChatChecksInput {
  const koTurns = new Set(koRows.map((k) => k.turnNo));
  return {
    ...(turnRows === undefined
      ? {}
      : { teachers: chatTeacherRowsOfRecords(turnRows, teacherOptions) }),
    rows: childRows.map((r) => ({
      turnNo: r.turnNo,
      inputMode: r.inputMode,
      nospeech:
        r.inputMode === "dont_know" &&
        (r.clientListen as { src?: unknown } | null | undefined)?.src ===
          "nospeech",
      hintKind: r.hintKind,
      koHelpBefore: koTurns.has(r.turnNo),
      listens: listenKindsOf(r.clientListen),
    })),
    koListens: koRows.flatMap((k) => listenKindsOf(k.clientListen)),
    status,
    closingReason,
  };
}

// ── 선생님 행(13절 C261 FR-7 (나)) ──────────────────────────────────

/** 수업 행 하나(선생님 · 아이, 기록된 차례대로). 글은 되받음 의심을 보는 데만 쓰고 내지 않는다. */
export type ChatChecksTurnRecord = {
  turnNo: number;
  speaker: "tori" | "child";
  segment: string;
  inputMode: "speech" | "dont_know" | "quiet" | null;
  text: string | null;
  /** 선생님 행의 기록 글(응답 JSON — say 를 되받음 재료가 읽는다). 아이 행 · 옛 행에는 없다. */
  toriRewrite?: string | null;
  move: unknown;
};

/** 선생님 행 셈의 재료(서버 chat-turn 이 되받음 판단에 넘기는 것과 같은 동음이의어 묶음 — 시드 lists/homophones.json). */
export type ChatTeacherRowsOptions = {
  homophones?: readonly (readonly string[])[];
};

/** 선생님 행 move 에서 읽을 칸만(꼴이 다르면 없는 것으로 — 옛 행 · 이야기 방식 밖). */
const TeacherMoveSchema = z.object({
  kind: z.string().optional(),
  chat: z
    .object({
      level: z.record(z.string(), z.number()).optional(),
      note: z.enum(CHAT_NOTES).optional(),
      quiet: z.literal(true).optional(),
      removed: z.array(z.string()).optional(),
    })
    .optional(),
});
type TeacherMove = z.infer<typeof TeacherMoveSchema>;

const teacherMoveOf = (move: unknown): TeacherMove => {
  const parsed = TeacherMoveSchema.safeParse(move);
  return parsed.success ? parsed.data : {};
};

/** 선생님 move 의 입구 표지: 짧은 준비 뒤 첫 물음(서버 chat-turn-plan 의 back 입구가 남기는 kind). */
const BACK_KIND = "first_question";
/** 더 이야기하기 토막. */
const MORE_SEGMENT = "more_talk";

/**
 * 선생님 행의 입구(DB 에 입구 칸이 없어 기록에서 가린다): 조용함 표지(move.chat.quiet)면 quiet, 짧은 준비 뒤 첫 물음(move.kind first_question — back
 * 입구와 하나씩 맞는 표지라 바로 앞 아이 행보다 먼저 본다, 검토 M-3)이면 back, 바로 앞 아이 행이 조용함이면 quiet, 다른 아이 행이면 child, 앞에 행이
 * 없으면 start, 더 이야기하기 토막이면 more, 그 밖(아이 행 없이 이은 차례)은 other.
 */
export function chatTeacherEntryOf(
  prev: ChatChecksTurnRecord | undefined,
  row: ChatChecksTurnRecord,
): ChatTeacherEntry {
  const move = teacherMoveOf(row.move);
  if (move.chat?.quiet === true) return "quiet";
  if (move.kind === BACK_KIND) return "back";
  if (prev?.speaker === "child")
    return prev.inputMode === "quiet" ? "quiet" : "child";
  if (prev === undefined) return "start";
  if (row.segment === MORE_SEGMENT) return "more";
  return "other";
}

const spokenOf = (row: ChatChecksTurnRecord): string =>
  [row.text ?? "", ...(teacherMoveOf(row.move).chat?.removed ?? [])].join(" ");

const wordSetOf = (text: string) =>
  new Set((text.match(/[A-Za-z']+/g) ?? []).map((w) => w.toLowerCase()));

/** 말에 그 낱말이 드는가(끝 s · es · ed · ing 꼴과 y → ies 꼴까지 — bunny · bunnies). */
function hasWordForm(said: ReadonlySet<string>, word: string): boolean {
  const w = word.toLowerCase();
  const forms = [w, `${w}s`, `${w}es`, `${w}ed`, `${w}ing`];
  if (w.endsWith("y")) forms.push(`${w.slice(0, -1)}ies`);
  return forms.some((f) => said.has(f));
}

/**
 * 되받음 의심(spec 설계 'DB 셈'): near 를 단 선생님 행 R 의 바로 앞 아이 말 C 와, C 앞 행들로 서버와 같은 재료 함수(chatNearSourceOf — 바로 앞 선생님
 * 행이 실제로 낸 말 · 그 앞 행들의 글 · 동음이의어 묶음)를 만들어 앱 되받음 판단(nearHeardOf)을 다시 돌려 h(들린 낱말) · t(선생님 낱말)를 찾고, R 의
 * 말(글 + 소리 줄로 뺀 문장)에 h 가 들고 t 는 들지 않으면 참이다. 낱말 상한은 C 의 낱말 수로 둔다(앱이 이미 near 를 달았으므로 상한으로 다시 거르지
 * 않는다). h · t 를 못 찾으면 거짓이다.
 */
function echoSuspectOf(
  rows: readonly ChatChecksTurnRecord[],
  at: number,
  options: ChatTeacherRowsOptions,
): boolean {
  const row = rows[at] as ChatChecksTurnRecord;
  if (teacherMoveOf(row.move).chat?.note !== "near") return false;
  const child = rows[at - 1];
  if (child?.speaker !== "child" || !child.text) return false;
  const maxWords = Math.max(1, wordSetOf(child.text).size);
  const source = chatNearSourceOf(rows.slice(0, at - 1), {
    maxWords,
    homophones: options.homophones ?? [],
  });
  if (source === null) return false;
  const near = nearHeardOf({ ...source, heard: child.text });
  if (near === null) return false;
  const said = wordSetOf(spokenOf(row));
  return hasWordForm(said, near.word) && !hasWordForm(said, near.target);
}

/** 수업 행(차례대로) → 선생님 행 셈 입력(순수, 수만 남긴다). */
export function chatTeacherRowsOfRecords(
  rows: readonly ChatChecksTurnRecord[],
  options: ChatTeacherRowsOptions = {},
): ChatTeacherRow[] {
  return rows.flatMap((row, i) => {
    if (row.speaker !== "tori") return [];
    const move = teacherMoveOf(row.move);
    return [
      {
        turnNo: row.turnNo,
        entry: chatTeacherEntryOf(rows[i - 1], row),
        level: move.chat?.level ?? null,
        note: move.chat?.note ?? null,
        echoSuspect: echoSuspectOf(rows, i, options),
      },
    ];
  });
}

export type ChatTeacherChecks = {
  table: ChatLevelTable;
  notes: { unsure: number; near: number };
  echoSuspect: number;
};

/** 선생님 행 → 수준 칸(전체 · 입구별) · 알림 수 · 되받음 의심 수(순수). */
export function chatTeacherChecksOf(
  teachers: readonly ChatTeacherRow[],
): ChatTeacherChecks {
  return {
    table: chatLevelTableOf(teachers),
    notes: {
      unsure: teachers.filter((t) => t.note === "unsure").length,
      near: teachers.filter((t) => t.note === "near").length,
    },
    echoSuspect: teachers.filter((t) => t.echoSuspect).length,
  };
}

const fracOf = (n: number, d: number) => `${n}/${d}`;
const tallyParts = (t: ChatLevelTally) => [
  `문장 수 기준 넘음 ${fracOf(t.overSentenceMax, t.recorded)}`,
  `물음 수 기준 넘음 ${fracOf(t.overQuestionMax, t.recorded)}`,
  `긴 문장 든 차례 ${fracOf(t.longTurns, t.recorded)}`,
  `범위 밖 낱말 든 차례 ${fracOf(t.offbandTurns, t.recorded)}`,
  `차례당 범위 밖 낱말 ${t.offbandPerTurn === null ? "-" : Math.round(t.offbandPerTurn * 100) / 100}`,
];

/** 수업 하나의 선생님 차례 줄(수만). 조용함 입구 칸은 따로 적는다(spec 잣대 '물음 수 — quiet 입구'). */
export function chatTeacherLineOf(c: ChatTeacherChecks): string {
  const { all } = c.table;
  const quiet = c.table.byEntry.quiet;
  return [
    `  선생님 차례 ${all.turns}(수준 기록 ${all.recorded})`,
    ...tallyParts(all),
    `조용함 입구 물음 수 기준 넘음 ${fracOf(quiet.overQuestionMax, quiet.recorded)}`,
    `알림 unsure ${c.notes.unsure} · near ${c.notes.near}`,
    `되받음 의심 ${c.echoSuspect}`,
  ].join(" · ");
}

const endingOf = (e: ChatChecks["ending"]) =>
  `${e.status}(${e.closingReason ?? "끝맺음 기록 없음"})`;

/** 수업 하나의 출력 줄. 수만 담는다(세션 id 는 앞 여덟 자). */
export function chatChecksLineOf(
  lesson: { sessionId: string; level: number | null; unit: number | null },
  c: ChatChecks,
): string {
  const kinds = Object.entries(c.missedByKind)
    .map(([k, v]) => `${k} ${v}`)
    .join(" · ");
  return [
    `수업 ${lesson.sessionId.slice(0, SESSION_PREFIX_LENGTH)} · ${lesson.level ?? "-"}단계 단원 ${lesson.unit ?? "-"}`,
    `말할 차례 ${c.turns}`,
    `말한 차례 ${c.spoke}(도움 없이 ${c.spokeUnaided})`,
    `선생님 말 바로 다음에 말함 ${c.spokeRightAfter}`,
    `가장 길게 이어진 말 ${c.longestRun}`,
    `침묵 묶음 ${c.quietEpisodes} 가운데 다시 참여 ${c.rejoined}(다시 말함 ${c.respoke})`,
    `조용함 차례 ${c.quiet}`,
    `모름 단추 ${c.dontKnow} · 눌렀으나 듣지 못함 ${c.nospeech}`,
    `듣지 못한 듣기 ${c.missedListens}${kinds === "" ? "" : `(${kinds})`}`,
    `끝난 길 ${endingOf(c.ending)}`,
  ].join(" · ");
}

export type ChatEndingTally = {
  status: ChatChecksStatus;
  closingReason: string | null;
  lessons: number;
};

/** 끝난 길 분포: 상태와 까닭의 짝마다 수업 수(처음 나온 차례). */
export function chatEndingTallyOf(
  all: readonly ChatChecks[],
): ChatEndingTally[] {
  const tally = new Map<string, ChatEndingTally>();
  for (const { ending } of all) {
    const key = endingOf(ending);
    const hit = tally.get(key);
    if (hit) hit.lessons += 1;
    else tally.set(key, { ...ending, lessons: 1 });
  }
  return [...tally.values()];
}

export type ChecksArgs = {
  source: "db" | "fixture";
  fixture: string | null;
  dbEnv: string;
  since: string | null;
  sessions: string[];
};

/** 접속 문자열 환경 변수의 기본 이름(앱 서버와 같은 개발 DB). */
export const DEFAULT_DB_ENV = "DATABASE_URL";

export function parseChecksArgs(
  argv: readonly string[],
): { ok: true; args: ChecksArgs } | { ok: false; error: string } {
  let db = false;
  const args: ChecksArgs = {
    source: "db",
    fixture: null,
    dbEnv: DEFAULT_DB_ENV,
    since: null,
    sessions: [],
  };
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    if (flag === "--db") {
      db = true;
      continue;
    }
    if (
      flag !== "--db-env" &&
      flag !== "--since" &&
      flag !== "--session" &&
      flag !== "--fixture"
    )
      return { ok: false, error: `모르는 인자: ${flag}` };
    const v = argv[i + 1];
    if (v === undefined || v.startsWith("--"))
      return { ok: false, error: `${flag} 뒤에 값이 없다` };
    i += 1;
    if (flag === "--db-env") args.dbEnv = v;
    if (flag === "--fixture") args.fixture = v;
    if (flag === "--since") {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(v))
        return { ok: false, error: "--since 는 YYYY-MM-DD" };
      args.since = v;
    }
    if (flag === "--session") {
      if (!/^[0-9a-f-]+$/i.test(v))
        return { ok: false, error: "--session 은 세션 id 앞부분(16진 글자)" };
      args.sessions.push(v.toLowerCase());
    }
  }
  if (db === (args.fixture !== null))
    return {
      ok: false,
      error: "--db 나 --fixture <파일> 가운데 하나가 필요하다",
    };
  args.source = db ? "db" : "fixture";
  return { ok: true, args };
}

type CheckedLesson = {
  sessionId: string;
  level: number | null;
  unit: number | null;
  input: ChatChecksInput;
};

/** 요청자의 집의 이야기 방식 수업을 읽기 전용 거래로 읽는다(글 칸은 되받음 의심을 보는 데만 메모리에서 쓰고 셈 입력 · 출력에 남기지 않는다). */
export async function readDbLessons(
  url: string,
  { since, sessions: prefixes }: Pick<ChecksArgs, "since" | "sessions">,
): Promise<{ lessons: CheckedLesson[]; skipped: string[] }> {
  const { and, asc, eq, inArray, like } = await import("drizzle-orm");
  const { createDb } = await import("../src/server/db");
  const { homeSessionIds } = await import("./home-family");
  const { attempts, sessions, talkKoHelps, talkTurns } = await import(
    "../src/db/schema/learning"
  );
  const { parseTalkAttemptInput, talkClosingAttemptId } = await import(
    "../src/core/conversation/attempt"
  );
  const { isChatSession } = await import("../src/core/conversation/lead-mode");
  const { dbErrorTag } = await import("../src/server/db/safe-error");
  // 되받음 의심의 동음이의어 묶음: 서버 chat-turn 이 되받음 판단에 넘기는 것과 같은 시드 목록(seedHomophones)
  const { seedHomophones } = await import("../src/server/seed-lists");
  const db = createDb(url, { max: 1 });
  try {
    return await db.transaction(
      async (tx) => {
        const starts = await tx
          .select({ sessionId: attempts.sessionId, input: attempts.input })
          .from(attempts)
          .where(
            and(
              like(attempts.clientAttemptId, "talk-start:%"),
              inArray(attempts.sessionId, homeSessionIds(tx)),
            ),
          );
        const startOf = new Map(
          starts.flatMap((s) => {
            const input = parseTalkAttemptInput(s.input);
            return input?.kind === "talk-start"
              ? [[s.sessionId, input] as const]
              : [];
          }),
        );
        const ids = [...startOf.keys()];
        if (ids.length === 0) return { lessons: [], skipped: [] };
        const found = await tx
          .select({
            id: sessions.id,
            level: sessions.level,
            unit: sessions.unit,
            status: sessions.status,
            startedAt: sessions.startedAt,
          })
          .from(sessions)
          .where(inArray(sessions.id, ids));
        const wanted = found
          .filter((s) => {
            if (s.level === null) return false;
            if (!isChatSession({ start: startOf.get(s.id), level: s.level }))
              return false;
            if (since !== null && s.startedAt < new Date(`${since}T00:00:00`))
              return false;
            return (
              prefixes.length === 0 || prefixes.some((p) => s.id.startsWith(p))
            );
          })
          .sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime());
        const lessons: CheckedLesson[] = [];
        const skipped: string[] = [];
        for (const s of wanted) {
          const { level } = s;
          if (level === null) continue;
          try {
            // 수업마다 저장점을 둔다: 한 수업의 SQL 오류가 바깥 거래를 깨뜨려 뒤 수업까지 읽지 못하게 되지 않게
            const input = await tx.transaction(async (sp) => {
              // 선생님 · 아이 행을 기록된 차례대로 한 번에 읽고 아이 행은 그 가운데서 고른다(차례는 지금 셈과 같은 열쇠)
              const turnRows = await sp
                .select({
                  turnNo: talkTurns.turnNo,
                  speaker: talkTurns.speaker,
                  segment: talkTurns.segment,
                  inputMode: talkTurns.inputMode,
                  hintKind: talkTurns.hintKind,
                  clientListen: talkTurns.clientListen,
                  text: talkTurns.text,
                  toriRewrite: talkTurns.toriRewrite,
                  move: talkTurns.move,
                })
                .from(talkTurns)
                .where(eq(talkTurns.sessionId, s.id))
                .orderBy(asc(talkTurns.recordedAt), asc(talkTurns.turnNo));
              const childRows = turnRows.filter((r) => r.speaker === "child");
              const koRows = await sp
                .select({
                  turnNo: talkKoHelps.turnNo,
                  clientListen: talkKoHelps.clientListen,
                })
                .from(talkKoHelps)
                .where(eq(talkKoHelps.sessionId, s.id))
                .orderBy(asc(talkKoHelps.askedAt), asc(talkKoHelps.seq));
              const [closing] = await sp
                .select({ input: attempts.input })
                .from(attempts)
                .where(
                  eq(attempts.clientAttemptId, talkClosingAttemptId(s.id)),
                );
              const parsed = parseTalkAttemptInput(closing?.input);
              return chatChecksInputOfRecords({
                childRows,
                koRows,
                status: s.status,
                closingReason:
                  parsed?.kind === "talk-closing" ? parsed.reason : null,
                turnRows,
                teacherOptions: { homophones: seedHomophones(level) },
              });
            });
            lessons.push({
              sessionId: s.id,
              level: s.level,
              unit: s.unit,
              input,
            });
          } catch (error) {
            skipped.push(
              `${s.id.slice(0, SESSION_PREFIX_LENGTH)}(${dbErrorTag(error)})`,
            );
          }
        }
        return { lessons, skipped };
      },
      { accessMode: "read only" },
    );
  } finally {
    await db.$client.end().catch(() => {});
  }
}

function readFixtureLessons(file: string): CheckedLesson[] {
  const fixture = ChatChecksFixtureSchema.parse(
    JSON.parse(readFileSync(resolve(file), "utf8")),
  );
  return fixture.lessons.map((l, i) => ({
    sessionId: `표본${i + 1}`,
    level: null,
    unit: null,
    input: l.input,
  }));
}

async function main(): Promise<number> {
  const parsed = parseChecksArgs(process.argv.slice(2));
  if (!parsed.ok) {
    console.error(`talk-chat-checks: ${parsed.error}`);
    return 2;
  }
  const { args } = parsed;
  let lessons: CheckedLesson[];
  let skipped: string[] = [];
  try {
    if (args.source === "fixture")
      lessons = readFixtureLessons(args.fixture as string);
    else {
      const url = process.env[args.dbEnv];
      if (!url) {
        console.error(`talk-chat-checks: ${args.dbEnv} 이 없다`);
        return 2;
      }
      ({ lessons, skipped } = await readDbLessons(url, args));
    }
  } catch (error) {
    // 메시지에 접속 값이 들 수 있어 이름만 낸다
    console.error(
      `talk-chat-checks: 읽기 실패(${error instanceof Error ? error.name : "알 수 없음"})`,
    );
    return 2;
  }
  const teacherRows: ChatTeacherRow[] = [];
  const all = lessons.map((l) => {
    const checks = chatChecksOf(l.input);
    console.log(chatChecksLineOf(l, checks));
    if (l.input.teachers !== undefined) {
      console.log(chatTeacherLineOf(chatTeacherChecksOf(l.input.teachers)));
      teacherRows.push(...l.input.teachers);
    }
    return checks;
  });
  if (teacherRows.length > 0) {
    const t = chatTeacherChecksOf(teacherRows);
    console.log(
      `== 이야기 방식 수업 ${lessons.length}개의 선생님 차례 수준(앱 기록 move.chat.level) · 알림 unsure ${t.notes.unsure} · near ${t.notes.near} · 되받음 의심 ${t.echoSuspect}`,
    );
    for (const line of chatLevelMarkdownOf(t.table)) console.log(`  ${line}`);
  }
  console.log(`== 이야기 방식 수업 ${lessons.length}개의 끝난 길`);
  for (const t of chatEndingTallyOf(all))
    console.log(`  ${endingOf(t)} ${t.lessons}개`);
  if (skipped.length > 0) console.log(`읽지 못함: ${skipped.join(" · ")}`);
  return 0;
}

function isDirectRun(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isDirectRun()) {
  main().then(
    (code) => {
      process.exitCode = code;
    },
    () => {
      console.error("talk-chat-checks: 예상 밖 오류");
      process.exitCode = 2;
    },
  );
}
