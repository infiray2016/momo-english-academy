// 수업 하나를 이루는 글과 문항(꾸러미). 수업 파일(material 의 PackJson)을 엔진이 쓰는 재료로 바꾼다.
// '지금 수업의 꾸러미'는 AsyncLocalStorage 에 둔다. 셈의 순수 함수마다 인자를 더하면 하나만 빠뜨려도 조용히 다른 글로 세게 된다. 정하지 않은 곳에서 읽으면 던진다.
// node 의 모듈을 들여오므로 화면은 이 파일을 가져오지 않는다.
import { AsyncLocalStorage } from "node:async_hooks";
import type { LiveLessonInfo, LivePracticeFrom, LiveSay } from "./contract";
import type { Demand } from "./demand-schema";
import type { Item1 } from "./desk";
import {
  type PackItem,
  type PackJson,
  type PackStory,
  packItemsOf,
} from "./material";
import type { TutorRules } from "./shape";
import type { Stage, Story } from "./stage-schema";

// ── 코드가 쓰는 꼴 ──

/** 준비된 활동 하나. */
export type Prepared = Item1 & {
  id: string;
  /** 활동에 붙인 이름. */
  nameKo: string;
  /** 활동의 칸 말고 처음부터 종이에 함께 보이는 것. */
  shownKo?: string;
  /** 그 활동이 쓰이는 때. 선생님만 본다. */
  whenKo?: string;
};
/** 준비된 문항 하나가 무엇을 묻고, 다른 문항의 답을 알려 주는가. */
export type ItemLink = {
  story: "main" | "n1" | "n2";
  /** 정보 찾기 · 내용 이해 · 관계와 추론 */
  kind: PackItem["demand"];
  /** 답이 같은 문항끼리는 같은 열쇠다. */
  answerKey: string;
  /** 물음 · 보기 · 함께 놓이는 새 문장이 알려 주는 다른 답의 열쇠. */
  tells: readonly string[];
  /** check: 읽기 확인에 쓴다 · more: 추가 연습에만 쓴다 */
  use: "check" | "more";
};
/** 새 글의 문항. answerLineId 는 답이 든 새 글의 문장이다. */
export type NewStoryItem = Prepared & { answerLineId: string };
export type NewStory = {
  id: "n1" | "n2";
  aboutKo: string;
  /** 새 글을 읽는 종이. */
  paper: Prepared;
  items: readonly NewStoryItem[];
};
/** 답이 든 문장(영어와 뜻)과, 답이 되는 일을 풀어 말한 우리말. */
export type Reveal = {
  lines: readonly { en: string; ko: string }[];
  cue: RegExp;
};
export type LessonPack = Omit<LiveLessonInfo, "level"> & {
  level: number;
  unit: number;
  /** 수업을 여는 말. */
  opening: readonly LiveSay[];
  /** 오늘 배울 낱말. ko 가 null 이면 단원 낱말의 뜻을 쓴다. */
  newWords: readonly { en: string; ko: string | null }[];
  story: Story;
  /** 여러 문장에 두루 나와, 같은 내용이라는 증거가 되지 않는 낱말. */
  common: ReadonlySet<string>;
  /** 수업을 여는 때부터 있는 활동. told 는 그 가운데 선생님에게 알리는 것이다. */
  materials: readonly Prepared[];
  told: readonly Prepared[];
  newStories: readonly NewStory[];
  /** 준비된 것 전부(추가 연습의 것까지). */
  shelf: readonly Prepared[];
  links: Readonly<Record<string, ItemLink>>;
  answerIn: Readonly<Record<string, readonly string[]>>;
  paperIn: Readonly<Record<string, readonly string[]>>;
  /** 오늘 글의 문장마다, 우리말만으로 그 문장에 닿는 말. */
  cuesKo: Readonly<Record<string, { answer: RegExp; about: RegExp }>>;
  /** 활동마다, 말하거나 보이면 답을 알려 준 것으로 볼 우리말(도움의 셈). */
  answerCues: Readonly<Record<string, RegExp>>;
  /** 활동마다, 놓이기 전의 말이 답을 드러냈는지 보는 것(CountRules). */
  revealedBy?: Readonly<Record<string, Reveal>>;
  /** '답이 보인 활동'에서 답과 함께 보는 우리말. 물음과 보기가 우리말인 수업에서는 비운다. 보기 자체가 답을 드러낸 것으로 세어지기 때문이다. */
  shownCues: Readonly<Record<string, RegExp>>;
  findDemands: Readonly<Record<string, Demand>>;
  askedKo: Readonly<Record<string, string>>;
  askCardsKo: readonly string[];
  /** 더 풀 글을 고르는 종이에 적힌 이름. */
  practiceKo: Readonly<Record<LivePracticeFrom, string>>;
  /** 물음을 영어로 하는 수업인가. 이때 빈칸 없는 choose.stemEn 은 문장이 아니라 물음이다. */
  asksInEn: boolean;
  /** 수업 파일. */
  json: PackJson;
};

const talk = (ko: string): LiveSay => ({ type: "talk", ko });
const setOf = (words: string) => new Set(words.split(" "));
/** 어느 글에나 나오는 말. 글마다 되풀이해 나오는 낱말은 commonOf 가 더한다. */
const PLAIN_WORDS = setOf(
  "a an the i my me he his him she her it its we our us you your they their them to at on in of for from with by and but so because or not is are am was were be do does did don't doesn't didn't wasn't weren't there this that these those too up very some any all no",
);
const wordsOf = (en: string) =>
  en.toLowerCase().match(/[a-z0-9]+(?:['’][a-z]+)*/g) ?? [];
const COMMON_FROM = 3;
/** 이 수보다 많은 문장에 나오는 낱말은 어느 문장의 것인지 가르지 못한다. */
function commonOf({ sentences }: PackStory): Set<string> {
  const counts = new Map<string, number>();
  for (const { en } of sentences)
    for (const word of new Set(wordsOf(en)))
      counts.set(word, (counts.get(word) ?? 0) + 1);
  const often = [...counts].filter(([, n]) => n >= COMMON_FROM);
  return new Set([...PLAIN_WORDS, ...often.map(([word]) => word)]);
}
/** 화면이 쓰는 글. 낱말의 바뀐 꼴(hurry 의 hurried)도 누르면 뜻이 나오게 낱말 목록에 함께 넣는다. */
const storyOf = ({ title, sentences, glossary }: PackStory): Story => ({
  title,
  sentences: sentences.map(({ id, en, ko }) => ({ id, en, ko })),
  glossary: [
    ...glossary.map(({ en, ko }) => ({ en, ko })),
    ...glossary.flatMap(({ ko, forms = [] }) =>
      forms.map((en) => ({ en, ko })),
    ),
  ],
});
const teachOf = ({ sentences }: PackStory): Record<string, string[]> =>
  Object.fromEntries(sentences.map(({ id, teachKo }) => [id, teachKo]));
/** 적힌 말 가운데 하나가 든 글을 찾는다. 띄어쓰기는 가리지 않는다. */
const anyOf = (words: readonly string[]): RegExp =>
  words.length === 0
    ? /(?!)/
    : new RegExp(
        words
          .map((w) =>
            w
              .trim()
              .split(/\s+/)
              .map((part) => part.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&"))
              .join("\\s*"),
          )
          .join("|"),
      );
const CHECK_KO = {
  info: "정보 찾기로",
  content: "내용 이해로",
  relation: "관계와 추론으로",
};
/** 안내문은 읽기 확인에 쓸 수 있는지를 whenKo 에서 읽게 한다. 갈래가 적혀 있지 않으면 앞에 적는다. */
const checkWhenKo = ({ demand, whenKo }: PackItem) =>
  whenKo.includes("읽기 확인")
    ? whenKo
    : `읽기 확인의 ${CHECK_KO[demand]} 쓸 수 있다. ${whenKo}`;
const BLANK: Stage = {
  kind: "find",
  taskKo: null,
  story: null,
  find: null,
  choose: null,
  build: null,
  compare: null,
  speak: null,
  note: null,
};
/** 물음의 말. 영어로 묻는 수업인데 영어 물음이 없으면 우리말 물음을 대신 쓰지 않고 던진다. */
function askedOf({ id, askEn, askKo }: PackItem, isEn: boolean): string {
  if (!isEn) return askKo;
  if (!askEn) throw new Error(`${id}: 영어로 묻는 수업인데 영어 물음이 없다`);
  return askEn;
}
/** 영어로 묻는 고르기는 stemEn 에 물음을 넣고 stemKo 를 비운다(화면과의 약속). 우리말로 물으면 그 반대다. */
function stageOf(own: PackItem, story: Story | null, isEn: boolean): Stage {
  const asked = askedOf(own, isEn);
  if (own.kind === "find")
    return {
      ...BLANK,
      story,
      find: { questionKo: asked, answerId: own.answerLines[0] ?? "" },
    };
  return {
    ...BLANK,
    kind: "choose",
    story,
    choose: {
      stemEn: isEn ? asked : null,
      // 응답을 읽는 규격은 이 칸을 글로 적어 두었지만, 화면과는 '없으면 null' 로 약속했다
      stemKo: isEn ? (null as unknown as string) : asked,
      options: own.options,
      answer: own.answer,
    },
  };
}
const preparedOf = (
  own: PackItem,
  whenKo: string,
  isEn: boolean,
  story: Story | null = null,
): Prepared => ({
  id: own.id,
  nameKo: own.nameKo,
  category: "comprehension",
  whenKo,
  stage: stageOf(own, story, isEn),
});
/** 이야기 종이에서 아이가 할 일. */
const READ_TASK_KO = "문장을 누르면 들려요. 모르는 낱말을 누르면 뜻이 나와요.";
const paperOf = (id: string, nameKo: string, story: Story): Prepared => ({
  id,
  nameKo,
  category: "other",
  stage: { ...BLANK, kind: "story", taskKo: READ_TASK_KO, story },
});
const READ_KO = { 이야기: "이야기 읽기", 비문학: "글 읽기" } as const;
const startsOf = ({ paragraphs }: PackStory) =>
  paragraphs.flatMap(([first]) => first ?? []);

/** 확인한 수업 파일(readPack)을 엔진이 쓰는 꼴로 바꾼다. */
export function packOf(json: PackJson): LessonPack {
  const { checks, more, notes, newStories } = json;
  const isEn = json.askIn === "en";
  const story = storyOf(json.story);
  const main = [...checks, ...more];
  const all = packItemsOf(json);
  const materials: Prepared[] = [
    paperOf("m1", READ_KO[json.genreKo], story),
    ...checks.map((own) => preparedOf(own, checkWhenKo(own), isEn)),
    ...notes.map(
      ({ id, nameKo, whenKo, linesKo, examples }): Prepared => ({
        id,
        nameKo,
        category: "grammar",
        whenKo,
        stage: {
          ...BLANK,
          kind: "note",
          note: { linesKo, examples },
        },
      }),
    ),
  ];
  const texts = newStories.map((own): NewStory => {
    const text = storyOf(own.story);
    return {
      id: own.id,
      aboutKo: own.aboutKo,
      paper: {
        ...paperOf(own.id, READ_KO[own.genreKo], text),
        whenKo: own.aboutKo,
      },
      items: own.items.map((i) => ({
        ...preparedOf(i, i.whenKo, isEn, text),
        // 답이 든 문장이 하나가 아니면 비워 둔다. 그러면 새 글의 어느 문장을 도왔든 도움으로 센다
        answerLineId:
          i.answerLines.length === 1 ? (i.answerLines[0] ?? "") : "",
      })),
    };
  });
  const linksOf = (
    from: ItemLink["story"],
    use: ItemLink["use"],
    items: readonly PackItem[],
  ) =>
    items.map(({ id, demand: kind, answerKey, tells }): [string, ItemLink] => [
      id,
      { story: from, use, kind, answerKey, tells },
    ]);
  const cues = Object.fromEntries(all.map((i) => [i.id, anyOf(i.cuesKo)]));
  return {
    id: json.id,
    level: json.level,
    unit: json.unit,
    genreKo: json.genreKo,
    titleKo: json.titleKo,
    goalKo: json.goalKo,
    paragraphStarts: Object.fromEntries([
      ["m1", startsOf(json.story)],
      ...newStories.map((n) => [n.id, startsOf(n.story)]),
    ]),
    teachKo: Object.fromEntries([
      ["m1", teachOf(json.story)],
      ...newStories.map((n) => [n.id, teachOf(n.story)]),
    ]),
    opening: json.openKo.map(talk),
    newWords: json.newWords,
    story,
    common: commonOf(json.story),
    materials,
    told: materials,
    newStories: texts,
    shelf: [
      ...materials,
      ...more.map((own) => preparedOf(own, own.whenKo, isEn)),
      ...texts.flatMap(({ paper, items }) => [paper, ...items]),
    ],
    links: Object.fromEntries([
      ...linksOf("main", "check", checks),
      ...linksOf("main", "more", more),
      ...newStories.flatMap((n) => linksOf(n.id, "more", n.items)),
    ]),
    // 글 전체를 묻는 문항은 적지 않는다. 적으면 '답 문장에 남은 도움이 없다'로 읽힌다
    answerIn: Object.fromEntries(
      main.flatMap((i) =>
        i.answerLines.length === 0 ? [] : [[i.id, i.answerLines]],
      ),
    ),
    paperIn: {},
    cuesKo: Object.fromEntries(
      json.story.sentences.map(({ id, ko }) => {
        const own = main.filter((i) => i.answerLines.includes(id));
        const meaning = ko.replace(/[.!?]+$/, "");
        const cue = anyOf([meaning, ...own.flatMap((i) => i.cuesKo)]);
        return [id, { answer: cue, about: cue }];
      }),
    ),
    answerCues: cues,
    shownCues: isEn ? cues : {},
    revealedBy: Object.fromEntries(
      [{ story, items: main }, ...newStories].flatMap((own) =>
        own.items.map(({ id, answerLines, cuesKo, revealsKo }) => [
          id,
          {
            lines: own.story.sentences.filter((s) =>
              answerLines.includes(s.id),
            ),
            cue: anyOf(revealsKo ?? cuesKo),
          },
        ]),
      ),
    ),
    findDemands: Object.fromEntries(
      all
        .filter((i) => i.kind === "find")
        .map((i) => [i.id, i.demand === "relation" ? "infer" : "sentence"]),
    ),
    askedKo: {},
    askCardsKo: json.askCardsKo,
    // 새 글에는 이야기와 비문학이 섞여 있다
    practiceKo: {
      same: `지금 읽은 ${json.genreKo === "비문학" ? "글로" : "이야기로"} 더 연습하기`,
      new: "새로운 짧은 글로 도전하기",
    },
    asksInEn: isEn,
    json,
  };
}

// ── 지금 수업 ──

type Running = {
  pack: LessonPack;
  extra?: TutorRules["extra"] | undefined;
  /** 이 부름에서만 쓰는 보관(perRun). */
  kept: Map<object, unknown>;
};
const running = new AsyncLocalStorage<Running>();
function runningNow(): Running {
  const now = running.getStore();
  if (!now) throw new Error("지금 수업의 꾸러미가 정해지지 않았다");
  return now;
}
export const packNow = (): LessonPack => runningNow().pack;
/** 추가 연습 한 묶음의 문항 수와, 한쪽에서 열 수 있는 묶음의 수. 수업을 열 때의 설정값이다. */
export function extraNow(): { size: number; sets: number } {
  const { extra } = runningNow();
  if (!extra) throw new Error("추가 연습의 수가 정해지지 않았다");
  return { size: extra.batchItems, sets: extra.texts };
}
/** 그 수업의 꾸러미로 run 을 부른다. run 이 시작한 비동기 일에도 이어진다. extra 는 추가 연습을 세는 일에만 있으면 된다. */
export const inPack = <T>(
  pack: LessonPack,
  run: () => T,
  extra: TutorRules["extra"] | undefined = running.getStore()?.extra,
): T => running.run({ pack, extra, kept: new Map() }, run);
/** 꾸러미마다 한 번만 만드는 값. 부를 때마다 지금 수업의 것을 준다. */
export function perPack<T>(make: (pack: LessonPack) => T): () => T {
  const made = new WeakMap<LessonPack, { value: T }>();
  return () => {
    const pack = packNow();
    const known = made.get(pack) ?? { value: make(pack) };
    made.set(pack, known);
    return known.value;
  };
}
/** inPack 을 한 번 부르는 동안만 쓰는 값(셈의 보관). 부를 때마다 새로 만들고 끝나면 버리므로 다른 수업이나 다른 아이의 것과 섞이지 않는다. */
export function perRun<T>(make: () => T): () => T {
  return () => {
    const { kept } = runningNow();
    if (!kept.has(make)) kept.set(make, make());
    return kept.get(make) as T;
  };
}
export const shelfNow = perPack(
  ({ shelf }) => new Map(shelf.map((own) => [own.id, own])),
);
/** 빈칸 없이 영어로만 묻는 고르기인가. 물음을 영어로 하는 수업에서만 그렇게 본다. */
export const isEnAsk = (
  stage: { kind: string } & Partial<Pick<Stage, "choose">>,
) =>
  packNow().asksInEn &&
  stage.kind === "choose" &&
  Boolean(stage.choose?.stemEn?.trim()) &&
  !stage.choose?.stemKo?.trim() &&
  !/_{2,}/.test(stage.choose?.stemEn ?? "");
