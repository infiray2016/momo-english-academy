// 읽기 시제품(live1)의 마친 뒤에 쓰는 재료(13절 C333 · C334): 문항마다 답의 열쇠, 오늘 글의 추가 문항, 새로운 짧은 이야기, 준비된 질문 예시.
// 화면 묶음도 이 파일을 들여올 수 있으므로 node 의 모듈을 들여오지 않는다.
import type { Story } from "@/core/tutor/reading/contract";
import type { Demand } from "@/core/tutor/reading/demand-schema";
import { askOf, findOf, MATERIALS } from "./base-material";
import type { Prepared } from "./past-material";

/** 한 묶음의 문제 수와, 한쪽에서 열 수 있는 묶음의 수. 설계 기본값이고 정식 앱에서는 settings 의 값이 된다. */
export const PRACTICE = { size: 2, sets: 2 } as const;

/** 준비된 문항 하나가 무엇을 묻고, 다른 문항의 답을 알려 주는가. */
export type ItemLink = {
  story: "main" | "n1" | "n2";
  /** 정보 찾기 · 내용 이해 · 관계와 추론 */
  kind: "info" | "content" | "relation";
  /** 답이 같은 문항끼리는 같은 열쇠다. */
  answerKey: string;
  /** 물음 · 보기 · 함께 놓이는 새 문장이 알려 주는 다른 답의 열쇠. */
  tells: readonly string[];
  /** check: 읽기 확인에 쓴다 · more: 추가 연습에만 쓴다 */
  use: "check" | "more";
};

const link = (
  story: ItemLink["story"],
  use: ItemLink["use"],
  kind: ItemLink["kind"],
  answerKey: string,
  ...tells: string[]
): ItemLink => ({ story, kind, answerKey, tells, use });
/**
 * 문항의 id 마다의 열쇠. 앱이 이것으로 이미 답이 나온 문항을 추가 연습의 목록에서 뺀다. 선생님의 글에는 문장으로 적지 않는다.
 * tells 는 아이가 그 종이를 읽는 것만으로 다른 문항의 답을 알 수 있을 때 적고, 애매하면 적는다(덜 내는 쪽).
 */
export const LINKS: Readonly<Record<string, ItemLink>> = {
  // 오늘 글: 읽기 확인. 답의 열쇠가 일곱이라 7문제를 골라도 같은 답을 두 번 묻지 않는다
  m2: link("main", "check", "content", "main-bus"),
  m4: link("main", "check", "info", "main-bus"),
  m3: link("main", "check", "content", "main-milk"),
  m20: link("main", "check", "info", "main-cat-bed"),
  m21: link("main", "check", "relation", "main-egg"),
  m22: link("main", "check", "relation", "main-egg"),
  m23: link("main", "check", "relation", "main-diligent"),
  m24: link("main", "check", "info", "main-writer"),
  m25: link("main", "check", "relation", "main-bed-owner", "main-cat-bed"),
  // 오늘 글: 추가 연습. 넷은 서로의 답도, 확인 물음 뒤에 남은 넷의 답도 알려 주지 않는다
  m8: link("main", "more", "content", "main-new-bus", "main-bus", "main-milk"),
  m9: link("main", "more", "content", "main-new-cat", "main-milk"),
  p1: link("main", "more", "info", "main-not-late", "main-diligent"),
  p2: link("main", "more", "relation", "main-both", "main-egg", "main-writer"),
  // 새 글. n2a 와 n2d 는 물음이 서로의 답을 알려 주어 함께 나오지 않는다. 그 밖에는 서로의 답을 알려 주지 않는다
  n1a: link("n1", "more", "info", "n1-evening"),
  n1b: link("n1", "more", "relation", "n1-sing"),
  n1c: link("n1", "more", "content", "n1-floor"),
  n1d: link("n1", "more", "relation", "n1-smiler"),
  n2a: link("n2", "more", "info", "n2-frog", "n2-finder"),
  n2b: link("n2", "more", "relation", "n2-picture"),
  n2c: link("n2", "more", "content", "n2-garden"),
  n2d: link("n2", "more", "relation", "n2-finder", "n2-frog"),
};

/**
 * 새 글의 문항마다, 선생님이 우리말로 말하면 답을 알려 준 것으로 볼 말. 오늘 글의 문장마다 있는 CUES_KO 와 같은 몫이고, 도움의 셈에만 쓴다.
 * 새 글이 책상에 놓이는 차례부터 본다(read1-facts 의 causesOnNew). 답을 넉넉히 넣되, 물음을 소개하는 말에 나올 낱말만으로는 걸리지 않게 한다.
 * 사람을 묻는 n1d · n2d 는 '아빠' · '할머니'라는 말만으로는 답이 아니다. 그 사람이 그 일을 한다고 말했거나, 한 문장 안에 He · She 와 그 사람이 함께 나왔을 때만 답이다.
 * "아빠 이야기에서 He 가 누구인지 떠올려 봐요."처럼 묻는 말도 센다. 아빠의 이야기라고 하면서 He 를 물으면 답을 거의 알려 주는 것이기 때문이다.
 */
export const ANSWER_CUES: Readonly<Record<string, RegExp>> = {
  n1a: /저녁/,
  n1b: /노래/,
  n1c: /바닥/,
  n1d: /아빠(?:가|는|도|께서)(?! 나[오온])[^.!?\n]*웃|웃는 아빠|웃[^.!?\n]*아빠(?: 이야기)?(?:예요|세요|였|라|죠|지|고|입)|\bHe\b[^.!?\n]*아빠|아빠[^.!?\n]*\bHe\b/,
  n2a: /개구리/,
  n2b: /그림|그린/,
  n2c: /정원/,
  n2d: /할머니(?:가|는|도|께서)(?! 나[오온])[^.!?\n]*(?:발견|찾[았은])|(?:발견한|찾은) 할머니|(?:발견|찾[았은])[^.!?\n]*할머니(?: 이야기)?(?:예요|세요|였|라|죠|지|고|입)|\bShe\b[^.!?\n]*할머니|할머니[^.!?\n]*\bShe\b/,
};

/** 준비된 문장 찾기마다의 요구 수준. 선생님에게 주는 사실('올린 find 의 요구 수준')에 쓴다. */
export const FIND_DEMANDS: Readonly<Record<string, Demand>> = {
  m4: "sentence",
  m20: "sentence",
  m24: "sentence",
  p1: "infer",
  n1a: "sentence",
  n2a: "sentence",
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
/** 오늘 글의 추가 연습에만 쓰는 문항(p1, p2 …). 답이 든 문장은 live1-material 의 ANSWER_IN 에 있다. */
export const MORE_ITEMS: readonly Prepared[] = [
  {
    id: "p1",
    nameKo: "정보 찾기",
    category: "comprehension",
    whenKo: "오늘 글의 더 풀기에 쓴다. 뜻으로 미루어 문장을 찾는다.",
    stage: findOf(
      "형이 학교에 늦지 않는다는 것을 알려 주는 문장을 찾아 눌러요.",
      "s6",
    ),
  },
  {
    id: "p2",
    nameKo: "문장 이어 보기",
    category: "comprehension",
    whenKo:
      "오늘 글의 더 풀기에 쓴다. I 문장과 형 문장을 함께 보아야 답할 수 있다.",
    stage: askOf(
      "글에서 형도 하고 글을 쓴 아이도 하는 일은 무엇인가요?",
      ["무언가를 마셔요", "달걀을 먹어요", "책을 읽어요"],
      "무언가를 마셔요",
    ),
  },
];

/** 새 글 한 편을 글 종이와 문항으로. 문항마다 제 글을 채워, 놓일 때와 도움을 셀 때 모두 그 글로 보게 한다. */
function newStoryOf(
  id: NewStory["id"],
  aboutKo: string,
  story: Story,
  items: readonly {
    id: string;
    nameKo: string;
    /** 답이 든 문장. find 이면 찾을 문장이다. */
    line: string;
    askKo: string;
    /** 고르기의 보기와 답. 없으면 문장 찾기다. */
    pick?: { options: string[]; answer: string };
  }[],
): NewStory {
  return {
    id,
    aboutKo,
    paper: {
      id,
      nameKo: "새 이야기 읽기",
      category: "other",
      stage: {
        kind: "story",
        taskKo: "혼자 읽어 봐요. 모르는 낱말을 누르면 뜻이 나와요.",
        story,
        find: null,
        choose: null,
        build: null,
        compare: null,
        speak: null,
        note: null,
      },
    },
    items: items.map(({ id, nameKo, line, askKo, pick }) => ({
      id,
      nameKo,
      category: "comprehension",
      answerLineId: line,
      stage: pick
        ? askOf(askKo, pick.options, pick.answer, story)
        : findOf(askKo, line, story),
    })),
  };
}
/**
 * 새로운 짧은 이야기(13절 C333). 오늘 글과 읽기 목표(누가 무엇을 하는가 · He 와 She 가 가리키는 사람 · 이어지는 문장)와 문장 꼴(현재형, I 와 다른 한 사람)이 같고 소재가 다르다.
 * 낱말은 이 단원과 앞 단계의 것만 쓴다. 오늘 글의 내용 낱말은 쓰지 않는다: 겹치면 도움이 오늘 글의 문장에도 잘못 남는다.
 * n1d · n2d 는 He · She 가 누구인지를 물음에 이름을 적지 않고 묻는다. 답의 사람을 다른 보기에도 적어, 문항을 놓으며 '아빠' · '할머니'라고만 한 말이 답을 보인 것으로 세어지지 않게 한다.
 * es 가 붙는 꼴(goes, watches)과 has 는 이 수업에서 아직 보지 않은 꼴이라 쓰지 않는다. 제목과 aboutKo 는 문항의 답을 알려 주지 않는다.
 */
export const NEW_STORIES: readonly NewStory[] = [
  newStoryOf(
    "n1",
    "피아노를 치는 아빠 이야기",
    {
      title: "My Dad's Piano",
      sentences: [
        {
          id: "s1",
          en: "My dad plays the piano in the evening.",
          ko: "우리 아빠는 저녁에 피아노를 쳐요.",
        },
        { id: "s2", en: "He sings well, too.", ko: "아빠는 노래도 잘해요." },
        {
          id: "s3",
          en: "I sit on the floor and listen.",
          ko: "나는 바닥에 앉아서 들어요.",
        },
        {
          id: "s4",
          en: "He looks at me and smiles.",
          ko: "아빠는 나를 보고 웃어요.",
        },
      ],
      glossary: [
        { en: "evening", ko: "저녁" },
        { en: "sing", ko: "노래하다" },
        { en: "well", ko: "잘" },
        { en: "too", ko: "~도" },
        { en: "floor", ko: "바닥" },
        { en: "listen", ko: "듣다" },
        { en: "look at", ko: "~을 보다" },
        { en: "smile", ko: "웃다" },
      ],
    },
    [
      {
        id: "n1a",
        nameKo: "정보 찾기",
        line: "s1",
        askKo: "아빠가 언제 피아노를 치는지 알려 주는 문장을 찾아 눌러요.",
      },
      {
        id: "n1b",
        nameKo: "가리키는 말 알기",
        line: "s2",
        askKo: "아빠는 피아노 말고 또 무엇을 잘하나요?",
        pick: {
          options: ["노래하기", "춤추기", "그림 그리기"],
          answer: "노래하기",
        },
      },
      {
        id: "n1c",
        nameKo: "내용 이해하기",
        line: "s3",
        askKo: "글을 쓴 아이는 어디에 앉아 있나요?",
        pick: { options: ["의자에", "소파에", "바닥에"], answer: "바닥에" },
      },
      {
        id: "n1d",
        nameKo: "가리키는 말 알기",
        line: "s4",
        askKo: "아이를 보고 웃는 사람은 누구인가요?",
        pick: {
          options: ["글을 쓴 아이", "아이의 아빠", "아빠의 친구"],
          answer: "아이의 아빠",
        },
      },
    ],
  ),
  newStoryOf(
    "n2",
    "할머니와 보내는 하루 이야기",
    {
      title: "My Grandmother and I",
      sentences: [
        {
          id: "s1",
          en: "My grandmother works in the garden.",
          ko: "우리 할머니는 정원에서 일해요.",
        },
        {
          id: "s2",
          en: "She finds a small frog.",
          ko: "할머니는 작은 개구리를 발견해요.",
        },
        {
          id: "s3",
          en: "I draw the frog in my notebook.",
          ko: "나는 공책에 그 개구리를 그려요.",
        },
        {
          id: "s4",
          en: "She likes my picture.",
          ko: "할머니는 내 그림을 좋아해요.",
        },
      ],
      glossary: [
        { en: "work", ko: "일하다" },
        { en: "garden", ko: "정원" },
        { en: "find", ko: "찾다, 발견하다" },
        { en: "frog", ko: "개구리" },
        { en: "draw", ko: "그리다" },
        { en: "notebook", ko: "공책" },
        { en: "picture", ko: "그림" },
      ],
    },
    [
      {
        id: "n2a",
        nameKo: "정보 찾기",
        line: "s2",
        askKo: "할머니가 무엇을 발견하는지 알려 주는 문장을 찾아 눌러요.",
      },
      {
        id: "n2b",
        nameKo: "문장 이어 보기",
        line: "s4",
        askKo: "할머니가 좋아하는 것은 무엇인가요?",
        pick: {
          options: ["아이가 찍은 사진", "아이가 그린 그림", "아이가 부른 노래"],
          answer: "아이가 그린 그림",
        },
      },
      {
        id: "n2c",
        nameKo: "내용 이해하기",
        line: "s1",
        askKo: "할머니는 어디에서 일하나요?",
        pick: {
          options: ["정원에서", "병원에서", "가게에서"],
          answer: "정원에서",
        },
      },
      {
        id: "n2d",
        nameKo: "가리키는 말 알기",
        line: "s2",
        askKo: "작은 개구리를 발견한 사람은 누구인가요?",
        pick: {
          options: ["글을 쓴 아이", "할머니의 친구", "아이의 할머니"],
          answer: "아이의 할머니",
        },
      },
    ],
  ),
];
/**
 * 준비된 질문 예시. 선생님이 적은 예시가 모자랄 때 앞에서부터 채운다. 오늘 글의 말에 닿는 것 넷과, 어느 글 뒤에 물어도 맞는 말 넷을 번갈아 둔다.
 * 추가 연습에 남을 수 있는 문항의 답을 바로 묻는 말(his bed 가 누구 침대인지 같은 것)은 넣지 않는다. 답해 주고 나면 그 문항이 연습이 되지 않는다.
 */
export const ASK_CARDS_KO: readonly string[] = [
  "wakes up은 무슨 뜻이에요?",
  "마지막 문장을 다시 읽어 주세요.",
  "왜 drinks에는 s가 붙어요?",
  "오늘 배운 것을 더 쉽게 설명해 주세요.",
  "He는 누구를 가리켜요?",
  "새 낱말이 들어간 다른 문장도 보여 주세요.",
  "early는 언제 쓰는 말이에요?",
  "모르는 낱말이 나오면 어떻게 읽어요?",
];

/** 책상에 올릴 수 있는 준비된 것 모두: 수업의 활동, 추가 문항, 새 글과 그 문항. */
export const SHELF_ITEMS: readonly Prepared[] = [
  ...MATERIALS,
  ...MORE_ITEMS,
  ...NEW_STORIES.flatMap(({ paper, items }) => [paper, ...items]),
];
