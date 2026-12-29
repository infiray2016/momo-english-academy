// AI 읽기 수업의 검사(읽기 수업을 앱으로 spec 물음 8): 재료만 보아 아는 것(material 의 faultsOf)에, 그 단계의 규격과 낱말을 보아야 아는 것을 더한다.
// 단계의 숫자는 여기에 적지 않는다. 문장과 글의 길이는 level_specs, 낱말은 vocab 에서 읽는다. DB 없는 순수 함수다.
import type { SeedIssue } from "@/core/seed/issue";
import type { ReferenceIndex } from "@/core/seed/reference-index";
import type { TutorLesson } from "@/core/seed/schema/tutor";
import {
  cellKey,
  TUTOR_REVISION,
  type TutorSeedPath,
} from "@/core/seed/structure";
import {
  isEnglishSentence,
  offbandWords,
  sentenceWords,
  tokenize,
} from "@/core/seed/text";
import {
  faultsOf,
  type PackItem,
  type PackStory,
  packItemsOf,
} from "@/core/tutor/reading/material";

/** 글 하나의 길이. 새 글의 단어 수는 단계 규격에 없어 막지 않고 보고에 적는다. */
export type TutorTextSize = {
  /** main 은 오늘 글, n1 · n2 는 새 글. */
  text: "main" | "n1" | "n2";
  sentences: number;
  words: number;
  longestSentence: number;
};
export type TutorCheck = { issues: SeedIssue[]; sizes: TutorTextSize[] };

type Range = { min: number; max: number };
type Text = {
  id: TutorTextSize["text"];
  /** 파일 안의 자리. */
  at: string;
  story: PackStory;
};

const textsOf = (lesson: TutorLesson): Text[] => [
  { id: "main", at: "story", story: lesson.story },
  ...lesson.newStories.map(({ id, story }, i) => ({
    id,
    at: `newStories.${i}.story`,
    story,
  })),
];
const sizeOf = ({ id, story: { sentences } }: Text): TutorTextSize => {
  const words = sentences.map(({ en }) => sentenceWords(en));
  return {
    text: id,
    sentences: sentences.length,
    words: words.reduce((sum, n) => sum + n, 0),
    longestSentence: Math.max(...words),
  };
};

/** 보기 둘이 같은 글인가를 볼 꼴(대소문자 · 문장 부호를 가리지 않는다). 우리말 보기도 있으므로 글자와 수만 남긴다. */
const plain = (text: string) =>
  text
    .toLowerCase()
    .match(/[\p{L}\p{N}'’]+/gu)
    ?.join(" ") ?? text;

/** 물음의 말이 askIn 과 맞는가. 맞지 않는 까닭을 돌려준다. */
function askFault(item: PackItem, askIn: TutorLesson["askIn"]): string | null {
  if (askIn === "ko")
    return isEnglishSentence(item.askKo)
      ? "우리말로 묻는 수업인데 askKo 에 우리말이 없다"
      : null;
  if (!isEnglishSentence(item.askEn ?? ""))
    return "영어로 묻는 수업인데 askEn 이 영어가 아니다";
  return item.kind === "choose" && !item.options.every(isEnglishSentence)
    ? "영어로 묻는 수업인데 보기에 영어가 아닌 것이 있다"
    : null;
}

/** 단계의 낱말도 아니고 뜻을 보여 줄 목록(그 글의 glossary · 수업의 newWords)에도 없는 낱말. */
function unknownWords(
  { sentences, glossary }: PackStory,
  newWords: TutorLesson["newWords"],
  level: number,
  { lexicon }: ReferenceIndex,
): string[] {
  const explained = new Set(
    [
      ...glossary.flatMap(({ en, forms = [] }) => [en, ...forms]),
      ...newWords.map(({ en }) => en),
    ].flatMap((en) => tokenize(en).map((t) => t.text.toLowerCase())),
  );
  const missing = sentences.flatMap(({ en }) =>
    offbandWords(en, { lexicon, level, newWords: [], properNouns: [] }),
  );
  return [...new Set(missing)].filter((word) => {
    const lower = word.toLowerCase();
    return !explained.has(lower) && !explained.has(lower.replace(/'s$/, ""));
  });
}

/** 수업 하나를 검사한다. where 는 파일의 경로에서 읽은 칸이다. */
export function checkTutorLesson(
  lesson: TutorLesson,
  where: Omit<TutorSeedPath, "kind">,
  { file, index }: { file: string; index: ReferenceIndex },
): TutorCheck {
  const issues: SeedIssue[] = [];
  const cell = cellKey({ type: "tutor", ...where });
  const report = (rule: string, path: string, message: string) => {
    issues.push({ rule, severity: "error", message, file, cell, path });
  };
  const texts = textsOf(lesson);
  const sizes = texts.map(sizeOf);

  if (lesson.level !== where.level || lesson.unit !== where.unit)
    report(
      "path",
      "",
      `파일 안의 단계 · 단원(${lesson.level} ${lesson.unit})이 경로와 다르다`,
    );
  if (lesson.revision !== TUTOR_REVISION)
    report(
      "tutor-version",
      "revision",
      `개정은 ${TUTOR_REVISION} 이다. 글을 고치면 정정(correction)을 올린다: ${lesson.revision}`,
    );
  for (const fault of faultsOf(lesson)) report("tutor-material", "", fault);
  for (const item of packItemsOf(lesson)) {
    const ask = askFault(item, lesson.askIn);
    if (ask) report("tutor-ask", "", `${item.id}: ${ask}`);
    if (item.kind !== "choose") continue;
    const options = item.options.map(plain);
    if (new Set(options).size !== options.length)
      report("tutor-options", "", `${item.id}: 같은 보기가 둘 있다`);
  }

  // 여기부터는 규격 파일이 있어야 본다. 규격 파일의 오류는 따로 센다
  const spec = index.levelSpec(where.area, where.level);
  if (!index.ready || spec?.area !== "reading") return { issues, sizes };
  const { words, sentences }: { words?: Range; sentences?: Range } =
    spec.passage;
  texts.forEach(({ id, at, story }, i) => {
    story.sentences.forEach(({ id: line, en }, s) => {
      const n = sentenceWords(en);
      if (n > spec.sentenceMaxWords)
        report(
          "tutor-sentence",
          `${at}.sentences.${s}.en`,
          `${line}: 문장이 ${n}단어로 그 단계의 ${spec.sentenceMaxWords}단어를 넘는다`,
        );
    });
    const unknown = unknownWords(story, lesson.newWords, where.level, index);
    if (unknown.length > 0)
      report(
        "tutor-words",
        `${at}.glossary`,
        `그 단계까지의 낱말이 아닌데 glossary 에도 newWords 에도 없다: ${unknown.join(", ")}`,
      );
    const size = sizes[i];
    // 단어 수가 규격에 없는 단계는 문장 수로 본다
    const range = words ?? sentences;
    if (!size || !range) return;
    const [n, unit] = words ? [size.words, "단어"] : [size.sentences, "문장"];
    // 새 글은 오늘 글보다 짧게 쓰는 글이라 위쪽 끝만 본다
    if (n > range.max || (id === "main" && n < range.min))
      report(
        "tutor-amount",
        `${at}.sentences`,
        id === "main"
          ? `오늘 글이 ${n}${unit}이다. 그 단계는 ${range.min}~${range.max}${unit}이다`
          : `새 글이 ${n}${unit}으로 그 단계의 ${range.max}${unit}을 넘는다`,
      );
  });
  return { issues, sizes };
}
