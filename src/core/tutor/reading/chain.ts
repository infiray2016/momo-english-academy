// 수업이 지나온 걸음의 꼴과, 도움을 세는 규칙의 값.
import type { AfterStep } from "./after";
import type {
  LiveAct,
  LiveNoReply,
  LivePending,
  LiveSay,
  LiveView,
} from "./contract";
import type { Desk1 } from "./desk";
import type { Dropped1, Facts1 } from "./facts";
import type { LiveEvent } from "./input";
import type { LiveTurn } from "./live-schema";
import { type LessonPack, perPack } from "./pack";
import type { ReceivedAct, TutorRules } from "./shape";
import type { CountRules, FactStep1 } from "./spots";
import type { Story } from "./stage-schema";

const newTextsOf = ({ newStories }: LessonPack): Story[] =>
  newStories.flatMap(({ paper: { stage } }) =>
    stage.kind === "write" || !stage.story ? [] : [stage.story],
  );

/** 새 이야기의 문항마다 답이 든 문장의 영어. 문항의 글에 그 id 가 없으면 들지 않는다. */
const newAnswerLinesOf = ({ newStories }: LessonPack): Record<string, string> =>
  Object.fromEntries(
    newStories.flatMap(({ items }) =>
      items.flatMap(({ id, stage, answerLineId }) => {
        const story = stage.kind === "write" ? null : stage.story;
        const line = story?.sentences.find((s) => s.id === answerLineId);
        return line ? [[id, line.en]] : [];
      }),
    ),
  );

/** 도움을 세는 규칙. 끝 종이와 선생님에게 보내는 사실이 같은 값을 쓴다. */
const rulesOf = (pack: LessonPack): CountRules => ({
  answerIn: pack.answerIn,
  paperIn: pack.paperIn,
  isAskScoped: true,
  isLineScoped: true,
  isWordScoped: true,
  isHelpScoped: true,
  isReadScoped: true,
  answerLines: newAnswerLinesOf(pack),
  reading: newTextsOf(pack),
  answerCues: pack.answerCues,
  ...(pack.revealedBy ? { revealedBy: pack.revealedBy } : {}),
});

/** 지금 수업의 규칙. */
export const rulesNow = perPack(rulesOf);

type Closing = NonNullable<AfterStep["closing"]>;

/** 셈에 쓰는 차례 하나. */
export type DidStep = FactStep1 & {
  /** 화면이 보낸 그대로(꼴이 어긋난 듣기 상태만 뺀다). */
  input: ReceivedAct;
  /** 선생님의 응답 없이 닫혔으면 그 까닭. */
  noReply: LiveNoReply | null;
  output?: KeepStep["output"];
  closing?: Closing;
};

/** 한 차례에서 선생님을 부른 것 하나. */
export type RoundNote = {
  /** 그 차례의 몇 번째 부름인가(1부터). */
  round: number;
  outcome: "answered" | LiveNoReply;
  /** 쓰지 않은 응답에서 걸린 것. */
  issues: string[];
};

/** 끝난 차례 하나. */
export type LiveStep = Omit<DidStep, "output" | "closing"> &
  Pick<LiveEvent, "placeKo" | "didKo"> & {
    /** 입력이 나온 자리. */
    place: LiveAct["kind"];
    live: LiveSay[];
    /** 그 차례에 선생님에게 알린 사실. */
    facts: Facts1;
    factsKo: string;
    output: LiveTurn | null;
    /** 앱이 고쳐 적은 것과, 규격은 지켰지만 어긋난 것. */
    issues: string[];
    /** 짚었지만 종이에 없어 버린 곳. */
    dropped: Dropped1 | null;
    closing: Closing;
    rounds: RoundNote[];
    /** 물음이 있는 만든 활동을 놓을 때 종이에서 뺀 선생님의 지시문. 뺀 것이 없으면 칸이 없다. */
    unusedTaskKo?: string;
  };

/** 선생님의 응답을 기다리거나 받지 못해 보관하는 입력. */
export type Held = LiveEvent &
  Pick<LiveStep, "turn" | "input" | "desk" | "facts" | "factsKo" | "rounds"> & {
    /** 이 입력으로 선생님에게 보내는 글. 다시 물어볼 때도 같다. */
    content: string;
    /** 입력을 받기 직전의 말 · 도움 · 짚은 곳. 응답이 없으면 이리로 돌아간다. */
    before: Pick<LiveView, "say" | "help" | "point">;
    /** 도는 부름을 시작한 때(epoch 밀리초). 도는 부름이 없으면 null. */
    runningSince: number | null;
    /** 마지막 부름에 응답이 없는 까닭과, 그 부름이 멈춘 때까지의 밀리초. */
    why: LivePending["why"];
    elapsedMs: number;
  };

/** 한 수업의 기록. 상태의 뼈대다. 아이가 편 뜻은 여기에 두지 않고 행의 칸(tutor_lessons.peeks)에 둔다. */
export type LiveChain = {
  /** 수업의 세션 id. */
  lessonId: string;
  /** 수업 파일 안의 이름(PackJson.id). */
  lesson: string;
  /** 수업을 여는 때에 정한 설정값. 도중에 설정이 바뀌어도 하던 수업은 그대로다. */
  rules: TutorRules;
  /** 수업을 연 말. */
  opening: LiveSay[];
  steps: LiveStep[];
  held: Held | null;
};

// ── 하던 활동과, 답이 말에 보인 활동 ──
// 둘 다 저장된 걸음만으로 센다. 그래서 되살린 수업에서도 값이 같고, kept 칸이 없는 지난 기록도 읽힌다.

export type KeepStep = Pick<
  FactStep1,
  "turn" | "desk" | "event" | "deskAfter" | "say"
> & {
  input: AfterStep["input"];
  output?:
    | (Partial<
        Pick<
          LiveTurn,
          | "kept"
          | "stage"
          | "answerSentenceId"
          | "move"
          | "offers"
          | "isCheck"
          | "askExamples"
        >
      > & {
        useMaterial?: string | null;
      })
    | null;
  noReply?: LiveNoReply | null;
  mark?: FactStep1["mark"];
  closing?: Closing;
};

/** 아이가 그 활동에 가장 나중에 낸 입력. answered: 답하거나 씀 · stuck: '모르겠어요'를 누름 */
export type Tried = "answered" | "stuck";

/** 하기 전에 덮인 활동 하나. desk 는 덮일 때의 책상 그대로다(함께 보이던 글도 든다). */
export type KeptDesk = {
  desk: Desk1;
  coveredAt: number;
  /** 선생님이 적은 까닭. 적지 않았으면 null. */
  whyKo: string | null;
};

/** 앱이 다시 놓지 않는 것. 쓰기 종이는 들지 않는다. isSwapped 는 선생님이 내려놓은 것이 아니라 보기만 하는 종이가 누르기 전에 바뀐 것인가다. */
export type LetGoDesk = KeptDesk & { isSwapped: boolean };

export type KeepEvent = KeptDesk & {
  turn: number;
  /** later: 다른 활동을 또 먼저 하느라 계속 기다림 · backByApp: 앱이 다시 놓음 · backBySkip: 응답 없이 이어 갈 때 앱이 다시 놓음 · backByTeacher: 선생님이 같은 id 로 올림 · swapped: 보기만 하는 종이나 쓰기 종이가 하거나 넘기기 전에 바뀜(지키지 않음) */
  type:
    | "covered"
    | "later"
    | "backByApp"
    | "backBySkip"
    | "backByTeacher"
    | "letGo"
    | "swapped";
};

export type Keep = {
  /** 앱이 지키는 하던 활동(가장 최근에 덮인 것이 맨 앞). 추가 연습의 묶음이 도는 동안에는 그 묶음에서 덮인 것만이다. */
  waiting: KeptDesk[];
  /** 추가 연습을 고르기 전부터 지키던 활동. 묶음이 도는 동안 따로 두었다가, 묶음이 끝나면 waiting 으로 돌아온다. */
  parked: KeptDesk[];
  /** 선생님이 내려놓았거나 누르기 전에 바뀌었고, 그 뒤로 다시 놓이지 않은 것. whyKo 는 내려놓은 까닭이나, 바꾼 차례의 판단에 적힌 까닭이다. */
  letGo: LetGoDesk[];
  /** 지금 책상이 하던 활동으로 돌아온 것인가. */
  isBack: boolean;
  /** 아이가 입력을 낸 활동(활동의 id 마다). '질문하기' 칸에 쓴 말은 활동에 낸 입력이 아니다. */
  tried: ReadonlyMap<string, { desk: Desk1; last: Tried }>;
  /** 아이가 한 번이라도 한 활동과, 넘긴 오늘 글(doneKeyOf 의 이름으로). */
  done: ReadonlySet<string>;
  /** 답이 선생님의 말에 처음 보인 차례(활동의 id 마다). */
  shownAt: ReadonlyMap<string, number>;
  /**
   * 답이 문장의 뜻인 쓰기 활동에서, 그 뜻이 선생님의 말에 처음 보인 차례(활동의 id 마다).
   * 끝 종이와 기록에만 쓴다. 수업 도중의 화면과 선생님에게 보내는 글은 shownAt 만 본다.
   */
  meaningShownAt: ReadonlyMap<string, number>;
  events: KeepEvent[];
};
