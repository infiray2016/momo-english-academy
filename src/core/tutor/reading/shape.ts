// 읽기 수업의 엔진이 내보낼 함수의 꼴. 구현은 engine.ts(`export const engine: TutorEngine`)와 wire.ts 에 있다.
// 끝점(src/server/tutor)은 이 꼴만 보고 쓴다. 엔진은 순수 함수의 모음이라 시계 · DB · Claude 를 모르고, 때와 응답은 인자로 받는다.
//
// 한 차례가 지나는 길:
//   첫째 거래  act(또는 retry) → 상태와 부를 요청. 상태를 저장하고 잠금을 푼다
//   잠금 없이  request 로 Claude 를 부른다. 흘려 받는 동안 linesOf 로 닫힌 말을 읽는다
//   둘째 거래  상태를 다시 읽고 answered(응답이 왔음) 또는 stall(받지 못함) → 상태와 차례의 기록을 저장한다
// 수업에 쓰지 않을 응답을 가리는 일(round_token)은 끝점의 몫이다. 엔진은 넘겨받은 상태에 그대로 적용한다.
import type { ZodType } from "zod";
import type { LexiconEntry } from "@/core/seed/text";
import type {
  LiveAct,
  LiveFixed,
  LiveGiven,
  LiveHold,
  LiveNoReply,
  LiveParent,
  LivePeek,
  LivePeeks,
  LiveSay,
  LiveView,
  SlimView,
  StageKind,
  TutorMoveBody,
  TutorTurnBody,
} from "./contract";
import type { PackItem, PackJson } from "./material";

// ── 수업마다 바뀌지 않는 것 ──

/** 그 수업의 단계와 단원에서 읽은 값(level_specs · unit_specs · vocab). */
export type TutorArea = {
  cefr: string;
  canDo: string;
  sentenceMaxWords: number;
  /** 이 단원의 낱말(단원 규격에 적힌 차례). */
  unitWords: { word: string; ko: string }[];
  /** 이 단원보다 앞에서 배운 낱말. 안내문에 이 차례로 들어가므로 단계, 소문자 낱말의 차례로 정렬해 준다. */
  knownWords: string[];
  /** 이 단계까지의 낱말 전부. 바뀐 꼴을 한 낱말로 세는 데 쓴다. */
  vocab: LexiconEntry[];
};
/** 안내문의 글. 열쇠는 안내문을 둔 모듈(src/server/tutor/prompts)이 정하고, 끝점은 받은 그대로 넘긴다. */
export type TutorPrompts = Readonly<Record<string, string>>;
export type TutorSetup = {
  /** lessons.content 그대로. 엔진이 재료의 규격으로 다시 만든다. */
  content: unknown;
  area: TutorArea;
  teacherNameKo: string;
  prompts: TutorPrompts;
};
/** 수업 하나의 재료. 만드는 값이 늘 같으므로 lesson_id 로 보관해도 된다. 안쪽은 엔진만 본다. */
export type TutorSource = {
  readonly pack: PackJson;
  /** 안내문 · 시작 글 · 재료의 줄 · 출력 규격에서 만든 열쇠(tutor_lessons.prompt_key). 하던 수업의 것과 다르면 잇지 않는다. */
  readonly promptKey: string;
};

/** 수업을 여는 때에 정해져 그 수업 내내 쓰는 설정값. 상태에 담기므로, 도중에 설정이 바뀌어도 하던 수업은 그대로다. */
export type TutorRules = {
  parent: LiveParent;
  /** 읽기 확인을 줄일 때의 가장 적은 수 · 늘릴 때 더하는 수 · 가장 많은 수. */
  check: { min: number; step: number; max: number };
  /** 추가 연습 한 묶음의 문항 수와, 한 수업에서 쓸 수 있는 새 글의 수. */
  extra: { batchItems: number; texts: number };
};

// ── 저장하는 것 ──

/**
 * 수업의 상태(tutor_lessons.state). JSON 으로 그대로 쓰고 읽을 수 있는 값이고, 안쪽은 엔진만 본다.
 * 열쇠의 차례가 뜻을 가지므로 jsonb 칸에 두지 않는다.
 */
export type TutorState = { readonly [key: string]: unknown };
/** tutor_lessons.phase 의 값. */
export type TutorPhase = Extract<
  LiveView["phase"],
  "child" | "teacher" | "stalled" | "closed"
>;
/** 상태와, 상태를 풀지 않고도 읽을 수 있게 행에 함께 적는 값. */
export type TutorNow = {
  state: TutorState;
  phase: TutorPhase;
  /** 끝난 차례의 수(LiveView.turn). */
  turnNo: number;
  /** 지금 차례의 몇 번째 부름인가(LivePending.round). 기다리는 차례가 없으면 0. */
  roundNo: number;
};
/** 아이가 편 뜻 하나(tutor_lessons.peeks 의 한 줄). 상태와 따로 두어, 부르는 동안에도 상태를 건드리지 않고 더한다. */
export type PeekNote = LivePeek & {
  /** 펼 때까지 서버가 받은 입력의 차례. */
  afterTurn: number;
  /** 서버가 받은 때(epoch 밀리초). */
  at: number;
};

/** 차례 하나의 기록(tutor_turns 의 한 행). id · 세션 · 시도 id · 시각 · 걸린 시간은 끝점이 채운다. */
export type TutorTurn = {
  turnNo: number;
  /** ask 에는 마친 뒤에 묶음 밖에서 한 것이 모두 든다. */
  segment: "teach" | "check" | "extra_same" | "extra_new" | "ask";
  inputKind: LiveAct["kind"];
  /** 입력을 낸 책상의 활동. */
  deskKind: StageKind | "write";
  materialId: string | null;
  sentenceId: string | null;
  /** 추가 연습의 몇 번째 묶음인가(1부터). */
  batchNo: number | null;
  input: LiveGiven & Pick<LiveAct, "heard" | "readAll">;
  /** 선생님의 말 · 놓은 활동 · 도움 · 짚은 곳과 앱이 고쳐 적은 것. 응답이 없었으면 null. */
  output: Record<string, unknown> | null;
  noReply: LiveNoReply | null;
  /** 준비된 문항의 갈래(정보 찾기 · 내용 이해 · 관계와 추론). */
  checkKind: PackItem["demand"] | null;
  /** 앱이 센 결과. 맞고 틀림을 정하지 않는 입력이면 null. */
  result: "unaided" | "aided" | "wrong" | "dontKnow" | null;
  /** 답하기 전에 도움이 있었는가. 셀 수 없으면 null. */
  helped: boolean | null;
};

// ── 부르기 ──

/** Claude 에 보낼 것. 모델 · 생각 깊이 · 최대 토큰 · 속도 · 시간 한도는 끝점이 설정에서 읽어 더한다. */
export type TutorRequest = {
  system: string;
  messages: { role: "user" | "assistant"; content: string }[];
  /** 출력의 규격. */
  schema: ZodType;
};
/** 화면이 보낸 입력을 읽은 것. 듣기의 꼴이 어긋나면 입력을 거절하지 않고 그 칸만 빼고 표시한다. */
export type ReceivedAct = LiveAct & {
  isHeardBroken?: true;
  isReadAllBroken?: true;
};
export type ReceivedTurn =
  | (Extract<TutorTurnBody, { kind: "act" }> & { act: ReceivedAct })
  | Extract<TutorTurnBody, { kind: "retry" }>;

/** 받을 수 없는 요청. 끝점이 TutorRefused 로 답한다(behind 409 · bad 400). */
export class Refused extends Error {
  constructor(
    readonly code: "behind" | "bad",
    readonly whyKo: string,
  ) {
    super(whyKo);
    this.name = "Refused";
  }
}

/** 수업을 닫는 까닭. 응답을 기다리던 차례가 있으면 그 차례의 noReply 가 된다. */
export type TutorCloseWhy = Extract<
  LiveNoReply,
  "ended" | "stale" | "left" | "moved" | "returned"
>;

export type TutorEngine = {
  /** tutor_lessons.engine_version. 상태의 꼴이나 규칙이 달라져 하던 수업을 이을 수 없게 되면 바꾼다. */
  readonly version: string;

  // 본문 읽기. 꼴이 어긋나면 Refused(bad)를 던진다. 뜻을 편 것은 한도를 넘는 것만 버린다
  readTurn(body: unknown): ReceivedTurn;
  readMove(body: unknown): TutorMoveBody;
  readPeeks(body: unknown): LivePeeks;

  /** 재료를 만든다. 수업 파일의 꼴이 어긋나면 던진다. */
  sourceOf(setup: TutorSetup): TutorSource;
  /** 새 수업의 상태. 준비된 첫 말과 첫 종이가 놓여 있고 아이의 차례다. Claude 를 부르지 않는다. */
  open(
    source: TutorSource,
    at: { lessonId: string; rules: TutorRules },
  ): TutorNow;

  /**
   * 아이의 입력을 받는다(phase child 일 때만). 글은 이름 · 전화번호 · 주소를 가린 뒤의 것이다.
   * fillName 은 {NAME} 을 호칭으로 채우는 함수다. 화면에 채워 보인 '선생님이 내어 준 말'과 견주는 데에만 쓰고, 상태에는 채우기 전의 글을 남긴다.
   */
  act(
    source: TutorSource,
    state: TutorState,
    act: ReceivedAct,
    at: { receivedAt: number; fillName: (text: string) => string },
  ): TutorNow & { request: TutorRequest };
  /** 보관한 같은 입력으로 다시 부른다(phase stalled 일 때만). */
  retry(
    source: TutorSource,
    state: TutorState,
    hold: LiveHold,
    receivedAt: number,
  ): TutorNow & { request: TutorRequest };
  /** 흘려 받는 글(처음부터 지금까지)에서 닫힌 말. 아직 닫힌 줄이 없으면 빈 목록이다. */
  linesOf(source: TutorSource, textSoFar: string): LiveSay[];

  /**
   * 다 온 응답을 수업에 옮긴다(phase teacher 일 때만).
   * invalid: 응답이 규격에 맞지 않아 입력을 보관했다(phase stalled). issues 는 까닭이고 아이의 글은 들지 않는다.
   * isBaseDone: 이 응답으로 기본 수업을 처음 맺었다. 끝점이 세션을 완료로 바꾸고 base_done_at 을 적는다.
   */
  answered(
    source: TutorSource,
    state: TutorState,
    text: string,
    endedAt: number,
  ):
    | ({ type: "answered"; turn: TutorTurn; isBaseDone: boolean } & TutorNow)
    | ({ type: "invalid"; issues: string[] } & TutorNow);
  /** 응답을 받지 못했다(phase teacher 일 때만). 입력을 보관하고 말 · 도움 · 짚은 곳을 입력을 받기 직전으로 돌린다. */
  stall(
    source: TutorSource,
    state: TutorState,
    why: "failed" | "restarted",
    endedAt: number,
  ): TutorNow;

  /** 그만 기다리기(phase teacher 일 때만). */
  cancel(
    source: TutorSource,
    state: TutorState,
    hold: LiveHold,
    endedAt: number,
  ): TutorNow;
  /** 그냥 이어서 하기(phase stalled 일 때만). 보관한 입력을 응답 없는 차례로 닫는다. */
  skip(
    source: TutorSource,
    state: TutorState,
    hold: LiveHold,
  ): TutorNow & { turn: TutorTurn };
  /**
   * 수업을 닫는다. turn 은 응답을 기다리던(또는 받지 못한) 입력이 있을 때의 기록이다. 받지 못한 까닭이 이미 있으면 그 까닭을 지킨다.
   * recap 은 닫힌 수업의 화면 전부다(tutor_lessons.recap 에 그대로 둔다). 끝 종이는 셈(LiveRecap)만이 아니라 지나온 걸음과 마지막 말도 읽는데,
   * 상태는 닫을 때 비우므로 여기에 함께 담는다. 이름은 채우지 않은 것이다.
   */
  close(
    source: TutorSource,
    now: { state: TutorState; peeks: readonly PeekNote[] },
    why: TutorCloseWhy,
  ): { turn: TutorTurn | null; recap: SlimView };
  /** 판이 달라 이을 수 없는 수업에 남은 입력의 기록(noReply version). 남은 입력이 없거나 읽을 수 없으면 null. */
  leftoverOf(state: TutorState): TutorTurn | null;

  /** 새로 편 뜻을 더한 목록. 달라진 것이 없으면 null. turnNo 와 phase 는 행의 값이다. */
  addPeeks(
    notes: readonly PeekNote[],
    peeks: LivePeeks["peeks"],
    at: { turnNo: number; phase: TutorPhase; receivedAt: number },
  ): PeekNote[] | null;

  /** 화면에 줄 자료. 이름은 끝점이 채운다. */
  view(
    source: TutorSource,
    state: TutorState,
    at: {
      now: number;
      slowAfterMs: number;
      isResumed: boolean;
      voice: NonNullable<LiveView["voice"]>;
    },
  ): LiveView;
  /** 화면을 열 때 한 번만 보내는 자료. */
  fixedOf(source: TutorSource): LiveFixed;
};

/** 화면 자료를 줄이고 되돌리는 한 쌍(wire.ts). fullOf(slimOf(view, fixed), fixed) 는 view 와 같다. 화면은 되돌리는 쪽만 쓴다. */
export type SlimOf = (view: LiveView, fixed: LiveFixed) => SlimView;
export type FullOf = (slim: SlimView, fixed: LiveFixed) => LiveView;
