import "server-only";
// 회화 세션 서버(plan-p13b 파일별 값 1 · 회화 plan 묶음 9 · 12, 3.3 회화 블록 · '대화가 멈추는 경우' 표 · 5절 전이 · 8절 · C89 · C189).
// 화면 자료(처음 열 때 처음 스냅숏 · 첫 선생님 행 — AI 없음) · 따라 말하기 저장 · 토막 넘김 · '더 이야기하기' · '그만하기' · '홈' · 한 번
// 안내 기록 · 힌트 단 열기. 모두 그 프로필의 새 꼴 카드 회화 세션만 다룬다(남의 세션은 거부, 옛 꼴 카드 세션은 열 때 닫음 — 정한 것 2).
// 시각은 now() 한 시계. AI 를 부르지 않는다(끝맺음 턴은 closing.ts 가 응답 뒤에, 회화 턴은 turn.ts → lesson-turn.ts). 아이 글을 로그에 내지 않는다.
import { and, desc, eq, inArray, lte, sql } from "drizzle-orm";
import { z } from "zod";
import {
  type TalkInputMode,
  talkLessonRewriteOf,
} from "@/core/ai/calls/talk-lesson";
import type { PictureInfo } from "@/core/answer/display";
import {
  lessonFollowAlongNo,
  parseTalkAttemptInput,
  TALK_FOLLOW_SKIPS,
  TALK_START_ACTIVITY_NO,
  type TalkAttemptInput,
  type TalkPrepPlace,
  talkStartAttemptId,
} from "@/core/conversation/attempt";
import {
  cardItemOf,
  oldestMoreOf,
  slotChanceOf,
  startPrepWordsOf,
  type TalkCarry,
  talkChancesOf,
} from "@/core/conversation/chances";
import {
  type ChatHintReply,
  chatExplainReplyOf,
  chatHintReplyOf,
} from "@/core/conversation/chat-hints";
import { chatWrapSourcesOf } from "@/core/conversation/chat-reply";
import {
  chatResumeSignalOf,
  chatStepOf,
  type LessonAdvanceChat,
  lessonAdvanceChatOf,
} from "@/core/conversation/chat-segments";
import { lessonStartModeOf } from "@/core/conversation/chat-start";
import {
  type ChatEndSignal,
  chatFlowRowsOf,
  isChatQuietRow,
} from "@/core/conversation/chat-turn-core";
import { chatPrepPlanOf } from "@/core/conversation/chat-turn-plan";
import {
  type ClientListen,
  ClientListenSchema,
} from "@/core/conversation/client-listen";
import {
  type TalkEnd,
  talkEndOf,
  talkStopOf,
} from "@/core/conversation/ending";
import {
  KO_ASK_SETTING_KEYS,
  type KoAskSettings,
  koAskSettingsFrom,
} from "@/core/conversation/ko-ask";
import {
  koHelpTurnNosOf,
  koHelpViewsOf,
  type TalkKoHelpItem,
} from "@/core/conversation/ko-help";
import { lowBandLogTextOf } from "@/core/conversation/lead-low-band";
import {
  isChatSession,
  isLeadSession,
  leadModeStartField,
} from "@/core/conversation/lead-mode";
import { leadWrapSourcesOf } from "@/core/conversation/lead-record";
import {
  type LeadSoundLine,
  type LeadTextOf,
  leadRowSoundLinesOf,
} from "@/core/conversation/lead-turn-core";
import {
  type LessonArgs,
  NOW_LETS_TALK,
  nextTeacherTurnOf,
  type TalkLessonPosition,
  type TeacherAttachLine,
  type TeacherTurnPlan,
  talkLessonPositionOf,
  teacherMoveOf,
} from "@/core/conversation/lesson-flow";
import {
  isLowBand,
  type TalkLessonCard,
  type TalkLessonSettings,
  type TalkLessonSpec,
  type TalkLessonTurn,
} from "@/core/conversation/lesson-turns";
import {
  type TalkSpeechSettings,
  talkSpeechSettingsFrom,
} from "@/core/conversation/listen";
import {
  readTalkMove,
  type TalkMove,
  type TalkMoveKind,
  talkMoveOf,
} from "@/core/conversation/move";
import { metWordsIn, talkEnglishSentenceDelta } from "@/core/conversation/said";
import { cardLineTailKoOf, MORE_PROMPT } from "@/core/conversation/spoken";
import {
  farewellOf,
  type WrapUpLine,
  wrapUpLinesOf,
} from "@/core/conversation/wrap-up";
import { learningDayOf } from "@/core/learning-day";
import { callNameOf } from "@/core/profile/call-name";
import { TalkLessonSchema } from "@/core/seed/schema/lesson";
import type { TalkListLine } from "@/core/seed/schema/reference";
import type { TalkTodayWord } from "@/core/seed/schema/talk";
import type { TALK_SEGMENTS, TalkShortPlace } from "@/core/seed/structure";
import {
  DISCARD_SETTING_KEYS,
  type DiscardSettings,
  discardSettingsFrom,
} from "@/core/speech/discard-settings";
import {
  LISTEN_FIX_SCHEMAS,
  listenFixFrom,
  SPEECH_SETTING_KEYS,
  type SpeechSettings,
  speechSettingsFrom,
} from "@/core/speech/listen";
import { type TeacherView, teacherViewOf } from "@/core/teacher/roster";
import { type LessonVoice, lessonVoiceOf } from "@/core/tts/choice";
import { images, lessons, vocab } from "@/db/schema/content";
import { attempts, profiles, sessions, talkTurns } from "@/db/schema/learning";
import { type Db, type DbOrTx, getDb, type Tx } from "@/server/db";
import { dbErrorTag } from "@/server/db/safe-error";
import { readLessonList } from "@/server/lesson-list";
import { readHouseholdProfile } from "@/server/profile";
import {
  seedHomophones,
  seedTalkShortLinesAt,
  seedTalkWaitLines,
} from "@/server/seed-lists";
import { levelContextOf } from "@/server/session/ai-context";
import { aiRestingToday } from "@/server/session/ai-gate";
import {
  appDayStartHourSchema,
  appTimezoneSchema,
  getSettings,
  SettingMissingError,
} from "@/server/settings";
import { rosterOf, teacherChoicesOf } from "@/server/teacher";
import { chatHintInputOf, requestChatHint } from "./chat-hint";
import { readChatUnitWords } from "./chat-unit-words";
import {
  closeWithoutClosing,
  completeTalk,
  insertClosingRecord,
  insertLessonClosing,
  scheduleChatClose,
  scheduleTalkClosing,
} from "./closing";
import { lessonHintsAt, lessonImageKeyOf } from "./lesson-turn";
import {
  childInputModeOf,
  friendshipOf,
  type HintView,
  hintViewsOf,
  isTalkOpen,
  knownSayOf,
  koHelpTurnRowOf,
  lessonTurnOf,
  metSayOf,
  onTalkSessionEnded,
  positiveInt,
  readKoHelpRows,
  readTalkAnyState,
  snapshotNumber,
  type TalkAnyState,
  type TalkKoHelpRow,
  type TalkLessonState,
  type TalkServerDeps,
  type TalkTurnRow,
  talkSegmentOf,
  toriLinesOf,
  toriTextOf,
  writeSay,
} from "./state";

// 이야기 방식의 토막 판단은 core 모듈에 있다(대본 도구가 같은 함수를 부름 — 묶음 S2 fix 1). 서버 쪽 이름 그대로 다시 내보낸다
export {
  chatResumeSignalOf,
  type LessonAdvanceChat,
  lessonAdvanceChatOf,
} from "@/core/conversation/chat-segments";
export {
  type ClosingStatus,
  closeIdleTalks,
  runTalkClosing,
  scheduleTalkClosing,
  talkClosingStatus,
} from "./closing";
export {
  type HintView,
  onTalkSessionEnded,
  type TalkServerDeps,
} from "./state";

/** 시도 id 글자 수 상한(기술 값). */
export const CLIENT_ATTEMPT_ID_MAX = 100;
/** 아이 말 · 목표 글 글자 수 상한(기술 값 — 회화 한 턴 답보다 넉넉히). */
export const TALK_TEXT_MAX = 500;
/** 연 힌트 단 수 상한(기술 값 — 단계 규격 단 수보다 넉넉히). 회화 턴 요청과 한국어 질문 요청이 함께 쓴다(검토 rev-b4b I-1). */
export const HINT_TIERS_MAX = 10;
/** 따라 말하기 한 차례의 인식 글 수 상한(기술 값 — speech.max_retries 보다 넉넉히). */
const HEARD_MAX = 10;
/** 한 차례 인식 실패 수 상한(기술 값). */
const FAILURES_MAX = 20;
/** 한 번 안내 열쇠(정할 것 회17 — profiles.notices_seen). */
export const TALK_NOTICE_KINDS = [
  "talk_intro",
  "talk_hint_nudge",
  "talk_test_hint_nudge",
  /** ①② 처음 안내 '번호를 누르면 답을 들려줘요'(U5-11 — 프로필마다 한 번, R-29). */
  "talk_answer_tip",
  /** 수업 안 한국어 질문 첫 안내 '모르는 말은 한국어로 물어봐요'(수업 안 한국어로 묻기 spec 설계 2 · 접점 라 — 프로필마다 한 번). */
  "talk_ko_ask_tip",
] as const;

function logFailure(what: string, error: unknown) {
  if (error instanceof SettingMissingError)
    console.error(`${what} 실패(설정 ${error.key} 가 없습니다)`);
  else console.error(`${what} 실패(${dbErrorTag(error)})`);
}

const SessionIdSchema = z.strictObject({ sessionId: z.uuid() });

/** 그림 키 → 카탈로그 그림. */
async function picturesByKeys(
  db: DbOrTx,
  keys: readonly string[],
): Promise<Record<string, PictureInfo>> {
  if (keys.length === 0) return {};
  // 뜻 칸은 한국어 뜻(그 그림 낱말의 vocab 뜻)이거나 비움 — 그림 키 · 낱말(아이가 말할 영어)을 화면 자료로 내리지 않는다(화면 검토 I-2)
  const rows = await db
    .select({ key: images.key, path: images.path, meaning: vocab.meaning })
    .from(images)
    .leftJoin(vocab, eq(vocab.word, images.word))
    .where(inArray(images.key, [...keys]));
  return Object.fromEntries(
    keys.map((key) => {
      const row = rows.find((r) => r.key === key);
      const path = row?.path ?? null;
      return [
        key,
        {
          meaningKo: row?.meaning ?? "",
          catalogued: path !== null,
          ...(path ? { src: path.startsWith("/") ? path : `/${path}` } : {}),
        },
      ];
    }),
  );
}

// ── 공용 꼴 · 쪽 고르기 ───────────────────────────────────────────

/** 선생님 창 설정(12절 talk.teacher_render · talk.teacher_load_timeout_seconds · talk.teacher_praise_seconds). */
export type TalkTeacherSettings = {
  render: "3d" | "portrait";
  loadTimeoutSeconds: number;
  praiseSeconds: number;
};

/** 쪽이 고르는 데 쓰는 그 프로필 세션의 영역 · 상태(값 12). 회화면 대화가 열려 있는지도. */
export async function readTalkSessionArea(
  { sessionId }: { sessionId: string },
  { db = getDb() }: { db?: Db } = {},
): Promise<
  | {
      area: "talk";
      status: string;
      open: boolean;
      /** 그 수업의 목소리와 말 빠르기(13절 C362). */
      voice: LessonVoice | null;
    }
  | { area: "reading" | "writing" | "speaking"; status: string }
  | undefined
> {
  if (!z.uuid().safeParse(sessionId).success) return undefined;
  const profile = await readHouseholdProfile({ db });
  if (!profile) return undefined;
  const [row] = await db
    .select({
      area: sessions.area,
      status: sessions.status,
      talkSegment: sessions.talkSegment,
      voice: sessions.voice,
    })
    .from(sessions)
    .where(and(eq(sessions.id, sessionId), eq(sessions.profileId, profile.id)));
  if (!row) return undefined;
  if (row.area === "talk")
    return {
      area: "talk",
      status: row.status,
      open: isTalkOpen(row),
      voice: lessonVoiceOf(row.voice),
    };
  return { area: row.area, status: row.status };
}

/** 따라 말하기 한 차례 저장(saveLessonFollowAlong)의 결과. */
export type FollowOutcome =
  | { ok: true; saved: boolean }
  | { ok: false; reason: "invalid" | "not_found" | "unavailable" };

/** 마무리 자료(값 15 — 첫 장 · 셋째 장, 둘째 장 4단계부터 몫은 c). */
export type WrapView = {
  /** 되짚을 말(정리 토막 — 1~3단계는 전체를 한 번 따라 말하기). */
  lines: WrapUpLine[];
  /** 카드 끝인사(끝맺음 끝인사가 와 있으면 화면이 talkClosingStatus 로 바꾼다 — C33). */
  farewell: { en: string; ko?: string };
  /** 그만둔 대화(세션 '중단' — 첫 장 '다음에 조금 더 이야기하면 별을 받아요', R-54. 참여 완료 조건은 회화 spec 구현 몫). */
  aborted: boolean;
  retry: boolean;
  /** 세션 종류(5절 sessions.kind — 마무리 별을 홈 별 합과 같은 입력으로 센다, C167 (5) · 검토 B M-4). */
  kind: TalkLessonState["session"]["kind"];
  /** 끝낸 새 수업 하나의 별 수(reward.star_complete — 화면이 그만큼 별을 그린다, C167 (5)). */
  starsPerLesson: number;
  /** 오늘 만난 단어(이 세션 오늘 쓸 말 단어 — 대화에 원형이 안 나온 것에 듣기 단추, 회11 (12)). */
  metWords: {
    word: string;
    meaningKo: string;
    example: string;
    inTalk: boolean;
  }[];
  /** 친한 정도 막대(다시 하기는 없음). */
  friendship: { value: number; max: number } | null;
  /** 다음 이야기(수업 목록 '여기부터 해요'의 회화 수업). 없으면 null. */
  nextLesson: { lessonId: string; title: string } | null;
  /**
   * 이야기 방식 수업만 싣는 표지(회화 수업 다듬기 묶음 B3 · 13절 C258): 되짚을 말 · 따라 말하기 없이 카드 끝인사 뒤 마무리 장으로 간다. 이때 lines 는
   * 빈 목록이고 metWords 는 이 대화에 나온 것만이다. 기존 두 방식의 자료에는 이 칸이 없다(DB 칸이 아님).
   */
  farewellOnly?: true;
};

async function nextTalkLessonOf(
  db: Db,
  at: Date,
): Promise<WrapView["nextLesson"]> {
  const list = await readLessonList({ db, area: "talk", now: at });
  if (list.kind !== "list") return null;
  const here = list.view.hereStart;
  if (here?.kind !== "lesson") return null;
  const items = [
    ...(list.view.current?.front ?? []),
    ...(list.view.current?.back ?? []),
  ];
  const item = items.find(
    (i) =>
      i.ref.unit === here.ref.unit &&
      i.ref.kind === here.ref.kind &&
      i.ref.lessonNo === here.ref.lessonNo,
  );
  return item ? { lessonId: item.lessonId, title: item.title } : null;
}

const StopSchema = z.strictObject({
  sessionId: z.uuid(),
  confirmed: z.boolean(),
});

export type StopOutcome =
  | { ok: true; wrap: WrapView }
  | {
      ok: false;
      reason: "invalid" | "not_found" | "needs_confirm" | "unavailable";
    };

export type LeaveOutcome =
  | { ok: true; closed: false }
  | { ok: true; closed: true; wrap: WrapView | null }
  | { ok: false; reason: "invalid" | "not_found" | "unavailable" };

export type WrapOutcome =
  | { ok: true; wrap: WrapView }
  | { ok: false; reason: "invalid" | "not_found" | "unavailable" };

// ── 한 번 안내 ──────────────────────────────────────────────────

const NoticeSchema = z.strictObject({ kind: z.enum(TALK_NOTICE_KINDS) });

/** 한 번 안내를 보았다(profiles.notices_seen[kind] = 지금 — 프로필마다 한 번이라 다른 기기에서도 안 보임, 회17 · AC-15l). */
export async function markTalkNotice(
  raw: unknown,
  deps: Pick<TalkServerDeps, "db" | "now">,
): Promise<{ ok: boolean }> {
  const parsed = NoticeSchema.safeParse(raw);
  if (!parsed.success) return { ok: false };
  const db = deps.db ?? getDb();
  try {
    const profile = await readHouseholdProfile({ db });
    if (!profile) return { ok: false };
    await db
      .update(profiles)
      .set({
        noticesSeen: sql`jsonb_set(coalesce(${profiles.noticesSeen}, '{}'::jsonb), ${`{${parsed.data.kind}}`}::text[], to_jsonb(${deps.now().toISOString()}::text))`,
      })
      .where(eq(profiles.id, profile.id));
    return { ok: true };
  } catch (error) {
    logFailure("회화 안내 기록", error);
    return { ok: false };
  }
}

// ══ 새 꼴 카드 세션(C189, 회화 plan 묶음 9 · 12 — 정한 것 1 · 2 · 11 · 12 · 17 · 20 · 22) ═══════════════════════════
// 새 꼴 카드 세션만 다룬다(readTalkAnyState 의 kind new — 옛 꼴 카드 세션은 화면 자료 읽기가 끝맺음 없이 중단으로 닫는다, 정한 것 2).
// 모두 AI 를 부르지 않는다(끝맺음 턴은 응답 뒤 closing.ts). 판정은 아래 순수 함수(LessonCore 입력)가 하고, 액션은 상태 읽기 → 판정 →
// 쓰기만 한다.

type LessonSegment = (typeof TALK_SEGMENTS)[number];
type SessionStatus = TalkLessonState["session"]["status"];

/** 새 갈래 판정의 순수 입력 — 상태(TalkLessonState)에서 판정에 쓰는 칸만(시험이 바로 만든다). */
export type LessonCore = {
  spec: TalkLessonSpec;
  card: TalkLessonCard;
  /** 이번 수업 새 단어(수업 newWords). */
  newWords: readonly string[];
  /** 살아 있는 행의 흐름 꼴(끊긴 아이 행 뺌). */
  turns: readonly TalkLessonTurn[];
  segment: LessonSegment;
  settings: TalkLessonSettings;
  carry?: TalkCarry;
  /** 흐름 입력 prepWords — 인사 뒤 준비에서 실제로 보인 낱말(talk-prep 시도, state.prepWords). */
  prepWords: readonly string[];
  /** 처음 스냅숏의 짧은 준비 계획(talk-start prepWords, state.start.prepPlan). 인사 뒤 준비 쪽지의 낱말이다. */
  prepPlan: readonly string[];
  status: SessionStatus;
  /** 선생님 말이 없는 마지막 아이 행이 있다(같은 시도 id 로 다시 받는 중). */
  orphan: boolean;
  /** 카드 오늘 쓸 말 수(활동 번호의 바닥선 범위, 다지기 · 보강은 0). */
  todayWordCount: number;
  /**
   * 이야기 방식 수업이다(isChatSession — 처음 스냅숏 chat · 이야기 방식 구간 1-3 · 4-6, intent 2026-11-13-회화-대화-구조-R 묶음 S2). 참일 때만 칸이 있다(기존 두 방식의
   * 꼴은 이 묶음 전과 같음). 할 일 · 토막 넘김의 이야기 방식 갈래만 읽는다.
   */
  chat?: true;
};

export function lessonCoreOf(state: TalkLessonState): LessonCore {
  return {
    spec: state.spec,
    card: state.card,
    newWords: state.lesson.newWords,
    turns: state.turns,
    segment: state.segment,
    settings: state.settings,
    ...(state.start ? { carry: state.start.carry } : {}),
    prepWords: state.prepWords,
    prepPlan: state.start?.prepPlan ?? [],
    status: state.session.status,
    orphan: state.orphan !== null,
    todayWordCount: state.card.todayWords.length,
    ...(isChatSession(state) ? { chat: true as const } : {}),
  };
}

function lessonArgsOf(
  core: LessonCore,
  over: Partial<Pick<LessonArgs, "segment" | "turns">> = {},
): LessonArgs {
  return {
    spec: core.spec,
    card: core.card,
    newWords: core.newWords,
    turns: over.turns ?? core.turns,
    segment: over.segment ?? core.segment,
    settings: core.settings,
    ...(core.carry ? { carry: core.carry } : {}),
    prepWords: core.prepWords,
  };
}

export function lessonPositionOf(core: LessonCore): TalkLessonPosition {
  return talkLessonPositionOf(lessonArgsOf(core));
}

/** 아이가 지금 할 일(화면 자료). 고르는 화면(선생님 전)은 화면 자료가 따로 정한다. */
export type TalkLessonStep =
  /** 토막 넘김(advanceTalkLesson): 인사 끝 → 짧은 준비 · 대화, 준비 끝 → 대화(대화 첫 질문). */
  | { kind: "advance"; to: "prep" | "talk" }
  /** 짧은 준비 쪽지(인사 뒤 · 대화 중 연 준비). 다 하면 advance talk. */
  | { kind: "prep"; place: TalkPrepPlace }
  /** 아이 차례(말 · '잘 모르겠어요'). */
  | { kind: "child" }
  /** 고르기 두 버튼(마무리 물음 · 마무리 제안, 정한 것 11). 말로 답해도 된다. */
  | { kind: "choice"; choice: "closing" | "suggestion" }
  /** 선생님 말이 없는 마지막 아이 행 — 같은 시도 id 로 다시 보낸다(AC-15f). */
  | { kind: "retry" }
  | { kind: "closed" };

function prepPlaceOf(
  core: LessonCore,
  pos: Pick<TalkLessonPosition, "prepPending" | "lastRow">,
): TalkPrepPlace | null {
  if (core.segment === "wrap_up" || core.orphan) return null;
  if (core.segment === "prep") return "greeting";
  if (pos.prepPending && pos.lastRow === "teacher") return "talk";
  return null;
}

/** 그 자리 준비 쪽지의 낱말: 인사 뒤는 처음 스냅숏 계획, 대화 중은 그 준비를 연 선생님 행 move.prep(묶음 7 보고 '넘길 것'). */
function prepWordsAt(core: LessonCore, place: TalkPrepPlace): string[] {
  if (place === "greeting") return [...core.prepPlan];
  for (let i = core.turns.length - 1; i >= 0; i--) {
    const row = core.turns[i];
    if (row?.speaker === "teacher" && row.move?.prep)
      return [...row.move.prep.words];
  }
  return [];
}

export function lessonStepOf(core: LessonCore): TalkLessonStep {
  if (core.segment === "wrap_up") return { kind: "closed" };
  if (core.orphan) return { kind: "retry" };
  if (core.chat) {
    const chat = chatStepOf(core);
    if (chat) return chat;
  }
  const pos = lessonPositionOf(core);
  const place = prepPlaceOf(core, pos);
  if (place) return { kind: "prep", place };
  if (pos.choice) return { kind: "choice", choice: pos.choice };
  if (
    pos.lastRow === "teacher" &&
    (pos.firstQuestionDue || (core.segment === "greeting" && pos.greetingDone))
  )
    return {
      kind: "advance",
      to:
        core.segment === "greeting" && core.prepPlan.length > 0
          ? "prep"
          : "talk",
    };
  return { kind: "child" };
}

export type LessonAdvance =
  | { ok: true; segment: LessonSegment; plan: TeacherTurnPlan | null }
  | { ok: false };

/**
 * 토막 넘김 판정(3.3 '토막이 바뀌는 곳은 앱이 이끈다', C19): 인사를 다 했으면 짧은 준비 계획이 있을 때 짧은 준비로(질문 없음), 없으면
 * (4단계부터 · 보일 낱말이 없는 다지기, C33) 대화로. 짧은 준비 → 대화, 대화 중 연 준비 끝(3.3 (나)) → 같은 토막에서 대화 첫 질문.
 * 대화로 갈 때의 계획은 늘 대화 첫 질문(AI 없음 — 카드 첫 필수 질문, 대화 중 준비 뒤는 'Now let's talk.' + 다음 필수 질문)이다.
 */
export function lessonAdvanceOf(
  core: LessonCore,
  to: "prep" | "talk",
): LessonAdvance {
  const no = { ok: false } as const;
  if (core.segment === "wrap_up" || core.orphan) return no;
  const pos = lessonPositionOf(core);
  if (pos.lastRow !== "teacher" || pos.choice !== null) return no;
  if (to === "prep")
    return core.segment === "greeting" &&
      pos.greetingDone &&
      core.prepPlan.length > 0
      ? { ok: true, segment: "prep", plan: null }
      : no;
  let segment: LessonSegment;
  if (core.segment === "greeting" || core.segment === "prep") {
    if (!pos.greetingDone) return no;
    if (core.segment === "greeting" && core.prepPlan.length > 0) return no;
    segment = "talk";
  } else if (
    (core.segment === "talk" || core.segment === "more_talk") &&
    pos.firstQuestionDue
  )
    segment = core.segment;
  else return no;
  const plan = nextTeacherTurnOf(lessonArgsOf(core, { segment }));
  if (plan.kind !== "first_question") return no;
  return { ok: true, segment, plan };
}

/** 대화로 넘김의 새 엔진 몫: 붙일 대화 첫 질문 행이 없고 토막만 정한다(첫 질문은 새 엔진의 차례가 쓴다). */
export type LessonAdvanceLead =
  | { ok: true; segment: LessonSegment }
  | { ok: false };

/**
 * 대화로 넘김의 새 엔진 몫(spec '회화 Claude 주도' 설계 3 인사 토막 행 '대화 토막의 첫 질문은 카드 장면 여는 질문 대신 Claude 가 쓴다',
 * 묶음 S2 고침 1 · 검토 I-2): 카드 첫 필수 질문 계획(nextTeacherTurnOf)을 만들지 않는다. 받는 조건과 토막은 lessonAdvanceOf 의 'talk' 와 같은
 * 뜻이다 — 인사(준비 계획 없음) · 짧은 준비 끝이면 대화 토막, 대화 · 더 이야기하기 토막에서 대화 첫 질문 차례면 토막 그대로. 새 엔진이 첫
 * 차례를 쓰기 전(대화 토막에 선생님 행이 없음)에는 대화 첫 질문 차례가 그대로라 같은 넘김을 다시 받는다(기록 없음, 같은 신호).
 */
export function lessonAdvanceLeadOf(core: LessonCore): LessonAdvanceLead {
  const no = { ok: false } as const;
  if (core.segment === "wrap_up" || core.orphan) return no;
  const pos = lessonPositionOf(core);
  if (pos.lastRow !== "teacher" || pos.choice !== null) return no;
  if (core.segment === "greeting" || core.segment === "prep") {
    if (!pos.greetingDone) return no;
    if (core.segment === "greeting" && core.prepPlan.length > 0) return no;
    return { ok: true, segment: "talk" };
  }
  if (
    (core.segment === "talk" || core.segment === "more_talk") &&
    pos.firstQuestionDue
  )
    return { ok: true, segment: core.segment };
  return no;
}

/** 토막 넘김의 방식별 결정(기존 방식은 lessonAdvanceOf 그대로, 새 엔진의 대화로 넘김은 lessonAdvanceLeadOf, 이야기 방식은 lessonAdvanceChatOf). */
export type LessonAdvanceChoice =
  | { mode: "app"; decision: LessonAdvance }
  | { mode: "claude"; decision: LessonAdvanceLead }
  | { mode: "chat"; decision: LessonAdvanceChat };

/**
 * 토막 넘김 방식 고르기(묶음 S2 고침 1): 새 엔진 세션(isLeadSession)의 '대화로 넘김'만 새 엔진 몫이다. 짧은 준비로 넘김은 두 방식 모두
 * 지금 길이다(spec 설계 3 '짧은 준비 · 정리 토막 지금 길 그대로'). 이야기 방식 세션(isChatSession)의 대화로 넘김은 이야기 방식 몫이다(이야기 방식
 * 묶음 S2 — 짧은 준비로 넘김은 세 방식 모두 지금 길).
 */
export function lessonAdvanceChoiceOf(
  session: Pick<TalkLessonState, "start" | "level">,
  core: LessonCore,
  to: "prep" | "talk",
): LessonAdvanceChoice {
  if (to === "talk" && isChatSession(session))
    return { mode: "chat", decision: lessonAdvanceChatOf(core) };
  return to === "talk" && isLeadSession(session)
    ? { mode: "claude", decision: lessonAdvanceLeadOf(core) }
    : { mode: "app", decision: lessonAdvanceOf(core, to) };
}

/** 따라 말하기 한 차례 입력(짧은 준비 · 정리 · 한 번 더). 바닥선 듣기 활동(talk-floor)은 둘째 묶음 16 이다. */
export type LessonFollowInput = {
  segment: "prep" | "wrap_up" | "again";
  index: number;
  target: string;
  heard: readonly string[];
  failures: number;
  skipped?: (typeof TALK_FOLLOW_SKIPS)[number];
  clientListen?: ClientListen;
};

/**
 * 따라 말하기 한 차례의 시도 · 활동 번호 · 만남(3.3 짧은 준비 '만남'): 짧은 준비는 그 자리 쪽지의 index 번째 낱말을 talk-prep(자리 · 낱말)으로,
 * 활동 번호는 lessonFollowAlongNo(짧은 준비 범위 max(오늘 쓸 말 수, talk.prep_words.<구간>) — 묶음 7 fix 1). 인식 글이 있으면(따라 말함)
 * 그 낱말이 '만났다'이고, 건너뛴 낱말은 시도만 남는다. 정리 · 한 번 더는 정리 토막에서만. 받지 않으면 null.
 */
export function lessonFollowOf(
  core: LessonCore,
  follow: LessonFollowInput,
  wrapUp: number,
): { activityNo: number; input: TalkAttemptInput; met: string[] } | null {
  const spoken = {
    target: follow.target,
    heard: [...follow.heard],
    failures: follow.failures,
    ...(follow.skipped ? { skipped: follow.skipped } : {}),
    ...(follow.clientListen ? { clientListen: follow.clientListen } : {}),
  };
  const head = { v: 1 as const, step: "final" as const };
  const counts = {
    todayWords: core.todayWordCount,
    prepWords: core.settings.prepWords,
    wrapUp,
  };
  const numberOf = (
    at: Parameters<typeof lessonFollowAlongNo>[0],
  ): number | null => {
    try {
      return lessonFollowAlongNo(at, counts);
    } catch {
      return null;
    }
  };
  if (follow.segment === "prep") {
    const place = prepPlaceOf(core, lessonPositionOf(core));
    if (!place) return null;
    const word = prepWordsAt(core, place)[follow.index];
    const activityNo = numberOf({ segment: "prep", index: follow.index });
    if (word === undefined || activityNo === null) return null;
    return {
      activityNo,
      input: {
        ...head,
        kind: "talk-prep",
        ...spoken,
        index: follow.index,
        word,
        place,
      },
      met: follow.heard.some((t) => t.trim() !== "") ? [word] : [],
    };
  }
  if (core.segment !== "wrap_up") return null;
  const activityNo = numberOf({
    segment: follow.segment,
    index: follow.index,
  });
  if (activityNo === null) return null;
  return {
    activityNo,
    input:
      follow.segment === "again"
        ? { ...head, kind: "talk-again", ...spoken }
        : { ...head, kind: "talk-wrapup", ...spoken, index: follow.index },
    met: [],
  };
}

/** 영어로 말한 문장 수(C41 · AC-12h): 따라 말하기 한 차례에서 인식 글이 있는 발화마다 하나. */
export function followSentenceDelta(
  segment: LessonFollowInput["segment"],
  heard: readonly string[],
): number {
  return heard.reduce(
    (sum, text) =>
      sum +
      talkEnglishSentenceDelta(segment === "again" ? "again" : "follow", text),
    0,
  );
}

export type LessonMore =
  | {
      ok: true;
      segment: LessonSegment;
      /** 붙이는 카드 자리 행의 move(AI 호출 · 턴 셈 없음). */
      move: TalkMove;
      line: { en: string; ko?: string };
      /** 이 고르기로 참여 완료가 된다(마무리 물음에 답함 — 세션마다 한 번). */
      complete: boolean;
    }
  | { ok: false };

/**
 * '더 이야기하기'(정한 것 11): 고르기 차례(마무리 물음 · 마무리 제안)에서만. 앱이 더 이야기할 거리 하나를 카드 자리로 붙인다 — 다시 쓰기가
 * 남은 낱말을 노리는 것(카드 차례) → 가장 오래전에 쓴 것(같은 질문 상한 안) → 가장 오래전에 쓴 것. 마무리 물음이면 더 이야기하기 토막이고
 * 그 답으로 참여 완료(02-2:294), 마무리 제안이면 토막 그대로 대화를 잇는다(02-2:295, 참여 완료 아님).
 */
export function lessonMoreOf(core: LessonCore): LessonMore {
  const no = { ok: false } as const;
  if (core.segment === "wrap_up" || core.orphan) return no;
  const pos = lessonPositionOf(core);
  if (pos.choice === null || pos.lastRow !== "teacher") return no;
  const chances = talkChancesOf({
    card: core.card,
    newWords: core.newWords,
    turns: core.turns,
    carry: core.carry ?? { goals: [], words: [] },
    missionsDone: 0,
    settings: core.settings,
    prepWords: core.prepWords,
  });
  const guard = {
    blocked: [],
    asked: pos.askedQuestions,
    max: core.settings.sameQuestionMax,
  };
  const ref =
    slotChanceOf({
      card: core.card,
      chances: { required: [], reuse: chances.reuse },
      ...guard,
    }) ??
    oldestMoreOf({ card: core.card, turns: core.turns, ...guard }) ??
    oldestMoreOf({ card: core.card, turns: core.turns, blocked: [] });
  const item = ref ? cardItemOf(core.card, ref) : undefined;
  if (!ref || !item) return no;
  const closing = pos.choice === "closing";
  return {
    ok: true,
    segment: closing ? "more_talk" : core.segment,
    move: talkMoveOf({
      kind: "card_slot",
      item: ref,
      words: item.targets,
      goals: item.goals,
      streak: pos.streak,
    }),
    line: {
      en: item.en,
      ...(core.spec.koMeaning && item.ko ? { ko: item.ko } : {}),
    },
    complete: closing && core.status === "in_progress",
  };
}

/** '더 이야기하기' 새 엔진 몫: 붙일 카드 행이 없고 토막과 참여 완료만 정한다(다음 선생님 말은 새 엔진의 차례가 쓴다). */
export type LessonMoreLead =
  | {
      ok: true;
      segment: LessonSegment;
      /** 이 고르기로 참여 완료가 된다(lessonMoreOf 의 complete 와 같은 뜻). */
      complete: boolean;
    }
  | { ok: false };

/**
 * '더 이야기하기' 새 엔진 몫(spec '회화 Claude 주도' 설계 3 더 이야기하기 · AC-3, 묶음 S2): 카드의 더 이야기할 거리를 고르지 않는다. 받는
 * 조건(고를 차례 · 정리 토막 아님 · 끊긴 아이 행 없음)과 토막 · 참여 완료는 lessonMoreOf 와 같은 뜻이다 — 마무리 물음이면 더 이야기하기 토막과
 * 참여 완료(02-2:294), 마무리 제안이면 토막 그대로(02-2:295). 카드 거리가 바닥나도 받는다(다음 말은 새 엔진이 쓴다).
 */
export function lessonMoreLeadOf(core: LessonCore): LessonMoreLead {
  const no = { ok: false } as const;
  if (core.segment === "wrap_up" || core.orphan) return no;
  const pos = lessonPositionOf(core);
  if (pos.choice === null || pos.lastRow !== "teacher") return no;
  const closing = pos.choice === "closing";
  return {
    ok: true,
    segment: closing ? "more_talk" : core.segment,
    complete: closing && core.status === "in_progress",
  };
}

/** '더 이야기하기'의 방식별 결정(기존 방식은 lessonMoreOf 그대로, 새 엔진은 lessonMoreLeadOf). */
export type LessonMoreChoice =
  | { mode: "app"; decision: LessonMore }
  | { mode: "claude" | "chat"; decision: LessonMoreLead };

/**
 * '더 이야기하기' 방식 고르기(묶음 S2): 새 엔진 세션인가는 isLeadSession(처음 스냅숏의 값 · 1~3단계, 고침 1 검토 I-3)이다.
 * core.settings.leadMode 는 지금 설정 값이라 새 수업의 스냅숏을 쓸 때만 쓰고 여기서는 읽지 않는다(진행 중인 수업은 설정이 바뀌어도 처음
 * 값으로 끝난다 — 묶음 M 검토 M-3). 이야기 방식 세션(isChatSession)도 새 엔진과 같은 몫이다: 카드 거리 행 없이 토막 · 참여 완료만 처리하고
 * 신호 more 로 이야기 방식의 차례를 부른다(이야기 방식 spec 설계 10 '더 이야기하기', 묶음 S2).
 */
export function lessonMoreChoiceOf(
  session: Pick<TalkLessonState, "start" | "level">,
  core: LessonCore,
): LessonMoreChoice {
  if (isChatSession(session))
    return { mode: "chat", decision: lessonMoreLeadOf(core) };
  return isLeadSession(session)
    ? { mode: "claude", decision: lessonMoreLeadOf(core) }
    : { mode: "app", decision: lessonMoreOf(core) };
}

export type LessonStop =
  | { kind: "needs_confirm" }
  | {
      kind: "end";
      end: TalkEnd;
      /** 이 '그만하기'로 참여 완료가 된다(아직 진행 중인 세션). */
      complete: boolean;
    };

/**
 * '그만하기'(정한 것 12, 3.3 끝난 길 표): 확인 조건은 참여가 거의 없음(talkNearlySilent)뿐이다. 마무리 물음의 두 버튼은 마무리 물음에 답함,
 * 마무리 제안의 두 버튼은 suggestion, 구석 단추는 stop(참여 완료 · 별 1 · 친한 정도). 참여가 거의 없으면 확인을 물고, 확인하면 중단
 * (stop_confirmed — 별 · 친한 정도 없음).
 */
export function lessonStopOf(core: LessonCore, confirmed: boolean): LessonStop {
  const pos = lessonPositionOf(core);
  let end = talkStopOf({
    turns: core.turns,
    closingAnswered: pos.closingAnswered || pos.choice === "closing",
    suggestion: pos.choice === "suggestion",
  });
  if (end.outcome === "confirm") {
    if (!confirmed) return { kind: "needs_confirm" };
    end = talkEndOf({ path: "stop_confirmed" });
  }
  return {
    kind: "end",
    end,
    complete: end.outcome === "completed" && core.status === "in_progress",
  };
}

// ── 짧은 준비 쪽지의 들려줄 말(다지기 · 보강 — 회화 3단계 브리프 설계 검토 '구현하며 확인할 것' 2) ──

/**
 * 들려줄 말 앱 규칙(브리프 seed/prompts/talk-3.md 5절 '(제안)' 꼴, 컨트롤러 잠정 결정 11-05 — 첫 프리뷰에서 요청자 확인): 동사 'I + 낱말.',
 * 셀 수 있는 명사 'The + 낱말.', 셀 수 없는 명사는 낱말만('Air.'). vocab 에 셀 수 있음 칸이 없어, 명사만인 낱말에 복수형(forms)이 있으면 셀 수
 * 있다고 보고, 동사를 겸한 명사(rain · snow — forms 가 동사 꼴)와 꼴이 없는 명사는 낱말만으로 둔다. 첫 품사로 가른다. 그 밖의 품사는 null.
 */
export function prepModelLineOf({
  word,
  partsOfSpeech,
  forms,
}: {
  word: string;
  partsOfSpeech: readonly string[];
  forms: readonly string[];
}): string | null {
  const first = partsOfSpeech[0];
  if (first === "verb") return `I ${word}.`;
  if (first !== "noun") return null;
  const countable = forms.length > 0 && !partsOfSpeech.includes("verb");
  return countable
    ? `The ${word}.`
    : `${word.charAt(0).toUpperCase()}${word.slice(1)}.`;
}

/** 짧은 준비 쪽지 낱말 하나(쪽지 글 규칙 — 1단계 그림 · 뜻 · 소리, 2~3단계 낱말 글, 4단계부터 예문 글 — 은 화면 묶음 11 이 고른다). */
export type PrepWordView = {
  word: string;
  meaningKo: string;
  example: string;
  /** 선생님이 들려주고 아이가 한 번 따라 말하는 말(따라 말하기 목표 글). */
  modelLine: string;
  imageKey?: string;
  /** 들려줄 말 출처: 카드 오늘 쓸 말 · 같은 단원 배정 카드 · 품사 규칙 · 낱말만. */
  source: "card" | "unit_card" | "rule" | "word";
};

export type PrepVocabEntry = {
  meaning: string;
  example: string | null;
  partsOfSpeech: readonly string[];
  forms: readonly string[];
  imageKey: string | null;
};

/**
 * 쪽지 낱말마다 뜻 · 예문 · 들려줄 말: (0) 이 카드 오늘 쓸 말 → (1) 같은 단원의 적재된 배정 카드 오늘 쓸 말(그 들려줄 말) → (2) 품사 규칙
 * (prepModelLineOf, 뜻 · 예문 · 그림은 vocab) → (3) 낱말만 읽는다.
 */
export function prepNoteOf(
  words: readonly string[],
  sources: {
    card: readonly TalkTodayWord[];
    unitCards: readonly (readonly TalkTodayWord[])[];
    vocab: ReadonlyMap<string, PrepVocabEntry>;
  },
): PrepWordView[] {
  const fromCard = (
    w: TalkTodayWord,
    source: "card" | "unit_card",
  ): PrepWordView => ({
    word: w.word,
    meaningKo: w.meaningKo,
    example: w.example,
    modelLine: w.modelLine,
    ...(w.imageKey ? { imageKey: w.imageKey } : {}),
    source,
  });
  return words.map((word) => {
    const own = sources.card.find((w) => w.word === word);
    if (own) return fromCard(own, "card");
    for (const card of sources.unitCards) {
      const hit = card.find((w) => w.word === word);
      if (hit) return fromCard(hit, "unit_card");
    }
    const v = sources.vocab.get(word);
    const base = {
      word,
      meaningKo: v?.meaning ?? "",
      example: v?.example ?? "",
      ...(v?.imageKey ? { imageKey: v.imageKey } : {}),
    };
    const rule = v
      ? prepModelLineOf({
          word,
          partsOfSpeech: v.partsOfSpeech,
          forms: v.forms,
        })
      : null;
    return rule
      ? { ...base, modelLine: rule, source: "rule" as const }
      : { ...base, modelLine: word, source: "word" as const };
  });
}

const FormsSchema = z.array(z.string());

/** 쪽지 낱말의 출처 자료를 읽어 prepNoteOf 로 넘긴다(같은 단원 배정 카드는 세션 시작 개정 이하, 새 개정 먼저). */
async function prepNoteFor(
  db: DbOrTx,
  state: TalkLessonState,
  words: readonly string[],
): Promise<PrepWordView[]> {
  if (words.length === 0) return [];
  const own = new Set(state.card.todayWords.map((w) => w.word));
  const missing = words.filter((w) => !own.has(w));
  let unitCards: TalkTodayWord[][] = [];
  const entries = new Map<string, PrepVocabEntry>();
  if (missing.length > 0) {
    const rows = await db
      .select({ content: lessons.content })
      .from(lessons)
      .where(
        and(
          eq(lessons.area, "talk"),
          eq(lessons.level, state.level),
          eq(lessons.unit, state.unit),
          eq(lessons.kind, "assigned"),
          lte(
            lessons.revision,
            state.session.seedRevision ?? state.lessonRow.revision,
          ),
        ),
      )
      .orderBy(
        desc(lessons.revision),
        desc(lessons.correction),
        lessons.lessonNo,
      );
    unitCards = rows.flatMap((r) => {
      const parsed = TalkLessonSchema.safeParse(r.content);
      return parsed.success ? [parsed.data.card.todayWords] : [];
    });
    const vocabRows = await db
      .select({
        word: vocab.word,
        meaning: vocab.meaning,
        example: vocab.example,
        partsOfSpeech: vocab.partsOfSpeech,
        forms: vocab.forms,
        imageKey: vocab.imageKey,
      })
      .from(vocab)
      .where(inArray(vocab.word, missing));
    for (const r of vocabRows) {
      const forms = FormsSchema.safeParse(r.forms);
      entries.set(r.word, {
        meaning: r.meaning,
        example: r.example,
        partsOfSpeech: r.partsOfSpeech,
        forms: forms.success ? forms.data : [],
        imageKey: r.imageKey,
      });
    }
  }
  return prepNoteOf(words, {
    card: state.card.todayWords,
    unitCards,
    vocab: entries,
  });
}

// ── 대화 기록 자료(묶음 10 talkLogOf 의 재료 — 정본 03 4절 '대화 기록', T2) ──

/** 선생님 행의 화면 글 한 줄: AI 글(검사를 지난 tori_en, 뜻은 tori_ko) · 앱이 붙인 줄(카드 질문 · 받침 줄 · 마무리 물음 · 넘어가는 말). */
export type TalkLessonLogLine = { en: string; ko?: string; app: boolean };

export type TalkLessonLogRow =
  | {
      speaker: "teacher";
      turnNo: number;
      segment: LessonSegment;
      kind: TalkMoveKind | null;
      lines: TalkLessonLogLine[];
    }
  | {
      speaker: "child";
      turnNo: number;
      segment: LessonSegment;
      /** 인식 글(말) — '잘 모르겠어요' · 들리지 않음은 null. */
      text: string | null;
      input: TalkInputMode;
      /** 들리지 않음 차례(회색 '못 들었어요'). */
      nospeech: boolean;
      stuck: boolean;
    };

/**
 * 'Now let's talk.'(대화 중 연 짧은 준비 끝의 앱 대사, 3.3 (나))의 한국어 뜻 — 1~4단계 화면 글 아래에 붙인다(정본 03 4절 '대화 기록').
 * 정본 밖 문구다(컨트롤러 결정 plan 보정 11-05 (4), 잠정 — 첫 프리뷰에서 요청자 확인).
 */
export const NOW_LETS_TALK_KO = "이제 이야기해 보자!";

/** 앱이 붙인 카드 줄의 뜻(카드 인사 질문 · 선생님 첫 말 · 필수 질문 · 더 이야기할 거리 · 쉬운 질문 · 마무리 물음 · 넘어가는 말). */
function cardLineKoOf(
  card: Pick<TalkLessonCard, "greeting" | "required" | "more">,
  en: string,
): string | undefined {
  const g = card.greeting;
  if ("questions" in g) {
    const q = g.questions.find((x) => x.question.en === en);
    if (q) return q.question.ko;
  } else if (g.firstLine.en === en) return g.firstLine.ko;
  for (const item of [...card.required, ...card.more]) {
    if (item.en === en) return item.ko;
    if (item.easyQuestion.en === en) return item.easyQuestion.ko;
  }
  if (en === MORE_PROMPT.en) return MORE_PROMPT.ko;
  if (en === NOW_LETS_TALK) return NOW_LETS_TALK_KO;
  // 장면 문장을 뺀 카드 줄(겹침 없애기 — lesson-turn shownAttachOf · core cardLineWithoutSaidOf)은 같은 자리의 뜻 문장을 돌려준다
  for (const item of [...card.required, ...card.more]) {
    const ko = cardLineTailKoOf(item, en);
    if (ko !== undefined) return ko;
  }
  return undefined;
}

function teacherLinesOf(
  row: Pick<TalkTurnRow, "text" | "toriKo">,
  ctx: {
    card: Pick<TalkLessonCard, "greeting" | "required" | "more">;
    koMeaning: boolean;
  },
): TalkLessonLogLine[] {
  const { aiPart, appended } = toriLinesOf(row.text);
  const out: TalkLessonLogLine[] = [];
  if (aiPart.trim() !== "")
    out.push({
      en: aiPart,
      ...(ctx.koMeaning && row.toriKo ? { ko: row.toriKo } : {}),
      app: false,
    });
  for (const en of appended) {
    const ko = ctx.koMeaning ? cardLineKoOf(ctx.card, en) : undefined;
    out.push({ en, ...(ko ? { ko } : {}), app: true });
  }
  return out;
}

/**
 * 지난 선생님 차례의 화면 글: 선생님 말에 소리 줄(따라 할 말 · 받침의 답 · 고르기 물음)을 읽은 자리에 넣고 선택지 둘을 그 아래 한 줄씩 둔다 — 살아
 * 있는 턴의 기록 줄(core log liveTeacherEntryOf)과 같은 꼴이다(13절 C272). 소리 줄이 없는 행은 화면 글 줄 그대로다.
 */
function teacherLogLinesOf(
  row: Pick<TalkTurnRow, "text" | "toriKo" | "move">,
  ctx: Parameters<typeof teacherLinesOf>[1],
): TalkLessonLogLine[] {
  const move = readTalkMove(row.move);
  const lines = teacherLinesOf(row, ctx);
  const sound = move?.sound;
  if (!sound) return lines;
  const own = lowBandLogTextOf(
    toriLinesOf(row.text).aiPart,
    sound,
    move.chat?.soundAt ?? move.lead?.soundAt,
  );
  return [
    ...(own === ""
      ? []
      : [
          {
            en: own,
            ...(ctx.koMeaning && row.toriKo ? { ko: row.toriKo } : {}),
            app: false,
          },
        ]),
    ...(sound.choices ?? []).map((en) => ({ en, app: false })),
    ...lines.filter((l) => l.app),
  ];
}

/**
 * 대화 기록 자료(정본 03 4절 '대화 기록', FR-7): 선생님 행은 화면 글 줄과 뜻(1~4단계), 아이 행은 인식 글 · 입력 방식 · 들리지 않음 · 막힘.
 * 선생님 행 text 에 없는 1~3단계 소리 줄(move.sound)도 읽은 자리의 글로 넣는다(teacherLogLinesOf — 13절 C272). 힌트 글 · 맞장구는
 * talk_turns 에 없다. 무엇을 그릴지(잘 모르겠어요 · 못 들었어요 글)는 묶음 10 의 talkLogOf 가 고른다.
 * 이야기 방식의 조용함 행(input_mode quiet — 아이의 답이 아님)은 기록에 넣지 않는다(chatFlowRowsOf, 묶음 S2): 그 차례 뒤에는 선생님 말풍선이 잇달아
 * 쌓인다. 기존 두 방식에는 그 행이 없어 이 거름이 아무것도 바꾸지 않는다.
 */
export function lessonLogOf(
  rows: readonly TalkTurnRow[],
  ctx: {
    card: Pick<TalkLessonCard, "greeting" | "required" | "more">;
    koMeaning: boolean;
  },
): TalkLessonLogRow[] {
  return chatFlowRowsOf(rows).map((row) => {
    if (row.speaker === "child") {
      const lite = lessonTurnOf(row);
      return {
        speaker: "child",
        turnNo: row.turnNo,
        segment: talkSegmentOf(row.segment),
        text: row.text,
        input: childInputModeOf(row.inputMode),
        nospeech: lite.speaker === "child" && lite.nospeech,
        stuck: lite.speaker === "child" && lite.stuck,
      };
    }
    return {
      speaker: "teacher",
      turnNo: row.turnNo,
      segment: talkSegmentOf(row.segment),
      kind: readTalkMove(row.move)?.kind ?? null,
      lines: teacherLogLinesOf(row, ctx),
    };
  });
}

// ── 상태 읽기 · 행 쓰기 ─────────────────────────────────────────────

/** 새 꼴 카드 세션 상태(옛 꼴 카드 · 남의 세션 · 회화 아님이면 undefined). */
async function lessonStateFor(
  db: DbOrTx,
  args: { sessionId: string; profileId: string; lock?: boolean; at: Date },
): Promise<TalkLessonState | undefined> {
  const any = await readTalkAnyState(db, args);
  return any?.kind === "new" ? any.state : undefined;
}

/**
 * 옛 꼴 카드(C189 앞) 세션을 닫는 꼴(순수 — 회화 plan 정한 것 2): 진행이면 중단(이어 하기 시간이 지난 세션과 같은 길, 8절 — 끝맺음 기록 까닭
 * aborted), 완료이고 열린 대화(목표 턴 뒤 '더 이야기하기')면 정리로만 닫는다(까닭 idle). 둘 다 끝맺음은 부르지 않는다(건너뜀).
 */
export function oldTalkCloseOf(status: TalkLessonState["session"]["status"]): {
  aborted: boolean;
  reason: "aborted" | "idle";
} {
  return status === "in_progress"
    ? { aborted: true, reason: "aborted" }
    : { aborted: false, reason: "idle" };
}

/**
 * 열린 옛 꼴 카드 세션을 끝맺음 없이 닫는다(정한 것 2 — 1단계 회화는 둘째 프리뷰까지 닫힘, 위험 14): 정리 토막으로 닫고, 진행이었으면 중단 ·
 * 학습일 · 이음매 aborted. 끝맺음 기록은 건너뜀(보낸 메시지 지움 — 홈 진입 정리가 다시 보지 않는다).
 */
async function closeOldTalkSession(
  tx: Tx,
  session: Extract<TalkAnyState, { kind: "old" }>["session"],
  { profileId, at }: { profileId: string; at: Date },
): Promise<void> {
  const close = oldTalkCloseOf(session.status);
  const day = close.aborted
    ? await getSettings(
        {
          "app.timezone": appTimezoneSchema,
          "app.day_start_hour": appDayStartHourSchema,
        },
        { db: tx, profileId },
      )
    : null;
  await tx
    .update(sessions)
    .set({
      talkSegment: "wrap_up",
      ...(day
        ? {
            status: "aborted" as const,
            learningDay: learningDayOf(
              at,
              day["app.timezone"],
              day["app.day_start_hour"],
            ),
          }
        : {}),
    })
    .where(eq(sessions.id, session.id));
  const inserted = await closeWithoutClosing(tx, {
    sessionId: session.id,
    at,
    reason: close.reason,
  });
  if (close.aborted && inserted)
    await onTalkSessionEnded(tx, {
      sessionId: session.id,
      profileId,
      ended: "aborted",
    });
}

function nextTurnNoOf(state: Pick<TalkLessonState, "rows">): number {
  return state.rows.reduce((max, r) => Math.max(max, r.turnNo), 0) + 1;
}

/**
 * 앱이 만드는 선생님 행(첫 인사 · 대화 첫 질문 · '더 이야기하기' 카드 자리 — AI 없음): text 는 화면 글 줄(첫 줄 AI 글은 비움, 그 뒤 붙인 줄,
 * 소리 줄은 빼고 move.sound — 정한 것 5), 다시 쓸 선생님 차례는 붙인 줄 전부를 화면 차례대로(6.1, talkLessonRewriteOf), move 는 계획대로.
 */
async function insertTeacherRow(
  tx: Tx,
  {
    sessionId,
    turnNo,
    segment,
    attach,
    move,
    at,
  }: {
    sessionId: string;
    turnNo: number;
    segment: LessonSegment;
    attach: readonly TeacherAttachLine[];
    move: TalkMove;
    at: Date;
  },
): Promise<void> {
  const screen = attach.filter((l) => l.kind !== "sound").map((l) => l.en);
  await tx.insert(talkTurns).values({
    sessionId,
    turnNo,
    segment,
    speaker: "tori",
    text: toriTextOf("", screen),
    toriRewrite: talkLessonRewriteOf({
      sentSentences: [],
      appended: attach.map((l) => l.en),
    }),
    move,
    recordedAt: at,
  });
}

/** 앱이 붙인 질문의 단원 단어를 만남으로(C2 '이 대화에서 이미 물은 것'). */
async function writeAskedMet(
  tx: Tx,
  state: TalkLessonState,
  attach: readonly TeacherAttachLine[],
): Promise<void> {
  await writeSay(tx, {
    profileId: state.profileId,
    met: attach.flatMap((l) =>
      l.kind === "question"
        ? metWordsIn(l.en, {
            unitWords: state.lesson.unitWords,
            lemmaOf: state.lemmaOf,
          })
        : [],
    ),
    said: [],
    day: state.learningDay,
    knownDays: snapshotNumber(state, "talk.known_days"),
  });
}

/** 그 수업이 노리는 단원 단어(필수 질문 → 더 이야기할 거리의 노리는 단어, 없으면 수업 단원 단어) — 다지기 · 보강 짧은 준비 후보. */
function lessonTargetWordsOf(state: TalkLessonState): string[] {
  const targets = [
    ...new Set([
      ...state.card.required.flatMap((i) => i.targets),
      ...state.card.more.flatMap((i) => i.targets),
    ]),
  ];
  return targets.length > 0 ? targets : [...state.lesson.unitWords];
}

// 처음 스냅숏 방식 판단(chatUnitMaterialOf · lessonStartModeOf)은 DB 없는 순수 함수라 core chat-start.ts 에 있다(13절 C243 보완 10 (1) — 대본 도구가
// 같은 함수를 부른다). 서버 쪽 이름 그대로 다시 내보낸다
export {
  chatUnitMaterialOf,
  lessonStartModeOf,
} from "@/core/conversation/chat-start";

/**
 * 새 갈래 처음 열기(한 트랜잭션 — 세션 행 FOR UPDATE): 처음 스냅숏(talk-start — 만난 단원 단어 · 짧은 준비 계획 · 이월 · 선생님 키)과
 * 첫 선생님 행(카드 인사 질문 · 4단계부터 선생님 첫 말, kind first_question — AI 없음). 짧은 준비 계획은 talk.prep_mode.<구간> 이 always 일 때
 * 카드 짧은 준비 낱말(다지기 · 보강은 이월 단어를 앞세워 아직 '안다'가 아닌 노리는 단어 talk.prep_words.<구간> 개, C33)이고 when_needed 면
 * 비운다((가) 앞 수업 바닥선은 둘째 묶음 16, (나)는 대화 중 move.prep). 이월은 둘째 묶음 18 이 채운다(지금은 빈 목록). 넣었으면 참.
 * 이야기 방식 수업(스냅숏 chat — lessonStartModeOf)은 카드 인사 행을 넣지 않는다: 할 일이 토막 넘김이고, 토막 넘김이 수업 첫 말 신호를 돌려준다
 * (spec 설계 5, 묶음 S2 — lessonStepOf · lessonAdvanceChatOf).
 */
async function ensureLessonStarted(
  tx: Tx,
  state: TalkLessonState,
  at: Date,
  leadText?: LeadTextOf,
): Promise<boolean> {
  let changed = false;
  let chat = isChatSession(state);
  if (!state.start) {
    const unitWords = state.lesson.unitWords;
    const metBefore = await metSayOf(tx, {
      profileId: state.profileId,
      words: unitWords,
    });
    const carry = { goals: [] as string[], words: [] as string[] };
    const targets = lessonTargetWordsOf(state);
    const known = [
      ...(await knownSayOf(tx, {
        profileId: state.profileId,
        words: [...new Set([...carry.words, ...targets])],
      })),
    ];
    const mode = lessonStartModeOf({
      mode: state.settings.leadMode,
      level: state.level,
      unit: state.unit,
      teacher: state.teacher,
      leadText,
    });
    chat = mode === "chat";
    // 이야기 방식 수업은 짧은 준비를 열지 않는다(회화 수업 다듬기 13절 C258 · FR-1, plan 묶음 B2 접점 다 — 상태 읽기 · 대본 도구와 같은 함수):
    // 새 수업은 인사 토막이라 계획이 빈 목록이다. 기존 방식은 그대로다
    const prepPlan = chatPrepPlanOf({
      chat,
      segment: "greeting",
      prepPlan:
        state.settings.prepMode === "always"
          ? startPrepWordsOf({
              card: state.card,
              carryWords: carry.words,
              unitWords: targets,
              known,
              count: state.settings.prepWords,
            })
          : [],
    });
    const input: TalkAttemptInput = {
      v: 1,
      kind: "talk-start",
      step: "final",
      // 옛 필수 칸(판 1 더하기만 — 묶음 7 '다르게 한 것' 2): 새 흐름은 빈 목록
      shownWords: [],
      metBefore,
      practiceOrder: [],
      ...(state.teacher ? { teacherKey: state.teacher.key } : {}),
      prepWords: prepPlan,
      carry,
      // 회화 방식(talk.lead_mode, 회화 Claude 주도 묶음 M): 처음 열 때 읽은 설정 값을 claude 일 때만 적고(app 이면 칸 없음 — 이 묶음 전 꼴과 같음)
      // 그 세션은 끝까지 이 값을 쓴다(leadModeOf). claude 는 1~3단계이고 그 단원의 안내문 글이 있을 때만 적는다(13절 C241 보완 — leadStartModeOf).
      // chat 은 조건 넷이 설 때만 적는다(이야기 방식 묶음 S2 — lessonStartModeOf)
      ...leadModeStartField(mode),
    };
    if (!parseTalkAttemptInput(input))
      throw new Error("새 흐름 처음 스냅숏 꼴이 틀렸다");
    await tx
      .insert(attempts)
      .values({
        sessionId: state.session.id,
        clientAttemptId: talkStartAttemptId(state.session.id),
        activityNo: TALK_START_ACTIVITY_NO,
        input,
        attemptedAt: at,
        status: "done",
      })
      .onConflictDoNothing({ target: attempts.clientAttemptId });
    changed = true;
  }
  // 이야기 방식은 카드 인사 행을 넣지 않는다(수업 첫 말은 이야기 방식의 차례 — 토막 넘김의 신호 start)
  if (!chat && !state.rows.some((r) => r.speaker === "tori")) {
    const plan = nextTeacherTurnOf(
      lessonArgsOf(lessonCoreOf(state), { turns: [] }),
    );
    if (plan.kind !== "none") {
      await insertTeacherRow(tx, {
        sessionId: state.session.id,
        turnNo: 1,
        segment: "greeting",
        attach: plan.attach,
        move: teacherMoveOf(plan),
        at,
      });
      changed = true;
    }
  }
  return changed;
}

// ── 화면 자료 ────────────────────────────────────────────────────

export type TalkLessonViewSettings = {
  speech: SpeechSettings;
  talkSpeech: TalkSpeechSettings;
  /** 버리는 듣기(speech.discard_* 여섯, iPad 버리는 듣기 spec 설계 4) — 회화 틀이 기기에 켜질 때 층을 만든다. */
  discard: DiscardSettings;
  /** speech.max_retries */
  maxRetries: number;
  /** speech.silent_items_max(막힘 화면, C22). */
  silentItemsMax: number;
  ui: {
    waitHintSeconds: [number, number];
    matchPhraseLevels: [number, number];
    autoNextSeconds: number;
  };
  talk: {
    confirmSeconds: number;
    hintReadMatch: number;
    dontknowMax: number;
    /** '다 했어요! 더 이야기하기 n / (이 값)'(위 띠, 마무리 물음 뒤). */
    moreRoundTurns: number;
    nospeechDontknowCount: number;
    /** talk.wait_line_seconds — 보낸 뒤 첫 문장이 이 안에 없으면 맞장구 한 줄(정본 03 4절). */
    waitLineSeconds: number;
  };
  /** ai.timeout_seconds.feedback */
  feedbackTimeoutSeconds: number;
  /** 수업 안 한국어 질문(talk.ko_ask_* · speech.lang_ko · speech.end_silence_seconds.ko_ask — 접점 라, 끔이면 on 거짓이고 단추가 없다). */
  koAsk: KoAskSettings;
};

const TALK_SPEECH_KEYS = [
  "speech.end_silence_seconds.talk.1-3",
  "speech.end_silence_seconds.talk.4-6",
  "speech.end_silence_seconds.talk.7-9",
  "speech.end_silence_seconds.talk.10-12",
  "speech.end_silence_seconds.talk_long",
  "talk.max_answer_seconds",
] as const;

/** 화면 설정(talk.wait_line_seconds 는 맞장구 고르기). */
async function lessonViewSettingsOf(
  db: DbOrTx,
  profileId: string,
): Promise<{
  view: TalkLessonViewSettings;
  friendship: { per: number; max: number };
  teacherSettings: TalkTeacherSettings;
}> {
  const positive = z.number().positive();
  const unit = z.number().min(0).max(1);
  const count = z.int().min(1);
  const values = await getSettings(
    {
      ...Object.fromEntries(
        [
          ...SPEECH_SETTING_KEYS,
          ...TALK_SPEECH_KEYS,
          ...DISCARD_SETTING_KEYS,
          ...KO_ASK_SETTING_KEYS,
        ].map((key) => [key, z.unknown()]),
      ),
      ...LISTEN_FIX_SCHEMAS,
      "speech.max_retries": count,
      "speech.silent_items_max": count,
      "ui.wait_hint_seconds": z.tuple([positive, positive]),
      "ui.match_phrase_levels": z.tuple([unit, unit]),
      "ui.auto_next_seconds": z.number().nonnegative(),
      "ai.timeout_seconds.feedback": positive,
      "talk.confirm_seconds": z.number().nonnegative(),
      "talk.hint_read_match": unit,
      "talk.dontknow_max": count,
      "talk.more_talk_round_turns": count,
      "talk.nospeech_dontknow_count": count,
      "talk.wait_line_seconds": positive,
      "talk.friendship_per_talk": count,
      "talk.friendship_max": count,
      "talk.teacher_render": z.enum(["3d", "portrait"]),
      "talk.teacher_load_timeout_seconds": positive,
      "talk.teacher_praise_seconds": positive,
    } as Record<string, z.ZodType>,
    { db, profileId },
  );
  const read = (key: string) => values[key];
  const num = (key: string) => values[key] as number;
  return {
    view: {
      speech: { ...speechSettingsFrom(read), ...listenFixFrom(read) },
      talkSpeech: talkSpeechSettingsFrom(read),
      discard: discardSettingsFrom(read),
      maxRetries: num("speech.max_retries"),
      silentItemsMax: num("speech.silent_items_max"),
      ui: {
        waitHintSeconds: values["ui.wait_hint_seconds"] as [number, number],
        matchPhraseLevels: values["ui.match_phrase_levels"] as [number, number],
        autoNextSeconds: num("ui.auto_next_seconds"),
      },
      talk: {
        confirmSeconds: num("talk.confirm_seconds"),
        hintReadMatch: num("talk.hint_read_match"),
        dontknowMax: num("talk.dontknow_max"),
        moreRoundTurns: num("talk.more_talk_round_turns"),
        nospeechDontknowCount: num("talk.nospeech_dontknow_count"),
        waitLineSeconds: num("talk.wait_line_seconds"),
      },
      feedbackTimeoutSeconds: num("ai.timeout_seconds.feedback"),
      koAsk: koAskSettingsFrom(read),
    },
    friendship: {
      per: num("talk.friendship_per_talk"),
      max: num("talk.friendship_max"),
    },
    teacherSettings: {
      render: values["talk.teacher_render"] as TalkTeacherSettings["render"],
      loadTimeoutSeconds: num("talk.teacher_load_timeout_seconds"),
      praiseSeconds: num("talk.teacher_praise_seconds"),
    },
  };
}

/** 친한 정도 규칙(참여 완료 — completeTalk). */
async function friendshipRulesOf(
  db: DbOrTx,
  profileId: string,
): Promise<{ per: number; max: number }> {
  const values = await getSettings(
    {
      "talk.friendship_per_talk": z.unknown(),
      "talk.friendship_max": z.unknown(),
    },
    { db, profileId },
  );
  return {
    per: positiveInt(values, "talk.friendship_per_talk"),
    max: positiveInt(values, "talk.friendship_max"),
  };
}

// ── 힌트 단(3.3 힌트 문단 · AC-15a · AC-15p, 검토 I-1 — plan 보정 11-05 (3)) ──

type LessonHintState = Pick<
  TalkLessonState,
  "spec" | "card" | "turns" | "liveRows" | "position"
>;

/**
 * 지금 질문 자리의 힌트 단 보기(옛 HintView 꼴: 종류 · 듣기 · 쓸 말). 단은 턴 길이 아이 행의 힌트 종류를 셀 때와 같은 함수(lesson-turn
 * lessonHintsAt — 카드 항목을 노린 자리는 그 카드 항목 힌트, 아니면 그 질문을 쓴 선생님 행 ai_question 의 AI 힌트)로 정한다. 1~3단계
 * 영어 단 글은 비운다(영어 문장을 미리 내려 주지 않는다 — 연 단만 revealTalkLessonHint 로 받는다).
 */
export function lessonHintViewsOf(state: LessonHintState): HintView[] {
  return hintViewsOf(
    lessonHintsAt(state, state.position.slot),
    isLowBand(state.spec),
  );
}

/** 지금 질문 자리 힌트 단 하나의 글(0부터). 없으면 null. */
export function lessonHintTextOf(
  state: LessonHintState,
  tier: number,
): string | null {
  return lessonHintsAt(state, state.position.slot)[tier]?.text ?? null;
}

/**
 * 이어 하기 자료의 힌트 단(TalkLessonCurrent.hints): 기존 두 방식은 지금 질문 자리의 단(lessonHintViewsOf), 이야기 방식은 빈 목록이다 — 카드 인사 질문 ·
 * 장면 질문과 열쇠가 같은 말이어도 카드 힌트를 끼우지 않는다(검토 rev-chat-p35 5절 · rev-chat-s2 M-5). 이야기 방식의 단은 힌트 받는 서버 액션이 낸다.
 */
export function lessonCurrentHintsOf(
  state: LessonHintState & Pick<TalkLessonState, "start" | "level">,
): HintView[] {
  return isChatSession(state) ? [] : lessonHintViewsOf(state);
}

/** 지금 선생님 차례(이어 할 때 다시 보이고 읽는 마지막 선생님 행 — AI 호출 없음, AC-15f). */
export type TalkLessonCurrent = {
  turnNo: number;
  kind: TalkMoveKind | null;
  lines: TalkLessonLogLine[];
  /** 1~3단계 소리 줄(화면이 글과 듣기 단추로 함께 보인다 — 13절 C272). */
  sound: NonNullable<TalkMove["sound"]> | null;
  /** 서버가 붙인 도움(move.app). */
  app: TalkMove["app"];
  /** 이 차례 질문의 카드 항목(쉬운 질문을 찾는 열쇠). */
  item: TalkMove["item"] | null;
  /** 지금 질문 자리의 힌트 단(1~3단계 영어 단 글은 비움 — 연 단은 revealTalkLessonHint). 없으면 '힌트' 단추가 없다. */
  hints: HintView[];
  /** 1~3단계 그림 턴(C32): 지금 질문 자리 카드 항목의 그림 키(단계 규격 turnImages 일 때만 — plan 보정 11-05 (13)). */
  imageKey?: string;
  /** 그 행에 저장한 한국어 설명(보인 때만 저장 — 이어 열어도 말풍선 아래에 다시 보인다, 묶음 11 검토 M-6). */
  explanation?: string;
  /**
   * 새 엔진 응답 행의 소리 줄(core leadRowSoundLinesOf — 고르기 물음 ask · 되묻는 차례의 kept 표지를 행에서 다시 만든 것, 실시간 길과 같은 줄 ·
   * 묶음 S5). 있으면 화면은 sound 대신 이 줄로 말풍선을 그린다. 지금 길 · 옛 행은 칸 없음.
   */
  leadSound?: LeadSoundLine[];
  /**
   * 이야기 방식 수업만(묶음 S2): 다시 들어왔을 때의 끝 줄 신호(조용함 기다림 · 힌트 단추 · 설명 기다림 · 인식 후보 수 — 턴 길의 끝 줄과 같은 판단
   * chatEndSignalOf). 이야기 방식의 힌트 단은 hints 가 아니라 힌트 받는 서버 액션의 응답이 정하므로 hints 는 빈 목록이다. 기존 두 방식은 칸 없음.
   */
  chat?: ChatEndSignal;
};

/**
 * 지금 선생님 차례(이어 하기 자료). 한국어 질문 길(ko-help.ts)도 이 함수로 선생님의 지금 말 전체와 소리 줄을 얻는다 — 세 방식 공통이고 물음이
 * 없는 차례에서도 글이 빈 값이 아니다(다시 맞춤 2026-11-17 · 이야기 방식 AC-27m).
 */
export function lessonCurrentOf(
  state: TalkLessonState,
  { aiResting }: { aiResting: boolean },
): TalkLessonCurrent | null {
  const row = state.liveRows.findLast((r) => r.speaker === "tori");
  if (!row) return null;
  const move = readTalkMove(row.move);
  const leadSound = leadRowSoundLinesOf({
    level: state.level,
    rows: state.liveRows,
    teacher: row,
  });
  const chat = isChatSession(state);
  return {
    turnNo: row.turnNo,
    kind: move?.kind ?? null,
    lines: teacherLinesOf(row, {
      card: state.card,
      koMeaning: state.spec.koMeaning,
    }),
    sound: move?.sound ?? null,
    app: move?.app ?? [],
    item: move ? { ...move.item } : null,
    hints: lessonCurrentHintsOf(state),
    ...imageKeyOf(
      lessonImageKeyOf(state, state.position.slot?.item ?? move?.item),
    ),
    ...(row.explanation ? { explanation: row.explanation } : {}),
    ...(leadSound === null ? {} : { leadSound }),
    ...(chat ? { chat: chatResumeSignalOf(state, aiResting) } : {}),
  };
}

/**
 * 화면 자료의 한국어 도움 목록(접점 라): 지금 열린 아이 차례가 읽는 턴 번호(core koHelpTurnNosOf — 살아 있는 행으로 고름)의 도움은 open 참.
 * 글로 보인 도움은 모든 단계에서 가르친 표현과 한국어 뜻을 늘 싣는다(C266). 1~3단계의 옛 행(소리로만 준 도움 — text_shown 거짓)만 open 이 거짓이면
 * 그 글을 내리지 않는다(T2 · plan 위험 8).
 */
export function lessonKoHelpsOf(
  state: Pick<TalkLessonState, "liveRows" | "spec">,
  rows: readonly TalkKoHelpRow[],
): (TalkKoHelpItem & { open: boolean })[] {
  return koHelpViewsOf(rows, {
    openTurnNos: koHelpTurnNosOf(state.liveRows.map(koHelpTurnRowOf)),
    lowBand: isLowBand(state.spec),
  });
}

const imageKeyOf = (imageKey: string | undefined) =>
  imageKey === undefined ? {} : { imageKey };

/** 짧은 준비 쪽지 자료: 자리 · 낱말(들려줄 말 출처 포함) · 이 자리에서 끝낸 차례. */
export type TalkLessonPrep = {
  place: TalkPrepPlace;
  words: PrepWordView[];
  done: number[];
};

async function prepViewOf(
  db: DbOrTx,
  state: TalkLessonState,
  place: TalkPrepPlace,
): Promise<TalkLessonPrep> {
  return {
    place,
    words: await prepNoteFor(
      db,
      state,
      prepWordsAt(lessonCoreOf(state), place),
    ),
    done: state.follows.prep
      .filter((p) => p.place === place)
      .map((p) => p.index),
  };
}

/** 쪽지를 보일 자리(아이 할 일이 준비이거나 준비로 넘길 차례면 그 자리). */
function prepPlaceToShow(step: TalkLessonStep): TalkPrepPlace | null {
  if (step.kind === "prep") return step.place;
  if (step.kind === "advance" && step.to === "prep") return "greeting";
  return null;
}

type LessonPositionView = Pick<
  TalkLessonPosition,
  | "phase"
  | "greetingDone"
  | "talkCount"
  | "moreCount"
  | "moreRound"
  | "moreInRound"
  | "choice"
  | "closingAsked"
  | "closingAnswered"
  | "prepPending"
  | "flashDontKnow"
  | "silentBlocked"
  | "lastCause"
  | "childTurns"
  | "stuckInSlot"
>;

/** 화면 자료의 위치 칸(stuckInSlot — 둘째 막힘부터 힌트 다 열기, plan 보정 11-05 (13)). */
export function positionViewOf(p: TalkLessonPosition): LessonPositionView {
  return {
    phase: p.phase,
    greetingDone: p.greetingDone,
    talkCount: p.talkCount,
    moreCount: p.moreCount,
    moreRound: p.moreRound,
    moreInRound: p.moreInRound,
    choice: p.choice,
    closingAsked: p.closingAsked,
    closingAnswered: p.closingAnswered,
    prepPending: p.prepPending,
    flashDontKnow: p.flashDontKnow,
    silentBlocked: p.silentBlocked,
    lastCause: p.lastCause,
    childTurns: p.childTurns,
    stuckInSlot: p.stuckInSlot,
  };
}

export type TalkLessonView = {
  sessionId: string;
  /** 자료 판(행 수 · 토막 · 끊긴 아이 행) — 쪽이 다시 읽으면 틀을 새로 그리는 열쇠. */
  version: string;
  level: number;
  unit: number;
  lessonNo: number;
  kind: string;
  retry: boolean;
  title: string;
  /** 선생님이 부르는 이름({NAME} 을 화면이 채운다). */
  englishName: string;
  card: { topic: string; todayTopicsKo: string[] };
  spec: { band: string; koMeaning: boolean };
  segment: LessonSegment;
  /** 아이가 지금 할 일. 선생님을 아직 고르지 않았으면(처음 스냅숏 전) choose_teacher. */
  step: TalkLessonStep | { kind: "choose_teacher" };
  /** 위 띠 · 고르기 · 반짝임 · 막힘 화면 재료(위 띠는 '말 주고받기 n' — 분모 없음, 참고 턴을 내리지 않는다). */
  position: LessonPositionView;
  /** 대화 기록(살아 있는 행, 정리 토막 전). 묶음 10 talkLogOf 가 고른다. */
  log: TalkLessonLogRow[];
  current: TalkLessonCurrent | null;
  /**
   * 이 수업의 한국어 도움(talk_ko_helps — 이어 하기 · 대화 기록에서 두 표를 합쳐 그린다, 접점 라). open 은 지금 열린 아이 차례가 읽는 도움인가(되묻는
   * 차례를 건너 이어받은 것 포함 [N-1])이다. 글로 보인 도움은 teachEn · teachKo 를 늘 싣고, 1~3단계의 옛 행(소리로만 준 도움)만 open 이 거짓이면 싣지 않는다(C266).
   */
  koHelps: (TalkKoHelpItem & { open: boolean })[];
  /** 선생님 말이 없는 마지막 아이 행 — 화면이 같은 시도 id 로 다시 보낸다(8절 · AC-15f). 들리지 않음 행이면 nospeech(묶음 11 재검토 N-3). */
  retryTurn: LessonRetryTurn | null;
  /**
   * 이야기 방식만(묶음 S2): 선생님 말이 없는 마지막 아이 행이 조용함 행이면 quiet — 화면은 retryTurn(이때 null) 대신 조용함 입구 요청을 다시
   * 보낸다(lessonRetryLeadOf). 그 밖은 null.
   */
  retryLead: "quiet" | null;
  /** 짧은 준비 쪽지(준비 차례 · 준비로 넘길 차례만). */
  prep: TalkLessonPrep | null;
  /** 앱 맞장구 목록(정한 것 20) — 화면이 턴 번호로 고른다(core/conversation/wait-line waitLineOf). */
  waitLines: string[];
  /**
   * 다시 말할 차례의 짧은 말(C213 · iPad 버리는 듣기 plan 정한 것 6) — 그 단계 구간 것을 자리(again · mic)마다. 화면이 아이 차례 칸 위
   * 선생님 줄로 읽고 대화 기록 · talk_turns 에 넣지 않는다(묶음 3).
   */
  talkShortLines: Record<TalkShortPlace, TalkListLine[]>;
  settings: TalkLessonViewSettings;
  pictures: Record<string, PictureInfo>;
  homophones: string[][];
  lemmaEntries: { word: string; forms: string[] }[];
  friendship: { value: number; max: number };
  noticesSeen: Record<(typeof TALK_NOTICE_KINDS)[number], boolean>;
  /** 1-가 하루 안전 상한에 닿았고 참여 완료 전('AI 쉬는 중'). */
  resting: boolean;
  teacher: TeacherView | null;
  teacherChoices: TeacherView[];
  teacherSettings: TalkTeacherSettings;
  /**
   * 이야기 방식 수업이다(isChatSession — 처음 스냅숏 chat · 이야기 방식 구간). 참일 때만 칸이 있다(다른 두 방식과 선생님을 고르기 전 — 처음
   * 스냅숏이 없어 방식이 아직 정해지지 않음 — 은 칸 없음, 이 묶음 전 꼴과 같다). 회화 틀이 iPad Google 음성의 범위를 정할 때만 읽는다(13절 C264).
   */
  chat?: true;
};

export type LessonRetryTurn = {
  clientAttemptId: string;
  mode: TalkInputMode;
  text: string | null;
  /** 들리지 않음(말소리 없음 출처 '모름')으로 보낸 행이다 — 같은 입력으로 다시 보내고 기록은 회색 '못 들었어요'. */
  nospeech?: true;
};

/**
 * 선생님 말이 없는 마지막 아이 행 → 다시 보낼 자료(시도 id 가 없으면 null). 들리지 않음은 lessonTurnOf 의 nospeech 와 같은 판정이다. 이야기 방식의
 * 조용함 행(아이의 답이 아님)은 아이 말로 다시 보내지 않으므로 null 이다 — 그 행은 lessonRetryLeadOf 가 조용함 입구로 낸다(묶음 S2).
 */
export function lessonRetryTurnOf(
  orphan: TalkTurnRow | null,
): LessonRetryTurn | null {
  if (orphan !== null && isChatQuietRow(orphan)) return null;
  if (!orphan?.clientAttemptId) return null;
  const lite = lessonTurnOf(orphan);
  return {
    clientAttemptId: orphan.clientAttemptId,
    mode: childInputModeOf(orphan.inputMode),
    text: orphan.text,
    ...(lite.speaker === "child" && lite.nospeech
      ? { nospeech: true as const }
      : {}),
  };
}

/**
 * 선생님 말이 없는 마지막 아이 행이 이야기 방식의 조용함 행이면 다시 보낼 입구(quiet — 화면은 아이 말 없는 턴 요청 { sessionId, lead: "quiet" } 을
 * 다시 보낸다. 턴 길은 그 행을 새로 쓰지 않고 이어 쓴다, 검토 rev-chat-p35 6절 S1-6). 그 밖은 null(기존 lessonRetryTurnOf 그대로).
 */
export function lessonRetryLeadOf(orphan: TalkTurnRow | null): "quiet" | null {
  return orphan !== null && isChatQuietRow(orphan) ? "quiet" : null;
}

/** 새 꼴 카드 · 쪽지 낱말의 그림 키(인사 질문 · 필수 질문 · 더 이야기할 거리 · 오늘 쓸 말 · 쪽지). */
function lessonImageKeysOf(
  card: TalkLessonState["card"],
  prep: TalkLessonPrep | null,
): string[] {
  const g = card.greeting;
  const keys = [
    ...("questions" in g ? g.questions.map((q) => q.imageKey) : []),
    ...card.required.map((i) => i.imageKey),
    ...card.more.map((i) => i.imageKey),
    ...card.todayWords.map((w) => w.imageKey),
    ...(prep?.words ?? []).map((w) => w.imageKey),
  ];
  return [...new Set(keys.flatMap((k) => (k === undefined ? [] : [k])))];
}

/**
 * 회화 화면 자료. 그 프로필의 새 꼴 카드 회화 세션이고 대화가 열려 있으면 자료, 아니면 undefined. 열린 옛 꼴 카드 세션은 끝맺음 없이 닫고
 * undefined 다(정한 것 2 — 쪽이 회화 수업 목록으로). 처음 열 때 한 트랜잭션(세션 행 FOR UPDATE)으로 처음 스냅숏과 첫 선생님 행을 넣는다
 * (AI 없음). 선생님이 없고 처음 스냅숏도 없으면 넣지 않는다(고르는 화면이 처음 스냅숏 앞, 3.3). 이어 할 때는 마지막 선생님 행부터 다시
 * 보인다(AC-15f — AI 호출 없음).
 */
export async function loadTalkLessonView(
  { sessionId }: { sessionId: string },
  // leadText: 처음 스냅숏을 적을 때 보는 안내문 글 출처(기본 talkLeadTextOf — 시험이 1단계 시드로 새 방식을 열게 바꾼다, 운영에서는 넘기지 않음)
  deps: TalkServerDeps & { leadText?: LeadTextOf },
): Promise<TalkLessonView | undefined> {
  if (!z.uuid().safeParse(sessionId).success) return undefined;
  const db: Db = deps.db ?? getDb();
  const profile = await readHouseholdProfile({ db });
  if (!profile) return undefined;
  const at = deps.now();
  const args = { sessionId, profileId: profile.id, at };
  const state = await db.transaction(async (tx) => {
    const any = await readTalkAnyState(tx, { ...args, lock: true });
    if (any?.kind === "old") {
      if (isTalkOpen(any.session))
        await closeOldTalkSession(tx, any.session, {
          profileId: profile.id,
          at,
        });
      return undefined;
    }
    const first = any?.state;
    if (!first || !isTalkOpen(first.session)) return undefined;
    if (!first.teacher && !first.start) return first;
    if (!(await ensureLessonStarted(tx, first, at, deps.leadText)))
      return first;
    return lessonStateFor(tx, args);
  });
  if (!state) return undefined;
  const settings = await lessonViewSettingsOf(db, profile.id);
  const core = lessonCoreOf(state);
  const step: TalkLessonView["step"] = state.start
    ? lessonStepOf(core)
    : { kind: "choose_teacher" };
  const place = step.kind === "choose_teacher" ? null : prepPlaceToShow(step);
  const prep = place ? await prepViewOf(db, state, place) : null;
  const seen = (profile.noticesSeen ?? {}) as Record<string, unknown>;
  const resting =
    state.session.status === "in_progress" &&
    (await aiRestingToday({ profileId: profile.id, at }, { db }));
  return {
    sessionId,
    version: `${state.rows.length}:${state.segment}:${state.orphan?.id ?? ""}`,
    level: state.level,
    unit: state.unit,
    lessonNo: state.lessonRow.lessonNo,
    kind: state.session.kind,
    retry: state.session.kind === "retry",
    title: state.lessonRow.listTitle,
    englishName: callNameOf({
      englishName: profile.englishName,
      nickname: profile.toriNickname,
    }),
    card: {
      topic: state.card.topic,
      todayTopicsKo: [...state.card.todayTopicsKo],
    },
    spec: { band: state.spec.band, koMeaning: state.spec.koMeaning },
    segment: state.segment,
    step,
    position: positionViewOf(state.position),
    log: lessonLogOf(state.liveRows, {
      card: state.card,
      koMeaning: state.spec.koMeaning,
    }),
    current: lessonCurrentOf(state, { aiResting: resting }),
    koHelps: lessonKoHelpsOf(state, await readKoHelpRows(db, sessionId)),
    retryTurn: lessonRetryTurnOf(state.orphan),
    retryLead: lessonRetryLeadOf(state.orphan),
    prep,
    waitLines: seedTalkWaitLines(),
    talkShortLines: seedTalkShortLinesAt(state.level),
    settings: settings.view,
    pictures: await picturesByKeys(db, lessonImageKeysOf(state.card, prep)),
    homophones: (deps.homophones ?? seedHomophones)(state.level),
    lemmaEntries: state.lemmaEntries,
    friendship: {
      value: await friendshipOf(db, profile.id),
      max: settings.friendship.max,
    },
    noticesSeen: Object.fromEntries(
      TALK_NOTICE_KINDS.map((kind) => [kind, typeof seen[kind] === "string"]),
    ) as TalkLessonView["noticesSeen"],
    resting,
    teacher: state.teacher ? teacherViewOf(state.teacher) : null,
    teacherChoices: state.teacher ? [] : teacherChoicesOf(rosterOf(), profile),
    teacherSettings: settings.teacherSettings,
    ...(core.chat ? { chat: true as const } : {}),
  };
}

// ── 액션 ─────────────────────────────────────────────────────────

export type LessonMoveOutcome =
  | {
      ok: true;
      segment: LessonSegment;
      step: TalkLessonStep;
      position: LessonPositionView;
      current: TalkLessonCurrent | null;
      prep: TalkLessonPrep | null;
      /**
       * 새 엔진 세션만(묶음 S2): 서버가 선생님 행을 붙이지 않았으니 화면이 새 엔진의 차례를 부를 것(spec 설계 3). 'more' 는 '더 이야기하기'
       * (턴 요청 입력 more, 묶음 S3), 'start' 는 대화로 넘김(아이 말 없이 부르는 대화 토막의 첫 차례, 입구는 묶음 S1 — 고침 1 검토 I-2).
       * 기존 방식에서는 칸이 없다. 이야기 방식(이야기 방식 묶음 S2)은 'start' 가 수업 첫 말, 'back' 이 짧은 준비 뒤 돌아옴(입구 back — 보완 4 (5)),
       * 'more' 가 '더 이야기하기'다.
       */
      leadTurn?: "more" | "start" | "back";
    }
  | {
      ok: false;
      reason: "invalid" | "not_found" | "out_of_order" | "unavailable";
    };

async function moveOutcomeOf(
  tx: Tx,
  args: { sessionId: string; profileId: string; at: Date },
): Promise<LessonMoveOutcome> {
  const after = await lessonStateFor(tx, args);
  if (!after) return { ok: false, reason: "not_found" };
  const step = lessonStepOf(lessonCoreOf(after));
  const place = prepPlaceToShow(step);
  return {
    ok: true,
    segment: after.segment,
    step,
    position: positionViewOf(after.position),
    // 'AI 쉬는 중'은 이 액션이 읽지 않는다(이야기 방식 끝 줄 신호는 거짓으로 낸다 — 쉬는 중이면 턴 길이 그 요청에서 알린다)
    current: lessonCurrentOf(after, { aiResting: false }),
    prep: place ? await prepViewOf(tx, after, place) : null,
  };
}

const LessonAdvanceSchema = z.strictObject({
  sessionId: z.uuid(),
  to: z.enum(["prep", "talk"]),
});

/**
 * 토막 넘김 새 갈래(lessonAdvanceOf): 인사 → 짧은 준비 → 대화 첫 질문(앱이 카드 첫 필수 질문을 새 선생님 행으로, AI 없음 — C19), 대화 중 연
 * 준비 끝 → 'Now let's talk.' + 다음 필수 질문(3.3 (나)). 앱이 붙인 질문의 단원 단어는 만남이다. 새 엔진 세션(isLeadSession)의 대화로
 * 넘김은 행을 붙이지 않고 토막만 바꾼 뒤 leadTurn 'start' 를 돌려준다(lessonAdvanceChoiceOf, 묶음 S2 고침 1).
 */
export async function advanceTalkLesson(
  raw: unknown,
  deps: TalkServerDeps,
): Promise<LessonMoveOutcome> {
  const parsed = LessonAdvanceSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, reason: "invalid" };
  const db: Db = deps.db ?? getDb();
  try {
    const profile = await readHouseholdProfile({ db });
    if (!profile) return { ok: false, reason: "not_found" };
    const at = deps.now();
    const args = {
      sessionId: parsed.data.sessionId,
      profileId: profile.id,
      at,
    };
    return await db.transaction(async (tx) => {
      const state = await lessonStateFor(tx, { ...args, lock: true });
      if (!state || !isTalkOpen(state.session) || !state.start)
        return { ok: false, reason: "not_found" } as const;
      const choice = lessonAdvanceChoiceOf(
        state,
        lessonCoreOf(state),
        parsed.data.to,
      );
      if (choice.mode === "chat") {
        // 이야기 방식(묶음 S2): 카드 행을 붙이지 않는다. 수업 첫 말은 신호 start, 짧은 준비 뒤 돌아옴은 신호 back, 준비가 없는 수업의 인사 → 대화는
        // 토막만 바꾸고 신호 없이 같은 대화를 잇는다
        const chat = choice.decision;
        if (!chat.ok) return { ok: false, reason: "out_of_order" } as const;
        if (chat.segment !== state.segment)
          await tx
            .update(sessions)
            .set({ talkSegment: chat.segment })
            .where(eq(sessions.id, state.session.id));
        const moved = await moveOutcomeOf(tx, args);
        return moved.ok && chat.lead !== null
          ? { ...moved, leadTurn: chat.lead }
          : moved;
      }
      if (choice.mode === "claude") {
        // 새 엔진(묶음 S2 고침 1): 카드 첫 질문 행을 붙이지 않고 토막만 바꾼 뒤, 대화 토막의 첫 차례를 새 엔진이 쓰게 한다(만남도 그 차례가 적음)
        const lead = choice.decision;
        if (!lead.ok) return { ok: false, reason: "out_of_order" } as const;
        if (lead.segment !== state.segment)
          await tx
            .update(sessions)
            .set({ talkSegment: lead.segment })
            .where(eq(sessions.id, state.session.id));
        const moved = await moveOutcomeOf(tx, args);
        return moved.ok ? { ...moved, leadTurn: "start" as const } : moved;
      }
      const decision = choice.decision;
      if (!decision.ok) return { ok: false, reason: "out_of_order" } as const;
      if (decision.segment !== state.segment)
        await tx
          .update(sessions)
          .set({ talkSegment: decision.segment })
          .where(eq(sessions.id, state.session.id));
      if (decision.plan) {
        await insertTeacherRow(tx, {
          sessionId: state.session.id,
          turnNo: nextTurnNoOf(state),
          segment: decision.segment,
          attach: decision.plan.attach,
          move: teacherMoveOf(decision.plan),
          at,
        });
        await writeAskedMet(tx, state, decision.plan.attach);
      }
      return moveOutcomeOf(tx, args);
    });
  } catch (error) {
    logFailure("회화 토막 넘김(새 흐름)", error);
    return { ok: false, reason: "unavailable" };
  }
}

const LessonFollowSchema = z.strictObject({
  sessionId: z.uuid(),
  clientAttemptId: z.string().min(1).max(CLIENT_ATTEMPT_ID_MAX),
  segment: z.enum(["prep", "wrap_up", "again"]),
  index: z.int().min(0),
  target: z.string().max(TALK_TEXT_MAX),
  heard: z.array(z.string().max(TALK_TEXT_MAX)).max(HEARD_MAX),
  failures: z.int().min(0).max(FAILURES_MAX),
  skipped: z.enum(TALK_FOLLOW_SKIPS).optional(),
  /** 그 차례의 듣기 사건 요약(C149 · 감시 칸 sp, 정한 것 10 — 글 · 소리 없음). 꼴이 맞지 않으면 요약만 비운다(C301 보완 1). */
  clientListen: ClientListenSchema.optional().catch(undefined),
});

/**
 * 되짚을 말의 문장 출처(정리 토막, 묶음 S2 · plan 확인할 것 9): 기존 방식은 선생님 행의 되받은 말(recast), 새 엔진은 recast 칸이 비므로
 * 이 수업에서 앱이 확인한 따라 할 문장(leadWrapSourcesOf, spec 설계 3 · 우려 8). 새 엔진 세션인가는 isLeadSession(처음 스냅숏 · 1~3단계)이다.
 */
export function lessonWrapSourcesOf(
  state: Pick<TalkLessonState, "start" | "level" | "rows">,
): string[] {
  // 이야기 방식(묶음 S2 · spec 설계 5 정리): 이 수업에서 say 에 든 것으로 확인된 따라 할 문장(chat-reply chatWrapSourcesOf)
  if (isChatSession(state))
    return chatWrapSourcesOf(state.rows.filter((r) => r.speaker === "tori"));
  if (isLeadSession(state))
    return leadWrapSourcesOf(state.rows.filter((r) => r.speaker === "tori"));
  return state.rows.flatMap((r) =>
    r.speaker === "tori" && r.recast ? [r.recast] : [],
  );
}

/**
 * 새 흐름 되짚을 말(정리 토막, C33): 선생님이 되풀이한 바른 문장(새 엔진은 확인된 따라 할 문장) 가운데 오늘 쓸 말이 든 것과 카드 정리 대사.
 * 이야기 방식 수업은 되짚을 말을 만들지 않는다(빈 목록 — 회화 수업 다듬기 묶음 B3 · 13절 C258, lesson-turn.ts lessonWrapLinesOf 와 같은 판단).
 */
function lessonWrapLinesOf(
  state: Pick<
    TalkLessonState,
    "start" | "level" | "rows" | "card" | "spec" | "lemmaOf"
  >,
): WrapUpLine[] {
  if (isChatSession(state)) return [];
  return wrapUpLinesOf({
    recasts: lessonWrapSourcesOf(state),
    todayWords: state.card.todayWords.map((w) => w.word),
    closingLines: state.card.closingLines,
    koMeaning: state.spec.koMeaning,
    lemmaOf: state.lemmaOf,
  });
}

/**
 * 따라 말하기 한 차례 새 갈래(짧은 준비 · 정리 · 한 번 더 — AI 없음): attempts 한 행(lessonFollowOf — 같은 시도 id 는 한 번) + 짧은 준비에서
 * 따라 말한 낱말은 만남(3.3, '말했다' 아님) + 영어로 말한 문장 수(인식 글이 있는 발화마다, C41 · AC-12h). 확인 뒤 중단한 회화는 정리 토막이라
 * 정리 따라 말하기를 받는다.
 */
export async function saveLessonFollowAlong(
  raw: unknown,
  deps: TalkServerDeps,
): Promise<FollowOutcome> {
  const parsed = LessonFollowSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, reason: "invalid" };
  const input = parsed.data;
  const db: Db = deps.db ?? getDb();
  try {
    const profile = await readHouseholdProfile({ db });
    if (!profile) return { ok: false, reason: "not_found" };
    const at = deps.now();
    return await db.transaction(async (tx) => {
      const state = await lessonStateFor(tx, {
        sessionId: input.sessionId,
        profileId: profile.id,
        lock: true,
        at,
      });
      if (
        !state?.start ||
        (state.session.status === "aborted" && state.segment !== "wrap_up")
      )
        return { ok: false, reason: "not_found" } as const;
      // 부모가 지운 대화(차례의 글이 모두 빔)에는 글을 다시 저장하지 않는다(AC-16c)
      if (state.rows.length > 0 && state.rows.every((r) => r.text === null))
        return { ok: true, saved: false } as const;
      const follow = lessonFollowOf(
        lessonCoreOf(state),
        {
          segment: input.segment,
          index: input.index,
          target: input.target,
          heard: input.heard,
          failures: input.failures,
          ...(input.skipped ? { skipped: input.skipped } : {}),
          ...(input.clientListen ? { clientListen: input.clientListen } : {}),
        },
        lessonWrapLinesOf(state).length,
      );
      if (!follow || !parseTalkAttemptInput(follow.input))
        return { ok: false, reason: "invalid" } as const;
      const inserted = await tx
        .insert(attempts)
        .values({
          sessionId: state.session.id,
          clientAttemptId: input.clientAttemptId,
          activityNo: follow.activityNo,
          input: follow.input,
          attemptedAt: at,
          status: "done",
        })
        .onConflictDoNothing({ target: attempts.clientAttemptId })
        .returning({ id: attempts.id });
      if (inserted.length === 0) return { ok: true, saved: false } as const;
      // 근거 칸(attempts.evidence, validity 연습) 쓰기 줄은 여기에 든다(정한 것 22). P12 의 열 · 함수가 아직 없어 넣지 않고,
      // 그 회화 묶음 때 있으면 그 묶음이, 없으면 P12 평10 이 뒤에 넣는다.
      if (follow.met.length > 0)
        await writeSay(tx, {
          profileId: state.profileId,
          met: follow.met,
          said: [],
          day: state.learningDay,
          knownDays: snapshotNumber(state, "talk.known_days"),
        });
      const delta = followSentenceDelta(input.segment, input.heard);
      if (delta > 0)
        await tx
          .update(sessions)
          .set({
            englishSentences: sql`${sessions.englishSentences} + ${delta}`,
          })
          .where(eq(sessions.id, state.session.id));
      return { ok: true, saved: true } as const;
    });
  } catch (error) {
    logFailure("회화 따라 말하기 저장(새 흐름)", error);
    return { ok: false, reason: "unavailable" };
  }
}

/**
 * '더 이야기하기' 새 갈래(lessonMoreOf, 정한 것 11): 마무리 물음 · 마무리 제안 뒤 고를 차례에서만. 앱이 더 이야기할 거리 하나를 새 카드 자리
 * 선생님 행으로 붙인다(AI 호출 · 턴 셈 없음). 마무리 물음에 답한 것이면 더 이야기하기 토막과 참여 완료(closing.ts completeTalk — 진행일 때만
 * 완료 · 학습일 · 친한 정도 · 이음매 completed, 세션마다 한 번). 새 엔진 세션(isLeadSession — 처음 스냅숏 leadMode claude · 1~3단계)은 행을
 * 붙이지 않고 토막 · 참여 완료만 같은 뜻으로 처리한 뒤 leadTurn 'more' 를 돌려준다(lessonMoreChoiceOf, 묶음 S2).
 */
export async function chooseLessonMoreTalk(
  raw: unknown,
  deps: TalkServerDeps,
): Promise<LessonMoveOutcome> {
  const parsed = SessionIdSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, reason: "invalid" };
  const db: Db = deps.db ?? getDb();
  try {
    const profile = await readHouseholdProfile({ db });
    if (!profile) return { ok: false, reason: "not_found" };
    const at = deps.now();
    const rules = await friendshipRulesOf(db, profile.id);
    const args = {
      sessionId: parsed.data.sessionId,
      profileId: profile.id,
      at,
    };
    return await db.transaction(async (tx) => {
      const state = await lessonStateFor(tx, { ...args, lock: true });
      if (!state || !isTalkOpen(state.session) || !state.start)
        return { ok: false, reason: "not_found" } as const;
      const choice = lessonMoreChoiceOf(state, lessonCoreOf(state));
      if (choice.mode !== "app") {
        // 새 엔진(묶음 S2) · 이야기 방식(이야기 방식 묶음 S2): 카드 거리 행을 붙이지 않고 참여 완료 · 토막만 지금 뜻 그대로 처리한 뒤, 화면이 그 방식의
        // 차례를 부르게 한다
        const lead = choice.decision;
        if (!lead.ok) return { ok: false, reason: "out_of_order" } as const;
        if (lead.complete) await completeTalk(tx, { state, at, rules });
        if (lead.segment !== state.segment)
          await tx
            .update(sessions)
            .set({ talkSegment: lead.segment })
            .where(eq(sessions.id, state.session.id));
        const moved = await moveOutcomeOf(tx, args);
        return moved.ok ? { ...moved, leadTurn: "more" as const } : moved;
      }
      const decision = choice.decision;
      if (!decision.ok) return { ok: false, reason: "out_of_order" } as const;
      if (decision.complete) await completeTalk(tx, { state, at, rules });
      if (decision.segment !== state.segment)
        await tx
          .update(sessions)
          .set({ talkSegment: decision.segment })
          .where(eq(sessions.id, state.session.id));
      const attach: TeacherAttachLine[] = [
        {
          kind: "question",
          role: "card",
          en: decision.line.en,
          ...(decision.line.ko === undefined ? {} : { ko: decision.line.ko }),
          item: { ...decision.move.item },
        },
      ];
      await insertTeacherRow(tx, {
        sessionId: state.session.id,
        turnNo: nextTurnNoOf(state),
        segment: decision.segment,
        attach,
        move: decision.move,
        at,
      });
      await writeAskedMet(tx, state, attach);
      return moveOutcomeOf(tx, args);
    });
  } catch (error) {
    logFailure("회화 더 이야기하기(새 흐름)", error);
    return { ok: false, reason: "unavailable" };
  }
}

/**
 * 마무리 자료의 정리 몫(순수 — 되짚을 말 · 오늘 만난 단어 · 표지). 오늘 만난 단어의 inTalk 는 정리 토막 앞 행(선생님 · 아이 말)에 그 낱말이 나왔는가다.
 * 이야기 방식 수업(회화 수업 다듬기 묶음 B3 · 13절 C258 · spec FR-7)은 되짚을 말이 빈 목록이고, 오늘 만난 단어는 이 대화에 나온 것만이며(하나도
 * 없으면 빈 목록) 표지 farewellOnly 를 싣는다. 기존 두 방식은 지금 값 그대로이고 표지 칸이 없다.
 */
export function lessonWrapContentOf(
  state: Pick<
    TalkLessonState,
    "start" | "level" | "rows" | "card" | "spec" | "lemmaOf"
  >,
  {
    shown,
    info,
  }: {
    shown: readonly string[];
    info: readonly { word: string; meaningKo: string; example: string }[];
  },
): Pick<WrapView, "lines" | "metWords" | "farewellOnly"> {
  const talkText = state.rows
    .filter((r) => r.segment !== "wrap_up")
    .map((r) => r.text ?? "")
    .join("\n");
  const inTalk = new Set(
    metWordsIn(talkText, { unitWords: [...shown], lemmaOf: state.lemmaOf }),
  );
  const chat = isChatSession(state);
  const metWords = info.map((w) => ({
    word: w.word,
    meaningKo: w.meaningKo,
    example: w.example,
    inTalk: inTalk.has(w.word),
  }));
  return {
    lines: lessonWrapLinesOf(state),
    metWords: chat ? metWords.filter((w) => w.inTalk) : metWords,
    ...(chat ? { farewellOnly: true as const } : {}),
  };
}

/** 새 갈래 마무리 자료(옛 WrapView 꼴 그대로 — 마무리 화면이 같은 칸을 읽는다). */
async function lessonWrapViewOf(
  db: Db,
  state: TalkLessonState,
  { aborted, at }: { aborted: boolean; at: Date },
): Promise<WrapView> {
  const today = state.card.todayWords.map((w) => w.word);
  // 다지기 · 보강(오늘 쓸 말 없음)은 짧은 준비에서 보인 낱말을 오늘 만난 단어로
  const shown = today.length > 0 ? today : state.prepWords;
  const info = await prepNoteFor(db, state, shown);
  const content = lessonWrapContentOf(state, { shown, info });
  const farewell = farewellOf({
    closing: null,
    card: state.card,
    koMeaning: state.spec.koMeaning,
  });
  const retry = state.session.kind === "retry";
  const values = await getSettings(
    {
      "reward.star_complete": z.number().int().nonnegative(),
      "talk.friendship_max": z.int().min(1),
    },
    { db, profileId: state.profileId },
  );
  return {
    lines: content.lines,
    farewell: {
      en: farewell.en,
      ...(farewell.ko === undefined ? {} : { ko: farewell.ko }),
    },
    aborted,
    retry,
    kind: state.session.kind,
    starsPerLesson: values["reward.star_complete"] as number,
    metWords: content.metWords,
    friendship: retry
      ? null
      : {
          value: await friendshipOf(db, state.profileId),
          max: values["talk.friendship_max"] as number,
        },
    nextLesson: await nextTalkLessonOf(db, at),
    // 이야기 방식만(묶음 B3): 끝인사 뒤 곧바로 마무리 장 — 기존 두 방식은 칸이 없어 자료가 지금과 글자까지 같다
    ...(content.farewellOnly ? { farewellOnly: true as const } : {}),
  };
}

/**
 * '그만하기' 새 갈래(lessonStopOf, 정한 것 12 · 3.3 끝난 길 표): 참여가 거의 없을 때만 확인(needs_confirm — C34 쪽지 글 그대로). 끝난 길이
 * 참여 완료면 아직 진행인 세션만 completeTalk(완료 · 학습일 · 친한 정도 · 이음매), 확인 뒤 그만두기면 중단 · 학습일 · 이음매 aborted.
 * 정리 토막으로 닫고 끝맺음 기록(insertLessonClosing — 끝난 길 까닭, 'AI 쉬는 중'이면 대기만 · 중단이면 건너뜀)을 넣으며, 끝맺음 턴은 응답 뒤
 * (AC-8c). 마무리 자료를 돌려준다.
 */
export async function stopTalkLesson(
  raw: unknown,
  deps: TalkServerDeps,
): Promise<StopOutcome> {
  const parsed = StopSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, reason: "invalid" };
  const db: Db = deps.db ?? getDb();
  try {
    const profile = await readHouseholdProfile({ db });
    if (!profile) return { ok: false, reason: "not_found" };
    const at = deps.now();
    const resting = await aiRestingToday({ profileId: profile.id, at }, { db });
    const rules = await friendshipRulesOf(db, profile.id);
    const done = await db.transaction(async (tx) => {
      const state = await lessonStateFor(tx, {
        sessionId: parsed.data.sessionId,
        profileId: profile.id,
        lock: true,
        at,
      });
      if (!state || !isTalkOpen(state.session) || !state.start)
        return { ok: false, reason: "not_found" } as const;
      const decision = lessonStopOf(lessonCoreOf(state), parsed.data.confirmed);
      if (decision.kind === "needs_confirm")
        return { ok: false, reason: "needs_confirm" } as const;
      const aborted = decision.end.outcome === "aborted";
      if (decision.complete) await completeTalk(tx, { state, at, rules });
      await tx
        .update(sessions)
        .set({
          talkSegment: "wrap_up",
          ...(aborted
            ? { status: "aborted" as const, learningDay: state.learningDay }
            : {}),
        })
        .where(eq(sessions.id, state.session.id));
      if (aborted)
        await onTalkSessionEnded(tx, {
          sessionId: state.session.id,
          profileId: state.profileId,
          ended: "aborted",
        });
      const closing = await insertLessonClosing(tx, {
        sessionId: state.session.id,
        at,
        end: decision.end,
        resting,
      });
      return { ok: true, state, aborted, schedule: closing.schedule } as const;
    });
    if (!done.ok) return done;
    // 이야기 방식(묶음 S2): 닫기 거래가 끝난 뒤 남은 '기다림' 평가와 비교 표지 행을 끝맺음과 한 응답 뒤 작업으로(닫는 응답을 늦추지 않고, 실패해도
    // 닫힘은 그대로 — 보낸 메시지 지우기는 끝맺음 결과와 한 거래, 검토 rev-chat-s2 I-3). 다른 방식은 지금 그대로
    if (isChatSession(done.state))
      scheduleChatClose(done.state.session.id, deps, {
        closing: done.schedule,
      });
    else if (done.schedule) scheduleTalkClosing(done.state.session.id, deps);
    return {
      ok: true,
      wrap: await lessonWrapViewOf(db, done.state, {
        aborted: done.aborted,
        at,
      }),
    };
  } catch (error) {
    logFailure("회화 그만하기(새 흐름)", error);
    return { ok: false, reason: "unavailable" };
  }
}

/**
 * '홈' 새 갈래(3.3 '회화 화면에서 홈'): 참여 완료 전(진행)이면 아무것도 바꾸지 않는다(다시 열면 마지막 선생님 행부터 — AC-15f). 참여 완료 뒤
 * (마무리 물음에 답하고 더 이야기하는 중)면 정리 토막으로 닫고 끝맺음 기록(leave)을 넣어 응답 뒤 끝맺음, 마무리 첫 장 자료. 이미 닫혔으면 그대로.
 */
export async function leaveTalkLesson(
  raw: unknown,
  deps: TalkServerDeps,
): Promise<LeaveOutcome> {
  const parsed = SessionIdSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, reason: "invalid" };
  const db: Db = deps.db ?? getDb();
  try {
    const profile = await readHouseholdProfile({ db });
    if (!profile) return { ok: false, reason: "not_found" };
    const at = deps.now();
    const resting = await aiRestingToday({ profileId: profile.id, at }, { db });
    const done = await db.transaction(async (tx) => {
      const state = await lessonStateFor(tx, {
        sessionId: parsed.data.sessionId,
        profileId: profile.id,
        lock: true,
        at,
      });
      if (!state) return { ok: false, reason: "not_found" } as const;
      if (!isTalkOpen(state.session))
        return { ok: true, closed: true, state: null } as const;
      if (state.session.status === "in_progress")
        return { ok: true, closed: false } as const;
      await tx
        .update(sessions)
        .set({ talkSegment: "wrap_up" })
        .where(eq(sessions.id, state.session.id));
      const recorded = await insertClosingRecord(tx, {
        sessionId: state.session.id,
        at,
        reason: "leave",
      });
      return {
        ok: true,
        closed: true,
        state,
        schedule: recorded && !resting,
      } as const;
    });
    if (!done.ok) return done;
    if (!done.closed) return { ok: true, closed: false };
    if (!done.state) return { ok: true, closed: true, wrap: null };
    // 이야기 방식(묶음 S2): 정리로 닫은 뒤 남은 평가 · 비교 표지 행과 끝맺음(응답 뒤 작업 하나, stopTalkLesson 과 같음)
    if (isChatSession(done.state))
      scheduleChatClose(done.state.session.id, deps, {
        closing: done.schedule,
      });
    else if (done.schedule) scheduleTalkClosing(done.state.session.id, deps);
    return {
      ok: true,
      closed: true,
      wrap: await lessonWrapViewOf(db, done.state, { aborted: false, at }),
    };
  } catch (error) {
    logFailure("회화 홈(새 흐름)", error);
    return { ok: false, reason: "unavailable" };
  }
}

/** 닫힌 새 꼴 회화(정리 토막)의 마무리 자료(옛 readTalkWrap 의 새 갈래 — 턴 응답이 대화를 닫은 뒤 화면이 읽는다). AI 없음. */
export async function readTalkLessonWrap(
  raw: unknown,
  deps: Pick<TalkServerDeps, "db" | "now">,
): Promise<WrapOutcome> {
  const parsed = SessionIdSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, reason: "invalid" };
  const db: Db = deps.db ?? getDb();
  try {
    const profile = await readHouseholdProfile({ db });
    if (!profile) return { ok: false, reason: "not_found" };
    const at = deps.now();
    const state = await lessonStateFor(db, {
      sessionId: parsed.data.sessionId,
      profileId: profile.id,
      at,
    });
    if (state?.segment !== "wrap_up") return { ok: false, reason: "not_found" };
    return {
      ok: true,
      wrap: await lessonWrapViewOf(db, state, {
        aborted: state.session.status === "aborted",
        at,
      }),
    };
  } catch (error) {
    logFailure("회화 마무리 자료(새 흐름)", error);
    return { ok: false, reason: "unavailable" };
  }
}

const LessonRevealSchema = z.strictObject({
  sessionId: z.uuid(),
  tier: z.int().min(0),
  /** 이야기 방식만: 힌트의 다시 받기 번호(0 = 첫 누름, n = n 번째 '다시 받기'). 없으면 0. */
  retry: z.int().min(0).optional(),
  /** 이야기 방식만: 막힌 뒤 설명 요청(끝 줄의 설명 기다림 표지를 받은 화면이 보낸다 — 힌트 누름과 다른 표지 행). */
  explain: z.literal(true).optional(),
});

/**
 * 힌트 받는 서버 액션의 응답: 기존 두 방식은 연 단의 글 하나({ ok, text }), 이야기 방식의 힌트는 단 목록 · 청한 단 · 그 글 또는 실패와 다시 받기
 * (P5 chatHintReplyOf), 막힌 뒤 설명은 그 글 또는 ok 거짓(P5 chatExplainReplyOf — 화면은 문구 없이 차례를 잇는다).
 */
export type LessonHintReply =
  | { ok: true; text: string }
  | { ok: false }
  | ChatHintReply;

/** 이야기 방식 힌트 요청의 입력(서버 액션 꼴에서 이야기 방식 칸만). */
type ChatRevealInput = { tier: number; retry: number; explain: boolean };

const MS_PER_SECOND = 1000;

/**
 * 이야기 방식 수업의 힌트 · 막힌 뒤 설명(spec 설계 7, 묶음 S2): 지금 선생님 차례(마지막 선생님 행)의 힌트를 S0 의 힌트 요청(requestChatHint — 저장된
 * 단이 있으면 그것, 없으면 표지 행으로 묶은 호출 하나)으로 받는다. 그 행이 그 수업의 대화 토막 선생님 행이 아니면(chatHintInputOf 가 null) 부르지
 * 않는다(검토 rev-chat-s0 4절 S2-1). 카드 인사 질문 · 장면 질문의 카드 힌트는 끼우지 않는다(검토 rev-chat-p35 5절). 설명 요청은 힌트와 다른 표지
 * 행으로 묶인다(kind explain — 설명의 실패가 힌트의 첫 누름 · 다시 받기 수에 닿지 않음). 'AI 쉬는 중'이면 부르지 않고 저장된 단만 낸다.
 */
async function chatRevealOf(
  db: Db,
  state: TalkLessonState,
  input: ChatRevealInput,
  deps: Pick<TalkServerDeps, "now" | "ai">,
): Promise<LessonHintReply> {
  const teacher = state.liveRows.findLast((r) => r.speaker === "tori");
  if (!teacher)
    return input.explain ? { ok: false } : { ok: false, retry: false };
  const ctx = await levelContextOf(
    {
      area: "talk",
      level: state.level,
      unit: state.unit,
      revision: state.session.seedRevision ?? state.lessonRow.revision,
    },
    { db },
  );
  const hintInput = chatHintInputOf({
    rows: state.liveRows,
    teacherRowId: teacher.id,
    level: state.level,
    sentenceMaxWords: ctx.sentenceMaxWords,
    hintTiers: state.spec.hintTiers,
    teacherNameEn: state.teacher?.nameEn ?? "",
  });
  if (hintInput === null)
    return input.explain ? { ok: false } : { ok: false, retry: false };
  const at = deps.now();
  // 힌트 단 재료(틀 단의 단원 단어 · 원형 표)는 단계 맥락의 단원 단어로 만든다 — 판정 맥락 · 턴 길과 같은 재료(묶음 S2 fix 2, 13절 C243 보완 6 (5))
  const [aiResting, timeouts, unit] = await Promise.all([
    aiRestingToday({ profileId: state.profileId, at }, { db }),
    getSettings(
      { "ai.timeout_seconds.realtime": z.number().positive() },
      { db, profileId: state.profileId },
    ),
    readChatUnitWords(db, ctx.unitWords),
  ]);
  const retryMax = state.settings.chat.hintRetryMax;
  const result = await requestChatHint(
    {
      profileId: state.profileId,
      sessionId: state.session.id,
      teacherRowId: teacher.id,
      kind: input.explain ? "explain" : "hint",
      retry: input.retry,
      retryMax,
      waitMs:
        (timeouts["ai.timeout_seconds.realtime"] as number) * MS_PER_SECOND,
      aiResting,
      spec: state.spec,
      unitWords: unit.unitWords,
      lemmaOf: unit.lemmaOf,
      input: hintInput,
    },
    { db, clock: deps.now, ...deps.ai },
  );
  const record = result.ok ? result.record : null;
  if (input.explain) return chatExplainReplyOf(record);
  return chatHintReplyOf({
    record,
    tier: input.tier,
    retriesUsed: result.ok ? input.retry : result.retriesUsed,
    retryMax,
    aiResting,
  });
}

/**
 * 새 꼴 세션 힌트 단 하나의 글(옛 revealTalkHint 의 새 갈래, 검토 I-1): 아이가 '힌트'를 눌러 연 단만(1~3단계 영어 문장을 미리 내리지 않음,
 * 3.3 · CLAUDE.md). 지금 질문 자리의 단(lessonHintTextOf)이 없으면 ok 거짓. 연 단 수는 따로 쓰지 않는다 — 화면이 다음 턴 요청의 hint.opened 로
 * 보내고 턴 길이 아이 행 hint_kind · hint_level 로 남긴다(lesson-turn lessonChildRowOf, 같은 단 함수). AI 없음.
 * 이야기 방식 수업(isChatSession)은 chatRevealOf 로 간다(힌트 호출 · 막힌 뒤 설명 — 묶음 S2). 수업 상태는 조용함 행을 거른 상태로 읽는다(묶음 S1 의
 * 상태 읽기). 이야기 방식 칸(retry · explain)은 기존 두 방식에서 읽지 않는다.
 */
export async function revealTalkLessonHint(
  raw: unknown,
  deps: Pick<TalkServerDeps, "db" | "now" | "ai">,
): Promise<LessonHintReply> {
  const parsed = LessonRevealSchema.safeParse(raw);
  if (!parsed.success) return { ok: false };
  const db = deps.db ?? getDb();
  try {
    const profile = await readHouseholdProfile({ db });
    if (!profile) return { ok: false };
    const state = await lessonStateFor(db, {
      sessionId: parsed.data.sessionId,
      profileId: profile.id,
      at: deps.now(),
    });
    if (!state || !isTalkOpen(state.session)) return { ok: false };
    if (isChatSession(state)) {
      const explain = parsed.data.explain === true;
      try {
        return await chatRevealOf(
          db,
          state,
          { tier: parsed.data.tier, retry: parsed.data.retry ?? 0, explain },
          deps,
        );
      } catch (error) {
        // 이야기 방식의 실패 꼴(P5): 힌트는 다시 받기 없는 실패, 설명은 문구 없는 실패(검토 rev-chat-s2 M-6)
        logFailure("회화 힌트(이야기 방식)", error);
        return explain ? { ok: false } : { ok: false, retry: false };
      }
    }
    const text = lessonHintTextOf(state, parsed.data.tier);
    return text === null ? { ok: false } : { ok: true, text };
  } catch (error) {
    logFailure("회화 힌트(새 흐름)", error);
    return { ok: false };
  }
}
