// 읽기 수업 하나를 이루는 글과 문항의 규격(13절 C345). 수업 파일 하나(seed/tutor/reading/<단계>/<단원>-<수업 번호>.json)와 lessons.content 가 이 꼴이다.
// 단계마다 다른 값(문장의 길이 · 낱말)은 여기에서 보지 않는다. 시드 검증기가 단계 규격으로 본다. 코드가 쓰는 재료로 바꾸는 일은 엔진이 한다.
import { z } from "zod";

const text = z.string().trim().min(1);
const chunk = z.tuple([text, text]);
const StorySchema = z.object({
  title: text,
  icon: z.string().optional(),
  paragraphs: z.array(z.array(text).min(1)).min(1),
  sentences: z
    .array(
      z.object({
        id: text,
        en: text,
        ko: text,
        chunks: z.array(chunk).optional(),
        /** 앱이 이 문장의 영어와 뜻을 읽은 바로 뒤에 선생님의 말로 하는 설명(LiveLessonInfo.teachKo). */
        teachKo: z.array(text).min(1),
      }),
    )
    .min(1),
  glossary: z.array(
    z.object({ en: text, ko: text, forms: z.array(text).optional() }),
  ),
});
const item = {
  id: text,
  nameKo: text,
  demand: z.enum(["info", "content", "relation"]),
  /** 영어 물음. askIn 이 en 인 수업에서는 모든 문항에 있어야 한다. */
  askEn: text.optional(),
  /** 우리말 물음. askIn 이 en 이면 막힌 아이에게 알려 줄 물음의 뜻이고, ko 이면 종이에 보이는 물음이다. */
  askKo: text,
  answerLines: z.array(text),
  answerKey: text,
  tells: z.array(text).default([]),
  /** 그 문항이 놓인 뒤에 말하면 답을 알려 준 것으로 볼 우리말. */
  cuesKo: z.array(text),
  /** 문항이 놓이기 전에 말하면 답을 알려 준 것으로 볼 우리말. cuesKo 에 글의 여기저기에 나오는 낱말이 있을 때만 적고, 없으면 cuesKo 를 쓴다. */
  revealsKo: z.array(text).min(1).optional(),
  whenKo: text,
};
const ItemSchema = z.discriminatedUnion("kind", [
  z.object({
    ...item,
    kind: z.literal("choose"),
    options: z.array(text).length(4),
    answer: text,
  }),
  z.object({ ...item, kind: z.literal("find") }),
]);
const genre = z.enum(["이야기", "비문학"]);
const NewStorySchema = z.object({
  id: z.enum(["n1", "n2"]),
  genreKo: genre,
  aboutKo: text,
  story: StorySchema,
  items: z.array(ItemSchema).min(1),
});
const version = z.number().int().nonnegative();
const PackShape = z.object({
  /** 수업 파일 안의 이름. 기록과 화면이 수업을 가리킬 때 쓴다. */
  id: text,
  level: z.number().int(),
  unit: z.number().int(),
  genreKo: genre,
  titleKo: text,
  goalKo: text,
  /** 선생님의 안내문에 적는 '배울 것'과 '주제'. 시드의 단원은 글의 내용과 다를 수 있다. */
  learnKo: text,
  topicKo: text,
  openKo: z.array(text).min(1),
  /** 앱이 글 전체를 읽어 준 뒤에 보이는 말(LiveView.readFirst). */
  afterReadKo: text,
  childKo: text,
  newWords: z.array(z.object({ en: text, ko: text })).min(1),
  elementKo: z.array(text).min(1),
  callKo: z.array(text).min(1),
  story: StorySchema,
  notes: z.array(
    z.object({
      id: text,
      nameKo: text,
      whenKo: text,
      linesKo: z.array(text).min(1),
      examples: z.array(z.object({ en: text, ko: text })),
    }),
  ),
  checks: z.array(ItemSchema).min(1),
  more: z.array(ItemSchema),
  newStories: z.array(NewStorySchema).min(1).max(2),
  askCardsKo: z.array(text),
  /** 활동의 물음과 보기를 어느 말로 하는가. */
  askIn: z.enum(["en", "ko"]),
  /** 수업 파일의 판(lessons 의 revision · correction 과 같다). */
  revision: version,
  correction: version,
});
/** 그 수업의 문항 전부(읽기 확인 · 더 풀기 · 새 글). */
export const packItemsOf = ({
  checks,
  more,
  newStories,
}: Pick<PackJson, "checks" | "more" | "newStories">): PackItem[] => [
  ...checks,
  ...more,
  ...newStories.flatMap((n) => n.items),
];
/** 수업 파일 하나의 규격. 칸의 차례는 기준 버전 그대로다. jsonb 에서 읽은 것을 이 규격으로 다시 만들면 안내문에 들어가는 열쇠의 차례가 되돌아온다. */
export const PackSchema = PackShape.superRefine((pack, ctx) => {
  if (pack.askIn !== "en") return;
  for (const { id, askEn } of packItemsOf(pack))
    if (askEn === undefined)
      ctx.addIssue({
        code: "custom",
        path: ["askIn"],
        message: `${id}: 영어로 묻는 수업인데 영어 물음이 없다`,
      });
});
export type PackJson = z.infer<typeof PackShape>;
export type PackStory = z.infer<typeof StorySchema>;
export type PackItem = z.infer<typeof ItemSchema>;

const wordsOf = (en: string) =>
  en.toLowerCase().match(/[a-z0-9]+(?:['’][a-z]+)*/g) ?? [];
const sameWords = (a: string, b: string) =>
  wordsOf(a).join(" ") === wordsOf(b).join(" ");
/** 꼴은 맞지만 그대로 쓰면 틀린 수업이 되는 것. 없으면 빈 목록이다. */
export function faultsOf(pack: PackJson): string[] {
  const texts = [
    { id: "m1", story: pack.story, items: [...pack.checks, ...pack.more] },
    ...pack.newStories,
  ];
  const ids = [
    ...texts.flatMap((t) => [t.id, ...t.items.map((i) => i.id)]),
    ...pack.notes.map((n) => n.id),
  ];
  return [
    ...ids
      .filter((id, i) => ids.indexOf(id) !== i)
      .map((id) => `id 가 겹친다: ${id}`),
    ...texts.flatMap(({ id, story, items }) => {
      const lines = story.sentences.map((s) => s.id);
      return [
        ...(story.paragraphs.flat().join(" ") === lines.join(" ")
          ? []
          : [`${id}: 문단의 문장이 글의 문장과 다르다`]),
        ...story.sentences
          .filter(
            ({ en, chunks = [] }) =>
              chunks.length > 0 &&
              !sameWords(chunks.map(([part]) => part).join(" "), en),
          )
          .map((s) => `${id} ${s.id}: 끊어 읽기를 이으면 문장과 다르다`),
        ...items.flatMap((i) => [
          ...(i.kind === "choose" && !i.options.includes(i.answer)
            ? [`${i.id}: 답이 보기에 없다`]
            : []),
          ...(i.kind === "find" && i.answerLines.length !== 1
            ? [`${i.id}: 문장 찾기의 답 문장이 하나가 아니다`]
            : []),
          ...(i.answerLines.every((line) => lines.includes(line))
            ? []
            : [`${i.id}: 답이 든 문장이 글에 없다`]),
        ]),
      ];
    }),
  ];
}

/** 수업 파일이나 lessons.content 를 읽는다. 꼴이 어긋나거나 그대로 쓰면 틀린 수업이 되면 던진다. */
export function readPack(value: unknown): PackJson {
  const pack = PackSchema.parse(value);
  const faults = faultsOf(pack);
  if (faults.length > 0)
    throw new Error(
      `수업 ${pack.id} 의 재료가 어긋난다: ${faults.join(" / ")}`,
    );
  return pack;
}
