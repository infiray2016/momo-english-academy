// 오늘의 대화 거리(정본 4절 부모 화면 · C11 · C41 · C184 · AC-12g). 시드의 수업 내용에서 표현을 고른다. AI 를 부르지 않는다.
import { z } from "zod";
import type { Activity } from "@/core/parent/activity";
import { type Area, TUTOR_KIND } from "@/core/seed/structure";
import { type DoneSession, NEW_LESSON_KINDS } from "@/core/today/done";

/** 표현 하나: 영어 · 한국어 뜻 · 예문(예문이 따로 없는 본보기 문장은 null). */
export type TopicPhrase = { en: string; ko: string; example: string | null };

/** 대화 거리가 나오는 세션의 종류(새 수업과 AI 읽기 수업 — 복습 · 다시 하기 · 평가 제외). */
export const TOPIC_KINDS: ReadonlySet<DoneSession["kind"]> = new Set([
  ...NEW_LESSON_KINDS,
  TUTOR_KIND,
]);
export const isTopicLesson = (a: Pick<Activity, "kind">): boolean =>
  TOPIC_KINDS.has(a.kind);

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
/** AI 읽기 수업의 파일. */
const TutorContent = z.object({
  newWords: z.array(z.object({ en: z.string(), ko: z.string() })),
  story: z.object({
    sentences: z.array(z.object({ en: z.string() })),
    glossary: z.array(
      z.object({ en: z.string(), forms: z.array(z.string()).optional() }),
    ),
  }),
});

const wordPhrase = (w: z.infer<typeof Word>): TopicPhrase => ({
  en: w.word,
  ko: w.meaningKo,
  example: w.example.trim() === "" ? null : w.example,
});

const spaced = (text: string) =>
  ` ${text
    .toLowerCase()
    .replace(/[^a-z0-9'’-]+/g, " ")
    .trim()} `;
/** 새 낱말과 그 낱말(바뀐 꼴도)이 든 오늘 글의 첫 문장. 글에 없는 낱말은 예문을 비운다. */
function tutorPhrases({
  newWords,
  story: { sentences, glossary },
}: z.infer<typeof TutorContent>): TopicPhrase[] {
  return newWords.map(({ en, ko }) => {
    const forms = [en, ...(glossary.find((g) => g.en === en)?.forms ?? [])];
    const line = sentences.find((s) =>
      forms.some((form) => spaced(s.en).includes(spaced(form))),
    );
    return { en, ko, example: line?.en ?? null };
  });
}

/** 수업 하나의 표현: 회화는 오늘 쓸 말, 그 밖은 보여 주기의 본보기(본보기가 없는 1단계 수업은 새 단어 미리보기), AI 읽기 수업은 새 낱말. */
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
  if (preview.success) return preview.data.preview.map(wordPhrase);
  const tutor = TutorContent.safeParse(content);
  return tutor.success ? tutorPhrases(tutor.data) : [];
}

/** 보일 표현: 회화 수업의 것을 먼저, AI 읽기 수업의 것은 마지막(다른 수업의 차례를 바꾸지 않게), 같은 영어는 한 번만, max(parent.today_phrases)개까지. */
export function pickPhrases(
  lessons: readonly {
    area: Area;
    kind?: Activity["kind"];
    content: unknown;
  }[],
  max: number,
): TopicPhrase[] {
  const ordered = [
    ...lessons.filter((l) => l.area === "talk"),
    ...lessons.filter((l) => l.area !== "talk" && l.kind !== TUTOR_KIND),
    ...lessons.filter((l) => l.kind === TUTOR_KIND),
  ].flatMap((l) => phrasesOf(l.area, l.content));
  return ordered
    .filter((p, i) => ordered.findIndex((q) => q.en === p.en) === i)
    .slice(0, max);
}

/** 대화 거리가 오늘의 것인가, 지난 학습일의 것인가. 지난 학습일이 어제여도 같은 이름을 쓴다(13절 C287 보완 1 (3)). */
export type TopicWhen = "today" | "earlier";

export function topicWhenOf(day: string, today: string): TopicWhen {
  return day === today ? "today" : "earlier";
}
