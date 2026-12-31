"use client";

// 수업 목록 화면(4절 수업 목록 표 · 3.2 · AC-2b · AC-2d, plan-p10b 바뀌는 파일). 이 화면의 행동은 수업 하나를 고르는 것뿐이다.
// 위 종이 띠(영역 · 지금 단계 · 단원 · 홈) → [다음 단계 준비 중 안내] → 맨 위 차례(있을 때만) → 지금 단원 묶음(앞줄 보강 · 배정,
// 뒷줄 다지기 — 부모 확인 대기면 그 자리에 안내) → 잠긴 다음 단원 한 장 · '지난 수업 다시 하기' 한 장.
// '여기부터 해요'는 한 화면에 하나(4절 차례, 순수 함수 lessonListState 가 고름).
// 수업을 고르면 세션을 연다(startLesson — 서버가 다시 판정, 하던 수업이 있으면 한 번 묻고 확인 뒤 중단으로 닫음, 차례 6).
// 쉼(UI · UX 묶음 0-가 · 3절 R-15 · N-8): 목록은 그대로 두고 누른 카드 아래 한 줄 칸(기다림 줄 자리, C114)에 쉼 글. 카드를 다시 누르면
// 다시 판정해 풀렸으면 열고, 같은 수업이 또 쉬면 '아직 쉬고 있어요 …'를 더한다.
// 위 띠(UI · UX 묶음 3 · 4절 '첫 화면' 행 R-13 · [승인 UX2] · AC-2d): 지금 단계 · 단원 줄 · 단원 5칸 · 지금 단원 막대 둘(읽기 · 쓰기 · 말하기는
// '아는 단어 n/30' · '최근 성적' 칸, 회화는 '아는 단어' · '끝낸 대화' · 친한 정도 n/10). 그 영역에 끝낸 세션이 없으면 막대를 숨긴다
// (view.band.bars 가 null — 순수 함수 bandBarsOf). 띠 공용 조각(PaperBand)의 둘째 줄 자리에 그린다.
// AI 읽기 수업 묶음(view.tutor 가 있을 때만): 고정 수업 위에 이름표와 카드를 둔다. 카드의 꼴 · 하던 수업의 확인 · 쉼 글은 고정 수업과 같다.
import { Check, Lock } from "lucide-react";
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useRef, useState } from "react";
import { AREA_TONE } from "@/components/activities/common";
import {
  AREA_LABEL,
  ChildScreen,
  ConfirmSheet,
  PaperBand,
  PostIt,
  SmallLink,
  StatusLine,
} from "@/components/board/board";
import { useScreenChild } from "@/components/child/screen-child";
import { AiRestLine } from "@/components/session/ai-rest";
import { WaitHint } from "@/components/session/wait-hint";
import { useTeacherName } from "@/components/teacher/teacher-provider";
import type {
  BandBars,
  HereStart,
  LessonItem,
  LessonRef,
  ListView,
  LockLine,
  TopItem,
  TutorItem,
} from "@/core/lesson-list/state";
import type { Area } from "@/core/seed/structure";
import { TEACHER_TEXT } from "@/core/teacher/name";
import { wakeForSession } from "@/lib/tts/session-wake";
import { cn } from "@/lib/utils";
import type { LessonListView } from "@/server/lesson-list";
import {
  LESSON_BADGE,
  LESSON_CARD,
  LESSON_GRID,
  LESSON_NO,
  LESSON_REST_BADGE,
  LESSON_ROW,
  LESSON_TITLE,
  restMarkOf,
} from "./lesson-card";
import {
  flushAttempts,
  LESSON_START_TEXT,
  useLessonStart,
} from "./use-lesson-start";

/** 화면 문구(4절 수업 목록 표 · plan-p10b 정본 밖 문구 표 그대로). */
const TEXT = {
  home: "홈",
  band: (level: number, unit: number) => `${level}단계 · 단원 ${unit}`,
  /** 위 띠 막대 이름(4절 '첫 화면' 행 — 홈 카드에서 옮김). */
  known: (n: number, of: number) => `아는 단어 ${n}/${of}`,
  recent: "최근 성적",
  talks: (n: number, of?: number) =>
    of === undefined ? `끝낸 대화 ${n}번` : `끝낸 대화 ${n}/${of}`,
  friendship: (name: string | null, n: number, max: number) =>
    `${TEACHER_TEXT.friendship(name)} ${n}/${max}`,
  hereStart: "여기부터 해요",
  resume: "하던 수업 이어 하기",
  feedback: "첨삭 보기",
  levelTest: (level: number) => `${level}단계 평가`,
  remedial: "보강",
  reinforce: "다지기",
  untried: "안 해 본 수업",
  /** 끝낸 수업 ✓ 의 숨은 글(화면에는 그림만 — C72 표). */
  done: "끝낸 수업",
  past: "지난 수업 다시 하기",
  unit: (n: number) => `단원 ${n}`,
  /** 조건 줄을 숨긴 잠긴 단원의 숨은 글(C72 표). */
  lockedUnit: "잠긴 단원",
  parentCheck: "부모님이 다음 길을 고르고 있어요. 그동안 지난 수업을 해 봐요",
  nextLevelPending:
    "다음 단계 수업을 준비하고 있어요. 지난 수업을 다시 해 봐요",
  /** 수업이 하나도 없는 목록(운영 열기 spec 설계 3 바꿈 5). */
  empty: "이 단계 수업을 준비하고 있어요",
  lock: (line: LockLine): string => {
    switch (line.kind) {
      case "preparing":
        return "다음 단원을 준비하고 있어요";
      case "lessons":
        return `수업 ${line.n}개를 더 하면 열려요`;
      case "days":
        return `내일 이 단원 수업을 또 하면 열려요(앞으로 ${line.n}일)`;
      case "words":
        return "단어를 며칠에 걸쳐 복습하면 열려요";
      case "score":
        return "남은 수업과 보강을 하면 열려요";
    }
  },
} as const;

/** 위 띠 막대 하나의 너비(화면 꼴 상수 — 세로 820 에서 막대 셋이 한 줄에 들게). */
const BAND_BAR_W = "w-44";

/** 막대 하나: 이름(안내 글 20px) · 종이 바탕 · 먹색 테 · 영역 색 채움. */
function BandBar({
  area,
  name,
  label,
  value,
  max,
}: {
  area: Area;
  name: string;
  label: string;
  value: number;
  max: number;
}) {
  const ratio = max > 0 ? Math.min(1, value / max) : 0;
  return (
    <span data-bar={name} className={cn("flex flex-col gap-1", BAND_BAR_W)}>
      <span data-size-guide="">{label}</span>
      <span
        aria-hidden
        className="h-4 w-full overflow-hidden rounded-full border-2 border-ink bg-paper"
      >
        <span
          className={cn("block h-full", AREA_TONE[area].className)}
          style={{ width: `calc(${ratio} * 100%)` }}
        />
      </span>
    </span>
  );
}

/** 최근 성적 칸(기준을 넘은 수업만 칠함). */
function RecentBar({
  cells,
}: {
  cells: Extract<BandBars, { kind: "lesson" }>["recent"];
}) {
  return (
    <span data-bar="recent" className={cn("flex flex-col gap-1", BAND_BAR_W)}>
      <span data-size-guide="">{TEXT.recent}</span>
      <span data-recent-cells="" aria-hidden className="flex gap-1.5">
        {cells.map((cell, i) => (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: 최근 성적 칸은 차례가 열쇠다
            key={i}
            data-recent-cell={cell}
            className={cn(
              "h-4 flex-1 rounded-full border-2 border-ink",
              cell === "pass" ? "bg-ink" : "bg-paper",
            )}
          />
        ))}
      </span>
    </span>
  );
}

/**
 * 위 띠 둘째 줄(R-13 · AC-2d): 단계 · 단원 줄 · 단원 5칸 · 막대(없으면 숨김). 띠 공용 조각의 둘째 줄 글 자리(p) 안이라 span 으로만 쌓고,
 * 좁으면 줄을 바꾼다.
 */
export function ListBandDetail({
  area,
  band,
}: {
  area: Area;
  band: ListView["band"];
}) {
  const bars = band.bars;
  return (
    <span className="flex flex-wrap items-center gap-x-6 gap-y-2">
      <span>{TEXT.band(band.level, band.unit)}</span>
      <span data-unit-cells="" aria-hidden className="flex gap-1.5">
        {band.cells.map((cell, i) => (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: 단원 칸은 자리(단원 번호)가 열쇠다
            key={i}
            data-unit-cell={cell}
            className={cn(
              "size-7 rounded-md border-2 border-ink",
              cell === "passed" && "bg-ink",
              cell === "current" && cn("border-4", AREA_TONE[area].className),
              cell === "upcoming" && "bg-paper",
            )}
          />
        ))}
      </span>
      {bars ? (
        <span
          data-band-bars=""
          className="flex flex-wrap items-end gap-x-6 gap-y-2"
        >
          <BandBar
            area={area}
            name="known"
            label={TEXT.known(bars.known.n, bars.known.of)}
            value={bars.known.n}
            max={bars.known.of}
          />
          {bars.kind === "lesson" ? (
            <RecentBar cells={bars.recent} />
          ) : (
            <>
              {bars.talks.min === undefined ? (
                <span data-bar="talks" data-size-guide="">
                  {TEXT.talks(bars.talks.done)}
                </span>
              ) : (
                <BandBar
                  area={area}
                  name="talks"
                  label={TEXT.talks(bars.talks.done, bars.talks.min)}
                  value={bars.talks.done}
                  max={bars.talks.min}
                />
              )}
              <BandBar
                area={area}
                name="friendship"
                label={TEXT.friendship(
                  bars.friendship.teacherName,
                  bars.friendship.n,
                  bars.friendship.max,
                )}
                value={bars.friendship.n}
                max={bars.friendship.max}
              />
            </>
          )}
        </span>
      ) : null}
    </span>
  );
}

const refKey = (r: LessonRef) => `${r.unit}:${r.kind}:${r.lessonNo}`;
const tutorKey = (item: TutorItem) => `tutor:${item.lessonId}`;
const sameRef = (a: LessonRef | undefined, b: LessonRef | undefined) =>
  a !== undefined && b !== undefined && refKey(a) === refKey(b);

function isHereLesson(here: HereStart | null, ref: LessonRef): boolean {
  return here?.kind === "lesson" && sameRef(here.ref, ref);
}
function isHereTop(here: HereStart | null, item: TopItem): boolean {
  if (!here) return false;
  if (item.kind === "resume")
    return here.kind === "resume" && here.sessionId === item.sessionId;
  if (item.kind === "feedback")
    return here.kind === "feedback" && sameRef(here.ref, item.ref);
  return here.kind === "level_test";
}

/** '여기부터 해요' 띠(다른 것보다 크게 — 4절). */
/** '여기부터 해요' 표지 — 카드 위 끝에 붙여 카드 높이를 늘이지 않는다(같은 크기 — C114). */
function HereBadge({ inCard = true }: { inCard?: boolean }) {
  return inCard ? (
    <span data-lesson-badge="" className={LESSON_BADGE}>
      {TEXT.hereStart}
    </span>
  ) : (
    <span className="self-start rounded-lg bg-ink px-3 py-1 font-heading text-[22px] text-paper">
      {TEXT.hereStart}
    </span>
  );
}

/** 카드 묶음의 이름표(테이프 · 기울기 없는 종이 한 조각 — 글은 종이 위). */
function GroupLabel(props: React.ComponentProps<"span">) {
  return (
    <PostIt tone="paper" tape={false} className="self-start px-4 py-1.5">
      <span {...props} className="font-heading text-[22px]" />
    </PostIt>
  );
}

/** 누른 카드의 고른 표시를 둘지(순수): 오류 줄이 있거나 쉼 글이 보이면(고르기 실패) 되돌리고, 판정을 기다리는 동안은 둔다. */
export function selectionKeptOf({
  status,
  restShown,
}: {
  status: string;
  restShown: boolean;
}): boolean {
  return !status && !restShown;
}

export function LessonBoard({
  area,
  view,
  titles,
  waitHintSeconds,
  tutorTeacherName,
}: {
  area: Area;
  view: LessonListView;
  titles: Record<string, string>;
  /** ui.wait_hint_seconds — '첨삭 보기'로 여는 동안의 기다림 표시. */
  waitHintSeconds: readonly [number, number];
  /** AI 읽기 수업을 이끄는 선생님의 이름. */
  tutorTeacherName: string;
}) {
  const router = useRouter();
  const teacherName = useTeacherName();
  const [selected, setSelected] = useState<string | undefined>();
  // 기다림 표시 · '아직 글을 살펴보고 있어요'를 그릴 카드(누른 카드 바로 아래 — 목록이 길어도 보는 창 안, 화면 검토 review-p11-7-design M-1).
  // 하던 수업을 묻는 쪽지를 거치면 쪽지가 닫힌 뒤 그 카드에 그린다(askedAt)
  const [waitAt, setWaitAt] = useState<string | undefined>();
  const askedAt = useRef<string | undefined>(undefined);
  const {
    start,
    busy,
    status,
    asking,
    setAsking,
    resting,
    restAgain,
    waitingSince,
    stillReading,
  } = useLessonStart(waitHintSeconds, area, {
    level: view.band.level,
    renew: true,
  });
  // 확인 쪽지를 연 포스트잇 — 쪽지가 닫히면 초점을 돌려놓는다(화면 검토)
  const opener = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (asking === undefined && opener.current) {
      opener.current.focus();
      opener.current = null;
    }
  }, [asking]);
  // 하이드레이션 끝 표시(e2e 가 누르기 전에 기다린다 — 그 전 누름은 처리기가 없어 사라진다)
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  // 목록이 열리면 이 기기에 남은 시도를 보낸다(쓰던 초고가 다른 수업 고르기 전에 서버에 닿게 — plan-p11b 위험 3)
  const screenChild = useScreenChild();
  // biome-ignore lint/correctness/useExhaustiveDependencies: 목록이 열릴 때 한 번만 보낸다
  useEffect(() => {
    void flushAttempts(screenChild).catch(() => {});
  }, []);
  const going = view.top.find((t) => t.kind === "resume");
  /** 하던 수업이 있는데 그것이 이 고정 수업이 아닌가. */
  const isOtherGoing = (ref: LessonRef) =>
    going !== undefined && !sameRef(going.ref, ref);
  // AI 읽기 수업의 소리 코드는 그 수업이 있는 목록에서만 받는다. 다 받기 전에 누르면 여는 인사가 글로만 나온다
  const hasTutor = view.tutor !== undefined;
  const wakeVoice = useRef(() => {});
  useEffect(() => {
    if (!hasTutor) return;
    import("@/components/tutor/voice/wake")
      .then((wake) => {
        wakeVoice.current = wake.wakeTutorVoice;
      })
      .catch(() => {});
  }, [hasTutor]);
  const startOf = (lessonId: string, confirmAbort = false) =>
    start(
      lessonId,
      confirmAbort,
      view.tutor?.some((item) => item.lessonId === lessonId)
        ? { wakeVoice: () => wakeVoice.current() }
        : {},
    );

  /** 수업을 고름: 하던 수업이 있고 다른 수업이면 한 번 묻는다(4절 '다른 수업 고르기'). 아니면 세션을 연다. */
  const choose = (key: string, lessonId: string, asksFirst: boolean) => {
    if (busy) return;
    opener.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    if (asksFirst) {
      askedAt.current = key;
      setAsking(lessonId);
      return;
    }
    setSelected(key);
    setWaitAt(key);
    void startOf(lessonId);
  };

  const waiting = waitingSince !== undefined || stillReading;
  // 쉼 글은 판정이 끝난 뒤에만(다시 누른 동안은 기다림 줄이 그 자리를 쓴다)
  const restShown = resting && !busy;
  // 고르기가 실패하면(오류 줄 · 쉼 글) 고른 표시를 되돌린다(오류 줄은 누른 카드 줄 바로 뒤 — fix 8b N-2 · 전체 디자인 리뷰 M-8 · 검토 0-가 M1)
  useEffect(() => {
    if (!selectionKeptOf({ status, restShown })) setSelected(undefined);
  }, [status, restShown]);
  /**
   * 누른 카드 바로 뒤의 기다림 표시 · 안내 · 오류 줄(그 카드일 때만). 격자 안에서는 한 줄 전체 칸(LESSON_ROW)이라 같은 줄 카드가 늘지
   * 않는다(fix 8b N-1 · M-8).
   */
  const waitBelow = (key: string, className?: string, teacher?: string) =>
    (waiting || status || restShown) && waitAt === key ? (
      <div data-lesson-wait="" className={className ?? LESSON_ROW}>
        {restShown ? (
          <AiRestLine teacherName={teacher} again={restAgain} />
        ) : null}
        {waitingSince !== undefined ? (
          <WaitHint startedAt={waitingSince} seconds={waitHintSeconds} />
        ) : null}
        {stillReading ? (
          <StatusLine className="justify-center text-center">
            {LESSON_START_TEXT.stillReading}
          </StatusLine>
        ) : null}
        {status ? (
          <StatusLine tone="error" className="justify-center text-center">
            {status}
          </StatusLine>
        ) : null}
      </div>
    ) : null;

  const lessonCard = (item: LessonItem) =>
    card({
      ...item,
      key: refKey(item.ref),
      mark: `${item.ref.kind}-${item.ref.lessonNo}`,
      no: item.ref.lessonNo,
      here: isHereLesson(view.hereStart, item.ref),
      asksFirst: isOtherGoing(item.ref),
    });
  /** AI 읽기 수업의 번호는 묶음 안의 차례다(단원이 달라 수업 번호가 겹칠 수 있다). */
  const tutorCard = (item: TutorItem, at: number) =>
    card({
      ...item,
      key: tutorKey(item),
      mark: `tutor-${at + 1}`,
      no: at + 1,
      here:
        view.hereStart?.kind === "tutor" &&
        view.hereStart.lessonId === item.lessonId,
      asksFirst: going !== undefined && !item.inProgress,
      teacher: tutorTeacherName,
    });
  const card = (
    item: Pick<LessonItem, "lessonId" | "title" | "done"> &
      Partial<Pick<LessonItem, "untried" | "remedial">> & {
        key: string;
        /** data-lesson 의 값. */
        mark: string;
        no: number;
        here: boolean;
        /** 하던 다른 수업이 있어 먼저 묻는가. */
        asksFirst: boolean;
        /** 이 카드의 선생님. 없으면 아이가 고른 회화 선생님이다. */
        teacher?: string;
      },
  ) => {
    const { key, here } = item;
    const aiRest = view.aiRestLessonIds.includes(item.lessonId);
    // 이름은 안의 글(여기부터 · 번호 · 보강 · 끝낸 수업 · 제목 · 안 해 본 수업)이다 — 고정 이름을 덮지 않는다(검토 M-4).
    // 카드는 격자 칸 하나(같은 크기 — C114, '여기부터 해요'도 같은 칸), 기다림 · 안내 · 오류는 바로 뒤 한 줄 칸(M-8)
    return (
      <Fragment key={key}>
        <PostIt
          tone={area}
          // 같은 카드는 늘 같은 꼴(5.2 · D-9): 기울기 · 테이프를 열쇠로 고른다(묶음 3 검토 M2)
          paperKey={`${area}:${key}`}
          tape={!here}
          pressed={selected === key}
          onClick={() => choose(key, item.lessonId, item.asksFirst)}
          // '여기부터 해요'도 같은 크기 — 표지 · 테두리 · 테이프 숨김으로만 구별(C114 · 4절 행)
          className={cn(LESSON_CARD, here && "ring-4 ring-ink")}
        >
          <span data-lesson={item.mark} className="contents">
            {/* 표지는 위 끝 하나 — 'AI 쉬는 중'이 먼저, 그다음 '여기부터 해요'(테두리는 그대로 남는다) */}
            {aiRest ? (
              <span
                data-ai-rest-mark=""
                className={cn(LESSON_BADGE, LESSON_REST_BADGE)}
              >
                {restMarkOf(item.teacher ?? teacherName)}
              </span>
            ) : null}
            {here && !aiRest ? <HereBadge /> : null}
            {item.untried && !here && !aiRest ? (
              <span data-lesson-badge="" className={LESSON_BADGE}>
                {TEXT.untried}
              </span>
            ) : null}
            <span className="flex items-center gap-2">
              <span data-lesson-no="" className={LESSON_NO}>
                {item.no}
              </span>
              {item.remedial ? (
                <span className="rounded-md border-2 border-ink px-2 font-heading text-[22px]">
                  {TEXT.remedial}
                </span>
              ) : null}
              {item.done ? (
                <span className="ml-auto flex items-center">
                  <Check
                    aria-hidden
                    data-done=""
                    className="size-8"
                    strokeWidth={3}
                  />
                  <span className="sr-only">{TEXT.done}</span>
                </span>
              ) : null}
            </span>
            {/* 수업 제목은 보조 줄 — 안내 글 20px(13절 C82, 이름표는 번호 · 꼬리표), 두 줄까지 */}
            <span data-size-guide="" className={LESSON_TITLE}>
              {item.title}
            </span>
          </span>
        </PostIt>
        {waitBelow(key, undefined, item.teacher)}
      </Fragment>
    );
  };

  const topCard = (item: TopItem) => {
    const here = isHereTop(view.hereStart, item);
    const label =
      item.kind === "resume"
        ? TEXT.resume
        : item.kind === "feedback"
          ? TEXT.feedback
          : TEXT.levelTest(view.band.level);
    const tutor = item.kind === "resume" ? item.tutor : undefined;
    const title =
      item.kind !== "level_test" && item.ref
        ? titles[refKey(item.ref)]
        : tutor?.title;
    const key =
      item.kind === "resume"
        ? item.sessionId
        : `${item.kind}-${item.kind === "feedback" ? refKey(item.ref) : ""}`;
    return (
      <div key={key} className="flex flex-col gap-2">
        <PostIt
          tone={area}
          tilt="slight"
          paperKey={`${area}:${key}`}
          onClick={() => {
            // 하던 수업은 그 세션으로, 첨삭 보기는 그 수업의 둘째 세션(plan-p11b 값 11, 단계 평가는 P12)
            if (item.kind === "resume") {
              if (item.ref) setSelected(refKey(item.ref));
              if (tutor) wakeVoice.current();
              wakeForSession(area, view.band.level);
              router.push(`/session/${item.sessionId}`);
            }
            if (item.kind === "feedback" && item.lessonId && !busy) {
              setSelected(refKey(item.ref));
              if (isOtherGoing(item.ref)) {
                askedAt.current = key;
                setAsking(item.lessonId);
                return;
              }
              setWaitAt(key);
              void start(item.lessonId, false, { feedback: true });
            }
          }}
          className={cn(
            "flex-1 gap-2 p-5 pt-8",
            here ? "ring-4 ring-ink" : "max-w-sm",
          )}
        >
          <span data-top-item={item.kind} className="contents">
            {here ? <HereBadge inCard={false} /> : null}
            <span className="font-heading text-2xl">{label}</span>
            {title ? <span data-size-guide="">{title}</span> : null}
          </span>
        </PostIt>
        {waitBelow(key, "flex flex-col items-center gap-1")}
      </div>
    );
  };

  const front = view.current?.front ?? [];
  const back = view.current?.back ?? [];
  const hasFixed = front.length + back.length > 0;
  return (
    <ChildScreen>
      <PaperBand
        heading
        title={AREA_LABEL[area]}
        detail={<ListBandDetail area={area} band={view.band} />}
        right={<SmallLink href="/">{TEXT.home}</SmallLink>}
      />
      {view.notice === "next_level_pending" ? (
        <PostIt tone="paper" className="p-5 pt-8">
          <span data-notice="next_level_pending">{TEXT.nextLevelPending}</span>
        </PostIt>
      ) : null}
      {/* 가로 화면은 오른쪽 칸에 잠긴 다음 단원 · 지난 수업(세로는 아래로 쌓음) */}
      {/* 위에서부터 쌓는다(아래 코르크가 남아도 됨) — 가로 화면은 오른쪽 칸에 잠긴 다음 단원 · 지난 수업 */}
      <div
        data-lesson-board=""
        data-hydrated={hydrated ? "" : undefined}
        className="grid content-start gap-4 landscape:grid-cols-[1fr_minmax(200px,240px)]"
      >
        <div className="flex flex-col gap-4">
          {view.top.length > 0 ? (
            <section className="flex flex-wrap gap-6">
              {view.top.map(topCard)}
            </section>
          ) : null}
          {view.tutor ? (
            <section
              data-tutor-lessons=""
              className={cn(
                // 표지(LESSON_BADGE)가 카드 위로 16px 나온다. 이름표를 덮지 않게 그보다 넓게 벌린다
                "flex flex-col gap-6",
                // 이름표가 없는 고정 수업의 줄이 이 묶음에 딸린 것으로 보이지 않게 선으로 가른다
                hasFixed && "mb-2 border-b-2 border-dashed border-ink/50 pb-4",
              )}
            >
              <GroupLabel>
                {TEACHER_TEXT.readTogether(tutorTeacherName)}
              </GroupLabel>
              <div className={LESSON_GRID}>{view.tutor.map(tutorCard)}</div>
            </section>
          ) : null}
          {/* 고정 수업이 없는 단계에서는 빈 묶음을 두지 않는다 */}
          {view.empty ? (
            <PostIt tone="paper" className="p-6 pt-9">
              <span data-notice="empty">{TEXT.empty}</span>
            </PostIt>
          ) : view.current && (!view.tutor || hasFixed) ? (
            <section data-current-unit="" className="flex flex-col gap-4">
              <div className={LESSON_GRID}>
                {front.map((item) => lessonCard(item))}
              </div>
              {back.length > 0 ? (
                // 뒷줄(다지기) 앞에 이름표 — 실시드 수에서도 앞줄 줄바꿈과 구별되게(화면 검토). 이름표는 종이 쪽지(테이프 · 기울기
                // 없는 종이 한 조각) 위에 둔다 — 글은 종이 위(NFR-U1 · AC-23e (2), 첫 프리뷰 분류 J-1)
                <div className="flex flex-col gap-2">
                  <GroupLabel data-reinforce-label="">
                    {TEXT.reinforce}
                  </GroupLabel>
                  <div className={LESSON_GRID}>
                    {back.map((item) => lessonCard(item))}
                  </div>
                </div>
              ) : null}
            </section>
          ) : view.notice === "parent_check" ? (
            <PostIt tone="paper" className="p-6 pt-9">
              <span data-notice="parent_check">{TEXT.parentCheck}</span>
            </PostIt>
          ) : null}
        </div>
        <section className="flex flex-wrap content-start gap-4 landscape:flex-col landscape:flex-nowrap">
          {view.lockedNext ? (
            <PostIt
              tone="paper"
              tilt="right"
              className="max-w-md flex-1 gap-2 border-2 border-dashed border-ink/50 p-5 pt-8 landscape:max-w-none landscape:flex-none"
            >
              <span data-locked-next="" className="contents">
                <span className="flex items-center gap-2 font-heading text-2xl">
                  <Lock aria-hidden className="size-7" />
                  {TEXT.unit(view.lockedNext.unit)}
                </span>
                {view.lockedNext.line ? (
                  <span>{TEXT.lock(view.lockedNext.line)}</span>
                ) : (
                  // 조건 줄을 숨긴 때도 읽기 도구에는 잠긴 것이 들리게(화면 검토 review-p10-fix3-design N-6, C72)
                  <span className="sr-only">{TEXT.lockedUnit}</span>
                )}
              </span>
            </PostIt>
          ) : null}
          {view.past ? (
            <PostIt
              tone="paper"
              tilt="left"
              href={`/${area}/lessons/past`}
              label={TEXT.past}
              className="max-w-md flex-1 justify-center p-5 pt-8 landscape:max-w-none landscape:flex-none"
            >
              <span className="font-heading text-2xl">{TEXT.past}</span>
            </PostIt>
          ) : null}
        </section>
      </div>
      {/* 오류 줄은 누른 카드 바로 뒤 한 줄 칸에(M-8) — 그 자리가 없을 때만 판 아래 */}
      <StatusLine tone="error">{waitAt === undefined ? status : ""}</StatusLine>
      <ConfirmSheet
        open={asking !== undefined}
        message={LESSON_START_TEXT.confirm}
        confirmLabel={LESSON_START_TEXT.newLesson}
        cancelLabel={LESSON_START_TEXT.keepGoing}
        onConfirm={() => {
          const lessonId = asking;
          // 확인 뒤 하던 세션을 중단으로 닫고 새 세션을 연다(5절) — 쪽지가 닫혀도 초점은 돌려놓지 않는다(쪽을 떠남)
          opener.current = null;
          setAsking(undefined);
          setWaitAt(askedAt.current);
          if (lessonId) void startOf(lessonId, true);
        }}
        onCancel={() => setAsking(undefined)}
      />
    </ChildScreen>
  );
}
