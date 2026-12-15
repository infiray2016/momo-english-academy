// 문서 단위 객체(AI 음성 spec 설계 1 '미리 받기' · 설계 3 '문서 단위 객체' · '보관', plan 정한 것 2 · 3 · 접점 라, 묶음 라).
// 문서마다 하나다. 소리 요청과 미리 받기, 받은 바이트의 보관(기기 메모리만), 줄마다의 준비 상태(없음 · 가져오는 중 · 준비됨 · 실패), 기기
// 음성을 부른 수, 소리 출력 하나를 가진다. 미리 받기는 음성 접점의 메서드가 아니다: 화면(묶음 마)이 이 객체의 prefetch 를 부르고, 준비 기다림
// 감싸개(gate.ts)가 whenReady → arm 뒤 안쪽 읽기를 부르며, 음성 접점(browser.ts)이 claim 으로 걸린 소리를 찾는다.
// 수업마다 바뀌는 상태(이어진 대신 음성 · '쉬는 중' 응답 · 이름 확인 재료)는 beginLesson 이 비운다. 받은 바이트와 소리 출력은 문서가 열린 동안 남는다.
// 기기 저장소(IndexedDB · Cache Storage · localStorage)에는 아무것도 쓰지 않는다(FR-13 · AC-28m). 이름 확인에 걸린 글은 요청하지 않는다(C237).
import type { DeviceVerdict } from "@/core/speech/device";
import { isIosWebkit } from "@/core/speech/listen";
import type { VoiceUse } from "@/core/teacher/voice";
import { normalizeTtsText, type TtsTextKind } from "@/core/tts/key";
import { type TtsFallbackUnit, ttsOnDevice } from "@/core/tts/mode";
import {
  NAME_GUARD_MEMO_START,
  type NameGuardLexicon,
  type NameGuardMemo,
  type NameGuardPeople,
  nameGuardLexiconOf,
  noteChildText,
  noteTeacherText,
} from "@/core/tts/name-guard";
import {
  TTS_LESSON_START,
  type TtsFallbackWhy,
  type TtsLessonState,
  type TtsLineResult,
  ttsLessonAfterLine,
  ttsLessonOnResting,
  ttsLessonRequests,
  ttsMayPrefetch,
  ttsTextOutOfRange,
  ttsWaitStep,
} from "@/core/tts/path";
import { ttsRateText } from "@/core/tts/rate";
import type { TtsClientSettings, TtsMode } from "@/core/tts/settings";
import { registerTtsDocument } from "./peek";
import {
  requestTtsAudio,
  type TtsFetched,
  type TtsRequestBody,
} from "./request";
import { createTtsAudioOutput, type TtsAudioOutput } from "./web-audio";

/**
 * 기기 메모리에 두는 받은 소리의 전체 크기 상한(바이트). 기술 상수다(spec AC-N6 · 정본 AC-N35 의 '기기 메모리 소리 크기 상한', C255 ㄴ2):
 * MP3 로 55자 문장이 15~20KB 라(spec 설계 1 '실측') 한 수업(60줄 안팎)은 1MB 남짓이다. 넘으면 오래 쓰지 않은 준비된 줄부터 버린다
 * (버린 줄은 다시 읽을 차례가 오면 다시 받는다). 3D 선생님과 메모리를 함께 쓰므로 수업 열 개 남짓으로 둔다.
 */
export const TTS_MEMORY_MAX_BYTES = 16 * 1024 * 1024;

/** 읽을 줄 하나(줄 열쇠는 글 · 쓰임 · 언어 · 선생님 · 빠르기 — 접점 라). koHelp 는 이름 확인에만 쓴다. */
export type TtsLine = Readonly<{
  text: string;
  use: VoiceUse;
  lang: string;
  teacher?: string | undefined;
  /** 소수 둘째 자리로 맞춘 합성 빠르기(core/tts/rate ttsRateOf). */
  rate: number;
  kind: TtsTextKind;
  koHelp?: boolean | undefined;
}>;

/** 수업을 열 때 넘기는 값(회화 틀 · 감싸개). */
export type TtsLessonContext = Readonly<{
  settings: TtsClientSettings;
  /** 대신 음성의 단위(core/tts/mode ttsFallbackUnit). */
  unit: TtsFallbackUnit;
  /** 아는 낱말을 빈칸으로 이은 글(접점 사 knownWords — vocab 대문자 낱말은 대문자 그대로). */
  knownWords: string;
  /** 이름 확인의 면제 이름(호칭 · 영어 이름 · 명단의 선생님 이름 · 글의 등장인물). */
  people: NameGuardPeople;
  sessionId?: string | undefined;
}>;

/** 감싸개가 안쪽 읽기 앞에 거는 그 읽기의 길. */
export type TtsArm =
  | {
      path: "ai";
      line: TtsLine;
      /** 화면이 그 문장의 읽기를 부른 때(performance.now ms). */
      calledAt: number;
      /** 음성 접점이 길을 굳힌 때(시작함 → ai, 풀기 · 시작 실패 → device) 한 번. */
      onPath?: ((result: TtsLineResult) => void) | undefined;
    }
  | { path: "device"; why: TtsFallbackWhy; calledAt: number }
  /** 이 판에서 AI 음성으로 읽지 않는 읽기(한국어 줄 · 글 자료 · 빠르기 없음): 지금 길 그대로, 기록 칸도 없다. */
  | { path: "plain" };

/** 음성 접점이 claim 으로 받는 것. */
export type TtsClaim =
  | {
      path: "ai";
      bytes: ArrayBuffer;
      /** tts.start_timeout_ms. */
      startTimeoutMs: number;
      /** 감싸개를 거친 읽기만 있다(기계가 스스로 부른 줄은 없음). */
      calledAt?: number | undefined;
      receivedAt: number;
      onPath?: ((result: TtsLineResult) => void) | undefined;
    }
  | { path: "device"; why: TtsFallbackWhy; calledAt: number }
  | { path: "plain" };

/** 준비 기다림의 끝: 준비됨 · 대신 음성(까닭) · 끊김(부르는 쪽이 끊음). */
export type TtsReady =
  | { ok: true }
  | { ok: false; why: TtsFallbackWhy }
  | { ok: false; cancelled: true };

export interface TtsDocument {
  /**
   * 수업을 연다: 수업 상태 · 이름 확인 재료를 비우고 준비되지 않은 줄을 지운다. 소리 출력을 만들어 깨워 본다(누름 밖이면 실패할 수 있다).
   * iPad 범위 안 객체(openWake 거짓)는 깨워 보지 않는다: 소리 출력은 그 쪽의 첫 누름 안에서만 만든다(iPad Google 음성 spec 설계 2).
   */
  beginLesson(ctx: TtsLessonContext): void;
  /**
   * 수업을 닫는다(감싸개의 dispose — 검토 rev-ra M-5): 미리 받기 차례열을 비우고 미리 받기 중인 요청을 끊는다. 다음 beginLesson 까지
   * 미리 받기를 내지 않고 이름 확인은 '걸림'으로 본다. 받아 둔 소리는 남긴다.
   */
  endLesson(): void;
  /** 미리 받기(동시 요청 tts.prefetch_concurrency 까지, 넣은 차례대로). 멈춘 수업 · 글 길이 · 이름 확인에 걸린 그때 만든 글은 보내지 않는다. */
  prefetch(line: TtsLine): void;
  /** 준비 기다림(감시 첫 단): deadline 은 읽을 차례가 온 때 + tts.fetch_timeout_ms. signal 이 끊으면 가져오는 중인 요청도 끊는다. */
  whenReady(
    line: TtsLine,
    options: { deadline: number; signal?: AbortSignal | undefined },
  ): Promise<TtsReady>;
  /** 그 줄의 소리가 지금 준비돼 있는가(감싸개가 누름 안에서 곧바로 읽을 때). */
  peekReady(line: TtsLine): boolean;
  /** 안쪽 읽기 바로 앞에 그 글의 길을 건다. */
  arm(text: string, arm: TtsArm): void;
  /** 걸어 둔 것이 아직 그것이면 걷는다(안쪽 읽기가 claim 하지 않고 끝난 때). */
  disarm(text: string, arm: TtsArm): void;
  /** 음성 접점용: 걸린 길을 꺼낸다. 걸린 것이 없으면 그 글의 준비된 소리를 찾는다(기계가 스스로 부른 줄, spec 설계 4). */
  claim(text: string): TtsClaim | undefined;
  /** 누름 처리 안에서: 소리 출력을 깨운다(끝날 때까지 '깨우는 중' — C255 보완 4). */
  wake(): void;
  isAwake(): boolean;
  /** 누름에서 부른 깨우기가 아직 끝나지 않았는가(C255 보완 4). */
  isWaking(): boolean;
  /** 깨어나기를 timeoutMs 까지 기다린다(깨어 있으면 곧바로 참, 깨우는 중이 아니면 곧바로 거짓 — web-audio whenAwake). */
  whenAwake(timeoutMs: number, signal?: AbortSignal): Promise<boolean>;
  readonly output: TtsAudioOutput;
  /** 이름 확인 재료: 아이 인식 글 · 화면에 온 선생님 문장. */
  noteChild(text: string): void;
  noteTeacher(text: string): void;
  /** 그때 만든 글이 이름 확인에 걸리는가. 수업을 열지 않았으면 참(보내지 않는 쪽). */
  nameHit(text: string, koHelp?: boolean): boolean;
  /** 지금 수업 상태. */
  lesson(): TtsLessonState;
  /** 문장 하나의 길이 굳은 뒤 수업 상태를 고친다(이어진 대신 음성 · 수업 단위). */
  afterLine(result: TtsLineResult): void;
  /** 기기 음성을 부른 수(켜는 판 2 의 iOS 규칙 몫, 잠금 풀기 포함). */
  noteDevice(): void;
  deviceCalls(): number;
}

type LineState = {
  line: TtsLine;
  status: "none" | "fetching" | "ready" | "failed";
  prefetched: boolean;
  turnRequested: boolean;
  failure?: "resting" | "error" | undefined;
  bytes?: ArrayBuffer | undefined;
  receivedAt?: number | undefined;
  inflight?:
    | { controller: AbortController; mode: "prefetch" | "turn" }
    | undefined;
  listeners: Set<() => void>;
};

/** 줄 열쇠(글 · 쓰임 · 언어 · 선생님 · 빠르기). */
function keyOf(line: TtsLine): string {
  return JSON.stringify([
    normalizeTtsText(line.text),
    line.use,
    line.lang,
    line.teacher ?? "",
    ttsRateText(line.rate),
  ]);
}

export function createTtsDocument(
  deps: {
    output?: TtsAudioOutput;
    request?: (
      body: TtsRequestBody,
      options: { signal: AbortSignal },
    ) => Promise<TtsFetched>;
    now?: () => number;
    /** 수업을 열 때 소리 출력을 만들어 깨워 보는가(기본 참 — 거짓은 iOS 범위 안 객체, ttsDocumentFor). */
    openWake?: boolean;
  } = {},
): TtsDocument {
  const output = deps.output ?? createTtsAudioOutput();
  const request =
    deps.request ??
    ((body: TtsRequestBody, options: { signal: AbortSignal }) =>
      requestTtsAudio(body, options));
  const now = deps.now ?? (() => performance.now());
  const openWake = deps.openWake ?? true;

  const lines = new Map<string, LineState>();
  const armed = new Map<string, TtsArm>();
  let queue: string[] = [];
  let activePrefetch = 0;
  let storedBytes = 0;
  let ctx: TtsLessonContext | undefined;
  let lexicon: { words: string; lexicon: NameGuardLexicon } | undefined;
  let lesson: TtsLessonState = TTS_LESSON_START;
  let memo: NameGuardMemo = NAME_GUARD_MEMO_START;
  let lessonId = 0;
  let deviceCount = 0;

  function stateOf(line: TtsLine): LineState {
    const key = keyOf(line);
    let state = lines.get(key);
    if (state === undefined) {
      state = {
        line,
        status: "none",
        prefetched: false,
        turnRequested: false,
        listeners: new Set(),
      };
      lines.set(key, state);
    }
    return state;
  }

  function notify(state: LineState) {
    for (const listener of [...state.listeners]) listener();
  }

  /** 최근에 쓴 줄을 뒤로(버리는 차례가 오래 쓰지 않은 것부터가 되게). */
  function touch(state: LineState) {
    const key = keyOf(state.line);
    if (lines.get(key) !== state) return;
    lines.delete(key);
    lines.set(key, state);
  }

  function dropLine(key: string, state: LineState) {
    if (lines.get(key) !== state) return;
    const inflight = state.inflight;
    state.inflight = undefined;
    if (inflight !== undefined) inflight.controller.abort();
    if (state.bytes !== undefined) storedBytes -= state.bytes.byteLength;
    lines.delete(key);
    // 미리 받기 중인 요청을 끊었으면 차례열이 멈추지 않게 다음 줄을 이어 낸다(검토 rev-ra M-5)
    if (inflight?.mode === "prefetch") {
      activePrefetch -= 1;
      pump();
    }
  }

  function evict() {
    if (storedBytes <= TTS_MEMORY_MAX_BYTES) return;
    for (const [key, state] of [...lines]) {
      if (storedBytes <= TTS_MEMORY_MAX_BYTES) break;
      if (state.status === "ready" && state.listeners.size === 0)
        dropLine(key, state);
    }
  }

  function bodyOf(line: TtsLine): TtsRequestBody {
    return {
      text: normalizeTtsText(line.text),
      use: line.use,
      lang: line.lang,
      ...(line.teacher === undefined ? {} : { teacher: line.teacher }),
      rate: line.rate,
      kind: line.kind,
      ...(ctx?.sessionId === undefined ? {} : { sessionId: ctx.sessionId }),
    };
  }

  function startFetch(state: LineState, mode: "prefetch" | "turn") {
    const controller = new AbortController();
    const inflight = { controller, mode };
    state.inflight = inflight;
    state.status = "fetching";
    state.failure = undefined;
    if (mode === "prefetch") {
      state.prefetched = true;
      activePrefetch += 1;
    } else {
      state.turnRequested = true;
    }
    const startedIn = lessonId;
    request(bodyOf(state.line), { signal: controller.signal }).then(
      (fetched) => {
        // 끊었거나(줄을 지움) 다른 요청이 이어받았으면 버린다(끊은 뒤 늦게 온 소리를 쓰지 않는다)
        if (state.inflight !== inflight) return;
        state.inflight = undefined;
        if (mode === "prefetch") activePrefetch -= 1;
        if (fetched.ok) {
          state.status = "ready";
          state.bytes = fetched.bytes;
          state.receivedAt = now();
          storedBytes += fetched.bytes.byteLength;
          touch(state);
        } else if (fetched.failure === "aborted") {
          state.status = "none";
        } else {
          state.status = "failed";
          state.failure = fetched.failure;
          // '쉬는 중' 답(미리 받기의 답 포함)이면 그 수업이 끝날 때까지 요청하지 않는다
          if (fetched.failure === "resting" && startedIn === lessonId) {
            lesson = ttsLessonOnResting(lesson);
            queue = [];
          }
        }
        notify(state);
        evict();
        pump();
      },
    );
  }

  function pump() {
    const limit = ctx?.settings.prefetchConcurrency ?? 0;
    while (activePrefetch < limit && queue.length > 0) {
      if (!ttsLessonRequests(lesson)) {
        queue = [];
        return;
      }
      const key = queue.shift();
      const state = key === undefined ? undefined : lines.get(key);
      if (state === undefined || state.status !== "none" || state.prefetched)
        continue;
      startFetch(state, "prefetch");
    }
  }

  /**
   * 13절 C265(요청자 결정 2026-12-15): 보내기 전 이름 확인을 하지 않는다. 아이가 말한 사람 · 학교 · 사는 곳의 이름이 든 글도 다른 글과 같이
   * Google 음성으로 읽는다. 수업을 열지 않은 동안에는 지금처럼 보내지 않는다(이름과 상관없는 지킴 — 수업 밖 요청을 막는다).
   * 이름 확인 모듈과 재료(아는 낱말 · 면제 이름 · 아이 말 메모)는 이어지는 커밋에서 걷는다.
   */
  function nameHit(_text: string, _koHelp = false): boolean {
    return ctx === undefined || lexicon === undefined;
  }

  function beginLesson(next: TtsLessonContext) {
    lessonId += 1;
    ctx = next;
    if (lexicon?.words !== next.knownWords) {
      lexicon = {
        words: next.knownWords,
        lexicon: nameGuardLexiconOf(next.knownWords.split(/\s+/)),
      };
    }
    lesson = TTS_LESSON_START;
    memo = NAME_GUARD_MEMO_START;
    queue = [];
    armed.clear();
    // 준비된 소리는 문서가 열린 동안 남기고, 나머지(가져오는 중 · 실패 · 셈)는 새 수업에서 처음부터 센다
    for (const [key, state] of [...lines]) {
      if (state.status !== "ready") dropLine(key, state);
    }
    // 누름 밖일 수 있는 깨워 보기라 '깨우는 중'으로 세지 않는다(C255 보완 4: 누름의 깨우기만 기다린다). iOS 범위 안 객체는 깨워 보지 않는다
    if (openWake) output.wake("open");
  }

  function prefetch(line: TtsLine) {
    if (ctx === undefined) return;
    const text = normalizeTtsText(line.text);
    const hit = line.kind === "made" && nameHit(line.text, line.koHelp);
    if (!ttsMayPrefetch({ lesson, text, nameHit: hit })) return;
    const state = stateOf(line);
    if (state.status !== "none" || state.prefetched) return;
    const key = keyOf(line);
    if (!queue.includes(key)) queue.push(key);
    pump();
  }

  function whenReady(
    line: TtsLine,
    {
      deadline,
      signal,
    }: { deadline: number; signal?: AbortSignal | undefined },
  ): Promise<TtsReady> {
    return new Promise<TtsReady>((resolve) => {
      if (signal?.aborted) {
        resolve({ ok: false, cancelled: true });
        return;
      }
      // 보내는 길 한 곳(요청을 내기 전)에서 미리 받기와 같은 판정을 한다: 멈춘 수업 · 글 길이 · 그때 만든 글의 이름 확인(검토 rev-ra M-3, C237)
      if (lesson.stopped !== null) {
        resolve({ ok: false, why: lesson.stopped });
        return;
      }
      if (ttsTextOutOfRange(normalizeTtsText(line.text))) {
        resolve({ ok: false, why: "length" });
        return;
      }
      if (line.kind === "made" && nameHit(line.text, line.koHelp)) {
        resolve({ ok: false, why: "name" });
        return;
      }
      const key = keyOf(line);
      const state = stateOf(line);
      let finished = false;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const finish = (ready: TtsReady) => {
        if (finished) return;
        finished = true;
        if (timer !== undefined) clearTimeout(timer);
        state.listeners.delete(step);
        signal?.removeEventListener("abort", onAbort);
        resolve(ready);
      };
      function step() {
        if (finished) return;
        const next = ttsWaitStep(state, { now: now(), deadline });
        if (next.kind === "play") {
          touch(state);
          finish({ ok: true });
        } else if (next.kind === "fallback") {
          finish({ ok: false, why: next.why });
        } else if (next.kind === "request") {
          if (lesson.stopped !== null) {
            finish({ ok: false, why: lesson.stopped });
            return;
          }
          startFetch(state, "turn");
          step();
        } else {
          state.listeners.add(step);
        }
      }
      // 끊김: 기다림과 가져오는 중인 요청을 함께 끊고 그 줄을 처음 상태로(다시 듣기에서 새로 받는다)
      const onAbort = () => {
        state.listeners.delete(step);
        if (state.listeners.size === 0 && state.status !== "ready")
          dropLine(key, state);
        finish({ ok: false, cancelled: true });
      };
      signal?.addEventListener("abort", onAbort, { once: true });
      timer = setTimeout(step, Math.max(0, deadline - now()));
      step();
    });
  }

  function claim(text: string): TtsClaim | undefined {
    const key = normalizeTtsText(text);
    const arm = armed.get(key);
    if (arm !== undefined) {
      armed.delete(key);
      if (arm.path !== "ai") return arm;
      const state = lines.get(keyOf(arm.line));
      if (state?.bytes === undefined || ctx === undefined)
        return { path: "plain" };
      return {
        path: "ai",
        bytes: state.bytes,
        startTimeoutMs: ctx.settings.startTimeoutMs,
        calledAt: arm.calledAt,
        receivedAt: state.receivedAt ?? arm.calledAt,
        onPath: arm.onPath,
      };
    }
    // 기계가 스스로 부른 줄(감싸개를 거치지 않음): 멈추지 않은 수업에서 깨어 있는 소리 출력으로 같은 글의 준비된 소리를 쓴다
    if (ctx === undefined || lesson.stopped !== null || !output.isAwake())
      return undefined;
    for (const state of lines.values()) {
      if (
        state.status === "ready" &&
        state.bytes !== undefined &&
        normalizeTtsText(state.line.text) === key
      ) {
        touch(state);
        return {
          path: "ai",
          bytes: state.bytes,
          startTimeoutMs: ctx.settings.startTimeoutMs,
          receivedAt: state.receivedAt ?? now(),
        };
      }
    }
    return undefined;
  }

  function endLesson() {
    ctx = undefined;
    queue = [];
    for (const [key, state] of [...lines]) {
      if (state.inflight?.mode === "prefetch") dropLine(key, state);
    }
  }

  return {
    beginLesson,
    endLesson,
    prefetch,
    whenReady,
    peekReady: (line) => lines.get(keyOf(line))?.status === "ready",
    arm: (text, arm) => {
      armed.set(normalizeTtsText(text), arm);
    },
    disarm: (text, arm) => {
      const key = normalizeTtsText(text);
      if (armed.get(key) === arm) armed.delete(key);
    },
    claim,
    wake: () => output.wake("gesture"),
    isAwake: () => output.isAwake(),
    isWaking: () => output.waking(),
    whenAwake: (timeoutMs, signal) => output.whenAwake(timeoutMs, signal),
    output,
    noteChild: (text) => {
      if (lexicon !== undefined)
        memo = noteChildText(memo, text, lexicon.lexicon);
    },
    noteTeacher: (text) => {
      if (lexicon !== undefined)
        memo = noteTeacherText(memo, text, lexicon.lexicon);
    },
    nameHit,
    lesson: () => lesson,
    afterLine: (result) => {
      if (ctx === undefined) return;
      lesson = ttsLessonAfterLine(lesson, result, {
        unit: ctx.unit,
        streakMax: ctx.settings.fallbackStreakMax,
      });
      if (lesson.stopped !== null) queue = [];
    },
    noteDevice: () => {
      deviceCount += 1;
    },
    deviceCalls: () => deviceCount,
  };
}

let current: TtsDocument | undefined;

/**
 * 이 문서의 문서 단위 객체(처음 부를 때 만든다). 화면 코드는 직접 부르지 않는다: 기기 판정과 브라우저 여부를 보는 `ttsDocumentFor` 를 효과
 * (useEffect) 안에서 부른다(서버 렌더 · iOS 에 객체가 생기지 않게 — 검토 rev-ra M-2). openWake 는 처음 만들 때만 쓴다.
 */
export function ttsDocument(options: { openWake?: boolean } = {}): TtsDocument {
  current ??= createTtsDocument(options);
  return current;
}

/** 이미 만든 문서 단위 객체(없으면 만들지 않는다 — 문서 단위 잠금 풀기가 쓴다). */
export function peekTtsDocument(): TtsDocument | undefined {
  return current;
}

/**
 * 회화 틀이 음성 접점 · 감싸개에 넘길 문서 단위 객체: 이 기기에서 AI 음성을 쓸 때만(core/tts/mode ttsOnDevice — tts.mode off 와 non_ios 의
 * iOS · iPadOS WebKit 판정이면 없음). 없으면 만들지도 않으므로 끔 · iOS 의 음성 접점과 문서 단위 잠금 풀기는 고치기 전과 같다(AC-28h (가)).
 * iOS · iPadOS WebKit 판정이면 셋째 값 iosScope 가 참일 때만 만든다(iPad Google 음성 spec 설계 1 의 다섯 조건 — 회화 틀이 가른다, plan
 * 어긋남 2). 그 객체는 수업을 열 때 깨워 보지 않는다(설계 2: 소리 출력은 첫 누름 안에서만 만든다). iOS 밖 기기는 iosScope 를 보지 않는다.
 */
export function ttsDocumentFor(
  mode: TtsMode,
  verdict: Pick<DeviceVerdict, "name">,
  options: { iosScope?: boolean } = {},
): TtsDocument | undefined {
  // 브라우저가 아니면(서버 렌더) 만들지 않는다: 모듈 하나라 서버 인스턴스에서는 가정끼리 공유되기 때문이다(이름 확인 재료 · 호칭 · 받은 소리)
  if (typeof window === "undefined") return undefined;
  if (!ttsOnDevice(mode, verdict)) return undefined;
  const ios = isIosWebkit(verdict);
  if (ios && options.iosScope !== true) return undefined;
  const document = ttsDocument(ios ? { openWake: false } : {});
  // 수업 목록의 잠금 풀기가 무거운 모듈 없이 깨울 수 있게 가벼운 보기에 iOS 판정과 함께 둔다(묶음 라 고침 2)
  registerTtsDocument(document, ios);
  return document;
}
