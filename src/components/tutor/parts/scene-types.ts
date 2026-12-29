// 장면 규격(시안의 수업 대본). 컨트롤러의 파일이다: 화면 담당은 없어도 되는 칸만 더할 수 있고, 장면 담당은 고치지 않는다.
// 장면 하나는 갈림길이 있는 차례(Beat)의 묶음이다. 모든 반응은 미리 쓴 대본이고 실제 AI 호출이 아니다.
import type { Area, Point, SayLine, Stage } from "./types";

/** 선생님의 상태. 화면은 표정 · 시선 · 작은 움직임 · 말풍선의 꼴로 가른다. */
export type TeacherState =
  | "explain" // 설명하는 중
  | "listen" // 학습자의 말을 듣는 중
  | "wait" // 학습자가 생각하거나 답하기를 기다리는 중
  | "prepare" // 답을 이해하고 다음 활동을 준비하는 중
  | "glad" // 잘한 부분에 반응하는 중
  | "reroute" // 어려움을 보고 다른 방법을 제안하는 중
  | "watch"; // 혼자 해 보기 동안 말없이 지켜보는 중
// 대본은 차례에 들어설 때의 상태(explain · glad · reroute · watch)만 적는다.
// wait(말이 끝나고 학습자의 차례) · listen(마이크나 물음 판에 말하는 동안) · prepare(낸 뒤 다음 차례까지)는 화면이 스스로 바꾼다.

/** 화면의 중심. 없으면 책상의 활동으로 정한다(책상이 빔 → teacher, story · find → read, build · write · sort → write, speak · talk → voice, compare → compare). 물음 판이 열리면 화면이 스스로 물음을 중심에 둔다. */
export type Focus = "teacher" | "read" | "write" | "voice" | "compare";

// ── 새 활동(옛 일곱 활동 story · find · choose · build · compare · speak · note 는 types.ts 의 Stage 그대로) ──

/** 자판으로 쓰기. 낸 글의 갈림길은 Next 의 text 로 정한다. */
export type WriteStage = {
  kind: "write";
  taskKo: string | null;
  /** 무엇을 쓸지 묻는 쪽지. */
  promptKo: string;
  /** 마무리 종이에 적을 일의 이름(…쓰기). 같은 일을 하는 종이끼리 같은 이름을 쓴다. 없으면 promptKo. */
  doingKo?: string | null;
  /** 처음 낸 문장을 위에 남기고 아래에서 고쳐 쓰게 할 때. text 가 null 이면 학습자가 바로 앞에 낸 글을 쓴다. mark 는 지금 짚는 한 곳. */
  first?: {
    text: string | null;
    mark?: { word: string; noteKo: string } | null;
  } | null;
  /** 눌러서 넣을 수 있는 낱말 상자(없으면 자판만). */
  bank?: string[] | null;
  /** 문장을 더 이어 쓸 자리를 열 때의 쪽지. */
  extendKo?: string | null;
  /** 읽은 것을 자기 말로 적는 종이. 우리말로도 적을 수 있고, 맞고 틀림을 매기지 않는다. */
  isOwn?: boolean;
};

/** 카드를 무더기로 나누기(설명 방법을 바꿀 때 쓰는 활동의 예). 모두 제자리에 놓으면 맞음. */
export type SortStage = {
  kind: "sort";
  taskKo: string | null;
  askKo: string;
  piles: { id: string; labelKo: string; labelEn?: string | null }[];
  cards: { text: string; pile: string }[];
};

/** 회화. 선생님의 말은 차례의 say 로, 학습자의 답은 Next 의 voice 로. 답의 예는 힌트를 눌러야 보인다. */
export type TalkStage = {
  kind: "talk";
  taskKo: string | null;
  topicKo: string;
  hint?: { en: string; ko: string } | null;
};

/** 마이크를 쓸 수 없을 때의 복구 안내. 고를 수 있는 길은 Next 의 replies 로. */
export type MicHelpStage = {
  kind: "micHelp";
  taskKo: null;
  reason: "denied" | "silent";
};

/** 수업 마무리. 내용은 대본에 적지 않는다. 화면이 그 수업에서 학습자가 한 일의 기록(did.ts)으로 채운다. */
export type RecapStage = {
  kind: "recap";
  taskKo: null;
  /** solo 면 방금 마친 혼자 해 보기만 돌아본다. */
  of?: "solo";
};

export type SceneStage =
  | Stage
  | WriteStage
  | SortStage
  | TalkStage
  | MicHelpStage
  | RecapStage;

// ── 배운 것과 푸는 것 ──

/** 문제의 구실. 장면 검사가 구실마다 다른 것을 본다. */
export type TaskRole =
  /** 앞에서 설명한 것의 이해 확인. 필요한 것을 모두 앞 차례에서 설명했어야 한다. */
  | "check"
  /** 새로 배운 것의 연습. 바로 앞이나 이 차례에서 설명한 것으로 푼다. */
  | "practice"
  /** 글 이해. 답이 앞에서 편 글에 있다. */
  | "text"
  /** 들려준 문장을 그대로 따라 말하기. */
  | "repeat"
  /** 보고 찾기. 답이 지금 종이에 그대로 있다. */
  | "look"
  /** 먼저 알아보기. 설명하지 않고 묻는다. 맞아도 배운 것을 이해했다고 보지 않는다. */
  | "probe"
  /** 혼자 해 보기. */
  | "solo"
  /** 새 문장에 적용. 앞에서 편 글의 낱말로만 된 새 문장을 읽는다. */
  | "apply"
  /** 자유 표현. 정답이 하나가 아니다. */
  | "free";
/** 이 차례에서 푸는 문제. */
export type Task = {
  role: TaskRole;
  /** 알아야 풀리는 것의 이름(teaches 와 같은 글). check 와 practice 에는 꼭 적는다. */
  needs?: string[];
  /** 정답 칸이 없는 종이(직접 쓰기)에서 답을 가르는 영어 낱말. 고르기와 카드 놓기는 검사가 정답에서 스스로 찾는다. */
  keys?: string[];
};

// ── 차례 ──

/** 책상에 일어나는 일. 없으면 그대로 둔다. */
export type DeskOp =
  | {
      op: "put";
      /** 종이의 이름(장면 안에서 하나뿐). */
      id: string;
      stage: SceneStage;
      /** 종이에 붙는 꼬리표(예: '방법을 바꿨어요', '잠깐 보는 종이'). */
      tagKo?: string | null;
      /** 넣던 것이 있는 채로 놓을 때(하던 중에 묻는 장면). */
      prefill?: { tiles?: string[]; text?: string } | null;
      /** 바로 앞에 낸 글을 쓰는 칸에 그대로 넣어 둔다. */
      keepText?: boolean;
      /** 설명을 들은 뒤 스스로 답해 보는 새 문항. 무엇을 골랐는지가 종이와 기록에 남는다. */
      isTry?: boolean;
    }
  /** 잠깐 보던 종이를 걷고 하던 종이로 돌아간다(넣던 것은 그대로). */
  | {
      op: "back";
      /** 있으면 이 이름의 종이까지 걷고 그 종이를 다시 편다. */
      to?: string;
    }
  /** 책상을 비운다. */
  | { op: "clear" };

/** 흉내 마이크에서 고를 '들린 것'. 실제 마이크가 아니므로 시안 도구 꼴의 고르기 판으로 보인다. */
export type VoiceRoute = {
  /** clear 또렷함 · unsure 확신 낮음(화면이 '이렇게 들렸어요'와 '이렇게 말했어요 · 다시 말할게요' 단추를 먼저 보인다) · silent 소리가 안 잡힘 · denied 마이크를 쓸 수 없음 */
  as: "clear" | "unsure" | "silent" | "denied";
  /** 고르기 판에 보일 글. */
  pickKo: string;
  /** 인식된 글(silent · denied 는 null). */
  heard: string | null;
  to: string;
};

/** 지나온 행동을 보고 다음 활동을 고르는 길. 적은 조건이 모두 맞아야 한다. */
export type Passed = {
  /** 묶음마다 그 가운데 한 차례는 지나왔는가. */
  all?: string[][];
  /** 이 종이를 하는 동안 선생님께 물어보았는가(종이의 이름). 낱말을 눌러 뜻을 본 것은 치지 않는다. */
  asked?: string;
  to: string;
};
/** 학습자가 할 수 있는 것과 그 뒤에 갈 차례. */
export type Next =
  /** 단추 하나(다 읽었어요, 알겠어요 …). */
  | {
      on: "tap";
      labelKo: string;
      to: string;
      /** 지나온 행동에 맞는 길이 있으면 to 대신 그 길로 간다(첫 길). */
      passed?: Passed[] | null;
    }
  /** 짧은 답 카드. free 가 있으면 글로도 답할 수 있고, 카드에 없는 말은 free.to 로 간다. */
  | {
      on: "replies";
      options: { textKo: string; to: string }[];
      /** routes 가 있으면 쓴 글에 match 의 말이 들어 있는 첫 길로, 없으면 to 로 간다. */
      free?: {
        to: string;
        routes?: { match: string[]; to: string }[] | null;
      } | null;
      /** 있으면 '오늘 만든 문장'을 고르는 카드다: 만들지 않은 문장은 빠지고, 보기에 없는 문장은 여기로 간다. */
      madeTo?: string | null;
    }
  /** 책상 활동의 답(맞고 틀림은 화면이 활동의 정답 칸으로 가른다: find · choose · build · compare · sort). */
  | {
      on: "answer";
      right: string;
      wrong: string;
      /** 묻기 판에서 도움을 받은 뒤에 맞게 냈으면 right 대신 여기로 간다(물어본 답을 '한 번에'로 받거나 연습을 줄이지 않는다). */
      rightAsked?: string | null;
      /** 틀리지 않고 맞게 냈지만, 이 종이를 하는 동안 선생님께 물어보았으면 right 대신 여기로 간다. */
      rightHelped?: string | null;
      /** 틀린 답에 match 의 말이 들어 있으면 그 길로, 없으면 wrong 으로 간다(무엇이 틀렸는지에 맞춰 말할 때). */
      wrongRoutes?: { match: string[]; to: string }[] | null;
    }
  /** 낸 글로 가르기. 소문자로 바꾸고 문장 부호를 뗀 글에 match 의 말이 들어 있는 첫 길로 간다. */
  | {
      on: "text";
      /** askedTo 가 있으면, 묻기 판에서 도움을 받은 뒤에 낸 글은 to 대신 여기로 간다. */
      routes: { match: string[]; to: string; askedTo?: string | null }[];
      other: string;
      /** 이 종이를 이미 본 뒤면 other 대신 여기로 간다(같은 설명을 되풀이하지 않는다). */
      otherSeen?: { paper: string; to: string } | null;
      /** 낱말 하나로 가를 수 없는 글을 함수로 가르는 길. routes 보다 먼저 본다. ex 는 이 길로 가는 글의 예(검증 모드와 장면 검사가 쓴다). */
      reads?:
        | {
            is: (text: string) => boolean;
            ex: string;
            to: string;
            /** 모르겠다는 말처럼, 써 본 것으로 적지 않을 글인가. */
            isBlank?: boolean;
          }[]
        | null;
      /** 있으면 쓰지 않고 넘어가는 단추를 함께 둔다. */
      skip?: { labelKo: string; to: string } | null;
    }
  /** 말하기(흉내 마이크). typedTo 가 있으면 글로 답할 수도 있다. */
  | {
      on: "voice";
      routes: VoiceRoute[];
      typedTo?: string | null;
      /** 글로 답했을 때 쓴 글에 match 의 말이 들어 있는 첫 길로, 없으면 typedTo 로 간다. */
      typedRoutes?: { match: string[]; to: string }[] | null;
    }
  /** 선생님이 잠깐 준비한 뒤 스스로 넘어간다. */
  | { on: "auto"; afterMs: number; to: string }
  /** 물음에서 시작된 곁길을 끝내고, 묻기 전의 차례와 종이로 돌아간다(넣던 것은 그대로). */
  | { on: "resume"; labelKo: string }
  /** 혼자 해 보기를 모두 낸 뒤. 화면이 센 결과로 간다(모두 맞음 · 틀린 것이 있음). */
  | { on: "soloDone"; labelKo: string; allRight: string; someWrong: string }
  | { on: "end" };

/** 물음 하나에 대한 준비된 답. */
export type AskRoute = {
  /** 물음을 알아보는 말(하나라도 들어 있으면 이 답). */
  match: string[];
  /** '왜'와 함께 들어 있어야 이 답으로 가는 영어 낱말(이 수업에서 다루는 것). '왜' 하나로는 수업 밖의 물음도 걸린다. */
  why?: string[] | null;
  /** 물음 판에 보기 카드로 보일 글(없으면 카드로는 보이지 않는다). */
  chipKo?: string | null;
  /** 혼자 해 보기: 이 답을 들으면 풀리는 문항의 번호. 이제 남긴 질문은 모두 마지막 문항 뒤에 답하므로 화면은 쓰지 않는다. */
  tellsSolo?: number[] | null;
  /** 혼자 해 보기에서 맡아 두지 않고 이 말로 바로 닫는다(힌트를 달라는 말). */
  soloKo?: string | null;
  /** 이 답이 혼자 해 보기의 몇째 문항을 다시 보는 것인지. */
  reviewsSolo?: number | null;
  answer: {
    state?: TeacherState;
    say: SayLine[];
    /** 이 답으로 설명하는 것의 이름. */
    teaches?: string[] | null;
    /** 답하면서 짚는 곳(지금 보이는 종이의 글에서 문장이나 낱말). */
    point?: Point | null;
    /** 답하면서 잠깐 올리는 종이(하던 종이는 아래에 그대로 남는다). */
    desk?: { id: string; stage: SceneStage; tagKo?: string | null } | null;
    /** 답한 뒤 갈 차례(곁길). 없으면 하던 차례로 돌아간다. 곁길에서 올린 종이는 하던 종이 위에 쌓이고, 곁길은 Next 의 resume 으로 끝낸다. */
    then?: string | null;
    /** then 으로 가는 단추의 글. */
    thenKo?: string | null;
  };
  dev?: BeatDev | null;
};

/** 검증 모드에만 보이는 선생님의 판단(대본에 적어 둔 것이고 실제 AI 의 판단이 아니다). */
export type BeatDev = {
  /** 선생님이 본 것. */
  readKo: string;
  /** 고른 방법. */
  moveKo: string;
  /** 까닭. */
  whyKo: string;
};

export type Beat = {
  id: string;
  /** 이 차례에서 푸는 문제의 구실과 필요한 것. 같은 종이에서 다시 풀 때는 적지 않는다. */
  task?: Task | null;
  /** 이 차례의 말과 종이로 설명하는 것의 이름. */
  teaches?: string[] | null;
  teacher: {
    state: TeacherState;
    /** 말 덩이(혼자 해 보기에서 지켜볼 때는 빈 배열). 지시는 마지막 덩이에 하나만. */
    say: SayLine[];
    /** 짚는 곳(책상의 글에서 문장이나 낱말). */
    point?: Point | null;
  };
  /** 맞게 낸 것을 보고 연습을 줄이거나 건너뛰는 차례인가. 묻기 판에서 도움을 받았으면 이리 오지 않는다(장면 검사가 본다). */
  isShortcut?: boolean;
  /** 물음이나 곁길에서 돌아왔을 때의 말. say 가 처음 놓인 종이의 모습을 말하면 그 사이에 달라졌을 수 있다. */
  backSay?: SayLine[] | null;
  /** 바로 앞에 낸 글에서 알아본 것을 되짚어 하는 말. 없거나 null 을 돌려주면 say 를 한다. */
  echo?: ((text: string) => SayLine[] | null) | null;
  /** 이 차례에서 선생님과 문장을 다시 보았다고 적는다(own: 내 말로 설명한 뒤 · again: 어려웠던 곳 다시 살펴보기). */
  rereads?: "own" | "again" | null;
  /** 준비된 판으로 열었을 때의 말(직접 한 것이 아니므로 say 를 그대로 할 수 없을 때). */
  sampleSay?: SayLine[] | null;
  desk?: DeskOp | null;
  focus?: Focus | null;
  /** '지금' 쪽지에 보일 활동 이름(없으면 앞의 것). */
  nowKo?: string | null;
  /** 목표 쪽지를 바꿀 때(다음 목표로 넘어갈 때). reached 는 앞의 목표에 닿았다고 선생님이 본 것. */
  goal?: { textKo: string; reached?: boolean } | null;
  /** 혼자 해 보기의 문항이면 몇째인지. 이 칸이 있으면 선생님은 답을 알려 주지 않고, 물음은 맡아 두었다가 낸 뒤에 답한다. */
  solo?: { index: number; total: number } | null;
  /** 혼자 해 보기의 몇째 문항을 선생님과 다시 보는 차례인지. */
  reviewsSolo?: number | null;
  /** 이 차례에서만 통하는 물음(장면의 asks 보다 먼저 본다). */
  asks?: AskRoute[] | null;
  next: Next;
  dev?: BeatDev | null;
};

export type Scene = {
  id: string;
  /** 요청서 10절의 장면 번호(1 ~ 10). */
  no: number;
  /** 둘러보기에 보일 이름. */
  titleKo: string;
  /** 영역 색. 시작과 마무리는 "lesson". */
  area: Area | "lesson";
  teacher: "mina";
  /** 이 장면의 학습자. tone 은 화면의 밀도: warm 은 친근하고 그림이 있는 쪽, plain 은 장식을 줄이고 글이 중심인 쪽. */
  learner: { labelKo: string; profileKo: string; tone: "warm" | "plain" };
  /** 오늘 배울 목표(목표 쪽지). 진행 상태와 따로 보인다. */
  goalKo: string;
  /** 목표 쪽지의 이름. 없으면 '오늘 배울 것'. */
  goalTagKo?: string | null;
  /** 준비된 예시 기록으로 열었을 때의 목표 글(마무리 장면). */
  goalSampleKo?: string | null;
  /** 수업의 어디쯤에서 시작하는 장면인지(둘러보기와 검증 모드에만). */
  whereKo: string;
  /** 둘러보기에 보일 '이 장면에서 해 볼 것'. */
  tryKo: string[];
  start: string;
  /** 이 수업에서 만든 문장이 하나도 없을 때의 시작 차례(마무리 장면). */
  startNone?: string | null;
  /** 이 수업에서 한 것이 하나도 없을 때의 시작 차례(마무리 장면). */
  startBlank?: string | null;
  /** 글을 펴고 넘기기만 했을 때의 시작 차례(마무리 장면). */
  startOpened?: string | null;
  beats: Beat[];
  /** 장면 어디서나 통하는 물음. */
  asks: AskRoute[];
  /** 준비되지 않은 물음에 하는 말. */
  askFallback: SayLine[];
  /** 지난 실험의 기록을 그대로 다시 보는 장면. 말 끝에 할 일을 붙이지 않는다. */
  isRecord?: boolean;
};

// ── 화면과 시안 도구 사이 ──
export type ClassroomOptions = {
  /** moving: 중심이 바뀌는 배치(권고) · fixed: 선생님 자리를 고정한 배치(견줄 때). */
  layout: "moving" | "fixed";
  /** 장면의 tone 을 덮어쓸 때. */
  tone: "warm" | "plain" | null;
  /** 검증 모드. */
  dev: boolean;
};
