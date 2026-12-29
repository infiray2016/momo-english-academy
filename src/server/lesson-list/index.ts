import "server-only";
// 수업 목록 자료(4절 수업 목록 표 · 3.2 · 5절 전이 · 8절 오래 멈춘 세션, plan-p10b 파일별 값 5 · 정할 것 ㄷ · ㅂ · ㅅ · ㅇ).
// 목록 요청 때 먼저 오래 멈춘 진행 세션을 중단으로 닫고(배치 평가는 닫지 않음), 트랙 · 단원 회차 · 수업 칸 · 이 단계 세션 ·
// 잠긴 다음 단원 수를 모아 순수 함수 lessonListState 로 넘긴다. 시각은 인자(now)로 받고 질의 SQL 안에 now() 를 쓰지 않는다.
// gate 의 단어 · 성적 조건과 단계 평가 · 보강 · 연습 · 복습은 P12 가 채운다(지금은 빈 값). 쓰기 6~12 첫 세션 · 첨삭 상태
// (writingDrafts · feedbackReady)는 P11b 차례 7 이 채운다(plan-p11b 값 11).
// 위 띠(UI · UX 묶음 3 · R-13): 단원 5칸 · 막대 재료는 band.ts(readBandFacts)가 모은다. 홈 회화 카드의 오늘 이야기 제목(4절 회화 카드 행)은
// 같은 입력 · 같은 함수(lessonListState → hereStartTitleOf)로 고른다 — 홈은 쓰지 않으므로 오래 멈춘 세션을 닫지 않고, 닫힐 세션을 빼고 본다.
import { and, eq, inArray, lt, ne } from "drizzle-orm";
import { z } from "zod";
import { learningDayOf } from "@/core/learning-day";
import {
  hereStartTitleOf,
  type LessonCellView,
  type LessonKindRef,
  type ListInput,
  type ListState,
  type ListView,
  lessonListState,
  lessonSlotCount,
  lessonsShort,
  newLessonLeft,
  type SessionLite,
  unitGateOf,
  type WritingDraft,
} from "@/core/lesson-list/state";
import { type Area, TUTOR_KIND, UNITS_PER_LEVEL } from "@/core/seed/structure";
import { aiNeededLesson, parseAttemptInput } from "@/core/session/attempt";
import { feedbackStateOf } from "@/core/writing/feedback";
import { lessons } from "@/db/schema/content";
import {
  attempts,
  profileTracks,
  sessions,
  unitProgress,
} from "@/db/schema/learning";
import { type Db, type DbOrTx, getDb } from "@/server/db";
import { readBandFacts } from "@/server/lesson-list/band";
import { listableLessonsOf } from "@/server/lesson-list/listable";
import {
  readMinLessons,
  snapshotNumber,
} from "@/server/lesson-list/min-lessons";
import {
  closeStaleTutorLessons,
  readTutorList,
  tutorCellOf,
} from "@/server/lesson-list/tutor";
import { type HouseholdProfile, readHouseholdProfile } from "@/server/profile";
import { hasUnitLessons } from "@/server/seed/open-levels";
import { type LessonRow, readLessonsOfRound } from "@/server/seed/read";
import { aiRestingToday } from "@/server/session/ai-gate";
import {
  appDayStartHourSchema,
  appTimezoneSchema,
  getSettings,
} from "@/server/settings";

const MS_PER_HOUR = 60 * 60 * 1000;
/** 부모 확인 대기 값(정할 것 ㅅ — P12 가 같은 값을 쓴다). */
const PARENT_CHECK_PENDING = "pending";
const MIN_DAYS_KEY = "unit.min_days";
const LESSON_LIST_KINDS: readonly LessonKindRef[] = [
  "assigned",
  "reinforce",
  "alphabet",
  "remedial",
];

const settingSchemas = {
  "session.resume_hours": z.number().positive(),
  "app.timezone": appTimezoneSchema,
  "app.day_start_hour": appDayStartHourSchema,
};

/** 화면이 받는 목록: 'AI 쉬는 중'이라 열 수 없는 수업 번호를 더한 꼴(목록 화면이 읽을 때만 채운다). */
export type LessonListView = ListView & { aiRestLessonIds: readonly string[] };

export type LessonListResult =
  | { kind: "no_profile" }
  | { kind: "placement" }
  | { kind: "list"; view: LessonListView; input: ListInput };

/** 오래 멈춘 세션의 경계(now − session.resume_hours): 이보다 일찍 시작한 진행 세션(배치 평가 아님)은 닫는다. */
async function staleCutoffOf(
  db: DbOrTx,
  profileId: string,
  now: Date,
): Promise<Date> {
  const s = await getSettings(settingSchemas, { db, profileId });
  return new Date(now.getTime() - s["session.resume_hours"] * MS_PER_HOUR);
}

/**
 * 오래 멈춘 세션 닫기(5절 전이 '진행 → 중단' · 8절): 그 프로필의 진행 세션 가운데 배치 평가가 아니고
 * started_at 이 now − session.resume_hours 보다 이른 것을 aborted 로, learning_day 는 지금 학습일로(정할 것 ㄷ).
 * 중단은 완료가 아니라 단원 횟수 · 성적 · 별에 들지 않는다. 닫은 수를 돌려준다.
 * AI 읽기 수업은 상태 행과 함께 닫아야 하므로 먼저 닫는다. 기본 수업을 맺은 뒤 열린 채 남은 것도 그때 닫힌다.
 */
export async function closeStaleSessions({
  db = getDb(),
  profileId,
  now,
}: {
  db?: DbOrTx;
  profileId: string;
  now: Date;
}): Promise<number> {
  const s = await getSettings(settingSchemas, { db, profileId });
  const cutoff = new Date(
    now.getTime() - s["session.resume_hours"] * MS_PER_HOUR,
  );
  const learningDay = learningDayOf(
    now,
    s["app.timezone"],
    s["app.day_start_hour"],
  );
  const tutorClosed = await closeStaleTutorLessons(db, {
    profileId,
    startedBefore: cutoff,
    learningDay,
    at: now,
  });
  const closed = await db
    .update(sessions)
    .set({ status: "aborted", learningDay })
    .where(
      and(
        eq(sessions.profileId, profileId),
        eq(sessions.status, "in_progress"),
        ne(sessions.kind, "placement"),
        lt(sessions.startedAt, cutoff),
      ),
    )
    .returning({ id: sessions.id });
  return tutorClosed + closed.length;
}

/** AI 읽기 수업 세션의 칸과 제목. */
function tutorRefOf(lesson: LessonRow): Pick<SessionLite, "tutor"> {
  const cell = tutorCellOf(lesson);
  return cell ? { tutor: { cell, title: lesson.listTitle } } : {};
}

/** 칸(종류 · 번호)마다 프로필 묶음 변형, 그 칸에 없으면 가장 낮은 변형(정할 것 ㅂ). */
function pickVariant(
  rows: readonly LessonRow[],
  bundle: number,
): LessonCellView[] {
  const byCell = new Map<string, LessonRow[]>();
  for (const row of rows) {
    if (!LESSON_LIST_KINDS.includes(row.kind as LessonKindRef)) continue;
    const key = `${row.kind}:${row.lessonNo}`;
    byCell.set(key, [...(byCell.get(key) ?? []), row]);
  }
  const out: LessonCellView[] = [];
  for (const group of byCell.values()) {
    const sorted = [...group].sort(
      (a, b) => (a.topicVariant ?? 0) - (b.topicVariant ?? 0),
    );
    const row = sorted.find((r) => r.topicVariant === bundle) ?? sorted[0];
    if (!row || row.unit === null) continue;
    out.push({
      unit: row.unit,
      kind: row.kind as LessonKindRef,
      lessonNo: row.lessonNo,
      lessonId: row.id,
      variant: row.topicVariant ?? 0,
      title: row.listTitle,
      newWords: row.newWords,
      unitWords: row.unitWords,
      revision: row.revision,
      correction: row.correction,
    });
  }
  return out;
}

/**
 * 쓰기 6~12 칸마다 가장 늦게 끝낸 첫 세션과 그 초고의 첨삭 상태(plan-p11b 값 11). 그 뒤에 끝낸 둘째 세션이 있는 칸은 넣지 않는다.
 * 첨삭 상태 글이 꼴이 아니면 대기로 본다(밀린 첨삭이 다시 부름).
 */
async function writingDraftsOf(
  db: DbOrTx,
  list: readonly SessionLite[],
): Promise<WritingDraft[]> {
  const latest = new Map<string, SessionLite>();
  const key = (s: SessionLite) =>
    s.ref ? `${s.ref.unit}:${s.ref.kind}:${s.ref.lessonNo}` : "";
  const endOf = (s: SessionLite) => (s.completedAt ?? s.startedAt).getTime();
  for (const s of list) {
    if (s.status !== "completed" || s.writingPart !== "draft" || !s.ref)
      continue;
    const before = latest.get(key(s));
    if (!before || endOf(s) > endOf(before)) latest.set(key(s), s);
  }
  const open = [...latest.values()].filter(
    (d) =>
      !list.some(
        (s) =>
          s.status === "completed" &&
          s.writingPart === "rewrite" &&
          key(s) === key(d) &&
          endOf(s) >= endOf(d),
      ),
  );
  if (open.length === 0) return [];
  const rows = await db
    .select({
      sessionId: attempts.sessionId,
      input: attempts.input,
      aiFeedback: attempts.aiFeedback,
    })
    .from(attempts)
    .where(
      inArray(
        attempts.sessionId,
        open.map((d) => d.id),
      ),
    );
  const lessonOf = await db
    .select({ id: sessions.id, lessonId: sessions.lessonId })
    .from(sessions)
    .where(
      inArray(
        sessions.id,
        open.map((d) => d.id),
      ),
    );
  return open.flatMap((d): WritingDraft[] => {
    const draft = rows.find((r) => {
      if (r.sessionId !== d.id) return false;
      const input = parseAttemptInput(r.input);
      return input?.kind === "draft" && input.step === "final";
    });
    const lessonRowId = lessonOf.find((l) => l.id === d.id)?.lessonId;
    if (!draft || !d.ref || !lessonRowId) return [];
    const state = feedbackStateOf(draft.aiFeedback)?.state ?? "pending";
    return [
      {
        ref: d.ref,
        variant: d.variant ?? 0,
        draftSessionId: d.id,
        lessonRowId,
        kind: d.kind,
        state: state === "pending" ? "awaiting" : state,
      },
    ];
  });
}

/**
 * 수업 목록 자료. 프로필이 없으면 no_profile, 배치 전 영역이면 placement. 먼저 오래 멈춘 세션을 닫는다. band 면 위 띠 막대 재료와 다음 단원에
 * 수업이 있는지까지 읽는다(목록 화면만 — 세션 시작 재판정 · 결과 '다음 수업' · 회화는 '여기부터 해요'만 쓰므로 읽지 않는다). 'AI 쉬는 중' 표지도 그때만 읽는다(상태를
 * 고칠 수 있는 읽기라 거래 안에서는 하지 않는다).
 */
export async function readLessonList(
  options: {
    /** 회화도 같은 목록이다(끝낸 수업 = 완료 세션 = 목표 턴에 닿은 회화, plan-p13b 값 6). */
    area: Area;
    now: Date;
  } & ({ db?: DbOrTx; band?: false } | { db?: Db; band: true }),
): Promise<LessonListResult> {
  const { area, now, band = false } = options;
  const db = options.db ?? getDb();
  const profile = await readHouseholdProfile({ db });
  if (!profile) return { kind: "no_profile" };
  await closeStaleSessions({ db, profileId: profile.id, now });
  const built = await listInputOf({ db, profile, area, band });
  if (built.kind === "placement") return built;
  const view = lessonListState(built.input);
  const aiRestLessonIds = options.band
    ? await aiRestLessonsOf(options.db ?? getDb(), {
        profileId: profile.id,
        area,
        now,
        view,
        input: built.input,
      })
    : [];
  return {
    kind: "list",
    view: { ...view, aiRestLessonIds },
    input: built.input,
  };
}

/** 쉬는 중이면 지금 단원 묶음과 AI 읽기 수업 가운데 AI 가 필요한 수업들(세션을 열 때 막는 판정과 같다). 쉬지 않으면 비운다. */
async function aiRestLessonsOf(
  db: Db,
  {
    profileId,
    area,
    now,
    view,
    input,
  }: {
    profileId: string;
    area: Area;
    now: Date;
    view: ListView;
    input: ListInput;
  },
): Promise<string[]> {
  const items = [...(view.current?.front ?? []), ...(view.current?.back ?? [])];
  if (area === "reading") {
    // 고정 읽기 수업은 AI 를 부르지 않는다. AI 읽기 수업만 쉰다
    const tutor = view.tutor ?? [];
    return tutor.length > 0 &&
      (await aiRestingToday({ profileId, at: now }, { db }))
      ? tutor.map((item) => item.lessonId)
      : [];
  }
  if (items.length === 0) return [];
  if (!(await aiRestingToday({ profileId, at: now }, { db }))) return [];
  if (area === "talk") return items.map((item) => item.lessonId);
  const rows = await db
    .select({ id: lessons.id, content: lessons.content })
    .from(lessons)
    .where(
      inArray(
        lessons.id,
        items.map((item) => item.lessonId),
      ),
    );
  return items
    .filter(({ lessonId, ref }) => {
      const lesson = rows.find((row) => row.id === lessonId)?.content;
      const content = (lesson as { content?: object } | undefined)?.content;
      // 초고를 낸 수업은 둘째 세션(고쳐 쓰기)으로 열려 AI 를 부르지 않는다. '첨삭 못 함'이면 새 초고라 부른다
      const rewrite = input.writingDrafts?.some(
        (d) =>
          d.state !== "failed" &&
          d.ref.unit === ref.unit &&
          d.ref.kind === ref.kind &&
          d.ref.lessonNo === ref.lessonNo,
      );
      return (
        content !== undefined &&
        aiNeededLesson({
          area,
          content,
          ...(rewrite ? { part: "rewrite" as const } : {}),
        })
      );
    })
    .map((item) => item.lessonId);
}

/**
 * 홈 회화 카드의 오늘 이야기 제목(4절 회화 카드 행): 수업 목록에서 '여기부터 해요'인 회화 수업의 제목. 배치 전이거나 '여기부터 해요'가
 * 수업이 아니면 null. 홈은 세션을 닫지 않으므로 목록이 열릴 때 닫힐 진행 세션(오래 멈춤)은 빼고 본다(같은 판정).
 */
export async function readTodayStoryTitle({
  db = getDb(),
  profile,
  now,
}: {
  db?: DbOrTx;
  profile: Pick<HouseholdProfile, "id" | "topicBundle">;
  now: Date;
}): Promise<string | null> {
  const built = await listInputOf({
    db,
    profile,
    area: "talk",
    band: false,
    staleBefore: await staleCutoffOf(db, profile.id, now),
  });
  if (built.kind === "placement") return null;
  return hereStartTitleOf(built.input, lessonListState(built.input));
}

/** 그 영역에 오늘 할 수 있는 새 수업이 남았는가(홈의 '오늘 완료', 4절). 배치 평가 전이면 참이다(아직 할 것이 있다). */
export async function hasNewLessonLeft({
  db = getDb(),
  profile,
  area,
}: {
  db?: DbOrTx;
  profile: Pick<HouseholdProfile, "id" | "topicBundle">;
  area: Area;
}): Promise<boolean> {
  const built = await listInputOf({ db, profile, area, band: false });
  return built.kind === "placement" || newLessonLeft(built.input);
}

/** 목록 입력(ListInput)을 모은다. band 면 위 띠 막대 재료와 다음 단원에 수업이 있는지까지, staleBefore 면 그보다 일찍 시작한 진행 세션(배치 평가 아님)을 뺀다. */
async function listInputOf({
  db,
  profile,
  area,
  band,
  staleBefore,
}: {
  db: DbOrTx;
  profile: Pick<HouseholdProfile, "id" | "topicBundle">;
  area: Area;
  band: boolean;
  staleBefore?: Date;
}): Promise<{ kind: "placement" } | { kind: "list"; input: ListInput }> {
  const [track] = await db
    .select()
    .from(profileTracks)
    .where(
      and(
        eq(profileTracks.profileId, profile.id),
        eq(profileTracks.area, area),
      ),
    );
  if (!track || track.level === null || track.unit === null)
    return { kind: "placement" };
  const level = track.level;
  const unit = track.unit;

  const rounds = await db
    .select()
    .from(unitProgress)
    .where(
      and(
        eq(unitProgress.profileId, profile.id),
        eq(unitProgress.area, area),
        eq(unitProgress.level, level),
      ),
    );
  const current = rounds
    .filter((r) => r.unit === unit)
    .sort((a, b) => b.round - a.round)[0];
  if (!current)
    throw new Error(`지금 단원 회차가 없다: ${area} ${level} ${unit}`);
  const unitsPassed = [
    ...new Set(
      rounds
        .filter((r) => r.passedAt !== null && r.unit < unit)
        .map((r) => r.unit),
    ),
  ].sort((a, b) => a - b);

  // 수업 칸: 지금 단원과 통과한 단원(그 회차의 시작 개정으로 고른 판, 시작한 뒤에 더한 수업은 처음 들어온 판)
  const bundle = Number(profile.topicBundle);
  const lessonsByUnit: Record<number, LessonCellView[]> = {};
  for (const u of [...unitsPassed, unit]) {
    const round =
      u === unit
        ? current
        : rounds
            .filter((r) => r.unit === u)
            .sort((a, b) => b.round - a.round)[0];
    const startRevision = round?.startRevision ?? current.startRevision;
    lessonsByUnit[u] = pickVariant(
      listableLessonsOf(
        area,
        await readLessonsOfRound(
          { area, level, unit: u, startRevision },
          { db },
        ),
      ),
      bundle,
    );
  }

  // 이 단계 세션(수업 칸이 있는 것은 칸을 잇는다)
  const rows = await db
    .select({ session: sessions, lesson: lessons })
    .from(sessions)
    .leftJoin(lessons, eq(sessions.lessonId, lessons.id))
    .where(
      and(
        eq(sessions.profileId, profile.id),
        eq(sessions.area, area),
        eq(sessions.level, level),
        inArray(sessions.status, ["in_progress", "completed"]),
      ),
    );
  const live = staleBefore
    ? rows.filter(
        ({ session }) =>
          !(
            session.status === "in_progress" &&
            session.kind !== "placement" &&
            session.startedAt < staleBefore
          ),
      )
    : rows;
  const sessionsLite: SessionLite[] = live.map(({ session, lesson }) => ({
    id: session.id,
    status: session.status,
    kind: session.kind,
    ...(lesson &&
    lesson.unit !== null &&
    LESSON_LIST_KINDS.includes(lesson.kind as LessonKindRef)
      ? {
          ref: {
            unit: lesson.unit,
            kind: lesson.kind as LessonKindRef,
            lessonNo: lesson.lessonNo,
          },
          variant: lesson.topicVariant ?? 0,
        }
      : {}),
    ...(session.kind === TUTOR_KIND && lesson ? tutorRefOf(lesson) : {}),
    ...(session.seedRevision !== null
      ? { seedRevision: session.seedRevision }
      : {}),
    startedAt: session.startedAt,
    completedAt: session.completedAt,
    unit: session.unit,
    learningDay: session.learningDay,
    ...(session.writingPart ? { writingPart: session.writingPart } : {}),
  }));
  const writingDrafts =
    area === "writing" ? await writingDraftsOf(db, sessionsLite) : [];

  // 잠긴 다음 단원 수(plan 값 1 끝 문단, 정할 것 ㅇ — 단어 · 성적 조건은 P12). 규칙은 readMinLessons(부모 화면과 한 곳) · unitGateOf
  const minLessons = await readMinLessons({
    db,
    round: current,
    cells: lessonsByUnit[unit] ?? [],
  });
  const available = lessonSlotCount(lessonsByUnit[unit] ?? []);
  const gate = unitGateOf({
    unit,
    roundStartedAt: current.startedAt,
    minLessons,
    minDays: snapshotNumber(current.settingsSnapshot, MIN_DAYS_KEY),
    sessions: sessionsLite,
  });

  const state: ListState =
    current.parentCheck === PARENT_CHECK_PENDING
      ? "parent_check"
      : track.nextLevelPending
        ? "next_level_pending"
        : track.graduated
          ? "graduated"
          : "normal";

  const tutor = await readTutorList(db, {
    profileId: profile.id,
    area,
    level,
  });
  const input: ListInput = {
    area,
    level,
    unit,
    roundStartedAt: current.startedAt,
    currentPassed: current.passedAt !== null,
    unitsPassed,
    lessonsByUnit,
    sessions: sessionsLite,
    gate,
    state,
    feedbackReady: writingDrafts
      .filter((d) => d.state === "ready")
      .map((d) => d.ref),
    writingDrafts,
    remedialIssued: [],
    practice: [],
    reviewDue: false,
    unitsPerLevel: UNITS_PER_LEVEL,
    lessonsShort: lessonsShort({ available, min: minLessons }),
    ...(tutor ? { tutor } : {}),
    ...(band
      ? {
          bandFacts: await readBandFacts({
            db,
            profileId: profile.id,
            area,
            level,
            unit,
            rounds,
            current,
            minLessons,
            available,
          }),
          nextUnitEmpty:
            unit < UNITS_PER_LEVEL &&
            !(await hasUnitLessons({ area, level, unit: unit + 1 }, { db })),
        }
      : {}),
  };
  return { kind: "list", input };
}
