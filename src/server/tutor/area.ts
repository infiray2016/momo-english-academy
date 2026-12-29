import "server-only";

// 읽기 수업의 안내문에 들어가는 단계와 단원의 값(읽기 수업을 앱으로 spec 물음 2 '열쇠의 차례' · 물음 10). 시드의 표 셋에서 읽는다.
import type { TutorArea } from "@/core/tutor/reading/shape";
import { type levelSpecs, vocab } from "@/db/schema/content";
import type { DbOrTx } from "@/server/db";
import { readLevelSpec, readUnitSpec } from "@/server/seed/read";

const AREA = "reading";

/** 안내문의 '이미 배운 낱말'의 차례(단계, 소문자 낱말). 시드 파일의 차례와 같다. 지역 규칙에 따라 달라지지 않게 글자의 값으로 견준다. */
export function byLevelAndWord(
  a: { level: number; word: string },
  b: { level: number; word: string },
): number {
  if (a.level !== b.level) return a.level - b.level;
  const [x, y] = [a.word.toLowerCase(), b.word.toLowerCase()];
  if (x === y) return 0;
  return x < y ? -1 : 1;
}

const sentenceMaxWordsOf = ({ spec }: typeof levelSpecs.$inferSelect) => {
  const value = (spec as { sentenceMaxWords?: unknown }).sentenceMaxWords;
  return typeof value === "number" ? value : null;
};
const stringsOf = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((v): v is string => typeof v === "string")
    : [];

/** 그 단계와 단원의 값. revision 은 수업 행의 개정이고, 규격은 그 개정까지의 것으로 고른다. 규격이 없으면 null. */
export async function readTutorArea(
  db: DbOrTx,
  { level, unit, revision }: { level: number; unit: number; revision: number },
): Promise<TutorArea | null> {
  const at = { area: AREA, level, startRevision: revision } as const;
  const spec = await readLevelSpec(at, { db });
  const own = await readUnitSpec({ ...at, unit }, { db });
  const sentenceMaxWords = spec ? sentenceMaxWordsOf(spec) : null;
  if (!spec || !own || sentenceMaxWords === null) return null;

  const earlier = new Set<string>();
  for (let u = 1; u < unit; u++)
    for (const word of (await readUnitSpec({ ...at, unit: u }, { db }))
      ?.targetVocab ?? [])
      earlier.add(word);

  const rows = (
    await db
      .select({
        word: vocab.word,
        ko: vocab.meaning,
        pos: vocab.partsOfSpeech,
        level: vocab.bandLevel,
        forms: vocab.forms,
      })
      .from(vocab)
  ).sort(byLevelAndWord);
  const koOf = new Map(rows.map((v) => [v.word, v.ko]));
  const words = new Set(own.targetVocab);
  return {
    cefr: spec.cefr,
    canDo: spec.canDo,
    sentenceMaxWords,
    unitWords: own.targetVocab.map((word) => ({
      word,
      ko: koOf.get(word) ?? "",
    })),
    knownWords: rows
      .filter(
        (v) => !words.has(v.word) && (v.level < level || earlier.has(v.word)),
      )
      .map((v) => v.word),
    vocab: rows
      .filter((v) => v.level <= level)
      .map(({ word, pos, level: at, forms }) => ({
        word,
        pos: [...pos],
        level: at,
        forms: stringsOf(forms),
      })),
  };
}
