import "server-only";
// 세션 틀 서버(5절 sessions · attempts · 전이 표 '세션을 여는 서버 액션은 … 다시 판정' · 8절 네트워크 끊김 · 같은 프로필 동시 사용,
// plan-p10b 파일별 값 6 · 위험 4 · 5 · 10 · 정할 것 ㄹ · ㅁ · ㅈ, plan-p11a 파일별 값 5 · 위험 2 · 4). 세션 시작 재판정 · 판 고르기 ·
// 이전 세션 중단 · 시도 저장(시도마다 꼴 검사 · 서버 다시 채점) · 끝내기 · 첫 활동 '홈' 지움 · 세션 화면 자료.
// AI 를 부르지 않는다(AC-1b) — 시작 관문은 'AI 쉬는 중'만 읽는다(ai-gate, 하루 상한은 C343 으로 없앰). AI 활동의 끝 시도는 서버 액션이
// 저장하고 이 길(대기열)은 받지 않는다(serverActionOnly). 시각은 인자(now)로 받고 질의 SQL 안에 now() 를 쓰지 않는다.
// DB 오류는 이름 · 코드만 로그에 남긴다(시도 입력 · 인식 글을 내지 않음, safe-error).
// 가르치는 수업(teach 칸이 있는 수업, 가르치고 배우는 수업 plan 나 · 정한 것 1 · 3 · 4): 활동 차례에 teach 를 넘기고, 짝 시도는 서버가
// 저장된 혼자 첫 시도로 다시 고른 짝(sparesFromFinals)만 받으며, 끝내기 · 이어 하기는 내지 않은 짝을 끝난 것으로 센다.
// 채점 맥락은 기기와 같은 outcomeContextOf 로 만들고(말하기 질문 품사 표 포함), 질문 짝 · 같이 해 보기 시도의 judge 칸은 저장 때
// 서버의 앱 판정으로 다시 쓴다(withAppJudge — plan 다, 서버 값이 정본).
// 가르치는 수업 화면 자료(plan 묶음 라-2 · 장부 L-34): 짝 칸에 서버가 센 혼자 첫 시도 결과(outcomes — 기기가 제 첫 시도 결과와 합쳐 낼 짝을
// 고름), 고른 선생님 · 칭찬 표지 시간(talk.teacher_praise_seconds), 본보기 그림 키 · 새 단어 그림을 싣는다. 시도 저장 길의 꼴은 그대로다.
import { and, desc, eq, inArray, ne, type SQL, sql } from "drizzle-orm";
import { z } from "zod";
import { fillNameDeep } from "@/core/ai/mask";
import type { PictureInfo } from "@/core/answer/display";
import { learningDayOf } from "@/core/learning-day";
import {
  judgeLessonStart,
  type LessonKindRef,
  type StartJudgement,
} from "@/core/lesson-list/state";
import { callNameOf } from "@/core/profile/call-name";
import { sessionScoreOf } from "@/core/scoring/score";
import { LESSON_SCHEMAS, type LessonOf } from "@/core/seed/schema/lesson";
import { type Area, TUTOR_KIND } from "@/core/seed/structure";
import {
  ATTEMPTS_PER_BATCH_MAX,
  type AttemptInput,
  aiNeededLesson,
  appActivityResult,
  finalActivityNos,
  inputFitsActivity,
  isSpareInput,
  type OutcomeContext,
  parseAttemptInput,
  resumePointOf,
  type SoloOutcome,
  serverActionOnly,
  withAppJudge,
} from "@/core/session/attempt";
import type { SessionPlace } from "@/core/session/destination";
import {
  type Activity,
  type ActivityModelInput,
  activitiesOf,
  type PreviewWord,
  previewWordsOf,
} from "@/core/session/preview";
import {
  outcomeContextOf,
  type SpareChoice,
  soloOutcomesOf,
  sparesFromFinals,
} from "@/core/session/spares";
import {
  answerMaxSecondsKey,
  answerShapeOf,
  englishSentencesOf,
  type SpeechActivityKind,
} from "@/core/speaking/judge";
import { micGuidedNos } from "@/core/speaking/listen-summary";
import type { MeaningWord } from "@/core/speaking/meaning";
import {
  DISCARD_SESSION_KEY,
  DISCARD_SETTING_KEYS,
  type DiscardSession,
  type DiscardSettings,
  discardSessionFrom,
  discardSettingsFrom,
} from "@/core/speech/discard-settings";
import {
  type AnswerShape,
  LISTEN_FIX_SCHEMAS,
  listenFixFrom,
  SPEECH_SETTING_KEYS,
  type SpeechSettings,
  speechSettingsFrom,
} from "@/core/speech/listen";
import type { TeacherView } from "@/core/teacher/roster";
import { spokenSentencesOf } from "@/core/writing/guided";
import { images, lessons, vocab } from "@/db/schema/content";
import {
  attempts,
  profileTracks,
  sessions,
  unitProgress,
} from "@/db/schema/learning";
import { type Db, getDb, type Tx } from "@/server/db";
import { dbErrorTag, isUniqueViolation } from "@/server/db/safe-error";
import { readLessonList } from "@/server/lesson-list";
import { closeTutorLessonsIn } from "@/server/lesson-list/tutor";
import { readHouseholdChildren, readHouseholdProfile } from "@/server/profile";
import {
  readLessonsOfRound,
  readLessonsOfUnit,
  readLevelSpec,
} from "@/server/seed/read";
import { seedHomophones } from "@/server/seed-lists";
import { aiRestingToday } from "@/server/session/ai-gate";
import type { StartOutcome } from "@/server/session/start-outcome";
import { startTutorLesson } from "@/server/session/tutor";
import {
  appDayStartHourSchema,
  appTimezoneSchema,
  getSettings,
  SettingMissingError,
} from "@/server/settings";
import { meaningWordsOf } from "@/server/speaking/words";
import {
  readHouseholdTeacher,
  rosterOf,
  teacherChoicesOf,
} from "@/server/teacher";
import { readLessonVoice } from "@/server/tts/choice";
import { type RewriteSource, rewriteSourceOf } from "@/server/writing/status";

type LessonArea = Exclude<Area, "talk">;

/** 세션을 여는 수업 칸 종류(목록에 나오는 것). */
const LESSON_KINDS: readonly LessonKindRef[] = [
  "assigned",
  "reinforce",
  "alphabet",
  "remedial",
];
const LESSON_AREAS: readonly LessonArea[] = ["reading", "writing", "speaking"];
/** 수업 시작이 받는 영역 — 회화 수업도 같은 시작 길(목록 재판정 · 판 · 변형 · 하던 수업, plan-p13b 값 6 · 회16). */
const START_AREAS: readonly Area[] = [...LESSON_AREAS, "talk"];
const THROUGH_KEY = "seed.complete_through_level";
const NEW_WORDS_KEY = "unit.new_words_per_lesson";
/** 같이 해 보기 맞음 반응의 칭찬 표지 시간(델타 spec 설계 4 — 회화와 같은 키, 가르치는 수업만 읽는다). */
const PRAISE_SECONDS_KEY = "talk.teacher_praise_seconds";
/** 영역마다 짝 상한 키 머리(lesson.spares_per_session.<영역>, 델타 spec 설계 12 — teach 가 있는 수업만 읽는다). */
const SPARES_KEY = "lesson.spares_per_session.";
/** P10 꼬리표 없는 미리보기 시도({ shownWords })가 놓인 활동 번호(그때는 미리보기가 늘 첫 활동이었다). */
const LEGACY_PREVIEW_ACTIVITY = 1;

/**
 * 미리보기 시도 행(정한 것 4): 판 1 · 2 꼴의 kind "preview", P10 꼬리표 없는 시도는 옛 첫 활동의 shownWords 행. 미리보기 활동 번호가
 * 옛 세션(1번)과 가르치는 수업(2번)에서 달라 활동 번호로 찾지 않는다. 결과 화면의 오늘 만난 단어도 이 조건으로 읽는다.
 */
export function previewAttemptWhere(): SQL {
  return sql`(${attempts.input}->>'kind' = 'preview' or (${attempts.input}->>'kind' is null and ${attempts.activityNo} = ${LEGACY_PREVIEW_ACTIVITY} and jsonb_typeof(${attempts.input}->'shownWords') = 'array'))`;
}

// 시도 입력 상한(기술 값 — 묶음 수 · JSON 글자 수는 core/session/attempt 의 상수를 대기열과 같이 쓴다)
/** 활동 번호 상한. */
const ACTIVITY_NO_MAX = 200;
/** 말하기 활동 종류(답 꼴을 넘기는 활동). */
const SPEECH_KINDS: ReadonlySet<string> = new Set<SpeechActivityKind>([
  "repeat-word",
  "repeat-sentence",
  "question",
  "picture-task",
  "presentation",
  "confirm-question",
]);

/** 쓰기 두 세션이 갈리는 단계(이 단계부터 첫 세션은 writing_part draft — 3.3 · 5절, plan-p11b 값 9). */
const SPLIT_KEY = "writing.split_from_level";
const settingSchemas = {
  [THROUGH_KEY]: z.number().int().min(1),
  [SPLIT_KEY]: z.int().min(1),
  "app.timezone": appTimezoneSchema,
  "app.day_start_hour": appDayStartHourSchema,
};

const StartInputSchema = z.strictObject({
  lessonId: z.uuid(),
  confirmAbort: z.boolean(),
});

/** 시도 하나의 겉꼴(입력 내용은 parseAttemptInput 이 본다). */
const AttemptSchema = z.strictObject({
  clientAttemptId: z.uuid(),
  sessionId: z.uuid(),
  activityNo: z.int().min(1).max(ACTIVITY_NO_MAX),
  input: z.unknown(),
});
/** 묶음: 시도마다 시도 id 글이 있어야 한다(거부를 그 id 로 돌려준다). 시도 id 조차 없으면 묶음이 꼴이 틀림. */
const AttemptBatchSchema = z
  .array(z.looseObject({ clientAttemptId: z.string().min(1) }))
  .min(1)
  .max(ATTEMPTS_PER_BATCH_MAX);
const FinishInputSchema = z.strictObject({ sessionId: z.uuid() });

const LeaveInputSchema = z.strictObject({
  sessionId: z.uuid(),
  onFirstActivity: z.boolean(),
});

export type SessionDeps = {
  db?: Db;
  now: () => Date;
  /** 그 단계의 동음이의어 묶음(시드 lists/homophones.json). 시험이 바꾼다. */
  homophones?: (level: number) => string[][];
};

export type { StartOutcome };

function logFailure(what: string, error: unknown) {
  if (error instanceof SettingMissingError)
    console.error(`${what} 실패(설정 ${error.key} 가 없습니다)`);
  else console.error(`${what} 실패(${dbErrorTag(error)})`);
}

// ── 세션 활동 · 설정 · 채점 바탕(저장 · 끝내기 · 화면 자료가 같이 쓴다 — 위험 2) ──

type SessionRow = typeof sessions.$inferSelect;
type LessonRow = typeof lessons.$inferSelect;

/** 세션 화면 · 채점 · 끝내기가 쓰는 설정(12절 speech.* · ui.* · speaking.* · writing.thinkout_from_level). */
export type SessionConfig = {
  speech: SpeechSettings;
  /** speech.discard_*(12절) — 말하기 · 쓰기 듣기의 버리는 듣기(13절 C292 (4), 회화 화면 자료와 같은 설정). */
  discard: DiscardSettings;
  /** speech.discard_session — 말하기 · 쓰기의 말하는 활동에서 버리는 듣기를 켜는 때(C292 보완 2 (2)). */
  discardSession: DiscardSession;
  /** speech.max_retries */
  maxRetries: number;
  /** speech.silent_items_max */
  silentItemsMax: number;
  ui: {
    waitHintSeconds: [number, number];
    matchPhraseLevels: [number, number];
    autoNextSeconds: number;
  };
  speaking: {
    answerMatchPass: number;
    /** 그 단계 구간의 두 문장 이상 답 시간 상한(speaking.answer_max_seconds.<구간>). */
    answerMaxSeconds: number;
    prepareSeconds: number;
    /**
     * speech.slow_rate_factor — 듣기 이해 같은 문제 다시에서 답 덩어리를 천천히 읽는 빠르기(speech.rate.<구간> 에 곱함, 가르치고 배우는 수업
     * 묶음 라-3 · 델타 spec 설계 1 듣기 이해 행).
     */
    slowRateFactor: number;
  };
};
type SessionSettings = SessionConfig & {
  weights: { a: number; L: number };
  thinkoutFromLevel: number;
};

const unitInterval = z.number().min(0).max(1);

async function readSessionSettings(
  db: Db | Tx,
  profileId: string,
  level: number,
): Promise<SessionSettings> {
  const capKey = answerMaxSecondsKey(level);
  const values = await getSettings(
    {
      ...Object.fromEntries(
        [
          ...SPEECH_SETTING_KEYS,
          ...DISCARD_SETTING_KEYS,
          DISCARD_SESSION_KEY,
        ].map((key) => [key, z.unknown()]),
      ),
      ...LISTEN_FIX_SCHEMAS,
      "speech.max_retries": z.int().min(1),
      "speech.silent_items_max": z.int().min(1),
      "ui.wait_hint_seconds": z.tuple([
        z.number().positive(),
        z.number().positive(),
      ]),
      "ui.match_phrase_levels": z.tuple([unitInterval, unitInterval]),
      "ui.auto_next_seconds": z.number().nonnegative(),
      "speaking.answer_match_pass": unitInterval,
      "speaking.prepare_seconds": z.number().positive(),
      "speech.slow_rate_factor": z.number().positive().max(1),
      "speaking.match_weight": unitInterval,
      "speaking.listening_weight": unitInterval,
      "writing.thinkout_from_level": z.int().min(1),
      [capKey]: z.number().positive(),
    } as Record<string, z.ZodType>,
    { db, profileId },
  );
  const num = (key: string) => values[key] as number;
  const pair = (key: string) => values[key] as [number, number];
  return {
    speech: {
      ...speechSettingsFrom((key) => values[key]),
      ...listenFixFrom((key) => values[key]),
    },
    discard: discardSettingsFrom((key) => values[key]),
    discardSession: discardSessionFrom((key) => values[key]),
    maxRetries: num("speech.max_retries"),
    silentItemsMax: num("speech.silent_items_max"),
    ui: {
      waitHintSeconds: pair("ui.wait_hint_seconds"),
      matchPhraseLevels: pair("ui.match_phrase_levels"),
      autoNextSeconds: num("ui.auto_next_seconds"),
    },
    speaking: {
      answerMatchPass: num("speaking.answer_match_pass"),
      answerMaxSeconds: num(capKey),
      prepareSeconds: num("speaking.prepare_seconds"),
      slowRateFactor: num("speech.slow_rate_factor"),
    },
    weights: {
      a: num("speaking.match_weight"),
      L: num("speaking.listening_weight"),
    },
    thinkoutFromLevel: num("writing.thinkout_from_level"),
  };
}

/** 단계 규격에서 세션이 쓰는 칸(말하기 질문 · 발표 · 쓰기 4~5 넣는 꼴). */
type SpecBits = {
  questions?: {
    acceptedMin?: number;
    koMeaning?: boolean;
    answerSentences?: { max: number };
  };
  presentation?: { confirmQuestions?: number };
  /** 쓰기 분량(3.3 — 4단계 단어 상자 누르기 word-box · 5단계 기기 자판 slot, 6~12 문장 · 낱말 범위). */
  amount?: {
    kind?: string;
    input?: "word-box" | "slot";
    words?: { min: number; max: number };
    sentences?: { min: number; max: number };
  };
};

export type SessionContext = {
  area: LessonArea;
  level: number;
  lesson: LessonOf[LessonArea];
  activities: Activity[];
  settings: SessionSettings;
  spec: SpecBits;
  /** 말하기 질문 답을 앱이 판정하는가(level_specs questions.acceptedMin > 0 — 1~2단계, C38 · C66). */
  appJudged: boolean;
  /** 쓰기 6~12 둘째 세션이 기대는 첫 세션 · 첨삭(교정 수 = 활동 수, plan-p11b 값 9 · 11). 그 밖 없음. */
  rewrite?: RewriteSource;
  /** 짝 상한(lesson.spares_per_session.<영역>) — teach 가 있는 수업만. 없으면 짝 활동이 없는 수업. */
  spareCap?: number;
};

/** 진행 세션 행과 그 수업 행으로 활동 차례 · 설정 · 규격을 모은다(활동 모델 값 1 — 서버 · 화면이 같은 목록). 말하기 평가 서버도 쓴다. */
export async function sessionContextOf(
  db: Db | Tx,
  session: SessionRow,
  lessonRow: LessonRow,
  profileId: string,
): Promise<SessionContext> {
  const area = session.area as LessonArea;
  const level = session.level ?? lessonRow.level;
  // 진행 세션은 lesson_id 행을 끝까지 쓴다(5절)
  const lesson = LESSON_SCHEMAS[area].parse(
    lessonRow.content,
  ) as LessonOf[LessonArea];
  const settings = await readSessionSettings(db, profileId, level);
  const specRow = await readLevelSpec(
    {
      area,
      level,
      startRevision: session.seedRevision ?? lessonRow.revision,
    },
    { db },
  );
  const spec = (specRow?.spec ?? {}) as SpecBits;
  const appJudged =
    area === "speaking" && (spec.questions?.acceptedMin ?? 0) > 0;
  const rewrite =
    session.writingPart === "rewrite" && session.lessonId
      ? await rewriteSourceOf(db, {
          profileId,
          lessonId: session.lessonId,
          before: session.startedAt,
        })
      : undefined;
  const activities = activitiesOf({
    area,
    level,
    content: lesson.content,
    part: session.writingPart ?? undefined,
    thinkout: level >= settings.thinkoutFromLevel,
    // 둘째 세션의 교정 수 = 그 첫 세션 첨삭의 교정 수(3.3 6~9단계 최대 2 · 10~12단계 3 — 규격 · 설정이 정한 수만큼 AI 가 냄)
    corrections: rewrite?.value.corrections.length ?? 0,
    confirmQuestions: spec.presentation?.confirmQuestions ?? 0,
    // 여섯 자리 차례는 teach 칸이 있는 수업만(정한 것 1)
    ...(lesson.teach ? { teach: lesson.teach } : {}),
  } as ActivityModelInput);
  const spareKey = `${SPARES_KEY}${area}`;
  const spareCap = lesson.teach
    ? ((
        await getSettings(
          { [spareKey]: z.int().min(0) } as Record<string, z.ZodType>,
          { db, profileId },
        )
      )[spareKey] as number)
    : undefined;
  return {
    area,
    level,
    lesson,
    activities,
    settings,
    spec,
    appJudged,
    ...(rewrite ? { rewrite } : {}),
    ...(spareCap === undefined ? {} : { spareCap }),
  };
}

/** 단원 단어의 원형 표 자료(vocab word · forms). */
export async function lemmaEntriesOf(
  db: Db | Tx,
  words: readonly string[],
): Promise<{ word: string; forms: string[] }[]> {
  if (words.length === 0) return [];
  const rows = await db
    .select({ word: vocab.word, forms: vocab.forms })
    .from(vocab)
    .where(inArray(vocab.word, [...words]));
  return rows.map((r) => ({
    word: r.word,
    forms: Array.isArray(r.forms)
      ? r.forms.filter((f): f is string => typeof f === "string")
      : [],
  }));
}

/**
 * 채점 · 짝 고르기 맥락(기기와 같은 outcomeContextOf — 나 fix 1 우려 1): 허용 답 기준 · 따라 말하기 맞음('잘 말했어요' = ui.match_phrase_levels
 * 첫 값) · 동음이의어 · 원형 표 · 앱 판정 단계 · 말하기 질문 품사 표(meaningWordsOf). 말하기 평가 서버도 쓴다.
 */
export function scoringOf(
  ctx: SessionContext,
  homophones: string[][],
  lemmaEntries: readonly { word: string; forms: string[] }[],
  meaningWords: readonly MeaningWord[],
): OutcomeContext {
  return outcomeContextOf({
    level: ctx.level,
    config: ctx.settings,
    homophones,
    lemmaEntries,
    appJudged: ctx.appJudged,
    lesson: ctx.lesson,
    meaningWords,
  });
}

/**
 * 낼 짝 · 끝난 것으로 볼 짝(정한 것 3 — 서버 값이 정본). finals 는 활동 번호 → 그 활동의 첫 끝 시도. 짝 상한이 없는 수업(teach 없음)은
 * undefined(짝 활동도 없다).
 */
function spareChoiceOf(
  ctx: SessionContext,
  scoring: OutcomeContext,
  finals: ReadonlyMap<number, AttemptInput>,
): SpareChoice | undefined {
  if (ctx.spareCap === undefined) return undefined;
  return sparesFromFinals({
    activities: ctx.activities,
    lesson: ctx.lesson,
    finals,
    ctx: scoring,
    cap: ctx.spareCap,
  });
}

/** 시도 행에서 활동 번호마다 가장 먼저 저장된 끝 시도의 입력. */
function firstFinalInputs(
  rows: readonly { activityNo: number; input: unknown; attemptedAt: Date }[],
): Map<number, AttemptInput> {
  const out = new Map<number, AttemptInput>();
  const sorted = [...rows].sort(
    (a, b) => a.attemptedAt.getTime() - b.attemptedAt.getTime(),
  );
  for (const row of sorted) {
    const input = parseAttemptInput(row.input);
    if (input?.step === "final" && !out.has(row.activityNo))
      out.set(row.activityNo, input);
  }
  return out;
}

/**
 * AI 활동의 끝 시도는 이 길로 받지 않는다 — b · c 서버 액션이 AI 결과와 함께 저장한다(쓰기 확인 끝 · 생각 꺼내기 · 초고 끝 ·
 * 고쳐 쓰기 끝 — plan-p11b 값 4). 3단계부터의 질문 답은 AI 판정이라 AI 결과 없이 건너뛴 끝 시도만 받는다(c 값 3).
 */
function needsAiPath(input: AttemptInput, ctx: SessionContext): boolean {
  if (serverActionOnly(input)) return true;
  // 질문 짝은 단계와 상관없이 앱이 판정한다(델타 spec 설계 1 '채점')
  return (
    input.kind === "question" &&
    !isSpareInput(input) &&
    !ctx.appJudged &&
    input.step === "final" &&
    input.skipped === undefined
  );
}

async function inProgressOf(
  db: Db | Tx,
  profileId: string,
  area: Area,
): Promise<string | undefined> {
  const [row] = await db
    .select({ id: sessions.id })
    .from(sessions)
    .where(
      and(
        eq(sessions.profileId, profileId),
        eq(sessions.area, area),
        eq(sessions.status, "in_progress"),
      ),
    );
  return row?.id;
}

/**
 * 세션 시작(5절 '세션을 여는 서버 액션은 고른 수업이 열린 것인지 다시 판정'). 한 트랜잭션: 그 영역 트랙 행 FOR UPDATE(두 기기
 * 동시 시작을 줄 세움) → 수업 목록 입력을 다시 모아 judgeLessonStart → 거부 · 확인 요구 · 이어 하기 · 이전 세션 중단 →
 * 판 · 변형을 서버가 다시 골라(R5) 세션 행. 동시 시작으로 부분 유일 색인에 걸리면 진행 세션을 돌려준다(8절).
 */
export async function startLessonSession(
  raw: unknown,
  { db = getDb(), now }: SessionDeps,
): Promise<StartOutcome> {
  const parsed = StartInputSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, reason: "invalid" };
  try {
    return await startUnsafe(parsed.data, db, now());
  } catch (error) {
    if (isUniqueViolation(error)) {
      try {
        const profile = await readHouseholdProfile({ db });
        const [lesson] = await db
          .select({ area: lessons.area })
          .from(lessons)
          .where(eq(lessons.id, parsed.data.lessonId));
        if (profile && lesson) {
          const going = await inProgressOf(db, profile.id, lesson.area);
          if (going) return { ok: true, sessionId: going };
        }
      } catch (again) {
        logFailure("세션 시작", again);
      }
    }
    logFailure("세션 시작", error);
    return { ok: false, reason: "unavailable" };
  }
}

async function startUnsafe(
  input: z.infer<typeof StartInputSchema>,
  db: Db,
  at: Date,
): Promise<StartOutcome> {
  const profile = await readHouseholdProfile({ db });
  if (!profile) return { ok: false, reason: "no_profile" };
  const [lesson] = await db
    .select()
    .from(lessons)
    .where(eq(lessons.id, input.lessonId));
  // AI 읽기 수업은 내용의 규격도 여는 조건도 달라 여기서 갈라진다
  if (lesson?.kind === TUTOR_KIND)
    return startTutorLesson(db, {
      profileId: profile.id,
      lesson,
      confirmAbort: input.confirmAbort,
      at,
    });
  if (
    !lesson ||
    lesson.unit === null ||
    !START_AREAS.includes(lesson.area) ||
    !LESSON_KINDS.includes(lesson.kind as LessonKindRef)
  )
    return { ok: false, reason: "unknown" };
  const area = lesson.area;
  const ref = {
    unit: lesson.unit,
    kind: lesson.kind as LessonKindRef,
    lessonNo: lesson.lessonNo,
  };
  const s = await getSettings(settingSchemas, { db, profileId: profile.id });
  const learningDay = learningDayOf(
    at,
    s["app.timezone"],
    s["app.day_start_hour"],
  );
  // 1-가 하루 안전 상한(C80): AI 가 필요한 수업이면 잠금을 쥐기 전에 읽는다(바깥 연결 — 위 M-1 과 같은 까닭).
  // 회화는 늘 AI 가 필요하다(a 정할 것 회4 — 회화 수업 행은 .content 가 아니라 .card 라 읽지 않는다)
  const aiNeeded =
    area === "talk" ||
    aiNeededLesson({
      area,
      content: LESSON_SCHEMAS[area].parse(lesson.content).content,
    });
  const resting =
    aiNeeded && (await aiRestingToday({ profileId: profile.id, at }, { db }));
  const voice =
    area === "talk"
      ? await readLessonVoice({ db, profileId: profile.id })
      : null;

  return db.transaction(async (tx) => {
    // 같은 영역 시작을 줄 세운다(위험 4)
    const [track] = await tx
      .select({ id: profileTracks.id })
      .from(profileTracks)
      .where(
        and(
          eq(profileTracks.profileId, profile.id),
          eq(profileTracks.area, area),
        ),
      )
      .for("update");
    if (!track) return { ok: false, reason: "not_placed" } as const;
    // 목록 입력을 다시 모은다(오래 멈춘 세션 닫기 포함 — 목록과 같은 함수, 위험 3). 같은 트랜잭션 연결로 읽는다 —
    // 잠금을 쥔 채 바깥 연결을 또 받으면 풀이 찰 때 서로 기다린다(검토 review-p10-5-6-code M-1). READ COMMITTED 라 판정은 같다
    const list = await readLessonList({ db: tx, area, now: at });
    if (list.kind !== "list")
      return { ok: false, reason: "not_placed" } as const;
    const judged = judgeLessonStart(
      list.input,
      { level: lesson.level, ref },
      { seedThrough: s[THROUGH_KEY], placed: true },
    );
    if (!judged.ok)
      return {
        ok: false,
        reason: judged.reason,
        ...(judged.draftSessionId
          ? { draftSessionId: judged.draftSessionId }
          : {}),
      } as const;
    // 하던 수업은 그대로 열린다(그 세션 화면이 안내 — aiResting). 새로 여는 수업은 하던 수업을 닫기 전에 막는다.
    // 쓰기 둘째 세션(고쳐 쓰기)은 AI 를 부르지 않아 막지 않는다(C80)
    if (judged.resume) return { ok: true, sessionId: judged.resume } as const;
    if (resting && judged.part !== "rewrite")
      return { ok: false, reason: "ai_resting" } as const;
    if (judged.abort && !input.confirmAbort)
      return { ok: false, reason: "needs_confirm" } as const;
    await closeTutorLessonsIn(tx, {
      profileId: profile.id,
      area,
      why: "left",
      at,
    });
    if (judged.abort) {
      await tx
        .update(sessions)
        .set({ status: "aborted", learningDay })
        .where(
          and(
            eq(sessions.id, judged.abort),
            eq(sessions.status, "in_progress"),
          ),
        );
    }

    // 쓰기 6~12 둘째 세션: 첫 세션의 수업 행 · 종류 · 판 그대로(5절 '진행 중 세션은 시작할 때 고른 행을 끝까지', 값 9)
    if (
      judged.part === "rewrite" &&
      judged.draftSessionId &&
      judged.lessonRowId
    ) {
      const [first] = await tx
        .select()
        .from(sessions)
        .where(
          and(
            eq(sessions.id, judged.draftSessionId),
            eq(sessions.profileId, profile.id),
          ),
        );
      if (!first) return { ok: false, reason: "unknown" } as const;
      const [second] = await tx
        .insert(sessions)
        .values({
          profileId: profile.id,
          area,
          level: lesson.level,
          unit: ref.unit,
          lessonId: judged.lessonRowId,
          kind: judged.kind,
          status: "in_progress",
          startedAt: at,
          seedRevision: first.seedRevision,
          seedCorrection: first.seedCorrection,
          writingPart: "rewrite",
        })
        .returning({ id: sessions.id });
      if (!second) throw new Error("세션을 넣지 못했다");
      return { ok: true, sessionId: second.id } as const;
    }

    // 판: 지금 · 통과한 단원은 그 단원 회차의 시작 개정(시작한 뒤에 더한 수업은 처음 들어온 개정 — 목록과 같은 함수), 다시 하기는 처음 쓴 개정(그 개정의 가장 높은 정정)
    const rounds = await tx
      .select()
      .from(unitProgress)
      .where(
        and(
          eq(unitProgress.profileId, profile.id),
          eq(unitProgress.area, area),
          eq(unitProgress.level, lesson.level),
          eq(unitProgress.unit, ref.unit),
        ),
      );
    const round = rounds.sort((a, b) => b.round - a.round)[0];
    if (!round) return { ok: false, reason: "locked_unit" } as const;
    const unitAt = { area, level: lesson.level, unit: ref.unit };
    const rows = (
      judged.kind === "retry" && judged.firstRevision !== undefined
        ? await readLessonsOfUnit(
            { ...unitAt, startRevision: judged.firstRevision },
            { db: tx },
          )
        : await readLessonsOfRound(
            { ...unitAt, startRevision: round.startRevision },
            { db: tx },
          )
    )
      .filter((r) => r.kind === ref.kind && r.lessonNo === ref.lessonNo)
      .sort((a, b) => (a.topicVariant ?? 0) - (b.topicVariant ?? 0));
    const wanted =
      judged.variantRule === "first_session" &&
      judged.firstVariant !== undefined
        ? judged.firstVariant
        : Number(profile.topicBundle);
    // 그 변형이 없으면 가장 낮은 변형(정할 것 ㅂ)
    const row = rows.find((r) => r.topicVariant === wanted) ?? rows[0];
    if (!row) return { ok: false, reason: "unknown" } as const;

    const draftPart = area === "writing" && lesson.level >= s[SPLIT_KEY];
    const [created] = await tx
      .insert(sessions)
      .values({
        profileId: profile.id,
        area,
        level: lesson.level,
        unit: ref.unit,
        lessonId: row.id,
        kind: judged.kind,
        status: "in_progress",
        startedAt: at,
        seedRevision: row.revision,
        seedCorrection: row.correction,
        // 쓰기 6단계부터 첫 세션(초고)
        ...(draftPart ? { writingPart: "draft" as const } : {}),
        // 회화는 인사 토막으로 연다(회화 수업 모델 5)
        ...(area === "talk" ? { talkSegment: "greeting" as const, voice } : {}),
      })
      .returning({ id: sessions.id });
    if (!created) throw new Error("세션을 넣지 못했다");
    if (draftPart)
      await restoreDraftInto(tx, {
        profileId: profile.id,
        sessionId: created.id,
        cell: row,
        at,
      });
    return { ok: true, sessionId: created.id } as const;
  });
}

/**
 * 되살림(AC-2e · plan-p11b 값 9): 같은 칸(영역 · 단계 · 단원 · 종류 · 수업 번호 · 변형)의 가장 최근 첫 세션이 중단 · 보관된 것이면 그 세션의
 * 마지막 초고 진행 글과 생각 꺼내기 끝(실패 아닌 것)을 새 첫 세션에 시도로 옮긴다 — 생각 꺼내기는 끝 시도 { restored } 로 건너뛰고
 * (AI 다시 안 부름, a 정할 것 마), 초고 글은 진행 시도로 화면 자료에 채워진다. 가장 최근 첫 세션이 끝난 것(첨삭 못 함 포함)이면
 * 되살리지 않는다(빈 새 초고 — AC-8k).
 */
async function restoreDraftInto(
  tx: Tx,
  {
    profileId,
    sessionId,
    cell,
    at,
  }: { profileId: string; sessionId: string; cell: LessonRow; at: Date },
): Promise<void> {
  const sameCell = await tx
    .select({ id: lessons.id })
    .from(lessons)
    .where(
      and(
        eq(lessons.area, cell.area),
        eq(lessons.level, cell.level),
        eq(lessons.kind, cell.kind),
        eq(lessons.lessonNo, cell.lessonNo),
        ...(cell.unit === null ? [] : [eq(lessons.unit, cell.unit)]),
        ...(cell.topicVariant === null
          ? []
          : [eq(lessons.topicVariant, cell.topicVariant)]),
      ),
    );
  if (sameCell.length === 0) return;
  const firsts = await tx
    .select()
    .from(sessions)
    .where(
      and(
        eq(sessions.profileId, profileId),
        eq(sessions.writingPart, "draft"),
        inArray(
          sessions.lessonId,
          sameCell.map((c) => c.id),
        ),
        inArray(sessions.status, ["aborted", "archived", "completed"]),
      ),
    );
  const latest = firsts
    .filter((f) => f.id !== sessionId)
    .sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime())[0];
  // 보관(부모의 단계 변경)된 초고도 중단된 것처럼 되살린다
  if (!latest || latest.status === "completed") return;
  const rows = await tx
    .select()
    .from(attempts)
    .where(eq(attempts.sessionId, latest.id));
  const ordered = rows
    .map((r) => ({ row: r, input: parseAttemptInput(r.input) }))
    .sort((a, b) => a.row.attemptedAt.getTime() - b.row.attemptedAt.getTime());
  const thinkout = ordered.find(
    (r) =>
      r.input?.kind === "thinkout" &&
      r.input.step === "final" &&
      !r.input.failed &&
      r.input.summary !== undefined,
  );
  const draft = ordered
    .filter((r) => r.input?.kind === "draft" && r.input.step === "progress")
    .at(-1);
  const copies: (typeof attempts.$inferInsert)[] = [];
  if (thinkout?.input?.kind === "thinkout" && thinkout.input.step === "final")
    copies.push({
      sessionId,
      clientAttemptId: crypto.randomUUID(),
      activityNo: thinkout.row.activityNo,
      input: { ...thinkout.input, restored: true },
      attemptedAt: at,
      status: "done",
    });
  if (draft?.input?.kind === "draft")
    copies.push({
      sessionId,
      clientAttemptId: crypto.randomUUID(),
      activityNo: draft.row.activityNo,
      input: draft.input,
      attemptedAt: at,
      status: "done",
    });
  if (copies.length > 0) await tx.insert(attempts).values(copies);
}

/**
 * notMine: 지금 아이가 아닌 이 집 다른 아이의 세션에 낸 시도 id(여러 자녀 spec 설계 4). 저장하지 않았고 대기열도 지우지 않는다.
 * unknown: accepted 가운데 이 집에서 세션을 찾지 못해 버린 시도 id. 지운 세션과 다른 집의 세션을 가르지 않는다. 화면이 아이 id 를 보낸 때만 싣는다.
 * 둘 다 있을 때만 싣는다.
 */
export type SaveOutcome =
  | {
      ok: true;
      accepted: string[];
      rejected: string[];
      notMine?: string[];
      unknown?: string[];
    }
  | { ok: false; reason: "invalid" | "no_profile" | "unavailable" };

/**
 * 시도 저장(8절 — 같은 시도 id 는 한 번만, plan-p11a 값 5). 묶음을 통째로 거부하지 않고 시도마다 겉꼴 · 입력 꼴(값 2) · 활동 종류를 본다.
 * 꼴이 틀린 시도 id 는 rejected 로 돌려준다(기기 대기열이 지운다 — 장부 M-2). 받은 시도는 그 세션의 수업 내용으로 다시 채점해
 * score · word_results · word_count 를 쓴다(서버 값이 정본, 화면이 보낸 점수 칸은 꼴이 틀림). 끝나거나 닫힌 세션 · 없는 세션의
 * 늦은 시도는 받은 것으로 치고 버린다(기기 대기열이 비도록, 위험 10). 이 집 다른 아이의 세션에 낸 시도는 받은 것으로 치지 않고 notMine 으로
 * 돌려준다(그 아이로 바꾸면 다시 보내 저장된다). screenChildId(화면이 그려진 아이)가 지금 아이와 다르면 다른 창에서 아이나 집을 바꾼 뒤이므로 아무것도
 * 저장하지 않고 묶음 전체를 notMine 으로 돌려준다(다른 가족 13절 C366 — 어느 집의 세션인지는 알려 주지 않는다).
 */
export async function saveSessionAttempts(
  raw: unknown,
  {
    db = getDb(),
    now,
    homophones = seedHomophones,
    screenChildId,
  }: SessionDeps & { screenChildId?: string },
): Promise<SaveOutcome> {
  const batch = AttemptBatchSchema.safeParse(raw);
  if (!batch.success) return { ok: false, reason: "invalid" };
  const accepted: string[] = [];
  const rejected: string[] = [];
  const notMine: string[] = [];
  const unknown: string[] = [];
  const valid: {
    attempt: z.infer<typeof AttemptSchema>;
    input: AttemptInput;
  }[] = [];
  for (const item of batch.data) {
    const attempt = AttemptSchema.safeParse(item);
    const input = attempt.success
      ? parseAttemptInput(attempt.data.input)
      : undefined;
    if (!attempt.success || !input) rejected.push(item.clientAttemptId);
    else valid.push({ attempt: attempt.data, input });
  }
  try {
    const profile = await readHouseholdProfile({ db });
    if (!profile) return { ok: false, reason: "no_profile" };
    if (screenChildId !== undefined && screenChildId !== profile.id)
      return {
        ok: true,
        accepted: [],
        rejected: [],
        notMine: batch.data.map((item) => item.clientAttemptId),
      };
    const ids = [...new Set(valid.map((v) => v.attempt.sessionId))];
    const open =
      ids.length > 0
        ? await db
            .select({ session: sessions, lesson: lessons })
            .from(sessions)
            .innerJoin(lessons, eq(lessons.id, sessions.lessonId))
            .where(
              and(
                inArray(sessions.id, ids),
                eq(sessions.profileId, profile.id),
                // AI 읽기 수업은 시도를 받지 않는다(남의 세션의 시도처럼 받은 것으로 치고 버림)
                ne(sessions.kind, TUTOR_KIND),
                // 중단 · 보관된 쓰기 첫 세션의 늦은 초고 진행 시도도 받는다(아래 — AC-2e · 위험 3)
                inArray(sessions.status, [
                  "in_progress",
                  "aborted",
                  "archived",
                ]),
              ),
            )
        : [];
    const openIds = new Set(open.map(({ session }) => session.id));
    const unknownIds = ids.filter((id) => !openIds.has(id));
    // 이 집 아이들의 세션 가운데 위에서 열지 않은 것(형제의 세션 · 끝난 내 세션)의 주인. 여기에도 없으면 이 집에 없는 세션이다
    const children =
      unknownIds.length > 0
        ? (await readHouseholdChildren({ db })).map(({ id }) => id)
        : [];
    const owners = new Map(
      children.length > 1 ||
        (children.length > 0 && screenChildId !== undefined)
        ? (
            await db
              .select({ id: sessions.id, owner: sessions.profileId })
              .from(sessions)
              .where(
                and(
                  inArray(sessions.id, unknownIds),
                  inArray(sessions.profileId, children),
                ),
              )
          ).map(({ id, owner }) => [id, owner])
        : [],
    );
    const contexts = new Map<
      string,
      {
        ctx: SessionContext;
        scoring: OutcomeContext;
        lateOnly: boolean;
        /** 이 묶음에서 앞에 받은 끝 시도(활동 번호마다 첫 것). */
        batch: Map<number, AttemptInput>;
        /** 저장된 첫 끝 시도 — 짝 시도가 올 때만 읽는다. */
        saved?: Map<number, AttemptInput>;
      }
    >();
    for (const { session, lesson } of open) {
      if (session.area === "talk") continue;
      const ctx = await sessionContextOf(db, session, lesson, profile.id);
      const groups = homophones(ctx.level);
      const lemmas = await lemmaEntriesOf(db, ctx.lesson.unitWords);
      const words = await meaningWordsOf(db, ctx.lesson, groups);
      contexts.set(session.id, {
        ctx,
        scoring: scoringOf(ctx, groups, lemmas, words),
        lateOnly: session.status !== "in_progress",
        batch: new Map(),
      });
    }
    const at = now();
    const rows: (typeof attempts.$inferInsert)[] = [];
    for (const { attempt, input } of valid) {
      const owner = openIds.has(attempt.sessionId)
        ? profile.id
        : owners.get(attempt.sessionId);
      if (owner !== undefined && owner !== profile.id) {
        notMine.push(attempt.clientAttemptId);
        continue;
      }
      if (owner === undefined && screenChildId !== undefined)
        unknown.push(attempt.clientAttemptId);
      const found = contexts.get(attempt.sessionId);
      // 중단 · 보관된 세션은 쓰기 첫 세션의 초고 진행 시도만 남긴다(다른 수업을 골라 중단된 뒤 대기열이 늦게 닿아도 글이 남게 — 값 9)
      const late =
        found?.lateOnly === true &&
        input.kind === "draft" &&
        input.step === "progress";
      if (!found || (found.lateOnly && !late)) {
        accepted.push(attempt.clientAttemptId);
        continue;
      }
      const activity = found.ctx.activities[attempt.activityNo - 1];
      if (
        !activity ||
        !inputFitsActivity(activity, input) ||
        needsAiPath(input, found.ctx)
      ) {
        rejected.push(attempt.clientAttemptId);
        continue;
      }
      // 짝 시도는 서버가 저장된 혼자 첫 시도(+ 이 묶음 앞의 끝 시도)로 다시 고른 짝만 받는다(정한 것 3)
      if (activity.kind === "spare") {
        found.saved ??= firstFinalInputs(
          await db
            .select({
              activityNo: attempts.activityNo,
              input: attempts.input,
              attemptedAt: attempts.attemptedAt,
            })
            .from(attempts)
            .where(eq(attempts.sessionId, attempt.sessionId)),
        );
        const finals = new Map(found.saved);
        for (const [no, earlier] of found.batch)
          if (!finals.has(no)) finals.set(no, earlier);
        const choice = spareChoiceOf(found.ctx, found.scoring, finals);
        if (!choice?.show.includes(attempt.activityNo)) {
          rejected.push(attempt.clientAttemptId);
          continue;
        }
      }
      const result = appActivityResult(
        activity,
        found.ctx.lesson,
        input,
        found.scoring,
      );
      // 질문 짝 · 같이 해 보기의 judge 칸은 서버의 앱 판정으로 다시 쓴다(기기가 보낸 판정을 믿지 않음 — plan 다)
      const judged = withAppJudge(
        activity,
        found.ctx.lesson,
        input,
        found.scoring,
      );
      // 뒤에 오는 짝 시도가 이 묶음의 혼자 첫 시도도 보게(저장된 첫 끝 시도가 먼저다)
      if (input.step === "final" && !found.batch.has(attempt.activityNo))
        found.batch.set(attempt.activityNo, judged);
      rows.push({
        sessionId: attempt.sessionId,
        clientAttemptId: attempt.clientAttemptId,
        activityNo: attempt.activityNo,
        input: judged,
        attemptedAt: at,
        status: "done",
        score: result.score,
        // 비울 수 있는 jsonb 에는 JSON null 을 넣지 않는다(칸을 비움)
        ...(result.wordResults.length > 0
          ? { wordResults: result.wordResults }
          : {}),
        wordCount: result.wordCount,
      });
      accepted.push(attempt.clientAttemptId);
    }
    if (rows.length > 0)
      await db.insert(attempts).values(rows).onConflictDoNothing({
        target: attempts.clientAttemptId,
      });
    if (rejected.length > 0)
      console.warn(`시도 ${rejected.length}개를 꼴이 틀려 받지 않았습니다`);
    return {
      ok: true,
      accepted,
      rejected,
      ...(notMine.length > 0 ? { notMine } : {}),
      ...(unknown.length > 0 ? { unknown } : {}),
    };
  } catch (error) {
    logFailure("시도 저장", error);
    return { ok: false, reason: "unavailable" };
  }
}

export type FinishOutcome =
  | { ok: true; already: boolean }
  | { ok: false; reason: "incomplete"; missing: number[] }
  | {
      ok: false;
      reason: "invalid" | "no_profile" | "not_found" | "closed" | "unavailable";
    };

/** 끝 시도 행(활동 번호마다 가장 먼저 저장된 것). */
function finalRowsOf(
  rows: readonly (typeof attempts.$inferSelect)[],
): Map<number, { row: typeof attempts.$inferSelect; input: AttemptInput }> {
  const out = new Map<
    number,
    { row: typeof attempts.$inferSelect; input: AttemptInput }
  >();
  const sorted = [...rows].sort(
    (a, b) => a.attemptedAt.getTime() - b.attemptedAt.getTime(),
  );
  for (const row of sorted) {
    const input = parseAttemptInput(row.input);
    if (input?.step === "final" && !out.has(row.activityNo))
      out.set(row.activityNo, { row, input });
  }
  return out;
}

/**
 * 세션 끝내기(plan-p11a 값 5 · 5절 전이 '진행 → 완료'). 한 트랜잭션: 세션 행 FOR UPDATE → 활동 1..n 의 끝 시도가 다 있는지
 * (없으면 incomplete · 빠진 번호 — 화면이 대기열을 비운 뒤 다시 부름) → 3.7 세션 점수 · 영어로 말한 문장 수 · 끝낸 학습일
 * (C56 (1)) · 완료 시각. 끝난 세션은 already(두 번 불러도 같다), 남의 세션 · 없는 세션은 not_found, 중단된 세션은 closed.
 * 쓰기 6~12 첫 세션은 이 길이 아니라 b 의 초고 제출이 끝낸다.
 */
export async function finishLessonSession(
  raw: unknown,
  { db = getDb(), now, homophones = seedHomophones }: SessionDeps,
): Promise<FinishOutcome> {
  const parsed = FinishInputSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, reason: "invalid" };
  try {
    const profile = await readHouseholdProfile({ db });
    if (!profile) return { ok: false, reason: "no_profile" };
    const at = now();
    return await db.transaction(async (tx): Promise<FinishOutcome> => {
      const [session] = await tx
        .select()
        .from(sessions)
        .where(
          and(
            eq(sessions.id, parsed.data.sessionId),
            eq(sessions.profileId, profile.id),
          ),
        )
        .for("update");
      if (
        !session ||
        session.area === "talk" ||
        session.kind === TUTOR_KIND ||
        !session.lessonId
      )
        return { ok: false, reason: "not_found" };
      if (session.status === "completed") return { ok: true, already: true };
      if (session.status !== "in_progress")
        return { ok: false, reason: "closed" };
      // 쓰기 6~12 첫 세션은 초고 제출 서버 액션이 끝낸다(plan-p11b 값 3 — 첨삭 대기와 함께)
      if (session.writingPart === "draft")
        return { ok: false, reason: "invalid" };
      const [lessonRow] = await tx
        .select()
        .from(lessons)
        .where(eq(lessons.id, session.lessonId));
      if (!lessonRow) return { ok: false, reason: "not_found" };
      const ctx = await sessionContextOf(tx, session, lessonRow, profile.id);
      const rows = await tx
        .select()
        .from(attempts)
        .where(eq(attempts.sessionId, session.id));
      const finals = finalRowsOf(rows);
      // 내지 않은 짝(맞힌 문항 · U 문항 · 상한 넘음)은 시도 행 없이 끝난 것이다(정한 것 3 — 저장된 첫 시도로 서버가 다시 고름)
      const skipped = new Set(
        ctx.spareCap === undefined
          ? []
          : (spareChoiceOf(
              ctx,
              scoringOf(
                ctx,
                homophones(ctx.level),
                await lemmaEntriesOf(tx, ctx.lesson.unitWords),
                await meaningWordsOf(tx, ctx.lesson, homophones(ctx.level)),
              ),
              new Map([...finals].map(([no, f]) => [no, f.input])),
            )?.skip ?? []),
      );
      const missing = ctx.activities
        .map((_, i) => i + 1)
        .filter((no) => !finals.has(no) && !skipped.has(no));
      if (missing.length > 0)
        return { ok: false, reason: "incomplete", missing };

      const scored = ctx.activities.map((activity, i) => ({
        kind: activity.kind,
        score: finals.get(i + 1)?.row.score ?? null,
      }));
      const content = ctx.lesson.content as { shape?: unknown };
      const score =
        ctx.area === "reading"
          ? sessionScoreOf({ area: "reading", activities: scored })
          : ctx.area === "writing"
            ? sessionScoreOf({
                area: "writing",
                shape: content.shape as "items" | "guided" | "composition",
                ...(session.writingPart ? { part: session.writingPart } : {}),
                activities: scored,
              })
            : sessionScoreOf({
                area: "speaking",
                activities: scored,
                weights: ctx.settings.weights,
              });
      const englishSentences =
        ctx.area === "speaking"
          ? englishSentencesOf([...finals.values()].map((f) => f.input))
          : 0;
      const s = await getSettings(
        {
          "app.timezone": appTimezoneSchema,
          "app.day_start_hour": appDayStartHourSchema,
        },
        { db: tx, profileId: profile.id },
      );
      await tx
        .update(sessions)
        .set({
          status: "completed",
          completedAt: at,
          learningDay: learningDayOf(
            at,
            s["app.timezone"],
            s["app.day_start_hour"],
          ),
          score,
          englishSentences,
        })
        .where(
          and(eq(sessions.id, session.id), eq(sessions.status, "in_progress")),
        );
      return { ok: true, already: false };
    });
  } catch (error) {
    logFailure("세션 끝내기", error);
    return { ok: false, reason: "unavailable" };
  }
}

export type LeaveOutcome =
  | { ok: true; deleted: boolean }
  | { ok: false; reason: "invalid" | "no_profile" | "unavailable" };

/**
 * '홈'(5절 전이 '진행 → 지움', AC-2e): 화면이 첫 활동이라고 보냈고 그 진행 세션에 시도가 하나도 없을 때만 세션 행을 지운다.
 * 그 밖은 진행으로 남는다. AI 읽기 수업은 시도가 없는 것이 늘 그래서 지우지 않는다(둘째 활동의 '홈'이 아직 못 보낸 첫 시도와 엇갈려 지우지 않게 두 조건을 함께 본다).
 */
export async function leaveLessonSession(
  raw: unknown,
  { db = getDb() }: SessionDeps,
): Promise<LeaveOutcome> {
  const parsed = LeaveInputSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, reason: "invalid" };
  if (!parsed.data.onFirstActivity) return { ok: true, deleted: false };
  try {
    const profile = await readHouseholdProfile({ db });
    if (!profile) return { ok: false, reason: "no_profile" };
    return await db.transaction(async (tx) => {
      const [session] = await tx
        .select({ id: sessions.id })
        .from(sessions)
        .where(
          and(
            eq(sessions.id, parsed.data.sessionId),
            eq(sessions.profileId, profile.id),
            ne(sessions.kind, TUTOR_KIND),
            eq(sessions.status, "in_progress"),
          ),
        )
        .for("update");
      if (!session) return { ok: true, deleted: false } as const;
      const [tried] = await tx
        .select({ id: attempts.id })
        .from(attempts)
        .where(eq(attempts.sessionId, session.id))
        .limit(1);
      if (tried) return { ok: true, deleted: false } as const;
      await tx.delete(sessions).where(eq(sessions.id, session.id));
      return { ok: true, deleted: true } as const;
    });
  } catch (error) {
    logFailure("세션 나가기", error);
    return { ok: false, reason: "unavailable" };
  }
}

// ── 세션 화면 자료 ──

export type SessionView = {
  [A in LessonArea]: {
    sessionId: string;
    area: A;
    level: number;
    unit: number;
    lessonNo: number;
    title: string;
    activities: Activity[];
    /** 지금 활동 번호(1부터) = 서버에 끝 시도가 없는 가장 앞 활동(모두 있으면 마지막 활동). 화면이 기기 대기열을 합쳐 다시 센다. */
    current: number;
    /** 서버에 끝 시도가 있는 활동 번호. */
    finals: number[];
    /** 앞서 '이 탭을 닫고 새로 열기' 안내에 닿은 활동 번호(그 활동에 남긴 진행 시도로 안다 — 13절 C292 보완 2 (3)). */
    micGuided: number[];
    config: SessionConfig;
    /** 동음이의어 묶음(화면 판정이 서버와 같게 — 위험 2). */
    homophones: string[][];
    /** 단원 단어의 원형 표 자료(vocab word · forms). */
    lemmaEntries: { word: string; forms: string[] }[];
    /** 말하기 질문 판정의 낱말 품사 표(plan 다 · 정한 것 7 — 기기의 바로 판정이 서버와 같은 표). 질문이 없는 수업은 빈 목록. */
    meaningWords: MeaningWord[];
    /** 말하기 질문 답을 앱이 판정하는가(level_specs questions.acceptedMin > 0). */
    appJudged: boolean;
    /** 활동마다 말로 답하는 꼴(말하기 활동만, 그 밖은 null — 값 4). */
    answerShapes: (AnswerShape | null)[];
    /** 그 프로필의 진행 세션 id(이 기기의 활동 안 입력에서 남길 줄 — 검토 review-p11-2-code M-1). */
    openSessionIds: string[];
    lesson: LessonOf[A];
    preview: PreviewWord[];
    /** 낱말 id → 그림 정보 · 그림 키 → 그림 정보(P5b PictureLookup 을 화면이 만든다). */
    wordPictures: Record<string, PictureInfo>;
    keyPictures: Record<string, PictureInfo>;
    /** 말하기 질문의 한국어 뜻(그 단계 말하기 규격 questions.koMeaning, C39). */
    showKo: boolean;
    /** AI 가 필요한 수업인데 그 학습일 하루 안전 상한에 닿음 — 틀이 '토리가 잠깐 쉬어요'와 '홈'(세션은 진행, C50 (2) · C80). */
    aiResting: boolean;
    /**
     * 말하기 AI 판정 혼자 질문이 있는 세션(3단계부터)인데 그 학습일 하루 안전 상한에 닿음 — 틀이 남은 혼자 질문을 그 앞 이야기 화면과 함께
     * 건너뛰고 세션을 끝까지 한다(7절 말하기 3~8 예외 · 가르치고 델타 spec 설계 10, 묶음 라-3). 그 밖 false.
     */
    aiQuestionsResting: boolean;
    /** 쓰기 4~5: 넣는 꼴(단계 규격 amount.input)과 낸 문장(확인을 낸 뒤 — 고친 문장이 있으면 그것, 내 문장 듣기에 씀). 그 밖 null. */
    guided: {
      input: "word-box" | "slot";
      /** 내 문장 듣고 따라 말하기에 들려줄 문장(확인 전이면 null, 들려줄 것이 없으면 빈 목록). */
      sentences: string[] | null;
      /** 혼자 확인의 문장마다 판정(다시 열 때 짝 틀을 고름). 확인 전 · 확인 실패면 없음. */
      correct?: boolean[];
    } | null;
    /** 쓰기 6~12 첫 세션 자료(plan-p11b 값 7 · 9). 그 밖 null. AI 글의 {NAME} 은 호칭(callNameOf)으로 채움. */
    composition: CompositionView | null;
    /** 쓰기 6~12 둘째 세션 자료(칭찬 · 교정 · 초고 글, 모범 답안은 고쳐 쓰기를 낸 뒤에만 — AC-4c · 위험 9). 그 밖 null. */
    rewrite: RewriteView | null;
    /**
     * 가르치는 수업의 짝(정한 것 3): 서버가 저장된 혼자 첫 시도로 고른 낼 짝 · 끝난 것으로 볼 짝(활동 번호)과 상한
     * (lesson.spares_per_session.<영역> — 화면이 대기열 첫 시도를 더해 sparesFromFinals 로 다시 고름). teach 없는 수업은 null.
     */
    spares:
      | (SpareChoice & {
          cap: number;
          /**
           * 서버가 저장된 혼자 첫 시도로 센 결과(활동 번호 → 맞음 · 틀림 · U, 장부 L-34 '서버 값 합치기'). 기기는 대기열이 지운 앞 문항을 이것으로
           * 채우고 이 기기에서 낸 첫 시도 결과를 더해 같은 함수로 낼 짝을 고른다.
           */
          outcomes: [number, SoloOutcome][];
        })
      | null;
    /**
     * 가르치는 수업 자리 자료(plan 묶음 라-2): 고른 선생님(고르기 전이면 null — 기본 목소리 · 초상, C130)과 같이 해 보기 칭찬 표지 시간(초,
     * talk.teacher_praise_seconds). teach 없는 수업은 null.
     * teacherChoices(묶음 마-2 · 델타 spec 설계 4 [L3 · C177]): '선생님을 골라요'의 선생님(회화 화면 자료 teacherChoices 와 같은 꼴 —
     * teacher 가 null 일 때만 그 아이에게 보일 선생님, 명단 차례. teacher 가 있으면 빈 목록).
     */
    teaching: {
      teacher: TeacherView | null;
      praiseSeconds: number;
      teacherChoices: TeacherView[];
    } | null;
  };
}[LessonArea];

/** 쓰기 6~12 둘째 세션 화면 자료(이름 채움). */
export type RewriteView = {
  praise: string;
  corrections: { original: string; corrected: string; reason: string }[];
  /** 낸 초고(고쳐 쓰기 입력란에 채워 둠). */
  draftText: string;
  /** 낸 고쳐 쓰기 글(다시 열 때 — 낸 뒤에만). */
  rewriteText: string | null;
  /** 모범 답안 — 고쳐 쓰기를 낸 뒤에만, 빈 글이면 null(그 활동을 건너뜀). */
  modelAnswer: string | null;
};

/** 쓰기 6~12 첫 세션 화면 자료. */
export type CompositionView = {
  /** 분량 줄('<최소>~<최대>단어로 써요' — 낱말 범위가 있으면 낱말, 없으면 문장, 단계 규격 amount). */
  amount: { unit: "words" | "sentences"; min: number; max: number };
  /** 생각 꺼내기 끝(요약 · 쓸 낱말 · 시작 틀) · 실패('이번에는 바로 써 볼까요') · 아직 없음. */
  thinkout:
    | { state: "done"; summary: string; words: string[]; starters: string[] }
    | { state: "failed" }
    | null;
  /** 생각 꺼내기 도중이면 마지막 질문(다시 열 때 그 질문부터). */
  thinkoutTurn: { turn: number; question: string; options: string[] } | null;
  /** 자동 저장한 초고 글(가장 늦은 진행 시도 — 다른 기기에서 이어 쓰기). */
  draftText: string | null;
};

function pictureWordsOf(lesson: LessonOf[LessonArea]): {
  words: string[];
  keys: string[];
} {
  const words = new Set<string>(lesson.newWords);
  const keys = new Set<string>();
  const c = lesson.content as Record<string, unknown>;
  if ("questions" in c && Array.isArray(c.questions)) {
    for (const q of c.questions as { kind?: string; options?: string[] }[])
      if (q.kind === "picture") for (const w of q.options ?? []) words.add(w);
  }
  if ("items" in c && Array.isArray(c.items)) {
    for (const item of c.items as {
      type: string;
      picture?: string;
      word?: string;
    }[]) {
      if (item.type === "pick-word" && item.picture) words.add(item.picture);
      // 맞았을 때 낱말 · 뜻 두 줄(목업 B_W1_Words)의 뜻도 같은 표에서 찾는다(차례 3)
      if (item.word) words.add(item.word);
    }
  }
  if ("listening" in c && Array.isArray(c.listening)) {
    for (const l of c.listening as { kind: string; options: string[] }[])
      if (l.kind === "picture") for (const w of l.options) words.add(w);
  }
  const task = c.pictureTask as { images?: string[] } | undefined;
  for (const key of task?.images ?? []) keys.add(key);
  // 가르치는 수업: 본보기 그림 키(1~2단계 사물 그림, C170 (6)) · 그림 문제 짝의 보기
  for (const model of lesson.teach?.models ?? [])
    if (model.picture) keys.add(model.picture);
  if ("questions" in c && Array.isArray(c.questions)) {
    for (const q of c.questions as {
      spare?: { kind?: string; options?: string[] };
    }[])
      if (q.spare?.kind === "picture")
        for (const w of q.spare.options ?? []) words.add(w);
  }
  return { words: [...words], keys: [...keys] };
}

const toPicture = (meaningKo: string, path: string | null): PictureInfo => ({
  meaningKo,
  catalogued: path !== null,
  ...(path ? { src: path.startsWith("/") ? path : `/${path}` } : {}),
});

/**
 * 쓰기 4~5 화면 자료: 넣는 꼴(단계 규격 amount.input — 없으면 던짐, 조용한 기본값 금지)과 낸 문장(쓰기 확인 끝 시도의 문장,
 * 그 뒤 고친 문장 진행 시도가 있으면 가장 늦은 것 — 틀린 채 남은 문장은 뺌, spokenSentencesOf).
 */
function guidedViewOf(
  ctx: SessionContext,
  tried: readonly { activityNo: number; input: unknown; attemptedAt: Date }[],
): SessionView["guided"] {
  if (ctx.area !== "writing" || !("shape" in ctx.lesson.content)) return null;
  if (ctx.lesson.content.shape !== "guided") return null;
  const input = ctx.spec.amount?.input;
  if (input !== "word-box" && input !== "slot")
    throw new Error(
      `쓰기 ${ctx.level}단계 규격에 넣는 꼴(amount.input)이 없다`,
    );
  const no = ctx.activities.findIndex((a) => a.kind === "writing-guided") + 1;
  const rows = tried
    .filter((r) => r.activityNo === no)
    .map((r) => ({
      at: r.attemptedAt.getTime(),
      input: parseAttemptInput(r.input),
    }))
    .sort((a, b) => a.at - b.at);
  let submitted: string[] | null = null;
  let correct: boolean[] | undefined;
  for (const { input: parsed } of rows) {
    if (parsed?.kind === "writing-guided" && parsed.step === "final") {
      submitted ??= parsed.sentences;
      correct ??= parsed.correct;
    }
  }
  let fixed = submitted;
  for (const { input: parsed } of rows) {
    if (parsed?.kind === "writing-guided-fix") fixed = parsed.fixed;
  }
  const sentences =
    fixed &&
    spokenSentencesOf(
      submitted ?? fixed,
      fixed,
      correct,
      ctx.lesson.content.sentences,
    );
  return { input, sentences, ...(correct ? { correct } : {}) };
}

/** 쓰기 6~12 둘째 세션 화면 자료(plan-p11b 값 9 · 11): 첫 세션 첨삭의 칭찬 · 교정 · 초고 글, 고쳐 쓰기 끝 시도가 있으면 그 글과 모범 답안. */
function rewriteViewOf(
  ctx: SessionContext,
  tried: readonly { activityNo: number; input: unknown; attemptedAt: Date }[],
  englishName: string,
): RewriteView | null {
  if (!ctx.rewrite) return null;
  const value = fillNameDeep(ctx.rewrite.value, englishName);
  const rewritten = tried
    .map((r) => parseAttemptInput(r.input))
    .find((i) => i?.kind === "rewrite" && i.step === "final");
  const rewriteText = rewritten?.kind === "rewrite" ? rewritten.text : null;
  return {
    praise: value.praise,
    corrections: value.corrections.map(({ original, corrected, reason }) => ({
      original,
      corrected,
      reason,
    })),
    draftText: ctx.rewrite.draftText,
    rewriteText,
    modelAnswer:
      rewriteText !== null && value.modelAnswer.trim() !== ""
        ? value.modelAnswer
        : null,
  };
}

/**
 * 쓰기 6~12 첫 세션 화면 자료(plan-p11b 값 7 · 9): 분량 줄(단계 규격 amount — 낱말 범위 먼저, 없으면 문장, 둘 다 없으면 던짐),
 * 생각 꺼내기 끝 시도(요약 · 낱말 · 틀 또는 실패) · 마지막 진행 질문, 가장 늦은 초고 진행 시도 글. AI 글은 호칭(callNameOf)으로 채운다.
 */
function compositionViewOf(
  ctx: SessionContext,
  tried: readonly { activityNo: number; input: unknown; attemptedAt: Date }[],
  englishName: string,
): CompositionView | null {
  if (ctx.area !== "writing" || !("shape" in ctx.lesson.content)) return null;
  if (ctx.lesson.content.shape !== "composition") return null;
  const range = ctx.spec.amount?.words ?? ctx.spec.amount?.sentences;
  if (!range)
    throw new Error(`쓰기 ${ctx.level}단계 규격에 분량(amount)이 없다`);
  const amount = {
    unit: ctx.spec.amount?.words ? ("words" as const) : ("sentences" as const),
    min: range.min,
    max: range.max,
  };
  const rows = tried
    .map((r) => ({
      at: r.attemptedAt.getTime(),
      input: parseAttemptInput(r.input),
    }))
    .sort((a, b) => a.at - b.at);
  let thinkout: CompositionView["thinkout"] = null;
  let thinkoutTurn: CompositionView["thinkoutTurn"] = null;
  let draftText: string | null = null;
  for (const { input } of rows) {
    if (input?.kind === "thinkout" && input.step === "final")
      thinkout ??=
        input.failed || input.summary === undefined
          ? { state: "failed" }
          : fillNameDeep(
              {
                state: "done" as const,
                summary: input.summary,
                words: input.words ?? [],
                starters: input.starters ?? [],
              },
              englishName,
            );
    if (
      input?.kind === "thinkout" &&
      input.step === "progress" &&
      input.turn > (thinkoutTurn?.turn ?? 0)
    )
      thinkoutTurn = fillNameDeep(
        { turn: input.turn, question: input.question, options: input.options },
        englishName,
      );
    if (input?.kind === "draft" && input.step === "progress")
      draftText = input.text;
  }
  return {
    amount,
    thinkout,
    thinkoutTurn: thinkout ? null : thinkoutTurn,
    draftText,
  };
}

/** 세션 화면 자료. 그 프로필의 진행 세션이 아니면 undefined(쪽이 결과 · 수업 목록으로 보낸다). */
export async function loadSessionView(
  { sessionId }: { sessionId: string },
  { db = getDb(), now, homophones = seedHomophones }: SessionDeps,
): Promise<SessionView | undefined> {
  if (!z.uuid().safeParse(sessionId).success) return undefined;
  const profile = await readHouseholdProfile({ db });
  if (!profile) return undefined;
  const [row] = await db
    .select({ session: sessions, lesson: lessons })
    .from(sessions)
    .innerJoin(lessons, eq(lessons.id, sessions.lessonId))
    .where(
      and(
        eq(sessions.id, sessionId),
        eq(sessions.profileId, profile.id),
        ne(sessions.kind, TUTOR_KIND),
        eq(sessions.status, "in_progress"),
      ),
    );
  if (!row || row.session.area === "talk" || row.session.unit === null)
    return undefined;
  const ctx = await sessionContextOf(db, row.session, row.lesson, profile.id);
  const { area, level, lesson, activities } = ctx;
  const unit = row.session.unit;

  // 이어 할 자리: 끝 시도가 없는 가장 앞 활동(값 2 — 진행 시도는 자리를 옮기지 않음)
  const tried = await db
    .select({
      activityNo: attempts.activityNo,
      input: attempts.input,
      attemptedAt: attempts.attemptedAt,
    })
    .from(attempts)
    .where(eq(attempts.sessionId, sessionId));
  const finals = finalActivityNos(tried);
  const lemmaEntries = await lemmaEntriesOf(db, lesson.unitWords);
  const meaningWords = await meaningWordsOf(db, lesson, homophones(level));
  // 낼 짝 · 끝난 것으로 볼 짝(서버가 저장된 혼자 첫 시도로 고른 값 — 화면이 이 기기 첫 시도 결과를 더해 같은 함수로 다시 고른다)
  const scoring = scoringOf(ctx, homophones(level), lemmaEntries, meaningWords);
  const firstFinals = firstFinalInputs(tried);
  const spareChoice = spareChoiceOf(ctx, scoring, firstFinals);
  const point = resumePointOf(activities, finals, spareChoice?.skip ?? []);
  // 모두 끝났으면 마지막 활동(활동이 없으면 1)
  const current = "next" in point ? point.next : Math.max(1, activities.length);

  // 만난 단어(정할 것 ㄹ): 이 영역 다른 세션의 미리보기 시도에 보인 단어(P10 꼬리표 없는 시도 · 새 꼴 둘 다 — 활동 번호가 아니라
  // 시도 꼴로 찾는다, 정한 것 4)
  const shownRows = await db
    .select({ input: attempts.input })
    .from(attempts)
    .innerJoin(sessions, eq(sessions.id, attempts.sessionId))
    .where(
      and(
        eq(sessions.profileId, profile.id),
        eq(sessions.area, area),
        previewAttemptWhere(),
      ),
    );
  const metWords = shownRows.flatMap((r) => {
    const input = parseAttemptInput(r.input);
    return input?.kind === "preview" ? input.shownWords : [];
  });

  // k: 그 단원 회차 복사본(12절 머리 — 단원 시작 때의 값). 회차가 여럿이면 최신 회차(세션 시작 · 수업 목록과 같음)
  const [round] = await db
    .select({ snapshot: unitProgress.settingsSnapshot })
    .from(unitProgress)
    .where(
      and(
        eq(unitProgress.profileId, profile.id),
        eq(unitProgress.area, area),
        eq(unitProgress.level, level),
        eq(unitProgress.unit, unit),
      ),
    )
    .orderBy(desc(unitProgress.round))
    .limit(1);
  const k = (round?.snapshot as Record<string, unknown> | undefined)?.[
    NEW_WORDS_KEY
  ];
  if (typeof k !== "number")
    throw new Error(`단원 복사본에 ${NEW_WORDS_KEY} 가 없다`);

  const pictured = pictureWordsOf(lesson);
  const keys = pictured.keys;
  // 가르치는 수업의 새 단어 카드는 그림이 있으면 그림을 보인다(설계 5 '보여 주기: 새 단어' — 단원 단어도 미리보기에 더해질 수 있다)
  const words = lesson.teach
    ? [...new Set([...pictured.words, ...lesson.unitWords])]
    : pictured.words;
  const lookupWords = [...new Set([...words, ...lesson.unitWords])];
  const vocabRows =
    lookupWords.length > 0
      ? await db
          .select({
            word: vocab.word,
            meaning: vocab.meaning,
            example: vocab.example,
            path: images.path,
          })
          .from(vocab)
          .leftJoin(images, eq(images.key, vocab.imageKey))
          .where(inArray(vocab.word, lookupWords))
      : [];
  const byWord = new Map(vocabRows.map((v) => [v.word, v]));
  const preview = previewWordsOf({
    lesson,
    metWords,
    knownWords: [],
    k,
    vocab: (word) => {
      const v = byWord.get(word);
      return v ? { meaningKo: v.meaning, example: v.example ?? "" } : undefined;
    },
  });
  const wordPictures = Object.fromEntries(
    words.map((w) => {
      const v = byWord.get(w);
      return [w, toPicture(v?.meaning ?? w, v?.path ?? null)];
    }),
  );
  const keyRows =
    keys.length > 0
      ? await db
          .select({ key: images.key, path: images.path, word: images.word })
          .from(images)
          .where(inArray(images.key, keys))
      : [];
  const keyPictures = Object.fromEntries(
    keys.map((key) => {
      const image = keyRows.find((r) => r.key === key);
      return [key, toPicture(image?.word ?? key, image?.path ?? null)];
    }),
  );
  const showKo = area === "speaking" && ctx.spec.questions?.koMeaning === true;
  const answerShapes = activities.map((activity) =>
    area === "speaking" && SPEECH_KINDS.has(activity.kind)
      ? answerShapeOf(activity as { kind: SpeechActivityKind }, {
          questions: ctx.spec.questions ?? {},
        })
      : null,
  );
  const {
    weights: _weights,
    thinkoutFromLevel: _from,
    ...config
  } = ctx.settings;
  const open = await db
    .select({ id: sessions.id })
    .from(sessions)
    .where(
      and(
        eq(sessions.profileId, profile.id),
        eq(sessions.status, "in_progress"),
      ),
    );
  const aiNeeded = aiNeededLesson({
    area,
    content: lesson.content,
    ...(row.session.writingPart ? { part: row.session.writingPart } : {}),
  });
  // 말하기 AI 판정 혼자 질문(3단계부터 — 질문 짝 · 같이 해 보기는 앱 판정)이 있는 세션은 쉬는 동안 그 질문만 건너뛴다(설계 10)
  const aiQuestions =
    area === "speaking" &&
    !ctx.appJudged &&
    activities.some((a) => a.kind === "question");
  const restingToday =
    aiNeeded || aiQuestions
      ? await aiRestingToday({ profileId: profile.id, at: now() }, { db })
      : false;
  const aiResting = aiNeeded && restingToday;
  const aiQuestionsResting = aiQuestions && restingToday;

  // AI 글의 이름 자리는 호칭으로 채운다(AI 음성 spec 설계 6 · 미결 5 — 닉네임이 있으면 닉네임)
  const callName = callNameOf({
    englishName: profile.englishName,
    nickname: profile.toriNickname,
  });
  const composition =
    row.session.writingPart === "rewrite"
      ? null
      : compositionViewOf(ctx, tried, callName);
  const rewrite = rewriteViewOf(ctx, tried, callName);
  const teacher = lesson.teach ? await readHouseholdTeacher({ db }) : null;
  const teaching = lesson.teach
    ? {
        teacher,
        // 고른 선생님이 없을 때만 고를 선생님(묶음 마-2 — 고르기 저장은 회화의 chooseTeacher 액션을 그대로 쓴다)
        teacherChoices: teacher ? [] : teacherChoicesOf(rosterOf(), profile),
        praiseSeconds: (
          await getSettings(
            { [PRAISE_SECONDS_KEY]: z.number().positive() } as Record<
              string,
              z.ZodType
            >,
            { db, profileId: profile.id },
          )
        )[PRAISE_SECONDS_KEY] as number,
      }
    : null;
  return {
    sessionId,
    area,
    level,
    unit,
    lessonNo: row.lesson.lessonNo,
    title: row.lesson.listTitle,
    activities,
    current,
    finals,
    micGuided: micGuidedNos(tried),
    config,
    homophones: homophones(level),
    lemmaEntries,
    meaningWords,
    appJudged: ctx.appJudged,
    answerShapes,
    openSessionIds: open.map((o) => o.id),
    lesson,
    preview,
    wordPictures,
    keyPictures,
    showKo,
    aiResting,
    aiQuestionsResting,
    guided: guidedViewOf(ctx, tried),
    composition,
    rewrite,
    spares:
      spareChoice && ctx.spareCap !== undefined
        ? {
            ...spareChoice,
            cap: ctx.spareCap,
            outcomes: [
              ...soloOutcomesOf(ctx.activities, lesson, firstFinals, scoring),
            ],
          }
        : null,
    teaching,
  } as SessionView;
}

/**
 * 진행이 아닌 세션 쪽을 열었을 때 보낼 곳: 끝난 세션은 결과, 그 밖 그 프로필 세션은 그 영역 수업 목록. 없으면 undefined.
 * AI 읽기 수업은 진행 중이거나 끝낸 것이면 isTutorOpen 이다(세션 쪽이 그 화면을 연다). 회화는 결과 쪽이 없다(마무리 세 장 — 회16) — 끝난 회화도 회화 수업 목록으로(열린 회화는 쪽이 회화 틀로 먼저 고른다).
 */
export async function readSessionPlace(
  { sessionId }: { sessionId: string },
  { db = getDb() }: { db?: Db } = {},
): Promise<SessionPlace | undefined> {
  if (!z.uuid().safeParse(sessionId).success) return undefined;
  const profile = await readHouseholdProfile({ db });
  if (!profile) return undefined;
  const [row] = await db
    .select({
      area: sessions.area,
      status: sessions.status,
      kind: sessions.kind,
    })
    .from(sessions)
    .where(and(eq(sessions.id, sessionId), eq(sessions.profileId, profile.id)));
  if (row?.kind === TUTOR_KIND)
    return {
      area: row.area,
      completed: false,
      ...(row.status === "in_progress" || row.status === "completed"
        ? { isTutorOpen: true as const }
        : {}),
    };
  return row
    ? {
        area: row.area,
        completed: row.area !== "talk" && row.status === "completed",
      }
    : undefined;
}
