import "server-only";
// '오늘의 대화 거리' 칸의 자료(정본 4절 · C11 · C41, AC-12g). 오늘 새 수업이 없으면 새 수업을 한 가장 가까운 학습일의 것이다. 시드에서 고르고 AI 를
// 부르지 않는다.
import { z } from "zod";
import {
  isTopicLesson,
  pickPhrases,
  type TopicPhrase,
  type TopicWhen,
  topicWhenOf,
} from "@/core/parent/topic";
import { getSettings } from "@/server/settings";
import {
  readActivity,
  readLastNewLessonDay,
  readLessonContents,
} from "./activity";
import type { ParentContext } from "./context";

export type TopicData = {
  when: TopicWhen;
  day: string;
  phrases: TopicPhrase[];
};

/** 대화 거리. 새 수업을 한 적이 없거나 그 수업에 표현이 없으면 null. */
export async function readTopic(ctx: ParentContext): Promise<TopicData | null> {
  const lessonsOn = async (day: string) =>
    (await readActivity(ctx, { fromDay: day, toDay: day })).filter(
      isTopicLesson,
    );
  let day = ctx.today;
  let done = await lessonsOn(day);
  if (done.length === 0) {
    const last = await readLastNewLessonDay(ctx);
    if (last === null) return null;
    day = last;
    done = await lessonsOn(day);
  }
  const contents = await readLessonContents(
    ctx,
    done.map((a) => a.sessionId),
  );
  if (contents.length === 0) return null;
  const { "parent.today_phrases": max } = await getSettings(
    { "parent.today_phrases": z.number().int().positive() },
    { db: ctx.db, profileId: ctx.profileId },
  );
  const phrases = pickPhrases(contents, max);
  return phrases.length === 0
    ? null
    : { when: topicWhenOf(day, ctx.today), day, phrases };
}
