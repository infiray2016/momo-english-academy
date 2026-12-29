// 마이크 점검 쪽(/dev/mic-probe)의 'S 라운드' — 혼자 도는 점검(브리프 2026-12-23-밤-수업-마이크/task-impl-probe-s · 13절 C292 보완 3). 한 번 누르면
// 수업과 같은 꼴의 듣기를 수백 번 되풀이하고, 무음 상태(audiostart 만 오고 소리 없이 끝남)가 되면 되살리는 방법을 차례로 시도하며, 기록을 서버로 보낸다.
// 차례: 소리 재기(gate — 바깥 말소리가 인식에 들리는가, 안 들리면 스스로 내는 소리를 재고, 그래도 없으면 기다림) → 첫 듣기의 되풀이(trip — 주소 값 fresh 는
// 쪽을 새로 불러온 뒤, hop 은 다른 화면에 갔다 온 뒤. 기본은 없음) → 본 되풀이(loop — 갈래를 묶음으로) → 이어서 못 들으면 확인(confirm — 새 객체로 한 번 더
// 듣고, 들리면 거짓 무음으로 적고 본 되풀이로) → 되살림(recover — S_RUNGS 차례, 시도마다 듣기 두 번) → 다시 들리면 같은 갈래를 처음부터 · 끝내 안 들리면
// 지켜보기(dead — 2분마다 듣기 한 번. 직접 입력에도 소리가 없을 때만 소리 재기로).
// - 무음의 세 상태(span, 13절 C301): 1 무음 발생 당시(직접 입력을 열지 않은 채. 같은 객체 · 새 객체로 다시 연 듣기까지) · 2 진단용 직접 입력을 연 동안 ·
//   3 직접 입력을 닫고 다시 인식을 시작한 뒤. 직접 입력 자체가 오디오 상태를 바꿀 수 있어, 3 에서 다시 들린 것(late)은 1 에서 들린 것과 따로 센다.
//   그래서 되살림의 same · new 가 끝난 뒤에야 직접 입력을 연다(direct 의 앞, 줄 input).
// - 갈래: no 읽기 없이 곧바로 듣기(ga 와 읽기만 다르다 — 읽기가 듣기를 막는지 가르는 대조) · ga 보호 없는 말하기 수업(읽기 → 곧바로 start → 몇 초 뒤 stop) · na 고친 수업 코드(createSessionSpeech · sessionListen 그대로) · da 회화의
//   버림 층(discardLayerFor 그대로) · ra 끊지 않는 듣기(continuous=false, stop · abort 를 부르지 않음). 주소 값으로 줄 때만 도는 AI 음성 길 둘은 ma 인식
//   세션 없이 소리를 낸 뒤 듣기 · ba 회화의 iPad AI 음성 길 그대로(s-sound.ts)다. 기기 음성 갈래가 함께 돌지 않으면 speechSynthesis 를 건드리지 않는다.
//   기기 음성 갈래와 한 판에 섞으면 서로의 오디오 상태가 남아 견줄 수 없으므로 두 판으로 나눠 돈다. 섞으면 적기만 한다(mixed).
//   권하는 주소: ?arms=ma,ba&hop=3&src=out&direct=late · ?arms=ga,da&hop=3&src=out&direct=late
// - 직접 입력(getUserMedia)은 바로 뒤의 듣기를 막을 수 있다. 그런 기기로 보이면(gate) 그 판의 나머지에서, 주소 값 direct=0 이면 처음부터 열지 않는다.
//   그 문서의 인식을 계속 막는 기기면 끈 채 쪽을 새로 불러온다. 직접 입력 없이도 둘째 듣기를 못 들으면 직접 입력 탓이 아니므로 판정을 거둔다.
//   그때 '입력이 살아 있는가'(sure)는 재지 않은 것(null)이다.
// - 주소 값 direct=late 는 수업처럼 직접 입력을 열지 않고 돌다가, 되살림의 direct · hold 단과 판의 끝(last)에만 연다. direct 단에서 소리가 없었으면
//   무음으로 세지 않고(quiet) 소리 재기로 돌아간다. 소리 재기에서 소리를 잴 수 없으므로 듣기 둘이 다 들린 회차가 연달아 나와야 통과한다.
//   읽는 법: 무음의 판정에는 sure 만 쓴다. unmeasured 와 rungs · again.before 의 same · new 에는 말소리가 작아 드문드문 들린 것이 섞일 수 있다.
//   quiets 가 있으면 input 줄의 peak · muted 를 함께 읽는다(peak 0 이나 muted 는 조용한 방이 아니라 막힌 마이크일 수 있다).
//   quiets 가 한 번 난 문서는 이미 직접 입력을 연 문서다. 그 뒤의 unopened 0 을 '나지 않았다'로 읽지 않는다.
// - 듣기 줄 밖에 쪽 사건(page) · 입력 장치의 갈래(devices — 이름의 원문은 담지 않는다)도 줄로 남긴다.
// - 진행 상태(SState)는 JSON 으로 옮길 수 있는 값뿐이다. 쪽을 새로 불러오는 되살림이 sessionStorage 를 거쳐 이어 간다.
// - React · DOM 없는 모듈이고 마이크 · 인식 · 읽기 · 시계 · 저장소는 deps 로 받아 단위 시험(tests/unit/mic-probe-round-s.test.ts)이 가짜로 돌린다.
// - 녹음하지 않는다. 인식이 들은 글은 왔는지와 길이만 남긴다. 멈춤 · 떠남 · 가려짐 · 오류의 모든 길에서 연 것을 닫는다(act · halt).

import type { MicPage } from "@/components/session/session-discard";
import {
  createSessionSpeech,
  sessionListen,
} from "@/components/session/session-speech";
import type {
  DiscardSession,
  DiscardSettings,
} from "@/core/speech/discard-settings";
import {
  type EndRule,
  endRuleFor,
  type ListenOutcome,
  type SpeechSettings,
} from "@/core/speech/listen";
import { discardLayerFor } from "@/lib/speech/discard-layer";
import type {
  ListenHandle,
  SpeakOutcome,
  SpeechPort,
  SpeechTraceEntry,
} from "@/lib/speech/types";
import type { TtsAudioOutput, TtsPlayResult } from "@/lib/tts/web-audio";
import { deviceLabelGroup } from "../speech-probe/probe-audio";
import {
  type DEcho,
  type DListen,
  type DMeasure,
  type DMeterDeps,
  type DMeterEvents,
  dLevelOf,
  dListenHeardOf,
  openDirect,
} from "./d-round";
import {
  END_WAIT_MS,
  fitsLogBody,
  LANG_OF,
  SPEAK_SENTENCE,
  W_ROUND_SENTENCE,
} from "./probe-log";
import {
  errorFields,
  type RoundRecognition,
  type RoundSpeech,
  tryCall,
} from "./w-round";

// ---- 갈래 · 되살림 · 주소의 물음표 값 ----

/** 시작 알림 뒤 끊을 때까지의 기본 시간. 무음 확인 듣기는 물음표 값으로 더 짧게 정해도 이만큼은 연다. */
const S_HOLD_MS = 3_500;

/** 기본으로 도는 갈래. */
export const S_ARMS = ["no", "ga", "na", "da", "ra"] as const;
/** 주소 값으로 줄 수 있는 갈래 전부. 기기 음성과 AI 음성의 짝(ga · ma, da · ba)이 나란하고, 끝 요약도 이 차례로 보인다. */
export const S_ALL_ARMS = ["no", "ga", "ma", "na", "da", "ba", "ra"] as const;
export type SArm = (typeof S_ALL_ARMS)[number];
/** 받아 온 소리를 Web Audio 로 내는 갈래. */
type SAiArm = "ma" | "ba";
const isAiArm = (arm: SArm): arm is SAiArm => arm === "ma" || arm === "ba";
/** 수업 코드의 접점으로 도는 갈래. */
export type SPortArm = "na" | "da" | "ba";
const isPortArm = (arm: string | undefined): arm is SPortArm =>
  arm === "na" || arm === "da" || arm === "ba";
/** 기기 음성으로 읽는 갈래(no 는 읽지 않는다). */
const isDeviceArm = (arm: SArm) => !isAiArm(arm) && arm !== "no";

/**
 * 되살리는 방법의 차례: same 같은 인식 객체를 그냥 다시 열기 · new 객체를 새로 만들기 · direct 직접 입력을 열었다 닫기 · hold 직접 입력을 연 채 듣기 ·
 * natural 짧은 읽기 뒤 끊지 않는 듣기 · audio 오디오 맥락을 닫고 다시 만들기 · rest45 · rest90 쉬기 · reload 쪽을 새로 불러오기.
 */
export const S_RUNGS = [
  "same",
  "new",
  "direct",
  "hold",
  "natural",
  "audio",
  "rest45",
  "rest90",
  "reload",
] as const;
export type SRung = (typeof S_RUNGS)[number];
/** 첫 듣기의 되풀이: fresh 쪽을 새로 불러온 뒤 · hop 다른 화면에 갔다 온 뒤(문서는 그대로). */
export type STripKind = "fresh" | "hop";
/**
 * 듣기 줄의 자리: 갈래 · 소리 재기(gate) · 스스로 내는 소리 재기(self) · 첫 듣기(fresh · hop) · 무음 확인(check) · 못 살린 뒤 지켜보기(watch) · 되살림 뒤
 * 확인(r-…) · 직접 입력을 끄고 돈 판의 끝(last).
 */
export type SWhere =
  | SArm
  | "gate"
  | "self"
  | STripKind
  | "check"
  | "watch"
  | `r-${SRung}`
  | "last";

export type SOptions = {
  /** arms — 도는 갈래와 차례. */
  arms: SArm[];
  /** n — 한 묶음(갈래 하나를 이어서 도는 수). */
  size: number;
  /** min — 본 되풀이의 전체 시간(분). 소리를 기다린 시간 · 가려진 시간은 뺀다. */
  minutes: number;
  /** hold — 시작 알림 뒤 끊을 때까지. */
  holdMs: number;
  /** short · long — 듣기 사이의 틈(세 번에 한 번 길게). */
  shortMs: number;
  longMs: number;
  /** src — 소리의 원천: auto 바깥 소리, 없으면 스스로 내는 소리 · out 바깥 소리만 · self 스스로 내는 소리부터. */
  src: "auto" | "out" | "self";
  /** direct — 직접 입력(getUserMedia)을 써도 되는가. 0 이면 한 번도 열지 않고, late 면 무음이 굳어진 뒤와 판의 끝에만 연다. */
  direct: boolean | "late";
  /** fresh · hop — 본 되풀이 앞에 쪽을 새로 불러오거나 다른 화면에 갔다 와 첫 듣기를 여는 수. */
  fresh: number;
  hop: number;
};

/** 주소의 물음표 값을 읽는다. 없거나 틀리면 기본값(한 번에 7초 남짓이라 30분에 250번쯤). */
export function sOptionsOf(search: string): SOptions {
  const query = new URLSearchParams(search);
  const number = (key: string, or: number, min: number, max: number) => {
    const raw = query.get(key);
    const value = raw === null || raw.trim() === "" ? Number.NaN : Number(raw);
    if (!Number.isFinite(value)) return or;
    return Math.min(max, Math.max(min, Math.round(value)));
  };
  const asked = (query.get("arms") ?? "").split(",");
  const arms = [...new Set(asked)].filter((a): a is SArm =>
    (S_ALL_ARMS as readonly string[]).includes(a),
  );
  const src = query.get("src");
  const direct = query.get("direct");
  return {
    arms: arms.length > 0 ? arms : [...S_ARMS],
    size: number("n", 10, 1, 200),
    minutes: number("min", 30, 1, 240),
    // 2초(D_SILENT_MIN_MS)보다 짧게 열면 무음인지 가를 수 없다
    holdMs: number("hold", S_HOLD_MS, 2_500, 12_000),
    shortMs: number("short", 300, 0, 60_000),
    longMs: number("long", 4_000, 0, 120_000),
    src: src === "out" || src === "self" ? src : "auto",
    direct: direct === "late" ? direct : direct !== "0",
    fresh: number("fresh", 0, 0, S_TRIPS_MAX),
    hop: number("hop", 0, 0, S_TRIPS_MAX),
  };
}

// ---- 시간 · 셈의 값 ----

/** 이어서 이만큼 못 들으면 무음 상태인지 확인한다. 수업 코드 갈래는 스스로 되살릴 기회(speech.deaf_skip_after)를 다 쓰게 둔다. */
const S_SILENT_RUN = 2;
const S_SILENT_RUN_LESSON = 3;
/** 가를 수 없는 듣기(시작 알림 없음 · 오류)가 이만큼 이어져도 같은 길로 간다(혼자 도는 점검이 헛돌지 않게). */
const S_OTHER_RUN = 3;
/** 무음 상태와 함께 남기는 바로 앞 듣기 수. */
const S_BEFORE = 10;
const S_TAIL_MAX = S_BEFORE + 10;
/** 시작 알림을 기다리는 상한. 처음 듣기는 허용 창을 누를 시간을 준다(새로 불러온 뒤에는 짧게). */
const S_START_WAIT_MS = 2_500;
const S_FIRST_START_WAIT_MS = 60_000;
const S_RESUMED_START_WAIT_MS = 15_000;
/** 끊지 않는 듣기가 저절로 끝나기를 기다리는 상한. 넘으면 이것만 abort 로 닫고 끝 알림 없음으로 적는다(마이크를 열어 둔 채 넘어가지 않게). */
const S_NATURAL_WAIT_MS = 30_000;
const S_READ_WAIT_MS = 6_000;
/** 읽기의 시작 알림이 이만큼 이어서 없으면 누름이 필요하다고 본다(한 번은 브라우저가 그냥 버리기도 한다). */
const S_READ_MISS = 2;
/** 수업 접점의 한 차례가 끝나지 않을 때 접점을 닫고 다시 만들기까지. */
const S_TURN_CAP_MS = 90_000;
const S_LEAVE_POLL_MS = 50;
/** 소리 재기: 되풀이 사이 쉼(처음 · 오래 기다린 뒤) · 스스로 내는 소리를 재기 전에 바깥 소리를 재 보는 수 · 기다리는 상한. */
const S_GATE_GAP_MS = 5_000;
const S_GATE_SLOW_GAP_MS = 30_000;
const S_GATE_SLOW_AFTER = 20;
const S_GATE_BEFORE_SELF = 3;
const S_WAIT_MAX_MS = 30 * 60_000;
/** 직접 입력에는 소리가 있는데 인식만 못 듣는 것이 이만큼 이어지면 시작부터 무음 상태인 것으로 보고 되살림으로 간다. */
const S_GATE_ODD = 5;
/**
 * 소리 재기의 첫 듣기보다 둘째가 못한 것(들림 · 못 들음, 결과 옴 · 소리 알림만)이 이만큼 이어지면, 사이에 직접 입력을 열었을 때는 그것이 막는 것으로 보고
 * 끄고, 열지 않았을 때는 직접 입력 탓이 아닌 것으로 보고 본 되풀이로 간다.
 */
const S_GATE_CLASH = 2;
/** 결과가 오던 문서에서 직접 입력을 처음 연 뒤로 결과 없는 듣기가 이만큼 이어지면, 그 문서의 인식을 계속 막는 것으로 본다. */
const S_GATE_LOST = 3;
/** 인식은 듣는데 직접 입력을 못 쟀을 때 더 재 보는 수. 넘으면 직접 입력 없이 시작한다. */
const S_GATE_UNMEASURED = 2;
/** direct=late 의 소리 재기: 듣기 둘이 모두 들린 회차가 이만큼 연달아 나와야 통과한다(우연히 들린 한 회차를 거른다). */
const S_GATE_LATE_RUN = 2;
/** direct=late 의 소리 재기: 앞 듣기만 들린 회차가 이만큼 이어지면 곧바로 다시 연 듣기만 못 듣는 기기로 보고 본 되풀이로 간다. */
const S_GATE_LATE_DROPS = 4;
/** direct=late 의 소리 재기: 들리다가 못 들은 것이 이만큼이면 소리를 조금 키워 달라고 한다. */
const S_GATE_FADES = 2;
const S_SELF_TRIES = 3;
const S_SELF_NEED = 2;
const S_TRIALS = 2;
const S_TRIAL_GAP_MS = 1_000;
/** 끝내 못 살린 뒤 지켜보기: 듣기 하나와 다음 듣기 사이. */
const S_WATCH_MS = 120_000;
const S_REST_MS = { rest45: 45_000, rest90: 90_000 } as const;
/** 누름을 기다리다 스스로 다시 해 보기까지 · 새로 불러오기가 일어나지 않은 것으로 보기까지. */
const S_PRESS_RETRY_MS = 30_000;
const S_RELOAD_WAIT_MS = 15_000;
/** 저장한 상태가 이보다 오래되면 잇지 않는다(나중에 연 쪽이 혼자 마이크를 열지 않게). */
export const S_SAVE_FRESH_MS = 120_000;
/** 첫 듣기의 되풀이: 상한 · 누름이 필요할 때 기다리는 상한 · 시작 알림이 이보다 늦거나 없으면 허용 창이 떠 있던 것으로 본다. */
const S_TRIPS_MAX = 20;
const S_TRIP_PRESS_MS = 60_000;
const S_ASKED_MS = 3_000;
/** AI 음성의 소리 출력이 깨지 않아 누름을 청할 때, 다른 갈래가 있으면 이만큼만 기다리고 AI 음성 갈래를 뺀다(없으면 S_WAIT_MAX_MS). */
const S_VOICE_PRESS_MS = 60_000;
/** 듣기 줄 하나에 싣는 소리 출력의 상태 바뀜 수(마지막 것부터). */
const S_CHANGES_MAX = 6;
const S_LINES_PER_BODY = 10;
/** 가려졌다가 돌아온 뒤 표지를 달고 곧바로 보내는 듣기 수. */
const S_SHOWN_MARKS = 3;
const S_MINUTE_MS = 60_000;

// ---- 듣기 하나 ----

/** 듣기 하나에서 잰 것(글 없음). 시각은 start 호출 기준 ms. */
export type SListen = {
  /** 인식의 start 알림. 이것만 오고 asMs 가 없으면 인식은 시작했으나 소리 받기가 안 열린 것이다. */
  startMs: number | null;
  asMs: number | null;
  soundMs: number | null;
  speechMs: number | null;
  resultMs: number | null;
  /** 들은 글의 길이(글은 남기지 않는다). */
  len: number;
  error: string | null;
  /** D 라운드와 같은 뜻에 deaf(수업의 띠 감지가 끝냄)를 더했다. cap 은 우리가 정한 시간에 끊음. */
  by: DListen["by"] | "deaf";
  /** 시작 알림부터 우리가 끊은 때(저절로 끝났으면 끝난 때)까지 ms. */
  openMs: number | null;
  durMs: number;
  heard: DListen["heard"];
  startAt: number;
  endAt: number;
  /** 이 듣기 앞에 연 버림들의 audiostart 까지 ms(오지 않았으면 null). 수업 접점만 있다. */
  pre: (number | null)[];
};

/** 도는 듣기를 모으는 그릇. 수업 접점의 기록과 직접 연 인식이 함께 쓴다. */
type Gathering = Pick<
  SListen,
  | "startMs"
  | "asMs"
  | "soundMs"
  | "speechMs"
  | "resultMs"
  | "len"
  | "error"
  | "startAt"
  | "pre"
>;
const gatheringAt = (
  startAt: number,
  pre: (number | null)[] = [],
): Gathering => ({
  startMs: null,
  asMs: null,
  soundMs: null,
  speechMs: null,
  resultMs: null,
  len: 0,
  error: null,
  startAt,
  pre,
});

function gathered(
  facts: Gathering,
  by: SListen["by"],
  endAt: number,
  cutAt: number | null,
): SListen {
  const openMs =
    facts.asMs === null
      ? null
      : Math.round((cutAt ?? endAt) - facts.startAt) - facts.asMs;
  const soundMs = facts.soundMs ?? facts.speechMs;
  const heard =
    by === "deaf"
      ? soundMs !== null || facts.resultMs !== null
        ? "heard"
        : "silent"
      : dListenHeardOf({
          ...facts,
          soundMs,
          openMs,
          by,
          way: by === "self" ? "natural" : "cut",
        });
  return {
    ...facts,
    by,
    openMs,
    durMs: Math.round(endAt - facts.startAt),
    heard,
    endAt,
  };
}

export type STimers = Pick<DMeterDeps, "now" | "later" | "cancelLater">;

/**
 * 인식 하나를 열고 끝날 때 잰 것을 알린다. natural 은 끊지 않는 듣기다. 돌려준 함수로 그만둔다(인식을 abort 하고 알리지 않는다).
 */
function openListen(
  {
    rec,
    natural,
    holdMs,
    startWaitMs,
    live,
  }: {
    rec: RoundRecognition;
    natural: boolean;
    holdMs: number;
    startWaitMs: number;
    live(): void;
  },
  deps: STimers,
  done: (listen: SListen) => void,
): () => void {
  const startAt = deps.now();
  const facts = gatheringAt(startAt);
  const since = () => Math.round(deps.now() - startAt);
  let over = false;
  let cutAt: number | null = null;
  let timer: number | null = null;
  const wait = (fn: () => void, ms: number) => {
    if (timer !== null) deps.cancelLater(timer);
    timer = deps.later(fn, ms);
  };
  const release = () => {
    over = true;
    if (timer !== null) deps.cancelLater(timer);
    rec.onstart = null;
    rec.onaudiostart = null;
    rec.onsoundstart = null;
    rec.onspeechstart = null;
    rec.onresult = null;
    rec.onerror = null;
    rec.onend = null;
  };
  const finish = (by: SListen["by"]) => {
    if (over) return;
    release();
    if (by === "missing") tryCall(() => rec.abort());
    done(gathered(facts, by, deps.now(), cutAt));
  };
  const cut = () => {
    cutAt = deps.now();
    wait(() => finish("missing"), END_WAIT_MS);
    tryCall(() => rec.stop());
  };
  rec.lang = LANG_OF.A;
  rec.continuous = !natural;
  rec.interimResults = true;
  rec.maxAlternatives = 1;
  rec.onstart = () => {
    facts.startMs ??= since();
  };
  rec.onaudiostart = () => {
    if (facts.asMs !== null) return;
    facts.asMs = since();
    if (!natural && cutAt === null) wait(cut, holdMs);
    live();
  };
  rec.onsoundstart = () => {
    facts.soundMs ??= since();
  };
  rec.onspeechstart = () => {
    facts.speechMs ??= since();
  };
  rec.onresult = (event) => {
    let length = 0;
    for (let i = 0; i < event.results.length; i++) {
      length += (event.results[i]?.[0]?.transcript ?? "").trim().length;
    }
    if (length === 0) return;
    facts.resultMs ??= since();
    facts.len = Math.max(facts.len, length);
  };
  rec.onerror = (event) => {
    facts.error ??= event.error ?? "unknown";
  };
  rec.onend = () => finish(cutAt === null ? "self" : "cap");
  if (natural) wait(() => finish("missing"), S_NATURAL_WAIT_MS);
  else wait(cut, startWaitMs + holdMs);
  try {
    rec.start();
  } catch (error) {
    facts.error = errorFields(error).code;
    finish("start-failed");
  }
  return () => {
    if (over) return;
    release();
    tryCall(() => rec.abort());
  };
}

/** 열어 둔 마이크. level 은 연 채로 크기를 한 번 잰다(돌려준 함수로 그만둔다). */
export type SHeld = {
  release(): void;
  level(on: DMeterEvents): () => void;
};

/** 마이크를 열어 둔다. 허락이 오기 전에 그만두면 온 때 곧바로 끈다. */
export function openHold(
  deps: DMeterDeps,
  done: (held: SHeld | null) => void,
): () => void {
  let over = false;
  const finish = (held: SHeld | null) => {
    over = true;
    deps.cancelLater(timer);
    done(held);
  };
  const timer = deps.later(() => finish(null), S_PRESS_RETRY_MS);
  const cancel = () => {
    over = true;
    deps.cancelLater(timer);
  };
  if (deps.getUserMedia === null) {
    finish(null);
    return cancel;
  }
  deps.getUserMedia({ audio: { echoCancellation: true } }).then(
    (stream) => {
      const off = () => {
        for (const track of stream.getTracks()) tryCall(() => track.stop());
      };
      // 재기는 끝나면 트랙을 끄므로 사본을 준다(열어 둔 마이크는 그대로 남는다)
      const level = (on: DMeterEvents) =>
        openDirect(
          "on",
          {
            ...deps,
            getUserMedia: async () =>
              (stream as typeof stream & { clone(): typeof stream }).clone(),
          },
          on,
        );
      if (over) off();
      else finish({ release: off, level });
    },
    () => {
      if (!over) finish(null);
    },
  );
  return cancel;
}

// ---- 갈래 나 · 다: 수업 코드와 회화 층을 그대로 부르는 접점 ----

/** 듣기 앞의 읽기: 끝 알림까지 왔는가 · 오류의 이름 · 끝난 때(읽지 않았으면 null). */
export type SRead = { ok: boolean; err: string | null; endAt: number | null };
export type SPortTurn = {
  text: string;
  holdMs: number;
  /** 진짜 듣기가 열린 때(스스로 내는 소리를 쓸 때 읽기 시작한다). */
  live?: () => void;
};
export type SPort = {
  /** 누름 안에서: 읽기 잠금 풀기. */
  unlock(): void;
  /** 읽기 → 곧바로 듣기 → holdMs 뒤 단추. over 는 수업이 되살리지 못해 '새로 열기' 안내로 갈 때다. 돌려준 함수로 그만둔다. */
  turn(
    input: SPortTurn,
    done: (result: {
      listens: SListen[];
      read: SRead;
      over: boolean;
      failed: string | null;
      /** 첫 듣기 앞에 낸 소리(AI 음성 길만). */
      sound?: SSound | null;
    }) => void,
  ): () => void;
  /** 열린 버림을 닫고, 다 닫힌 뒤(늦어도 end 상한) 알린다. */
  leave(done: () => void): void;
  dispose(): void;
};

/** 음성 접점의 기록에서 듣기마다 잰 것만 모은다. 글은 길이로 바꾸고 버린다. */
export function foldTrace() {
  const openDiscards = new Map<number, { at: number; slot: number }>();
  let pre: (number | null)[] = [];
  let facts: Gathering | null = null;
  let called = false;
  let pressedAt: number | null = null;
  let listens: SListen[] = [];
  const endOf = (outcome: ListenOutcome): SListen["by"] => {
    if (pressedAt !== null) return "button";
    if (outcome.kind === "deaf") return "deaf";
    return outcome.kind === "interrupted" ? "user" : "self";
  };
  return {
    openDiscards: () => openDiscards.size,
    forgetDiscards: () => openDiscards.clear(),
    take() {
      const taken = listens;
      listens = [];
      return taken;
    },
    add(entry: SpeechTraceEntry) {
      switch (entry.kind) {
        case "discard-call":
          if (entry.call !== "start" || entry.threw) return;
          openDiscards.set(entry.discard, { at: entry.at, slot: pre.length });
          pre.push(null);
          return;
        case "discard-event": {
          const open = openDiscards.get(entry.discard);
          if (open === undefined) return;
          if (entry.event.type === "audiostart" && open.slot < pre.length) {
            pre[open.slot] = Math.round(entry.at - open.at);
          }
          if (entry.event.type === "end") openDiscards.delete(entry.discard);
          return;
        }
        case "listen-begin":
          facts = gatheringAt(entry.at, pre);
          pre = [];
          called = false;
          pressedAt = null;
          return;
        case "recognizer-call":
          if (facts !== null && entry.call === "start" && !called) {
            called = true;
            facts.startAt = entry.at;
          }
          return;
        case "recognizer-event": {
          if (facts === null) return;
          const at = Math.round(entry.at - facts.startAt);
          const { event } = entry;
          if (event.type === "start") facts.startMs ??= at;
          else if (event.type === "audiostart") facts.asMs ??= at;
          else if (event.type === "soundstart") facts.soundMs ??= at;
          else if (event.type === "speechstart") facts.speechMs ??= at;
          else if (event.type === "error") facts.error ??= event.error;
          else if (event.type === "result") {
            const length = event.results.reduce(
              (sum, r) => sum + r.transcript.trim().length,
              0,
            );
            if (length === 0) return;
            facts.resultMs ??= at;
            facts.len = Math.max(facts.len, length);
          }
          return;
        }
        case "button":
          pressedAt ??= entry.at;
          return;
        case "listen-done": {
          if (facts === null) return;
          if (entry.outcome.kind === "error") {
            facts.error ??= entry.outcome.code;
          }
          listens.push(
            gathered(facts, endOf(entry.outcome), entry.at, pressedAt),
          );
          facts = null;
          return;
        }
      }
    },
  };
}

export type SPortParts = STimers & {
  create(onTrace: (entry: SpeechTraceEntry) => void): SpeechPort;
  speech: SpeechSettings;
  discard: DiscardSettings;
  rate: number;
};
/** 접점이 끝낸 듣기 하나: 손잡이를 받아 정한 시간 뒤 단추를 누르게 한다. */
type TurnHooks = {
  handle(handle: ListenHandle | undefined): void;
  opened(): void;
};
/** 접점의 읽기 결과. 끝 알림이 없던 것(no_end)도 이름을 남긴다. */
function readOf(spoken: SpeakOutcome, endAt: number): SRead {
  if (spoken.kind === "error") return { ok: false, err: spoken.code, endAt };
  if (spoken.kind !== "ended") return { ok: false, err: spoken.kind, endAt };
  return {
    ok: spoken.heard !== "not_played",
    err: spoken.heard === "played" ? null : spoken.heard,
    endAt,
  };
}

/** 수업과 같은 끝 규칙(4단계 한 문장 답). 4단계는 12-23 밤에 무음이 난 수업의 단계다. */
export const S_LEVEL = 4;
export const ruleOf = (speech: SpeechSettings): EndRule =>
  endRuleFor(
    { area: "speaking", level: S_LEVEL, answer: "one-sentence" },
    speech,
  );

/** 접점들이 같이 쓰는 몫: 차례 하나의 시작 · 단추 · 그만두기 · 떠남. */
export function portOf(
  parts: SPortParts,
  fold: ReturnType<typeof foldTrace>,
  own: {
    unlock(): void;
    speak(text: string): Promise<SpeakOutcome>;
    listen(text: string, hooks: TurnHooks): Promise<boolean>;
    sound?(): SSound | null;
    leave(): void;
    dispose(): void;
  },
): SPort {
  return {
    unlock: own.unlock,
    turn(input, done) {
      let off = false;
      let handle: ListenHandle | undefined;
      let press: number | null = null;
      const clear = () => {
        if (press !== null) parts.cancelLater(press);
        press = null;
      };
      const settle = (read: SRead, over: boolean, failed: string | null) => {
        clear();
        const sound = own.sound?.() ?? null;
        if (!off) done({ listens: fold.take(), read, over, failed, sound });
      };
      const run = async () => {
        const spoken = await own.speak(input.text);
        const read = readOf(spoken, parts.now());
        if (off) return;
        const over = await own.listen(input.text, {
          handle(next) {
            handle = next;
          },
          opened() {
            if (off) return;
            clear();
            press = parts.later(() => handle?.press(), input.holdMs);
            input.live?.();
          },
        });
        settle(read, over, null);
      };
      fold.take();
      run().catch((error: unknown) =>
        settle(
          { ok: false, err: null, endAt: null },
          false,
          errorFields(error).code,
        ),
      );
      return () => {
        off = true;
        clear();
        handle?.cancel();
        own.leave();
      };
    },
    leave(done) {
      own.leave();
      const until = parts.now() + parts.speech.watchdogExtraMs;
      const check = () => {
        if (fold.openDiscards() > 0 && parts.now() < until) {
          parts.later(check, S_LEAVE_POLL_MS);
          return;
        }
        fold.forgetDiscards();
        done();
      };
      check();
    },
    dispose: own.dispose,
  };
}

/** 갈래 나: 지금 고친 말하기 수업의 음성 접점(session-frame 이 만드는 것과 같은 꼴)과 듣기 하나(sessionListen)를 그대로 부른다. */
export function lessonPort(
  parts: SPortParts & { discardWhen: DiscardSession; page?: MicPage },
): SPort {
  const { speech, rate } = parts;
  const fold = foldTrace();
  const session = createSessionSpeech({
    create: (onTrace) =>
      parts.create((entry) => {
        fold.add(entry);
        onTrace(entry);
      }),
    speech,
    discard: parts.discard,
    discardWhen: parts.discardWhen,
    spoken: true,
    paced: { rate, pauseMs: speech.sentencePauseMs },
    cueOptions: { rate },
    // 안내 화면이 없으므로 활동 하나를 건너뛰는 길로 받는다(그 뒤 셈은 처음부터)
    overAs: () => "skip",
    onGuide: () => undefined,
    ...(parts.page ? { page: parts.page } : {}),
  });
  const { port, mic } = session;
  return portOf(parts, fold, {
    unlock: () => port.unlockFromGesture(),
    speak: (text) => port.speak(text),
    async listen(text, hooks) {
      port.unlockFromGesture();
      port.cancelSpeaking();
      const end = await sessionListen({
        speech: port,
        mic,
        rule: ruleOf(speech),
        cue: text,
        on: {
          ...hooks,
          preparing: () => undefined,
          sound: () => undefined,
        },
      });
      // 요약은 쓰지 않으므로 쌓이지 않게 비운다
      session.takeListens();
      return end.kind === "over" || end.kind === "skip";
    },
    leave() {
      port.cancelSpeaking();
      session.leave();
    },
    dispose: () => session.dispose(),
  });
}

/** 갈래 다: 회화의 버리는 듣기 층(talk-frame 의 기기 음성 길)을 그대로 부른다. 층을 켜지 않는 기기에서도 이 갈래는 층을 켠다. */
export function chatPort(parts: SPortParts): SPort | null {
  const { speech, rate } = parts;
  const fold = foldTrace();
  const created = parts.create(fold.add);
  const line = { text: SPEAK_SENTENCE, sound: "short", options: { rate } };
  const layer = discardLayerFor(created, {
    discard: { ...parts.discard, mode: "all" },
    speech,
    verdict: created.device(),
    fallbackLines: {
      again: { ...line, sound: "short" },
      mic: { ...line, sound: "short" },
    },
    onTrace: fold.add,
  });
  if (layer === null) {
    created.dispose();
    return null;
  }
  return portOf(parts, fold, {
    unlock: () => layer.port.unlockFromGesture(),
    async speak(text) {
      const spoken = await layer.port.speak(text, { rate });
      layer.soundEnd();
      return spoken;
    },
    async listen(_text, hooks) {
      layer.port.unlockFromGesture();
      layer.port.cancelSpeaking();
      const handle = layer.port.listen(ruleOf(speech), {
        started: hooks.opened,
      });
      hooks.handle(handle);
      await handle.outcome;
      return false;
    },
    leave() {
      layer.port.cancelSpeaking();
      layer.leave();
    },
    dispose: () => layer.port.dispose(),
  });
}

// ---- 진행 상태 ----

/** 이 판에서 직접 입력(getUserMedia)을 쓰는가: on 씀 · clash 뒤의 듣기를 막아서 끔 · off 주소 값으로 끔 · late 주소 값으로 무음 뒤와 끝에만 씀. */
export type SDirect = "on" | "clash" | "off" | "late";
/** 소리 입력 장치의 갈래: 내장 · 블루투스 · 유선 · 모름(허용 전이라 이름이 비었을 때도). */
export type SDeviceGroup = "builtin" | "bluetooth" | "wired" | "unknown";
/** 유선으로 볼 이름. iOS 의 유선 헤드셋은 상표 없이 '헤드셋 마이크'로만 보인다(deviceLabelGroup 은 블루투스로 묶는다). */
const WIRED_LIKE =
  /wired|유선|usb|lightning|earpods|^headset mic(rophone)?$|^헤드셋 마이크$/i;
/** 장치 이름을 갈래로. 이름에는 사람 이름이 들 수 있어 원문은 이 함수 밖으로 내보내지 않는다. */
export function sDeviceGroupOf(label: string): SDeviceGroup {
  if (WIRED_LIKE.test(label.trim())) return "wired";
  const group = deviceLabelGroup(label);
  if (group === "내장") return "builtin";
  return group === "블루투스 · 외부" ? "bluetooth" : "unknown";
}
export type SDevices = {
  /** 소리 입력 장치의 수. 알 수 없으면 null. */
  count: number | null;
  groups: SDeviceGroup[];
  error: string | null;
};
/** 마지막 오류: 이름 · 난 자리(듣기 줄의 자리, 읽기 read, 직접 입력 direct) · 판을 시작한 뒤 초. */
type SError = { code: string; where: SWhere | "read" | "direct"; t: number };

// ---- AI 음성 길의 소리(만드는 곳은 s-sound.ts) ----

/** 낸 소리 하나. 시각은 performance.now ms. */
export type SPlayed = {
  /** 소리를 내기 시작한 때(소리 출력의 시계가 실제로 나아간 때). 나지 않았으면 null. */
  startAt: number | null;
  endAt: number;
  /** 수업 재생 모듈의 끝난 꼴 그대로 · no-file 은 소리 파일을 받지 못한 것이다. */
  how: TtsPlayResult | "no-file";
  /** 소리를 내는 동안 재생 시계가 나아간 ms. 0 이면 소리 출력이 죽어 있던 것이다. */
  flowMs: number | null;
  /** 소리를 내기 바로 앞의 소리 출력 상태. */
  from: string | null;
};
/** 듣기 하나 앞의 소리: 낸 소리에 그 듣기까지의 일을 더한 것. */
export type SSound = SPlayed & {
  /** 소리를 내기 앞에 깨우는 데 걸린 ms(깨어 있었으면 0). */
  wakeMs: number | null;
  /** 버리는 듣기가 열린 동안 소리가 났는가. */
  inside: boolean;
  /** 듣기를 열 때의 소리 출력 상태. */
  open: string | null;
  /** 수업이면 기기 음성으로 바꾸며 쪽을 새로 불러왔을 까닭(없으면 null). */
  sw: string | null;
};

/** 수업이면 이 소리 때문에 기기 음성으로 바꿨을 까닭(browser.ts 의 AI 음성 읽기: 풀지 못함 · 시작하지 않음). */
export const switchWhyOf = (how: SPlayed["how"]) =>
  how === "decode" || how === "start" ? how : null;

export type SAiSound = {
  /** 누름 안에서: 소리 출력을 만들어 깨우고 소리 파일을 미리 받는다. */
  wake(): void;
  /** 누름 밖에서 깨어 있는지 보고, 아니면 수업의 상한(tts.start_timeout_ms)까지 깨워 본다. 돌려준 함수로 그만둔다. */
  ready(done: (awake: boolean, ms: number) => void): () => void;
  /** 소리 출력의 상태. 아직 없으면 null. */
  state(): string | null;
  /** 소리를 한 번 낸다. 돌려준 함수로 멈춘다(그러면 done 을 부르지 않는다). */
  play(on: { start?(): void; done(played: SPlayed): void }): () => void;
  /** 상태 바뀜 알림(statechange)을 듣는다. */
  watch(fn: (state: string) => void): () => void;
  /** 이 문서의 소리 출력(수업의 층에 넘긴다). */
  output(): TtsAudioOutput;
  close(): void;
};

/** 소리 출력의 상태 바뀜 하나: 듣기 시작부터 ms(듣기 앞이면 음수) · 바뀐 상태. */
type SChange = [ms: number, state: string];
/**
 * 듣기 앞에 낸 AI 음성(ai 칸). say · said 는 소리가 시작 · 끝난 때(듣기 시작부터 ms 라 음수), how 는 끝난 꼴, flow 는 재생 시계가 나아간 ms, wake 는 깨우는
 * 데 걸린 ms, in 은 버리는 듣기 안에서 났는가, at 은 소리 출력의 상태 [소리를 낼 때, 듣기를 열 때, 듣기가 끝난 때], sw 는 수업이면 기기 음성으로 바꿨을 까닭.
 */
type SAiCell = {
  say: number | null;
  said: number;
  how: string;
  flow: number | null;
  wake: number | null;
  in: boolean;
  at: (string | null)[];
  sw?: string;
};
/**
 * 듣기 줄 하나(로그 줄의 칸 차례 그대로). start 는 인식의 start 알림까지 ms, readErr 는 앞 읽기의 오류 이름, readGap 은 그 읽기(소리)가 끝난 때부터 듣기를
 * 시작한 때까지 ms, shown 은 가려졌다가 돌아온 뒤 몇째 듣기인가(셋까지), doc 은 이 문서에서 몇째 인식 세션인가(버리는 듣기도 센다. 이 점검이 연 것만),
 * span 은 무음 확인 때부터의 세 상태(그 밖은 null. 무음이 이어진 본 되풀이의 줄도 확인 앞이라 null 이고, 그 줄들은 state 의 missed 에 있다), sess · out 은 듣기가 끝난 때의 audioSession(유형/상태) · 소리 출력의 상태, away 는 돌아온 뒤 첫 듣기에만 싣는 가려져
 * 있던 초, ch 는 앞 듣기의 끝부터 이 듣기의 끝까지 온 소리 출력의 상태 바뀜, ai 는 이 듣기 앞에 낸 AI 음성이다.
 */
type SRow = (
  | string
  | number
  | boolean
  | null
  | (number | null)[]
  | SChange[]
  | SAiCell
)[];
export const S_LINE_KEYS =
  "n,where,i,t,gap,read,src,as,sound,speech,result,len,err,by,open,dur,heard,pre,start,readErr,readGap,shown,doc,span,sess,out,away,ch,ai";
/** 줄에서 '들렸는가'의 자리. */
const S_HEARD_AT = S_LINE_KEYS.split(",").indexOf("heard");

/** 무음의 세 상태(머리말). */
type SSpan = 1 | 2 | 3;
/** 어느 순간의 오디오 상태: audioSession(유형/상태) · 소리 출력. */
type SAudioAt = { sess: string | null; out: string | null };
/** 이 문서에서 연 수: 인식 세션 · 직접 입력. */
type SDocCount = { sessions: number; directs: number };

type SPhase =
  | { at: "gate"; after: boolean }
  /** k 는 몇째, reloaded 는 이미 떠났다가 돌아온 뒤인가, from · waitedMs 는 이 되풀이를 시작한 때(본 되풀이의 시간에서 뺀다). */
  | {
      at: "trip";
      kind: STripKind;
      k: number;
      of: number;
      reloaded: boolean;
      from: number;
      waitedMs: number;
    }
  | { at: "loop" }
  | {
      at: "confirm";
      where: SArm | "gate";
      how: "silent" | "other" | "lesson";
      /** 확인하기 전의 기록(확인 듣기도 줄을 남기므로 먼저 적어 둔다). */
      seen?: {
        n: number;
        before: SRow[];
        missed: SRow[];
        doc: SDocCount;
        now: SAudioAt;
      };
    }
  | { at: "recover"; rung: number; reloaded: boolean }
  /** since 는 지켜보기 시작한 벽시계(직접 입력에 소리가 있는지 아직 안 쟀으면 null), w 는 지켜본 듣기 수. */
  | { at: "dead"; since: number | null; w: number }
  /** 직접 입력을 끄고(또는 무음 뒤에만 열고) 돈 판을 끝내기 전에 한 번 잰다. */
  | { at: "last"; end: SEnd };
/**
 * 끝난 까닭: 다 돎 · 멈춤 · 쪽 떠남 · 소리는 있는데 인식이 끝내 안 살아남 · 소리가 끝내 없음 · 끝내 못 들었는데 직접 입력을 꺼 소리가 없던 것인지
 * 모름 · 마이크를 끝내 못 씀 · AI 음성 갈래만 청했는데 소리 출력을 끝내 못 깨움 · 안에서 오류.
 */
export type SEnd =
  | "done"
  | "stop"
  | "left"
  | "dead"
  | "no-sound"
  | "unheard"
  | "no-mic"
  | "no-voice"
  | "error";
type SFound = {
  where: SArm | "gate";
  n: number;
  /**
   * 직접 입력에는 소리가 있었는가(거짓이면 바깥 소리가 끊긴 것일 수 있다). 거짓 무음 · 직접 입력을 열기 전에 다시 들린 것 · 직접 입력을 끈 판 · 한 번도 재지
   * 못한 것이면 null.
   */
  sure: boolean | null;
  /**
   * 살린 방법. check 는 확인 듣기에 곧바로 들린 거짓 무음(또는 저절로 풀림) · unknown 은 해 보지 못한 되살림에서 들린 것 · watch 는 못 살린 뒤
   * 지켜보다가 저절로 살아난 것 · later 는 못 살린 뒤 소리 재기에서 다시 들린 것, null 은 아직 못 살림.
   */
  back: SRung | "check" | "unknown" | "watch" | "later" | null;
  /** 다시 들렸을 때 결과까지 왔는가. 거짓이면 소리 알림만 온 것이다. 아직 못 살렸거나 later 면 null. */
  got: boolean | null;
  /** 다시 들린 것이 직접 입력을 연 뒤인가(그러면 직접 입력이 상태를 바꿨을 수 있다). 아직이면 없다. */
  late?: boolean;
  /** 소리 재기에서 직접 입력을 연 뒤에 난 무음이라 저절로 난 것인지 알 수 없다. */
  opened?: true;
  /** 이 문서에서 직접 입력을 한 번도 열지 않은 채 난 무음이다. 없으면 이미 연 적이 있어 그것이 오디오 상태를 바꿔 두었을 수 있다. */
  unopened?: true;
  /** 직접 입력이 그 문서의 인식을 계속 막은 것으로 보여 새로 불러온 자리다. 새로 불러와 살아나면 저절로 난 무음으로 세지 않는다. */
  made?: true;
  /** 직접 입력에도 소리가 없어(작아서 가르지 못한 것도) 무음으로 세지 않는다. direct=late 판에만 있다. */
  quiet?: true;
};
/** 되살림 뒤 듣기를 무엇으로 했는가: rec 무음이 된 그 객체 · port 무음이 된 그 접점(갈래 나 · 다) · new 새로 연 객체. */
type SVia = "rec" | "port" | "new";
/** empty 는 소리 알림은 왔는데 결과가 한 번도 오지 않은 듣기다(못 들음 · 못 가름과 겹치지 않는다). */
type SCounts = [tried: number, silent: number, other: number, empty: number];
type SArmCounts = Partial<Record<SArm, SCounts>>;
/** 첫 마이크의 네 상황(13절 C301): 수업 시작(fresh) · 화면 전환(hop) · 읽은 바로 뒤(tts 기기 음성 · ai AI 음성) · 사파리에 돌아옴(back). */
export type SFirst = STripKind | "tts" | "ai" | "back";
type SFirsts = Partial<Record<SFirst, SCounts>>;
/** 다시 들린 것의 셈: 방법마다 [수, 그 가운데 결과는 없던 수]. */
type SBack = Exclude<SFound["back"], "check" | null>;
type SHeardAgain = Partial<Record<SBack, [count: number, empty: number]>>;
/** 직접 입력을 끄고 돈 판의 끝에 잰 것: 앞뒤 듣기 · 직접 입력. */
type SLast = { heard: boolean[]; got: boolean[]; direct: Level };
/** 도중에 그만둔 첫 듣기의 되풀이: of 번 가운데 done 번만 쟀다. */
export type STripOff = {
  kind: STripKind;
  done: number;
  of: number;
  why: "not-moved" | "press" | "no-start";
};
type SState = {
  v: 4;
  run: string;
  options: SOptions;
  startedAt: number;
  /** 되풀이하지 않은 시간(소리 · 누름 기다림 · 가려짐). */
  waitedMs: number;
  /** 이 판이 소리 재기에서 기다린 시간의 합. direct=late 판에만 있다(가려져 있던 시간은 들지 않는다). */
  gateMs?: number;
  phase: SPhase;
  src: "out" | "self";
  self: [heard: number, tried: number] | null;
  direct: SDirect;
  /** 바탕값: 말소리가 들린 소리 재기에서 잰 직접 입력의 최댓값(마지막 것). 들린 적이 없거나 재지 못했으면 null. */
  base: number | null;
  lastError: SError | null;
  arm: number;
  i: number;
  /** 무음 뒤 같은 갈래를 다시 도는 중인가. */
  redo: boolean;
  n: number;
  silentRun: number;
  otherRun: number;
  tail: SRow[];
  arms: SArmCounts;
  /** 읽기 없이 돈 듣기(읽기가 막혔거나 소리가 안 남). 수업 꼴이 아니므로 arms 에 섞지 않는다. */
  unread: SArmCounts;
  firsts: SFirsts;
  /** 돌아온 뒤 첫 듣기마다 가려져 있던 초. */
  backs: number[];
  /** 아직 돌지 않은 첫 듣기의 되풀이. */
  trips: { kind: STripKind; of: number }[];
  /** 지금 무음의 어느 상태인가. 무음이 아니면 null. */
  span: SSpan | null;
  last: SLast | null;
  /** AI 음성 갈래를 뺐는가(소리 출력이 끝내 깨지 않음). */
  voiceOff: boolean;
  tripsOff: STripOff[];
  /** 한 판에서 기기 음성과 AI 음성을 함께 냈는가. */
  mixed: boolean;
  found: SFound[];
  /** empty 는 살아난 것 가운데 소리 알림만 오고 결과는 없던 수다. 없으면 0 이다. */
  rungs: Partial<Record<SRung, [tried: number, alive: number, empty?: number]>>;
  seq: number;
  failed: number;
  presses: number;
  reloads: number;
};

/** sessionStorage 의 글을 읽는다. 꼴이 다르거나 오래됐으면 null. */
export function sSavedOf(raw: string | null, ageMs: number): SState | null {
  if (raw === null || ageMs > S_SAVE_FRESH_MS) return null;
  try {
    const state = JSON.parse(raw) as Partial<SState> | null;
    const at = state?.phase?.at;
    return state?.v === 4 && (at === "recover" || at === "trip")
      ? (state as SState)
      : null;
  } catch {
    return null;
  }
}

function freshState(options: SOptions, startedAt: number): SState {
  return {
    v: 4,
    run: startedAt.toString(36),
    options,
    startedAt,
    waitedMs: 0,
    phase: { at: "gate", after: false },
    src: "out",
    self: null,
    direct: options.direct === "late" ? "late" : options.direct ? "on" : "off",
    base: null,
    lastError: null,
    arm: 0,
    i: 0,
    redo: false,
    n: 0,
    silentRun: 0,
    otherRun: 0,
    tail: [],
    arms: {},
    unread: {},
    firsts: {},
    backs: [],
    trips: (["fresh", "hop"] as const)
      .map((kind) => ({ kind, of: options[kind] }))
      .filter(({ of }) => of > 0),
    span: null,
    last: null,
    voiceOff: false,
    tripsOff: [],
    mixed: false,
    found: [],
    rungs: {},
    seq: 0,
    failed: 0,
    presses: 0,
    reloads: 0,
  };
}

export type SSummary = Pick<
  SState,
  | "arms"
  | "unread"
  | "rungs"
  | "firsts"
  | "backs"
  | "self"
  | "direct"
  | "base"
  | "src"
  | "last"
  | "voiceOff"
  | "tripsOff"
  | "mixed"
  | "failed"
> & {
  end: SEnd;
  minutes: number;
  listens: number;
  /** 무음 상태(거짓 무음과 직접 입력이 만든 것은 뺌) · 그 가운데 직접 입력에는 소리가 있던 것 · 직접 입력을 꺼 재지 않은 것 · 거짓 무음 · 그 가운데 결과는 없던 것. */
  states: number;
  sure: number;
  unmeasured: number;
  falses: number;
  falsesEmpty: number;
  /** 무음 뒤 다시 들린 것: 그 무음 뒤로 직접 입력을 열기 전 · 연 뒤. */
  again: Record<"before" | "after", SHeardAgain>;
  /** 그 문서에서 직접 입력을 한 번도 열지 않은 채 난 무음(states 가운데) · 그 가운데 끝까지 열지 않고 다시 들린 것(again.before 가운데). */
  unopened: number;
  unopenedAgain: number;
  /** 소리 재기에서 직접 입력을 연 뒤에 난 무음(states 가운데). */
  gated: number;
  /** 직접 입력에도 소리가 없어 무음으로 세지 않은 것(states 밖). direct=late 판에만 있다. */
  quiets?: number;
};
export type SView = {
  /** gate 소리 재기 · self 스스로 내는 소리 재기 · trip 첫 듣기의 되풀이 · last 끝에 한 번 재기 · loop 본 되풀이 · check 무음 확인 · recover 되살림 · dead 못 살려 지켜봄 · press 누름을 기다림 · paused 가려짐 · done 끝. */
  step:
    | "gate"
    | "self"
    | "trip"
    | "last"
    | "loop"
    | "check"
    | "recover"
    | "dead"
    | "press"
    | "paused"
    | "done";
  arm: SArm | null;
  rung: SRung | null;
  trip: { kind: STripKind; k: number; of: number } | null;
  listens: number;
  missed: number;
  /** 소리 알림만 오고 결과가 없던 듣기. */
  empty: number;
  states: number;
  minutes: number;
  total: number;
  /** 스스로 내는 소리는 안 들려 쓰지 않는다. */
  selfOff: boolean;
  /** 소리 재기에서 바깥 소리를 키워 달라고 할 까닭(direct=late): quiet 직접 입력에도 소리가 없었음 · unsteady 들리다 말다 함. */
  outside: "quiet" | "unsteady" | null;
  /** 마이크 권한이 '허용'이 아니다(direct=late). 아무도 없을 때 직접 입력의 허용 창이 뜰 수 있다. */
  askMic: boolean;
  /** 직접 입력을 허락받지 못해 소리를 잴 수 없다(소리 재기에서 마지막으로 잰 것 기준). */
  micRefused: boolean;
  /** 읽기가 막혀 누름이 필요하다(되풀이는 읽기 없이 이어진다). */
  readBlocked: boolean;
  /** 마지막 오류의 이름과 때(벽시계 ms). */
  lastError: { code: string; at: number } | null;
  failed: number;
  summary: SSummary | null;
};

// ---- 러너 ----

export type SRunnerDeps = STimers & {
  /** 벽시계(ms). 쪽을 새로 불러와도 이어진다. */
  wall(): number;
  /** 읽기 빠르기(수업 단계의 설정값). */
  rate: number;
  /** AI 음성 뒤 듣기를 열 때까지의 틈(수업의 speech.discard_gap_ms). */
  aiGapMs: number;
  /** AI 음성 길의 소리(문서에 하나). 갈래 ma · ba 를 돌 때만 쓴다. */
  ai: SAiSound;
  /** 이 문서에서 연 수. 판이 바뀌거나 다른 화면에 갔다 와도 이어지고, 쪽을 새로 불러오면 0 부터다. */
  doc: SDocCount;
  createRecognition(): RoundRecognition | null;
  speech(): RoundSpeech | null;
  /** 직접 입력 재기(d-round 의 openDirect). */
  direct(echo: DEcho, on: DMeterEvents): () => void;
  /** 직접 입력을 열어 두기(openHold). */
  hold(done: (held: SHeld | null) => void): () => void;
  /** 오디오 맥락을 닫고 다시 만들기. 새 맥락이 돌면 참. */
  renewAudio(done: (running: boolean) => void): () => void;
  /** 수업 코드로 도는 갈래의 접점. 못 만들면 null. */
  port(arm: SPortArm): SPort | null;
  /** 누름 안에서 잠금 풀기: device 기기 음성 · ai AI 음성의 소리 출력(그러면 오디오 맥락을 따로 만들지 않는다). */
  unlock(which: { device: boolean; ai: boolean }): void;
  /** 화면 꺼짐 막기. */
  awake(on: boolean): void;
  /** 상태를 저장하고 쪽을 새로 불러온다. 저장할 수 없으면 거짓. */
  reload(state: string): boolean;
  /** 상태를 저장하고 다른 화면에 갔다 온다(문서는 그대로다). 저장할 수 없으면 거짓. */
  hop(state: string): boolean;
  /** 저장한 상태를 지운다(멈췄거나 새로 불러오기가 일어나지 않았을 때 나중에 연 쪽이 혼자 잇지 않게). */
  forget(): void;
  env(): unknown;
  /** navigator.audioSession 의 유형 · 상태. 없는 브라우저면 null. */
  audioSession(): { type: string | null; state: string | null } | null;
  /** 소리 출력(AudioContext)의 상태. 없으면 null. */
  output(): string | null;
  /** 소리 입력 장치의 갈래(마이크를 열지 않는다). */
  devices(): Promise<SDevices>;
  send(body: string, reply: (ok: boolean) => void): void;
};

/** 도는 것을 끊은 까닭. act 가 이것으로 거절한다. */
class SHalt extends Error {
  /** moved 는 스스로 다른 화면으로 가서 이 러너가 물러나는 것이다(판은 이어진다). */
  constructor(readonly why: SEnd | "hidden" | "moved") {
    super(why);
  }
}
const DENIED = ["not-allowed", "service-not-allowed", "NotAllowedError"];
const isDenied = (error: string | null) =>
  error !== null && DENIED.includes(error);
/** 직접 입력(getUserMedia)을 허락받지 못했다. permission-wait 는 허용 창에 답이 없던 것이다. */
const isRefused = (error: string | null) =>
  isDenied(error) || error === "SecurityError" || error === "permission-wait";

export class SRunner {
  private readonly s: SState;
  private readonly resumed: boolean;
  /** 도는 일들의 그만두기(인식 · 직접 입력 · 타이머). */
  private readonly halts = new Set<(why: SHalt) => void>();
  private readonly held = new Set<() => void>();
  private readonly ports = new Map<SArm, SPort>();
  private halted: SHalt | null = null;
  private started = false;
  private finished = false;
  /** 스스로 쪽을 떠나는 중인가(새로 불러오기 · 다른 화면에 갔다 오기) · 그 가운데 문서가 그대로인 것인가. */
  private reloading = false;
  private hopping = false;
  /** 이 판이 AI 음성 갈래를 도는가 · 그것만 도는가. */
  private readonly voiced: boolean;
  private readonly voicedOnly: boolean;
  /** 앞 듣기의 끝 뒤로 온 소리 출력의 상태 바뀜. */
  private changes: { at: number; state: string }[] = [];
  private unwatch: (() => void) | null = null;
  /** 마지막으로 직접 입력을 연 동안의 오디오 상태. */
  private during: SAudioAt | null = null;
  private onShow: (() => void) | null = null;
  private onPress: (() => void) | null = null;
  /** 갈래나 소리 재기에서 마지막으로 직접 연 객체(되살림 same 이 다시 여는 것). */
  private lastRec: RoundRecognition | null = null;
  private lastEndAt: number | null = null;
  private firstListen = true;
  private readMiss = 0;
  /** 마이크가 거절되기 시작한 때. 한 번이라도 열리면 null. */
  private deniedSince: number | null = null;
  private readBlocked = false;
  private micRefused = false;
  /** direct=late 의 이번 소리 재기에서 들리다가 못 들은 수. */
  private fades = 0;
  private askMic = false;
  /** 직접 입력을 연 뒤의 장치 줄을 보냈는가(허용 뒤에야 이름의 갈래가 보인다). */
  private listed = false;
  /** 이 문서에서: 직접 입력을 열어 쟀는가 · 그 전의 소리 재기에 결과가 왔고 그 뒤로 아직 안 왔는가 · 그 뒤로 이어서 결과 없는 듣기 수. */
  private opened = false;
  private hadResult = false;
  private lost = 0;
  /** 지금 가려졌거나 떠났는가 · 그렇게 된 때. */
  private away = false;
  private awayAt: number | null = null;
  /** 돌아온 뒤 끝낸 듣기 수. 돌아온 적이 없으면 null. */
  private shown: number | null = null;
  private awaySec: number | null = null;
  private lines: SRow[] = [];
  private step: SView["step"] = "gate";
  private rung: SRung | null = null;
  private summary: SSummary | null = null;

  /** from 이 저장한 상태면 이어 가는 러너(resume), 주소의 값이면 새 러너(start)다. */
  constructor(
    private readonly deps: SRunnerDeps,
    private readonly onView: (view: SView) => void,
    from: SOptions | SState,
  ) {
    this.resumed = "v" in from;
    this.s = "v" in from ? from : freshState(from, deps.wall());
    const { arms } = this.s.options;
    this.voiced = arms.some(isAiArm);
    this.voicedOnly = this.voiced && !arms.some(isDeviceArm);
  }

  /** 기기 음성. AI 음성 갈래만 도는 판은 수업처럼 건드리지 않는다(스스로 내는 소리를 잴 때는 빼고). */
  private speech(): RoundSpeech | null {
    return this.voicedOnly && this.s.src !== "self" ? null : this.deps.speech();
  }
  private unlock() {
    this.deps.unlock({ device: !this.voicedOnly, ai: this.voiced });
  }

  /** 시작 단추. 그 누름 안에서 잠금을 풀고 첫 인식을 연다. */
  start() {
    if (this.started) return;
    this.unlock();
    for (const arm of this.s.options.arms) this.portOf(arm)?.unlock();
    this.speech()?.cancel();
    this.begin();
  }

  /** 쪽을 새로 불러온 뒤 누름 없이 잇는다. */
  resume() {
    if (this.started) return;
    this.begin();
  }

  /** '여기를 한 번 눌러 주세요'. */
  press() {
    if (this.finished) return;
    this.s.presses += 1;
    this.unlock();
    for (const port of this.ports.values()) port.unlock();
    this.readMiss = 0;
    this.readBlocked = false;
    this.onPress?.();
    this.render();
  }

  stop() {
    this.halt("stop");
  }

  /** 스스로 다른 화면에 갔다 오는 중인가. 이 러너는 물러나고 판은 돌아온 화면의 러너가 잇는다. */
  get moving() {
    return this.hopping;
  }

  /** 쪽을 떠난다(스스로 새로 불러올 때는 아니다). persisted 는 pagehide 의 값이고, 화면에서만 빠질 때는 없다. */
  leave(persisted?: boolean) {
    if (persisted !== undefined) this.page("pagehide", { persisted });
    if (this.hopping) this.halt("moved");
    else if (!this.reloading) this.halt("left");
  }

  /** 떠났던 쪽이 되살아났다(pageshow). 판은 떠날 때 이미 끝났다. */
  pageShow(persisted: boolean) {
    this.page("pageshow", { persisted });
  }

  /** 도는 동안 마이크 권한이 바뀌었다. */
  permission(state: string) {
    if (!this.running()) return;
    this.note("mic-permission", { state });
    this.askFor(state);
    this.render();
  }

  /** direct=late 는 무음 뒤나 끝에야 직접 입력을 여므로, 권한이 '허용'이 아니면 미리 알린다. */
  private askFor(permission: unknown) {
    this.askMic = this.s.direct === "late" && permission !== "granted";
  }

  devicesChanged() {
    this.devices("change");
  }

  hide() {
    this.page("hidden");
    if (!this.reloading && this.halted === null) this.halt("hidden");
  }

  show() {
    this.page("visible");
    if (this.halted?.why !== "hidden") return;
    this.halted = null;
    this.shown = 0;
    this.deps.awake(true);
    this.onShow?.();
  }

  // ---- 끊기 ----

  private halt(why: SHalt["why"]) {
    if (!this.started || this.finished) return;
    const halt = new SHalt(why);
    this.halted = halt;
    for (const stop of [...this.halts]) stop(halt);
    this.release(why !== "hidden");
    // 가려진 채 멈추면 기다리던 것을 깨워 끝내게 한다
    if (why !== "hidden") this.onShow?.();
  }

  private release(all: boolean) {
    for (const off of this.held) off();
    this.held.clear();
    this.speech()?.cancel();
    for (const port of this.ports.values()) {
      if (all) port.dispose();
      else port.leave(() => undefined);
    }
    if (all) this.ports.clear();
  }

  /** 끊을 수 있는 일 하나. open 은 끝나면 done 을 부르고, 끊을 때 부를 함수를 돌려준다. */
  private act<T>(open: (done: (value: T) => void) => () => void): Promise<T> {
    return new Promise((resolve, reject) => {
      if (this.halted !== null) {
        reject(this.halted);
        return;
      }
      let over = false;
      let close = () => {};
      const halt = (why: SHalt) => {
        if (over) return;
        over = true;
        this.halts.delete(halt);
        close();
        reject(why);
      };
      this.halts.add(halt);
      close = open((value) => {
        if (over) return;
        over = true;
        this.halts.delete(halt);
        resolve(value);
      });
    });
  }

  private sleep(ms: number): Promise<void> {
    return this.act((done) => {
      const id = this.deps.later(done, ms);
      return () => this.deps.cancelLater(id);
    });
  }

  // ---- 큰 차례 ----

  private begin() {
    this.started = true;
    this.deps.awake(true);
    if (this.voiced) {
      this.unwatch = this.deps.ai.watch((state) =>
        this.changes.push({ at: this.deps.now(), state }),
      );
    }
    const { phase } = this.s;
    const env = this.deps.env();
    this.askFor((env as { micPermission?: unknown } | null)?.micPermission);
    this.send(this.resumed ? "resume" : "begin", {
      at: new Date(this.deps.wall()).toISOString(),
      ...(this.resumed
        ? { after: phase.at === "trip" ? phase.kind : "rung" }
        : {}),
      options: this.s.options,
      direct: this.s.direct,
      env,
    });
    const { arms } = this.s.options;
    if (!this.resumed && this.voiced && !this.voicedOnly) {
      this.s.mixed = true;
      this.note("voice-mixed", { arms });
    }
    // 첫 인식은 시작 누름과 같은 호출 안에서 먼저 연다
    void this.main();
    this.devices("begin");
  }

  private async main() {
    let error: string | null = null;
    let end: SEnd | null = null;
    while (end === null) {
      try {
        end = await this.flow();
      } catch (thrown) {
        if (!(thrown instanceof SHalt)) {
          end = "error";
          error = errorFields(thrown).code;
        } else if (thrown.why === "moved") {
          this.finished = true;
          this.unwatch?.();
          this.deps.awake(false);
          return;
        } else if (thrown.why !== "hidden") end = thrown.why;
        else await this.hiddenWait();
      }
    }
    this.finish(end, error);
  }

  private async hiddenWait() {
    const from = this.deps.wall();
    // 가려진 채 브라우저가 쪽을 버리면 끝 요약이 나갈 때가 없다
    this.flush();
    this.send("mid", { at: this.s.phase.at, ...this.counted() });
    this.to("paused");
    // 이미 다시 보이거나 멈췄으면 기다리지 않는다
    if (this.halted?.why === "hidden") {
      await new Promise<void>((resolve) => {
        this.onShow = resolve;
      });
      this.onShow = null;
    }
    this.s.waitedMs += this.deps.wall() - from;
  }

  private async flow(): Promise<SEnd> {
    const { s } = this;
    for (;;) {
      if (s.phase.at === "last") {
        await this.last();
        return s.phase.end;
      }
      const end = await this.next();
      if (end === null) continue;
      // 직접 입력을 끄고 돈 판도 입력이 살아 있었는지 한 번은 잰다(주소 값으로 끈 판은 열지 않는다)
      if (s.direct !== "clash" && s.direct !== "late") return end;
      s.phase = { at: "last", end };
    }
  }

  /** 큰 차례 하나. 판이 끝났으면 그 까닭. */
  private async next(): Promise<SEnd | null> {
    const { phase, options, direct, voiceOff } = this.s;
    if (phase.at === "gate") {
      if (await this.gate(phase.after)) return null;
      return direct === "on" ? "no-sound" : "unheard";
    }
    if (phase.at === "trip") await this.trip(phase);
    else if (phase.at === "confirm") await this.confirm(phase);
    else if (phase.at === "recover") await this.recover(phase);
    else if (phase.at === "dead") return this.dead(phase);
    else if (this.ranMs() >= options.minutes * S_MINUTE_MS) return "done";
    else if (options.arms.length === 0) return voiceOff ? "no-voice" : "error";
    else await this.loop();
    return null;
  }

  private finish(end: SEnd, error: string | null) {
    this.finished = true;
    this.unwatch?.();
    this.release(true);
    this.deps.awake(false);
    this.deps.forget();
    this.flush();
    const { presses, reloads, list, lastError, ...counted } = this.counted();
    this.summary = { end, ...counted };
    this.send("end", {
      ...this.summary,
      ...{ error, lastError, presses, reloads, list },
    });
    this.to("done");
  }

  /** 지금까지의 셈(중간 요약과 끝 요약이 함께 쓴다). */
  private counted() {
    const { s } = this;
    const silences = this.silences();
    const falses = s.found.filter((f) => f.back === "check");
    return {
      minutes: Math.round(this.ranMs() / S_MINUTE_MS),
      listens: s.n,
      states: silences.length,
      sure: silences.filter((f) => f.sure).length,
      unmeasured: silences.filter((f) => f.sure === null).length,
      falses: falses.length,
      falsesEmpty: falses.filter((f) => f.got === false).length,
      again: {
        before: heardAgainOf(silences.filter((f) => !f.late)),
        after: heardAgainOf(silences.filter((f) => f.late)),
      },
      gated: silences.filter((f) => f.opened).length,
      ...(s.direct === "late"
        ? { quiets: s.found.filter((f) => f.quiet).length }
        : {}),
      unopened: silences.filter((f) => f.unopened).length,
      unopenedAgain: silences.filter((f) => f.unopened && f.late === false)
        .length,
      ...{ voiceOff: s.voiceOff, tripsOff: s.tripsOff, mixed: s.mixed },
      firsts: s.firsts,
      backs: s.backs.slice(-S_LINES_PER_BODY),
      last: s.last,
      arms: s.arms,
      unread: s.unread,
      rungs: s.rungs,
      self: s.self,
      direct: s.direct,
      base: s.base,
      lastError: s.lastError,
      failed: s.failed,
      presses: s.presses,
      reloads: s.reloads,
      src: s.src,
      list: s.found.slice(-S_LINES_PER_BODY * 3),
    };
  }

  /** 저절로 난 무음 상태(거짓 무음, 소리가 없던 것, 직접 입력이 만들었고 새로 불러와 풀린 것은 뺀다). */
  private silences() {
    return this.s.found.filter(
      (f) => f.back !== "check" && !f.quiet && !(f.made && f.back === "reload"),
    );
  }

  /** 마지막 무음이 무엇으로 다시 들렸는가. */
  private revived(back: SFound["back"], got: boolean | null) {
    const last = this.s.found.at(-1);
    if (last === undefined) return;
    Object.assign(last, { back, got, late: this.s.span !== 1 });
  }

  private audioAt(): SAudioAt {
    const session = this.deps.audioSession();
    return {
      sess:
        session === null
          ? null
          : `${session.type ?? "-"}/${session.state ?? "-"}`,
      out: this.deps.output(),
    };
  }

  // ---- 소리가 들리는지 ----

  /** 바깥 말소리(또는 스스로 내는 소리)가 인식에 들릴 때까지 기다린다. 상한까지 안 들리면 거짓. */
  private async gate(after: boolean): Promise<boolean> {
    const { s, deps } = this;
    const from = deps.wall();
    const { waitedMs, gateMs = 0 } = s;
    let odd = 0;
    let drops = 0;
    const late = s.direct === "late";
    /** direct=late: 듣기 둘이 모두 들린 회차가 이어진 수 · 앞 듣기가 들렸는가. */
    let both = 0;
    let before = false;
    this.fades = 0;
    // 직접 입력에는 소리가 있으면 소리를 틀어 달라고 하지 않는다
    const step = () => (odd > 0 ? "check" : "gate");
    // 못 살린 뒤 돌아온 자리에서 다시 들렸다
    const revived = () => {
      if (after) this.revived("later", null);
    };
    try {
      for (let k = 0; ; k += 1) {
        this.to(step());
        // 시작 누름과 같은 호출 안에서 첫 인식을 열어야 하므로 그때는 기다리지 않는다(아직 연 버림도 없다)
        if (!this.firstListen) await this.quiet();
        const first = await this.listen("gate", k * 2 + 1);
        this.lose(first);
        const direct = await this.direct("on");
        this.micRefused = direct !== null && isRefused(direct.error);
        this.render();
        // 직접 입력을 재지 않는 판에서도 듣기 둘을 맞붙이지 않는다
        if (direct === null) await this.sleep(s.options.shortMs);
        const second = await this.listen("gate", k * 2 + 2);
        this.lose(second);
        const heard = [first, second].map((l) => l.heard === "heard");
        const got = [first, second].map(hasResult);
        if (heard[0] && direct !== null && direct.peak !== null) {
          s.base = direct.peak;
        }
        // 직접 입력에 소리가 없던 때는 말소리가 끊긴 것일 수 있어 아래의 둘을 보지 않는다
        const fair = direct === null || isSound(direct);
        // direct=late 는 우연히 들린 것을 거르려고 앞 듣기만 들린 회차를 더 오래 본다
        const dropped = late
          ? heard[0] === true && heard[1] !== true
          : fair && rankOf(first) > rankOf(second);
        const losing = isSound(direct) && this.lost > 0;
        both = heard.every(Boolean) ? both + 1 : 0;
        for (const now of late ? heard : []) {
          if (before && !now) this.fades += 1;
          before = now;
        }
        // 직접 입력의 기준값이 없으면 나중에 무음 상태와 끊긴 소리를 가를 수 없다. 허락을 늦게 눌렀을 수 있어 몇 번 더 재 본다
        const pass =
          heard.every(Boolean) &&
          !dropped &&
          !losing &&
          (!late || both >= S_GATE_LATE_RUN) &&
          (direct === null || direct.peak !== null || k >= S_GATE_UNMEASURED);
        this.send("gate", { k, heard, got, direct: rowOf(direct), pass });
        if (pass) {
          revived();
          s.phase = { at: "loop" };
          return true;
        }
        if (losing && this.lost >= S_GATE_LOST) {
          s.direct = "clash";
          this.note("direct-clash", { lost: this.lost, stays: true });
          s.found.push({
            ...{ where: "gate", n: s.n, sure: true, back: null, got: null },
            made: true,
          });
          s.span = 3;
          // 앞의 방법들은 이 문서를 그대로 쓰므로 건너뛴다
          const rung = S_RUNGS.indexOf("reload");
          s.phase = { at: "recover", rung, reloaded: false };
          return true;
        }
        drops = dropped ? drops + 1 : 0;
        if (drops >= S_GATE_CLASH && direct !== null) {
          s.direct = "clash";
          this.note("direct-clash", { gates: drops });
          drops = 0;
        } else if (drops >= (late ? S_GATE_LATE_DROPS : S_GATE_CLASH)) {
          // 소리는 들리므로 기다리지 않는다. 다시 연 듣기만 못 듣는 것은 본 되풀이의 셈과 확인이 가른다
          if (s.direct === "clash") {
            s.direct = "on";
            this.note("direct-cleared", { gates: drops });
          }
          revived();
          s.silentRun = 0;
          s.otherRun = 0;
          s.phase = { at: "loop" };
          return true;
        }
        odd = isSound(direct) && !heard.some(Boolean) ? odd + 1 : 0;
        // 되살림을 다 하고 돌아온 자리에서는 되살림을 되풀이하지 않고, 소리가 돌아온 것을 안 때 곧바로 지켜보기로 간다
        if (after && odd > 0) {
          s.phase = { at: "dead", since: null, w: 0 };
          return true;
        }
        if (odd >= S_GATE_ODD) {
          const how = s.silentRun > 0 ? "silent" : "other";
          s.phase = { at: "confirm", where: "gate", how };
          return true;
        }
        const tries = s.options.src === "self" ? 1 : S_GATE_BEFORE_SELF;
        if (
          s.options.src !== "out" &&
          s.self === null &&
          k + 1 >= tries &&
          !heard.some(Boolean)
        ) {
          if (await this.selfTest()) {
            revived();
            return true;
          }
        }
        // direct=late 는 소리 재기로 여러 번 돌아올 수 있어 앞서 기다린 시간을 합쳐 견준다
        const already = late ? gateMs : 0;
        if (already + deps.wall() - from >= S_WAIT_MAX_MS) return false;
        this.to(step());
        await this.sleep(
          k < S_GATE_SLOW_AFTER ? S_GATE_GAP_MS : S_GATE_SLOW_GAP_MS,
        );
      }
    } finally {
      // 이 안에서 누름을 기다린 시간(needPress)도 이미 들어 있으므로 더하지 않고 다시 셈한다
      s.waitedMs = waitedMs + deps.wall() - from;
      if (late) s.gateMs = gateMs + deps.wall() - from;
    }
  }

  /** 소리 재기의 듣기 하나로, 직접 입력을 연 뒤로 결과가 끊겼는지를 센다(가려졌다 돌아와도 이어진다). */
  private lose(listen: SListen) {
    const got = hasResult(listen);
    if (!this.opened) this.hadResult ||= got;
    else if (got) this.hadResult = false;
    this.lost = this.opened && this.hadResult ? this.lost + 1 : 0;
  }

  /** 듣는 동안 쪽이 읽는 소리가 인식에 들리는가. 들리면 그것을 원천으로 쓰고 참. */
  private async selfTest(): Promise<boolean> {
    const { s } = this;
    this.to("self");
    s.src = "self";
    // 스스로 내는 소리도 기기 음성이다
    if (this.voiced) s.mixed = true;
    let heard = 0;
    try {
      for (let i = 1; i <= S_SELF_TRIES; i += 1) {
        await this.sleep(S_TRIAL_GAP_MS);
        const listen = await this.listen("self", i);
        if (listen.heard === "heard") heard += 1;
      }
      s.self = [heard, S_SELF_TRIES];
    } finally {
      // 끝까지 재지 못했거나 안 들리면 쓰지 않는다
      if (s.self === null || heard < S_SELF_NEED) s.src = "out";
    }
    const use = heard >= S_SELF_NEED;
    // 무음 상태인지 가를 직접 입력에도 들리는지 함께 남긴다
    const on = use ? rowOf(await this.direct("on")) : null;
    const off = use ? rowOf(await this.direct("off")) : null;
    this.send("self", { heard, tried: S_SELF_TRIES, use, on, off });
    if (use) s.phase = { at: "loop" };
    return use;
  }

  // ---- 본 되풀이 ----

  private async loop() {
    const { s } = this;
    s.span = null;
    const trip = s.trips.shift();
    if (trip !== undefined) {
      const { waitedMs } = s;
      s.phase = {
        ...{ at: "trip", ...trip, k: 1, reloaded: false },
        ...{ from: this.deps.wall(), waitedMs },
      };
      return;
    }
    const arm = s.options.arms[s.arm];
    if (arm === undefined) {
      s.arm = 0;
      return;
    }
    this.to("loop");
    const port = this.portOf(arm);
    if (port === null) {
      this.note("no-port", { arm });
      s.options.arms = s.options.arms.filter((a) => a !== arm);
      s.i = 0;
      return;
    }
    if (s.i === 0) await this.quiet();
    await this.sleep(s.i % 3 === 2 ? s.options.longMs : s.options.shortMs);
    let over = false;
    const wakeMs = isAiArm(arm) ? await this.wakeVoice() : null;
    if (isAiArm(arm) && wakeMs === null) return;
    if (port !== undefined) {
      over = (await this.portTurn(arm, port, arm, s.i + 1, wakeMs)).over;
    } else if (arm === "ma") {
      const { read, sound } = await this.playVoice(wakeMs);
      await this.sleep(this.deps.aiGapMs);
      await this.listen(arm, s.i + 1, { read, sound });
    } else {
      const read = arm === "no" ? null : await this.read();
      // 수업처럼 읽기를 비우고 곧바로 연다
      if (arm === "ga") this.deps.speech()?.cancel();
      await this.listen(arm, s.i + 1, { natural: arm === "ra", read });
    }
    s.i += 1;
    const lesson = arm === "na" || arm === "ba";
    const need = lesson ? S_SILENT_RUN_LESSON : S_SILENT_RUN;
    const silent = s.silentRun >= need;
    if (over || silent || s.otherRun >= S_OTHER_RUN) {
      const how = over ? "lesson" : silent ? "silent" : "other";
      s.phase = { at: "confirm", where: arm, how };
    } else if (s.i >= s.options.size) this.nextArm();
  }

  private nextArm() {
    const { s } = this;
    s.arm = (s.arm + 1) % Math.max(1, s.options.arms.length);
    s.i = 0;
    s.redo = false;
  }

  /** 무음 뒤: 같은 갈래를 처음부터 한 번 더 돌고, 그때도 무음이 됐으면 다음 갈래로 간다. */
  private backToLoop() {
    const { s } = this;
    if (s.redo) this.nextArm();
    else {
      s.i = 0;
      s.redo = true;
    }
    s.silentRun = 0;
    s.otherRun = 0;
  }

  /** 접점의 차례 하나. heard · got 은 그 차례의 마지막 듣기가 들렸는가 · 결과까지 왔는가다. */
  private async portTurn(
    arm: SArm,
    port: SPort,
    where: SWhere,
    i: number,
    wakeMs: number | null = null,
  ): Promise<{ over: boolean; heard: boolean; got: boolean }> {
    const { deps, s } = this;
    type Result = Parameters<Parameters<SPort["turn"]>[1]>[0];
    const result = await this.act<Result | null>((done) => {
      const cancel = port.turn(
        {
          text: SPEAK_SENTENCE,
          holdMs: s.options.holdMs,
          live: () => this.speakOver(),
        },
        (value) => {
          deps.cancelLater(cap);
          done(value);
        },
      );
      const cap = deps.later(() => {
        cancel();
        done(null);
      }, S_TURN_CAP_MS);
      return () => {
        deps.cancelLater(cap);
        cancel();
      };
    });
    this.hush();
    if (result === null) {
      this.note("turn-cap", { arm });
      port.dispose();
      this.ports.delete(arm);
      s.otherRun += 1;
      return { over: false, heard: false, got: false };
    }
    if (result.failed !== null || result.listens.length === 0) {
      this.note("turn-failed", { arm, code: result.failed });
      this.failedAt(where, result.failed);
      s.otherRun += 1;
    }
    this.failedAt("read", result.read.err);
    for (const [k, listen] of result.listens.entries()) {
      // 읽기가 끝난 때부터의 ms 와 낸 소리는 그 읽기 바로 뒤의 듣기에만 뜻이 있다
      const { read, sound } = result;
      if (k > 0) this.keep(where, i, listen, { ...read, endAt: null });
      else this.keep(where, i, listen, read, sound && { ...sound, wakeMs });
    }
    if (result.listens.some((l) => isDenied(l.error))) await this.needPress();
    const last = result.listens.at(-1);
    return {
      over: result.over,
      heard: last?.heard === "heard",
      got: last !== undefined && hasResult(last),
    };
  }

  /** 갈래의 접점(문서마다 하나 — 수업처럼 이어 쓴다). 못 만들면 null, 접점이 없는 갈래면 undefined. */
  private portOf(arm: SArm): SPort | null | undefined {
    if (!isPortArm(arm)) return undefined;
    const kept = this.ports.get(arm);
    if (kept !== undefined) return kept;
    const made = this.deps.port(arm);
    if (made !== null) this.ports.set(arm, made);
    return made;
  }

  /** 접점이 연 버림을 모두 닫는다(직접 여는 듣기 위에 겹치지 않게). */
  private async quiet() {
    for (const port of [...this.ports.values()]) {
      await this.act<void>((done) => {
        port.leave(done);
        return () => undefined;
      });
    }
  }

  // ---- 무음 상태 ----

  private async confirm(phase: Extract<SPhase, { at: "confirm" }>) {
    const { s } = this;
    this.to("check");
    this.flush();
    if (phase.seen === undefined) {
      const from =
        s.tail.findLastIndex((row) => row[S_HEARD_AT] === "heard") + 1;
      phase.seen = {
        n: s.n,
        before: s.tail.slice(Math.max(0, from - S_BEFORE), from),
        missed: s.tail.slice(from),
        doc: { ...this.deps.doc },
        now: this.audioAt(),
      };
    }
    const { n, before, missed, doc, now } = phase.seen;
    const { where, how } = phase;
    await this.quiet();
    // 소리 재기에서 난 무음은 그 사이에 이미 직접 입력을 열었다
    const opened = where === "gate" && doc.directs > 0;
    s.span = opened ? 3 : 1;
    // 직접 입력을 열면 그것이 상태를 바꿀 수 있으므로, 말소리의 쉬는 틈이 만든 거짓 무음은 그 전에 듣기로 가른다
    const holdMs = Math.max(s.options.holdMs, S_HOLD_MS);
    const listen = await this.listen("check", 1, { holdMs });
    const check = s.tail.at(-1);
    const alive = listen.heard === "heard";
    const got = hasResult(listen);
    s.found.push({
      ...{ where, n, sure: null },
      ...(alive ? { back: "check", got } : { back: null, got: null }),
      ...(opened ? { opened } : {}),
      ...(doc.directs === 0 ? { unopened: true as const } : {}),
    });
    // 무음이 난 당시의 상태만 싣는다. 직접 입력은 되살림의 same · new 뒤에 연다(줄 input)
    this.sendFit("state", before, (kept) => ({
      ...{ k: s.found.length, span: s.span, where, how, n, alive, got },
      ...{ direct: s.direct, base: s.base, doc, ...now },
      ...{ keys: S_LINE_KEYS, check, before: kept, missed },
    }));
    if (!alive) {
      s.phase = { at: "recover", rung: 0, reloaded: false };
      return;
    }
    s.silentRun = 0;
    s.otherRun = 0;
    s.phase = { at: "loop" };
    if (s.i >= s.options.size) this.nextArm();
  }

  /**
   * 직접 입력(켬 · 끔)에 소리가 들어오는가. 바깥 말소리의 쉬는 틈에 잰 것일 수 있어, 둘 다 조용하면 한 번 더 본다. 직접 입력을 끈 판이면 재지 않는다.
   * 한 번도 재지 못했으면 sure 는 모름(null)이다. rung 은 되살림의 direct 단에서 부른 것이고, direct=late 는 그때만 연다.
   */
  private async outside(rung = false) {
    const { direct } = this.s;
    if (direct !== "on" && !(rung && direct === "late")) return NOT_MEASURED;
    const open = (echo: DEcho) =>
      this.measured((on) => this.deps.direct(echo, on));
    const on = await open("on");
    const off = await open("off");
    const again = isSound(on) || isSound(off) ? null : await open("on");
    const all = [on, off, again];
    return {
      sure: all.some(isMeasured) ? all.some(isSound) : null,
      on: rowOf(on),
      off: rowOf(off),
      again: rowOf(again),
    };
  }

  private async recover(phase: Extract<SPhase, { at: "recover" }>) {
    const { s } = this;
    const opens = s.direct === "on" || s.direct === "late";
    for (; phase.rung < S_RUNGS.length; phase.rung += 1) {
      const rung = S_RUNGS[phase.rung];
      if (rung === undefined) break;
      this.rung = rung;
      this.to("recover");
      const heard: boolean[] = [];
      const got: boolean[] = [];
      let did = true;
      let release: (() => void) | null = null;
      let level: Level = null;
      let { span } = s;
      const same = rung === "same" ? this.sameWay() : null;
      const via: SVia = same?.via ?? "new";
      try {
        if (rung === "direct") {
          // 여기서 처음으로 직접 입력을 연다(이 무음의 상태 둘)
          const outside = await this.outside(true);
          const { on, off, again } = outside;
          level = on;
          did = [on, off, again].some((m) => m?.level != null);
          const last = s.found.at(-1);
          if (last !== undefined) last.sure = outside.sure;
          if (opens) {
            this.send("input", {
              // 마이크를 받지 못했으면 연 것이 아니라 상태 하나 그대로다
              ...{ k: s.found.length, span: s.span === 1 ? 1 : 2 },
              ...{ ...outside, base: s.base },
              ...{ during: this.during, after: this.audioAt() },
            });
          }
          if (s.direct === "late" && isQuiet(outside)) {
            this.quietOutside();
            return;
          }
        } else if (rung === "hold" && !opens) {
          did = false;
        } else if (rung === "hold") {
          const held = await this.act<SHeld | null>((done) =>
            this.deps.hold(done),
          );
          did = held !== null;
          if (held !== null) {
            release = held.release;
            this.held.add(release);
            const { doc } = this.deps;
            const directs = doc.directs + 1;
            level = rowOf(await this.measured((on) => held.level(on)));
            doc.directs = directs;
            // 재기는 끝났지만 마이크는 아직 열려 있다
            if (s.span !== null) s.span = 2;
          }
        } else if (rung === "audio") {
          // AI 음성 판의 소리 출력은 수업처럼 판이 끝날 때까지 닫지 않는다
          did = this.voiced
            ? false
            : await this.act((done) => this.deps.renewAudio(done));
        } else if (rung === "rest45" || rung === "rest90") {
          await this.sleep(S_REST_MS[rung]);
        } else if (rung === "reload" && !phase.reloaded) {
          did = await this.reload(phase);
        }
        // 못 한 방법은 재지 않는다. 오디오 맥락은 새것이 돌지 않아도 닫기는 했으므로 잰다
        const tries = did || (rung === "audio" && !this.voiced) ? S_TRIALS : 0;
        for (let i = 1; i <= tries; i += 1) {
          await this.sleep(S_TRIAL_GAP_MS);
          if (same?.via === "port") {
            const port = this.portOf(same.arm);
            const turn = port
              ? await this.portTurn(same.arm, port, `r-${rung}`, i)
              : null;
            heard.push(turn?.heard === true);
            got.push(turn?.got === true);
            continue;
          }
          const natural = rung === "natural";
          const spoken = !natural
            ? {}
            : this.voicedOnly
              ? await this.playVoice(null)
              : { read: await this.read() };
          const listen = await this.listen(`r-${rung}`, i, {
            natural,
            ...spoken,
            ...(same?.via === "rec" ? { rec: same.rec } : {}),
          });
          heard.push(listen.heard === "heard");
          got.push(hasResult(listen));
        }
        // 접점이 다시 연 버림 위에 다음 방법의 듣기가 겹치지 않게 한다
        if (via === "port") await this.quiet();
      } finally {
        if (release !== null) {
          release();
          this.held.delete(release);
        }
        span = s.span;
        if (span === 2) s.span = 3;
      }
      // 끝에 들렸어야 산 것이다(한 번 들리고 도로 무음이 되기도 한다)
      const alive = heard.at(-1) === true;
      const [tried, lived, empty = 0] = s.rungs[rung] ?? [0, 0];
      const noResult = empty + (did && alive && !got.some(Boolean) ? 1 : 0);
      // 직접 입력이 만든 무음이 새로 불러와 풀린 것은 되살리는 방법의 셈에 넣지 않는다
      if (!(alive && s.found.at(-1)?.made)) {
        // 해 보지 못한 방법에서 들렸으면 그 방법이 살린 것이 아니다
        const counts = [
          tried + (did ? 1 : 0),
          lived + (did && alive ? 1 : 0),
        ] as const;
        s.rungs[rung] = noResult > 0 ? [...counts, noResult] : [...counts];
      }
      this.flush();
      this.send("rung", {
        ...{ k: s.found.length, span, rung, did, via, heard, got, alive },
        level,
        ...(rung === "hold" && did ? { during: this.during } : {}),
      });
      if (!alive) continue;
      this.revived(did ? rung : "unknown", got.some(Boolean));
      s.phase = { at: "loop" };
      this.rung = null;
      this.backToLoop();
      return;
    }
    this.rung = null;
    this.backToLoop();
    s.phase = { at: "dead", since: null, w: 0 };
  }

  /** 직접 입력에도 소리가 없었다(direct=late): 무음으로 세지 않고, 거짓 무음처럼 같은 묶음을 잇되 소리 재기부터 다시 한다. */
  private quietOutside() {
    const { s } = this;
    const last = s.found.at(-1);
    if (last !== undefined) last.quiet = true;
    // 소리가 없는 채 해 본 앞의 두 방법은 되살리는 방법의 셈에서 뺀다(rung 줄은 남는다)
    for (const rung of ["same", "new"] as const) {
      const [tried = 0, ...rest] = s.rungs[rung] ?? [];
      if (tried > 1) s.rungs[rung] = [tried - 1, ...rest] as [number, number];
      else delete s.rungs[rung];
    }
    this.rung = null;
    s.span = null;
    s.silentRun = 0;
    s.otherRun = 0;
    if (s.i >= s.options.size) this.nextArm();
    // 시간이 이미 다 됐으면 소리를 기다리지 않고 끝낸다
    const over = this.ranMs() >= s.options.minutes * S_MINUTE_MS;
    s.phase = over ? { at: "loop" } : { at: "gate", after: false };
  }

  /** 무음이 된 그 길: 접점 갈래면 그 접점, 직접 연 갈래면 그 객체. 둘 다 없으면 새 객체다. */
  private sameWay():
    | { via: "port"; arm: SPortArm }
    | { via: "rec"; rec: RoundRecognition }
    | { via: "new" } {
    const where = this.s.found.at(-1)?.where;
    if (isPortArm(where)) {
      return this.ports.has(where)
        ? { via: "port", arm: where }
        : { via: "new" };
    }
    return this.lastRec === null
      ? { via: "new" }
      : { via: "rec", rec: this.lastRec };
  }

  /**
   * 되살림이 모두 실패한 뒤. 직접 입력에는 소리가 있으면 남은 시간 동안 이따금 들어 보며 저절로 살아나는지 적고, 끝내 안 살아나면 dead 로 끝낸다.
   * 직접 입력에도 소리가 없으면 소리 재기로 돌아간다(시간이 이미 다 됐으면 끝낸다).
   */
  private async dead(
    phase: Extract<SPhase, { at: "dead" }>,
  ): Promise<SEnd | null> {
    const { s, deps } = this;
    const k = s.found.length;
    const leftMs = () => s.options.minutes * S_MINUTE_MS - this.ranMs();
    const noSound = (): SEnd | null => {
      if (leftMs() <= 0) return "no-sound";
      s.phase = { at: "gate", after: true };
      return null;
    };
    if (phase.since === null) {
      this.to("check");
      const outside = await this.outside();
      this.send("dead", {
        ...{ k, span: s.span, ...outside, direct: s.direct, base: s.base },
      });
      if (isQuiet(outside)) return noSound();
      phase.since = deps.wall();
    }
    const { since } = phase;
    this.to("dead");
    while (leftMs() > 0) {
      await this.sleep(Math.min(S_WATCH_MS, leftMs()));
      const after = Math.round((deps.wall() - since) / 1_000);
      const heard: boolean[] = [];
      const got: boolean[] = [];
      // 들렸으면 한 번 더 듣는다(한 번 들리고 도로 무음이 되기도 한다)
      do {
        if (heard.length > 0) await this.sleep(S_TRIAL_GAP_MS);
        const listen = await this.listen("watch", heard.length + 1);
        heard.push(listen.heard === "heard");
        got.push(hasResult(listen));
      } while (heard.at(-1) === true && heard.length < S_TRIALS);
      const alive = heard.length === S_TRIALS && heard.at(-1) === true;
      const outside = heard[0] === true ? NOT_MEASURED : await this.outside();
      phase.w += 1;
      this.flush();
      this.send("watch", {
        ...{ k, w: phase.w, after, heard, got, alive, ...outside },
        ...{ direct: s.direct, span: s.span },
      });
      if (alive) {
        this.revived("watch", got.some(Boolean));
        s.phase = { at: "loop" };
        return null;
      }
      if (isQuiet(outside)) return noSound();
    }
    return "dead";
  }

  /** 상태를 저장하고 쪽을 새로 불러온다. 일어나지 않으면 거짓(일어나면 이 문서는 여기서 끝난다). */
  private async reload(
    phase: Extract<SPhase, { at: "recover" }>,
  ): Promise<boolean> {
    this.s.reloads += 1;
    await this.depart(phase, "reload");
    this.s.reloads -= 1;
    return false;
  }

  /** 상태를 저장하고 쪽을 떠난다. 돌아왔다면 떠나지 못한 것이다(떠나면 이 러너는 여기서 끝난다). */
  private async depart(phase: { reloaded: boolean }, how: "reload" | "hop") {
    this.flush();
    await this.quiet();
    this.release(true);
    phase.reloaded = true;
    this.reloading = true;
    this.hopping = how === "hop";
    if (this.deps[how](JSON.stringify(this.s))) {
      await this.sleep(S_RELOAD_WAIT_MS);
    }
    this.reloading = false;
    this.hopping = false;
    this.deps.forget();
    phase.reloaded = false;
  }

  // ---- 첫 듣기의 되풀이 · 끝에 한 번 재기 ----

  /** 쪽을 새로 불러오거나 다른 화면에 갔다 온 뒤의 첫 듣기 하나. 직접 입력을 열지 않는다. */
  private async trip(phase: Extract<SPhase, { at: "trip" }>) {
    const { s, deps } = this;
    const { kind, k, of } = phase;
    this.to("trip");
    const leave = () => {
      s.waitedMs = phase.waitedMs + deps.wall() - phase.from;
      s.silentRun = 0;
      s.otherRun = 0;
      s.phase = { at: "loop" };
    };
    const quit = (why: STripOff["why"], done: number) => {
      this.note("trip-off", { kind, k, why });
      s.tripsOff.push({ kind, done, of, why });
      leave();
    };
    if (!phase.reloaded) {
      await this.depart(phase, kind === "fresh" ? "reload" : "hop");
      quit("not-moved", k - 1);
      return;
    }
    let listen = await this.listenOnce(kind, k);
    const press = isDenied(listen.error);
    if (press) {
      this.note("press-needed", { why: "mic", kind, k });
      if (await this.askPress(S_TRIP_PRESS_MS)) {
        listen = await this.listenOnce(kind, k);
      }
    }
    const { startMs, asMs, heard } = listen;
    this.first(kind, listen);
    this.flush();
    this.send("first", {
      ...{ kind, k, of, start: startMs, as: asMs, heard },
      ...{ got: hasResult(listen), press },
      // 허용 창이 떴는지는 알 수 없어, 시작 알림이 늦거나 없던 것으로 어림한다
      asked: !press && (startMs ?? asMs ?? S_ASKED_MS) >= S_ASKED_MS,
    });
    // 시작 알림이 끝내 없으면 허용 창에 답할 사람이 없는 것일 수 있다. 쪽을 또 떠나도 같으므로 본 되풀이로 간다
    if (isDenied(listen.error) || (startMs ?? asMs) === null) {
      quit(press ? "press" : "no-start", k);
    } else if (k < of) {
      s.silentRun = 0;
      s.otherRun = 0;
      s.phase = { ...phase, k: k + 1, reloaded: false };
    } else leave();
  }

  /** 듣기 → 직접 입력 → 듣기 한 묶음. */
  private async last() {
    const { s } = this;
    this.to("last");
    await this.quiet();
    const first = await this.listenOnce("last", 1);
    const direct = rowOf(
      await this.measured((on) => this.deps.direct("on", on)),
    );
    const second = await this.listenOnce("last", 2);
    const both = [first, second];
    s.last = {
      heard: both.map((l) => l.heard === "heard"),
      got: both.map(hasResult),
      direct,
    };
    this.flush();
    this.send("last", s.last);
  }

  // ---- AI 음성 ----

  /**
   * 소리 출력이 깨어 있게 한다. 걸린 ms 를 돌려준다. 깨지 않으면 누름을 청하고, 그동안 스스로 돌아오는지도 본다(상태 바뀜 알림과 30초마다, 상한이 된 때).
   * 상한까지 깨지 않으면 AI 음성 갈래만 빼고 null 이다(나머지는 이어 간다).
   */
  private async wakeVoice(): Promise<number | null> {
    const { s, deps } = this;
    const { ai } = deps;
    const rest = s.options.arms.filter((arm) => !isAiArm(arm));
    const cap = rest.length > 0 ? S_VOICE_PRESS_MS : S_WAIT_MAX_MS;
    const from = deps.now();
    /** 처음으로 깨지 않은 것을 안 때 · 그 뒤로 눌렀는가. */
    let asleepAt: number | null = null;
    let pressed = false;
    for (;;) {
      const [awake, ms] = await this.act<[boolean, number]>((done) =>
        ai.ready((...got) => done(got)),
      );
      if (awake && asleepAt === null) return ms;
      const took = Math.round(deps.now() - from);
      if (awake) {
        this.note("voice-awake", { state: ai.state(), ms: took, pressed });
        return took;
      }
      if (asleepAt === null) {
        asleepAt = deps.now();
        this.note("voice-asleep", { state: ai.state(), ms, pressed });
      }
      const left = asleepAt + cap - deps.now();
      // 소리 출력을 만들 수도 없는 브라우저면 눌러도 같다
      if (left > 0 && ai.state() !== null) {
        const wait = Math.min(left, S_PRESS_RETRY_MS);
        const back = (go: () => void) =>
          ai.watch((state) => {
            if (state === "running") go();
          });
        pressed = (await this.askPress(wait, back)) || pressed;
        continue;
      }
      const off = s.options.arms.filter(isAiArm);
      this.note("voice-off", { arms: off });
      const before = s.options.arms.slice(0, s.arm);
      s.arm = before.filter((arm) => !isAiArm(arm)).length;
      s.options.arms = rest;
      s.voiceOff = true;
      s.i = 0;
      s.redo = false;
      return null;
    }
  }

  private async playVoice(
    wakeMs: number | null,
  ): Promise<{ read: SRead; sound: SSound }> {
    const { ai } = this.deps;
    const played = await this.act<SPlayed>((done) => ai.play({ done }));
    const ok = played.how === "ended" || played.how === "no-end";
    const err = played.how === "ended" ? null : played.how;
    this.failedAt("read", err);
    const sw = switchWhyOf(played.how);
    return {
      read: { ok, err, endAt: played.endAt },
      sound: { ...played, ...{ wakeMs, inside: false, open: null, sw } },
    };
  }

  // ---- 듣기 · 읽기 · 직접 입력 하나 ----

  /** 듣기 하나. 마이크가 거절되면 누름을 청하고 다시 연다. */
  private async listen(
    where: SWhere,
    i: number,
    how: SHow = {},
  ): Promise<SListen> {
    for (;;) {
      const listen = await this.listenOnce(where, i, how);
      if (!isDenied(listen.error)) return listen;
      await this.needPress();
    }
  }

  private async listenOnce(
    where: SWhere,
    i: number,
    {
      natural = false,
      read = null,
      sound = null,
      rec: given,
      holdMs = this.s.options.holdMs,
    }: SHow = {},
  ): Promise<SListen> {
    const rec = given ?? this.deps.createRecognition();
    if (rec === null) throw new Error("no-recognition");
    if (isArm(where) || where === "gate") this.lastRec = rec;
    const startWaitMs = this.firstListen
      ? this.resumed
        ? S_RESUMED_START_WAIT_MS
        : S_FIRST_START_WAIT_MS
      : S_START_WAIT_MS;
    this.firstListen = false;
    const open = this.deps.output();
    const listen = await this.act<SListen>((done) =>
      openListen(
        {
          rec,
          natural,
          holdMs,
          startWaitMs,
          live: () => this.speakOver(),
        },
        this.deps,
        done,
      ),
    );
    this.hush();
    this.keep(where, i, listen, read, sound && { ...sound, open });
    return listen;
  }

  private async read(): Promise<SRead> {
    const speech = this.speech();
    if (speech === null || this.readBlocked) {
      const err = speech === null ? "unsupported" : "skipped";
      return { ok: false, err, endAt: null };
    }
    speech.cancel();
    /** 끝난 까닭(끝 알림까지 왔으면 null). no-start 는 시작 알림이, no-end 는 끝 알림이 상한까지 오지 않은 것이다. */
    const err = await this.act<string | null>((done) => {
      let started = false;
      const end = (value: string | null) => {
        this.deps.cancelLater(id);
        done(value);
      };
      const id = this.deps.later(() => {
        speech.cancel();
        done(started ? "no-end" : "no-start");
      }, S_READ_WAIT_MS);
      speech.speak(
        { text: SPEAK_SENTENCE, rate: this.deps.rate },
        {
          start: () => {
            started = true;
          },
          end: () => end(null),
          error: end,
        },
      );
      return () => {
        this.deps.cancelLater(id);
        speech.cancel();
      };
    });
    const endAt = this.deps.now();
    this.failedAt("read", err);
    const blocked = err === "no-start" || isDenied(err);
    this.readMiss = blocked ? this.readMiss + 1 : 0;
    if (this.readMiss >= S_READ_MISS) {
      this.readBlocked = true;
      this.note("press-needed", { why: "read" });
    }
    return { ok: err === null, err, endAt };
  }

  /** 직접 입력 한 번. 끈 판이거나 무음 뒤에만 여는 판이면 열지 않고 null 이다. */
  private async direct(echo: DEcho): Promise<DMeasure | null> {
    if (this.s.direct !== "on") return null;
    return this.measured((on) => this.deps.direct(echo, on));
  }
  private async measured(
    open: (on: DMeterEvents) => () => void,
  ): Promise<DMeasure> {
    const { s, deps } = this;
    const { span } = s;
    let live = false;
    let measure: DMeasure | null = null;
    this.during = null;
    if (span !== null) s.span = 2;
    try {
      measure = await this.act<DMeasure>((done) =>
        open({
          live: () => {
            live = true;
            this.during = this.audioAt();
            this.speakOver();
          },
          done: (measure) => {
            this.hush();
            done(measure);
          },
        }),
      );
    } finally {
      // 마이크를 받지 못했으면 연 것이 아니다. 재다가 끊겼으면 연 것으로 본다
      const opened = live || measure?.readyState != null;
      if (opened) deps.doc.directs += 1;
      if (span !== null) s.span = opened ? 3 : span;
    }
    this.failedAt("direct", measure.error);
    if (measure.peak !== null) this.opened = true;
    if (measure.peak !== null && !this.listed) {
      this.listed = true;
      this.devices("direct");
    }
    return measure;
  }

  /** 원천이 스스로 내는 소리일 때만: 듣는 동안 읽는다. */
  private speakOver() {
    if (this.s.src !== "self") return;
    this.speech()?.speak(
      { text: W_ROUND_SENTENCE, rate: this.deps.rate },
      {
        start: () => undefined,
        end: () => undefined,
        error: () => undefined,
      },
    );
  }
  private hush() {
    if (this.s.src === "self") this.speech()?.cancel();
  }

  /** 마이크가 거절됐다. 누르거나 30초가 지나면 다시 해 본다. 상한까지 안 되면 끝낸다. */
  private async needPress() {
    const from = this.deps.wall();
    if (this.deniedSince === null) {
      this.deniedSince = from;
      this.note("press-needed", { why: "mic" });
    }
    if (from - this.deniedSince >= S_WAIT_MAX_MS) throw new SHalt("no-mic");
    await this.askPress(S_PRESS_RETRY_MS);
  }

  /** 누름을 청하고 상한까지 기다린다. 눌렀으면 참. watch 가 알리면 누름 없이도 그만 기다린다(거짓). */
  private async askPress(
    capMs: number,
    watch: (go: () => void) => () => void = () => () => undefined,
  ): Promise<boolean> {
    const { s, deps } = this;
    const from = deps.wall();
    const step = this.step;
    this.to("press");
    let pressed: boolean;
    try {
      pressed = await this.act<boolean>((done) => {
        const clear = () => {
          deps.cancelLater(id);
          off();
        };
        const end = (byHand: boolean) => {
          clear();
          done(byHand);
        };
        const id = deps.later(() => end(false), capMs);
        const off = watch(() => end(false));
        this.onPress = () => end(true);
        return clear;
      });
    } finally {
      this.onPress = null;
      s.waitedMs += deps.wall() - from;
    }
    this.to(step);
    return pressed;
  }

  // ---- 줄 · 로그 · 화면 ----

  private ranMs() {
    return this.deps.wall() - this.s.startedAt - this.s.waitedMs;
  }

  private keep(
    where: SWhere,
    i: number,
    listen: SListen,
    read: SRead | null,
    sound: SSound | null = null,
  ) {
    const { s, deps } = this;
    deps.doc.sessions += 1 + listen.pre.length;
    const { sess, out } = this.audioAt();
    const since = (at: number) => Math.round(at - listen.startAt);
    const changes = this.changes.slice(-S_CHANGES_MAX);
    this.changes = [];
    s.n += 1;
    this.failedAt(where, listen.error);
    const marked = this.shown !== null && this.shown < S_SHOWN_MARKS;
    if (marked) this.shown = (this.shown ?? 0) + 1;
    const back = marked && this.shown === 1 ? this.awaySec : null;
    // 들린 확인 듣기는 무음이 아니었다
    const span = where === "check" && listen.heard === "heard" ? null : s.span;
    const readEnd = read?.endAt ?? null;
    const gap =
      this.lastEndAt === null
        ? null
        : Math.round(listen.startAt - this.lastEndAt);
    this.lastEndAt = listen.endAt;
    const row: SRow = [
      s.n,
      where,
      i,
      Math.round((this.deps.wall() - s.startedAt) / 1_000),
      gap,
      read?.ok ?? null,
      s.src,
      listen.asMs,
      listen.soundMs,
      listen.speechMs,
      listen.resultMs,
      listen.len,
      listen.error,
      listen.by,
      listen.openMs,
      listen.durMs,
      listen.heard,
      listen.pre,
      listen.startMs,
      read?.err ?? null,
      readEnd === null ? null : Math.round(listen.startAt - readEnd),
      marked ? this.shown : null,
      deps.doc.sessions,
      span,
      sess,
      out,
      back,
      changes.length > 0
        ? changes.map((c): SChange => [since(c.at), c.state])
        : null,
      sound && {
        say: sound.startAt === null ? null : since(sound.startAt),
        said: since(sound.endAt),
        ...{ how: sound.how, flow: sound.flowMs, wake: sound.wakeMs },
        ...{ in: sound.inside, at: [sound.from, sound.open, out] },
        ...(sound.sw === null ? {} : { sw: sound.sw }),
      },
    ];
    s.tail = [...s.tail, row].slice(-S_TAIL_MAX);
    if (!isDenied(listen.error)) this.deniedSince = null;
    if (listen.heard === "heard") {
      s.silentRun = 0;
      s.otherRun = 0;
    } else if (listen.heard === "silent") {
      s.silentRun += 1;
      s.otherRun = 0;
    } else s.otherRun += 1;
    if (isArm(where)) {
      const counts = read?.ok === false ? s.unread : s.arms;
      counts[where] = countedWith(counts[where], listen);
      // 읽기나 소리가 끝까지 난 바로 뒤의 듣기
      if (read?.ok && readEnd !== null) {
        this.first(isAiArm(where) ? "ai" : "tts", listen);
      }
    }
    if (back !== null) {
      s.backs.push(back);
      this.first("back", listen);
    }
    this.lines.push(row);
    if (marked || this.lines.length >= S_LINES_PER_BODY) this.flush();
    this.render();
  }

  private first(kind: SFirst, listen: SListen) {
    const { firsts } = this.s;
    firsts[kind] = countedWith(firsts[kind], listen);
  }

  private flush() {
    const lines = this.lines;
    this.lines = [];
    this.sendLines(lines);
  }
  /** 상한을 넘으면 반으로 나눠 보낸다. */
  private sendLines(lines: SRow[]) {
    if (lines.length === 0) return;
    const more = { keys: S_LINE_KEYS, lines };
    if (lines.length > 1 && !fitsLogBody(this.bodyOf("lines", more))) {
      const half = Math.ceil(lines.length / 2);
      this.sendLines(lines.slice(0, half));
      this.sendLines(lines.slice(half));
      return;
    }
    this.send("lines", more);
  }

  /** 앞 듣기 줄(before)을 오래된 것부터 덜어 상한 안으로 보낸다. */
  private sendFit(
    part: string,
    before: SRow[],
    more: (before: SRow[]) => Record<string, unknown>,
  ) {
    let kept = before;
    while (kept.length > 0 && !fitsLogBody(this.bodyOf(part, more(kept)))) {
      kept = kept.slice(1);
    }
    this.send(part, more(kept));
  }

  private note(note: string, more: Record<string, unknown> = {}) {
    this.send("note", { note, ...more });
  }

  /** 줄을 보내도 되는가. 스스로 새로 불러오는 동안에는 저장한 줄 번호와 겹치므로 보내지 않는다. */
  private running() {
    return this.started && !this.finished && !this.reloading;
  }

  /** 쪽 사건 하나를 그 자리에서 보낸다. 끝난 뒤에는 떠났던 쪽이 되살아난 것만 남긴다. */
  private page(
    event: "hidden" | "visible" | "pagehide" | "pageshow",
    more: { persisted?: boolean } = {},
  ) {
    const revived = event === "pageshow" && more.persisted === true;
    if (!this.running() && !(this.finished && revived)) return;
    const now = this.deps.wall();
    const leaving = event === "hidden" || event === "pagehide";
    if (leaving && !this.away) this.awayAt = now;
    this.away = leaving;
    const since = leaving ? null : this.awayAt;
    const away = since === null ? null : Math.round((now - since) / 1_000);
    if (event === "visible") this.awaySec = away;
    this.send("page", {
      ...{ event, ...more, away },
      session: this.deps.audioSession(),
      out: this.deps.output(),
    });
  }

  private devices(why: "begin" | "direct" | "change") {
    if (!this.running()) return;
    void this.deps.devices().then((found) => {
      if (this.running()) this.send("devices", { why, ...found });
    });
  }

  private failedAt(where: SError["where"], code: string | null) {
    if (code === null) return;
    const { s, deps } = this;
    const t = Math.round((deps.wall() - s.startedAt) / 1_000);
    s.lastError = { code, where, t };
  }

  private bodyOf(part: string, more: Record<string, unknown>) {
    const { s, deps } = this;
    return JSON.stringify({
      kind: "roundS",
      part,
      run: s.run,
      seq: s.seq,
      t: Math.round((deps.wall() - s.startedAt) / 1_000),
      ...more,
      failed: s.failed,
    });
  }
  private send(part: string, more: Record<string, unknown>) {
    const { s } = this;
    s.seq += 1;
    this.deps.send(this.bodyOf(part, more), (ok) => {
      if (ok) return;
      s.failed += 1;
      if (this.finished) this.render();
    });
  }

  private to(step: SView["step"]) {
    this.step = step;
    this.render();
  }
  private render() {
    const { s } = this;
    const counted = [...Object.values(s.arms), ...Object.values(s.unread)];
    const { lastError, phase } = s;
    this.onView({
      step: this.step,
      arm: s.options.arms[s.arm] ?? null,
      rung: this.rung,
      trip:
        phase.at === "trip"
          ? { kind: phase.kind, k: phase.k, of: phase.of }
          : null,
      listens: s.n,
      missed: counted.reduce((sum, [, silent]) => sum + silent, 0),
      empty: counted.reduce((sum, [, , , empty]) => sum + empty, 0),
      states: this.silences().length,
      minutes: Math.floor(this.ranMs() / S_MINUTE_MS),
      total: s.options.minutes,
      selfOff: s.self !== null && s.self[0] < S_SELF_NEED,
      outside:
        phase.at !== "gate"
          ? null
          : this.fades >= S_GATE_FADES
            ? "unsteady"
            : s.found.at(-1)?.quiet
              ? "quiet"
              : null,
      askMic: this.askMic,
      micRefused: this.micRefused,
      readBlocked: this.readBlocked,
      lastError: lastError && {
        code: lastError.code,
        at: s.startedAt + lastError.t * 1_000,
      },
      failed: s.failed,
      summary: this.summary,
    });
  }
}

/** 듣기 하나를 여는 꼴. sound 는 그 앞에 낸 AI 음성이다. */
type SHow = {
  natural?: boolean;
  read?: SRead | null;
  sound?: SSound | null;
  rec?: RoundRecognition;
  holdMs?: number;
};
const isArm = (where: SWhere): where is SArm =>
  (S_ALL_ARMS as readonly string[]).includes(where);
const hasResult = (listen: SListen) => listen.resultMs !== null;
function countedWith(
  [tried, silent, other, empty]: SCounts = [0, 0, 0, 0],
  listen: SListen,
): SCounts {
  const noResult = listen.heard === "heard" && !hasResult(listen);
  return [
    tried + 1,
    silent + (listen.heard === "silent" ? 1 : 0),
    other + (listen.heard === "other" ? 1 : 0),
    empty + (noResult ? 1 : 0),
  ];
}
/** 다시 들린 무음을 방법마다 센다. */
function heardAgainOf(found: SFound[]): SHeardAgain {
  const counts: SHeardAgain = {};
  for (const { back, got } of found) {
    if (back === null || back === "check") continue;
    const [count, empty] = counts[back] ?? [0, 0];
    counts[back] = [count + 1, empty + (got === false ? 1 : 0)];
  }
  return counts;
}
/** 얼마나 들었는가: 2 결과까지 옴 · 1 소리 알림만 · 0 못 들음. */
const rankOf = (listen: SListen) =>
  hasResult(listen) ? 2 : listen.heard === "heard" ? 1 : 0;
const isMeasured = (m: DMeasure | null) => m !== null && m.peak !== null;
const isSound = (m: DMeasure | null) =>
  m !== null && m.peak !== null && dLevelOf(m.peak) === "sound";
/** 직접 입력을 재지 않았다(인식이 들었거나, 직접 입력을 끈 판이다). */
const NOT_MEASURED = { sure: null, on: null, off: null, again: null };
type Level = ReturnType<typeof levelRow> | null;
/** 직접 입력을 쟀는데 소리가 없었는가. 하나도 재지 못했으면 모르는 것이므로 거짓이다. */
const isQuiet = (outside: {
  sure: boolean | null;
  on: Level;
  off: Level;
  again: Level;
}) =>
  outside.sure === false &&
  [outside.on, outside.off, outside.again].some((m) => m?.level != null);

/** 직접 입력 한 번의 로그 칸(크기 숫자 · 상태 · 마이크의 갈래만). */
function levelRow(m: DMeasure) {
  return {
    level: m.peak === null ? null : dLevelOf(m.peak),
    peak: m.peak,
    avg: m.avg,
    applied: m.applied,
    muted: m.muted,
    track: m.readyState,
    ctx: m.ctx,
    device: m.device ?? null,
    error: m.error,
  };
}
const rowOf = (m: DMeasure | null) => (m === null ? null : levelRow(m));
