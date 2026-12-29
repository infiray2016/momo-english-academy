// 34단어 글("형의 아침")로 만든 시험용 수업. 정식 수업이 아니다. 앱의 코드는 이것을 들여오지 못한다.
// 규칙의 시험이 많이 기대는 재료라 활동의 꼴(쓰기 · 순서 놓기까지)을 그대로 둔다. 수업 파일로는 적을 수 없는 활동이 있어, 꾸러미는 손으로 채우고 json 에는 엔진이 읽는 글만 적는다.
// 물음과 보기가 모두 우리말이라, 우리말로 묻는 수업(askIn ko)의 시험도 된다.

import { aroundEach, describe } from "vitest";
import { rulesNow } from "@/core/tutor/reading/chain";
import type { PackJson } from "@/core/tutor/reading/material";
import { inPack, type LessonPack } from "@/core/tutor/reading/pack";
import { type LiveSource, sourceWith } from "@/core/tutor/reading/source";
import { tutorPrompts } from "@/server/tutor/prompts";
import {
  ANSWER_IN,
  ASKED_KO,
  MATERIALS,
  PAPER_IN,
  TOLD_MATERIALS,
} from "./base-material";
import {
  ANSWER_CUES,
  ASK_CARDS_KO,
  FIND_DEMANDS,
  LINKS,
  NEW_STORIES,
  SHELF_ITEMS,
} from "./base-practice";
import { BASE_ID } from "./fake-teacher";
import {
  CUES_KO,
  GOAL_KO,
  NEW_WORDS,
  PROFILE_KO,
  STORY,
} from "./past-material";
import { areaOf } from "./seed-lesson";

const OPEN_KO = [
  "오늘은 형의 아침 이야기를 같이 읽어 볼 거예요. 고양이도 한 번 나와요.",
  "먼저 혼자 훑어봐도 되고, '계속해요'를 누르면 제가 첫 문장부터 읽어 줄게요.",
];
/** 수업을 여는 말. */
export const OPENING = OPEN_KO.map((ko) => ({ type: "talk", ko }) as const);

const { title, sentences, glossary } = STORY;
const BASE_JSON: PackJson = {
  id: BASE_ID,
  level: 4,
  unit: 1,
  genreKo: "이야기",
  titleKo: "형의 아침",
  goalKo: GOAL_KO,
  learnKo: "다른 한 사람이 하는 일을 나타내는 말의 s",
  topicKo: "형의 아침",
  openKo: OPEN_KO,
  afterReadKo: "이제 '계속해요'를 누르면 문제를 풀어 볼게요.",
  childKo: PROFILE_KO,
  newWords: NEW_WORDS.map((en) => ({ en, ko: en })),
  elementKo: ["다른 한 사람이 하는 일에는 s 가 붙는다."],
  callKo: ["아빠 문장은"],
  story: {
    title,
    paragraphs: [sentences.map((s) => s.id)],
    sentences: sentences.map((s) => ({
      ...s,
      teachKo: ["시험용 설명이에요."],
    })),
    glossary: glossary.map((g) => ({ ...g })),
  },
  notes: [],
  checks: [],
  more: [],
  newStories: [],
  askCardsKo: [...ASK_CARDS_KO],
  askIn: "ko",
  revision: 0,
  correction: 0,
};

const setOf = (words: string) => new Set(words.split(" "));
export const BASE_PACK: LessonPack = {
  id: BASE_ID,
  level: BASE_JSON.level,
  unit: BASE_JSON.unit,
  genreKo: BASE_JSON.genreKo,
  titleKo: BASE_JSON.titleKo,
  goalKo: GOAL_KO,
  paragraphStarts: {},
  teachKo: {},
  opening: OPENING,
  newWords: NEW_WORDS.map((en) => ({ en, ko: null })),
  story: STORY,
  common: setOf(
    "a an the i my he his she her it we you they to at on in of and is are am do does brother cat too up",
  ),
  materials: MATERIALS,
  told: TOLD_MATERIALS,
  newStories: NEW_STORIES,
  shelf: SHELF_ITEMS,
  links: LINKS,
  answerIn: ANSWER_IN,
  paperIn: PAPER_IN,
  cuesKo: CUES_KO,
  answerCues: ANSWER_CUES,
  shownCues: {},
  findDemands: FIND_DEMANDS,
  askedKo: ASKED_KO,
  askCardsKo: ASK_CARDS_KO,
  practiceKo: {
    same: "지금 읽은 이야기로 더 연습하기",
    new: "새로운 짧은 이야기로 도전하기",
  },
  asksInEn: false,
  json: BASE_JSON,
};
/** 34단어 수업의 재료. */
export const baseSource: LiveSource = sourceWith(BASE_PACK, {
  content: BASE_JSON,
  area: areaOf(BASE_JSON),
  teacherNameKo: "미나",
  prompts: tutorPrompts,
});
/** 꾸러미로 만든 재료. 정하지 않으면 34단어 수업이다. */
export const loadLiveSource = (pack: LessonPack = BASE_PACK): LiveSource =>
  pack === BASE_PACK
    ? baseSource
    : sourceWith(pack, {
        content: pack.json,
        area: areaOf(pack.json),
        teacherNameKo: "미나",
        prompts: tutorPrompts,
      });
/** 34단어 수업의 셈의 규칙. */
export const COUNT_RULES = inPack(BASE_PACK, rulesNow);
/** 순수 함수의 시험을 34단어 수업의 꾸러미 안에서 돌린다. 엔진은 꾸러미를 정하지 않은 곳에서 던진다. */
export const inBasePack = () =>
  aroundEach(async (run) => {
    await inPack(BASE_PACK, run);
  });
/** 묶음의 몸에서도 셈을 하는 시험에 쓴다. 몸은 시험을 돌리기 전에 실행되어 inBasePack 이 닿지 않는다. */
export const describeBase = (name: string, body: () => void) =>
  describe(name, () => inPack(BASE_PACK, body));
