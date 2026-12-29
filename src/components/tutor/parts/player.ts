// 장면 대본을 따라가는 순수 함수. 화면은 이 상태만 보고 그리고, 시간이 드는 일(말하는 시간 · 준비하는 시간)만 화면이 맡는다.

import { slipOf } from "../slip";
import {
  added,
  closed,
  type Did,
  type From,
  type How,
  isAsked,
  isEnglish,
  isOnlyOpened,
  type Tool,
  type Way,
} from "./did";
import type { Draft, Paper } from "./paper";
import { missingOn } from "./point";
import type {
  AskRoute,
  Beat,
  DeskOp,
  Focus,
  Next,
  Passed,
  Scene,
  SceneStage,
  TaskRole,
  TeacherState,
  VoiceRoute,
  WriteStage,
} from "./scene-types";
import {
  isAskOf,
  judge,
  plain,
  planOf,
  routed,
  same,
  slotCountsOf,
} from "./text";
import type { Point, SayLine, Stage, Story, Verdict } from "./types";

export type { Draft, Paper };

type BuildParts = NonNullable<Stage["build"]>;

/** 말풍선의 한 줄. slipKo 가 있으면 종이의 물음 쪽지에서 그대로 가져온 할 일이다(값은 줄 앞의 이름표). */
export type VoiceLine = SayLine & { slipKo?: string };
export type Voice = {
  say: VoiceLine[];
  state: TeacherState;
  point: Point | null;
  /** 새 말이 올 때마다 늘어난다. */
  no: number;
  /** 이미 다 한 말(물음에서 돌아왔을 때). */
  isOld: boolean;
};
export type TalkLine = {
  id: number;
  who: "me" | "teacher";
  text: string;
  ko: string;
  /** 말하지 않고 글로 답함. */
  isTyped?: boolean;
};
/** 그리지 않고 버린 짚기(시안 도구에만 보인다). */
export type Dropped = { beat: string; point: Point; whyKo: string };
/** 묻기 전의 자리. */
type Mark = {
  beat: Beat;
  voice: Voice;
  stack: string[];
  nowKo: string | null;
  goal: Play["goal"];
  said: string | null;
};
type Asked = {
  text: string;
  route: AskRoute | null;
};
export type AskState =
  | { phase: "open"; sinceNo: number }
  | { phase: "waiting" }
  | { phase: "answered"; then: string | null; thenKo: string | null }
  /** sayKo 가 있으면 맡아 두지 않고 그 말로 닫은 것이다. */
  | { phase: "kept"; sayKo: string | null };
export type MicState =
  | { phase: "idle" }
  | { phase: "listening" }
  | { phase: "recognizing"; route: VoiceRoute }
  | { phase: "confirm"; route: VoiceRoute }
  | { phase: "sent"; route: VoiceRoute };
type Pending =
  | { kind: "beat"; to: string }
  | { kind: "answer"; asked: Asked; from: Play };

export type Play = {
  scene: Scene;
  beat: Beat;
  /** 차례가 바뀔 때마다 늘어난다. */
  step: number;
  voice: Voice;
  papers: Paper[];
  /** 책상에 쌓인 종이의 이름. 마지막이 맨 위다. */
  stack: string[];
  nowKo: string | null;
  goal: { textKo: string; reached: string[] };
  /** 학습자가 방금 한 말. */
  said: string | null;
  /** 바로 앞에 글로 낸 문장. */
  lastText: string | null;
  log: TalkLine[];
  /** 이 수업에서 학습자가 한 일. 마무리 종이가 이것으로 만들어진다. */
  did: Did[];
  /** did 가 이 시안에서 직접 한 것이 아니라 준비된 판이면 그 이름. */
  sampleKo: string | null;
  /** 이 장면에서 선생님이 이미 보여 준 영어 문장. 그대로 쓴 것은 '혼자'가 아니다. */
  shown: string[];
  dropped: Dropped[];
  mic: MicState;
  ask: AskState | null;
  marks: Mark[];
  /** 혼자 해 보기에서 맡아 둔 물음. */
  held: Asked[];
  /** 맡아 둔 물음에 답하는 중이면 그 뒤에 갈 차례. */
  heldNext: string | null;
  soloRight: Record<number, boolean>;
  /** 혼자 해 보기에서 낸 답(문항 번호마다). */
  soloSaid: Record<number, { askKo: string; answer: string }>;
  /** 낸 뒤에 선생님과 다시 본 문항의 번호. */
  reviewed: number[];
  pending: Pending | null;
  /** 준비된 답이 없던 물음(검증 모드에만). */
  missed: string[];
  trail: string[];
};

export type PlayAction =
  | { type: "load"; play: Play }
  | { type: "draft"; key: string; patch: Partial<Draft> }
  | { type: "answer"; answer: string }
  | { type: "text"; text: string }
  /** 글의 문장을 눌러 들음(line) · 낱말의 뜻을 봄(word). */
  | { type: "study"; key: string; line?: string; word?: string }
  | { type: "say"; text: string; to: string }
  | { type: "go"; to: string }
  | { type: "mic"; mic: MicState }
  | { type: "heard"; route: VoiceRoute }
  | { type: "askOpen" }
  | { type: "askClose" }
  | { type: "ask"; text: string }
  | { type: "then" }
  | { type: "return" }
  | { type: "heldDone" }
  /** 확인용: 지금 종이에 이 짚기가 온 것처럼 한다(시안 도구). */
  | { type: "point"; point: Point }
  | { type: "resolve" };

const emptyDraft = (
  stage: SceneStage,
  prefill?: { tiles?: string[]; text?: string } | null,
): Draft => {
  const slots: (number | null)[] =
    stage.kind === "build" && stage.build
      ? Array(slotCountsOf(stage.build).reduce((a, b) => a + b, 0)).fill(null)
      : [];
  if (stage.kind === "build" && stage.build)
    for (const [i, text] of (prefill?.tiles ?? []).entries()) {
      const tile = stage.build.tiles.findIndex(
        (t, k) => t === text && !slots.includes(k),
      );
      if (tile >= 0 && i < slots.length) slots[i] = tile;
    }
  return {
    opened: [],
    words: [],
    picked: null,
    slots,
    slotAt: null,
    text: prefill?.text ?? "",
    piles: stage.kind === "sort" ? stage.cards.map(() => null) : [],
    isHintOpen: false,
  };
};

export const topOf = (play: Play): Paper | undefined =>
  play.papers.find((p) => p.key === play.stack.at(-1));
/** 물음에서 시작된 곁길에 있으면, 묻기 전에 하던 종이. */
export const baseOf = (play: Play): Paper | undefined => {
  const mark = play.marks[0];
  if (!mark) return undefined;
  const key = mark.stack.at(-1);
  return key === play.stack.at(-1)
    ? undefined
    : play.papers.find((p) => p.key === key);
};
export const beatOf = (scene: Scene, id: string): Beat => {
  const beat = scene.beats.find((b) => b.id === id);
  if (!beat) throw new Error(`${scene.id} 에 ${id} 차례가 없습니다`);
  return beat;
};

const FOCUS_OF: Record<SceneStage["kind"], Focus> = {
  story: "read",
  find: "read",
  choose: "write",
  note: "read",
  recap: "read",
  build: "write",
  write: "write",
  sort: "write",
  speak: "voice",
  talk: "voice",
  micHelp: "voice",
  compare: "compare",
};
/** 화면의 중심. 물음 판이 열리면 물음이 중심이다. */
export function focusOf(play: Play): Focus | "ask" {
  if (play.ask) return "ask";
  if (play.heldNext) return "teacher";
  if (play.beat.focus) return play.beat.focus;
  const top = topOf(play);
  if (top?.story) return "read";
  return top ? FOCUS_OF[top.stage.kind] : "teacher";
}

const withPaper = (
  play: Play,
  key: string | undefined,
  change: (paper: Paper) => Paper,
): Play => ({
  ...play,
  papers: play.papers.map((p) => (p.key === key ? change(p) : p)),
});

function putPaper(
  play: Play,
  put: Omit<Extract<DeskOp, { op: "put" }>, "op">,
  isAside = false,
): Play {
  const { stage } = put;
  const top = topOf(play);
  // 회화는 같은 종이에 이어서 적는다
  if (stage.kind === "talk" && top?.stage.kind === "talk")
    return withPaper(play, top.key, (p) => ({
      ...p,
      stage,
      isDone: false,
      isAided: false,
      draft: { ...p.draft, isHintOpen: false },
    }));
  // 하다 만 같은 종이가 다시 오면 넣던 것을 그대로 둔다
  const again = play.papers.findLast((p) => p.id === put.id && !p.isDone);
  if (again && again.stage === stage)
    return {
      ...play,
      stack: [...play.stack.filter((k) => k !== again.key), again.key],
    };
  const lastStory = play.papers.findLast((p) => p.story !== null)?.story;
  const own =
    stage.kind === "story" || stage.kind === "find"
      ? (stage.story ?? lastStory ?? null)
      : stage.kind === "choose"
        ? (stage.story ?? null)
        : null;
  const paper: Paper = {
    key: `${put.id}#${play.papers.length}`,
    id: put.id,
    stage,
    story: own,
    tagKo: put.tagKo ?? null,
    draft: emptyDraft(
      stage,
      put.keepText ? { text: play.lastText ?? "" } : put.prefill,
    ),
    verdict: null,
    tries: [],
    isDone: false,
    isPraised: false,
    before: play.lastText,
    solo: isAside ? null : (play.beat.solo ?? null),
    isAided: false,
    together: null,
    isAside,
    isTry: put.isTry ?? false,
    role: isAside ? null : (play.beat.task?.role ?? null),
    isStarted: Boolean(put.prefill?.tiles?.length),
    picks: [],
    heard: null,
    isSameText: own !== null && top?.story?.title === own.title,
  };
  return {
    ...play,
    papers: [...play.papers, paper],
    stack: [...play.stack, paper.key],
  };
}

const NEEDS_PAPER = new Set<Next["on"]>(["answer", "text"]);
const HAS_WORK = new Set<Next["on"]>(["answer", "text", "voice"]);

/** 말 끝에 할 일을 붙인다. 글은 종이의 물음 쪽지 그대로다(지시의 원본은 쪽지 하나). */
function withTask(play: Play): Play {
  const stage = topOf(play)?.stage;
  const slip = stage && !play.scene.isRecord ? slipOf(stage) : null;
  if (!slip || play.voice.say.length === 0) return play;
  const line = { ko: slip.text, en: null, slipKo: slip.labelKo ?? "할 일" };
  return { ...play, voice: { ...play.voice, say: [...play.voice.say, line] } };
}

/** 그릴 수 없는 짚기를 버린다: 혼자 해 보기의 종이이거나, 짚은 곳이 지금 종이에 없을 때. */
function pointChecked(play: Play): Play {
  const { point } = play.voice;
  if (!point) return play;
  const top = topOf(play);
  const whyKo =
    play.beat.solo || top?.solo
      ? "혼자 해 보기라서 그리지 않음"
      : missingOn(top, point);
  if (!whyKo) return play;
  return {
    ...play,
    voice: { ...play.voice, point: null },
    dropped: [...play.dropped, { beat: play.beat.id, point, whyKo }],
  };
}

const withDid = (play: Play, did: Did): Play => ({
  ...play,
  did: added(play.did, { ...did, at: play.scene.id }),
});
const isShown = (play: Play, text: string) =>
  play.shown.some((s) => same(s, text));
/** 이 장면의 종이에 이미 적혀 있던 문장인가(글 · 견주기 · 예문 · 따라 말할 문장). */
const isOnPaper = (play: Play, text: string) =>
  play.papers.some(({ stage, story }) =>
    [
      ...(story?.sentences.map((s) => s.en) ?? []),
      ...(stage.kind === "compare" && stage.compare
        ? [stage.compare.leftEn, stage.compare.rightEn]
        : []),
      ...(stage.kind === "note"
        ? (stage.note?.examples.map((e) => e.en) ?? [])
        : []),
      ...(stage.kind === "speak" && stage.speak?.mode !== "answer"
        ? [stage.speak?.modelEn ?? ""]
        : []),
    ].some((s) => same(s, text)),
  );
/**
 * 묻기 판의 답이 도움이었는가. 쉽다는 말의 답, 설명 없이 다른 활동으로만 옮겨 주는 답,
 * 회화에서 선생님 이야기를 물은 답(영어로만 한 말)은 도움으로 치지 않는다.
 */
const isHelp = ({ scene }: Play, { text, route }: Asked) =>
  route !== null &&
  !(route.answer.then && !route.answer.teaches?.length) &&
  !/쉬워|쉬운|너무 쉬/.test(text) &&
  (scene.area !== "talk" || route.answer.say.some((l) => !l.en));
/** 이 장면에서 묻기 판의 도움을 받은 적이 있는가. 그 뒤의 답으로는 연습을 줄이거나 건너뛰지 않는다. */
const isAskedBefore = (play: Play) => play.papers.some((p) => p.isAided);
const isVoiceScene = ({ area }: Scene) =>
  area === "speaking" || area === "talk";

/**
 * 확인 단추 없이, 누르면 바로 반응하는 살펴보기인가. 대본이 살펴보기로 정한 두 문장 견주기만 그렇게 한다.
 * 맞고 틀림을 매기지 않으므로 도장도 찍지 않고, 다른 낱말을 눌러도 틀린 것으로 적지 않는다.
 */
export const isLook = (stage: SceneStage): boolean =>
  stage.kind === "compare" && Boolean(stage.compare?.isLook);
const APPLY_KO = "새 문장 읽고 답하기";

/** 어느 문제인지와 그 문제의 글. 근거 찾기는 앞에서 답한 물음과 다른 문제로 적는다. */
function taskOf(play: Play, paper: Paper): { of: string; text: string } {
  const { stage, story } = paper;
  if (paper.role === "apply")
    return { of: `${play.scene.id}:${paper.id}`, text: APPLY_KO };
  if (stage.kind === "choose" && stage.choose?.stemEn)
    return { of: stage.choose.stemEn, text: stage.choose.stemEn };
  if (stage.kind === "write")
    return { of: doingOf(stage), text: doingOf(stage) };
  if (stage.kind === "speak" || stage.kind === "talk")
    return {
      of: turnOf(play, paper),
      text:
        stage.kind === "talk"
          ? `회화: ${stage.topicKo}`
          : (stage.speak?.questionKo ?? "들은 문장 따라 말하기"),
    };
  const askKo = askKoOf(paper);
  if (!story) return { of: `${play.scene.id}:${paper.id}`, text: askKo };
  const text =
    stage.kind === "find" && stage.find?.ofKo ? `${askKo} (근거 찾기)` : askKo;
  return { of: `${story.title}:${text}`, text };
}
type Retried = Extract<Did, { kind: "retried" }>;
const hasHint = (play: Play, of: string) =>
  play.did.some((d) => d.kind === "hinted" && d.of === of);
const hinted = (play: Play, paper: Paper): Play =>
  withDid(play, { kind: "hinted", ...taskOf(play, paper), times: 1 });
/** 같은 문제를 다시 했다고 적는다. 힌트를 받은 것은 따로 적혀 있다. */
const retried = (
  play: Play,
  paper: Paper,
  did: Pick<Retried, "act" | "isDone"> &
    Partial<Pick<Retried, "en" | "way" | "isMock">>,
): Play => {
  const task = taskOf(play, paper);
  const way: Way = paper.isAided
    ? "aided"
    : hasHint(play, task.of)
      ? "hint"
      : "alone";
  return withDid(play, {
    kind: "retried",
    ...task,
    en: null,
    way,
    times: 1,
    ...did,
  });
};

/**
 * 들어선 차례의 말이 힌트인가. 맞지 않게 낸 뒤 같은 종이에서 다시 해 볼 거리를 말하거나,
 * 낸 글의 한 곳에 표시하거나, 낱말 상자를 열어 준 때다. 답을 보여 주고 넘어가는 것은 힌트가 아니라 '같이 봄'이다.
 */
function isHintBeat(play: Play, next: Play): boolean {
  const { beat } = next;
  const [was, now] = [topOf(play), topOf(next)];
  if (!was || !now || beat.solo || beat.teacher.state === "glad") return false;
  if (!HAS_WORK.has(play.beat.next.on) || !HAS_WORK.has(beat.next.on))
    return false;
  if (!beat.desk) return was.verdict !== "right" && beat.teacher.say.length > 0;
  return (
    beat.desk.op === "put" &&
    was.stage.kind === "write" &&
    was.isDone &&
    now.stage.kind === "write" &&
    Boolean(now.stage.first?.mark || now.stage.bank)
  );
}

type Wrote = Extract<Did, { kind: "wrote" }>;
const wroteOf = (play: Play, { stage }: Paper): Wrote | undefined =>
  stage.kind === "write"
    ? play.did.find(
        (d): d is Wrote => d.kind === "wrote" && d.text === doingOf(stage),
      )
    : undefined;
const doingOf = ({ doingKo, promptKo }: WriteStage) => doingKo ?? promptKo;
type Worked = Extract<Did, { kind: "worked" }>;
/** 내 말로 설명한 기록. */
const ownOf = (play: Play) =>
  play.did.find(
    (d): d is Worked =>
      d.kind === "worked" && d.tool === "own" && d.at === play.scene.id,
  );
/** 내 말로 설명해 보았다고 적는다. 무엇을 썼는지로 맞고 틀림을 가르지 않는다. */
const ownDid = (play: Play, stage: WriteStage): Play =>
  withDid(play, {
    kind: "worked",
    of: doingOf(stage),
    tool: "own",
    text: doingOf(stage),
    times: (ownOf(play)?.times ?? 0) + 1,
    isReread: ownOf(play)?.isReread,
  });
/** 선생님과 문장을 다시 보았다고 적는다. */
function rereadDid(play: Play, { id, rereads }: Beat): Play {
  if (rereads === "again")
    return withDid(play, {
      kind: "worked",
      of: `${play.scene.id}:${id}`,
      tool: "again",
      text: "어려웠던 곳 다시 살펴보기",
      times: 1,
    });
  const own = rereads === "own" ? ownOf(play) : undefined;
  return own ? withDid(play, { ...own, isReread: true }) : play;
}

/** 글을 써서 냈다는 것부터 적는다. 맞게 완성하면 writtenDid 가 완성한 문장으로 바꾼다. */
function sentDid(play: Play, paper: Paper | undefined, text: string): Play {
  if (paper?.stage.kind !== "write") return play;
  const before = wroteOf(play, paper);
  // 글을 바꾸지 않고 다시 낸 것은 고쳐 쓴 것으로 세지 않는다
  const last = before?.sent.at(-1);
  const now =
    last !== undefined && !same(last, text)
      ? retried(play, paper, { act: "write", isDone: false })
      : play;
  return withDid(now, {
    kind: "wrote",
    text: doingOf(paper.stage),
    sent: [...(before?.sent ?? []), text],
    isTogether: before?.isTogether ?? false,
  });
}

/** 선생님이 맞다고 받은 글만 영어로 적는다(틀린 영어가 마무리 종이에 남지 않게). */
function writtenDid(now: Play, paper: Paper, text: string): Play {
  const { stage, before } = paper;
  if (stage.kind !== "write" || stage.isOwn || !isEnglish(text)) return now;
  const { of } = taskOf(now, paper);
  const wrote = wroteOf(now, paper);
  const wasShown = isShown(now, text);
  // 고쳐 쓴 기록이 있으면, 맞게 끝낸 문장을 그 기록에 적는다
  const play = {
    ...now,
    did: now.did.flatMap((d) =>
      d === wrote
        ? []
        : d.kind === "retried" && d.of === of
          ? {
              ...d,
              en: text,
              isDone: true,
              way: wasShown ? ("shown" as const) : d.way,
            }
          : d,
    ),
  };
  const isHinted =
    hasHint(play, of) || Boolean(stage.first && !stage.extendKo && before);
  const isHelped =
    wasShown ||
    paper.isAided ||
    (Boolean(stage.bank) && !isHinted) ||
    isOnPaper(play, text);
  // 말하기 · 회화에서 쓴 것은 말한 것이 아니라 글로 답한 것이다
  if (isVoiceScene(play.scene))
    return withDid(play, {
      kind: "said",
      text,
      of: stage.promptKo,
      from: isHelped
        ? ["typed", "helped"]
        : isHinted
          ? ["typed", "hinted"]
          : ["typed"],
    });
  // 답을 본 뒤에 쓴 문장은 '다시 해 본 것'에만 둔다
  if (wasShown)
    return play.did.some((d) => d.kind === "retried" && d.of === of)
      ? play
      : retried(play, paper, {
          act: "write",
          isDone: true,
          en: text,
          way: "shown",
        });
  return withDid(play, {
    kind: "made",
    text,
    ko: null,
    from: [isHelped ? "helped" : isHinted ? "hinted" : "alone"],
  });
}

/** 맞게 하지 못한 뒤 선생님이 보여 주는 바른 문장. 이어서 다시 해 볼 차례이거나 대화이면 없다. */
function shownModel({ scene }: Play, beat: Beat, paper: Paper) {
  const isShowing =
    beat.teacher.state !== "glad" &&
    !beat.desk &&
    !HAS_WORK.has(beat.next.on) &&
    scene.area !== "talk";
  const isMine =
    paper.isDone &&
    !paper.isPraised &&
    !paper.solo &&
    !paper.story &&
    paper.verdict !== "right" &&
    ["write", "choose", "build"].includes(paper.stage.kind);
  return isShowing && isMine
    ? (beat.teacher.say.find((l) => l.en) ?? null)
    : null;
}
/** 바른 문장을 종이에 따로 적고, 써 보던 글이면 같이 보았다는 것도 기록한다. */
function seenTogether(play: Play, paper: Paper, together: SayLine): Play {
  const next = withPaper(play, paper.key, (p) => ({ ...p, together }));
  const wrote = wroteOf(play, paper);
  return wrote ? withDid(next, { ...wrote, isTogether: true }) : next;
}

/** 글에서 끝내 찾지 못해 선생님이 짚어 준 문장. */
function shownLine(beat: Beat, paper: Paper): SayLine | null {
  const isMine =
    paper.story !== null &&
    paper.role !== "apply" &&
    paper.isDone &&
    !paper.solo &&
    paper.verdict === "wrong" &&
    beat.teacher.state !== "glad" &&
    !HAS_WORK.has(beat.next.on);
  return isMine
    ? (beat.teacher.say.find(({ en }) =>
        paper.story?.sentences.some((s) => en !== null && same(s.en, en)),
      ) ?? null)
    : null;
}

/** 이 차례의 말이 앞 종이의 답을 보여 주는가. */
function isAnswerIn({ teacher: { say }, desk }: Beat, stage: SceneStage) {
  const word =
    stage.kind === "choose"
      ? stage.choose?.answer
      : stage.kind === "compare"
        ? stage.compare?.answerWord
        : null;
  if (word)
    return say.some((l) =>
      ` ${plain(`${l.en ?? ""} ${l.ko}`)} `.includes(` ${plain(word)} `),
    );
  if (stage.kind === "build" && stage.build) {
    const { answerEn } = stage.build;
    return say.some((l) => l.en !== null && same(l.en, answerEn));
  }
  return stage.kind === "sort" && !desk;
}
/**
 * 맞지 않게 낸 문항을 두고 넘어갈 때의 기록. 선생님이 답을 보여 주었으면 '같이 봄',
 * 보여 주지 않고 다른 활동을 놓았으면 '바꿈'이다. 몇 번 틀렸는지로 가르지 않는다.
 */
function leftDid(play: Play, beat: Beat, paper: Paper): Play {
  const { stage, verdict, isDone, solo, story } = paper;
  const isStaying = !beat.desk && HAS_WORK.has(beat.next.on);
  const isApply = paper.role === "apply";
  if (verdict !== "wrong" || !isDone || solo || isStaying) return play;
  if (story && !isApply) return play;
  const isShowing = isApply
    ? // 새 문장을 뜻과 함께 보여 주었는가
      beat.teacher.say.some(({ en }) =>
        story?.sentences.some((s) => en !== null && same(s.en, en)),
      )
    : isAnswerIn(beat, stage);
  const how: How | null = isShowing
    ? "together"
    : beat.desk?.op === "put"
      ? "moved"
      : null;
  const stem = stage.kind === "choose" ? stage.choose?.stemEn : null;
  const of = `${play.scene.id}:${paper.id}`;
  return {
    ...play,
    did: play.did.map((d) =>
      d.kind === "tried" && d.text === stem && d.how === "open" && how
        ? { ...d, how }
        : d.kind === "worked" && d.of === of && isShowing
          ? { ...d, isTogether: true }
          : d,
    ),
  };
}

/** 설명을 들은 뒤의 새 문항을 어떻게 했는지. */
export function howOf({ tries, isAided, together }: Paper): How {
  if (tries.at(-1) === "right")
    return isAided ? "helped" : tries.includes("wrong") ? "again" : "once";
  return together ? "together" : "open";
}
/** 카드로 만든 문장을 물음표나 마침표까지 갖춰 적는다. */
const punctuated = ({ answerEn, alsoOk }: BuildParts, text: string) =>
  closed([answerEn, ...alsoOk].find((a) => same(a, text)) ?? text);

const worked = (play: Play, { id, tries }: Paper, tool: Tool, text: string) =>
  withDid(play, {
    kind: "worked",
    of: `${play.scene.id}:${id}`,
    tool,
    text,
    times: tries.length + 1,
  });

/** 활동에 답을 낸 뒤의 기록. paper 는 답을 내기 전의 종이다. */
function answeredDid(play: Play, paper: Paper, answer: string): Play {
  const { stage, tries, story, solo } = paper;
  // 혼자 해 보기에서는 냈다는 것만 적는다
  if (solo) return withDid(play, { kind: "solo", text: askKoOf(paper) });
  if (paper.role === "apply") return worked(play, paper, "apply", APPLY_KO);
  const isRight = judge(stage, answer) === "right";
  const isAgain = tries.includes("wrong");
  let next = isAgain
    ? retried(play, paper, { act: "solve", isDone: isRight })
    : play;
  if (stage.kind === "choose" && stage.choose?.stemEn) {
    const now = play.papers.find((p) => p.key === paper.key) ?? paper;
    return withDid(next, {
      kind: "tried",
      text: stage.choose.stemEn,
      picks: now.picks,
      how: howOf(now),
      as:
        paper.role === "practice" || paper.role === "probe"
          ? paper.role
          : "check",
    });
  }
  const line = story?.sentences.find((s) => s.id === answer);
  // 글을 보며 물음에 답한 것. 근거를 찾는 종이는 앞에서 답한 물음이라 다시 세지 않는다
  if (story && !(stage.kind === "find" && stage.find?.ofKo))
    next = withDid(next, {
      kind: "answered",
      text: askKoOf(paper),
      of: story.title,
    });
  if (stage.kind === "find" && isRight && story && line)
    next = withDid(next, {
      kind: "found",
      text: askKoOf(paper),
      en: line.en,
      of: story.title,
      isAgain,
    });
  if (stage.kind === "build" && stage.build) {
    const { meaningKo } = stage.build;
    if (isRight && !isShown(play, answer))
      next = withDid(next, {
        kind: "made",
        text: punctuated(stage.build, answer),
        ko: meaningKo ?? null,
        from: [
          paper.isStarted ? "started" : "cards",
          ...(paper.isAided
            ? (["helped"] as const)
            : hasHint(play, taskOf(play, paper).of)
              ? (["hinted"] as const)
              : []),
        ],
      });
    // 맞지 않은 문장은 영어로 적지 않고, 만들려던 말과 놓아 본 횟수만 적는다
    if (!isRight || isAgain || isShown(play, answer))
      next = worked(next, paper, "build", meaningKo ?? askKoOf(paper));
    return next;
  }
  if (stage.kind === "compare")
    return worked(next, paper, "compare", "두 문장 견주기");
  if (stage.kind === "sort") return worked(next, paper, "sort", "카드 나누기");
  return next;
}

/** 종이가 묻는 것. 근거를 찾는 종이면 앞에서 답한 물음이다. */
export const askKoOf = ({ stage }: Paper): string =>
  stage.kind === "find"
    ? (stage.find?.ofKo ?? stage.find?.questionKo ?? "")
    : stage.kind === "choose"
      ? (stage.choose?.stemKo ?? "")
      : (slipOf(stage)?.text ?? "");

/** 무엇에 한 말인지. 회화는 차례마다 다른 말이다. */
const turnOf = (play: Play, { stage }: Paper) =>
  stage.kind === "speak"
    ? (stage.speak?.questionEn ?? stage.speak?.modelEn ?? play.beat.id)
    : `${play.scene.id}:${play.beat.id}`;

/** 마이크로 말했거나, 말할 자리에서 글로 답한 뒤의 기록. text 가 null 이면 마이크가 듣지 못했다. */
function spokenDid(
  play: Play,
  text: string | null,
  isTyped: boolean,
  isUnsure = false,
): Play {
  const paper = topOf(play);
  // 답 카드로 고른 말은 말한 것이 아니므로 적지 않는다
  if (!paper || play.beat.next.on !== "voice") return play;
  const of = turnOf(play, paper);
  if (text === null) return withDid(play, { kind: "unheard", of });
  if (!isEnglish(text)) return play;
  const { stage, draft } = paper;
  const isTalk = stage.kind === "talk";
  const isRepeat = stage.kind === "speak" && stage.speak?.mode !== "answer";
  const isHelped =
    !isRepeat &&
    (paper.isAided || isShown(play, text) || isOnPaper(play, text));
  const isHinted =
    !isRepeat && !isHelped && (draft.isHintOpen || hasHint(play, of));
  const isAgain =
    !isTalk &&
    !isTyped &&
    play.did.some(
      (d) => (d.kind === "said" || d.kind === "unheard") && d.of === of,
    );
  const from: From[] = [
    isTalk && ("talk" as const),
    isRepeat && ("repeat" as const),
    isTyped && ("typed" as const),
    isHelped && ("helped" as const),
    isHinted && ("hinted" as const),
    isUnsure && ("unsure" as const),
  ].filter((f) => f !== false);
  const next = withDid(play, { kind: "said", text, of, from });
  return isAgain
    ? retried(next, paper, {
        act: "say",
        isDone: true,
        // 덜 들린 채 받아 적힌 글은 문제의 이름으로 쓰지 않는다
        en: isUnsure ? null : text,
        isMock: true,
        ...(isRepeat && { way: "heard" as const }),
      })
    : next;
}

/** 쪽지의 할 일을 지금 할 수 있는가. 끝낸 일이나 앞 종이의 쪽지는 더 시키지 않는다. */
export function isTaskOpen(play: Play, paper: Paper): boolean {
  if (paper.isAside) return true;
  if (paper !== topOf(play) || (paper.isDone && !play.pending)) return false;
  const { next, desk } = play.beat;
  // 읽기와 보기는 그 종이가 놓인 차례에만 할 일이다
  return HAS_WORK.has(next.on) || (desk?.op === "put" && desk.id === paper.id);
}

/** 차례에 들어선다. 말 끝에 할 일을 붙이고, 그릴 수 없는 짚기는 버린다. */
function enter(play: Play, id: string): Play {
  const arrived = entered(play, id);
  const { beat, voice } = arrived;
  const top = topOf(arrived);
  const noted =
    top && isHintBeat(play, arrived)
      ? hinted(arrived, top)
      : // 글을 편 것과 '다 읽었어요'를 누른 것은 다른 일이다
        top?.stage.kind === "story" && top.story
        ? withDid(arrived, { kind: "opened", text: top.story.title })
        : arrived;
  const next = rereadDid(noted, beat);
  const isNewPaper =
    (beat.next.on === "tap" || beat.next.on === "replies") &&
    beat.desk?.op === "put";
  const hasTask =
    beat.teacher.say.length > 0 && (HAS_WORK.has(beat.next.on) || isNewPaper);
  const told = hasTask ? withTask(next) : next;
  const lines = beat.teacher.say.flatMap((l) => l.en ?? []);
  return pointChecked({
    ...told,
    shown: voice === play.voice ? next.shown : [...next.shown, ...lines],
  });
}

function entered(play: Play, id: string): Play {
  const beat = beatOf(play.scene, id);
  let before = topOf(play);
  const step = play.step + 1;
  let next: Play = {
    ...play,
    beat,
    step,
    trail: [...play.trail, id],
    pending: null,
    mic: { phase: "idle" },
    heldNext: null,
    nowKo: beat.nowKo ?? play.nowKo,
    reviewed: withReview(play.reviewed, beat.reviewsSolo),
    goal: beat.goal
      ? {
          textKo: beat.goal.textKo,
          reached: beat.goal.reached
            ? [...play.goal.reached, play.goal.textKo]
            : play.goal.reached,
        }
      : play.goal,
    voice:
      beat.teacher.say.length > 0 || beat.solo
        ? {
            say: beat.echo?.(play.lastText ?? "") ?? beat.teacher.say,
            state: beat.teacher.state,
            point: beat.teacher.point ?? null,
            no: step,
            isOld: false,
          }
        : play.voice,
  };
  const { lastText } = play;
  const isPraised = beat.teacher.state === "glad";
  if (isPraised && before)
    next = withPaper(next, before.key, (p) => ({ ...p, isPraised: true }));
  if (
    lastText &&
    before?.isDone &&
    (isPraised || beat.teacher.say.some((l) => l.en && same(l.en, lastText)))
  )
    next = writtenDid(next, before, lastText);
  else if (before) {
    const model = shownModel(play, beat, before);
    if (model) next = seenTogether(next, before, model);
    next = leftDid(next, beat, before);
    const line = shownLine(beat, before);
    if (line?.en && before.story)
      next = withDid(next, {
        kind: "together",
        text: askKoOf(before),
        en: line.en,
        of: before.story.title,
      });
  }
  if (beat.desk?.op === "put") return putPaper(next, beat.desk);
  if (beat.desk?.op === "back") {
    const { to } = beat.desk;
    if (!to) return { ...next, stack: next.stack.slice(0, -1) };
    before = next.papers.findLast((p) => p.id === to);
    if (!before) return next;
    const { key } = before;
    const at = next.stack.indexOf(key);
    next = {
      ...next,
      stack: at < 0 ? [...next.stack, key] : next.stack.slice(0, at + 1),
    };
  }
  if (beat.desk?.op === "clear") return { ...next, stack: [] };
  // 같은 종이에서 다시 해 보는 차례면 종이를 연다. 틀린 곳의 표시는 다시 손댈 때까지 남는다
  if (NEEDS_PAPER.has(beat.next.on) && before)
    return withPaper(next, before.key, (p) => ({
      ...p,
      isDone: false,
      isPraised: false,
      verdict: p.verdict === "right" ? null : p.verdict,
      draft: p.verdict === "right" ? { ...p.draft, picked: null } : p.draft,
    }));
  return next;
}

const withReview = (list: number[], no: number | null | undefined) =>
  no && !list.includes(no) ? [...list, no] : list;

/** did: 이 수업에서 앞 장면까지 한 일. sampleKo 는 준비된 판의 이름. */
export function openScene(
  written: Scene,
  did: Did[] = [],
  sampleKo: string | null = null,
): Play {
  const scene = withMade(sampleKo ? withSample(written) : written, did);
  // 만든 문장이 하나도 없으면 그것을 묻지 않는 차례에서 시작한다
  const start = did.some((d) => d.kind === "made")
    ? scene.start
    : ((did.length === 0
        ? scene.startBlank
        : isOnlyOpened(did)
          ? scene.startOpened
          : null) ??
      scene.startNone ??
      scene.start);
  const beat = beatOf(scene, start);
  const base: Play = {
    scene,
    beat,
    step: 0,
    voice: { say: [], state: "wait", point: null, no: 0, isOld: true },
    papers: [],
    stack: [],
    nowKo: null,
    goal: {
      textKo: (sampleKo ? scene.goalSampleKo : null) ?? scene.goalKo,
      reached: [],
    },
    said: null,
    lastText: null,
    log: [],
    did,
    sampleKo,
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
    pending: null,
    missed: [],
    trail: [],
  };
  return enter(base, start);
}

/** 준비된 판은 직접 한 것이 아니므로, 그때 할 말이 따로 있으면 그 말을 한다. */
const withSample = (scene: Scene): Scene => ({
  ...scene,
  beats: scene.beats.map(({ sampleSay, ...beat }) => ({
    ...beat,
    nowKo: beat.nowKo && "예시 기록 보기",
    teacher: { ...beat.teacher, say: sampleSay ?? beat.teacher.say },
  })),
});

/** '오늘 만든 문장'을 고르는 답 카드를 기록에 맞춘다: 만들지 않은 문장은 빼고, 대본에 없는 것은 더한다. */
function withMade(scene: Scene, did: Did[]): Scene {
  const made = [
    ...new Set(did.flatMap((d) => (d.kind === "made" ? [d.text] : []))),
  ];
  return {
    ...scene,
    beats: scene.beats.map((beat) => {
      const { next } = beat;
      if (next.on !== "replies" || !next.madeTo) return beat;
      const { madeTo } = next;
      const known = next.options.filter((o) =>
        made.some((text) => same(text, o.textKo)),
      );
      const others = made
        .filter((text) => !known.some((o) => same(o.textKo, text)))
        .map((textKo) => ({ textKo, to: madeTo }));
      return {
        ...beat,
        next: { ...next, options: [...known, ...others].slice(0, MADE_SHOWN) },
      };
    }),
  };
}
/** 답 카드로 보일 '만든 문장'의 수. */
const MADE_SHOWN = 2;

export const isTalking = (play: Play) => topOf(play)?.stage.kind === "talk";
/** 회화 종이에 방금 오간 말을 적는다. */
function logged(play: Play, mine: string, isTyped = false): Play {
  if (!isTalking(play)) return play;
  const lines = play.voice.say
    .filter((l) => l.en)
    .map((l) => ({ who: "teacher" as const, text: l.en ?? "", ko: l.ko }));
  const all = [...lines, { who: "me" as const, text: mine, ko: "", isTyped }];
  return {
    ...play,
    log: [
      ...play.log,
      ...all.map((l, i) => ({ ...l, id: play.log.length + i })),
    ],
  };
}

/** 말풍선 위에 붙일 '내가 한 말'. 회화와 말하기에서는 종이에 적히므로 되풀이하지 않는다. */
export function saidBeside(play: Play): string | null {
  if (play.ask) return play.said;
  const isOnPaper =
    isTalking(play) ||
    (play.said !== null &&
      topOf(play)?.heard?.text === play.said &&
      !play.pending);
  return isOnPaper ? null : play.said;
}

/** 말하거나 글로 답한 것을 종이에 남긴다(회화는 오간 말에, 말하기는 문장 카드 아래에). */
const spoken = (
  play: Play,
  text: string,
  isTyped: boolean,
  isUnsure = false,
): Play =>
  spokenDid(
    topOf(play)?.stage.kind === "speak"
      ? withPaper(play, play.stack.at(-1), (p) => ({
          ...p,
          heard: { text, isTyped },
        }))
      : logged(play, text, isTyped),
    text,
    isTyped,
    isUnsure,
  );

const later = (play: Play, to: string): Play => ({
  ...play,
  pending: { kind: "beat", to },
});

function submit(play: Play, answer: string): Play {
  const paper = topOf(play);
  const { next, solo } = play.beat;
  if (!paper || play.pending || next.on !== "answer") return play;
  const judged = judge(paper.stage, answer);
  const isRight = judged !== "wrong";
  const verdict = isLook(paper.stage) && !isRight ? null : judged;
  const marked = withPaper(play, paper.key, (p) => ({
    ...p,
    verdict,
    tries: verdict ? [...p.tries, verdict] : p.tries,
    picks: [...p.picks, answer],
    isDone: true,
  }));
  const line = paper.story?.sentences.find((s) => s.id === answer);
  return later(
    {
      ...answeredDid(marked, paper, answer),
      said: null,
      soloRight: solo
        ? { ...play.soloRight, [solo.index]: isRight }
        : play.soloRight,
      soloSaid: solo
        ? {
            ...play.soloSaid,
            [solo.index]: { askKo: askKoOf(paper), answer: line?.en ?? answer },
          }
        : play.soloSaid,
    },
    isRight
      ? (isAskedBefore(play) && next.rightAsked) ||
          (paper.isAided && next.rightHelped) ||
          next.right
      : routed(answer, next.wrongRoutes, next.wrong),
  );
}

function sendText(play: Play, text: string): Play {
  const { next } = play.beat;
  if (play.pending || next.on !== "text") return play;
  const paper = topOf(play);
  const done = withPaper(play, paper?.key, (p) => ({
    ...p,
    isDone: true,
    draft: { ...p.draft, text },
  }));
  const read = next.reads?.find((r) => r.is(text));
  if (paper?.stage.kind === "write" && paper.stage.isOwn)
    return later(
      {
        // 모르겠다는 말은 설명한 것으로 적지 않는다
        ...(read?.isBlank ? done : ownDid(done, paper.stage)),
        lastText: text,
        said: text,
      },
      read?.to ?? next.other,
    );
  const { otherSeen } = next;
  const sent = sentDid(logged(done, text, true), paper, text);
  const isSeen = play.papers.some((p) => p.id === otherSeen?.paper);
  return later(
    { ...sent, lastText: text, said: null },
    read?.to ??
      routed(
        text,
        next.routes,
        (isSeen && otherSeen?.to) || next.other,
        isAskedBefore(play),
      ),
  );
}

/** 단추를 누르면 갈 차례. 지나온 차례에 따라 다음 활동이 갈리는 곳이 있다. */
export function tapTo({ beat: { next }, trail, papers }: Play): string | null {
  if (next.on !== "tap") return null;
  const isPassed = ({ all, asked }: Passed) =>
    (all ?? []).every((some) => some.some((id) => trail.includes(id))) &&
    (!asked || papers.some((p) => p.id === asked && p.isAided));
  return next.passed?.find(isPassed)?.to ?? next.to;
}

/** 물음에 맞는 답: 차례의 것, 장면의 것 순서로 첫 답. */
export function routeOf(play: Play, text: string): AskRoute | null {
  const beat = play.marks.at(-1)?.beat ?? play.beat;
  const all = [
    ...(play.beat.asks ?? []),
    ...(beat === play.beat ? [] : (beat.asks ?? [])),
    ...play.scene.asks,
  ];
  return all.find((a) => isAskOf(a, text)) ?? null;
}

/** 묻기 전의 차례와 종이로 돌아간다. 넣던 것은 종이에 그대로 있다. */
function restored(play: Play): Play {
  const mark = play.marks.at(-1);
  if (!mark) return { ...play, ask: null };
  const { backSay } = mark.beat;
  // 처음 놓인 종이의 모습을 말한 것은 되풀이하지 않는다. 할 일 줄은 그대로 둔다
  const say = backSay
    ? [...backSay, ...mark.voice.say.filter((l) => l.slipKo)]
    : mark.voice.say;
  return {
    ...play,
    beat: mark.beat,
    step: play.step + 1,
    voice: { ...mark.voice, say, isOld: true },
    stack: mark.stack,
    nowKo: mark.nowKo,
    goal: mark.goal,
    said: mark.said,
    marks: play.marks.slice(0, -1),
    ask: null,
    mic: { phase: "idle" },
    pending: null,
  };
}

function askTeacher(play: Play, text: string): Play {
  if (play.pending) return play;
  const base = play.ask?.phase === "answered" ? restored(play) : play;
  const asked = { text, route: routeOf(base, text) };
  const missed = asked.route ? base.missed : [...base.missed, text];
  // 부탁하거나 모르겠다고 한 말도, 답을 듣고 하던 일을 이어 가면 '물어본 것'이다('선생님께 물어보고'와 맞춘다)
  const isNoted =
    isAsked(text) ||
    (!play.beat.solo && HAS_WORK.has(base.beat.next.on) && isHelp(base, asked));
  const { did } = isNoted ? withDid(base, { kind: "asked", text }) : base;
  if (play.beat.solo) {
    const sayKo = asked.route?.soloKo ?? null;
    // 닫은 말과, 같은 답을 들을 질문은 또 맡아 두지 않는다
    const isHeld =
      sayKo !== null ||
      base.held.some((a) =>
        asked.route ? a.route === asked.route : same(a.text, text),
      );
    return {
      ...base,
      missed,
      did,
      held: isHeld ? base.held : [...base.held, asked],
      ask: { phase: "kept", sayKo },
    };
  }
  return {
    ...base,
    missed,
    did,
    said: text,
    ask: { phase: "waiting" },
    pending: { kind: "answer", asked, from: { ...base, did } },
  };
}

const answerVoice = (play: Play, { route }: Asked): Voice => ({
  say: route?.answer.say ?? play.scene.askFallback,
  state: route?.answer.state ?? "explain",
  point: route?.answer.point ?? null,
  no: play.step + 1,
  isOld: false,
});

/** 설명을 들었다는 것을 하던 종이에 적고, 답에서 보여 준 영어를 기억한다. */
const aided = (play: Play, asked: Asked): Play => ({
  ...withPaper(play, topOf(play)?.key, (p) => ({
    ...p,
    isAided: p.isAided || isHelp(play, asked),
  })),
  shown: [
    ...play.shown,
    ...(asked.route?.answer.say.flatMap((l) => l.en ?? []) ?? []),
  ],
});

function answered(play: Play, asked: Asked, from: Play): Play {
  const answer = asked.route?.answer;
  const helped = aided(play, asked);
  const top = topOf(play);
  // 모르겠다는 말에 생각할 거리를 들은 것은 힌트이기도 하다
  const isHint =
    isHelp(play, asked) &&
    !isAsked(asked.text) &&
    HAS_WORK.has(from.beat.next.on);
  const next: Play = {
    ...logged(isHint && top ? hinted(helped, top) : helped, asked.text, true),
    step: play.step + 1,
    voice: answerVoice(play, asked),
    marks: [
      ...play.marks,
      {
        beat: from.beat,
        voice: from.voice,
        stack: from.stack,
        nowKo: from.nowKo,
        goal: from.goal,
        said: from.said,
      },
    ],
    pending: null,
    ask: {
      phase: "answered",
      // biome-ignore lint/suspicious/noThenProperty: 시안의 이름 그대로 둔다. 약속(Promise)으로 쓰지 않는다
      then: answer?.then ?? null,
      thenKo: answer?.thenKo ?? null,
    },
  };
  return pointChecked(answer?.desk ? withAside(next, answer.desk) : next);
}

/** 물음에 답하면서 종이를 잠깐 올린다. 그 종이에서 볼 것도 쪽지의 글로 말한다. */
const withAside = (
  play: Play,
  desk: NonNullable<AskRoute["answer"]["desk"]>,
): Play =>
  withTask(
    putPaper(play, { ...desk, tagKo: desk.tagKo ?? "잠깐 보는 종이" }, true),
  );

/** 혼자 해 보기의 마지막 문항인가. 남긴 질문은 이때부터 답한다. */
const isSoloOver = ({ beat: { solo } }: Play) =>
  solo ? solo.index >= solo.total : false;

/** 앞 답에서 잠깐 올린 종이를 걷는다. */
const cleared = (play: Play): Play => ({
  ...play,
  stack: play.stack.filter(
    (key) => !play.papers.find((p) => p.key === key)?.isAside,
  ),
});

/** 혼자 해 보기를 모두 낸 뒤, 남긴 질문에 하나씩 답한다. */
function answerHeld(play: Play, to: string): Play {
  const [asked, ...held] = play.held;
  const next: Play = {
    ...cleared(play),
    step: play.step + 1,
    heldNext: to,
    pending: null,
    ask: null,
    voice: answerVoice(play, asked),
    said: asked.text,
    held,
    reviewed: withReview(play.reviewed, asked.route?.reviewsSolo),
  };
  const desk = asked.route?.answer.desk;
  return pointChecked(desk ? withAside(next, desk) : next);
}

export function reduce(play: Play, action: PlayAction): Play {
  switch (action.type) {
    case "load":
      return action.play;
    case "draft": {
      const paper = play.papers.find((p) => p.key === action.key);
      const isHint = action.patch.isHintOpen && !paper?.draft.isHintOpen;
      return withPaper(
        isHint && paper ? hinted(play, paper) : play,
        action.key,
        (p) => ({
          ...p,
          verdict: p.isDone || !changesAnswer(action.patch) ? p.verdict : null,
          draft: { ...p.draft, ...action.patch },
        }),
      );
    }
    case "answer":
      return submit(play, action.answer);
    case "text":
      return sendText(play, action.text);
    case "say":
      return play.pending
        ? play
        : later(
            { ...spoken(play, action.text, true), said: action.text },
            action.to,
          );
    case "go": {
      if (play.pending) return play;
      if (play.beat.next.on !== "tap") return enter(play, action.to);
      // 단추로 넘어가면 앞에서 한 말은 걷는다
      const now = { ...play, said: null };
      const read = topOf(play);
      // 단추를 눌렀다고 읽은 것은 아니다. 듣거나 뜻을 본 것은 그때그때 study 가 적는다
      return enter(
        read?.stage.kind === "story" && read.story
          ? withDid(now, { kind: "pressed", text: read.story.title })
          : now,
        action.to,
      );
    }
    case "study": {
      const { line, word } = action;
      const paper = play.papers.find((p) => p.key === action.key);
      const title = paper?.story?.title;
      // 새 문장 하나는 글로 세지 않는다
      return title && paper?.role !== "apply"
        ? withDid(play, {
            kind: "read",
            text: title,
            heard: line ? [line] : [],
            words: word ? [word] : [],
          })
        : play;
    }
    case "mic":
      return { ...play, mic: action.mic };
    case "heard": {
      const { route } = action;
      if (play.pending) return play;
      if (route.heard === null)
        // 마이크를 쓸 수 없던 때는 말한 것이 없으므로 적지 않는다
        return later(
          {
            ...(route.as === "silent" ? spokenDid(play, null, false) : play),
            said: null,
          },
          route.to,
        );
      return later(
        {
          ...spoken(play, route.heard, false, route.as === "unsure"),
          said: route.heard,
          mic: { phase: "sent", route },
        },
        route.to,
      );
    }
    case "askOpen":
      return {
        ...play,
        mic: { phase: "idle" },
        ask: { phase: "open", sinceNo: play.voice.no },
      };
    case "askClose":
      return play.ask?.phase === "answered"
        ? restored(play)
        : play.ask?.phase === "waiting"
          ? play
          : { ...play, ask: null };
    case "ask":
      return askTeacher(play, action.text);
    case "then":
      return play.ask?.phase === "answered" && play.ask.then
        ? enter({ ...play, ask: null, said: null }, play.ask.then)
        : play;
    case "point":
      return pointChecked({
        ...play,
        voice: { ...play.voice, point: action.point },
      });
    case "return":
      return restored(play);
    case "heldDone": {
      if (!play.heldNext) return play;
      return play.held.length > 0
        ? answerHeld(play, play.heldNext)
        : enter({ ...cleared(play), said: null }, play.heldNext);
    }
    case "resolve": {
      const { pending } = play;
      if (!pending) return play;
      if (pending.kind === "answer")
        return answered(play, pending.asked, pending.from);
      return isSoloOver(play) && play.held.length > 0
        ? answerHeld(play, pending.to)
        : enter(play, pending.to);
    }
  }
}

/** 답이 달라지는 손질인가(낱말 뜻을 펴는 일은 아니다). */
const changesAnswer = (patch: Partial<Draft>) =>
  "picked" in patch || "slots" in patch || "piles" in patch;

/** 카드로 이 문장을 놓는 차례(한 장씩). '아이처럼 하기'에 쓴다. */
export function slotSteps(stage: SceneStage, sentence: string) {
  if (stage.kind !== "build" || !stage.build) return [];
  const size = emptyDraft(stage).slots.length;
  const cards = planOf(stage.build, sentence)?.flat() ?? [];
  return cards.slice(0, size).map((_, i) => ({
    slots: Array.from({ length: size }, (_, k) => (k <= i ? cards[k] : null)),
    slotAt: null,
  }));
}

const waysIn = (
  routes?: { match: string[]; to: string }[] | null,
  label = "쓴 글에 있음",
) =>
  (routes ?? []).map((r) => ({
    label: `${label}: ${r.match.slice(0, 3).join(" / ")}`,
    to: r.to,
  }));

/** 이 차례에서 갈 수 있는 길(검증 모드). */
export function waysOf(next: Next): { label: string; to: string | null }[] {
  switch (next.on) {
    case "tap":
      return [
        ...(next.passed ?? []).map((p) => ({
          label: `${next.labelKo}(${[
            ...(p.all ?? []).map((some) => `지나온 차례: ${some.join(" / ")}`),
            ...(p.asked ? [`${p.asked} 종이에서 물어봄`] : []),
          ].join(" · ")})`,
          to: p.to,
        })),
        { label: next.labelKo, to: next.to },
      ];
    case "replies":
      return [
        ...next.options.map((o) => ({ label: o.textKo, to: o.to })),
        ...waysIn(next.free?.routes),
        ...(next.free ? [{ label: "그 밖의 말", to: next.free.to }] : []),
      ];
    case "answer":
      return [
        { label: "맞게 냄", to: next.right },
        ...(next.rightAsked
          ? [{ label: "물어본 뒤 맞게 냄", to: next.rightAsked }]
          : []),
        ...(next.rightHelped
          ? [
              {
                label: "이 물음에서 선생님께 물어본 뒤 맞게 냄",
                to: next.rightHelped,
              },
            ]
          : []),
        ...(next.wrongRoutes ?? []).map((r) => ({
          label: `틀린 답에 있음: ${r.match.join(" / ")}`,
          to: r.to,
        })),
        { label: "틀리게 냄", to: next.wrong },
      ];
    case "text":
      return [
        ...(next.reads ?? []).map((r) => ({
          label: `쓴 글의 예: ${r.ex}`,
          to: r.to,
        })),
        ...waysIn(next.routes),
        ...waysIn(
          next.routes.flatMap(({ match, askedTo }) =>
            askedTo ? [{ match, to: askedTo }] : [],
          ),
          "물어본 뒤 쓴 글에 있음",
        ),
        ...(next.otherSeen
          ? [{ label: "그 밖의 글(설명을 본 뒤)", to: next.otherSeen.to }]
          : []),
        { label: "그 밖의 글", to: next.other },
        ...(next.skip ? [{ label: next.skip.labelKo, to: next.skip.to }] : []),
      ];
    case "voice":
      return [
        ...next.routes.map((r) => ({ label: r.pickKo, to: r.to })),
        ...waysIn(next.typedRoutes),
        ...(next.typedTo ? [{ label: "글로 답함", to: next.typedTo }] : []),
      ];
    case "auto":
      return [{ label: `스스로 넘어감(${next.afterMs}ms)`, to: next.to }];
    case "resume":
      return [{ label: `${next.labelKo}(묻기 전으로)`, to: null }];
    case "soloDone":
      return [
        { label: "모두 맞음", to: next.allRight },
        { label: "틀린 것이 있음", to: next.someWrong },
      ];
    case "end":
      return [];
  }
}
export const isAllRight = (play: Play) =>
  Object.values(play.soloRight).every(Boolean);
