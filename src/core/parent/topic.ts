// 오늘의 대화 거리(정본 4절 부모 화면 · C11 · C41 · C184 · AC-12g). 시드의 수업 내용에서 표현을 고른다. AI 를 부르지 않는다.
import { z } from "zod";
import type { Activity } from "@/core/parent/activity";
import type { Area } from "@/core/seed/structure";
import { NEW_LESSON_KINDS } from "@/core/today/done";
import { addDays } from "./week";

/** 표현 하나: 영어 · 한국어 뜻 · 예문(예문이 따로 없는 본보기 문장은 null). */
export type TopicPhrase = { en: string; ko: string; example: string | null };

/** 대화 거리가 나오는 세션(새 수업 — 복습 · 다시 하기 · 평가 제외). */
export const isTopicLesson = (a: Pick<Activity, "kind">): boolean =>
  NEW_LESSON_KINDS.has(a.kind);

const Word = z.object({
  word: z.string(),
  meaningKo: z.string(),
  example: z.string(),
});
// 수업 내용(lessons.content — 시드 수업 그대로)에서 읽는 칸만 본다. 옛 판의 수업도 읽히게 나머지 칸은 검사하지 않는다
const TalkContent = z.object({
  card: z.object({ todayWords: z.array(Word) }),
});
const TeachContent = z.object({
  teach: z.object({
    models: z.array(z.object({ en: z.string(), ko: z.string() })),
  }),
});
const PreviewContent = z.object({ preview: z.array(Word) });

const wordPhrase = (w: z.infer<typeof Word>): TopicPhrase => ({
  en: w.word,
  ko: w.meaningKo,
  example: w.example.trim() === "" ? null : w.example,
});

/** 수업 하나의 표현: 회화는 오늘 쓸 말, 그 밖은 보여 주기의 본보기(본보기가 없는 1단계 수업은 새 단어 미리보기). */
export function phrasesOf(area: Area, content: unknown): TopicPhrase[] {
  if (area === "talk") {
    const talk = TalkContent.safeParse(content);
    return talk.success ? talk.data.card.todayWords.map(wordPhrase) : [];
  }
  const teach = TeachContent.safeParse(content);
  if (teach.success && teach.data.teach.models.length > 0)
    return teach.data.teach.models.map(({ en, ko }) => ({
      en,
      ko,
      example: null,
    }));
  const preview = PreviewContent.safeParse(content);
  return preview.success ? preview.data.preview.map(wordPhrase) : [];
}

/** 보일 표현: 회화 수업의 것을 먼저, 같은 영어는 한 번만, max(parent.today_phrases)개까지. */
export function pickPhrases(
  lessons: readonly { area: Area; content: unknown }[],
  max: number,
): TopicPhrase[] {
  const ordered = [
    ...lessons.filter((l) => l.area === "talk"),
    ...lessons.filter((l) => l.area !== "talk"),
  ].flatMap((l) => phrasesOf(l.area, l.content));
  return ordered
    .filter((p, i) => ordered.findIndex((q) => q.en === p.en) === i)
    .slice(0, max);
}

/** 대화 거리가 어느 날의 것인가. */
export type TopicWhen = "today" | "yesterday" | "earlier";

export function topicWhenOf(day: string, today: string): TopicWhen {
  if (day === today) return "today";
  return day === addDays(today, -1) ? "yesterday" : "earlier";
}
