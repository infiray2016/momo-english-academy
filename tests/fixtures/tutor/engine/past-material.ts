// 읽기 교수 능력 실험의 고정 재료. 글 · 목표 · 활동 · 앞에서 선생님이 한 말은 시안 prototypes/lesson-classroom-demo/src/scenes/s02-reading.ts 와
// 그 장면이 쓰는 kit.ts 에서 글자 그대로 옮겼다(시안은 읽기만 한다). 준비 호출은 쓰지 않는다.

import type { Stage1, Story } from "@/core/tutor/reading/contract";
import type { Item1 } from "@/core/tutor/reading/desk";
import type { SayLine } from "@/core/tutor/reading/stage-schema";

const ko = (text: string): SayLine => ({ ko: text, en: null });

export const GOAL_KO = "형의 아침 이야기를 읽고, 누가 무엇을 하는지 알아봐요.";
/** 꼭 배울 낱말 셋(단원 낱말에 있다). */
export const NEW_WORDS = ["wake", "early", "arrive"] as const;
/** 시안의 읽기 장면에 적힌 학습자. */
export const PROFILE_KO =
  "초등 4학년. 영어를 어려워하지만 모르는 낱말은 바로 묻습니다.";

export const STORY: Story = {
  title: "My Brother's Morning",
  sentences: [
    {
      id: "s1",
      en: "My brother wakes up early.",
      ko: "우리 형은 일찍 일어나요.",
    },
    { id: "s2", en: "I drink juice.", ko: "나는 주스를 마셔요." },
    { id: "s3", en: "My brother drinks milk.", ko: "우리 형은 우유를 마셔요." },
    { id: "s4", en: "He eats an egg, too.", ko: "형은 달걀도 먹어요." },
    {
      id: "s5",
      en: "He takes the bus to school.",
      ko: "형은 버스를 타고 학교에 가요.",
    },
    {
      id: "s6",
      en: "He arrives at school early.",
      ko: "형은 학교에 일찍 도착해요.",
    },
    {
      id: "s7",
      en: "My cat sleeps on his bed.",
      ko: "우리 고양이는 형 침대에서 자요.",
    },
  ],
  glossary: [
    { en: "wake up", ko: "일어나다" },
    { en: "early", ko: "일찍" },
    { en: "drink", ko: "마시다" },
    { en: "too", ko: "~도" },
    { en: "take", ko: "타다" },
    { en: "arrive", ko: "도착하다" },
  ],
};

/**
 * 한국어로 묻고 답하는 활동이 글의 어느 문장에 닿는지 가르는 말(기록의 셈에만 쓴다).
 * answer 는 그 문장의 답이 되는 말이라 선생님이 말하면 '답을 말함'이고, about 은 묻는 말에 나와도 그 문장에 닿는다고 볼 말이다.
 */
export const CUES_KO: Readonly<
  Record<string, { answer: RegExp; about: RegExp }>
> = {
  s1: { answer: /일어[나났난]/, about: /일찍/ },
  s2: { answer: /주스/, about: /마[시셔셨신십]/ },
  s3: { answer: /우유/, about: /마[시셔셨신십]/ },
  s4: { answer: /달걀|계란/, about: /먹/ },
  s5: { answer: /버스|타[고요는다죠]|탄다|타나/, about: /학교/ },
  s6: { answer: /도착/, about: /학교|일찍/ },
  s7: { answer: /침대/, about: /고양이|자요|잔다|자나|잠/ },
};

const EMPTY = {
  taskKo: null,
  story: null,
  find: null,
  choose: null,
  build: null,
  compare: null,
  speak: null,
  note: null,
};
const askText = (
  stemKo: string,
  options: string[],
  answer: string,
  story: Story | null = null,
): Stage1 => ({
  ...EMPTY,
  kind: "choose",
  story,
  choose: { stemEn: null, stemKo, options, answer },
});
const note = (
  linesKo: string[],
  examples: { en: string; ko: string }[],
): Stage1 => ({ ...EMPTY, kind: "note", note: { linesKo, examples } });
/** 글의 문장을 적힌 차례대로 예문으로. */
const fromStory = (...ids: string[]) =>
  ids.flatMap((id) =>
    STORY.sentences
      .filter((s) => s.id === id)
      .map(({ en, ko }) => ({ en, ko })),
  );
const write = (promptKo: string): Stage1 => ({
  kind: "write",
  taskKo: null,
  write: { promptKo },
});
const drinkPair = {
  leftEn: "I drink juice.",
  leftKo: "나는 주스를 마셔요.",
  rightEn: "My brother drinks milk.",
  rightKo: "우리 형은 우유를 마셔요.",
  focus: ["drink", "drinks"],
};
const newSentence = (
  en: string,
  meaningKo: string,
  glossary: Story["glossary"],
): Story => ({
  title: "새 문장",
  sentences: [{ id: "s1", en, ko: meaningKo }],
  glossary,
});

/** 견주는 두 문장 위에 붙는 이름표(왼쪽, 오른쪽). */
const WHO_KO = ["내가 마셔요", "형이 마셔요"] as const;
const TAGS_KO = `왼쪽 문장 위에 이름표 "${WHO_KO[0]}", 오른쪽 문장 위에 이름표 "${WHO_KO[1]}"`;
const WROTE_KO = "아이가 바로 앞에 쓴 말(있을 때)";

export type Prepared = Item1 & {
  id: string;
  /** 시안에서 그 활동에 붙인 이름. */
  nameKo: string;
  /** 활동의 칸 말고 처음부터 종이에 함께 보이는 것. */
  shownKo?: string;
  /** 시안에서 그 활동이 쓰이는 때(s02-reading.ts 의 ownNext 가 가르는 길). */
  whenKo?: string;
};
export const MATERIALS: readonly Prepared[] = [
  {
    id: "m1",
    nameKo: "이야기 읽기",
    category: "other",
    stage: {
      ...EMPTY,
      kind: "story",
      taskKo: "문장을 누르면 들려요. 모르는 낱말을 누르면 뜻이 나와요.",
      story: STORY,
    },
  },
  {
    id: "m2",
    nameKo: "내용 이해하기",
    category: "comprehension",
    stage: askText(
      "형은 학교에 어떻게 가나요?",
      ["걸어서", "버스를 타고", "자동차로"],
      "버스를 타고",
    ),
  },
  {
    id: "m3",
    nameKo: "내용 이해하기",
    category: "comprehension",
    stage: askText("형은 무엇을 마시나요?", ["주스", "우유", "물"], "우유"),
  },
  {
    id: "m4",
    nameKo: "근거 찾기",
    category: "comprehension",
    stage: {
      ...EMPTY,
      kind: "find",
      find: {
        questionKo: "답을 알려 주는 문장을 찾아 눌러요.",
        answerId: "s5",
      },
    },
    shownKo:
      '물음 "형은 학교에 어떻게 가나요?"와 그 답 "버스를 타고"(아이가 무엇을 골랐든 이 답이 적혀 있다)',
  },
  {
    id: "m5",
    nameKo: "잠깐 견주기",
    category: "grammar",
    shownKo: `${TAGS_KO}. I 와 My brother 에 밑줄`,
    stage: {
      ...EMPTY,
      kind: "compare",
      taskKo: "두 문장에서 다른 곳을 봐요.",
      compare: { ...drinkPair, askKo: null, answerWord: null },
    },
  },
  {
    id: "m6",
    nameKo: "잠깐 견주기",
    category: "grammar",
    shownKo: TAGS_KO,
    stage: {
      ...EMPTY,
      kind: "compare",
      compare: {
        ...drinkPair,
        askKo: "형 문장에서 '마셔요'가 어떻게 달라졌는지 그 낱말을 눌러요.",
        answerWord: "drinks",
      },
    },
  },
  {
    id: "m7",
    nameKo: "내 말로 설명하기",
    category: "comprehension",
    stage: write("형의 아침을 한두 마디로 말해 볼래요? 우리말로 해도 돼요."),
  },
  {
    id: "m8",
    nameKo: "새 문장에 적용하기",
    category: "comprehension",
    stage: askText(
      "이 문장에서 형은 무엇을 하나요?",
      ["일찍 일어나요", "일찍 버스를 타요", "우유를 마셔요"],
      "일찍 버스를 타요",
      newSentence(
        "My brother takes the bus early.",
        "우리 형은 일찍 버스를 타요.",
        [
          { en: "take", ko: "타다" },
          { en: "early", ko: "일찍" },
        ],
      ),
    ),
  },
  {
    id: "m9",
    nameKo: "새 문장에 적용하기",
    category: "comprehension",
    stage: askText(
      "이 문장에서는 누가 우유를 마시나요?",
      ["나", "우리 형", "우리 고양이"],
      "우리 고양이",
      newSentence("My cat drinks milk.", "우리 고양이는 우유를 마셔요.", [
        { en: "drink", ko: "마시다" },
      ]),
    ),
  },
  {
    id: "m10",
    nameKo: "다시 살펴보기",
    category: "other",
    stage: note(
      ["He 는 앞에 나온 형이에요.", "takes the bus 는 '버스를 탄다'예요."],
      fromStory("s5"),
    ),
  },
  {
    id: "m11",
    nameKo: "다시 살펴보기",
    category: "other",
    stage: note(
      ["문장의 맨 앞에 누가 마시는지 나와요."],
      fromStory("s2", "s3"),
    ),
  },
  {
    id: "m12",
    nameKo: "다시 살펴보기",
    category: "other",
    stage: note(
      [
        "takes the bus 는 '버스를 탄다'예요.",
        "누가 하는지는 문장 맨 앞에 있어요.",
      ],
      fromStory("s5", "s2", "s3"),
    ),
  },
  {
    id: "m13",
    nameKo: "내 말로 설명하기",
    category: "comprehension",
    stage: write("형이 아침에 한 일 하나는 무엇이에요? 우리말로 해도 돼요."),
    shownKo: WROTE_KO,
    whenKo:
      "m7 에 아이가 쓴 말이 글의 어느 이야기인지 알아보지 못했을 때, 한 가지로 좁혀 되묻는다",
  },
  {
    id: "m14",
    nameKo: "내 말로 설명하기",
    category: "comprehension",
    stage: write(
      "그 낱말로 누가 무엇을 했는지 적어 볼래요? 우리말로 해도 돼요.",
    ),
    shownKo: WROTE_KO,
    whenKo:
      "m7 이나 m15 에 아이가 글에 나온 낱말만 쓰고 누가 무엇을 했는지는 쓰지 않았을 때 되묻는다. '그 낱말'은 아이가 바로 앞에 쓴 낱말이다",
  },
  {
    id: "m15",
    nameKo: "내 말로 설명하기",
    category: "comprehension",
    stage: write("방금 본 문장은 어떤 이야기예요? 우리말로 해도 돼요."),
    shownKo: WROTE_KO,
  },
  // 아래 둘은 아이가 물었을 때 잠깐 올리는 종이다(kit.ts 의 askWhyS · askExample)
  {
    id: "m16",
    nameKo: "잠깐 보는 종이",
    category: "grammar",
    stage: {
      ...EMPTY,
      kind: "compare",
      taskKo: "두 문장에서 다른 곳을 봐요.",
      compare: {
        leftEn: "I read books.",
        leftKo: "나는 책을 읽어요.",
        rightEn: "Dad reads books.",
        rightKo: "아빠는 책을 읽어요.",
        focus: ["read", "reads"],
        askKo: null,
        answerWord: null,
      },
    },
  },
  {
    id: "m17",
    nameKo: "잠깐 보는 종이",
    category: "grammar",
    stage: note(
      ["다른 한 사람이 하는 일에는 s 가 붙어요."],
      [
        { en: "Mom sings in the car.", ko: "엄마는 차에서 노래해요." },
        { en: "My dog runs fast.", ko: "우리 개는 빨리 달려요." },
      ],
    ),
  },
];

/** 갈래가 시작되기 전에 선생님이 이미 한 말. 시안의 대사 그대로다. */
export const TOLD = {
  read: [
    ko("형이 아침에 하는 일을 적은 글이에요. 고양이도 한 번 나와요."),
    ko("읽는 동안 저는 기다릴게요."),
  ],
  bus: [ko("그럼 글에 나온 일을 물어볼게요. 글은 그대로 두고 봐도 돼요.")],
  busNarrow: [
    ko("그렇게 간다는 말은 글에 없어요. 다시 읽어 볼까요?"),
    ko("He 는 앞에 나온 형이에요. 형이 학교에 가는 문장을 찾아 읽어 봐요."),
  ],
  drink: [
    ko("형은 버스를 타고 학교에 일찍 도착하죠."),
    ko("아침에 마시는 것도 나왔어요."),
  ],
  drinkNext: [ko("이번에는 아침에 마시는 거예요.")],
  drinkNarrow: [
    ko("마시는 이야기는 두 문장에 나와요."),
    ko("누가 마시는지, 문장의 맨 앞을 다시 읽어 봐요."),
  ],
  own: [
    ko("글은 '지나온 종이'에서 다시 볼 수 있어요."),
    ko("이번에는 문제가 아니에요. 형의 아침을 저한테 들려줘요."),
  ],
} as const satisfies Record<string, readonly SayLine[]>;
