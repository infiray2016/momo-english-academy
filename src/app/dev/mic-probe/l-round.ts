// 마이크 점검 쪽의 '긴 듣기'(L 라운드, 브리프 2026-12-31-마이크/brief-listen-long · 13절 C378): iPad 의 브라우저 음성 인식이 45 ~ 60초 이어서 한 말을 끝까지
// 받아 적는지와 because · Don't 같은 짧은 낱말이 얼마나 빠지는지를 혼자 되풀이해 잰다. 말은 둘째 기기가 소리 내어 읽는다(l-sound.ts).
// - 두 기기의 박자: 서버에 상태를 두지 않는다. 두 화면이 벽시계의 같은 칸(2분)에 맞춰 돌고, 칸 번호로 방식과 글이 정해진다. 듣는 쪽은 칸이 시작될 때 열고
//   말하는 쪽은 L_SPEAK_AT_MS 뒤에 읽기 시작한다. 시계가 2초까지 어긋나도 말이 듣는 창 안에 든다.
// - 판 사이는 46초 쉰다: 잘 들은 뒤 36초 안에 다시 연 듣기가 모두 못 들은 기록이 있어(11-06 조사), 앞 판이 다음 판에 섞이지 않게 한다.
// - 듣기는 수업의 음성 접점과 끝 규칙(createBrowserSpeech · endRuleFor · 듣기 고침 C378)을 부른다. 나는 이어 붙이는 방법만 수업의 긴 답과 같고, 가는 끊는
//   길이만 판 전체로 늘린 것이며, 다는 한 문장 답의 규칙을 문장마다 새로 여는 것이다.
// - 수업과 다른 점: (1) 듣기가 도중에 끝나면 수업은 그 답을 끝내지만 여기서는 판이 끝날 때까지 다시 연다(판의 줄 ends · cut 에 남는다). (2) 버리는 듣기 층이
//   없다. (3) 듣기 앞에 선생님 소리를 내지 않는다. (4) 긴 답의 상한이 30초가 아니라 판 전체다. 그래서 여기서 잰 값은 수업의 값이 아니다. (1) · (3)은 수업보다 좋게 나오는 쪽이고, (2)는 어느 쪽인지 모른다.
// - 화면이 가려지면 그 판을 버리고 까닭을 적는다. 소리는 저장하지도 보내지도 않는다. 받아 적힌 글은 점검 글에 있는 낱말만 남긴다(l-count 의 lShownOf).
// - React · DOM 없는 모듈이다. 시계 · 음성 접점 · 보내기는 deps 로 받아 단위 시험(tests/unit/mic-probe-round-l.test.ts)이 가짜로 돌린다.
import {
  classifyRecognitionError,
  type EndRule,
  endRuleFor,
  type ListenOutcome,
  listenFixFrom,
  recognitionErrorCodeOf,
  type SpeechSettings,
  START_FAILED_CODE,
  speechSettingsFrom,
} from "@/core/speech/listen";
import type { SpeechPort, SpeechTraceEntry } from "@/lib/speech/types";
import {
  L_PASSAGES,
  L_WAYS,
  type LDrop,
  type LPassageKey,
  type LSummary,
  type LTally,
  type LWay,
  lCountOf,
  lEndedOf,
  lShownOf,
  lSummaryOf,
  lWordsOf,
} from "./l-count";
import { fitsLogBody } from "./probe-log";
import type { RoundRecognition } from "./w-round";
import { tryCall } from "./w-round";

// ---- 칸의 박자 ----

/** 칸 하나 · 칸이 시작된 뒤 읽기 시작하기까지 · 듣는 창. */
export const L_SLOT_MS = 120_000;
export const L_SPEAK_AT_MS = 4_000;
export const L_LISTEN_MS = 74_000;
/** 칸이 시작된 뒤 이때를 넘으면 새 문장을 읽지 않는다(듣는 창 안에서 끝나게). */
export const L_SPEAK_LAST_MS = 66_000;
/** 다른 듣기 뒤 첫 판까지 쉬는 시간. 판 사이의 쉼(칸 − 듣는 창)도 이보다 길다. */
export const L_REST_MS = 45_000;
/** 정한 때보다 이만큼 늦게 깬 판은 버린다(가려졌거나 잠든 화면). */
export const L_LATE_MS = 2_000;

const L_PASSAGE_KEYS = Object.keys(L_PASSAGES) as LPassageKey[];

export type LSlot = {
  no: number;
  startAt: number;
  way: LWay;
  passage: LPassageKey;
};

/** 칸 번호의 칸. 방식 셋과 글 두 벌이 서로 겹치지 않게 돌아 여섯 칸이면 짝이 한 번씩 다 나온다. */
export function lSlotAt(no: number): LSlot {
  return {
    no,
    startAt: no * L_SLOT_MS,
    way: L_WAYS[no % L_WAYS.length] ?? "ga",
    passage: L_PASSAGE_KEYS[no % L_PASSAGE_KEYS.length] ?? "a",
  };
}

/** 벽시계(ms)가 든 칸. */
export const lSlotOf = (wall: number): LSlot =>
  lSlotAt(Math.floor(wall / L_SLOT_MS));

/** 이때 또는 그 뒤에 시작하는 첫 칸. */
export const lNextSlot = (wall: number): LSlot =>
  lSlotAt(Math.ceil(wall / L_SLOT_MS));

/** 주소의 물음표 값 ln: 방식마다 도는 판 수. 없거나 틀리면 10. */
export function lTimesOf(search: string): number {
  const raw = new URLSearchParams(search).get("ln");
  const value = raw === null || raw.trim() === "" ? Number.NaN : Number(raw);
  if (!Number.isFinite(value)) return 10;
  return Math.min(30, Math.max(1, Math.round(value)));
}

// ---- 방식마다의 듣기 ----

/** 말하기 수업의 단계(듣기 고침 speech.listen_fix_from_level 이 걸리는 구간). */
export const L_LEVEL = 4;

/** 말하기 수업이 읽는 음성 설정(server/session 의 세션 자료와 같은 둘). */
export const lSettingsFrom = (
  read: (key: string) => unknown,
): SpeechSettings => ({ ...speechSettingsFrom(read), ...listenFixFrom(read) });

/** 방식 가는 인식 객체 하나의 길이(와 감시 타이머)를 판 전체로 늘린다. 나머지는 수업의 값 그대로다. */
export const lSpeechOf = (way: LWay, speech: SpeechSettings): SpeechSettings =>
  way === "ga" ? { ...speech, maxListenMs: L_LISTEN_MS } : speech;

export function lRuleOf(
  way: LWay,
  speech: SpeechSettings,
  remainingMs: number,
): EndRule {
  const settings = lSpeechOf(way, speech);
  const rule = endRuleFor(
    {
      area: "speaking",
      level: L_LEVEL,
      answer: way === "da" ? "one-sentence" : "multi-sentence",
      capSeconds: remainingMs / 1_000,
    },
    settings,
  );
  return {
    ...rule,
    capMs: Math.min(rule.capMs ?? remainingMs, remainingMs),
  };
}

// ---- 음성 접점의 기록에서 재는 것 ----

export type LFacts = {
  /** 인식기를 연 수(처음 것 포함) · 우리가 끊지 않았는데 끝난 수. */
  opens: number;
  selfEnds: number;
  /** 오류 이름마다의 수. 우리가 끊은 인식기의 aborted 는 세지 않는다. */
  errors: Record<string, number>;
  /** 아래는 판 시작부터 ms: 첫 시작 알림(audiostart) · 첫 결과 · 글이 마지막으로 달라진 때. */
  audioMs: number | null;
  firstMs: number | null;
  lastMs: number | null;
  /** 소리 들어옴 알림(soundstart · speechstart)이 온 적이 있는가. */
  sound: boolean;
};

export function lFactsFrom(startAt: number) {
  const facts: LFacts = {
    opens: 0,
    selfEnds: 0,
    errors: {},
    audioMs: null,
    firstMs: null,
    lastMs: null,
    sound: false,
  };
  /** 우리가 끊은 인식기. */
  const asked = new Set<string>();
  /** 인식기마다 마지막으로 본 낱말. 끊을 때 다시 오는 같은 글은 새 결과로 보지 않는다. */
  const seen = new Map<string, string>();
  const fail = (code: string) => {
    facts.errors[code] = (facts.errors[code] ?? 0) + 1;
  };
  return {
    facts,
    add(entry: SpeechTraceEntry) {
      if (entry.kind === "recognizer-call") {
        const key = `${entry.listen}:${entry.recognizer}`;
        if (entry.call !== "start") asked.add(key);
        else if (entry.threw) fail(START_FAILED_CODE);
        else facts.opens += 1;
        return;
      }
      if (entry.kind !== "recognizer-event") return;
      const key = `${entry.listen}:${entry.recognizer}`;
      const at = Math.round(entry.at - startAt);
      const { event } = entry;
      if (event.type === "audiostart") facts.audioMs ??= at;
      else if (event.type === "soundstart" || event.type === "speechstart") {
        facts.sound = true;
      } else if (event.type === "end") {
        if (!asked.has(key)) facts.selfEnds += 1;
      } else if (event.type === "error") {
        const code = recognitionErrorCodeOf(event.error, event.message);
        if (code !== "aborted" || !asked.has(key)) fail(code);
      } else if (event.type === "result") {
        const words = lWordsOf(
          event.results.map((r) => r.transcript).join(" "),
        ).join(" ");
        if (words === "" || words === seen.get(key)) return;
        seen.set(key, words);
        facts.firstMs ??= at;
        // 우리가 끊은 뒤에 다듬어 온 글로 닫는 때를 마지막으로 적지 않는다
        if (facts.lastMs === null || !asked.has(key)) facts.lastMs = at;
      }
    },
  };
}

/** 듣기 하나가 끝나며 남긴 글. */
export function lTextOf(outcome: ListenOutcome): string {
  if (outcome.kind === "result") return outcome.text;
  return "partialText" in outcome ? outcome.partialText : "";
}

/** 듣기 하나의 끝. */
export type LEnd = {
  /** 판 시작부터 ms. */
  at: number;
  /** 끝 갈래와 까닭(result:cap · no-result · error:network · stalled …). */
  how: string;
  /** 그 듣기 안에서 이어 붙인 수(15초마다 끊은 것과 브라우저가 스스로 끝난 것). */
  joins: number;
};

/** 판의 줄에 하나하나 적는 끝의 수. 문장마다 여는 방식의 열 번이 다 든다. */
export const L_ENDS_MAX = 12;
export type LEndKinds = Record<
  string,
  { times: number; firstAt: number; lastAt: number }
>;

/** 곧바로 실패하는 듣기는 한 판에 백 번 넘게 이어지므로 갈래마다 묶는다. */
export function lEndKindsOf(ends: readonly LEnd[]): LEndKinds {
  const kinds: LEndKinds = {};
  for (const { how, at } of ends) {
    const kind = kinds[how];
    kinds[how] = {
      times: (kind?.times ?? 0) + 1,
      firstAt: kind?.firstAt ?? at,
      lastAt: at,
    };
  }
  return kinds;
}

export function lEndOf(outcome: ListenOutcome, at: number): LEnd {
  const why =
    outcome.kind === "result"
      ? outcome.endedBy
      : outcome.kind === "error"
        ? outcome.code
        : null;
  return {
    at: Math.round(at),
    how: why === null ? outcome.kind : `${outcome.kind}:${why}`,
    joins: outcome.kind === "result" ? outcome.restarts : 0,
  };
}

// ---- 시작 누름 안의 마이크 허락 ----

/** 허락 창을 기다리는 상한 · 열린 뒤 닫기까지. */
const MIC_WAIT_MS = 60_000;
const MIC_OPEN_MS = 500;

export type LTimers = {
  /** performance.now 와 같은 시계(ms). */
  now(): number;
  later(fn: () => void, ms: number): number;
  cancelLater(id: number): void;
};

/** 인식기를 잠깐 열어 마이크 허락을 받는다. 열렸으면 null, 못 열었으면 까닭을 준다. */
export function lOpenMic(
  deps: Pick<LTimers, "later" | "cancelLater"> & {
    createRecognition(): RoundRecognition | null;
  },
  done: (failed: string | null) => void,
): () => void {
  const mic = deps.createRecognition();
  let over = false;
  let close: number | null = null;
  const finish = (failed: string | null) => {
    if (over) return;
    over = true;
    deps.cancelLater(cap);
    if (close !== null) deps.cancelLater(close);
    tryCall(() => mic?.abort());
    done(failed);
  };
  const cap = deps.later(() => finish("timeout"), MIC_WAIT_MS);
  if (mic === null) {
    finish("no-api");
    return () => undefined;
  }
  mic.lang = "en-US";
  mic.continuous = true;
  mic.interimResults = true;
  mic.maxAlternatives = 1;
  mic.onaudiostart = () => {
    close ??= deps.later(() => finish(null), MIC_OPEN_MS);
  };
  mic.onerror = (event) =>
    finish(recognitionErrorCodeOf(event.error ?? "unknown", event.message));
  // 열린 뒤 저절로 끝난 것은 허락을 받은 것이다
  mic.onend = () => finish(close === null ? "ended" : null);
  try {
    mic.start();
  } catch {
    finish(START_FAILED_CODE);
  }
  return () => {
    over = true;
    deps.cancelLater(cap);
    if (close !== null) deps.cancelLater(close);
    tryCall(() => mic.abort());
  };
}

// ---- 로그 줄 ----

/** 로그 줄에 싣는 환경(두 쪽이 같이 쓴다). */
export type LEnv = {
  device: string;
  userAgent: string;
  micPermission: string;
};
/** 다시 보내는 줄 사이의 틈 · 줄 하나의 답을 기다리는 상한. */
const RESEND_GAP_MS = 200;
const REPLY_WAIT_MS = 15_000;

/** 남겨 둔 줄을 하나씩 다시 보낸다. 배포 로그는 한 시간만 남으므로 한 시간쯤 도는 판의 앞줄이 사라지지 않게 끝에 한 번 더 보낸다. */
export function lResend(
  lines: readonly string[],
  deps: Pick<LTimers, "later" | "cancelLater"> & {
    send(body: string, reply: (ok: boolean) => void): void;
  },
  done: (sent: number) => void,
): () => void {
  let timer: number | null = null;
  let off = false;
  let sent = 0;
  const next = (i: number) => {
    const line = lines[i];
    if (line === undefined) {
      done(sent);
      return;
    }
    let over = false;
    const settle = (ok: boolean) => {
      if (off || over) return;
      over = true;
      if (timer !== null) deps.cancelLater(timer);
      if (ok) sent += 1;
      timer = deps.later(() => next(i + 1), RESEND_GAP_MS);
    };
    timer = deps.later(() => settle(false), REPLY_WAIT_MS);
    deps.send(
      JSON.stringify({ ...(JSON.parse(line) as object), resent: 1 }),
      settle,
    );
  };
  next(0);
  return () => {
    off = true;
    if (timer !== null) deps.cancelLater(timer);
  };
}

/** 판의 줄에 싣는 받아 적힌 글의 상한. 글 한 벌은 550자쯤이다. */
const WROTE_MAX_CHARS = 3_000;
/** 끝점의 상한을 넘는 줄에서 버리는 칸(버리는 차례대로). 세어 둔 수는 버리지 않는다. */
const DROP_FIELDS = ["wrote", "ends", "env", "endKinds", "errors"];
/** 다시 보낼 때 붙는 칸(resent)의 자리. */
const RESENT_ROOM = " ".repeat(20);

/** 끝점의 상한에 맞춘 줄. 넘으면 긴 칸부터 버리고 버린 칸을 적는다(넘친 줄은 통째로 사라지므로). */
export function lFitted(row: Record<string, unknown>): string {
  let kept = row;
  const dropped: string[] = [];
  for (const field of DROP_FIELDS) {
    if (fitsLogBody(JSON.stringify(kept) + RESENT_ROOM)) break;
    if (!(field in kept)) continue;
    const { [field]: _off, ...rest } = kept;
    dropped.push(field);
    kept = { ...rest, dropped };
  }
  return JSON.stringify(kept);
}

/** 한 판(누름 한 번)의 줄을 만드는 것: 회차 표지와 차례 번호를 붙인다. */
export function lLiner(side: "listen" | "say", wall: () => number) {
  const run = wall().toString(36);
  let seq = 0;
  return (part: string, fields: Record<string, unknown>) => {
    seq += 1;
    return lFitted({
      kind: "roundL",
      part,
      side,
      run,
      seq,
      at: new Date(wall()).toISOString(),
      ...fields,
    });
  };
}

// ---- 듣는 쪽 러너 ----

export type LPlate = LTally &
  LFacts & {
    slot: number;
    passage: LPassageKey;
    /** 판이 시작된 때부터 닫을 때까지 ms. */
    ms: number;
    /** 앞의 듣기 L_ENDS_MAX 개의 끝. 둘째부터는 우리가 다시 연 것이다. */
    ends: LEnd[];
    /** 끝 갈래마다의 수와 처음 · 마지막 때. 모든 듣기를 센다. */
    endKinds: LEndKinds;
    /** 남기는 글(lShownOf). */
    wrote: string;
  };

export type LView = {
  step: "ready" | "wait" | "listen" | "sending" | "done" | "denied";
  /** 끝난 판 · 도는 판 수. */
  played: number;
  total: number;
  way: LWay | null;
  /** 다음 판이 시작되는 때(벽시계 ms). */
  nextAt: number | null;
  /** 마이크를 열지 못한 까닭. */
  error: string | null;
  summary: LSummary[];
};

export type LRunnerDeps = LTimers & {
  /** 벽시계(ms). 두 기기가 이것으로 박자를 맞춘다. */
  wall(): number;
  times: number;
  speech: SpeechSettings;
  createRecognition(): RoundRecognition | null;
  /** 판마다 새 음성 접점을 연다(createBrowserSpeech). */
  open(
    settings: SpeechSettings,
    onTrace: (entry: SpeechTraceEntry) => void,
  ): Pick<SpeechPort, "listen" | "dispose">;
  visible(): boolean;
  /** 화면 꺼짐 막기. */
  awake(on: boolean): void;
  env(): LEnv | null;
  send(body: string, reply: (ok: boolean) => void): void;
  /** 보낸 줄을 기기에 남긴다(다시 보내기). */
  keep(lines: readonly string[]): void;
};

/** 듣기 하나가 이보다 빨리 끝나면 이만큼 채운 뒤 다시 연다(곧바로 끝나는 듣기로 헛돌지 않게). */
const REOPEN_MIN_MS = 500;
/** 남은 시간이 이보다 짧으면 새로 열지 않는다. */
const REMAIN_MIN_MS = 1_000;
/** 듣는 창이 지나도 끝나지 않는 듣기를 끊기까지. */
const CLOSE_WAIT_MS = 6_000;

type Playing = {
  slot: LSlot;
  startAt: number;
  /** 벽시계로 시작한 때(화면이 잠들었다 깬 판을 가린다). */
  wallAt: number;
  port: ReturnType<LRunnerDeps["open"]>;
  facts: LFacts;
  handle: ReturnType<SpeechPort["listen"]> | null;
  texts: string[];
  ends: LEnd[];
  /** 방식 다: 끝난 문장 수. */
  ended: number;
  drop: LDrop | null;
  /** 마이크를 쓸 수 없게 된 까닭(점검을 끝낸다). */
  fatal: string | null;
  over: boolean;
  timers: Set<number>;
};

const NO_FACTS = lFactsFrom(0).facts;

export class LRunner {
  private readonly total: number;
  private readonly plates: LPlate[] = [];
  private lines: string[] = [];
  private line: ReturnType<typeof lLiner>;
  private playing: Playing | null = null;
  private timer: number | null = null;
  private closeMic: () => void = () => undefined;
  private stopSending: () => void = () => undefined;
  private over = false;
  private step: LView["step"] = "ready";
  private nextAt: number | null = null;
  private error: string | null = null;

  constructor(
    private readonly deps: LRunnerDeps,
    private readonly show: (view: LView) => void,
  ) {
    this.total = deps.times * L_WAYS.length;
    this.line = lLiner("listen", deps.wall);
  }

  /** 시작 누름 안에서 부른다. */
  start() {
    this.deps.awake(true);
    this.render("ready");
    this.closeMic = lOpenMic(this.deps, (failed) => {
      if (this.over) return;
      if (failed !== null) {
        this.fail(failed);
        return;
      }
      const first = lNextSlot(this.deps.wall() + L_REST_MS);
      this.log("begin", {
        env: this.deps.env(),
        total: this.total,
        firstSlot: first.no,
        clock: [L_SLOT_MS, L_SPEAK_AT_MS, L_LISTEN_MS],
      });
      this.wait(first);
    });
  }

  /** '그만하기'. 도는 판은 버리고 지금까지의 표를 낸다. */
  stop() {
    if (this.over || this.step === "sending") return;
    this.closeMic();
    if (this.playing !== null) this.close(this.playing, "stopped");
    this.finish("stopped");
  }

  hide() {
    if (this.playing !== null) this.close(this.playing, "hidden");
  }

  /** 다시 보이면 화면 꺼짐 막기를 다시 건다(가려질 때 브라우저가 푼다). */
  shown() {
    if (!this.over && this.step !== "denied") this.deps.awake(true);
  }

  /** 쪽을 떠난다. */
  leave() {
    if (this.playing !== null) this.close(this.playing, "stopped");
    this.over = true;
    this.closeMic();
    this.stopSending();
    this.clearTimer();
    this.deps.awake(false);
  }

  private wait(slot: LSlot) {
    this.nextAt = slot.startAt;
    this.render("wait");
    this.timer = this.deps.later(
      () => this.play(slot),
      Math.max(0, slot.startAt - this.deps.wall()),
    );
  }

  private play(slot: LSlot) {
    this.timer = null;
    this.nextAt = null;
    // 타이머가 조금 일찍 깨는 브라우저가 있어 늦은 것만 본다
    if (this.deps.wall() - slot.startAt > L_LATE_MS) {
      this.record(slot, "late", 0, NO_FACTS, [], "");
      this.after(slot);
      return;
    }
    if (!this.deps.visible()) {
      this.record(slot, "hidden", 0, NO_FACTS, [], "");
      this.after(slot);
      return;
    }
    const startAt = this.deps.now();
    const { facts, add } = lFactsFrom(startAt);
    const plate: Playing = {
      slot,
      startAt,
      wallAt: this.deps.wall(),
      port: this.deps.open(lSpeechOf(slot.way, this.deps.speech), add),
      facts,
      handle: null,
      texts: [],
      ends: [],
      ended: 0,
      drop: null,
      fatal: null,
      over: false,
      timers: new Set(),
    };
    this.playing = plate;
    this.later(
      plate,
      () => this.close(plate, null),
      L_LISTEN_MS + CLOSE_WAIT_MS,
    );
    this.render("listen");
    this.listen(plate);
  }

  private listen(plate: Playing) {
    if (plate.over) return;
    const { way, passage } = plate.slot;
    const sentences = L_PASSAGES[passage];
    const from = this.deps.now();
    const remaining = L_LISTEN_MS - (from - plate.startAt);
    if (remaining < REMAIN_MIN_MS || plate.ended >= sentences.length) {
      this.close(plate, null);
      return;
    }
    let pressed = false;
    const handle = plate.port.listen(
      lRuleOf(way, this.deps.speech, remaining),
      {
        text: (text) => {
          if (way !== "da" || plate.over) return;
          const ended = lEndedOf(sentences, text, plate.ended);
          if (ended === plate.ended) return;
          plate.ended = ended;
          // 아이가 카드를 넘기는 누름에 해당한다
          if (!pressed) plate.handle?.press();
          pressed = true;
        },
      },
    );
    plate.handle = handle;
    void handle.outcome.then((outcome) => {
      if (plate.over) return;
      plate.handle = null;
      this.gather(plate, outcome);
      if (outcome.kind === "interrupted") {
        // 음성 접점이 스스로 끊는 것은 쪽이 가려진 때뿐이다
        this.close(plate, "hidden");
        return;
      }
      if (
        outcome.kind === "error" &&
        classifyRecognitionError(outcome.code) === "mic-unavailable"
      ) {
        plate.fatal = outcome.code;
        this.close(plate, null);
        return;
      }
      const early = REOPEN_MIN_MS - (this.deps.now() - from);
      if (early > 0) this.later(plate, () => this.listen(plate), early);
      else this.listen(plate);
    });
  }

  /** 판을 닫는다. 아직 열린 듣기가 있으면 끊고, 그때까지 모인 글을 살린다. */
  private close(plate: Playing, drop: LDrop | null) {
    if (plate.over) return;
    if (plate.handle !== null) {
      const { handle } = plate;
      plate.handle = null;
      plate.over = true;
      // 끊은 듣기의 글은 곧 온다. 그 글까지 담아 적는다
      void handle.outcome.then((outcome) => {
        this.gather(plate, outcome);
        this.settle(plate, drop);
      });
      handle.cancel();
      return;
    }
    plate.over = true;
    this.settle(plate, drop);
  }

  /** 끝난 듣기의 글과 끝 갈래를 판에 담는다. */
  private gather(plate: Playing, outcome: ListenOutcome) {
    plate.texts.push(lTextOf(outcome));
    plate.ends.push(lEndOf(outcome, this.deps.now() - plate.startAt));
  }

  private settle(plate: Playing, drop: LDrop | null) {
    for (const id of plate.timers) this.deps.cancelLater(id);
    plate.timers.clear();
    tryCall(() => plate.port.dispose());
    if (this.playing === plate) this.playing = null;
    const ms = this.deps.now() - plate.startAt;
    // 가려짐 알림 없이 잠들었다 깬 판은 두 시계가 어긋난다. 다음 칸의 말이 섞였을 수 있다
    const slept = Math.abs(this.deps.wall() - plate.wallAt - ms) > L_LATE_MS;
    this.record(
      plate.slot,
      drop ?? (slept ? "late" : null),
      Math.round(ms),
      plate.facts,
      plate.ends,
      plate.texts.join(" "),
    );
    if (this.over) return;
    if (plate.fatal !== null) this.error = plate.fatal;
    if (plate.fatal !== null || this.step === "sending") {
      this.finish(plate.fatal === null ? "stopped" : "denied");
      return;
    }
    this.after(plate.slot);
  }

  private after(slot: LSlot) {
    if (this.plates.length >= this.total) this.finish("whole");
    else this.wait(lSlotAt(slot.no + 1));
  }

  private record(
    { no, way, passage }: LSlot,
    drop: LDrop | null,
    ms: number,
    facts: LFacts,
    ends: LEnd[],
    heard: string,
  ) {
    const first = ends[0];
    const plate: LPlate = {
      slot: no,
      way,
      passage,
      drop,
      none: facts.firstMs === null,
      cut:
        way !== "da" &&
        first !== undefined &&
        first.at < L_LISTEN_MS - REMAIN_MIN_MS,
      ms,
      ends: ends.slice(0, L_ENDS_MAX),
      endKinds: lEndKindsOf(ends),
      ...facts,
      count: lCountOf(L_PASSAGES[passage], heard),
      wrote: lShownOf(L_PASSAGES[passage], heard).slice(0, WROTE_MAX_CHARS),
    };
    this.plates.push(plate);
    this.log("plate", plate);
  }

  private finish(why: "whole" | "stopped" | "denied") {
    // 도는 판을 끊는 중이면 그 판이 적힌 뒤에 다시 온다
    if (this.playing !== null) {
      this.step = "sending";
      return;
    }
    this.clearTimer();
    this.nextAt = null;
    this.log("end", {
      why,
      env: this.deps.env(),
      played: this.plates.length,
      total: this.total,
      summary: lSummaryOf(this.plates),
    });
    this.render("sending");
    this.stopSending = lResend(this.lines, this.deps, () => {
      this.over = true;
      this.deps.awake(false);
      this.render("done");
    });
  }

  private fail(code: string) {
    this.over = true;
    this.error = code;
    this.log("denied", { env: this.deps.env(), code });
    this.deps.awake(false);
    this.render("denied");
  }

  private log(part: string, fields: Record<string, unknown>) {
    const body = this.line(part, fields);
    this.lines = [...this.lines, body];
    this.deps.keep(this.lines);
    this.deps.send(body, () => undefined);
  }

  private later(plate: Playing, fn: () => void, ms: number) {
    const id = this.deps.later(() => {
      plate.timers.delete(id);
      fn();
    }, ms);
    plate.timers.add(id);
  }

  private clearTimer() {
    if (this.timer !== null) this.deps.cancelLater(this.timer);
    this.timer = null;
  }

  private render(step: LView["step"]) {
    this.step = step;
    this.show({
      step,
      played: this.plates.length,
      total: this.total,
      way: this.playing?.slot.way ?? null,
      nextAt: this.nextAt,
      error: this.error,
      summary: lSummaryOf(this.plates),
    });
  }
}
