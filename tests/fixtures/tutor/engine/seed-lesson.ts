// 시드 파일에서 읽기 수업 하나의 재료를 만든다. 단계와 단원의 값은 앱이 DB 에서 읽는 것(src/server/tutor/area.ts)과 같은 규칙으로 고른다.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { LexiconEntry } from "@/core/seed/text";
import { engine } from "@/core/tutor/reading/engine";
import type { PackJson } from "@/core/tutor/reading/material";
import type { TutorArea, TutorRules } from "@/core/tutor/reading/shape";
import { checkRangeOf, type LiveSource } from "@/core/tutor/reading/source";
import { tutorPrompts } from "@/server/tutor/prompts";

const ROOT = join(import.meta.dirname, "../../../..");
const jsonIn = <T>(path: string): T =>
  JSON.parse(readFileSync(join(ROOT, path), "utf8")) as T;

type SeedUnit = {
  area: string;
  level: number;
  unit: number;
  revision: number;
  words: string[];
};
type SeedLevel = Pick<TutorArea, "cefr" | "canDo" | "sentenceMaxWords"> & {
  area: string;
  level: number;
};
type SeedWord = LexiconEntry & { level: number; meaningKo: string };

/** 시드의 읽기 단계 · 단원에서 읽은 값. */
export function areaOf({
  level,
  unit,
}: Pick<PackJson, "level" | "unit">): TutorArea {
  const { unitSpecs } = jsonIn<{ unitSpecs: SeedUnit[] }>(
    "seed/unit-specs.json",
  );
  const { levelSpecs } = jsonIn<{ levelSpecs: SeedLevel[] }>(
    "seed/level-specs.json",
  );
  const { vocab } = jsonIn<{ vocab: SeedWord[] }>("seed/vocab.json");
  const units = unitSpecs
    .filter((u) => u.area === "reading" && u.level === level)
    .sort((a, b) => b.revision - a.revision);
  const own = units.find((u) => u.unit === unit);
  const spec = levelSpecs.find(
    (l) => l.area === "reading" && l.level === level,
  );
  if (!own || !spec)
    throw new Error(`시드에 읽기 ${level}단계 단원 ${unit} 이 없다`);
  const words = new Set(own.words);
  const before = new Set(
    units.filter((u) => u.unit < unit).flatMap((u) => u.words),
  );
  const byWord = new Map(vocab.map((v) => [v.word, v]));
  return {
    cefr: spec.cefr,
    canDo: spec.canDo,
    sentenceMaxWords: spec.sentenceMaxWords,
    unitWords: own.words.map((word) => ({
      word,
      ko: byWord.get(word)?.meaningKo ?? "",
    })),
    knownWords: vocab
      .filter(
        (v) => !words.has(v.word) && (v.level < level || before.has(v.word)),
      )
      .map((v) => v.word),
    vocab: vocab.filter((v) => v.level <= level),
  };
}

const FILES = {
  "six-story": "seed/tutor/reading/6/5-1.json",
  "six-fact": "seed/tutor/reading/6/5-2.json",
};
export type SeedLessonId = keyof typeof FILES;
export const contentOf = (id: SeedLessonId): PackJson =>
  jsonIn<PackJson>(FILES[id]);
/** 수업 파일의 재료. */
export const sourceFor = (content: PackJson): LiveSource =>
  engine.sourceOf({
    content,
    area: areaOf(content),
    teacherNameKo: "미나",
    prompts: tutorPrompts,
  }) as LiveSource;
const made = new Map<SeedLessonId, LiveSource>();
/** 시드에 있는 수업의 재료. 한 번 만든 것을 다시 쓴다. */
export function seedSource(id: SeedLessonId): LiveSource {
  const known = made.get(id) ?? sourceFor(contentOf(id));
  made.set(id, known);
  return known;
}

/** 시드에 있는 수업의 꾸러미. */
export const loadPack = (id: SeedLessonId) => seedSource(id).lesson;

/** 부모님이 고르지 않았을 때의 설정값과 같다. */
export const RULES: TutorRules = {
  parent: { checkBase: 3, allowMore: true },
  check: { min: 2, step: 2, max: 7 },
  extra: { batchItems: 2, texts: 2 },
};
export const rulesWith = (
  parent: Partial<TutorRules["parent"]>,
): TutorRules => ({
  ...RULES,
  parent: { ...RULES.parent, ...parent },
});
/** 부모님이 고른 것으로 채운 안내문. */
export const systemFor = (
  source: LiveSource,
  parent: Partial<TutorRules["parent"]> = {},
): string => source.systemOf(checkRangeOf(rulesWith(parent)));
