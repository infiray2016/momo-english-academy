// 선생님이 적은 말의 줄을 화면의 줄로 바꾼다. 흘려 받는 글에서 닫힌 줄만 읽는 일도 여기에 있다.
import { sameText } from "./answer";
import type { LiveSay } from "./contract";
import { isEnAsk, perPack } from "./pack";
import type { SayLine } from "./stage-schema";
import type { Stage1 } from "./turn-schema";

/** 선생님이 적은 말 한 줄. */
export type SaidLine = { talkKo: string; en: string; meaningKo: string };

// ── 문장과 뜻 ──

type Pair = {
  /** 활동의 어느 칸인가. */
  slot: string;
  en: string;
  /** 그 칸과 함께 적힌 우리말. 뜻을 적는 칸이 없으면 null. */
  ko: string | null;
};

/** 활동에 든 영어 문장과 그 뜻. 낱말 카드와 낱말 뜻 목록은 문장이 아니라 넣지 않는다. */
function sentencesOf(stage: Stage1): Pair[] {
  if (stage.kind === "write") return [];
  const { story, choose, build, compare, note } = stage;
  const isAsk = isEnAsk(stage);
  return [
    ...(story?.sentences.map(({ id, en, ko }) => ({
      slot: `story.${id}`,
      en,
      ko,
    })) ?? []),
    ...(isAsk && choose?.stemEn
      ? [{ slot: "choose.stemEn", en: choose.stemEn, ko: null }]
      : []),
    ...(choose?.stemEn && !isAsk
      ? [
          {
            slot: "choose.stemEn",
            en: choose.stemEn.replace(/_{3,}/g, choose.answer),
            ko: choose.stemKo,
          },
        ]
      : (choose?.options
          .filter((o) => /[a-z]+\s+[a-z]/i.test(o) && !/[가-힣]/.test(o))
          .map((en) => ({ slot: "choose.options", en, ko: null })) ?? [])),
    ...(build
      ? [
          { slot: "build.answerEn", en: build.answerEn, ko: null },
          ...build.alsoOk.map((en) => ({ slot: "build.alsoOk", en, ko: null })),
        ]
      : []),
    ...(compare
      ? [
          { slot: "compare.leftEn", en: compare.leftEn, ko: compare.leftKo },
          { slot: "compare.rightEn", en: compare.rightEn, ko: compare.rightKo },
        ]
      : []),
    ...(note?.examples.map(({ en, ko }) => ({
      slot: "note.examples",
      en,
      ko,
    })) ?? []),
  ];
}

/** 영어로 묻는 수업에서는 물음의 우리말 뜻(askKo)과 끊어 읽기의 덩이도 재료에 적혀 있다. */
const prepared = perPack(({ shelf, json }) => {
  const texts = [json, ...json.newStories];
  const items = [
    ...json.checks,
    ...json.more,
    ...json.newStories.flatMap((n) => n.items),
  ];
  return [
    ...shelf.flatMap(({ stage }) => sentencesOf(stage)),
    ...items.flatMap(({ askEn, askKo }) =>
      askEn === undefined ? [] : [{ en: askEn, ko: askKo }],
    ),
    ...texts.flatMap(({ story }) =>
      story.sentences.flatMap(({ chunks = [] }) =>
        chunks.map(([en, ko]) => ({ en, ko })),
      ),
    ),
  ].flatMap(({ en, ko }) => (ko === null ? [] : [{ en, ko }]));
});

/** 준비된 재료(추가 연습의 새 글까지)에 있는 같은 문장의 뜻. 없으면 null. */
const materialKoOf = (en: string): string | null =>
  prepared().find((p) => sameText(p.en, en))?.ko ?? null;

// ── 두 가지 꼴 ──

/** 화면에 주는 꼴. 한 줄에 말과 문장이 다 있으면 말이 먼저다. */
export const liveSayOf = (lines: readonly SaidLine[]): LiveSay[] =>
  lines.flatMap((line): LiveSay[] => {
    const talk = line.talkKo.trim();
    const en = line.en.trim();
    const material = en === "" ? null : materialKoOf(en);
    return [
      ...(talk === "" ? [] : [{ type: "talk", ko: talk } as const]),
      ...(en === ""
        ? []
        : [
            {
              type: "sentence",
              en,
              meaningKo: material ?? line.meaningKo.trim(),
              meaningFrom: material === null ? "teacher" : "material",
            } as const,
          ]),
    ];
  });

/** 셈에 넘기는 꼴. 말과 문장을 한 줄에 둔다. */
export const sayLinesOf = (say: readonly LiveSay[]): SayLine[] =>
  say.map((s) =>
    s.type === "talk" ? { ko: s.ko, en: null } : { ko: s.meaningKo, en: s.en },
  );

// ── 흘려 받는 도중의 글 ──

const isSaidLine = (value: unknown): value is SaidLine =>
  typeof value === "object" &&
  value !== null &&
  ["talkKo", "en", "meaningKo"].every(
    (key) => typeof (value as Record<string, unknown>)[key] === "string",
  );

function readLine(text: string): SaidLine[] {
  try {
    const value: unknown = JSON.parse(text);
    return isSaidLine(value) ? [value] : [];
  } catch {
    return [];
  }
}

/** 흘려 받는 도중의 글에서 맨 바깥 say 의 닫힌 줄만 읽는다. 닫히지 않은 줄은 내보내지 않는다. */
export function closedLinesOf(textSoFar: string): SaidLine[] {
  const out: SaidLine[] = [];
  let depth = 0;
  let isInString = false;
  let isInSay = false;
  let from = 0;
  let lastKey = "";
  let lineFrom = 0;
  for (let i = 0; i < textSoFar.length; i++) {
    const c = textSoFar[i];
    if (isInString) {
      if (c === "\\") i++;
      else if (c === '"') {
        isInString = false;
        if (depth === 1) lastKey = textSoFar.slice(from, i);
      }
    } else if (c === '"') {
      isInString = true;
      from = i + 1;
    } else if (c === "{" || c === "[") {
      depth++;
      if (depth === 2) isInSay = c === "[" && lastKey === "say";
      if (depth === 3) lineFrom = i;
    } else if (c === "}" || c === "]") {
      depth--;
      if (isInSay && depth === 1) return out;
      if (isInSay && depth === 2)
        out.push(...readLine(textSoFar.slice(lineFrom, i + 1)));
    }
  }
  return out;
}
