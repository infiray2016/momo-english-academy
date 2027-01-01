"use client";

// 마이크 점검 쪽 본체(브리프 task-mic-probe 2026-11-06). iPad Safari 27 에서 회화 듣기가 '시작 알림 0.2초 안 + 소리 없음'으로 실패하는
// 꼴(분석 task-ipad-listen-analysis-report · 조사 docs/research/2026-11-06-iPad-사파리-음성-인식-no-speech-조사)의 회복 전략을
// 요청자 iPad 한 번(15분 안)으로 잰다. 앱 음성 접점(src/lib/speech)과 독립으로 webkitSpeechRecognition 을 직접 쓴다.
// fix 1(검토 I-3): D 는 읽기 끝 알림 안 자동 시작(누름 밖), F 는 읽기 끝 뒤 누름, G 는 읽는 중 누름(cancel 뒤 start).
// fix 2(요청자 측정 둘 뒤 · 분석 task-mic-probe-analysis-report P1~P6 · 조사 '추가 조사'): H 무음 읽기 뒤 누름, I 앱 첫 차례 재현,
// K 무음 WebAudio 켜 둔 채, L audioSession.type 넷, M 새 탭 첫 듣기. 기기 · 마이크 권한 · 탭 표지 · 지금 한 일 · 앞 세션 칸.
// fix 3(분석 10절 — 앞 듣기 뒤 40초 넘게 쉬면 성공): 쉼 타이머 · 쉼 45 · 90초 값, S 한 세션 계속 듣기, S2 세션 중 읽기, T abort 로 끝낸 뒤 A.
// fix 4: '자동 측정 시작' 한 번이면 쪽이 타이머로 순서를 돌리고(autoPlanOf), 듣기 기록마다 · 자동 끝에 요약을 dev 로그 끝점
// (/api/dev/mic-probe-log — 서버 console 만, 들은 글은 길이만)으로 보낸다. I 는 앱처럼 문장마다 0.8 빠르기 · 사이 700ms 로 읽는다(검토 M-a).
// fix 5(분석 10.16 — iOS 는 누름 안에서 한 번도 읽지 않은 쪽의 speak() 를 사건 없이 버린다): S · S2 누름 안에서 무음 읽기를 먼저 하고,
// S 세션 중에는 '세션 중 읽기' 단추로 누름 안에서 읽으며, speak() 직전마다 'speak-call'(speaking · pending)을 남긴다.
// fix 6(분석 10.17): 무음 읽기는 '읽기 제약 풀기' 단추로 빼고(S · S2 는 start 만 — 캡처 시작과 겹침 제거), '세션 중 읽기'는 줄을 비운 뒤 읽으며,
// W3 · W10 · W25 는 누름 안에서 버림 세션을 열고 n초 뒤 stop → 1초 뒤 진짜 세션(누름 밖 타이머), WebAudio 소리 1초 단추를 둔다.
// fix 7(분석 10.18.3): '자동 W 라운드' 단추 하나로 차례 0~8 을 스스로 돈다(러너는 React 밖 w-round.ts). 라운드가 도는 동안 화면에는
// 큰 글씨 '지금 apple 이라고 말해요' · '이제 banana 라고 말해요' · '기다려요' · '준비 중 · 남은 초'만 보이고, 끝에 '끝났어요 · 진짜 살아남 n/m'.
// fix 8(분석 10.19.5): '자동 W 라운드 2' 단추(맨 위)로 차례 0~13 을 스스로 돈다(러너는 w-round2.ts). 누름 안에서 무음 읽기와 함께
// 띵용 AudioContext 를 만들어 resume 하고, 라운드가 끝나면 닫는다. 화면 글은 '쉬는 중 · 남은 초' 와 끝의 '끝났어요' + 갈래별 줄.
// A 라운드(브리프 task-probe 2026-11-10): '자동 A 라운드(받아 온 소리)' 단추(맨 위)로 소리 내는 길 셋(Web Audio → 오디오 요소 → 지금 읽기)을
// 스스로 돈다(러너는 a-round.ts, 두 재생 길은 a-sound.ts). 누름 안에서는 AudioContext 만 열고, 앞 두 길이 도는 동안 speechSynthesis 를
// 부르지 않는다. 이 쪽에서 speechSynthesis 를 부른 수(synthCalls)를 세어 이미 불렀으면 새로 고침을 안내한다.
// V 라운드(브리프 2026-12-23 통화 음량): '소리 크기 점검 시작(V 라운드)' 단추(맨 위). 러너는 v-round.ts, 화면은 v-section.tsx 이고, 여기서는
// 브라우저 몫(AudioContext · 인식 · audioSession)을 잇고 쪽을 새로 불러온 뒤 주소 끝(#v6-회차)으로 V6 을 잇는다.
// 단추 한 번 = 듣기 한 번 = 표 한 줄. 기록은 localStorage 에만 두어 새로 고침 · 새 탭 · 사파리 종료를 넘어 잇고, 탭끼리는 저장소 알림으로 맞춘다.
// D 라운드(브리프 2026-12-23 밤 수업 마이크): '직접 입력 점검'(맨 위). 러너 · 판정은 d-round.ts, 화면과 마이크 잇기는 d-section.tsx 다. 마이크를
// 직접 여는(getUserMedia) 라운드이고(S 도 같은 재기를 쓴다), 크기 숫자만 읽고 3초 뒤 끈다.
// S 라운드(같은 브리프 묶음, 혼자 도는 점검): 맨 위. 한 번 누르면 듣기를 수백 번 되풀이하고 무음 상태면 되살림을 차례로 해 본다. 러너는 s-round.ts,
// 화면과 브라우저 잇기는 s-section.tsx 다. 도는 동안에는 그 구역만 보인다.
// L 라운드(브리프 2026-12-31-마이크/brief-listen-long, 긴 듣기): 맨 위. 둘째 기기가 읽는 45 ~ 60초의 말을 세 방식으로 들어 견준다. 셈은 l-count.ts, 듣는
// 쪽과 말하는 쪽의 러너는 l-round.ts · l-sound.ts, 화면은 l-section.tsx 다. 도는 동안과 '말해 주는 화면'에서는 그 구역만 보인다.
// DB 에 쓰지 않고 녹음하지 않는다(7절 — MediaRecorder 없음, K 는 0 음량 재생만). audioSession 은 L 과 V4 만 바꾸고 끝나면 되돌린다.
import { useEffect, useRef, useState } from "react";
import { type ARoundDeps, ARoundRunner, type ARoundView } from "./a-round";
import { ElementPath, WebAudioPath } from "./a-sound";
import { DSection, useDRound } from "./d-section";
import { LSection, useLRound } from "./l-section";
import {
  A_COUNT_DEFAULT,
  A_COUNTS,
  A_HEARD,
  A_VIA_LABEL,
  A_VOLUME,
  type AHeard,
  type AReport,
  AUTO_LISTEN_MS,
  AUTO_PRESS_DELAY_MS,
  type AutoStep,
  type AVolume,
  aEstimateMinutes,
  aFormatLogOf,
  aLogOf,
  aPlanOf,
  appendRecord,
  aStepLogsOf,
  autoPlanOf,
  BEEP_GAIN,
  BEEP_HZ,
  BEEP_MS,
  BUTTON_STRATEGIES,
  CONTINUOUS_SESSION,
  copyTextOf,
  DECOY_ALIVE_MS,
  DECOY_GAP_MS,
  DECOY_MS,
  DECOY_SPEAK_AT_MS,
  deviceKindOf,
  END_SILENCE_MS,
  END_WAIT_MS,
  FAST_CHECK_MS,
  fastRestartDue,
  I_PAUSE_MS,
  I_RATE,
  I_SENTENCE_PAUSE_MS,
  keepResultEvent,
  LANG_OF,
  LONG_SENTENCE,
  MAX_LISTEN_MS,
  NO_RESULT_STOP_MS,
  type ProbeEnv,
  type ProbeEvent,
  type ProbeRecord,
  parseStored,
  RESET_STEPS,
  RESTART_END_WAIT_MS,
  type ResetStep,
  ROW_COLUMNS,
  recordLogOf,
  round2LogOf,
  round2PlanOf,
  roundLogOf,
  roundPlanOf,
  rowCells,
  rowOf,
  SESSION_MAX_MS,
  SESSION_TYPE_RESTORE,
  type SessionType,
  SPEAK_END_WAIT_MS,
  SPEAK_FIRST,
  SPEAK_SENTENCE,
  type StopMethod,
  type StopReason,
  type Strategy,
  SUMMARY_COLUMNS,
  sentencesOf,
  sessionTypeOf,
  summaryCells,
  summaryLogOf,
  summaryOf,
  tabMarkOf,
  UNLOCK_TEXT,
  UNLOCK_VOLUME,
  type VAnswer,
  type VCompare,
} from "./probe-log";
import { MIC_TEXT } from "./probe-text";
import { SSection, useSRound } from "./s-section";
import {
  type VPart,
  type VRoundDeps,
  VRoundRunner,
  type VRoundView,
  type VSaid,
  type VSilent,
  vAsksSaid,
  vHashOf,
  vLogOf,
  vPlanOf,
  vRowsOf,
  vRunOfHash,
  vVerdictOf,
} from "./v-round";
import { type VScreen, VSection } from "./v-section";
import { type RoundSpeech, type RoundView, WRoundRunner } from "./w-round";
import { type Round2Deps, type Round2View, WRound2Runner } from "./w-round2";

/** 기기 안 저장소(localStorage — 탭 · 사파리 종료를 넘어 남음, 분석 P2). */
const RECORDS_KEY = "momo.mic-probe.records.v2";
const LOAD_KEY = "momo.mic-probe.load.v2";
/** 탭마다(sessionStorage). */
const TAB_KEY = "momo.mic-probe.tab";
const NEWTAB_KEY = "momo.mic-probe.newtab";
/** 서버 로그 끝점(fix 4 — preview · dev 에서만, 운영 배포는 404). */
const LOG_URL = "/api/dev/mic-probe-log";

/** 로그 몸 하나를 보낸다(쪽을 떠나도 가게 keepalive). 결과는 보냄 · 실패 수로만 센다. */
function postLog(body: string, onResult: (ok: boolean) => void) {
  try {
    fetch(LOG_URL, {
      method: "POST",
      body,
      keepalive: true,
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
    })
      .then((response) => onResult(response.ok))
      .catch(() => onResult(false));
  } catch {
    onResult(false);
  }
}

type LogStats = { sent: number; failed: number };
const nextLogStats = (prev: LogStats, ok: boolean): LogStats =>
  ok ? { ...prev, sent: prev.sent + 1 } : { ...prev, failed: prev.failed + 1 };

/** M 이 여는 새 탭의 주소 끝. 새 탭은 이것으로 새 표지를 만든다(window.open 이 sessionStorage 를 복사해도 가르게). */
const NEW_TAB_HASH = "#newtab";

/** I 가 읽는 선생님 말(첫 선생님의 영어 인사 · 목소리 높이 · 목소리 순서 — seed/teachers.json, 쪽 몸이 넘김). */
export type TeacherLine = {
  text: string;
  pitch: number;
  prefer: string[];
  /** 명단의 열쇠(긴 듣기의 말해 주는 화면이 합성 끝점에 준다). */
  key: string;
};

type RecognitionAlternativeLike = { transcript: string };
type RecognitionResultLike = {
  readonly isFinal: boolean;
  readonly length: number;
  readonly [index: number]: RecognitionAlternativeLike | undefined;
};
type RecognitionEventLike = {
  readonly resultIndex: number;
  readonly results: {
    readonly length: number;
    readonly [index: number]: RecognitionResultLike | undefined;
  };
};
type RecognitionErrorLike = { error?: string; message?: string };
type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  abort(): void;
  onaudiostart: (() => void) | null;
  onsoundstart: (() => void) | null;
  onspeechstart: (() => void) | null;
  onspeechend: (() => void) | null;
  onsoundend: (() => void) | null;
  onaudioend: (() => void) | null;
  onresult: ((event: RecognitionEventLike) => void) | null;
  onerror: ((event: RecognitionErrorLike) => void) | null;
  onend: (() => void) | null;
};
type RecognitionCtor = new () => Recognition;
type AudioSessionLike = {
  type: string;
  state?: string;
  addEventListener?(type: "statechange", listener: () => void): void;
  removeEventListener?(type: "statechange", listener: () => void): void;
};

/** webkitSpeechRecognition 을 먼저 쓴다(브리프 — Safari 의 이름). */
function recognitionCtor(): {
  name: ProbeEnv["recognition"];
  ctor?: RecognitionCtor;
} {
  const w = window as unknown as {
    webkitSpeechRecognition?: RecognitionCtor;
    SpeechRecognition?: RecognitionCtor;
  };
  if (typeof w.webkitSpeechRecognition === "function") {
    return { name: "webkitSpeechRecognition", ctor: w.webkitSpeechRecognition };
  }
  if (typeof w.SpeechRecognition === "function") {
    return { name: "SpeechRecognition", ctor: w.SpeechRecognition };
  }
  return { name: "없음" };
}

function audioSessionOf(): AudioSessionLike | undefined {
  const session = (navigator as unknown as { audioSession?: AudioSessionLike })
    .audioSession;
  return typeof session?.type === "string" ? session : undefined;
}

function audioContextCtor(): (new () => AudioContext) | undefined {
  const w = window as unknown as {
    AudioContext?: new () => AudioContext;
    webkitAudioContext?: new () => AudioContext;
  };
  return w.AudioContext ?? w.webkitAudioContext;
}

function synthOf(): SpeechSynthesis | undefined {
  return typeof window.speechSynthesis === "object" &&
    typeof window.SpeechSynthesisUtterance === "function"
    ? window.speechSynthesis
    : undefined;
}

function navigationTypeOf(): string {
  const entry = performance.getEntriesByType("navigation")[0] as
    | PerformanceNavigationTiming
    | undefined;
  return entry?.type ?? "-";
}

function randomTabId(): string {
  const uuid =
    typeof crypto.randomUUID === "function" ? crypto.randomUUID() : undefined;
  return (uuid ?? Math.random().toString(36).slice(2)).slice(0, 8);
}

const now = () => performance.now();

type Status =
  | { kind: "idle" }
  | { kind: "speaking"; strategy: Strategy; pressable: boolean }
  | { kind: "pausing"; strategy: Strategy }
  | { kind: "await-press"; strategy: Strategy }
  | { kind: "listening"; strategy: Strategy; attempt: number }
  | { kind: "decoy"; strategy: Strategy; seconds: number }
  | { kind: "no-recognition" };

type Run = {
  record: ProbeRecord;
  rec: Recognition | null;
  attempt: number;
  timers: number[];
  silenceTimer: number | null;
  stopping: boolean;
  restarting: boolean;
  /** 다시 열기 전에 end 뒤 기다릴 ms(W 의 버림 stop 뒤 1초, 그 밖 0). */
  restartDelayMs: number;
  /** F · G · H · I: '지금 눌러 말하기'를 받을 때. */
  awaitingPress: boolean;
  /** L: 끝나면 audioSession.type 을 되돌린다. */
  restoreSession: boolean;
  /** S2: 세션 중 읽기를 했는가. */
  midSpoken: boolean;
  done: boolean;
};

type RunnerContext = {
  load: number;
  tabId: string;
  tabFirstLoad: boolean;
  navigationType: string;
  resetStep: () => ResetStep;
  teacherLine: TeacherLine | null;
  /** W 읽기 켬 · 끔(누를 때의 값이 기록에 붙는다). */
  decoySpeak: () => boolean;
};

/** '읽기 제약 풀기'(V-1)의 결과(화면 · 다음 기록 칸). */
export type UnlockLog = {
  at: number;
  started: boolean;
  ended: boolean;
  error: string | null;
};

type RunnerEvents = {
  status: (status: Status) => void;
  finish: (record: ProbeRecord) => void;
  webAudio: (state: string | null) => void;
  session: (type: string | null) => void;
  /** 듣기가 끝난 때(performance.now — 기록의 '앞 끝 뒤'와 같은 기준). 쉼 타이머가 쓴다. */
  lastEnd: (at: number) => void;
  unlock: (log: UnlockLog) => void;
  beep: (state: string) => void;
};

type SpeakOptions = {
  text: string;
  utterance: "unlock" | "line";
  volume?: number;
  rate?: number;
  pitch?: number;
  prefer?: readonly string[];
};

/** 자동 측정의 진행(화면 표시용). nextAt 은 다음 차례를 시작할 때(performance.now), 지금 차례가 도는 중이면 null. */
export type AutoProgress = {
  index: number;
  total: number;
  step: AutoStep;
  nextAt: number | null;
};

type AutoHooks = {
  progress: (progress: AutoProgress | null) => void;
  done: (autoRun: string, hiddenCount: number) => void;
};

type RoundHooks = {
  view: (view: RoundView | null) => void;
  done: (autoRun: string, hidden: number, stopped: boolean) => void;
};

type Round2Hooks = {
  view: (view: Round2View | null) => void;
  done: (autoRun: string, hidden: number, stopped: boolean) => void;
};

type RoundAHooks = {
  view: (view: ARoundView | null) => void;
  /** 길 하나의 형식 측정이 끝난 때(라운드를 끝까지 못 돌아도 형식 표가 서버 기록에 남게). */
  measured: (autoRun: string, report: AReport) => void;
  done: (
    autoRun: string,
    hidden: number,
    stopped: boolean,
    report: AReport,
  ) => void;
};

type RoundVHooks = {
  view: (view: VRoundView | null) => void;
  done: (result: {
    hidden: number;
    stopped: boolean;
    failed: string | null;
  }) => void;
};

type AutoState = {
  plan: AutoStep[];
  autoRun: string;
  index: number;
  timer: number | null;
  hidden: number;
  hooks: AutoHooks;
};

/** 듣기 한 번의 진행(React 밖 — 사건 시각을 화면 갱신과 떼어 잰다). */
class ProbeRunner {
  private run: Run | null = null;
  private nth = 0;
  private lastEndAt: number | null = null;
  private lastStopReason: StopReason | null = null;
  private lastStopMethod: StopMethod | null = null;
  /** T 가 끝난 뒤 '지금 눌러 말하기'로 T-next(A 꼴)를 받을 때. */
  private followUp = false;
  /** 앞 듣기 끝(쪽 연 때) 뒤에 읽기(무음 포함)를 했는가. */
  private spokeSinceEnd = false;
  private lastRec: Recognition | null = null;
  private audio: { ctx: AudioContext; osc: OscillatorNode } | null = null;
  private auto: AutoState | null = null;
  /** 앞 듣기 끝 뒤에 누른 '읽기 제약 풀기'(다음 기록에 붙이고 끝에서 지운다). */
  private unlockLog: UnlockLog | null = null;
  /** '자동 W 라운드'(fix 7)가 도는 동안의 러너. 도는 동안 다른 단추는 받지 않는다. */
  private round: WRoundRunner | null = null;
  /** '자동 W 라운드 2'(fix 8)의 러너와 누름 안에서 만든 띵용 AudioContext(라운드가 끝나면 닫는다). */
  private round2: WRound2Runner | null = null;
  private round2Audio: AudioContext | null = null;
  /** '자동 A 라운드'의 러너와 두 재생 길(라운드가 끝나면 러너가 닫는다). */
  private roundA: ARoundRunner | null = null;
  private aWeb: WebAudioPath | null = null;
  private aElement: ElementPath | null = null;

  /** 'V 라운드'의 러너와 소리 길(라운드가 끝나면 닫는다). */
  private roundV: VRoundRunner | null = null;
  private vWeb: WebAudioPath | null = null;

  /** 라운드(1 · 2 · A · V) 가운데 하나가 도는가. */
  private get rounding() {
    return (
      this.round !== null ||
      this.round2 !== null ||
      this.roundA !== null ||
      this.roundV !== null
    );
  }

  constructor(
    private readonly ctx: RunnerContext,
    private readonly on: RunnerEvents,
  ) {}

  press(strategy: Strategy) {
    if (this.run !== null || this.rounding) return;
    if (strategy === "C") {
      // C: 누름 처리 안의 첫 일로 start 를 동기로 부른다(화면 갱신 · 읽기 취소 · setTimeout · await 없이)
      this.startAttempt(this.begin(strategy));
      return;
    }
    if (SPEAK_FIRST.includes(strategy)) {
      this.speakFirst(this.begin(strategy));
      return;
    }
    // A · B · E · K · L · M(새 탭): 지금 앱과 같은 꼴 — 읽기 취소 · 화면 갱신 뒤 같은 누름 처리 안에서 새 객체로 start
    const run = this.begin(strategy);
    if (strategy === "K") this.ensureWebAudio(run);
    const sessionType = sessionTypeOf(strategy);
    if (sessionType !== undefined) this.setSessionType(run, sessionType);
    cancelSpeech();
    // S · S2 의 누름 안 무음 읽기는 fix 6 에서 '읽기 제약 풀기' 단추로 뺐다(캡처 시작과 겹친 읽기가 멈추는지 가르려고, 분석 10.17 V-1)
    this.on.status({ kind: "listening", strategy, attempt: 1 });
    this.startAttempt(run);
  }

  /** S · S2 세션 중 '세션 중 읽기': 인식을 끊지 않고 이 누름 안에서 짧은 영어 문장을 읽는다. 누를 때마다 읽는다(U-2). */
  speakInSession() {
    const run = this.run;
    if (
      run === null ||
      run.rec === null ||
      run.stopping ||
      !CONTINUOUS_SESSION.includes(run.record.strategy)
    ) {
      return;
    }
    this.push(run, { type: "press", at: now(), attempt: run.attempt });
    // 줄을 비운 뒤 읽는다(V-2 — 앞 읽기가 줄에 남아 뒤 읽기가 밀리지 않게). 비우기 전 상태를 남긴다
    const synth = synthOf();
    this.push(run, {
      type: "speak-cancel",
      at: now(),
      attempt: run.attempt,
      code: "queue-clear",
      speaking: synth?.speaking === true,
      pending: synth?.pending === true,
    });
    cancelSpeech();
    this.midSpeak(run);
  }

  /** '읽기 제약 풀기'(V-1): 이 누름 안에서 앱과 같은 무음 읽기만 한다(듣기 없음). 결과는 다음 기록의 '앞 제약 풀기' 칸에 붙는다. */
  unlockSpeech() {
    if (this.run !== null || this.rounding) return;
    const log: UnlockLog = {
      at: now(),
      started: false,
      ended: false,
      error: null,
    };
    this.unlockLog = log;
    const report = () => this.on.unlock({ ...log });
    const synth = synthOf();
    if (synth === undefined) {
      log.error = "no-synthesis";
      report();
      return;
    }
    const utterance = new SpeechSynthesisUtterance(UNLOCK_TEXT);
    utterance.lang = LANG_OF.A;
    utterance.volume = UNLOCK_VOLUME;
    utterance.onstart = () => {
      log.started = true;
      report();
    };
    utterance.onend = () => {
      log.ended = true;
      report();
    };
    utterance.onerror = (event) => {
      log.error = event.error;
      report();
    };
    this.spokeSinceEnd = true;
    countSynth();
    synth.speak(utterance);
    report();
  }

  /** WebAudio 소리 1초(V-4): 이 누름 안에서 새 AudioContext 로 발진기를 들리게 재생한다. 듣는 중이면 그 기록에 사건을 남긴다. */
  beep() {
    const run = this.run;
    const note = (code: string, message?: string) => {
      if (run !== null && this.run === run) {
        this.push(run, {
          type: "webaudio-beep",
          at: now(),
          attempt: run.attempt,
          code,
          ...(message === undefined ? {} : { message }),
        });
      }
      this.on.beep(code);
    };
    const Ctor = audioContextCtor();
    if (Ctor === undefined) {
      note("unsupported");
      return;
    }
    try {
      const ctx = new Ctor();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = BEEP_HZ;
      gain.gain.value = BEEP_GAIN;
      osc.connect(gain);
      gain.connect(ctx.destination);
      void ctx.resume().catch(() => undefined);
      osc.onended = () => {
        note("ended", ctx.state);
        void ctx.close().catch(() => undefined);
      };
      osc.start();
      osc.stop(ctx.currentTime + BEEP_MS / 1000);
      note(ctx.state, "start");
    } catch (error) {
      const fields = errorFields(error);
      note(fields.code, fields.message);
    }
  }

  /** F · G · H · I 의 '지금 눌러 말하기'. 그 누름 처리 안에서 동기로 start 한다. */
  pressNow() {
    if (this.rounding) return;
    if (this.run === null && this.followUp) {
      // T 뒤: 같은 누름 안에서 A 꼴로 한 번 더(종료 방식이 다음 세션을 가르는지, 분석 Q5)
      this.followUp = false;
      this.press("T-next");
      return;
    }
    const run = this.run;
    if (run === null || !run.awaitingPress || run.rec !== null) return;
    run.awaitingPress = false;
    this.push(run, { type: "press", at: now(), attempt: 0 });
    if (run.record.strategy === "G") {
      // G: 앱의 '읽어 주는 중 누르면 끊고 듣기'(C53 (2)) — speechSynthesis.cancel() 바로 뒤 start
      const speaking = synthOf()?.speaking === true;
      this.push(run, {
        type: "speak-cancel",
        at: now(),
        attempt: 0,
        code: speaking ? "speaking" : "ended",
      });
      cancelSpeech();
      this.startAttempt(run);
      return;
    }
    // F · H · I: 앱의 '선생님 말 끝 뒤 누름'(child-turn) 꼴 — 읽기 취소 · 화면 갱신 뒤 같은 누름 처리 안에서 start
    cancelSpeech();
    this.on.status({
      kind: "listening",
      strategy: run.record.strategy,
      attempt: 1,
    });
    this.startAttempt(run);
  }

  /** 자동 측정(fix 4): 첫 차례는 이 누름 안에서 곧바로, 나머지는 타이머로 시작한다. */
  startAuto(plan: AutoStep[], autoRun: string, hooks: AutoHooks) {
    if (this.run !== null || this.auto !== null || this.rounding) return;
    this.followUp = false;
    this.auto = { plan, autoRun, index: -1, timer: null, hidden: 0, hooks };
    this.runStep(0);
  }

  /**
   * '자동 W 라운드'(fix 7): 이 누름 안에서 무음 읽기로 읽기 제약을 풀고, 그 뒤는 러너가 타이머로 차례 0~8 을 돈다.
   * 차례마다 기록이 끝나면 이 쪽의 앞 듣기 끝 · 멈춤을 맞춰 두어 다음 손 측정의 '앞 끝 뒤'가 이어진다.
   */
  startRound(autoRun: string, hooks: RoundHooks) {
    if (this.run !== null || this.auto !== null || this.rounding) return;
    this.followUp = false;
    const round = new WRoundRunner(
      {
        header: {
          load: this.ctx.load,
          tabId: this.ctx.tabId,
          tabFirstLoad: this.ctx.tabFirstLoad,
          navigationType: this.ctx.navigationType,
        },
        nextNth: () => {
          this.nth += 1;
          return this.nth;
        },
        prevEnd: () => ({
          at: this.lastEndAt,
          reason: this.lastStopReason,
          method: this.lastStopMethod,
        }),
        spokeSinceEnd: () => this.spokeSinceEnd,
        markSpoke: () => {
          this.spokeSinceEnd = true;
        },
        snapshot: () => ({
          webAudioState: this.audio?.ctx.state ?? null,
          audioSessionType: audioSessionOf()?.type ?? null,
        }),
        teacher:
          this.ctx.teacherLine === null
            ? null
            : {
                pitch: this.ctx.teacherLine.pitch,
                prefer: this.ctx.teacherLine.prefer,
              },
      },
      {
        now,
        later: (fn, ms) => window.setTimeout(fn, ms),
        cancelLater: (id) => window.clearTimeout(id),
        createRecognition: () => {
          const { ctor } = recognitionCtor();
          if (ctor === undefined) return null;
          const rec = new ctor();
          this.lastRec = rec;
          return rec;
        },
        speech: roundSpeechOf,
        visibility: () => document.visibilityState,
        isoNow: () => new Date().toISOString(),
      },
      {
        view: hooks.view,
        finish: (record, endAt) => {
          this.lastEndAt = endAt;
          this.lastStopReason = record.stopReason;
          this.lastStopMethod = record.stopMethod;
          this.spokeSinceEnd = false;
          this.unlockLog = null;
          this.on.finish(record);
          this.on.lastEnd(endAt);
        },
        done: (result) => {
          if (this.round === round) this.round = null;
          hooks.done(result.autoRun, result.hidden, result.stopped);
        },
      },
      roundPlanOf(),
      autoRun,
    );
    this.round = round;
    round.start();
  }

  /** 두 라운드가 같이 쓰는 몫(기록 머리 · 인식 객체 번호 · 앞 듣기 끝 · 읽기 여부 · 선생님 목소리). */
  private roundContext() {
    return {
      header: {
        load: this.ctx.load,
        tabId: this.ctx.tabId,
        tabFirstLoad: this.ctx.tabFirstLoad,
        navigationType: this.ctx.navigationType,
      },
      nextNth: () => {
        this.nth += 1;
        return this.nth;
      },
      prevEnd: () => ({
        at: this.lastEndAt,
        reason: this.lastStopReason,
        method: this.lastStopMethod,
      }),
      spokeSinceEnd: () => this.spokeSinceEnd,
      markSpoke: () => {
        this.spokeSinceEnd = true;
      },
      snapshot: () => ({
        webAudioState: this.audio?.ctx.state ?? null,
        audioSessionType: audioSessionOf()?.type ?? null,
      }),
      teacher:
        this.ctx.teacherLine === null
          ? null
          : {
              pitch: this.ctx.teacherLine.pitch,
              prefer: this.ctx.teacherLine.prefer,
            },
    };
  }

  /**
   * '자동 W 라운드 2'(fix 8): 이 누름 안에서 띵용 AudioContext 를 만들어 resume 하고(Z-1 — 기록 3 의 suspended 막음), 러너가 줄을 비운 뒤
   * 무음 읽기로 제약을 푼다. 그 뒤는 러너가 타이머로 차례 0~13 을 돈다.
   */
  startRound2(autoRun: string, hooks: Round2Hooks) {
    if (this.run !== null || this.auto !== null || this.rounding) return;
    this.followUp = false;
    const Ctor = audioContextCtor();
    if (Ctor !== undefined) {
      try {
        const audio = new Ctor();
        void audio.resume().catch(() => undefined);
        this.round2Audio = audio;
      } catch {
        this.round2Audio = null;
      }
    }
    const closeAudio = () => {
      const audio = this.round2Audio;
      this.round2Audio = null;
      if (audio !== null) void audio.close().catch(() => undefined);
    };
    const beep: Round2Deps["beep"] = (options, handlers) => {
      const ctx = this.round2Audio;
      if (ctx === null) {
        handlers.error("unsupported", "");
        return;
      }
      try {
        void ctx.resume().catch(() => undefined);
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.frequency.value = options.hz;
        gain.gain.value = options.gain;
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.onended = () => {
          tryCall(() => osc.disconnect());
          handlers.end(ctx.state);
        };
        osc.start();
        osc.stop(ctx.currentTime + options.ms / 1000);
        handlers.start(ctx.state);
      } catch (error) {
        const fields = errorFields(error);
        handlers.error(fields.code, fields.message);
      }
    };
    const round = new WRound2Runner(
      this.roundContext(),
      {
        now,
        later: (fn, ms) => window.setTimeout(fn, ms),
        cancelLater: (id) => window.clearTimeout(id),
        createRecognition: () => {
          const { ctor } = recognitionCtor();
          if (ctor === undefined) return null;
          const rec = new ctor();
          this.lastRec = rec;
          return rec;
        },
        speech: roundSpeechOf,
        visibility: () => document.visibilityState,
        isoNow: () => new Date().toISOString(),
        beep,
        audioState: () => this.round2Audio?.state ?? null,
      },
      {
        view: hooks.view,
        finish: (record, endAt) => {
          this.lastEndAt = endAt;
          this.lastStopReason = record.stopReason;
          this.lastStopMethod = record.stopMethod;
          this.spokeSinceEnd = false;
          this.unlockLog = null;
          this.on.finish(record);
          this.on.lastEnd(endAt);
        },
        done: (result) => {
          if (this.round2 === round) this.round2 = null;
          closeAudio();
          hooks.done(result.autoRun, result.hidden, result.stopped);
        },
      },
      round2PlanOf(),
      autoRun,
    );
    this.round2 = round;
    round.start();
  }

  /**
   * '자동 A 라운드': 이 누름 안에서는 Web Audio 길(AudioContext)만 연다. speechSynthesis 는 맨 뒤 읽기 길에서 처음 부르고, 오디오 요소 ·
   * 읽기 길은 누름 밖에서 먼저 열어 보고 막히면 화면의 '한 번 더 눌러 주세요'(resumeRoundA)에서 연다.
   */
  startRoundA(autoRun: string, count: number, hooks: RoundAHooks) {
    if (this.run !== null || this.auto !== null || this.rounding) return;
    this.followUp = false;
    const web = new WebAudioPath();
    const element = new ElementPath();
    this.aWeb = web;
    this.aElement = element;
    // 4분쯤 손을 대지 않으므로 화면이 꺼지지 않게 한다(되는 브라우저만). 라운드가 끝나면 푼다
    let wake: { release(): Promise<void> } | null = null;
    let finished = false;
    const wakeLock = (
      navigator as {
        wakeLock?: {
          request(type: "screen"): Promise<{ release(): Promise<void> }>;
        };
      }
    ).wakeLock;
    if (wakeLock !== undefined) {
      wakeLock
        .request("screen")
        .then((sentinel) => {
          if (finished) void sentinel.release().catch(() => undefined);
          else wake = sentinel;
        })
        .catch(() => undefined);
    }
    const deps: ARoundDeps = {
      now,
      later: (fn, ms) => window.setTimeout(fn, ms),
      cancelLater: (id) => window.clearTimeout(id),
      createRecognition: () => {
        const { ctor } = recognitionCtor();
        if (ctor === undefined) return null;
        const rec = new ctor();
        this.lastRec = rec;
        return rec;
      },
      visibility: () => document.visibilityState,
      isoNow: () => new Date().toISOString(),
      sound: (via) =>
        via === "webaudio"
          ? web
          : via === "element"
            ? element
            : roundSpeechOf(),
      open: (via, inGesture, reply) => {
        if (via === "webaudio") web.open(inGesture, reply);
        else if (via === "element") element.open(inGesture, reply);
        else openSynth(inGesture, reply);
      },
      // 길을 떠날 때는 쉬게만 한다(읽기 뒤 다시 재생이 같은 AudioContext · 같은 요소를 쓴다). 라운드가 끝나면 아래 done 에서 닫는다
      close: (via) => {
        if (via === "webaudio") web.park();
        else if (via === "element") element.park();
        else cancelSpeech();
      },
      replay: (via, format, reply) => {
        if (via === "webaudio") web.replay(format, reply);
        else element.replay(format, reply);
      },
      // 재우는 꼴은 Web Audio 길만 돈다(다른 길에는 재울 소리 출력이 없다)
      sleep: (via, reply) => {
        if (via === "webaudio") web.sleep(reply);
        else reply("none");
      },
      canPlay: (format) => ElementPath.canPlay(format),
      measure: (via, format, reply) => {
        if (via === "webaudio") web.measure(format, reply);
        else element.measure(format, reply);
      },
      // 끊음 꼴(M9)은 받아 온 소리의 두 길만 돈다. speechSynthesis 는 건드리지 않는다(앞 두 길 차례의 '읽기 부름 0' 을 지킨다)
      cut: (via) =>
        via === "webaudio"
          ? web.cut()
          : via === "element"
            ? element.cut()
            : "none",
      synthCalls: synthCallsNow,
      audioState: () => web.audioState(),
    };
    const round = new ARoundRunner(
      this.roundContext(),
      deps,
      {
        view: hooks.view,
        finish: (record, endAt) => {
          this.lastEndAt = endAt;
          this.lastStopReason = record.stopReason;
          this.lastStopMethod = record.stopMethod;
          this.spokeSinceEnd = false;
          this.unlockLog = null;
          this.on.finish(record);
          this.on.lastEnd(endAt);
        },
        measured: (report) => hooks.measured(autoRun, report),
        done: (result) => {
          if (this.roundA === round) this.roundA = null;
          web.close();
          element.close();
          this.aWeb = null;
          this.aElement = null;
          finished = true;
          void wake?.release().catch(() => undefined);
          hooks.done(
            result.autoRun,
            result.hidden,
            result.stopped,
            result.report,
          );
        },
      },
      aPlanOf(count),
      autoRun,
    );
    this.roundA = round;
    round.start();
  }

  /** A 라운드의 '한 번 더 눌러 주세요': 이 누름 안에서 기다리던 길을 연다. */
  resumeRoundA() {
    this.roundA?.resume();
  }

  /** A 라운드 끝의 '방금 두 소리가 들렸나요?' 답. */
  answerRoundA(heard: AHeard) {
    this.roundA?.answer(heard);
  }

  /** A 라운드 맨 끝의 '듣기가 켜진 동안 소리가 작아졌나요?' 답. */
  answerVolumeRoundA(volume: AVolume) {
    this.roundA?.answerVolume(volume);
  }

  /** 'V 라운드'의 한 몫(main 준비 · V1 ~ V5, again 쪽을 새로 불러온 뒤 V6): 이 누름 안에서 AudioContext 를 연다. */
  startRoundV(autoRun: string, part: VPart, hooks: RoundVHooks) {
    if (this.run !== null || this.auto !== null || this.rounding) return;
    this.followUp = false;
    // K 의 무음 WebAudio 가 돌고 있으면 소리 통로가 달라지므로 끈다
    this.stopWebAudio();
    const web = new WebAudioPath();
    this.vWeb = web;
    const deps: VRoundDeps = {
      now,
      later: (fn, ms) => window.setTimeout(fn, ms),
      cancelLater: (id) => window.clearTimeout(id),
      createRecognition: () => {
        const { ctor } = recognitionCtor();
        if (ctor === undefined) return null;
        const rec = new ctor();
        this.lastRec = rec;
        return rec;
      },
      visibility: () => document.visibilityState,
      isoNow: () => new Date().toISOString(),
      open: (reply) =>
        web.open(true, (result, detail) => reply(result === "ok", detail)),
      load: (url, reply) => web.keep(url, reply),
      sound: web,
      cut: () => web.cut(),
      wake: () => web.wake(),
      output: () => web.output(),
      session: readAudioSession,
      setSessionType: setAudioSessionType,
      watchSession: watchAudioSession,
    };
    const round = new VRoundRunner(
      this.roundContext(),
      deps,
      {
        view: hooks.view,
        finish: (record, endAt) => {
          if (endAt !== null) {
            this.lastEndAt = endAt;
            this.lastStopReason = record.stopReason;
            this.lastStopMethod = record.stopMethod;
            this.spokeSinceEnd = false;
            this.on.lastEnd(endAt);
          }
          this.unlockLog = null;
          this.on.finish(record);
        },
        done: (result) => {
          if (this.roundV === round) this.roundV = null;
          web.close();
          this.vWeb = null;
          hooks.done(result);
        },
      },
      vPlanOf(part),
      autoRun,
    );
    this.roundV = round;
    round.start();
  }

  /** V 라운드의 '내렸어요 · 올렸어요'. */
  readyRoundV() {
    this.roundV?.ready();
  }

  /** V 라운드의 '크게 · 작게 · 안 들림'. */
  answerRoundV(answer: VAnswer) {
    this.roundV?.answer(answer);
  }

  /** V 라운드의 V5 견줌 답. */
  compareRoundV(value: VCompare) {
    this.roundV?.compare(value);
  }

  /** V 라운드의 '다시 맞추기 · 그대로 이어 하기'. */
  redoRoundV(again: boolean) {
    this.roundV?.redo(again);
  }

  private runStep(index: number) {
    const auto = this.auto;
    if (auto === null) return;
    auto.timer = null;
    const step = auto.plan[index];
    if (step === undefined) {
      this.auto = null;
      auto.hooks.progress(null);
      auto.hooks.done(auto.autoRun, auto.hidden);
      return;
    }
    auto.index = index;
    auto.hooks.progress({
      index,
      total: auto.plan.length,
      step,
      nextAt: null,
    });
    if (step.kind === "webaudio-off") {
      this.stopWebAudio();
      this.scheduleNext();
      return;
    }
    if (step.strategy === "T-next" && this.followUp) {
      this.pressNow();
      return;
    }
    this.followUp = false;
    this.press(step.strategy);
  }

  /** 자동 측정의 다음 차례를 그 차례의 waitMs 뒤에 시작한다. */
  private scheduleNext() {
    const auto = this.auto;
    if (auto === null) return;
    const nextIndex = auto.index + 1;
    const next = auto.plan[nextIndex];
    const wait = next?.waitMs ?? 0;
    if (next !== undefined) {
      auto.hooks.progress({
        index: nextIndex,
        total: auto.plan.length,
        step: next,
        nextAt: now() + wait,
      });
    }
    auto.timer = window.setTimeout(() => this.runStep(nextIndex), wait);
  }

  private cancelAuto() {
    const auto = this.auto;
    if (auto === null) return;
    if (auto.timer !== null) window.clearTimeout(auto.timer);
    this.auto = null;
    auto.hooks.progress(null);
  }

  stopNow() {
    if (this.round !== null) {
      this.round.stop();
      return;
    }
    if (this.round2 !== null) {
      this.round2.stop();
      return;
    }
    if (this.roundA !== null) {
      this.roundA.stop();
      return;
    }
    if (this.roundV !== null) {
      this.roundV.stop();
      return;
    }
    this.cancelAuto();
    const run = this.run;
    if (run === null) {
      if (this.followUp) {
        this.followUp = false;
        this.on.status({ kind: "idle" });
      }
      return;
    }
    if (run.rec === null) {
      run.awaitingPress = false;
      cancelSpeech();
      run.record.stopReason = "user";
      this.finish(run, null);
      return;
    }
    this.stop(run, "user");
  }

  /** K 의 무음 WebAudio 를 끈다(다른 전략을 WebAudio 없이 재고 싶을 때). */
  stopWebAudio() {
    const audio = this.audio;
    if (audio === null || this.run !== null) return;
    this.audio = null;
    // 닫기가 끝나며 오는 상태 알림이 머리 표시를 'closed' 로 되살리지 않게 먼저 뗀다(검토 M-c)
    audio.ctx.onstatechange = null;
    tryCall(() => audio.osc.stop());
    void audio.ctx.close().catch(() => undefined);
    this.on.webAudio(null);
  }

  note(type: "hidden" | "visible") {
    this.round?.note(type);
    this.round2?.note(type);
    this.roundA?.note(type);
    this.roundV?.note(type);
    if (type === "hidden" && this.auto !== null) this.auto.hidden += 1;
    const run = this.run;
    if (run !== null) this.push(run, { type, at: now(), attempt: run.attempt });
  }

  dispose() {
    this.round?.dispose();
    this.round = null;
    this.round2?.dispose();
    this.round2 = null;
    const round2Audio = this.round2Audio;
    this.round2Audio = null;
    if (round2Audio !== null) void round2Audio.close().catch(() => undefined);
    // A 라운드: 러너가 지금 길을 닫고, 남은 재생 길도 닫는다(안 연 speechSynthesis 는 건드리지 않는다)
    this.roundA?.dispose();
    this.roundA = null;
    this.aWeb?.close();
    this.aWeb = null;
    this.aElement?.close();
    this.aElement = null;
    this.roundV?.dispose();
    this.roundV = null;
    this.vWeb?.close();
    this.vWeb = null;
    const auto = this.auto;
    if (auto !== null && auto.timer !== null) window.clearTimeout(auto.timer);
    this.auto = null;
    const run = this.run;
    if (run !== null) {
      if (run.restoreSession) restoreSessionType();
      run.done = true;
      this.clearTimers(run);
      tryCall(() => run.rec?.abort());
      cancelSpeech();
      this.run = null;
    }
    const audio = this.audio;
    if (audio !== null) {
      this.audio = null;
      audio.ctx.onstatechange = null;
      tryCall(() => audio.osc.stop());
      void audio.ctx.close().catch(() => undefined);
    }
  }

  private begin(strategy: Strategy): Run {
    const auto = this.auto;
    const step = auto?.plan[auto.index];
    const run: Run = {
      record: {
        // 번호는 저장소에 붙일 때 매긴다(appendRecord — 여러 탭이 같은 저장소를 쓴다)
        id: 0,
        load: this.ctx.load,
        tabId: this.ctx.tabId,
        tabFirstLoad: this.ctx.tabFirstLoad,
        navigationType: this.ctx.navigationType,
        resetStep:
          step?.kind === "listen" ? step.resetStep : this.ctx.resetStep(),
        strategy,
        lang: LANG_OF[strategy],
        pressedAt: new Date().toISOString(),
        tapAt: now(),
        sincePrevEndMs: null,
        prevStopReason: this.lastStopReason,
        prevStopMethod: this.lastStopMethod,
        ttsBetween: null,
        webAudioState: null,
        audioSessionType: null,
        visibilityAtStart: document.visibilityState,
        attempts: [],
        events: [],
        stopReason: null,
        stopMethod: null,
        droppedInterims: 0,
        autoRun: auto?.autoRun ?? null,
        autoStep: auto === null ? null : auto.index,
        decoy:
          DECOY_MS[strategy] === undefined
            ? null
            : {
                lengthMs: DECOY_MS[strategy],
                speak: this.ctx.decoySpeak(),
              },
        unlockBefore:
          this.unlockLog === null
            ? null
            : {
                ageMs: now() - this.unlockLog.at,
                started: this.unlockLog.started,
                ended: this.unlockLog.ended,
                error: this.unlockLog.error,
              },
        round: null,
      },
      rec: null,
      attempt: 0,
      timers: [],
      silenceTimer: null,
      stopping: false,
      restarting: false,
      restartDelayMs: 0,
      awaitingPress: false,
      restoreSession: false,
      midSpoken: false,
      done: false,
    };
    this.run = run;
    return run;
  }

  /** K: 첫 누름에 AudioContext 와 0 음량 발진기를 켜 두고(누름 처리 안), 그 뒤 K 는 그대로 둔 채 듣는다. */
  private ensureWebAudio(run: Run) {
    const existing = this.audio;
    if (existing !== null) {
      if (existing.ctx.state === "suspended") {
        void existing.ctx.resume().catch(() => undefined);
      }
      this.push(run, {
        type: "webaudio-start",
        at: now(),
        attempt: 0,
        code: existing.ctx.state,
        message: "reuse",
      });
      return;
    }
    const Ctor = audioContextCtor();
    if (Ctor === undefined) {
      this.push(run, {
        type: "webaudio-start",
        at: now(),
        attempt: 0,
        code: "unsupported",
      });
      return;
    }
    try {
      const ctx = new Ctor();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      gain.gain.value = 0;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      ctx.onstatechange = () => this.on.webAudio(ctx.state);
      void ctx.resume().catch(() => undefined);
      this.audio = { ctx, osc };
      this.push(run, {
        type: "webaudio-start",
        at: now(),
        attempt: 0,
        code: ctx.state,
        message: "new",
      });
      this.on.webAudio(ctx.state);
    } catch (error) {
      this.push(run, {
        type: "webaudio-start",
        at: now(),
        attempt: 0,
        ...errorFields(error),
      });
    }
  }

  /** L: audioSession.type 을 두고 듣는다. 끝나면 'auto' 로 되돌린다(finish). */
  private setSessionType(run: Run, type: SessionType) {
    const session = audioSessionOf();
    if (session === undefined) {
      this.push(run, {
        type: "session-type",
        at: now(),
        attempt: 0,
        code: type,
        message: "unsupported",
      });
      return;
    }
    try {
      session.type = type;
    } catch (error) {
      this.push(run, {
        type: "session-type",
        at: now(),
        attempt: 0,
        code: type,
        message: `threw ${errorFields(error).message}`,
      });
      return;
    }
    run.restoreSession = true;
    this.push(run, {
      type: "session-type",
      at: now(),
      attempt: 0,
      code: type,
      message: session.type,
    });
    this.on.session(session.type);
  }

  /**
   * D · F · G · H · I: 앞 인식기를 abort 하고 읽는다(조사 2절 #3 — 읽는 동안 인식기를 살려 두지 않음).
   * D 는 읽기 끝 알림 안에서 곧바로 새 객체로 start(누름 밖 시작 자료). F 는 끝 알림 뒤 '지금 눌러 말하기'를 켜고 기다린다.
   * G 는 긴 글을 읽는 동안 '지금 눌러 말하기'가 켜져 있다(읽기가 먼저 끝나면 F 처럼 기다린다 — 표의 '취소 뒤' 괄호가 '아니요').
   * H 는 앱 unlockFromGesture 와 같은 무음 읽기만 부르고 곧바로 기다린다(앱도 끝 알림을 기다리지 않는다). I 는 무음 읽기 → 선생님 인사 → 끝 뒤 1.5초 쉼 → 기다린다.
   */
  private speakFirst(run: Run) {
    const strategy = run.record.strategy;
    tryCall(() => this.lastRec?.abort());
    let settled = false;
    const afterSpeak = () => {
      if (settled || run.done || this.run !== run) return;
      settled = true;
      if (strategy === "D") {
        this.startAttempt(run);
        return;
      }
      // G 가 읽는 중에 눌러 이미 듣고 있으면 할 일이 없다
      if (run.rec !== null) return;
      if (strategy === "I") {
        this.on.status({ kind: "pausing", strategy });
        this.after(run, I_PAUSE_MS, () => {
          if (this.run === run && !run.done && run.rec === null) {
            this.awaitPress(run);
          }
        });
        return;
      }
      this.awaitPress(run);
    };
    const synth = synthOf();
    if (synth === undefined) {
      this.push(run, {
        type: "speak-error",
        at: now(),
        attempt: 0,
        code: "no-synthesis",
      });
      afterSpeak();
      return;
    }
    countSynth();
    synth.cancel();
    if (strategy === "H" || strategy === "I") {
      this.speak(
        run,
        synth,
        { text: UNLOCK_TEXT, utterance: "unlock", volume: UNLOCK_VOLUME },
        undefined,
      );
    }
    if (strategy === "H") {
      // H: 앱 unlockFromGesture 처럼 무음 읽기를 부른 뒤 끝 알림을 기다리지 않고 '지금 눌러 말하기'를 켠다(사건은 그대로 남는다)
      afterSpeak();
      return;
    }
    if (strategy === "I") {
      // I: 앱 읽기 대기열처럼 문장마다 따로 읽고 사이에 700ms 쉰다(빠르기 0.8 · 선생님 높이 · 목소리 순서, 검토 M-a)
      const teacher = this.ctx.teacherLine;
      const sentences = sentencesOf(teacher?.text ?? SPEAK_SENTENCE);
      const voice =
        teacher === null
          ? {}
          : { pitch: teacher.pitch, prefer: teacher.prefer };
      const speakAt = (i: number) => {
        if (settled || run.done || this.run !== run) return;
        const text = sentences[i];
        if (text === undefined) {
          afterSpeak();
          return;
        }
        this.speak(
          run,
          synth,
          { text, utterance: "line", rate: I_RATE, ...voice },
          () => {
            if (i + 1 >= sentences.length) afterSpeak();
            else this.after(run, I_SENTENCE_PAUSE_MS, () => speakAt(i + 1));
          },
        );
      };
      speakAt(0);
    } else {
      this.speak(
        run,
        synth,
        {
          text: strategy === "G" ? LONG_SENTENCE : SPEAK_SENTENCE,
          utterance: "line",
        },
        afterSpeak,
      );
    }
    if (strategy === "G") {
      run.awaitingPress = true;
    } else {
      this.after(run, SPEAK_END_WAIT_MS, () => {
        if (settled) return;
        this.push(run, { type: "speak-end-missing", at: now(), attempt: 0 });
        afterSpeak();
      });
    }
    this.on.status({
      kind: "speaking",
      strategy,
      pressable: strategy === "G",
    });
  }

  private speak(
    run: Run,
    synth: SpeechSynthesis,
    options: SpeakOptions,
    done: (() => void) | undefined,
  ) {
    const utterance = new SpeechSynthesisUtterance(options.text);
    utterance.lang = LANG_OF.A;
    if (options.volume !== undefined) utterance.volume = options.volume;
    if (options.rate !== undefined) utterance.rate = options.rate;
    if (options.pitch !== undefined) utterance.pitch = options.pitch;
    const voice =
      options.prefer === undefined
        ? undefined
        : preferredVoice(synth, options.prefer);
    if (voice !== undefined) utterance.voice = voice;
    const label = options.utterance;
    utterance.onstart = () =>
      this.push(run, {
        type: "speak-start",
        at: now(),
        attempt: 0,
        utterance: label,
        message: voice?.name ?? "기본",
      });
    utterance.onend = () => {
      this.push(run, {
        type: "speak-end",
        at: now(),
        attempt: 0,
        utterance: label,
      });
      done?.();
    };
    utterance.onerror = (event) => {
      this.push(run, {
        type: "speak-error",
        at: now(),
        attempt: 0,
        utterance: label,
        code: event.error,
      });
      done?.();
    };
    this.spokeSinceEnd = true;
    // speak() 직전의 읽기 상태(U-3): 이 뒤에 speak-start 가 없으면 브라우저가 버린 것이다
    const speaking = synth.speaking;
    const pending = synth.pending;
    this.push(run, {
      type: "speak-call",
      at: now(),
      attempt: 0,
      utterance: label,
      speaking,
      pending,
      code: `speaking=${speaking} pending=${pending}`,
    });
    countSynth();
    synth.speak(utterance);
  }

  private awaitPress(run: Run) {
    run.awaitingPress = true;
    this.on.status({ kind: "await-press", strategy: run.record.strategy });
    // 자동 측정: 사람 대신 누른다(누름 밖 start — 안 되면 그 사실이 기록)
    if (this.auto !== null) {
      this.after(run, AUTO_PRESS_DELAY_MS, () => {
        if (this.run === run && run.awaitingPress) this.pressNow();
      });
    }
  }

  private startAttempt(run: Run) {
    this.clearTimers(run);
    run.restarting = false;
    run.stopping = false;
    const attempt = run.record.attempts.length;
    const { ctor } = recognitionCtor();
    if (ctor === undefined) {
      this.push(run, { type: "no-recognition", at: now(), attempt });
      run.record.stopReason = "no-recognition";
      this.finish(run, null);
      this.on.status({ kind: "no-recognition" });
      return;
    }
    const rec = new ctor();
    rec.lang = run.record.lang;
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    this.attach(run, rec, attempt);
    run.rec = rec;
    run.attempt = attempt;
    this.lastRec = rec;
    this.nth += 1;
    const at = now();
    run.record.attempts.push({ startCallAt: at, nth: this.nth, lastText: "" });
    if (attempt === 0) {
      run.record.sincePrevEndMs =
        this.lastEndAt === null ? null : at - this.lastEndAt;
      run.record.ttsBetween = this.spokeSinceEnd;
      run.record.webAudioState = this.audio?.ctx.state ?? null;
      run.record.audioSessionType = audioSessionOf()?.type ?? null;
    }
    this.push(run, { type: "start-call", at, attempt });
    try {
      rec.start();
    } catch (error) {
      this.push(run, {
        type: "start-threw",
        at: now(),
        attempt,
        ...errorFields(error),
      });
      run.record.stopReason = "start-failed";
      this.finish(run, null);
      return;
    }
    this.on.status({
      kind: "listening",
      strategy: run.record.strategy,
      attempt: attempt + 1,
    });
    const current = () =>
      this.run === run && run.attempt === attempt && !run.done;
    const decoy = run.record.decoy;
    if (decoy !== null && attempt === 0) {
      // W 버림 세션: n초 뒤 stop → end 뒤 1초 → 진짜 세션(시도 2). 읽기 켬이면 2초 때 짧은 문장을 읽는다(누름 밖)
      this.on.status({
        kind: "decoy",
        strategy: run.record.strategy,
        seconds: decoy.lengthMs / 1000,
      });
      if (decoy.speak) {
        this.after(run, DECOY_SPEAK_AT_MS, () => {
          if (current()) this.midSpeak(run);
        });
      }
      this.after(run, decoy.lengthMs, () => {
        if (current()) this.endDecoy(run, "stop");
      });
      return;
    }
    if (this.auto !== null) {
      // 자동 측정: 말 없이도 audiostart 띠로 가르므로 4초 뒤 stop(결과가 없으면 no-result)
      this.after(run, AUTO_LISTEN_MS, () => {
        if (current()) {
          this.stop(
            run,
            this.heard(run, attempt, ["result"]) ? "cap" : "no-result",
          );
        }
      });
      return;
    }
    if (CONTINUOUS_SESSION.includes(run.record.strategy)) {
      // S · S2: 자동 멈춤 없이 상한 · '멈추기'로만 끝낸다. 저절로 온 end 는 '멈춤' natural 로 남는다
      this.after(run, SESSION_MAX_MS, () => {
        if (current()) this.stop(run, "cap");
      });
      return;
    }
    this.after(run, MAX_LISTEN_MS, () => {
      if (current()) this.stop(run, "cap");
    });
    this.after(run, NO_RESULT_STOP_MS, () => {
      if (current() && !this.heard(run, attempt, ["result"])) {
        this.stop(run, "no-result");
      }
    });
    if (run.record.strategy === "B") {
      this.after(run, FAST_CHECK_MS, () => {
        if (current()) this.checkFast(run, attempt);
      });
    }
  }

  private attach(run: Run, rec: Recognition, attempt: number) {
    const current = () =>
      this.run === run && run.attempt === attempt && !run.done;
    const log = (type: ProbeEvent["type"]) => () => {
      this.push(run, { type, at: now(), attempt });
    };
    rec.onaudiostart = () => {
      const at = now();
      this.push(run, { type: "audiostart", at, attempt });
      // W: 버림 세션이 살아 있으면(as > 250) 그 사실을 남기고 abort 한 뒤 곧바로 진짜를 연다(V-3)
      const base = run.record.attempts[attempt]?.startCallAt;
      if (
        run.record.decoy !== null &&
        attempt === 0 &&
        base !== undefined &&
        at - base > DECOY_ALIVE_MS &&
        current()
      ) {
        this.push(run, {
          type: "decoy-alive",
          at: now(),
          attempt,
          code: String(Math.round(at - base)),
        });
        this.endDecoy(run, "abort");
      }
    };
    rec.onsoundstart = log("soundstart");
    rec.onspeechstart = log("speechstart");
    rec.onspeechend = log("speechend");
    rec.onsoundend = log("soundend");
    rec.onaudioend = log("audioend");
    rec.onresult = (event) => {
      if (run.done) return;
      let text = "";
      let finalText = "";
      let final = false;
      for (let i = 0; i < event.results.length; i++) {
        const result = event.results[i];
        const said = result?.[0]?.transcript ?? "";
        text += said;
        if (result?.isFinal) {
          finalText += said;
          if (i >= event.resultIndex) final = true;
        }
      }
      const heard = text.trim();
      const slot = run.record.attempts[attempt];
      if (slot !== undefined) slot.lastText = heard;
      // 중간 글 원문은 사건에 남기지 않고 길이만, final 글만 남긴다(검토 M-4 · M-5)
      if (keepResultEvent(run.record, { attempt, final })) {
        this.push(run, {
          type: "result",
          at: now(),
          attempt,
          final,
          length: heard.length,
          ...(final ? { finalText: finalText.trim() } : {}),
        });
      } else {
        run.record.droppedInterims += 1;
      }
      if (!current() || run.stopping || run.restarting) return;
      const strategy = run.record.strategy;
      if (CONTINUOUS_SESSION.includes(strategy)) {
        // S2: 첫 final(또는 첫 결과 뒤 조용함 — 세션 중에는 final 이 늦을 수 있다) 뒤에 한 번 읽는다. 세션은 살려 둔다
        if (strategy !== "S2" || run.midSpoken) return;
        if (final) {
          this.midSpeak(run);
          return;
        }
        if (run.silenceTimer !== null) window.clearTimeout(run.silenceTimer);
        run.silenceTimer = window.setTimeout(() => {
          if (current() && !run.midSpoken) this.midSpeak(run);
        }, END_SILENCE_MS);
        return;
      }
      if (run.silenceTimer !== null) window.clearTimeout(run.silenceTimer);
      run.silenceTimer = window.setTimeout(() => {
        if (current()) this.stop(run, "silence");
      }, END_SILENCE_MS);
    };
    rec.onerror = (event) => {
      this.push(run, {
        type: "error",
        at: now(),
        attempt,
        code: event.error ?? "",
        message: event.message ?? "",
      });
    };
    rec.onend = () => {
      if (run.done) return;
      const at = now();
      this.push(run, { type: "end", at, attempt });
      if (!current()) return;
      if (run.restarting) {
        const delay = run.restartDelayMs;
        run.restartDelayMs = 0;
        if (delay > 0) {
          this.clearTimers(run);
          this.after(run, delay, () => {
            if (this.run === run && !run.done) this.startAttempt(run);
          });
          return;
        }
        this.startAttempt(run);
        return;
      }
      if (!run.stopping) run.record.stopReason ??= "natural";
      this.finish(run, at);
    };
  }

  /** W: 버림 세션을 끝내고(stop 이면 end 뒤 1초, abort 면 곧바로) 진짜 세션을 연다. end 가 안 오면 END_WAIT_MS 뒤 연다. */
  private endDecoy(run: Run, method: StopMethod) {
    if (run.restarting || run.stopping || run.done) return;
    run.restarting = true;
    run.restartDelayMs = method === "abort" ? 0 : DECOY_GAP_MS;
    this.push(run, {
      type: method === "abort" ? "abort-call" : "stop-call",
      at: now(),
      attempt: run.attempt,
      code: "decoy",
    });
    tryCall(() => (method === "abort" ? run.rec?.abort() : run.rec?.stop()));
    this.after(run, END_WAIT_MS, () => {
      if (this.run !== run || run.done || !run.restarting) return;
      this.push(run, { type: "end-missing", at: now(), attempt: run.attempt });
      this.startAttempt(run);
    });
  }

  /** S2 자동 · S '세션 중 읽기': 세션을 멈추지 않고 짧은 영어 문장을 읽는다(읽는 중 · 뒤에 인식이 살아 있는지, 분석 Q4). */
  private midSpeak(run: Run) {
    run.midSpoken = true;
    if (run.silenceTimer !== null) window.clearTimeout(run.silenceTimer);
    run.silenceTimer = null;
    const synth = synthOf();
    if (synth === undefined) {
      this.push(run, {
        type: "speak-error",
        at: now(),
        attempt: run.attempt,
        code: "no-synthesis",
      });
      return;
    }
    this.speak(
      run,
      synth,
      { text: SPEAK_SENTENCE, utterance: "line" },
      undefined,
    );
  }

  /** B: 시작 알림이 빠르고 소리 · 말 · 결과가 없으면 abort → (end 또는 300ms) → 새 객체로 start. */
  private checkFast(run: Run, attempt: number) {
    const base = run.record.attempts[attempt]?.startCallAt ?? 0;
    const audiostart = run.record.events.find(
      (e) => e.attempt === attempt && e.type === "audiostart",
    );
    const due = fastRestartDue({
      audiostartMs: audiostart === undefined ? null : audiostart.at - base,
      heard: this.heard(run, attempt, ["soundstart", "speechstart", "result"]),
      restarts: attempt,
    });
    if (!due || run.stopping) return;
    run.restarting = true;
    this.push(run, {
      type: "abort-call",
      at: now(),
      attempt,
      code: "fast-restart",
    });
    tryCall(() => run.rec?.abort());
    this.after(run, RESTART_END_WAIT_MS, () => {
      if (this.run !== run || run.done || !run.restarting) return;
      this.push(run, { type: "end-missing", at: now(), attempt });
      this.startAttempt(run);
    });
  }

  private heard(
    run: Run,
    attempt: number,
    types: readonly ProbeEvent["type"][],
  ): boolean {
    return run.record.events.some(
      (e) => e.attempt === attempt && types.includes(e.type),
    );
  }

  private stop(run: Run, reason: StopReason) {
    if (run.stopping || run.restarting || run.done) return;
    run.stopping = true;
    run.record.stopReason ??= reason;
    if (run.silenceTimer !== null) window.clearTimeout(run.silenceTimer);
    // T: stop() 대신 abort() 로 끝낸다(분석 Q5 — 캡처 쪽은 같고 인식 작업을 finish 대신 cancel)
    const method: StopMethod = run.record.strategy === "T" ? "abort" : "stop";
    run.record.stopMethod ??= method;
    this.push(run, {
      type: method === "abort" ? "abort-call" : "stop-call",
      at: now(),
      attempt: run.attempt,
      code: reason,
    });
    tryCall(() => (method === "abort" ? run.rec?.abort() : run.rec?.stop()));
    this.after(run, END_WAIT_MS, () => {
      if (this.run !== run || run.done) return;
      this.push(run, { type: "end-missing", at: now(), attempt: run.attempt });
      run.record.stopReason = "end-missing";
      tryCall(() => run.rec?.abort());
      this.finish(run, null);
    });
  }

  private finish(run: Run, endAt: number | null) {
    if (run.done) return;
    if (run.restoreSession) {
      const read = restoreSessionType();
      this.push(run, {
        type: "session-restore",
        at: now(),
        attempt: run.attempt,
        code: SESSION_TYPE_RESTORE,
        message: read ?? "unsupported",
      });
      this.on.session(read);
    }
    run.done = true;
    this.clearTimers(run);
    this.run = null;
    const endedAt = endAt ?? now();
    this.lastEndAt = endedAt;
    this.lastStopReason = run.record.stopReason;
    this.lastStopMethod = run.record.stopMethod;
    this.spokeSinceEnd = false;
    this.unlockLog = null;
    this.on.finish(run.record);
    this.on.lastEnd(endedAt);
    if (run.record.stopReason === "no-recognition") {
      this.cancelAuto();
      return;
    }
    if (run.record.strategy === "T") {
      this.followUp = true;
      this.on.status({ kind: "await-press", strategy: "T-next" });
    } else {
      this.on.status({ kind: "idle" });
    }
    this.scheduleNext();
  }

  private push(run: Run, event: ProbeEvent) {
    // 끝난 기록은 이미 화면 · 저장소로 넘겼으므로 늦게 온 알림(읽기 끝 등)으로 바꾸지 않는다
    if (!run.done) run.record.events.push(event);
  }

  private after(run: Run, ms: number, fn: () => void) {
    run.timers.push(window.setTimeout(fn, ms));
  }

  private clearTimers(run: Run) {
    for (const id of run.timers) window.clearTimeout(id);
    run.timers = [];
    if (run.silenceTimer !== null) window.clearTimeout(run.silenceTimer);
    run.silenceTimer = null;
  }
}

/** 목소리 순서(선생님 명단 voice.prefer)의 첫 맞는 목소리. 없으면 기본(앱도 순서가 비면 기본 꼴로 고른다). */
function preferredVoice(
  synth: SpeechSynthesis,
  prefer: readonly string[],
): SpeechSynthesisVoice | undefined {
  const voices = synth.getVoices();
  for (const name of prefer) {
    const found = voices.find((v) => v.name === name);
    if (found !== undefined) return found;
  }
  return undefined;
}

/** audioSession.type 을 'auto' 로 되돌리고 읽은 값을 돌려준다(없으면 null). */
function restoreSessionType(): string | null {
  const session = audioSessionOf();
  if (session === undefined) return null;
  tryCall(() => {
    session.type = SESSION_TYPE_RESTORE;
  });
  return session.type;
}

/** 지금 오디오 세션 유형 · 상태(없으면 null). 아래 셋은 `../speech-probe/probe-browser.ts` 의 것을 옮겨 왔다. */
function readAudioSession(): { type: string | null; state: string | null } {
  const session = audioSessionOf();
  return { type: session?.type ?? null, state: session?.state ?? null };
}

/** 오디오 세션 유형을 바꾸고 앞뒤 값을 돌려준다. API 가 없으면 undefined. 점검 쪽에서만 바꾼다(아이 화면은 바꾸지 않는다 — C109). */
function setAudioSessionType(
  type: string,
): { before: string; after: string; threw?: string } | undefined {
  const session = audioSessionOf();
  if (session === undefined) return undefined;
  const before = session.type;
  try {
    session.type = type;
  } catch (error) {
    return { before, after: session.type, threw: errorFields(error).code };
  }
  return { before, after: session.type };
}

/** 오디오 세션의 상태 바뀜(statechange)을 듣는다. 돌려준 함수로 그만 듣는다. */
function watchAudioSession(onChange: () => void): () => void {
  const session = audioSessionOf();
  if (session?.addEventListener === undefined) return () => {};
  session.addEventListener("statechange", onChange);
  return () => session.removeEventListener?.("statechange", onChange);
}

/** 주소 끝(#…)을 바꾼다(쪽은 새로 불러오지 않는다). 빈 글이면 지운다. */
function setHash(hash: string) {
  window.history.replaceState(
    null,
    "",
    `${window.location.pathname}${window.location.search}${hash}`,
  );
}

/** 자동 W 라운드의 읽기 몫(speechSynthesis 를 잇는다 — 영어 · 고른 목소리 · 높이 · 빠르기 · 음량). */
function roundSpeechOf(): RoundSpeech | null {
  const synth = synthOf();
  if (synth === undefined) return null;
  return {
    state: () => ({ speaking: synth.speaking, pending: synth.pending }),
    cancel: () => {
      countSynth();
      tryCall(() => synth.cancel());
    },
    speak: (options, handlers) => {
      const utterance = new SpeechSynthesisUtterance(options.text);
      utterance.lang = LANG_OF.A;
      if (options.volume !== undefined) utterance.volume = options.volume;
      if (options.rate !== undefined) utterance.rate = options.rate;
      if (options.pitch !== undefined) utterance.pitch = options.pitch;
      const voice =
        options.prefer === undefined
          ? undefined
          : preferredVoice(synth, options.prefer);
      if (voice !== undefined) utterance.voice = voice;
      utterance.onstart = () => handlers.start(voice?.name ?? "기본");
      utterance.onend = () => handlers.end();
      utterance.onerror = (event) => handlers.error(event.error);
      countSynth();
      synth.speak(utterance);
    },
  };
}

/**
 * A 라운드의 읽기 길 열기: 줄을 비우고 무음 읽기를 부른다(앱 unlockFromGesture 와 같은 글 · 음량 0). 시작 · 끝 알림이 오면 ok,
 * not-allowed 면 누름이 필요하다. iOS 는 누름 밖 첫 speak() 를 사건 없이 버리므로(분석 10.16) 그때는 러너의 상한이 '한 번 더'로 가른다.
 */
function openSynth(
  inGesture: boolean,
  reply: (result: "ok" | "need-gesture" | "failed", detail: string) => void,
) {
  const speech = roundSpeechOf();
  if (speech === null) {
    reply("failed", "no-synthesis");
    return;
  }
  speech.cancel();
  speech.speak(
    { text: UNLOCK_TEXT, volume: UNLOCK_VOLUME },
    {
      start: () => reply("ok", "started"),
      end: () => reply("ok", "ended"),
      error: (code) =>
        reply(
          code === "not-allowed" && !inGesture ? "need-gesture" : "failed",
          code,
        ),
    },
  );
}

function cancelSpeech() {
  const synth = synthOf();
  if (synth === undefined) return;
  countSynth();
  tryCall(() => synth.cancel());
}

/**
 * 이 쪽(문서)을 연 뒤 이 점검 쪽이 speechSynthesis 를 부른 수(speak · cancel). A 라운드는 0 일 때 시작해야 앞 두 길이
 * 'speechSynthesis 를 한 번도 쓰지 않은 상태'다. 문서가 살아 있는 동안 이어지게 모듈에 둔다(새로 고치면 0).
 */
let synthCalls = 0;
function countSynth() {
  synthCalls += 1;
}
function synthCallsNow() {
  return synthCalls;
}

function tryCall(fn: () => void) {
  try {
    fn();
  } catch {
    // 이미 끝난 인식기의 stop · abort 는 브라우저마다 던질 수 있다. 기록은 사건으로 남긴다.
  }
}

function errorFields(error: unknown): { code: string; message: string } {
  if (error instanceof Error)
    return { code: error.name, message: error.message };
  return { code: "unknown", message: String(error) };
}

function readStore(store: "local" | "session", key: string): string | null {
  try {
    return (
      store === "local" ? window.localStorage : window.sessionStorage
    ).getItem(key);
  } catch {
    return null;
  }
}

/** 저장했으면 true. 못 하면(개인 정보 보호 모드 · 한도 넘음) 화면에 알려 탭을 닫기 전에 복사하게 한다(검토 M-4). */
function writeStore(
  store: "local" | "session",
  key: string,
  value: string,
): boolean {
  try {
    (store === "local" ? window.localStorage : window.sessionStorage).setItem(
      key,
      value,
    );
    return true;
  } catch {
    return false;
  }
}

type Line = { tone: "ok" | "error"; text: string } | null;

const bigButton =
  "min-h-20 w-full rounded-2xl border-2 border-neutral-700 bg-white px-5 py-4 text-left font-bold text-2xl disabled:opacity-40";
/** 눈에 띄는 시작 단추. bigButton 에 어두운 바탕을 덧붙이면 bg-white 가 이겨 흰 글씨가 안 보였다(A 라운드 직접 실행 때 발견) — 따로 둔다. */
const primaryButton =
  "min-h-20 w-full rounded-2xl border-2 border-neutral-700 bg-neutral-900 px-5 py-4 text-left font-bold text-2xl text-white disabled:opacity-40";
const sectionClass =
  "space-y-3 rounded-2xl border border-neutral-300 bg-white p-5";

export function MicProbe({ teacherLine }: { teacherLine: TeacherLine | null }) {
  const [ready, setReady] = useState(false);
  const [records, setRecords] = useState<ProbeRecord[]>([]);
  const [env, setEnv] = useState<ProbeEnv | null>(null);
  const [audioSupported, setAudioSupported] = useState(false);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [resetStep, setResetStep] = useState<ResetStep>("as-is");
  const [copyLine, setCopyLine] = useState<Line>(null);
  const [openLine, setOpenLine] = useState<Line>(null);
  const [fallbackText, setFallbackText] = useState<string | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  /** 쉼 타이머(분석 Q1): 앞 듣기가 끝난 때와 지금(performance.now). */
  const [lastEndAt, setLastEndAt] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState(0);
  const runner = useRef<ProbeRunner | null>(null);
  const recordsRef = useRef<ProbeRecord[]>([]);
  const resetRef = useRef<ResetStep>("as-is");
  const teacherRef = useRef(teacherLine);
  /** 자동 측정(fix 4)의 진행 · 끝 알림과 서버 로그 보냄 · 실패 수. */
  const [autoProgress, setAutoProgress] = useState<AutoProgress | null>(null);
  const [autoDone, setAutoDone] = useState(false);
  const [logStats, setLogStats] = useState<LogStats>({ sent: 0, failed: 0 });
  /** fix 6: W 읽기 켬 · 끔, '읽기 제약 풀기' 결과, WebAudio 소리 상태. */
  const [decoySpeak, setDecoySpeak] = useState(true);
  const decoySpeakRef = useRef(true);
  const [unlockLog, setUnlockLog] = useState<UnlockLog | null>(null);
  const [beepState, setBeepState] = useState<string | null>(null);
  /** fix 7: 자동 W 라운드가 화면에 보일 것(null 이면 라운드 없음). */
  const [roundView, setRoundView] = useState<RoundView | null>(null);
  /** fix 8: 자동 W 라운드 2 가 화면에 보일 것(null 이면 라운드 2 없음). */
  const [round2View, setRound2View] = useState<Round2View | null>(null);
  /** A 라운드가 화면에 보일 것 · 길마다 도는 횟수 · 이 쪽에서 speechSynthesis 를 부른 수(0 이 아니면 새로 고침 안내). */
  const [roundAView, setRoundAView] = useState<ARoundView | null>(null);
  const [aCount, setACount] = useState<number>(A_COUNT_DEFAULT);
  const [synthUsed, setSynthUsed] = useState(0);
  /** V 라운드가 화면에 보일 것 · 회차 표지(쪽을 새로 불러온 뒤에도 같은 회차) · V6 몫의 숨김 수 · 무음 모드 답 · 'apple' 을 말했는지의 답. */
  const [vScreen, setVScreen] = useState<VScreen | null>(null);
  const vRun = useRef("");
  const vHidden = useRef(0);
  const vSilent = useRef<VSilent | null>(null);
  const vSaid = useRef<VSaid | null>(null);
  const envRef = useRef<ProbeEnv | null>(null);
  const dRound = useDRound({
    createRecognition: () => {
      const { ctor } = recognitionCtor();
      return ctor === undefined ? null : new ctor();
    },
    speech: roundSpeechOf,
    env: () => envRef.current,
    send: (body) => postLog(body, countLog),
  });
  const sRound = useSRound({
    createRecognition: () => {
      const { ctor } = recognitionCtor();
      return ctor === undefined ? null : new ctor();
    },
    speech: roundSpeechOf,
    env: () => envRef.current,
    send: (body, reply) =>
      postLog(body, (ok) => {
        countLog(ok);
        reply(ok);
      }),
  });
  const lRound = useLRound({
    createRecognition: () => {
      const { ctor } = recognitionCtor();
      return ctor === undefined ? null : new ctor();
    },
    env: () => envRef.current,
    teacher: teacherLine?.key ?? null,
    send: (body, reply) =>
      postLog(body, (ok) => {
        countLog(ok);
        reply(ok);
      }),
  });
  useEffect(() => {
    envRef.current = env;
  }, [env]);

  useEffect(() => {
    const forceNew = window.location.hash === NEW_TAB_HASH;
    const newTab = forceNew || readStore("session", NEWTAB_KEY) === "1";
    const mark = tabMarkOf(
      readStore("session", TAB_KEY),
      forceNew,
      randomTabId,
    );
    writeStore("session", TAB_KEY, mark.tabId);
    if (forceNew) {
      writeStore("session", NEWTAB_KEY, "1");
      // 새로 고침하면 같은 표지(처음 연 쪽 아님)로 읽히게 주소 끝을 지운다
      window.history.replaceState(
        null,
        "",
        window.location.pathname + window.location.search,
      );
    }
    // V 라운드: 쪽을 새로 불러온 뒤 V6 을 잇는다(끝나거나 멈출 때 주소 끝을 지운다)
    const vResume = vRunOfHash(window.location.hash);
    if (vResume !== null) {
      vRun.current = vResume;
      setVScreen({ kind: "resume" });
    }
    const load = (Number(readStore("local", LOAD_KEY)) || 0) + 1;
    writeStore("local", LOAD_KEY, String(load));
    const navigationType = navigationTypeOf();
    const stored = parseStored(readStore("local", RECORDS_KEY));
    recordsRef.current = stored;
    setRecords(stored);
    const initialReset: ResetStep = newTab ? "new-tab" : "as-is";
    resetRef.current = initialReset;
    setResetStep(initialReset);
    setAudioSupported(audioContextCtor() !== undefined);
    setEnv({
      userAgent: navigator.userAgent,
      platform: navigator.platform,
      maxTouchPoints: navigator.maxTouchPoints,
      device: deviceKindOf({
        userAgent: navigator.userAgent,
        platform: navigator.platform,
        maxTouchPoints: navigator.maxTouchPoints,
      }),
      micPermission: "-",
      visibility: document.visibilityState,
      audioSessionType: audioSessionOf()?.type ?? null,
      recognition: recognitionCtor().name,
      tabId: mark.tabId,
      tabFirstLoad: mark.firstLoad,
      newTab,
      navigationType,
      openedAt: new Date().toISOString(),
      load,
      webAudioState: null,
    });
    const patchEnv = (patch: Partial<ProbeEnv>) =>
      setEnv((prev) => (prev === null ? prev : { ...prev, ...patch }));

    const current = new ProbeRunner(
      {
        load,
        tabId: mark.tabId,
        tabFirstLoad: mark.firstLoad,
        navigationType,
        resetStep: () => resetRef.current,
        teacherLine: teacherRef.current,
        decoySpeak: () => decoySpeakRef.current,
      },
      {
        status: setStatus,
        finish: (record) => {
          // 다른 탭이 쓴 기록과 합친다(저장소가 정본). 저장소를 못 읽으면 이 쪽의 기록에 붙인다
          const raw = readStore("local", RECORDS_KEY);
          const base = raw === null ? recordsRef.current : parseStored(raw);
          const next = appendRecord(base, record);
          setSaveFailed(
            !writeStore("local", RECORDS_KEY, JSON.stringify(next)),
          );
          recordsRef.current = next;
          setRecords(next);
          // 서버 로그(손으로 누른 기록도 같다). 들은 글은 길이만 간다
          const logEnv = envRef.current;
          if (logEnv !== null) {
            postLog(recordLogOf(record, logEnv), (ok) =>
              setLogStats((prev) => nextLogStats(prev, ok)),
            );
          }
        },
        webAudio: (state) => patchEnv({ webAudioState: state }),
        session: (type) => patchEnv({ audioSessionType: type }),
        lastEnd: setLastEndAt,
        unlock: setUnlockLog,
        beep: setBeepState,
      },
    );
    runner.current = current;
    if (recognitionCtor().ctor === undefined) {
      setStatus({ kind: "no-recognition" });
    }

    // 마이크 권한(분석 P1). Safari 가 이 이름을 모르면 '-' 그대로
    let alive = true;
    let permission: PermissionStatus | undefined;
    const permissions = (navigator as { permissions?: Permissions })
      .permissions;
    if (typeof permissions?.query === "function") {
      permissions
        .query({ name: "microphone" as PermissionName })
        .then((state) => {
          if (!alive) return;
          permission = state;
          patchEnv({ micPermission: state.state });
          state.onchange = () => patchEnv({ micPermission: state.state });
        })
        .catch(() => undefined);
    }
    const onVisibility = () => {
      current.note(document.hidden ? "hidden" : "visible");
      patchEnv({ visibility: document.visibilityState });
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key !== RECORDS_KEY) return;
      const next = parseStored(event.newValue);
      recordsRef.current = next;
      setRecords(next);
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("storage", onStorage);
    const tick = window.setInterval(() => {
      setNowMs(performance.now());
      setSynthUsed(synthCallsNow());
    }, 250);
    setReady(true);
    return () => {
      alive = false;
      window.clearInterval(tick);
      if (permission !== undefined) permission.onchange = null;
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("storage", onStorage);
      current.dispose();
      runner.current = null;
    };
  }, []);

  const round1Running = roundView !== null && roundView.kind !== "done";
  const round2Running = round2View !== null && round2View.kind !== "done";
  const roundARunning = roundAView !== null && roundAView.kind !== "done";
  const roundVRunning = vScreen !== null && vScreen.kind !== "done";
  const roundRunning =
    round1Running ||
    round2Running ||
    roundARunning ||
    roundVRunning ||
    dRound.holds;
  const busy =
    roundRunning ||
    sRound.holds ||
    lRound.holds ||
    autoProgress !== null ||
    status.kind === "speaking" ||
    status.kind === "pausing" ||
    status.kind === "await-press" ||
    status.kind === "decoy" ||
    status.kind === "listening";
  const canPressNow =
    status.kind === "await-press" ||
    (status.kind === "speaking" && status.pressable);
  /** S · S2 세션이 도는 동안만 '세션 중 읽기'를 켠다(U-2 — 다른 전략 단추는 듣는 동안 꺼져 있다). */
  const canSpeakInSession =
    status.kind === "listening" && CONTINUOUS_SESSION.includes(status.strategy);
  const newTab = env?.newTab === true;
  const shown: readonly Strategy[] = newTab ? ["M"] : BUTTON_STRATEGIES;
  const pauseSeconds =
    lastEndAt === null
      ? null
      : Math.max(0, Math.floor((nowMs - lastEndAt) / 1000));
  const summary = summaryOf(records);
  const rows = records.map(rowOf).reverse();
  const last = rows[0];

  function disabledOf(strategy: Strategy): boolean {
    if (!ready || busy || env === null) return true;
    if (strategy === "M" && !newTab) return false;
    if (status.kind === "no-recognition") return true;
    if (strategy === "K") return !audioSupported;
    if (sessionTypeOf(strategy) !== undefined) {
      return env.audioSessionType === null;
    }
    return false;
  }

  function pressStrategy(strategy: Strategy) {
    if (strategy === "M" && !newTab) {
      // 새 탭(opener 없이 — 같은 탭 묶음 상태를 나누지 않게). 막히면 아무것도 열리지 않는다
      window.open(
        `${window.location.pathname}${window.location.search}${NEW_TAB_HASH}`,
        "_blank",
        "noopener",
      );
      setOpenLine({ tone: "ok", text: MIC_TEXT.newTabOpened });
      return;
    }
    runner.current?.press(strategy);
  }

  async function copy() {
    if (env === null) return;
    const text = copyTextOf(records, env);
    try {
      await navigator.clipboard.writeText(text);
      setCopyLine({ tone: "ok", text: MIC_TEXT.copied });
      setFallbackText(null);
    } catch {
      setCopyLine({ tone: "error", text: MIC_TEXT.copyFailed });
      setFallbackText(text);
    }
  }

  function clear() {
    setSaveFailed(!writeStore("local", RECORDS_KEY, "[]"));
    recordsRef.current = [];
    setRecords([]);
    setFallbackText(null);
    setCopyLine({ tone: "ok", text: MIC_TEXT.cleared });
  }

  function countLog(ok: boolean) {
    setLogStats((prev) => nextLogStats(prev, ok));
  }

  function startAuto() {
    setAutoDone(false);
    runner.current?.startAuto(autoPlanOf(), randomTabId(), {
      progress: setAutoProgress,
      done: (autoRun, hiddenCount) => {
        setAutoDone(true);
        const logEnv = envRef.current;
        if (logEnv !== null) {
          postLog(
            summaryLogOf(recordsRef.current, logEnv, autoRun, hiddenCount),
            countLog,
          );
        }
      },
    });
  }

  /** V 라운드의 로그 몸을 보낸다(몫이 끝날 때 · 끝 물음에 답한 뒤). */
  function postV(
    part: VPart,
    result: { hidden: number; stopped: boolean; failed: string | null },
    osVersion = "",
  ) {
    const logEnv = envRef.current;
    if (logEnv === null) return;
    postLog(
      vLogOf(recordsRef.current, logEnv, {
        autoRun: vRun.current,
        part,
        ...result,
        silent: vSilent.current,
        said: vSaid.current,
        osVersion,
      }),
      countLog,
    );
  }

  function startRoundV(part: VPart) {
    setAutoDone(false);
    setRoundView(null);
    setRound2View(null);
    setRoundAView(null);
    if (part === "main") vRun.current = randomTabId();
    vSilent.current = null;
    vSaid.current = null;
    // 이 누름 안에서 AudioContext 를 연다(러너의 start 가 같은 호출 안에서 부른다)
    runner.current?.startRoundV(vRun.current, part, {
      view: setVScreen,
      done: (result) => {
        vHidden.current = result.hidden;
        if (part === "main" || result.stopped) postV(part, result);
        if (result.stopped) return;
        setVScreen({ kind: part === "main" ? "reload" : "silent" });
      },
    });
  }

  function stopRoundV() {
    runner.current?.stopNow();
    setHash("");
    setVScreen(null);
  }

  function finishRoundV(osVersion: string) {
    postV(
      "again",
      { hidden: vHidden.current, stopped: false, failed: null },
      osVersion,
    );
    setHash("");
    setVScreen({
      kind: "done",
      verdict: vVerdictOf(vRowsOf(recordsRef.current, vRun.current), {
        silent: vSilent.current,
        said: vSaid.current,
      }),
    });
  }

  function startRoundA() {
    setAutoDone(false);
    setVScreen(null);
    setRoundView(null);
    setRound2View(null);
    setRoundAView({ kind: "wait" });
    // 이 누름 안에서 AudioContext 를 연다(러너의 start 가 같은 호출 안에서 부른다)
    runner.current?.startRoundA(randomTabId(), aCount, {
      view: setRoundAView,
      measured: (autoRun, report) => {
        const logEnv = envRef.current;
        if (logEnv !== null) {
          postLog(aFormatLogOf(logEnv, autoRun, report), countLog);
        }
      },
      done: (autoRun, hidden, stopped, report) => {
        const logEnv = envRef.current;
        if (logEnv !== null) {
          postLog(
            aLogOf(
              recordsRef.current,
              logEnv,
              autoRun,
              hidden,
              stopped,
              report,
            ),
            countLog,
          );
          // 차례 줄은 길어서 따로(한 몸이 상한 안에 들게 나눠) 보낸다
          for (const body of aStepLogsOf(recordsRef.current, autoRun)) {
            postLog(body, countLog);
          }
        }
      },
    });
  }

  function startRound2() {
    setAutoDone(false);
    setVScreen(null);
    setRoundView(null);
    setRoundAView(null);
    setRound2View({ kind: "wait" });
    runner.current?.startRound2(randomTabId(), {
      view: setRound2View,
      done: (autoRun, hidden, stopped) => {
        const logEnv = envRef.current;
        if (logEnv !== null) {
          postLog(
            round2LogOf(recordsRef.current, logEnv, autoRun, hidden, stopped),
            countLog,
          );
        }
      },
    });
  }

  function startRound() {
    setAutoDone(false);
    setVScreen(null);
    setRound2View(null);
    setRoundAView(null);
    setRoundView({ kind: "wait" });
    runner.current?.startRound(randomTabId(), {
      view: setRoundView,
      done: (autoRun, hidden, stopped) => {
        const logEnv = envRef.current;
        if (logEnv !== null) {
          postLog(
            roundLogOf(recordsRef.current, logEnv, autoRun, hidden, stopped),
            countLog,
          );
        }
      },
    });
  }

  function pickReset(value: string) {
    const step = RESET_STEPS.find((s) => s === value) ?? "as-is";
    resetRef.current = step;
    setResetStep(step);
  }

  const startDisabled = !ready || busy || status.kind === "no-recognition";
  const roundLSection = !newTab && !roundRunning && (
    <LSection
      round={lRound}
      ready={ready && !busy}
      canListen={status.kind !== "no-recognition"}
    />
  );
  const roundSSection = !newTab && !roundRunning && (
    <SSection
      round={sRound}
      ready={ready && !busy}
      canListen={status.kind !== "no-recognition"}
    />
  );
  // 도는 라운드가 없거나 D 가 다른 라운드를 막는 동안(도는 중 · 끝나지 않은 듣기가 남음)만 보인다
  const roundDSection = !newTab && (!roundRunning || dRound.holds) && (
    <DSection
      round={dRound}
      ready={ready && !busy}
      canListen={status.kind !== "no-recognition"}
    />
  );
  const roundVSection = !newTab &&
    !dRound.holds &&
    !round1Running &&
    !round2Running &&
    !roundARunning && (
      <VSection
        screen={vScreen}
        startDisabled={
          vScreen?.kind === "resume"
            ? !ready || status.kind === "no-recognition"
            : startDisabled
        }
        synthUsed={synthUsed}
        onStart={() => startRoundV("main")}
        onReady={() => runner.current?.readyRoundV()}
        onAnswer={(answer) => runner.current?.answerRoundV(answer)}
        onCompare={(value) => runner.current?.compareRoundV(value)}
        onRedo={(again) => runner.current?.redoRoundV(again)}
        onReload={() => {
          setHash(vHashOf(vRun.current));
          window.location.reload();
        }}
        onResume={() => startRoundV("again")}
        onSilent={(silent) => {
          vSilent.current = silent;
          // 진짜에 결과가 없는 차례가 있을 때만, 말했는지를 한 번 묻는다
          const asks = vAsksSaid(vRowsOf(recordsRef.current, vRun.current));
          setVScreen({ kind: asks ? "said" : "version" });
        }}
        onSaid={(said) => {
          vSaid.current = said;
          setVScreen({ kind: "version" });
        }}
        onVersion={finishRoundV}
        onStop={stopRoundV}
      />
    );
  const roundASection = !newTab &&
    !dRound.holds &&
    !round1Running &&
    !round2Running &&
    !roundVRunning && (
      <section className={sectionClass} data-testid="mic-round-a">
        {!roundARunning && (
          <>
            {synthUsed > 0 && (
              <>
                <p
                  role="alert"
                  data-testid="mic-round-a-synth-used"
                  className="font-bold text-2xl"
                >
                  {MIC_TEXT.roundASynthUsed(synthUsed)}
                </p>
                <button
                  type="button"
                  className={primaryButton}
                  onClick={() => window.location.reload()}
                >
                  {MIC_TEXT.roundAReload}
                </button>
              </>
            )}
            <button
              type="button"
              data-testid="mic-round-a-start"
              className={synthUsed > 0 ? bigButton : primaryButton}
              disabled={startDisabled}
              onClick={startRoundA}
            >
              {synthUsed > 0
                ? MIC_TEXT.roundAStartAnyway
                : MIC_TEXT.roundAStart}
            </button>
            <fieldset className="flex flex-wrap items-center gap-3">
              <legend className="font-bold text-xl">
                {MIC_TEXT.roundACountLabel}
              </legend>
              {A_COUNTS.map((count) => (
                <button
                  key={count}
                  type="button"
                  aria-pressed={aCount === count}
                  data-testid={`mic-round-a-count-${count}`}
                  className={`min-h-14 rounded-2xl border-2 border-neutral-700 px-4 py-2 font-bold text-xl ${
                    aCount === count ? "bg-neutral-900 text-white" : "bg-white"
                  }`}
                  disabled={startDisabled}
                  onClick={() => setACount(count)}
                >
                  {MIC_TEXT.roundACount(count, aEstimateMinutes(count))}
                </button>
              ))}
            </fieldset>
            <p className="text-xl">{MIC_TEXT.roundAGuide}</p>
          </>
        )}
        {roundAView?.kind === "ask" && (
          <fieldset className="space-y-3">
            <legend className="py-4 text-center font-bold text-5xl">
              {MIC_TEXT.roundAAsk}
            </legend>
            {A_HEARD.map((heard) => (
              <button
                key={heard}
                type="button"
                data-testid={`mic-round-a-heard-${heard}`}
                className={`${primaryButton} min-h-28 text-center text-4xl`}
                onClick={() => runner.current?.answerRoundA(heard)}
              >
                {MIC_TEXT.roundAHeard[heard]}
              </button>
            ))}
          </fieldset>
        )}
        {roundAView?.kind === "ask-volume" && (
          <fieldset className="space-y-3">
            <legend className="py-4 text-center font-bold text-5xl">
              {MIC_TEXT.roundAAskVolume}
            </legend>
            {A_VOLUME.map((volume) => (
              <button
                key={volume}
                type="button"
                data-testid={`mic-round-a-volume-${volume}`}
                className={`${primaryButton} min-h-28 text-center text-4xl`}
                onClick={() => runner.current?.answerVolumeRoundA(volume)}
              >
                {MIC_TEXT.roundAVolume[volume]}
              </button>
            ))}
          </fieldset>
        )}
        {roundAView !== null &&
          roundAView.kind !== "tap" &&
          roundAView.kind !== "ask" &&
          roundAView.kind !== "ask-volume" && (
            <p
              role="status"
              data-testid="mic-round-a-view"
              data-kind={roundAView.kind}
              className={
                roundAView.kind === "say"
                  ? "py-10 text-center font-bold text-7xl leading-tight"
                  : "py-6 text-center font-bold text-5xl"
              }
            >
              {roundAText(roundAView, nowMs)}
            </p>
          )}
        {roundAView?.kind === "tap" && (
          <>
            <button
              type="button"
              data-testid="mic-round-a-tap"
              className="min-h-48 w-full rounded-2xl border-4 border-neutral-900 bg-neutral-900 px-5 py-8 text-center font-bold text-6xl text-white"
              onClick={() => runner.current?.resumeRoundA()}
            >
              {MIC_TEXT.roundATap}
            </button>
            <p role="status" className="text-center text-2xl">
              {MIC_TEXT.roundATapNote(A_VIA_LABEL[roundAView.via])}
            </p>
          </>
        )}
        {roundAView?.kind === "done" && (
          <>
            <p
              data-testid="mic-round-a-line"
              className="break-words font-bold text-xl"
            >
              {roundAView.line}
            </p>
            <button
              type="button"
              className={bigButton}
              disabled={env === null}
              onClick={() => void copy()}
            >
              {MIC_TEXT.copy}
            </button>
          </>
        )}
        {roundARunning && (
          <button
            type="button"
            className={`${bigButton} bg-neutral-200`}
            onClick={() => runner.current?.stopNow()}
          >
            {MIC_TEXT.stop}
          </button>
        )}
      </section>
    );

  const round2Section = !newTab &&
    !dRound.holds &&
    !round1Running &&
    !roundARunning &&
    !roundVRunning && (
      <section className={sectionClass} data-testid="mic-round2">
        {!round2Running && (
          <>
            <button
              type="button"
              data-testid="mic-round2-start"
              className={primaryButton}
              disabled={!ready || busy || status.kind === "no-recognition"}
              onClick={startRound2}
            >
              {MIC_TEXT.round2Start}
            </button>
            <p className="text-xl">{MIC_TEXT.round2Guide}</p>
          </>
        )}
        {round2View !== null && (
          <p
            role="status"
            data-testid="mic-round2-view"
            data-kind={round2View.kind}
            className={
              round2View.kind === "say"
                ? "py-10 text-center font-bold text-7xl leading-tight"
                : "py-6 text-center font-bold text-5xl"
            }
          >
            {round2Text(round2View, nowMs)}
          </p>
        )}
        {round2View?.kind === "done" && (
          <>
            <p data-testid="mic-round2-line" className="font-bold text-2xl">
              {round2View.line}
            </p>
            <button
              type="button"
              className={bigButton}
              disabled={env === null}
              onClick={() => void copy()}
            >
              {MIC_TEXT.copy}
            </button>
          </>
        )}
        {round2Running && (
          <button
            type="button"
            className={`${bigButton} bg-neutral-200`}
            onClick={() => runner.current?.stopNow()}
          >
            {MIC_TEXT.stop}
          </button>
        )}
      </section>
    );

  const roundSection = !newTab &&
    !dRound.holds &&
    !round2Running &&
    !roundARunning &&
    !roundVRunning && (
      <section className={sectionClass} data-testid="mic-round">
        {!round1Running && (
          <>
            <button
              type="button"
              data-testid="mic-round-start"
              className={primaryButton}
              disabled={!ready || busy || status.kind === "no-recognition"}
              onClick={startRound}
            >
              {MIC_TEXT.roundStart}
            </button>
            <p className="text-xl">{MIC_TEXT.roundGuide}</p>
          </>
        )}
        {roundView !== null && (
          <p
            role="status"
            data-testid="mic-round-view"
            data-kind={roundView.kind}
            className={
              roundView.kind === "say"
                ? "py-10 text-center font-bold text-7xl leading-tight"
                : "py-6 text-center font-bold text-5xl"
            }
          >
            {roundText(roundView, nowMs)}
          </p>
        )}
        {roundView?.kind === "done" && (
          <button
            type="button"
            className={bigButton}
            disabled={env === null}
            onClick={() => void copy()}
          >
            {MIC_TEXT.copy}
          </button>
        )}
        {round1Running && (
          <button
            type="button"
            className={`${bigButton} bg-neutral-200`}
            onClick={() => runner.current?.stopNow()}
          >
            {MIC_TEXT.stop}
          </button>
        )}
      </section>
    );

  if (sRound.holds || lRound.holds) {
    return (
      <main
        data-testid="mic-probe"
        data-ready={ready ? "true" : undefined}
        className="mx-auto max-w-4xl space-y-5 bg-neutral-50 p-5 text-lg text-neutral-900"
      >
        {lRound.holds ? roundLSection : roundSSection}
      </main>
    );
  }

  if (roundRunning) {
    // 라운드가 도는 동안은 큰 글씨 한 줄과 '멈추기'만 보인다(X-2 — 그 밖의 안내 글을 없앤다)
    return (
      <main
        data-testid="mic-probe"
        data-ready={ready ? "true" : undefined}
        className="mx-auto max-w-4xl space-y-5 bg-neutral-50 p-5 text-lg text-neutral-900"
      >
        {roundDSection}
        {roundVSection}
        {roundASection}
        {round2Section}
        {roundSection}
      </main>
    );
  }

  return (
    <main
      data-testid="mic-probe"
      data-ready={ready ? "true" : undefined}
      className="mx-auto max-w-4xl space-y-5 bg-neutral-50 p-5 text-lg text-neutral-900"
    >
      <h1 className="font-bold text-3xl">
        {MIC_TEXT.title}
        {newTab && (
          <span
            data-testid="mic-newtab-mark"
            className="ml-3 rounded-lg bg-neutral-900 px-3 py-1 text-white"
          >
            {MIC_TEXT.newTabMark}
          </span>
        )}
      </h1>

      {roundLSection}

      {roundSSection}

      {roundDSection}

      {roundVSection}

      {roundASection}

      {round2Section}

      {roundSection}

      {!newTab && (
        <section className={sectionClass} data-testid="mic-auto">
          <button
            type="button"
            className={primaryButton}
            disabled={!ready || busy || status.kind === "no-recognition"}
            onClick={startAuto}
          >
            {MIC_TEXT.autoStart}
          </button>
          <p className="text-xl">{MIC_TEXT.autoGuide}</p>
          {autoProgress !== null && (
            <p data-testid="mic-auto-progress" className="font-bold text-3xl">
              {autoText(autoProgress, nowMs)}
            </p>
          )}
          {autoDone && (
            <p data-testid="mic-auto-done" className="font-bold text-3xl">
              {MIC_TEXT.autoDone}
            </p>
          )}
        </section>
      )}

      <section className={sectionClass}>
        {newTab && <p className="font-bold text-2xl">{MIC_TEXT.newTabGuide}</p>}
        <p className="font-bold text-2xl">{MIC_TEXT.guide}</p>
        <p className="text-xl">{MIC_TEXT.pressGuide}</p>
        <p className="text-xl">{MIC_TEXT.reloadGuide}</p>
      </section>

      <section className={sectionClass} data-testid="mic-env">
        <h2 className="font-semibold text-xl">{MIC_TEXT.envHeading}</h2>
        {env !== null && (
          <ul className="space-y-1 break-all text-base">
            <li>
              {MIC_TEXT.device}: {env.device} · {MIC_TEXT.platform}{" "}
              {env.platform} · {MIC_TEXT.touchPoints} {env.maxTouchPoints}
            </li>
            <li data-testid="mic-permission">
              {MIC_TEXT.micPermission}: {env.micPermission}
            </li>
            <li>
              {MIC_TEXT.tab}: {env.tabId} · {MIC_TEXT.tabFirst}:{" "}
              {env.tabFirstLoad ? MIC_TEXT.yes : MIC_TEXT.no}
              {env.newTab ? ` · ${MIC_TEXT.newTabMark}` : ""}
            </li>
            <li>{MIC_TEXT.tabNote}</li>
            <li>
              {MIC_TEXT.navigation}: {env.navigationType} · {MIC_TEXT.openedAt}:{" "}
              {env.openedAt} · {MIC_TEXT.load}: {env.load}
            </li>
            <li>
              {MIC_TEXT.visibility}: {env.visibility} · {MIC_TEXT.audioSession}:{" "}
              {env.audioSessionType ?? MIC_TEXT.none} · {MIC_TEXT.recognition}:{" "}
              {env.recognition}
            </li>
            <li data-testid="mic-log-stats">
              {MIC_TEXT.logStats(logStats.sent, logStats.failed)}
            </li>
            <li data-testid="mic-webaudio">
              {MIC_TEXT.webAudio}: {env.webAudioState ?? MIC_TEXT.webAudioOff}
            </li>
            <li>
              {MIC_TEXT.userAgent}: {env.userAgent}
            </li>
          </ul>
        )}
        {env?.webAudioState != null && (
          <button
            type="button"
            className="min-h-14 rounded-xl border border-neutral-500 bg-neutral-100 px-4 py-2 text-lg disabled:opacity-40"
            disabled={busy}
            onClick={() => runner.current?.stopWebAudio()}
          >
            {MIC_TEXT.webAudioStop}
          </button>
        )}
      </section>

      <section className={sectionClass}>
        <p data-testid="mic-pause" className="font-bold text-4xl">
          {pauseSeconds === null
            ? MIC_TEXT.pauseNone
            : MIC_TEXT.pause(pauseSeconds)}
        </p>
        <p className="text-base">{MIC_TEXT.pauseNote}</p>
      </section>

      <section className={sectionClass}>
        <label className="block space-y-2">
          <span className="font-semibold text-xl">{MIC_TEXT.resetLabel}</span>
          <select
            data-testid="mic-reset"
            className="block min-h-14 w-full rounded-xl border-2 border-neutral-700 bg-white px-4 text-2xl"
            value={resetStep}
            disabled={busy}
            onChange={(event) => pickReset(event.currentTarget.value)}
          >
            {RESET_STEPS.map((step) => (
              <option key={step} value={step}>
                {MIC_TEXT.reset[step]}
              </option>
            ))}
          </select>
        </label>
      </section>

      <section className="space-y-3">
        {!newTab && (
          <>
            <button
              type="button"
              data-testid="mic-unlock"
              className={bigButton}
              disabled={!ready || busy}
              onClick={() => runner.current?.unlockSpeech()}
            >
              {MIC_TEXT.unlock}
            </button>
            <p role="status" data-testid="mic-unlock-line">
              {unlockLog === null
                ? ""
                : MIC_TEXT.unlockLine(
                    unlockLog.started,
                    unlockLog.ended,
                    unlockLog.error,
                  )}
            </p>
            <button
              type="button"
              data-testid="mic-decoy-speak"
              aria-pressed={decoySpeak}
              className={bigButton}
              disabled={busy}
              onClick={() => {
                decoySpeakRef.current = !decoySpeak;
                setDecoySpeak(!decoySpeak);
              }}
            >
              {MIC_TEXT.decoySpeakToggle(decoySpeak)}
            </button>
          </>
        )}
        {shown.map((strategy) => (
          <button
            key={strategy}
            type="button"
            className={bigButton}
            disabled={disabledOf(strategy)}
            onClick={() => pressStrategy(strategy)}
          >
            {newTab && strategy === "M"
              ? MIC_TEXT.newTabListen
              : MIC_TEXT.strategy[strategy]}
          </button>
        ))}
        <p role="status" data-testid="mic-open-line">
          {openLine?.text ?? ""}
        </p>
        <button
          type="button"
          data-testid="mic-press-now"
          className={`${bigButton} ${canPressNow ? "bg-neutral-900 text-white" : ""}`}
          disabled={!canPressNow}
          onClick={() => runner.current?.pressNow()}
        >
          {MIC_TEXT.pressNow}
        </button>
        <button
          type="button"
          data-testid="mic-speak-in-session"
          className={`${bigButton} ${canSpeakInSession ? "bg-neutral-900 text-white" : ""}`}
          disabled={!canSpeakInSession}
          onClick={() => runner.current?.speakInSession()}
        >
          {MIC_TEXT.speakInSession}
        </button>
        <button
          type="button"
          data-testid="mic-beep"
          className={bigButton}
          disabled={!ready}
          onClick={() => runner.current?.beep()}
        >
          {MIC_TEXT.beep}
        </button>
        <p role="status" data-testid="mic-beep-line">
          {beepState === null ? "" : MIC_TEXT.beepLine(beepState)}
        </p>
        <button
          type="button"
          className={`${bigButton} bg-neutral-200`}
          disabled={!busy}
          onClick={() => runner.current?.stopNow()}
        >
          {MIC_TEXT.stop}
        </button>
      </section>

      <section className={sectionClass}>
        <p
          role="status"
          data-testid="mic-status"
          className="font-bold text-2xl"
        >
          {statusText(status)}
        </p>
        {last !== undefined && (
          <p data-testid="mic-last" className="text-2xl">
            {last.strategy} ·{" "}
            {last.finalText || last.heardText
              ? MIC_TEXT.lastHeard(last.finalText || last.heardText)
              : MIC_TEXT.lastNothing}
          </p>
        )}
      </section>

      <section className={sectionClass}>
        <h2 className="font-semibold text-xl">{MIC_TEXT.summaryHeading}</h2>
        <table data-testid="mic-summary" className="w-full text-left text-xl">
          <thead>
            <tr>
              {SUMMARY_COLUMNS.map((c) => (
                <th key={c} className="pr-4">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {summary.map((s) => (
              <tr key={s.strategy}>
                {summaryCells(s).map((text, i) => (
                  <td key={SUMMARY_COLUMNS[i]} className="pr-4">
                    {text}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className={sectionClass}>
        <h2 className="font-semibold text-xl">{MIC_TEXT.recordsHeading}</h2>
        <p className="text-base">{MIC_TEXT.recordsNote}</p>
        {rows.length === 0 ? (
          <p>{MIC_TEXT.noRecords}</p>
        ) : (
          <div className="overflow-x-auto">
            <table data-testid="mic-records" className="text-left text-base">
              <thead>
                <tr>
                  {ROW_COLUMNS.map((c) => (
                    <th key={c} className="whitespace-nowrap pr-3">
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr
                    key={row.id}
                    className={row.success ? "" : "text-red-800"}
                  >
                    {rowCells(row).map((text, i) => (
                      <td
                        key={ROW_COLUMNS[i]}
                        className="whitespace-nowrap pr-3"
                      >
                        {text}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            className={bigButton}
            disabled={!ready || env === null}
            onClick={() => void copy()}
          >
            {MIC_TEXT.copy}
          </button>
          <button
            type="button"
            className="min-h-14 rounded-xl border border-neutral-500 bg-neutral-100 px-4 py-2 text-lg disabled:opacity-40"
            disabled={busy || records.length === 0}
            onClick={clear}
          >
            {MIC_TEXT.clear}
          </button>
        </div>
        {saveFailed && (
          <p data-testid="mic-save-failed" className="font-bold text-red-800">
            {MIC_TEXT.saveFailed}
          </p>
        )}
        <p
          role="status"
          data-testid="mic-copy-line"
          data-tone={copyLine?.tone}
          className={copyLine?.tone === "error" ? "font-bold text-red-800" : ""}
        >
          {copyLine?.text ?? ""}
        </p>
        {fallbackText !== null && (
          <textarea
            data-testid="mic-copy-fallback"
            readOnly
            rows={10}
            value={fallbackText}
            onFocus={(event) => event.currentTarget.select()}
            className="w-full rounded-lg border border-neutral-400 p-2 font-mono text-sm"
          />
        )}
      </section>
    </main>
  );
}

/** 자동 W 라운드가 보일 글(X-2): 낱말 · 기다려요 · 준비 중 남은 초 · 끝났어요 n/m. */
function roundText(view: RoundView, nowMs: number): string {
  switch (view.kind) {
    case "say":
      return view.word === "apple" ? MIC_TEXT.roundSay : MIC_TEXT.roundSayNext;
    case "wait":
      return MIC_TEXT.roundWait;
    case "rest":
      return MIC_TEXT.roundRest(
        Math.max(0, Math.ceil((view.until - nowMs) / 1000)),
      );
    case "done":
      return MIC_TEXT.roundDone(view.n, view.m);
  }
}

/** 자동 A 라운드가 보일 글: 낱말 · 기다려요 · 쉬는 중 남은 초 · 끝났어요('한 번 더' · 물음은 단추로 따로 보인다). */
function roundAText(view: ARoundView, nowMs: number): string {
  switch (view.kind) {
    case "say":
      return MIC_TEXT.roundSay;
    case "rest":
      return MIC_TEXT.round2Rest(
        Math.max(0, Math.ceil((view.until - nowMs) / 1000)),
      );
    case "wait":
    case "tap":
    case "ask":
    case "ask-volume":
      return MIC_TEXT.roundWait;
    case "after":
      return MIC_TEXT.roundAAfter(view.n);
    case "done":
      return MIC_TEXT.roundADone;
  }
}

function round2Text(view: Round2View, nowMs: number): string {
  switch (view.kind) {
    case "say":
      return view.word === "apple" ? MIC_TEXT.roundSay : MIC_TEXT.roundSayNext;
    case "wait":
      return MIC_TEXT.roundWait;
    case "rest":
      return MIC_TEXT.round2Rest(
        Math.max(0, Math.ceil((view.until - nowMs) / 1000)),
      );
    case "done":
      return MIC_TEXT.round2Done;
  }
}

/** 자동 측정 진행 한 줄: 차례 · 전략(지금 한 일) · 다음까지 남은 초 또는 '도는 중'. */
function autoText(progress: AutoProgress, nowMs: number): string {
  const { step } = progress;
  const label =
    step.kind === "webaudio-off"
      ? MIC_TEXT.autoWebAudioOff
      : step.resetStep === "as-is"
        ? step.strategy
        : `${step.strategy}(${MIC_TEXT.reset[step.resetStep]})`;
  const head = MIC_TEXT.autoStep(progress.index + 1, progress.total, label);
  if (progress.nextAt === null) return `${head} · ${MIC_TEXT.autoRunning}`;
  const left = Math.max(0, Math.ceil((progress.nextAt - nowMs) / 1000));
  return `${head} · ${MIC_TEXT.autoWait(left)}`;
}

function statusText(status: Status): string {
  switch (status.kind) {
    case "idle":
      return MIC_TEXT.idle;
    case "speaking":
      return status.pressable
        ? MIC_TEXT.speakingPressable(status.strategy)
        : MIC_TEXT.speaking(status.strategy);
    case "pausing":
      return MIC_TEXT.pausing(status.strategy);
    case "await-press":
      return status.strategy === "T-next"
        ? MIC_TEXT.awaitFollowUp
        : MIC_TEXT.awaitPress;
    case "decoy":
      return MIC_TEXT.decoyRunning;
    case "listening":
      return DECOY_MS[status.strategy] === undefined
        ? MIC_TEXT.listening(status.strategy, status.attempt)
        : MIC_TEXT.decoyReal;
    case "no-recognition":
      return MIC_TEXT.noRecognition;
  }
}
