// 서버가 준 걸음(trail)과 책상(LiveDesk)을 시안의 종이(Paper)로 바꾼다. 화면이 따로 기억하는 종이는 없다. 모두 순수 함수다.

import type {
  LiveDesk,
  LiveGiven,
  LivePeek,
  LiveTrailItem,
  LiveView,
} from "@/core/tutor/reading/contract";
import type { Draft, Paper, Play } from "./parts/player";
import { missingOn } from "./parts/point";
import type { Beat, Scene, SceneStage } from "./parts/scene-types";
import {
  builtOf,
  framePartsOf,
  piecesOf,
  plain,
  same,
  slotCountsOf,
  splitTail,
} from "./parts/text";
import type { Gloss, Point, Stage, Story } from "./parts/types";
import {
  type Ask,
  isEnglish,
  isPassage,
  type PassageDraft,
  type PassageStory,
  passageOf,
  withForms,
} from "./passage";
import { MATERIALS, STORY, WHO_KO } from "./past-lesson";
import type { NowReading } from "./voice/speech";
import { sentencesOf } from "./voice/voice-parts";
import { CHOOSE_KO, isBaseLesson, STORY_KO, wordingOf } from "./wording";

type Build = NonNullable<Stage["build"]>;

/** 글의 제목 옆에 붙는 그림(시안의 읽기 장면과 같다). */
const PICTURES: Readonly<Record<string, string[]>> = {
  [STORY.title]: ["milk"],
};
const storyOnPaper = (
  story: Story | null,
  passage: Pick<PassageStory, "starts" | "teach">,
): PassageStory | null =>
  story && {
    ...story,
    pictures: PICTURES[story.title],
    ...passage,
  };

// 준비된 활동에는 활동의 칸 말고도 종이에 처음부터 보이는 것이 있다(read1-material 의 shownKo).
// 선생님은 그것이 보인다고 알고 있으므로 화면도 같은 것을 보인다. 계약의 LiveDesk 에는 그 칸이 없어 준비된 활동의 id 로 찾는다.
// id 는 34단어 수업의 것이다. 다른 수업에서는 같은 id 가 다른 활동일 수 있어 쓰지 않는다(isBaseLesson).
const WHO = [
  { labelKo: WHO_KO[0], en: "I" },
  { labelKo: WHO_KO[1], en: "My brother" },
];
const WITH_WHO = new Set(["m5", "m6"]);
const EVIDENCE = { id: "m4", of: "m2" };
const WITH_BEFORE = new Set(["m13", "m14", "m15"]);
const askedIn = (id: string) => {
  const stage = MATERIALS.find((m) => m.id === id)?.stage;
  return stage?.kind === "choose" ? stage.choose : null;
};

const bare = (text: string) =>
  text
    .trim()
    .replace(/[.!?]+$/, "")
    .replace(/\s+/g, " ");
/** 물음과 할 일을 한 쪽지에 잇는다. 빈 것은 빼고, 같은 글은 한 번만 적는다. */
const slipText = (...texts: (string | null | undefined)[]) =>
  texts
    .filter((t): t is string => Boolean(t?.trim()))
    .filter((t, i, all) => all.findIndex((x) => bare(x) === bare(t)) === i)
    .join(" ");
const askOf = (en: string, taskKo: string | null): Ask => ({
  en,
  ko: taskKo && bare(taskKo) !== bare(en) ? taskKo : null,
});

/**
 * 시안의 종이가 그리는 꼴로 바꾼다. 활동의 글은 바꾸지 않는다.
 * 시안의 쪽지(slip.ts)는 물음이 있는 choose · compare 와 write · note 에서 taskKo 를 쓰지 않는다. 선생님은 할 일을 거기에만 적으므로 물음 뒤에 이어 보인다.
 */
export function stageOnPaper(
  desk: LiveDesk,
  isBase = true,
): SceneStage & { ask?: Ask } {
  const { id, stage } = desk;
  /** 34단어 수업의 준비된 활동인가. 그때에만 id 로 찾는 것을 붙인다. */
  const isPrepared = isBase && !desk.isMade;
  if (stage.kind === "write")
    return {
      kind: "write",
      taskKo: stage.taskKo,
      promptKo: slipText(stage.write.promptKo, stage.taskKo),
      isOwn: true,
      first: isPrepared && WITH_BEFORE.has(id) ? { text: null } : null,
    };
  if (stage.kind === "choose" && stage.choose) {
    const { stemEn, stemKo } = stage.choose;
    // 시안의 종이는 글과 빈칸 문장을 함께 그리지 못한다. 둘 다 오면 빈칸 문장을 물음 쪽지에 적는다
    const isBoth = desk.story !== null && Boolean(stemEn);
    // 영어 물음은 우리말 할 일보다 먼저 오고, 쪽지에서 영어 글꼴로 보인다(slip.tsx)
    const isAskedEn =
      isBoth &&
      !stemKo?.trim() &&
      isEnglish(stemEn ?? "") &&
      !/__/.test(stemEn ?? "");
    if (isAskedEn && stemEn)
      return {
        ...stage,
        ask: askOf(stemEn, stage.taskKo),
        choose: {
          ...stage.choose,
          stemEn: null,
          stemKo: slipText(stemEn, stage.taskKo),
        },
      };
    return {
      ...stage,
      choose: {
        ...stage.choose,
        stemEn: isBoth ? null : stemEn,
        stemKo: isBoth
          ? slipText(stage.taskKo, stemEn, stemKo)
          : stemEn
            ? stemKo
            : slipText(stemKo, stage.taskKo),
        isNew: stage.story?.sentences.length === 1,
      },
    };
  }
  if (stage.kind === "compare" && stage.compare)
    return {
      ...stage,
      compare: {
        ...stage.compare,
        askKo: stage.compare.askKo
          ? slipText(stage.compare.askKo, stage.taskKo)
          : stage.compare.askKo,
        who: isPrepared && WITH_WHO.has(id) ? WHO : null,
      },
    };
  if (stage.kind === "note" && stage.note && stage.taskKo) {
    const { linesKo } = stage.note;
    const isSaid = linesKo.some((l) => bare(l) === bare(stage.taskKo ?? ""));
    if (!isSaid)
      return {
        ...stage,
        note: { ...stage.note, linesKo: [...linesKo, stage.taskKo] },
      };
  }
  if (stage.kind === "find" && stage.find) {
    const asked =
      isPrepared && id === EVIDENCE.id ? askedIn(EVIDENCE.of) : null;
    const { questionKo } = stage.find;
    return {
      ...stage,
      ...(isEnglish(questionKo) && {
        ask: askOf(questionKo, stage.taskKo),
      }),
      // 시안의 쪽지가 둘을 이어 적으므로 여기서 이어 두고 taskKo 는 비운다
      taskKo: null,
      find: {
        ...stage.find,
        questionKo: slipText(questionKo, stage.taskKo),
        ...(asked && { ofKo: asked.stemKo, answerKo: asked.answer }),
      },
    };
  }
  return stage;
}

/** 아직 글을 내지 않은 쓰기 종이인가. 쓰기는 필수 통과 과제가 아니라서, 아무것도 적지 않고 넘길 수 있다(13절 C325). */
export const isUnwritten = ({ stage, sent }: Pick<Sheet, "stage" | "sent">) =>
  stage.kind === "write" && sent === null;
/**
 * 답을 내지 않고 차례를 넘기는 단추의 이름. 넘길 수 없는 종이이면 null.
 * canPass 가 없는 지난 기록에서는 보기만 하는 종이만 넘긴다.
 */
export const passKoOf = (
  { stage, isViewOnly, canPass = isViewOnly, isNewStory }: LiveDesk,
  {
    isBlank = false,
    isLong = false,
  }: {
    /** 아직 글을 내지 않은 쓰기 종이인가(isUnwritten). */
    isBlank?: boolean;
    /** 문단으로 이은 긴 글의 종이인가(passage.ts 의 isPassage). */
    isLong?: boolean;
  } = {},
): "계속해요" | "다 읽었어요" | "다 봤어요" | "넘어갈래요" | null => {
  if (!canPass) return null;
  if (isBlank) return "넘어갈래요";
  // 추가 연습의 새 글은 아이가 혼자 읽는다(13절 C333). 긴 글은 새 글도 화면이 먼저 읽어 주므로 오늘 글과 같은 이름이다(C351)
  if (stage.kind === "story")
    return isNewStory && !isLong ? "다 읽었어요" : "계속해요";
  return isViewOnly ? "다 봤어요" : "계속해요";
};

/** 종이에 지금 넣어 둔 답이나 글. 덜 했으면 null. */
export function answerOn({
  stage,
  draft,
}: Pick<Paper, "stage" | "draft">): string | null {
  if (stage.kind === "write") return draft.text.trim() || null;
  if (stage.kind !== "build") return draft.picked;
  return stage.build && !draft.slots.includes(null)
    ? builtOf(stage.build, draft.slots)
    : null;
}
/** 종이에 있는 것이 마지막으로 낸 답 그대로인가. 만든 문장은 문장 부호와 대소문자를 견주지 않는다. */
function isAsSent(sheet: Sheet): boolean {
  const now = answerOn(sheet);
  if (now === null || sheet.sent === null) return false;
  return sheet.stage.kind === "build"
    ? same(now, sheet.sent)
    : now === sheet.sent;
}
/** 낼 수 있는 새 답이 있는가. 이미 한 활동의 종이에서는 답을 바꾼 때에만 참이다. */
export const hasNewAnswer = (sheet: Sheet): boolean =>
  answerOn(sheet) !== null && !isAsSent(sheet);

const lettersOf = (text: string) =>
  text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
/**
 * 소리가 지금 읽는 문장을 이 종이의 글에서 짚을 자리. 글이 그려지는 종이에서만 찾고, 답 찾기 종이에서는 짚은 문장이 답으로 보이므로 찾지 않는다.
 * 아이가 그 문장을 눌러 듣는 것(열쇠가 문장의 id)은 종이가 스스로 표시하므로 들지 않는다. 여기서도 짚으면 다 읽은 뒤 선생님이 짚은 문장으로 종이가 밀려, 방금 편 뜻이 가려진다.
 */
export function readPointOf(
  { stage, story }: Pick<Paper, "stage" | "story">,
  reading: NowReading | null,
): Point | null {
  if (!story || reading?.lang !== "en") return null;
  if (!["story", "choose", "write"].includes(stage.kind)) return null;
  const line = story.sentences.find(
    (s) => lettersOf(s.en) === lettersOf(reading.text),
  );
  return line && line.id !== reading.key
    ? { sentenceId: line.id, word: null }
    : null;
}

/** 소리를 낼 수 없는 서버에서 보일 종이. 이야기 쪽지에 있는 '누르면 들려요'는 되지 않는 일이라 그 문장만 뺀다(재료의 글은 그대로 둔다). */
export function withoutSoundGuide(paper: Paper): Paper {
  const { stage } = paper;
  if (stage.kind !== "story" || !stage.taskKo) return paper;
  const left = sentencesOf(stage.taskKo).filter((t) => !/누르면 들려/.test(t));
  return { ...paper, stage: { ...stage, taskKo: left.join(" ") || null } };
}
/**
 * 소리를 낼 수 없는 서버에서 책상에 넘길 것. 시안의 책상은 넘긴 종이가 맨 위의 종이와 같은 것(같은 객체)일 때만 지금 할 일로 적으므로,
 * 종이를 바꾸면 종이 묶음의 그 종이도 함께 바꾼다. 펴 보는 앞 종이는 묶음의 맨 위가 아니라 그대로 '지나온 할 일'이다.
 */
export function quietDeskOf(play: Play, paper: Paper) {
  const quiet = withoutSoundGuide(paper);
  const papers = play.papers.map((p) => (p === paper ? quiet : p));
  return { paper: quiet, play: { ...play, papers } };
}

const NO_SLOTS = {
  story: null,
  find: null,
  choose: null,
  build: null,
  compare: null,
};
/**
 * 쓰기 종이의 글을 시안의 글 부품(StoryPaper)에 넘길 꼴. 그 부품은 고르기이면 문장을 눌렀을 때 소리만 내고, 이야기이면 뜻도 편다.
 * 도움을 받기 전에는 뜻이 물음의 답을 그대로 알려 주므로 소리만 낸다.
 */
export const readingOf = (paper: Paper): Paper => ({
  ...paper,
  stage: {
    ...NO_SLOTS,
    kind: paper.isAided ? "story" : "choose",
    taskKo: null,
  },
});

/** 낱말을 편 자리: 그 낱말이 든 문장과, 거기에 보인 꼴(drink 를 drinks 로 적은 문장도 있다). 어느 문장인지 알 수 없으면 빈 글이다. */
function wordPlaceOf(
  { sentences, glossary }: Story,
  { en }: Gloss,
  touchedId: string | null,
) {
  // 다른 꼴로 적힌 낱말(hurry 의 hurried)도 그 낱말이다
  const forms = withForms(glossary).filter((g) => g.of === en);
  const places = sentences.flatMap(({ id, en: line }) => {
    const piece = piecesOf(line, forms).find((p) => p.gloss);
    return piece ? [{ sentenceId: id, word: splitTail(piece.text)[0] }] : [];
  });
  return (
    places.find((p) => p.sentenceId === touchedId) ??
    (places.length === 1 && places[0]
      ? places[0]
      : { sentenceId: "", word: en })
  );
}
/** 앞 종이를 펴 볼 때의 모습: 전에 펴 둔 문장과 낱말의 뜻을 접는다. 누르지 않아도 뜻이 보이면 알림 없이 답이 드러나므로, 다시 눌러 펴게 하고 그때 편 것으로 알린다. */
export const foldedOf = <P extends Pick<Paper, "draft">>(paper: P): P => ({
  ...paper,
  draft: { ...paper.draft, opened: [], words: [] },
});
/**
 * 돌아온 종이에 전에 펴 둔 채로 놓인 뜻 가운데, 지금 보이는 것으로 한 번 더 알릴 것.
 * 다른 활동을 지키는 동안 돌아온 때에만 준다. 지키는 활동은 이미 놓였던 것이라, 그 답에 닿는 뜻이 여기에 보이면 그 활동을 푸는 동안 본 것이다.
 * 지키는 활동이 없으면 뒤에 놓일 활동보다 앞선 열람이고, 처음 편 때에 이미 알렸다.
 */
export const backOpenOf = (
  { deskIsBack, kept }: Pick<LiveView, "deskIsBack" | "kept">,
  top: Paper | undefined,
): LivePeek[] =>
  top && deskIsBack && kept.length > 0
    ? peeksOf(foldedOf(top), top.draft, null)
    : [];
/**
 * 이 누름으로 한국어 뜻이 새로 펴진 문장과 낱말. touchedId 는 방금 누른 문장이다.
 * 접은 것과 소리만 난 누름은 들지 않는다(그때는 opened 와 words 가 늘지 않는다). 낱말 목록에 없는 낱말은 쪽지가 펴져도 뜻이 없어 들지 않는다.
 */
export function peeksOf(
  { id: deskId, draft, story }: Paper,
  { opened = [], words = [] }: Partial<Draft>,
  touchedId: string | null,
): LivePeek[] {
  const lines = opened.filter((s) => !draft.opened.includes(s));
  const peeks = lines.map((sentenceId): LivePeek => ({ deskId, sentenceId }));
  if (!story) return peeks;
  for (const gloss of story.glossary)
    if (words.includes(gloss.en) && !draft.words.includes(gloss.en))
      peeks.push({ deskId, ...wordPlaceOf(story, gloss, touchedId) });
  return peeks;
}

const emptyDraft = (stage: SceneStage): Draft => ({
  opened: [],
  words: [],
  picked: null,
  slots:
    stage.kind === "build" && stage.build
      ? Array(slotCountsOf(stage.build).reduce((a, b) => a + b, 0)).fill(null)
      : [],
  slotAt: null,
  text: "",
  piles: [],
  isHintOpen: false,
});

/** 지나온 종이 하나. 서버의 걸음(trail)과 지금 책상에서만 만든다. */
export type Sheet = Paper & {
  /** 이 종이에서 마지막으로 낸 답이나 글. 아직 내지 않았으면 null. */
  sent: string | null;
  /** 이 종이에서 골라 틀린 보기. 문제가 책상에 그대로 남아 다시 고르는 동안 쌓인다. */
  missed: string[];
  /** 선생님의 응답 없이 닫힌 걸음이 이 종이에 있는가. */
  isNoReply: boolean;
  /** 덮인 채 앱이 지키고 있어, 이따가 다시 놓일 활동의 종이인가. */
  isKept: boolean;
};
export type Papers = {
  list: Sheet[];
  /** 지금 책상의 종이. 앞의 것은 '지나온 종이'다. */
  topKey: string | null;
};
export const NO_PAPERS: Papers = { list: [], topKey: null };
export const topPaper = ({ list, topKey }: Papers) =>
  list.find((p) => p.key === topKey);

/** 지금 책상에 아이가 넣었지만 아직 서버가 받지 않은 것. key 는 deskKeyOf 의 값이다. */
export type Edit = {
  key: string | null;
  draft: Partial<Draft>;
  /** 뜻을 눌러 본 낱말(눌렀다가 접은 것도 남는다). 긴 글의 종이는 이것을 보내지 않는다(passage.ts 의 openWordsOn). */
  looked: string[];
};
export const NO_EDIT: Edit = { key: null, draft: {}, looked: [] };

/** 종이를 만드는 데 쓰는 값. 모두 서버가 준 것이다. */
type Shown = Pick<
  LiveView,
  | "turn"
  | "desk"
  | "deskPutAt"
  | "mark"
  | "trail"
  | "pending"
  | "kept"
  | "lesson"
>;
/** 종이에 남는 것만 추린 걸음. 기다리는 차례의 입력도 걸음 하나로 본다. */
type Step = Pick<
  LiveTrailItem,
  | "turn"
  | "desk"
  | "deskPutAt"
  | "given"
  | "mark"
  | "help"
  | "point"
  | "noReply"
>;
/** 같은 책상에서 이어진 걸음들. 종이 한 장이 된다. */
type Group = {
  key: string;
  desk: LiveDesk;
  /** 이 책상이 놓인 차례. 같은 활동이라도 새로 놓이면 다른 종이다. */
  putAt: number;
  steps: Step[];
  /** 이 책상을 놓은 걸음(바로 앞 걸음). 맨 처음 책상이면 없다. */
  opener: Step | undefined;
  /** 이 종이를 받기 전에 가장 최근에 쓴 글. */
  before: string | null;
  /** 지금 책상이면 다음 입력의 차례 번호. */
  nextTurn: number | null;
};

function stepsOf({ trail, pending, desk, deskPutAt, mark }: Shown): Step[] {
  if (!pending || !desk) return trail;
  const { turn, given } = pending;
  const verdict = mark?.turn === turn ? mark.verdict : null;
  const step = {
    turn,
    desk,
    deskPutAt,
    given,
    mark: verdict,
    help: null,
    point: null,
    noReply: null,
  };
  return [...trail, step];
}
function groupsOf(view: Shown): Group[] {
  const groups: Group[] = [];
  let opener: Step | undefined;
  let before: string | null = null;
  const groupFor = (desk: LiveDesk, putAt: number, turn: number): Group => {
    const last = groups.at(-1);
    // 같은 활동이라도 선생님이 새로 놓았으면 새 종이다. 앞 종이에는 앞에 낸 답이 그대로 남는다
    if (last?.desk.id === desk.id && last.putAt === putAt) return last;
    const key = `${desk.id}#${turn}`;
    const group = {
      key,
      desk,
      putAt,
      steps: [],
      opener,
      before,
      nextTurn: null,
    };
    groups.push(group);
    return group;
  };
  for (const step of stepsOf(view)) {
    const group = groupFor(step.desk, step.deskPutAt, step.turn);
    group.desk = step.desk;
    group.steps.push(step);
    opener = step;
    if (step.given.kind === "write") before = step.given.text;
  }
  if (view.desk) {
    const group = groupFor(view.desk, view.deskPutAt, view.turn + 1);
    group.desk = view.desk;
    group.nextTurn = view.turn + 1;
  }
  return groups;
}

/** 만든 문장을 카드의 자리로 되돌린다. 같은 카드로 그 문장을 만들 수 없으면 null. */
export function slotsOf(build: Build, answer: string): number[] | null {
  const wordsIn = (text: string) => plain(text).split(" ").filter(Boolean);
  const target = wordsIn(answer);
  const tiles = build.tiles.map(wordsIn);
  const [head = [], ...rest] = framePartsOf(build).map(wordsIn);
  const counts = slotCountsOf(build);
  const isAt = (at: number, words: string[]) =>
    words.every((w, i) => target[at + i] === w);
  const fill = (
    blank: number,
    left: number,
    at: number,
    used: number[],
  ): number[] | null => {
    if (left === 0) {
      const after = rest[blank] ?? [];
      const next = at + after.length;
      if (!isAt(at, after)) return null;
      const count = counts[blank + 1];
      if (count !== undefined) return fill(blank + 1, count, next, used);
      return next === target.length ? used : null;
    }
    for (const [i, tile] of tiles.entries()) {
      if (used.includes(i) || !isAt(at, tile)) continue;
      const got = fill(blank, left - 1, at + tile.length, [...used, i]);
      if (got) return got;
    }
    return null;
  };
  return isAt(0, head) ? fill(0, counts[0] ?? 0, head.length, []) : null;
}

/**
 * 아이가 낸 것을 종이의 칸으로 되돌린다. 선생님께 쓴 말과 '모르겠어요'는 종이에 남지 않는다.
 * 긴 글에서는 펴져 있는 낱말이 다음 '계속해요'에 실리므로, 이미 보낸 낱말을 도로 펴지 않는다(13절 C351).
 */
function draftOf(
  given: LiveGiven,
  { stage, story }: Pick<Sheet, "stage" | "story">,
): Partial<Draft> {
  if (given.kind === "write") return { text: given.text };
  if (given.kind === "seen")
    return isPassage(story) ? {} : { words: given.words };
  if (given.kind !== "answer") return {};
  if (stage.kind !== "build" || !stage.build) return { picked: given.answer };
  const slots = slotsOf(stage.build, given.answer);
  return slots ? { slots } : {};
}

/** 아이가 모르겠다고 했거나 선생님이 도움을 준 걸음인가. 그 활동을 하던 중의 걸음만 넘긴다. */
const isHelped = ({ given, help }: Step) =>
  given.kind === "stuck" || (help !== null && help !== "none");

/** 수업에 따라 이름이 달라지는 종이의 이름(wording.ts). 새 문장 하나를 읽는 고르기는 시안의 이름 그대로다. */
const namedOf = (stage: SceneStage) => {
  if (stage.kind === "story") return STORY_KO;
  return stage.kind === "choose" && !stage.choose?.isNew ? CHOOSE_KO : null;
};
/** 걸음들을 차례로 종이에 옮긴다. */
function sheetOf(group: Group, title: string | undefined, view: Shown) {
  const { key, desk, steps, opener, before, nextTurn } = group;
  const placed = stageOnPaper(desk, isBaseLesson(view));
  const wording = wordingOf(view);
  // 종이의 이름은 시안의 표에 있다. 수업에 따라 달라지는 이름만 종이에 붙인다(joints.mjs)
  const nameKo = namedOf(placed);
  const stage =
    nameKo && wording(nameKo) !== nameKo
      ? { ...placed, labelKo: wording(nameKo) }
      : placed;
  const story = storyOnPaper(desk.story, passageOf(view, desk));
  const paper: Sheet = {
    key,
    id: desk.id,
    stage,
    story,
    tagKo: null,
    draft: emptyDraft(stage),
    verdict: null,
    tries: [],
    isDone: false,
    isPraised: false,
    before,
    solo: null,
    isAided: false,
    together: null,
    heard: null,
    isSameText: story !== null && title === story.title,
    isAside: false,
    isTry: false,
    role: null,
    isStarted: false,
    picks: [],
    sent: null,
    missed: [],
    isNoReply: steps.some((s) => s.noReply !== null),
    isKept: false,
  };
  // 낱말을 누르는 견주기는 아이가 답한 뒤나 선생님이 짚은 뒤부터 서로 다른 낱말이 강조된다(stage-spec.md 가 선생님에게 그렇게 알린다)
  let isToned = false;
  let deskKey = key;
  let wasDone = false;
  let last = opener;
  /** 걸음을 하기 직전의 종이. 했던 활동이 안 한 것으로 돌아왔으면 선생님이 같은 활동을 새로 올린 것이라 비운다. */
  const enter = (isDone: boolean, turn: number) => {
    if (wasDone && !isDone) {
      paper.draft = emptyDraft(stage);
      paper.verdict = null;
      paper.sent = null;
      paper.missed = [];
      isToned = false;
      deskKey = `${key}~${turn}`;
    }
    if (last?.point && !missingOn(paper, last.point)) isToned = true;
    if (isDone) isToned = true;
    wasDone = isDone;
  };
  for (const step of steps) {
    enter(step.desk.done, step.turn);
    paper.draft = { ...paper.draft, ...draftOf(step.given, paper) };
    if (step.given.kind === "answer") {
      paper.verdict = step.mark;
      paper.sent = step.given.answer;
      if (step.mark === "wrong") paper.missed.push(step.given.answer);
    }
    if (step.given.kind === "write") paper.sent = step.given.text.trim();
    last = step;
  }
  if (nextTurn !== null) enter(desk.done, nextTurn);
  // 시안의 종이는 tries 가 비어 있지 않은 것으로 강조를 안다. 값은 어디에도 보이지 않으며 맞고 틀림의 판정이 아니다
  if (stage.kind === "compare" && isToned) paper.tries = ["right"];
  return { paper, deskKey };
}

/** 지금 책상을 가리키는 이름. 같은 활동이라도 새로 놓이면 달라져, 앞에 넣던 것이 새 종이에 섞이지 않는다. */
export function deskKeyOf(view: Shown): string | null {
  const group = view.desk ? groupsOf(view).at(-1) : undefined;
  return group ? sheetOf(group, undefined, view).deskKey : null;
}

/** 책상 위의 종이 모두. 지나온 종이는 서버가 준 걸음 그대로이고, 아직 보내지 않은 것은 지금 종이와, 덮인 채 기다리는 활동의 종이(aside)에만 얹는다. */
export function papersOf(
  view: Shown,
  edit: Edit = NO_EDIT,
  aside: readonly Edit[] = [],
): Papers {
  let title: string | undefined;
  let topKey: string | null = null;
  const groups = groupsOf(view);
  // 같은 활동이 두 번 덮였으면 가장 나중 종이가 기다리는 종이다
  const waiting = new Set(
    view.kept.map((k) => groups.findLast((g) => g.desk.id === k.deskId)),
  );
  /** 도움을 받은 활동. 덮였다가 새 종이로 돌아와도 같은 활동이다. */
  const aided = new Set<string>();
  const list = groups.map((group) => {
    const { paper, deskKey } = sheetOf(group, title, view);
    if (group.steps.some(isHelped)) aided.add(paper.id);
    paper.isAided = aided.has(paper.id);
    title = paper.story?.title;
    if (group.nextTurn === null) {
      if (!waiting.has(group)) return paper;
      const { draft } = aside.find((e) => e.key === deskKey) ?? NO_EDIT;
      return { ...paper, isKept: true, draft: { ...paper.draft, ...draft } };
    }
    topKey = paper.key;
    if (edit.key !== deskKey) return paper;
    const next = { ...paper, draft: { ...paper.draft, ...edit.draft } };
    // 답을 바꾸면 앞의 답에 붙은 표시를 지운다. 맞힌 답을 그대로 다시 누른 것은 바꾼 것이 아니다
    const isTouched = "picked" in edit.draft || "slots" in edit.draft;
    const isKept = paper.verdict === "right" && isAsSent(next);
    return isTouched && !isKept ? { ...next, verdict: null } : next;
  });
  return { list, topKey };
}

const editOn = (edit: Edit, key: string | null): Edit =>
  edit.key === key ? edit : { ...NO_EDIT, key };
/** 지금 종이에 아이가 넣은 것을 더한다. */
export const drafted = (
  edit: Edit,
  key: string | null,
  patch: Partial<Draft>,
): Edit => {
  const now = editOn(edit, key);
  return { ...now, draft: { ...now.draft, ...patch } };
};
export const lookedAt = (
  edit: Edit,
  key: string | null,
  word: string,
): Edit => {
  const now = editOn(edit, key);
  return { ...now, looked: [...new Set([...now.looked, word])] };
};
/** 열쇠가 가리키는 활동의 id. */
export const deskIdIn = (key: string | null) =>
  key?.slice(0, key.lastIndexOf("#"));
/**
 * 책상마다 넣던 것에서 지금 종이의 것과, 앱이 지키는 활동의 것(aside)을 가른다.
 * 지키던 활동이 돌아오면 새 종이라도 넣던 것을 이어 쓴다. 선생님이 같은 활동을 새로 놓았거나 활동을 내려놓았으면 버린다.
 */
export function sortedEdits(
  view: LiveView,
  edits: readonly Edit[],
): { edit: Edit; aside: Edit[] } {
  const key = deskKeyOf(view);
  const isOf = (id: string | undefined) => (edit: Edit) =>
    id !== undefined && deskIdIn(edit.key) === id;
  const mine =
    edits.find((e) => e.key === key) ??
    (view.deskIsBack ? edits.find(isOf(view.desk?.id)) : undefined);
  return {
    edit: mine ? { ...mine, key } : NO_EDIT,
    aside: edits.filter(
      (e) => e !== mine && view.kept.some((k) => isOf(k.deskId)(e)),
    ),
  };
}
/** 서버가 받은 답이나 글은 걸음에 들었으므로 여기서 뺀다. 펴 놓은 뜻은 그대로 둔다. */
export const accepted = (edit: Edit): Edit => {
  const { opened, words, isHintOpen, wordAt } =
    edit.draft as Partial<PassageDraft>;
  const place = wordAt === undefined ? {} : { wordAt };
  return {
    ...edit,
    draft: {
      ...(opened && { opened }),
      ...(words && { words }),
      ...place,
      ...(isHintOpen !== undefined && { isHintOpen }),
    },
  };
};

/** 선생님이 내어 준 말을 눌러 보낸 것의 이름. 자판으로 쓴 말과 가른다. */
export const TAPPED_KO = "눌러서 보낸 말";
/** 말풍선 위에 붙는 것. 이 화면에는 마이크가 없어 '한 말'이라고 하지 않는다. */
export type Said = { nameKo: string; text: string };
/** 아이가 가장 최근에 쓴 말이나 누른 단추. 책상에 낸 답은 종이에 남으므로 여기에는 없다. */
export function saidOf({
  trail,
  pending,
}: Pick<LiveView, "trail"> & {
  pending: { given: LiveGiven } | null;
}): Said | null {
  const given = (pending ?? trail.at(-1))?.given;
  if (given?.kind === "talk")
    return {
      nameKo: given.isOffer ? TAPPED_KO : "내가 보낸 말",
      text: given.text,
    };
  return given?.kind === "stuck"
    ? { nameKo: "내가 누른 단추", text: "모르겠어요" }
    : null;
}

/** '선생님께 쓰기' 칸에 쓸 수 있는 글자 수(서버의 한도와 같다). */
export const MAX_TALK = 300;
const ASKED = /^([^,?]+), 이 낱말 무슨 뜻이에요\?$/;
/**
 * 쓰던 말 뒤에 낱말을 묻는 글을 붙인다. 한도를 넘게 되면 붙이지 않고 쓰던 말을 그대로 둔다.
 * openWords(긴 글에서 지금 펴져 있는 낱말)를 주면, 칸에 남은 것이 이미 접은 낱말의 물음뿐일 때 그 자리에 새 물음을 넣는다.
 */
export function askedWord(
  text: string,
  word: string,
  openWords?: readonly string[],
): string {
  const was = ASKED.exec(text.trim())?.[1];
  const isCancelled =
    openWords !== undefined && was !== undefined && !openWords.includes(was);
  const next = [
    isCancelled ? "" : text.trim(),
    `${word}, 이 낱말 무슨 뜻이에요?`,
  ]
    .filter(Boolean)
    .join(" ");
  return next.length > MAX_TALK ? text : next;
}

// ── 시안의 부품이 받는 상태 ──
// 시안의 책상과 선생님 자리는 장면 대본의 상태(Play)를 받는다. 대본은 없으므로 두 부품이 읽는 칸만 뜻 있게 채운다.

const BEAT: Beat = {
  id: "live",
  teacher: { state: "explain", say: [] },
  next: { on: "answer", right: "", wrong: "" },
};
const SCENE: Scene = {
  id: "live",
  no: 0,
  titleKo: "",
  area: "reading",
  teacher: "mina",
  learner: { labelKo: "", profileKo: "", tone: "warm" },
  goalKo: "",
  whereKo: "",
  tryKo: [],
  start: BEAT.id,
  beats: [BEAT],
  asks: [],
  askFallback: [],
};
export function playOf({
  papers,
  no,
  say,
  point,
  said,
  isThinking,
}: {
  papers: Papers;
  /** 몇째 차례의 말인지. */
  no: number;
  say: Play["voice"]["say"];
  point: Point | null;
  /** 말풍선 위에 붙는 것. */
  said: Said | null;
  /** 선생님의 첫 말을 기다리는 중인가(점 표시). */
  isThinking: boolean;
}): Play & { saidNameKo: string } {
  return {
    scene: SCENE,
    beat: BEAT,
    step: no,
    voice: { say, state: "explain", point, no, isOld: false },
    papers: papers.list,
    stack: papers.topKey === null ? [] : [papers.topKey],
    nowKo: null,
    goal: { textKo: "", reached: [] },
    said: said?.text ?? null,
    // 시안의 선생님 자리가 이 이름을 쓰게 하는 것은 joints.mjs 다
    saidNameKo: said?.nameKo ?? "",
    lastText: null,
    log: [],
    did: [],
    sampleKo: null,
    shown: [],
    dropped: [],
    mic: { phase: "idle" },
    ask: null,
    marks: [],
    held: [],
    heldNext: null,
    soloRight: {},
    soloSaid: {},
    reviewed: [],
    pending: isThinking ? { kind: "beat", to: BEAT.id } : null,
    missed: [],
    trail: [],
  };
}
