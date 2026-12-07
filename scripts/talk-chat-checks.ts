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
// 사용(워크트리 뿌리에서, Node 24): pnpm talk:checks --db [--db-env <이름>] [--since <YYYY-MM-DD>] [--session <id 앞부분>]…
//        pnpm talk:checks --fixture <고정 표본 파일>
// 출력은 수만이다: 아이 말 · 이름 · 프로필 id 를 내지 않고 세션 id 는 앞 여덟 자만 낸다. DB 는 읽기 전용 거래로만 읽고 접속 값은 환경 변수에서
// 받는다. 띄우기: node --conditions=react-server --import tsx(server-only 를 빈 모듈로 풀어 src/server/db 를 가져온다, talk-chat-compare 와 같다).
// 종료 코드: 0 냄, 2 인자 · 환경 · 읽기 오류. 순수 꼴(셈 · 행 → 입력 · 출력 줄 · 분포 · 인자)을 내보내고 접속 · 출력은 직접 실행될 때만 한다.
import { readFileSync, realpathSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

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

export const ChatChecksInputSchema = z.strictObject({
  rows: z.array(ChatChecksRowSchema),
  koListens: z.array(z.string()),
  status: z.enum(CHAT_CHECKS_STATUSES),
  closingReason: z.string().nullable(),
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
}: {
  childRows: readonly ChatChecksChildRecord[];
  koRows: readonly ChatChecksKoRecord[];
  status: ChatChecksStatus;
  closingReason: string | null;
}): ChatChecksInput {
  const koTurns = new Set(koRows.map((k) => k.turnNo));
  return {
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

/** 이야기 방식 수업을 읽기 전용 거래로 읽는다(글 칸은 읽지 않는다). */
async function readDbLessons(
  url: string,
  { since, sessions: prefixes }: Pick<ChecksArgs, "since" | "sessions">,
): Promise<{ lessons: CheckedLesson[]; skipped: string[] }> {
  const { and, asc, eq, inArray, like } = await import("drizzle-orm");
  const { createDb } = await import("../src/server/db");
  const { attempts, sessions, talkKoHelps, talkTurns } = await import(
    "../src/db/schema/learning"
  );
  const { parseTalkAttemptInput, talkClosingAttemptId } = await import(
    "../src/core/conversation/attempt"
  );
  const { isChatSession } = await import("../src/core/conversation/lead-mode");
  const { dbErrorTag } = await import("../src/server/db/safe-error");
  const db = createDb(url, { max: 1 });
  try {
    return await db.transaction(
      async (tx) => {
        const starts = await tx
          .select({ sessionId: attempts.sessionId, input: attempts.input })
          .from(attempts)
          .where(like(attempts.clientAttemptId, "talk-start:%"));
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
          try {
            // 수업마다 저장점을 둔다: 한 수업의 SQL 오류가 바깥 거래를 깨뜨려 뒤 수업까지 읽지 못하게 되지 않게
            const input = await tx.transaction(async (sp) => {
              const childRows = await sp
                .select({
                  turnNo: talkTurns.turnNo,
                  inputMode: talkTurns.inputMode,
                  hintKind: talkTurns.hintKind,
                  clientListen: talkTurns.clientListen,
                })
                .from(talkTurns)
                .where(
                  and(
                    eq(talkTurns.sessionId, s.id),
                    eq(talkTurns.speaker, "child"),
                  ),
                )
                .orderBy(asc(talkTurns.recordedAt), asc(talkTurns.turnNo));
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
  const all = lessons.map((l) => {
    const checks = chatChecksOf(l.input);
    console.log(chatChecksLineOf(l, checks));
    return checks;
  });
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
