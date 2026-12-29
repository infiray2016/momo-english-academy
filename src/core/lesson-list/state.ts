// 수업 목록 상태 · 세션 시작 재판정(4절 수업 목록 표 · 3.2 수업 목록 · 다시 하기 · 안 해 본 수업 · 연습 수업 · AC-2b · AC-2d,
// plan-p10b 파일별 값 1 · 위험 3). DB · 시계를 가져오지 않는다 — 회차 시작 시각 · 세션은 부르는 쪽(서버)이 넘긴다.
// 목록(lessonListState)과 재판정(judgeLessonStart)은 같은 ListInput 과 같은 도우미를 써서 '화면에 보인 것 = 열리는 것'이다.
// P10 의 서버는 gate 의 수업 수 · 학습일과 state 만 채우고 feedbackReady · levelTest · remedialIssued · practice · reviewDue ·
// gate.wordsShort · scoreShort 는 빈 값이다(P11 · P12 가 채운다).
// 쓰기 6단계 이상 두 세션(plan-p11b 값 11 · 정할 것 ㄱ · 13절 C79): 첫 세션(초고)만 끝난 칸은 남은 수업이고 둘째 세션(고쳐 쓰기)이 끝나야
// 끝낸 수업이다. 첨삭이 오면 시작 판정이 둘째 세션을 열고(그 첫 세션의 수업 행 · 종류), 대기면 feedback_pending, 못 함이면 새 첫 세션.
// 잠긴 단원 수의 정규 수업 수는 첫 세션으로 센다(둘째 세션은 빼고, 학습일은 둘 다). P12 단원 통과 판정이 같은 규칙을 쓴다.
// 위 띠(UI · UX 묶음 3 · 4절 수업 목록 '첫 화면' 행 R-13 · [승인 UX2] · AC-2d): 단원 5칸과 지금 단원 막대 둘(읽기 · 쓰기 · 말하기는 아는 단어 ·
// 최근 성적, 회화는 아는 단어 · 끝낸 대화 · 친한 정도)을 그린다. 홈 카드에서 옮겨 왔다. 셈 재료(BandFacts)는 서버(lesson-list/band.ts)가
// 채우고, 그 영역에 끝낸 세션이 없으면 막대를 숨긴다(R-13 — 홈 첫 사용 꼴과 같은 뜻).
// AI 읽기 수업(읽기 수업을 앱으로 spec 물음 1 · 13절 C359): 고정 수업과 따로 놓는 묶음이고 단원의 잠금 · 통과 · 최소 수업 수에 들지 않는다.
// 서버가 tutor 를 넘길 때만 목록에 나온다. 고정 수업의 셈은 이 종류를 '하던 수업'으로만 본다(한 영역에서 하던 수업은 하나).
import type { Area } from "@/core/seed/structure";

export type LessonKindRef = "assigned" | "reinforce" | "alphabet" | "remedial";
export type LessonRef = { unit: number; kind: LessonKindRef; lessonNo: number };
export type LessonCellView = LessonRef & {
  lessonId: string;
  variant: number;
  title: string;
  newWords: string[];
  unitWords: string[];
  revision: number;
  correction: number;
};
export type SessionKind =
  | "regular"
  | "remedial"
  | "practice"
  | "untried"
  | "retry"
  | "review"
  | "level_test"
  | "placement"
  | "tutor";
/** AI 읽기 수업 하나. 글을 고치면 lessonId 가 바뀌므로 같은 수업인지는 칸 키(cell)로 가른다. */
export type TutorCell = { cell: string; lessonId: string; title: string };
/** 이 영역 · 이 단계의 세션(서버가 고름). */
export type SessionLite = {
  id: string;
  status: "in_progress" | "completed" | "archived" | "aborted";
  kind: SessionKind;
  ref?: LessonRef;
  variant?: number;
  seedRevision?: number;
  startedAt: Date;
  /** 끝낸 시각('이 회차에서 끝냄'의 경계 — 홈과 같게 끝낸 시각으로, 검토 review-p10-4-code M-3). */
  completedAt?: Date | null;
  /** 세션의 단원(수업 칸이 없는 세션도 단원 수에 쓴다). */
  unit?: number | null;
  learningDay?: string | null;
  /** 쓰기 6~12 세션(첫 세션 draft · 둘째 세션 rewrite, sessions.writing_part). 없으면 그 밖 세션. */
  writingPart?: "draft" | "rewrite";
  /** AI 읽기 수업의 칸과, 그 세션이 연 글의 제목. */
  tutor?: Pick<TutorCell, "cell" | "title">;
};

/** 지금 단계 쓰기의 끝난 첫 세션 하나와 그 초고의 첨삭 상태(둘째 세션이 끝난 칸은 넣지 않는다 — 서버가 채움). */
export type WritingDraft = {
  ref: LessonRef;
  variant: number;
  draftSessionId: string;
  /** 첫 세션의 수업 행(둘째 세션이 같은 행 · 판을 쓴다 — 5절). */
  lessonRowId: string;
  kind: SessionKind;
  state: "awaiting" | "ready" | "failed";
};
export type UnitGate = {
  remainingLessons: number;
  remainingDays: number;
  wordsShort?: boolean;
  scoreShort?: boolean;
};
export type ListState =
  | "normal"
  | "practice"
  | "parent_check"
  | "next_level_pending"
  | "graduated";

/** 단원 칸: 통과 · 지금 · 남음. */
export type UnitCell = "passed" | "current" | "upcoming";
/** 최근 성적 칸: 기준 넘음 · 못 넘음 · 빈 칸. */
export type RecentCell = "pass" | "miss" | "empty";

/** 위 띠 막대 재료(서버가 채운다 — lesson-list/band.ts). */
export type BandFacts = {
  /** 그 영역에서 배치 평가 말고 끝낸 세션이 있는가(없으면 막대를 숨긴다, R-13). */
  finished: boolean;
  /** 이 단계에서 통과한 회차가 있는 단원. */
  passedUnits: number[];
  /** 아는 단어 n / 지금 단원 단어 수(3.2 — 읽기 · 말하기 '알아봄', 쓰기 '씀', 회화 '말함'). */
  known: { n: number; of: number };
  /** 읽기 · 쓰기 · 말하기: 최근 정규 수업 칸(오래된 것부터). */
  recent?: RecentCell[];
  /** 회화: 끝낸 대화 n / 최소 수업 수. 지금 단원의 수업이 그보다 적으면 채울 수 없는 수라 min 이 없다(lessonsShort). */
  talks?: { done: number; min?: number };
  /** 회화: 친한 정도 n / talk.friendship_max 와 이름 자리(고르기 전 null — '선생님'). */
  friendship?: { n: number; max: number; teacherName: string | null };
};

/** 위 띠 막대 둘(회화는 셋째로 친한 정도). */
export type BandBars =
  | { kind: "lesson"; known: BandFacts["known"]; recent: RecentCell[] }
  | {
      kind: "talk";
      known: BandFacts["known"];
      talks: NonNullable<BandFacts["talks"]>;
      friendship: NonNullable<BandFacts["friendship"]>;
    };

export type ListInput = {
  area: Area;
  level: number;
  unit: number;
  /** 지금 단원 회차의 시작 시각(unit_progress.started_at) — '이 회차에서 끝냄'을 가른다. */
  roundStartedAt: Date;
  /**
   * 지금 단원 회차를 통과했는가(unit_progress.passed_at — 단계 평가 대기 · 다음 단계 준비 중 · 졸업).
   * 통과했으면 지금 단원의 수업도 지난 단원처럼 끝낸 것은 다시 하기, 안 한 것은 안 해 본 수업이다(3.2, 검토 I-1).
   */
  currentPassed: boolean;
  unitsPassed: number[];
  /** 단원 번호 → 프로필 변형으로 고른 수업 칸(서버가 readLessonsOfRound 로). */
  lessonsByUnit: Record<number, LessonCellView[]>;
  sessions: SessionLite[];
  gate: UnitGate;
  state: ListState;
  feedbackReady: LessonRef[];
  levelTest?: { ready: boolean };
  remedialIssued: LessonRef[];
  practice: LessonCellView[];
  reviewDue: boolean;
  unitsPerLevel: number;
  /** 쓰기 6~12 첫 세션 · 첨삭 상태(그 밖 영역 · 단계는 비움). feedbackReady 는 이 가운데 ready 의 ref 다. */
  writingDrafts?: WritingDraft[];
  /** 지금 단원에 있는 수업이 최소 수업 수보다 적은가(lessonsShort). */
  lessonsShort?: boolean;
  /** 다음 단원에 수업이 하나도 없는가(목록 화면을 그릴 때만 채운다). */
  nextUnitEmpty?: boolean;
  /** 위 띠 막대 재료(서버가 채움). 없으면 단원 칸은 지난 통과 단원으로 그리고 막대는 숨긴다. */
  bandFacts?: BandFacts;
  /** 지금 단계의 AI 읽기 수업(놓는 차례대로). 스위치가 꺼져 있거나 그 단계에 수업이 없으면 없다. */
  tutor?: {
    lessons: TutorCell[];
    /** 지금 단계에 고정 수업이 하나라도 있는가. */
    hasFixed: boolean;
  };
};

export type LessonItem = {
  ref: LessonRef;
  lessonId: string;
  title: string;
  done: boolean;
  inProgress: boolean;
  remedial?: true;
  /** 통과한 지금 단원의 안 한 수업(3.2 '안 해 본 수업'). */
  untried?: true;
};
export type TutorItem = {
  lessonId: string;
  title: string;
  done: boolean;
  inProgress: boolean;
};
export type TopItem =
  | {
      kind: "resume";
      sessionId: string;
      ref?: LessonRef;
      tutor?: SessionLite["tutor"];
    }
  | { kind: "feedback"; ref: LessonRef; lessonId?: string }
  | { kind: "level_test" };
export type HereStart =
  | { kind: "resume"; sessionId: string }
  | { kind: "feedback"; ref: LessonRef }
  | { kind: "level_test" }
  | { kind: "lesson"; ref: LessonRef }
  | { kind: "review" }
  | { kind: "practice"; ref: LessonRef; variant: number }
  | { kind: "tutor"; lessonId: string };
export type LockLine =
  | { kind: "lessons"; n: number }
  | { kind: "days"; n: number }
  /** 다음 단원에 수업이 아직 없거나 지금 단원의 수업이 모자란다. 어떤 조건을 채워도 열리지 않으므로 다른 줄보다 앞선다. */
  | { kind: "preparing" }
  | { kind: "words" }
  | { kind: "score" };

export type ListView = {
  /** 위 띠: 지금 단계 · 단원 · 단원 5칸 · 막대(끝낸 세션이 없으면 null). */
  band: {
    level: number;
    unit: number;
    cells: UnitCell[];
    bars: BandBars | null;
  };
  /** 지금 단원 묶음(앞줄 보강 · 배정 · 알파벳, 뒷줄 다지기). 부모 확인 대기면 비움(안내가 그 자리). */
  current: { front: LessonItem[]; back: LessonItem[] } | null;
  top: TopItem[];
  hereStart: HereStart | null;
  /** 잠긴 다음 단원 한 장(지금 단원이 마지막이면 비움, 정할 것 ㅎ). */
  lockedNext: { unit: number; line: LockLine | null } | null;
  /** '지난 수업 다시 하기' 한 장이 있는가. */
  past: boolean;
  practice: LessonItem[];
  notice: "parent_check" | "next_level_pending" | null;
  /** 할 수업이 하나도 없는 목록이다. 다른 안내(notice)가 있으면 두지 않는다. */
  empty?: true;
  /** AI 읽기 수업 묶음(ListInput.tutor 가 있을 때만). */
  tutor?: TutorItem[];
};

/** 정규 수업으로 끝낸 것으로 보는 세션 종류(그 칸을 '해 봤다'). */
const TRIED_KINDS: ReadonlySet<SessionKind> = new Set([
  "regular",
  "retry",
  "untried",
]);
/** 지금 단원 새 수업 후보 · 잠긴 단원 한 줄을 두지 않는 상태(4절 — 부모 확인 대기 · 다음 단계 준비 중 · 졸업). */
const PAUSED_STATES: ReadonlySet<ListState> = new Set([
  "parent_check",
  "next_level_pending",
  "graduated",
]);

const sameRef = (a: LessonRef | undefined, b: LessonRef): boolean =>
  a !== undefined &&
  a.unit === b.unit &&
  a.kind === b.kind &&
  a.lessonNo === b.lessonNo;

const refOf = (c: LessonCellView): LessonRef => ({
  unit: c.unit,
  kind: c.kind,
  lessonNo: c.lessonNo,
});

/** 진행 중 세션(배치 · 단계 평가 밖 — 수업 세션). */
function inProgressLesson(input: ListInput): SessionLite | undefined {
  return input.sessions.find(
    (s) =>
      s.status === "in_progress" && (s.ref !== undefined || s.kind === "tutor"),
  );
}

/** 끝낸 시각(없으면 시작 시각)이 회차 시작 뒤인가. */
const inRound = (s: SessionLite, roundStartedAt: Date): boolean =>
  (s.completedAt ?? s.startedAt) >= roundStartedAt;

/**
 * 이 칸을 끝낸 적이 있는가 — 통과 전 지금 단원은 이 회차에서(끝낸 시각 ≥ 회차 시작), 지난 단원 · 통과한 지금 단원은 언제든.
 * 쓰기 6~12 첫 세션(초고)은 끝낸 수업이 아니다 — 둘째 세션이 끝나야 한다(값 11).
 */
function triedRef(input: ListInput, ref: LessonRef): boolean {
  const sinceRound = ref.unit === input.unit && !input.currentPassed;
  return input.sessions.some(
    (s) =>
      s.status === "completed" &&
      s.writingPart !== "draft" &&
      TRIED_KINDS.has(s.kind) &&
      sameRef(s.ref, ref) &&
      (!sinceRound || inRound(s, input.roundStartedAt)),
  );
}

/** 그 칸의 쓰기 첫 세션 · 첨삭 상태(없으면 undefined). */
const draftOf = (input: ListInput, ref: LessonRef) =>
  input.writingDrafts?.find((d) => sameRef(d.ref, ref));

function issued(input: ListInput, ref: LessonRef): boolean {
  return input.remedialIssued.some((r) => sameRef(r, ref));
}

function remedialDone(input: ListInput, ref: LessonRef): boolean {
  return input.sessions.some(
    (s) =>
      s.status === "completed" &&
      s.kind === "remedial" &&
      sameRef(s.ref, ref) &&
      inRound(s, input.roundStartedAt),
  );
}

function itemOf(input: ListInput, c: LessonCellView): LessonItem {
  const ref = refOf(c);
  const going = inProgressLesson(input);
  const remedial = c.kind === "remedial";
  const done = remedial ? remedialDone(input, ref) : triedRef(input, ref);
  const untried =
    !remedial && !done && input.currentPassed && ref.unit === input.unit;
  return {
    ref,
    lessonId: c.lessonId,
    title: c.title,
    done,
    inProgress: sameRef(going?.ref, ref),
    ...(remedial ? { remedial: true as const } : {}),
    ...(untried ? { untried: true as const } : {}),
  };
}

const byNo = (a: LessonCellView, b: LessonCellView) => a.lessonNo - b.lessonNo;

/** 단원을 열면 바로 보이는 수업의 수. 보강은 발급된 때에만 보이므로 세지 않고, 주제 변형은 같은 칸(종류 · 번호) 하나로 센다. */
export const lessonSlotCount = (
  cells: readonly { kind: string; lessonNo: number }[],
): number =>
  new Set(
    cells
      .filter((c) => c.kind !== "remedial")
      .map((c) => `${c.kind}:${c.lessonNo}`),
  ).size;

/** 단원에 있는 수업이 최소 수업 수보다 적은가. 그러면 최소 수업 수를 채울 수 없으므로 아이 화면과 부모 화면 모두 그 수를 말하지 않는다. */
export const lessonsShort = ({
  available,
  min,
}: {
  available: number;
  min: number;
}): boolean => available < min;

/** 잠긴 다음 단원 한 줄: 수업 수 → 학습일 → 단어 → 성적 가운데 맨 앞 하나(4절). */
function lockLine(gate: UnitGate): LockLine | null {
  if (gate.remainingLessons > 0)
    return { kind: "lessons", n: gate.remainingLessons };
  if (gate.remainingDays > 0) return { kind: "days", n: gate.remainingDays };
  if (gate.wordsShort) return { kind: "words" };
  if (gate.scoreShort) return { kind: "score" };
  return null;
}

/** 수업 목록 상태(4절 수업 목록 표 · 3.2). */
export function lessonListState(input: ListInput): ListView {
  const cells = input.lessonsByUnit[input.unit] ?? [];
  const remedials = cells
    .filter((c) => c.kind === "remedial" && issued(input, refOf(c)))
    .sort(byNo);
  const regularFront = cells
    .filter((c) => c.kind === "assigned" || c.kind === "alphabet")
    .sort(byNo);
  const back = cells.filter((c) => c.kind === "reinforce").sort(byNo);
  const frontItems = [...remedials, ...regularFront].map((c) =>
    itemOf(input, c),
  );
  const backItems = back.map((c) => itemOf(input, c));

  const { tutor } = input;
  const inProgress = inProgressLesson(input);
  // 스위치를 끈 뒤에 남은 AI 읽기 수업은 보이지 않는다(다른 수업을 시작하면 닫힌다)
  const going = inProgress?.kind === "tutor" && !tutor ? undefined : inProgress;
  const tutorItems = tutor?.lessons.map(
    (c): TutorItem => ({
      lessonId: c.lessonId,
      title: c.title,
      done: input.sessions.some(
        (s) => s.status === "completed" && s.tutor?.cell === c.cell,
      ),
      inProgress: going?.tutor?.cell === c.cell,
    }),
  );
  const tutorOnly = tutor !== undefined && !tutor.hasFixed;
  const top: TopItem[] = [
    ...(going
      ? [
          {
            kind: "resume" as const,
            sessionId: going.id,
            ...(going.ref ? { ref: going.ref } : {}),
            ...(going.tutor ? { tutor: going.tutor } : {}),
          },
        ]
      : []),
    ...input.feedbackReady.map((ref) => {
      const lessonId = draftOf(input, ref)?.lessonRowId;
      return {
        kind: "feedback" as const,
        ref,
        ...(lessonId ? { lessonId } : {}),
      };
    }),
    ...(input.levelTest?.ready ? [{ kind: "level_test" as const }] : []),
  ];

  // 부모 확인 대기 · 다음 단계 준비 중 · 졸업 · 지금 단원 통과(단계 평가 대기)에는 지금 단원의 새 수업 후보가 없다 —
  // '여기부터 해요'는 하던 수업 · 첨삭 · 단계 평가만, 잠긴 단원 한 줄도 없다(열 조건을 부모 · 다음 단계가 정함, 컨트롤러 해석)
  const paused = PAUSED_STATES.has(input.state) || input.currentPassed;
  const practiceItems = input.practice.map((c) => itemOf(input, c));
  let hereStart: HereStart | null = null;
  if (going) hereStart = { kind: "resume", sessionId: going.id };
  else if (input.feedbackReady[0])
    hereStart = { kind: "feedback", ref: input.feedbackReady[0] };
  else if (input.levelTest?.ready) hereStart = { kind: "level_test" };
  else if (tutorOnly) {
    const next = tutorItems?.find((i) => !i.done);
    if (next) hereStart = { kind: "tutor", lessonId: next.lessonId };
  } else if (!paused) {
    // 첨삭을 기다리거나 온 칸은 새 수업 후보가 아니다(온 것은 맨 위 '첨삭 보기')
    const open = (i: LessonItem) =>
      !i.done &&
      !["awaiting", "ready"].includes(draftOf(input, i.ref)?.state ?? "");
    const next =
      frontItems.find((i) => i.remedial && open(i)) ??
      frontItems.find((i) => !i.remedial && open(i)) ??
      backItems.find(open);
    if (next) hereStart = { kind: "lesson", ref: next.ref };
    else if (input.state === "practice" && input.reviewDue)
      hereStart = { kind: "review" };
    else {
      const practice = input.practice.find((_c, i) => !practiceItems[i]?.done);
      if (practice)
        hereStart = {
          kind: "practice",
          ref: refOf(practice),
          variant: practice.variant,
        };
    }
  }

  const notice =
    input.state === "parent_check" || input.state === "next_level_pending"
      ? input.state
      : null;
  const empty =
    notice === null &&
    [frontItems, backItems, practiceItems, tutorItems ?? []].every(
      (items) => items.length === 0,
    );
  return {
    band: {
      level: input.level,
      unit: input.unit,
      cells: unitCellsOf({
        unit: input.unit,
        unitsPerLevel: input.unitsPerLevel,
        passedUnits: input.bandFacts?.passedUnits ?? input.unitsPassed,
      }),
      // 고정 수업이 없는 단계에는 셀 단어와 성적이 없다
      bars: tutorOnly ? null : bandBarsOf(input.area, input.bandFacts),
    },
    current:
      input.state === "parent_check"
        ? null
        : { front: frontItems, back: backItems },
    top,
    hereStart,
    // 고정 수업이 없는 단계에서는 'n개를 더 하면 열려요'가 할 수 없는 일이라 두지 않는다
    lockedNext:
      !tutorOnly && input.unit < input.unitsPerLevel
        ? {
            unit: input.unit + 1,
            // 단어 익히기 상태는 안내가 따로 있어 한 줄을 다시 쓰지 않는다(4절 단어 익히기 행, 검토 M-2)
            line:
              paused || input.state === "practice"
                ? null
                : input.nextUnitEmpty || input.lessonsShort
                  ? { kind: "preparing" }
                  : lockLine(input.gate),
          }
        : null,
    past: input.unitsPassed.length > 0,
    practice: practiceItems,
    notice,
    ...(empty ? { empty: true as const } : {}),
    ...(tutorItems ? { tutor: tutorItems } : {}),
  };
}

/**
 * 지금 단계에 오늘 할 수 있는 새 수업이 남았는가(4절 '오늘 완료' 행의 '그날 할 수 있는 새 수업'): 지금 단원의 정규 · 연습 수업과 AI 읽기 수업
 * 가운데 끝내지 않은 것. 첨삭을 기다리는 글은 오늘 이어 할 수 없어 들지 않는다.
 */
export function newLessonLeft(input: ListInput): boolean {
  const { current, practice, tutor } = lessonListState(input);
  return (
    [...(current?.front ?? []), ...(current?.back ?? []), ...practice].some(
      (i) => !i.done && draftOf(input, i.ref)?.state !== "awaiting",
    ) || (tutor ?? []).some((i) => !i.done)
  );
}

/** 단원 칸(4절 '첫 화면' 행 — 단계 안 단원 칸 수): 지금 단원은 current, 통과한 회차가 있는 단원은 passed, 나머지는 upcoming. */
export function unitCellsOf({
  unit,
  unitsPerLevel,
  passedUnits,
}: {
  unit: number;
  unitsPerLevel: number;
  passedUnits: readonly number[];
}): UnitCell[] {
  return Array.from({ length: unitsPerLevel }, (_, i) => {
    const u = i + 1;
    if (u === unit) return "current";
    return passedUnits.includes(u) ? "passed" : "upcoming";
  });
}

/**
 * 최근 성적 칸(4절 '첫 화면' 행 · 3.7): 이 단원 회차에서 끝낸 정규 수업(최근 것부터)에서 점수 없는 세션과 쓰기 둘째 세션(고쳐 쓰기)을
 * 빼고 최근 windowSize 개를 오래된 것부터 놓는다. 기준(pass) 이상이면 pass, 아니면 miss, 남는 칸은 empty(수업 하나 = 첫 세션 점수).
 */
export function recentCellsOf({
  sessions,
  windowSize,
  pass,
}: {
  sessions: readonly { score: number | null; writingPart?: string | null }[];
  windowSize: number;
  pass: number;
}): RecentCell[] {
  const last = sessions
    .flatMap((s) =>
      s.score !== null && s.writingPart !== "rewrite" ? [s.score] : [],
    )
    .slice(0, windowSize)
    .reverse();
  return Array.from({ length: windowSize }, (_, i) => {
    const score = last[i];
    if (score === undefined) return "empty";
    return score >= pass ? "pass" : "miss";
  });
}

/** 위 띠 막대(R-13): 재료가 없거나 그 영역에 끝낸 세션이 없으면 null(막대를 숨김). 회화는 끝낸 대화 · 친한 정도까지 있어야 그린다. */
export function bandBarsOf(
  area: Area,
  facts: BandFacts | undefined,
): BandBars | null {
  if (!facts?.finished) return null;
  if (area === "talk") {
    if (!facts.talks || !facts.friendship) return null;
    return {
      kind: "talk",
      known: facts.known,
      talks: facts.talks,
      friendship: facts.friendship,
    };
  }
  return { kind: "lesson", known: facts.known, recent: facts.recent ?? [] };
}

/**
 * '여기부터 해요' 수업의 제목(4절 홈 회화 카드 행 — 오늘 이야기 제목): 새 수업 · 연습이면 그 칸, 하던 수업이면 그 세션의 칸 제목.
 * 첨삭 · 단계 평가 · 복습이거나 '여기부터 해요'가 없으면 null.
 */
export function hereStartTitleOf(
  input: ListInput,
  view: ListView,
): string | null {
  const here = view.hereStart;
  if (!here) return null;
  let ref: LessonRef | undefined;
  let cells: readonly LessonCellView[] = [];
  if (here.kind === "lesson") {
    ref = here.ref;
    cells = input.lessonsByUnit[here.ref.unit] ?? [];
  } else if (here.kind === "practice") {
    ref = here.ref;
    cells = input.practice.filter((c) => c.variant === here.variant);
  } else if (here.kind === "resume") {
    const top = view.top.find(
      (t) => t.kind === "resume" && t.sessionId === here.sessionId,
    );
    ref = top?.kind === "resume" ? top.ref : undefined;
    cells = ref ? (input.lessonsByUnit[ref.unit] ?? []) : [];
  }
  if (!ref) return null;
  const target = ref;
  return cells.find((c) => sameRef(refOf(c), target))?.title ?? null;
}

export type PastItem = {
  ref: LessonRef;
  lessonId: string;
  title: string;
  mark: "retry" | "untried";
};

/** 지난 단원의 수업(배정 · 알파벳 · 다지기, 번호 차례): 끝낸 적 있음 retry · 없음 untried(3.2 '안 해 본 수업'). */
export function pastUnits(input: ListInput, unit: number): PastItem[] {
  const cells = (input.lessonsByUnit[unit] ?? [])
    .filter((c) => c.kind !== "remedial")
    .sort(byNo);
  return cells.map((c) => ({
    ref: refOf(c),
    lessonId: c.lessonId,
    title: c.title,
    mark: triedRef(input, refOf(c)) ? "retry" : "untried",
  }));
}

export type StartJudgement =
  | {
      ok: true;
      kind: "regular" | "retry" | "untried" | "remedial" | "practice";
      /** 쓰기 6~12 둘째 세션(첨삭이 옴) — 그 첫 세션의 수업 행 · 판 그대로 연다. */
      part?: "rewrite";
      draftSessionId?: string;
      lessonRowId?: string;
      variantRule: "profile" | "first_session";
      /** retry 의 처음 변형(그 칸을 처음 끝낸 세션의 변형). */
      firstVariant?: number;
      /** 그 칸을 처음 끝낸 세션의 시드 개정(retry 의 판 고르기). */
      firstRevision?: number;
      resume?: string;
      abort?: string;
    }
  | {
      ok: false;
      reason:
        | "not_placed"
        | "beyond_seed"
        | "other_level"
        | "locked_unit"
        | "not_issued"
        | "paused"
        | "unknown"
        // 쓰기 6~12 첫 세션의 첨삭을 기다리는 중(서버 액션이 한 번 더 부른 뒤 다시 판정)
        | "feedback_pending";
      draftSessionId?: string;
    };

/**
 * 세션 시작 재판정(plan-p10b 값 1). 거부: 배치 전 · 시드 범위 밖 · 다른 단계 · 지금 단원보다 뒤 · 발급 안 된 보강 · 연습 ·
 * 통과 전 지금 단원의 새 수업인데 부모 확인 대기('paused' — plan 의 까닭 목록에 더함) · 없는 칸.
 * 통과한 지금 단원은 지난 단원처럼 끝낸 것 retry · 안 한 것 untried(3.2).
 * 진행 세션과 같은 칸이면 resume, 다른 진행 세션이 있으면 abort(부르는 쪽이 확인을 받았을 때만 닫는다).
 */
export function judgeLessonStart(
  input: ListInput,
  chosen: {
    level: number;
    ref: LessonRef;
    variant?: number;
    practice?: boolean;
  },
  ctx: { seedThrough: number; placed: boolean },
): StartJudgement {
  if (!ctx.placed) return { ok: false, reason: "not_placed" };
  if (chosen.level > ctx.seedThrough)
    return { ok: false, reason: "beyond_seed" };
  if (chosen.level !== input.level) return { ok: false, reason: "other_level" };
  const { ref } = chosen;
  const isCurrent = ref.unit === input.unit;
  if (ref.unit > input.unit) return { ok: false, reason: "locked_unit" };
  if (!isCurrent && !input.unitsPassed.includes(ref.unit))
    return { ok: false, reason: "locked_unit" };
  const exists = (input.lessonsByUnit[ref.unit] ?? []).some((c) =>
    sameRef(refOf(c), ref),
  );
  if (!exists) return { ok: false, reason: "unknown" };

  const going = inProgressLesson(input);
  // 쓰기 6~12: 첨삭이 오면 둘째 세션, 대기면 기다림(하던 세션이 그 칸이면 이어 한다), 못 함이면 새 첫 세션(아래 그대로)
  const draft = draftOf(input, ref);
  if (draft && !chosen.practice && !(going && sameRef(going.ref, ref))) {
    if (draft.state === "awaiting")
      return {
        ok: false,
        reason: "feedback_pending",
        draftSessionId: draft.draftSessionId,
      };
    if (draft.state === "ready")
      return {
        ok: true,
        kind: TRIED_KINDS.has(draft.kind)
          ? (draft.kind as "regular" | "retry" | "untried")
          : "regular",
        part: "rewrite",
        draftSessionId: draft.draftSessionId,
        lessonRowId: draft.lessonRowId,
        variantRule: "profile",
        ...(going ? { abort: going.id } : {}),
      };
  }

  let kind: Extract<StartJudgement, { ok: true }>["kind"];
  if (chosen.practice) {
    const offered =
      isCurrent &&
      input.state === "practice" &&
      input.practice.some(
        (c) =>
          sameRef(refOf(c), ref) &&
          (chosen.variant === undefined || c.variant === chosen.variant),
      );
    if (!offered) return { ok: false, reason: "not_issued" };
    kind = "practice";
  } else if (ref.kind === "remedial") {
    if (!isCurrent || !issued(input, ref))
      return { ok: false, reason: "not_issued" };
    kind = "remedial";
  } else if (triedRef(input, ref)) {
    kind = "retry";
  } else if (isCurrent && !input.currentPassed) {
    // 안전망: 부모 확인 대기(통과 전)에는 새 정규 수업을 열지 않는다(목록도 묶음을 숨김)
    if (input.state === "parent_check") return { ok: false, reason: "paused" };
    kind = "regular";
  } else {
    kind = "untried";
  }

  const first = input.sessions
    .filter(
      (s) =>
        s.status === "completed" &&
        TRIED_KINDS.has(s.kind) &&
        sameRef(s.ref, ref),
    )
    .sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime())[0];
  return {
    ok: true,
    kind,
    variantRule: kind === "retry" ? "first_session" : "profile",
    ...(kind === "retry" && first?.variant !== undefined
      ? { firstVariant: first.variant }
      : {}),
    ...(kind === "retry" && first?.seedRevision !== undefined
      ? { firstRevision: first.seedRevision }
      : {}),
    ...(going && sameRef(going.ref, ref) ? { resume: going.id } : {}),
    ...(going && !sameRef(going.ref, ref) ? { abort: going.id } : {}),
  };
}

export type TutorJudgement =
  | {
      ok: true;
      /** 그 칸의 지금 판. 이어 하면(resume) 세션이 시작할 때의 글을 그대로 쓴다. */
      lessonId: string;
      resume?: string;
      abort?: string;
    }
  | { ok: false; reason: "other_level" | "unknown" };

/** AI 읽기 수업의 시작 판정. 지금 단계의 것은 단원 · 단원 상태와 관계없이 모두 열린다(13절 C359). resume · abort 의 뜻은 judgeLessonStart 와 같다. */
export function judgeTutorStart(
  input: ListInput,
  chosen: { level: number; cell: string },
): TutorJudgement {
  if (chosen.level !== input.level) return { ok: false, reason: "other_level" };
  const lesson = input.tutor?.lessons.find((c) => c.cell === chosen.cell);
  if (!lesson) return { ok: false, reason: "unknown" };
  const going = inProgressLesson(input);
  return {
    ok: true,
    lessonId: lesson.lessonId,
    ...(going
      ? going.tutor?.cell === chosen.cell
        ? { resume: going.id }
        : { abort: going.id }
      : {}),
  };
}

// ── 잠긴 다음 단원 수(plan-p10b 값 1 끝 문단 — 서버가 부르고 단위 시험이 규칙을 하나씩 본다, 검토 M-1) ──

/** 쓰기 6단계부터는 최소 수업 수를 level_specs frame.minLessons 에서 읽는다(3.2). */
export const WRITING_FRAME_FROM = 6;
/** 단원 학습일로 세는 세션(12절 unit.min_days — 정규 · 보강 · 연습 · 다시 하기). */
const DAY_KINDS: ReadonlySet<SessionKind> = new Set([
  "regular",
  "remedial",
  "practice",
  "retry",
]);

/** 최소 수업 수 = max(배정 수업 수, 복사본 unit.min_lessons — 쓰기 6단계부터 frame.minLessons). */
export function minLessonsOf(input: {
  area: Area;
  level: number;
  assignedCount: number;
  snapshotMinLessons: number;
  frameMinLessons?: number;
}): number {
  const base =
    input.area === "writing" &&
    input.level >= WRITING_FRAME_FROM &&
    input.frameMinLessons !== undefined
      ? input.frameMinLessons
      : input.snapshotMinLessons;
  return Math.max(input.assignedCount, base);
}

/**
 * 잠긴 다음 단원 수: 남은 수업 = max(0, 최소 수업 수 − 이 회차에서 끝낸 정규 수업 수(다시 하기 · 보강 · 연습 아님)),
 * 남은 학습일 = max(0, unit.min_days − 이 회차에서 정규 · 보강 · 연습 · 다시 하기를 끝낸 서로 다른 학습일 수).
 * '이 회차'는 끝낸 시각 ≥ 회차 시작. 단어 · 성적 조건은 P12(정할 것 ㅇ).
 */
export function unitGateOf(input: {
  unit: number;
  roundStartedAt: Date;
  minLessons: number;
  minDays: number;
  sessions: readonly SessionLite[];
}): UnitGate {
  const done = input.sessions.filter(
    (s) =>
      s.status === "completed" &&
      (s.unit ?? s.ref?.unit) === input.unit &&
      inRound(s, input.roundStartedAt),
  );
  // 쓰기 6~12 는 첫 세션이 수업 하나(둘째 세션은 빼고 — 3.7 '첨삭 대기 중 … 최소 수업 수에 넣는다', 값 11)
  const regular = done.filter(
    (s) => s.kind === "regular" && s.writingPart !== "rewrite",
  ).length;
  const days = new Set(
    done
      .filter((s) => DAY_KINDS.has(s.kind))
      .flatMap((s) => (s.learningDay ? [s.learningDay] : [])),
  );
  return {
    remainingLessons: Math.max(0, input.minLessons - regular),
    remainingDays: Math.max(0, input.minDays - days.size),
  };
}
