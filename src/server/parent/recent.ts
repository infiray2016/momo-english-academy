import "server-only";
// '학습 기록' 칸과 기록 하나의 전체 보기의 자료(부모 화면 1차 spec 설계 2-5 '최근 기록'). 수업마다 한 줄이고 주소의 id 는 그 수업의 첫 기록(시도)이다.
// 표는 ./activity 가 읽고, 여기서는 아이의 글과 첨삭을 꺼내 이름 자리({NAME})를 채운다.
import { eq } from "drizzle-orm";
import { z } from "zod";
import { fillName, fillNameDeep } from "@/core/ai/mask";
import type { Activity } from "@/core/parent/activity";
import {
  isReadingErased,
  type ReadingCounts,
  type ReadingView,
  readingLineOf,
  readingViewOf,
} from "@/core/parent/reading-record";
import {
  firstLineOf,
  type RecordFeedback,
  type RecordLesson,
  type RecordLine,
  recordFeedbackOf,
  recordLinesOf,
} from "@/core/parent/records";
import { callNameOf } from "@/core/profile/call-name";
import { LESSON_SCHEMAS } from "@/core/seed/schema/lesson";
import { activitiesOf } from "@/core/session/preview";
import { profiles } from "@/db/schema/learning";
import { sessionContextOf } from "@/server/session";
import { getSettings } from "@/server/settings";
import {
  type RecordRow,
  type RecordSession,
  readReadingSession,
  readRecordRows,
  readRecordSession,
} from "./activity";
import type { ParentContext } from "./context";

export type RecentRecord = {
  activity: Activity;
  firstLine: string | null;
  /** 원문을 지웠거나 보관 기간이 지났다. */
  erased: boolean;
  /** 전체 보기의 주소가 되는 시도. 회화와 볼 글이 없는 수업은 null. AI 읽기 수업의 주소는 세션이다. */
  itemId: string | null;
  /** AI 읽기 수업의 줄에 적을 수. 다른 수업과 원문을 지운 수업은 없다. */
  reading?: ReadingCounts;
};
export type ReadingItem = ReadingView & {
  activity: Activity;
  counts: ReadingCounts;
  erased: boolean;
};
export type RecordItem = {
  activity: Activity;
  lines: RecordLine[];
  feedback: RecordFeedback[];
  erased: boolean;
};

async function readCallName({ db, profileId }: ParentContext): Promise<string> {
  const [profile] = await db
    .select({
      englishName: profiles.englishName,
      nickname: profiles.toriNickname,
    })
    .from(profiles)
    .where(eq(profiles.id, profileId));
  if (!profile) throw new Error("프로필이 없다");
  return callNameOf(profile);
}

/**
 * 쓰기 1~3단계의 카드 답은 문항을 알아야 이을 수 있어 그 수업만 내용을 읽는다. 이 꼴의 활동 차례는 설정값에 기대지 않는다. 다른 꼴의 첫 문장은
 * 시도만으로 나온다.
 */
function tileLessonOf({
  activity,
  level,
  writingContent,
}: RecordRow): RecordLesson | null {
  if (activity.area !== "writing" || level === null) return null;
  const parsed = LESSON_SCHEMAS.writing.safeParse(writingContent);
  if (!parsed.success || parsed.data.content.shape !== "items") return null;
  const { data: lesson } = parsed;
  return {
    lesson,
    activities: activitiesOf({
      area: "writing",
      level,
      content: lesson.content,
      ...(lesson.teach ? { teach: lesson.teach } : {}),
    }),
  };
}

/** 아이의 글이 있는 수업을 새것부터 parent.recent_items 개. */
export async function readRecent(ctx: ParentContext): Promise<RecentRecord[]> {
  const { db, profileId } = ctx;
  const settings = await getSettings(
    { "parent.recent_items": z.int().positive() },
    { db, profileId },
  );
  const rows = await readRecordRows(ctx, settings["parent.recent_items"]);
  if (rows.length === 0) return [];
  const callName = await readCallName(ctx);
  return rows.map((row): RecentRecord => {
    const { activity, turns, reading } = row;
    if (reading) {
      if (isReadingErased(reading.turns))
        return { activity, firstLine: null, erased: true, itemId: null };
      const { counts, firstQuestion } = readingLineOf(reading);
      return {
        activity,
        firstLine:
          firstQuestion === null
            ? null
            : firstLineOf([fillName(firstQuestion, callName)]),
        erased: false,
        itemId: null,
        reading: counts,
      };
    }
    if (activity.area === "talk") {
      const said = turns.flatMap((t) =>
        t.speaker === "child" && t.text !== null
          ? [fillName(t.text, callName)]
          : [],
      );
      return {
        activity,
        firstLine: firstLineOf(said),
        erased: turns.every((t) => t.text === null),
        itemId: null,
      };
    }
    const erased = row.attempts.every((r) => r.input === null);
    const lines = recordLinesOf(row.attempts, tileLessonOf(row));
    return {
      activity,
      firstLine: firstLineOf(lines.flatMap((l) => l.answers)),
      erased,
      itemId: erased ? null : (row.attempts[0]?.id ?? null),
    };
  });
}

/** 물음을 찾을 수업. 내용이 지금 시드 규격에 맞지 않는 옛 수업은 null 이다(물음 없이 아이의 글만 낸다). */
async function recordLessonOf(
  { db, profileId }: ParentContext,
  { session, lesson, activity }: RecordSession,
): Promise<RecordLesson | null> {
  if (
    !lesson ||
    !LESSON_SCHEMAS[activity.area].safeParse(lesson.content).success
  )
    return null;
  // 회화는 이 쪽에 오지 않는다(readRecordSession)
  return (await sessionContextOf(
    db,
    session,
    lesson,
    profileId,
  )) as RecordLesson;
}

/**
 * 기록 하나의 전체 보기: 그 시도가 든 수업에서 아이가 쓰고 말하고 고른 것 모두와 쓴 글의 첨삭. 이 프로필의 것이 아니거나, 없거나, 회화 · 배치 평가면
 * undefined 다.
 */
export async function readRecordItem(
  ctx: ParentContext,
  attemptId: string,
): Promise<RecordItem | undefined> {
  const found = await readRecordSession(ctx, attemptId);
  if (!found) return undefined;
  const { activity, attempts, source, rewritten } = found;
  return {
    activity,
    ...fillNameDeep(
      {
        lines: recordLinesOf(attempts, await recordLessonOf(ctx, found)),
        feedback: recordFeedbackOf(attempts, {
          ...(source ? { source } : {}),
          rewritten,
        }),
      },
      await readCallName(ctx),
    ),
    erased: attempts.every((r) => r.input === null),
  };
}

/** AI 읽기 수업 하나의 전체 보기. 이 프로필의 것이 아니거나, 없거나, 다른 수업이거나, 아이가 한 것이 없으면 undefined 다. */
export async function readReadingItem(
  ctx: ParentContext,
  sessionId: string,
): Promise<ReadingItem | undefined> {
  const found = await readReadingSession(ctx, sessionId);
  if (!found) return undefined;
  const { activity, record } = found;
  return {
    activity,
    counts: readingLineOf(record).counts,
    ...fillNameDeep(readingViewOf(record), await readCallName(ctx)),
    erased: isReadingErased(record.turns),
  };
}
