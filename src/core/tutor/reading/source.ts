// 수업 하나의 안내문과 재료. 수업 파일과 단계 규격(TutorArea)과 안내문의 글(TutorPrompts)로 Claude 에 보낼 글을 만든다.
// 어느 단계의 수업인지는 받은 값으로만 안다. 여기에 단계나 수업의 이름을 적지 않는다.
import { createHash } from "node:crypto";
import { z } from "zod";
import {
  buildLexicon,
  type Lexicon,
  lemmasOf,
  tokenize,
} from "@/core/seed/text";
import { WIRE_LIVE } from "./live-schema";
import { type PackJson, packItemsOf, readPack } from "./material";
import {
  inPack,
  type LessonPack,
  type Prepared,
  packNow,
  packOf,
  perPack,
} from "./pack";
import type {
  TutorArea,
  TutorPrompts,
  TutorRules,
  TutorSetup,
  TutorSource,
} from "./shape";
import type { Stage1 } from "./turn-schema";

/** 엔진 안에서 쓰는 재료. 끝점에는 TutorSource 의 칸만 약속한다. */
export type LiveSource = TutorSource & {
  lesson: LessonPack;
  /** 이 단계까지의 낱말로 만든 사전. 바뀐 꼴을 한 낱말로 센다. */
  lexicon: Lexicon;
  unitWords: TutorArea["unitWords"];
  teacherNameKo: string;
  /** 첫 차례의 글 앞에 붙는, 수업을 여는 글(새 낱말 · 준비된 활동 · 수업을 연 말). */
  startText: string;
  /** 차례마다 보내는 글의 틀. */
  turnText: string;
  systemOf(check: CheckRange): string;
};

// ── 안내문의 자리 ──

type Values = Readonly<Record<string, string>>;
/** 안내문의 {{이름}} 자리를 채운다. 값이 없는 자리와 쓰이지 않은 값이 있으면 던진다. */
export function fillTemplate(template: string, values: Values): string {
  const used = new Set<string>();
  const filled = template.replace(/\{\{(\w+)\}\}/g, (_, name: string) => {
    const value = values[name];
    if (value === undefined) throw new Error(`안내문의 빈 자리: ${name}`);
    used.add(name);
    return value;
  });
  const unused = Object.keys(values).filter((name) => !used.has(name));
  if (unused.length > 0)
    throw new Error(`안내문에 없는 자리: ${unused.join(", ")}`);
  return filled;
}
/** 안내문의 글 하나를 꺼내 자리를 채운다. */
const sayingOf =
  (prompts: TutorPrompts) =>
  (name: string, values: Values = {}): string => {
    const text = prompts[name];
    if (text === undefined) throw new Error(`안내문에 없는 글: ${name}`);
    return fillTemplate(text, values);
  };
type Saying = ReturnType<typeof sayingOf>;

/** 읽기 확인의 기준 수와 폭(13절 C333). 수업을 막는 규칙이 아니다. 앱은 이 수로 수업을 끊거나 물음을 채우지 않고, 안내문에 적어 줄 뿐이다. */
export type CheckRange = { base: number; min: number; max: number };
export const checkRangeOf = ({
  parent: { checkBase },
  check: { min, step, max },
}: Pick<TutorRules, "parent" | "check">): CheckRange => ({
  base: checkBase,
  min,
  max: Math.min(checkBase + step, max),
});

const listed = (words: readonly string[]) =>
  words.map((w) => `"${w}"`).join(", ");
/** 따옴표에 넣은 우리말 뒤의 '라는'. 받침이 있으면 '이라는'이다. */
const namedAs = (ko: string) =>
  `'${ko}'${((ko.codePointAt(ko.length - 1) ?? 0) - 0xac00) % 28 === 0 ? "라는" : "이라는"}`;
/** 글의 여러 문장에 나오는 낱말인가. */
const isOften = ({ sentences }: PackJson["story"], word: string) =>
  sentences.filter(({ en }) =>
    en
      .toLowerCase()
      .split(/[^a-z']+/)
      .includes(word),
  ).length >= 3;

/** 글의 내용을 묻는 법. 영어로 묻는 수업과 우리말로 묻는 수업에서 갈린다. */
const askOf = ({ askIn }: PackJson, say: Saying, name: string) =>
  say(`${name}${askIn === "en" ? "En" : "Ko"}`);
const stageSpecOf = (json: PackJson, say: Saying) =>
  say("stageSpec", {
    noteRule: say("noteRule", {
      notes: json.notes.map((n) => n.id).join(" · "),
    }),
    askRule: askOf(json, say, "askRule"),
    askChoose: askOf(json, say, "askChoose"),
    askStory: askOf(json, say, "askStory"),
    buildLike: say("buildLike"),
  });
/** 수업 파일에서 채우는 자리. */
function slotsOf(json: PackJson, say: Saying): Values {
  const { genreKo, openKo, afterReadKo, notes, story, callKo, newWords } = json;
  // 꼴을 가리켜 부르는 보기라, 글에 ed 가 붙은 꼴로 나온 한 낱말짜리 말을 먼저 고른다
  const verb = story.glossary.find(
    ({ en, forms = [] }) =>
      /^[a-z]+$/.test(en) && forms.some((f) => /ed$/.test(f)),
  );
  const [word] = newWords;
  const plain = new Set(["he", "i", "my", "the"]);
  const often = [...packNow().common].filter(
    (w) => !plain.has(w) && isOften(story, w),
  );
  const same = [
    "firstPass",
    "newRead",
    "checkAfter",
    "nextStep",
    "sayLength",
    "storyPeople",
    "listener",
    "sameTry",
    "againWay",
    "missedCheck",
    "missedMore",
    "missedNew",
    "keptMissed",
    "answerHelp",
  ];
  return {
    ...Object.fromEntries(
      same.map((name) => [
        name,
        say(name, name === "firstPass" ? { afterReadKo } : {}),
      ]),
    ),
    openingSaid: `${listed(openKo)}라는 말이`,
    formFacts: [
      ...(notes.length === 0
        ? []
        : [
            say("notesReady", {
              notes: notes
                .map(
                  ({ id, nameKo, whenKo }) =>
                    `${id}(${nameKo}): ${whenKo.replace(/\.?$/, ".")}`,
                )
                .join(" "),
            }),
          ]),
      say("formLines"),
    ].join("\n"),
    formWhy: "",
    commonWords: ["he", "I", "my", "the", ...often].join(", "),
    wordLike: `'${(verb ?? word)?.en ?? "이"} 같은 말'`,
    callNames: listed(callKo),
    otherLine: "",
    glossTalk: `(${word?.en}, 이 말은 ${namedAs(word?.ko ?? "")} 뜻이에요)`,
    longText: `\n\n${say("longText", {
      storyIs: genreKo === "비문학" ? "글의 내용이" : "이야기가",
      longTextAsk: json.askIn === "en" ? say("longTextAskEn") : "",
    })}`,
    stageSpec: stageSpecOf(json, say),
  };
}
function systemTextOf(
  json: PackJson,
  { area, teacherNameKo }: TutorSetup,
  say: Saying,
  { base, min, max }: CheckRange,
): string {
  return say("system", {
    ...slotsOf(json, say),
    checkBase: String(base),
    checkMin: String(min),
    checkMax: String(max),
    teacherNameKo,
    teacherPersonaKo: say("teacherPersonaKo"),
    areaKo: say("areaKo"),
    level: String(json.level),
    cefr: area.cefr,
    canDo: area.canDo,
    goalKo: json.goalKo,
    learningElement: json.learnKo,
    topic: json.topicKo,
    sentenceMaxWords: String(area.sentenceMaxWords),
    areaLimits: say("areaLimits", { title: json.story.title }),
    unitWordsWithKo: area.unitWords
      .map(({ word, ko }) => `${word}(${ko})`)
      .join(", "),
    knownWords: area.knownWords.join(", "),
    grammarFacts: json.elementKo.map((fact) => `- ${fact}`).join("\n"),
    childProfile: json.childKo,
  });
}

// ── 재료를 알리는 글 ──

/** 활동의 종류에 맞는 칸. */
const slotOf = (stage: Stage1) => {
  if (stage.kind === "write") return stage.write;
  return stage.kind === "story" ? null : stage[stage.kind];
};
/** 수업 파일의 글마다 그 원래 꼴(문단 · 끊어 읽기 · 설명). 화면의 그림 이름은 선생님에게 쓸 데가 없어 뺀다. */
const textsNow = perPack(
  ({ json }) =>
    new Map(
      [{ id: "m1", story: json.story }, ...json.newStories].map(
        ({ id, story: { icon: _, ...story } }) => [id, story],
      ),
    ),
);
/** 영어 물음의 우리말 뜻. 우리말로 묻는 수업에서는 물음 자체라 따로 적지 않는다. */
const askKoNow = perPack(
  ({ json }) =>
    new Map(
      json.askIn === "en" ? packItemsOf(json).map((i) => [i.id, i.askKo]) : [],
    ),
);
/** 준비된 활동 하나를 안내문의 한 줄로. 같은 글을 되풀이해 적지 않는다. 열쇠의 차례까지 선생님이 보는 글이다. */
function materialLine({
  id,
  nameKo,
  stage,
  category,
  shownKo,
  whenKo,
}: Prepared): string {
  const own = stage.kind === "write" ? null : stage.story;
  const showsMain = stage.kind === "find" || stage.kind === "choose";
  const story = textsNow().get(id) ?? own ?? (showsMain ? "m1" : null);
  const askKo = askKoNow().get(id);
  return JSON.stringify({
    id,
    nameKo,
    kind: stage.kind,
    category,
    ...(stage.taskKo ? { taskKo: stage.taskKo } : {}),
    ...(story ? { story } : {}),
    ...(shownKo ? { shownKo } : {}),
    ...(whenKo ? { whenKo } : {}),
    ...slotOf(stage),
    ...(askKo === undefined ? {} : { askKo }),
  });
}
/** 준비된 활동을 선생님에게 주는 글로, 한 줄에 하나. */
export const materialsTextNow = (items: readonly Prepared[]): string =>
  items.map(materialLine).join("\n");
function lessonWordsOf({ newWords, story }: PackJson, lexicon: Lexicon) {
  return newWords
    .map(({ en, ko }) => {
      const used = story.sentences.filter((s) =>
        lemmasOf(tokenize(s.en), lexicon).some(
          ({ surface, parts }) =>
            surface.toLowerCase() === en.toLowerCase() ||
            parts.some((p) => p.ids.includes(en)),
        ),
      );
      const at = used.map((s) => s.en).join(" / ");
      return `- ${en}: ${ko}.${at === "" ? "" : ` 글에서: ${at}`}`;
    })
    .join("\n");
}

// ── 수업 하나 ──

const hashOf = (parts: readonly string[]) =>
  createHash("sha256").update(JSON.stringify(parts)).digest("hex").slice(0, 32);

export const sourceOf = (setup: TutorSetup): LiveSource =>
  sourceWith(packOf(readPack(setup.content)), setup);
/** 만들어 둔 꾸러미로 재료를 만든다. */
export function sourceWith(lesson: LessonPack, setup: TutorSetup): LiveSource {
  const { area, teacherNameKo, prompts } = setup;
  const { json: pack } = lesson;
  const lexicon = buildLexicon(area.vocab);
  const say = sayingOf(prompts);
  return inPack(lesson, () => {
    const startText = say("start", {
      lessonWords: lessonWordsOf(pack, lexicon),
      askNote: pack.askIn === "en" ? say("askNoteEn") : "",
      materials: materialsTextNow(lesson.told),
      log: say("openingLog", { opening: pack.openKo.join(" ") }),
    });
    // 차례의 틀은 부를 때마다 채우므로 여기서는 꺼내기만 한다
    const turnText = prompts.turn;
    if (turnText === undefined) throw new Error("안내문에 없는 글: turn");
    const systemOf = (check: CheckRange) =>
      inPack(lesson, () => systemTextOf(pack, setup, say, check));
    return {
      pack,
      // 읽기 확인의 수는 수업마다 정해지고 상태에 담기므로 열쇠에 넣지 않는다
      promptKey: hashOf([
        systemOf({ base: 0, min: 0, max: 0 }),
        startText,
        turnText,
        materialsTextNow(lesson.shelf),
        JSON.stringify(z.toJSONSchema(WIRE_LIVE)),
      ]),
      lesson,
      lexicon,
      unitWords: area.unitWords,
      teacherNameKo,
      startText,
      turnText,
      systemOf,
    };
  });
}
