// 받아 온 소리를 내는 소리 출력(Web Audio — AI 음성 spec 설계 3 '재생 길' · '발화 감시' (2) · (3), plan 정한 것 2 · 3, 묶음 라).
// 문서마다 소리 출력(AudioContext) 하나를 문서 단위 객체(document.ts)가 가진다. 받은 바이트는 그대로 두고 재생할 때 사본을 풀어 낸다
// (풀기가 넘긴 버퍼를 떼어 가므로 사본을 넘긴다 — 같은 줄을 다시 들을 수 있게). 기기 저장소에는 아무것도 쓰지 않는다.
// 시작은 재생을 부른 뒤 소리 출력의 시계가 실제로 나아간 때다(출력이 조용히 죽어 있으면 소리 없이도 시작으로 보는 한계는 spec 설계 4 의 A6).
// 시작 상한(tts.start_timeout_ms)을 넘기거나 풀지 못하면 소리를 내지 않고 멈춘 채 끝내고, 그 문장을 기기 음성으로 읽는 일은 음성 접점이 한다.
// 소리 통로 꼴(navigator.audioSession)은 건드리지 않는다(C109). 화면 안에서만 쓴다(window 를 함수 안에서만 읽는다).

/** 소리 출력의 최소 형(lib.dom AudioContext 에서 쓰는 만큼 — 시험의 가짜 소리 출력 fake-audio.ts 가 같은 꼴을 채운다). */
export type AudioContextLike = {
  readonly state: string;
  readonly currentTime: number;
  readonly destination: unknown;
  resume(): Promise<void>;
  close?(): Promise<void>;
  decodeAudioData(data: ArrayBuffer): Promise<AudioBufferLike>;
  createBufferSource(): BufferSourceLike;
};

export type AudioBufferLike = { readonly duration: number };

export type BufferSourceLike = {
  buffer: AudioBufferLike | null;
  onended: (() => void) | null;
  connect(destination: unknown): unknown;
  start(): void;
  stop(): void;
};

/**
 * 재생 하나의 끝: ended(끝 알림) · no-end(시작 뒤 '소리 길이 + speech.speak_end_timeout_extra_seconds' 안에 끝 알림 없음 — 끝 알림
 * 없음) · decode(풀지 못함) · start(시작 상한 안에 시계가 나아가지 않음) · stopped(부르는 쪽이 멈춤). decode · start 는 소리가 나지 않은 채
 * 끝난 것이다(소리를 멈춰 두었다).
 */
export type TtsPlayResult = "ended" | "no-end" | "decode" | "start" | "stopped";

export type TtsPlayOptions = {
  /** tts.start_timeout_ms — 재생을 부른 때부터 시계가 나아가기까지의 상한(풀기 시간 포함). */
  startTimeoutMs: number;
  /** speech.speak_end_timeout_extra_seconds(ms) — 끝 상한에서 소리 길이에 더하는 여유. */
  endExtraMs: number;
  /** 실제로 시작한 때 한 번(멈춘 뒤에는 부르지 않는다). */
  onStart(): void;
};

export type TtsPlayback = {
  readonly result: Promise<TtsPlayResult>;
  /** 멈춘다(끝난 뒤에는 아무 일도 하지 않는다). 결과는 stopped. */
  stop(): void;
};

/**
 * 깨우기를 부른 자리: gesture(누름 처리 안 — 끝날 때까지 '깨우는 중'으로 센다) · open(수업을 열 때의 깨워 보기 — 누름 밖일 수 있어 크로뮴은
 * 약속이 끝내 끝나지 않으므로 '깨우는 중'으로 세지 않는다, C255 보완 4 '깨우기를 부른 적이 없는 문서') · resume(iPad 범위 안의 쪽 다시 보임 ·
 * 인식 세션을 열기 전 확인 — 누름 밖이지만 '깨우는 중'으로 센다. 끝나지 않는 약속은 깨어남 기다림의 상한이 받는다. 이미 있는 소리 출력만
 * 깨우고 새로 만들지 않는다: 만들기는 그 쪽의 첫 누름 안에서만이다 — iPad Google 음성 spec 설계 2, plan 어긋남 6 · 묶음 라).
 */
export type TtsWakeFrom = "gesture" | "open" | "resume";

/**
 * 깨우기의 선택 값. rebuildAfterMs(tts.keep_ai 참인 수업만 — 13절 C363)를 받은 gesture 깨우기는, 소리 출력이 멈춘 것으로 표시됐거나(markStuck)
 * 앞 누름의 깨우기를 부른 지 rebuildAfterMs 가 지나도록 돌지 않으면 소리 출력을 새로 만들고 옛것을 닫는다. 받지 않으면 새로 만들지 않는다.
 */
export type TtsWakeOptions = { rebuildAfterMs?: number | undefined };

export interface TtsAudioOutput {
  /**
   * 소리 출력을 깨운다(실패는 삼킨다, 자리는 TtsWakeFrom). gesture 는 누름 처리 안에서 동기로 부른다: 소리 출력이 없거나 닫혔으면 만들고,
   * 깨어 있지 않으면 resume 하며 끝날 때까지 '깨우는 중'으로 센다. open 은 같은 일을 하되 세지 않는다. resume 은 누름 밖에서 부르고,
   * 이미 있는 소리 출력만 깨우며 끝날 때까지 센다. 소리 출력이 없거나 닫혔으면 만들지 않고 아무 일도 하지 않는다.
   */
  wake(from?: TtsWakeFrom, options?: TtsWakeOptions): void;
  /** 재생이 거듭 시작되지 않았다고 표시한다: 다음 누름의 깨우기(rebuildAfterMs 를 받은 것)가 소리 출력을 새로 만든다. 소리가 나면 풀린다. */
  markStuck(): void;
  /** 소리 출력의 상태(running · suspended · interrupted · closed 등 — 소리 출력이 없으면 없음). 기록 · 확인용 보기다. */
  state(): string | undefined;
  /** 소리 출력의 시계(currentTime 초 — 소리 출력이 없으면 없음). 시계가 나아갔는지 기록할 때 쓴다(spec 설계 9 ck). */
  clock(): number | undefined;
  /** 소리 출력이 깨어 있는가(있고 state 가 running). */
  isAwake(): boolean;
  /** 누름 · resume 에서 부른 깨우기가 아직 끝나지 않았는가(C255 보완 4). */
  waking(): boolean;
  /**
   * 깨어나기를 기다린다(C255 보완 4): 깨어 있으면 곧바로 참, 깨우는 중이 아니면 곧바로 거짓. 깨우는 중이면 깨어나면 참, 깨우기가 깨우지
   * 못하고 끝나거나 timeoutMs 가 지나거나 signal 이 끊으면 거짓.
   */
  whenAwake(timeoutMs: number, signal?: AbortSignal): Promise<boolean>;
  play(bytes: ArrayBuffer, options: TtsPlayOptions): TtsPlayback;
  /** 시작한 재생이 소리를 내는 중인가(읽는 중 — spec 설계 4 '접점이 지킬 약속'). */
  playing(): boolean;
  /** 재생을 불렀으나 아직 시작하지 않은 것이 있는가(풀기 · 깨우기 기다림). */
  preparing(): boolean;
}

/** 다음 화면 틀에 한 번 부름(돌려준 함수로 취소). 소리 출력의 시계가 나아갔는지 볼 때 쓴다. */
export type FrameScheduler = (callback: () => void) => () => void;

const MS_PER_SECOND = 1000;
const RUNNING = "running";
const CLOSED = "closed";

type AudioWindow = Window & {
  AudioContext?: new () => AudioContextLike;
  webkitAudioContext?: new () => AudioContextLike;
};

function nativeContext(): AudioContextLike | undefined {
  if (typeof window === "undefined") return undefined;
  const w = window as AudioWindow;
  const Ctor = w.AudioContext ?? w.webkitAudioContext;
  return typeof Ctor === "function" ? new Ctor() : undefined;
}

const nativeFrame: FrameScheduler = (callback) => {
  const id = window.requestAnimationFrame(() => callback());
  return () => window.cancelAnimationFrame(id);
};

/**
 * 소리 출력 하나(문서마다 하나 — document.ts). 만들기는 처음 깨우거나 재생할 때다. createContext · frame 은 시험이 넘긴다.
 */
export function createTtsAudioOutput(
  deps: {
    createContext?: () => AudioContextLike | undefined;
    frame?: FrameScheduler;
    now?: () => number;
  } = {},
): TtsAudioOutput {
  const createContext = deps.createContext ?? nativeContext;
  const frame = deps.frame ?? nativeFrame;
  const now = deps.now ?? (() => performance.now());
  let context: AudioContextLike | undefined;
  let playingCount = 0;
  let preparingCount = 0;
  /** 누름 · resume 에서 부른 resume 중 아직 끝나지 않은 수(지금 소리 출력의 것만). */
  let pendingWakes = 0;
  /** 소리 출력을 새로 만든 수. 옛 소리 출력의 resume 약속이 뒤늦게 끝나도 지금 셈을 줄이지 않게 가른다. */
  let generation = 0;
  /** 누름에서 깨우기를 부른 뒤 아직 도는 것을 보지 못한 때(처음 부른 때). */
  let gestureAskedAt: number | undefined;
  /** 돌고 있다는데 재생이 거듭 시작되지 않은 소리 출력인가(markStuck). */
  let stuck = false;
  /** 센 깨우기가 하나 끝날 때마다 부른다(깨어남 기다림). */
  const wakeListeners = new Set<() => void>();

  function ensure(): AudioContextLike | undefined {
    if (context === undefined || context.state === CLOSED) {
      try {
        context = createContext();
      } catch {
        context = undefined;
      }
    }
    return context;
  }

  /** tracked 면 끝날 때까지 '깨우는 중'으로 센다(누름의 깨우기와 resume 깨우기). */
  function resume(ctx: AudioContextLike, tracked = false) {
    if (ctx.state === RUNNING) return;
    try {
      const resumed = ctx.resume();
      if (!tracked) {
        resumed.catch(() => {});
        return;
      }
      pendingWakes += 1;
      const mine = generation;
      const settled = () => {
        if (mine !== generation) return;
        pendingWakes -= 1;
        noteRunning();
        for (const listener of [...wakeListeners]) listener();
      };
      resumed.then(settled, settled);
    } catch {
      // 깨우지 못함 — 시작 상한이 받는다
    }
  }

  /** 도는 것을 봤으면 누름의 깨우기를 기다리던 때를 지운다. */
  function noteRunning() {
    if (context?.state === RUNNING) gestureAskedAt = undefined;
  }

  /**
   * 누름 안에서 소리 출력을 새로 만든다(C363). 새것을 먼저 만들어 깨우고, 만들어졌을 때만 옛것을 닫는다. 만들지 못하면 거짓(옛것을 그대로 쓴다).
   * 옛것의 resume 약속은 끝나지 않을 수 있어 '깨우는 중' 셈을 0 에서 다시 시작한다.
   */
  function rebuild(old: AudioContextLike): boolean {
    let next: AudioContextLike | undefined;
    try {
      next = createContext();
    } catch {
      next = undefined;
    }
    if (next === undefined) return false;
    context = next;
    generation += 1;
    pendingWakes = 0;
    stuck = false;
    gestureAskedAt = undefined;
    resume(next, true);
    try {
      old.close?.().catch(() => {});
    } catch {
      // 이미 닫힘
    }
    // 옛 소리 출력이 깨기를 기다리던 읽기가 새것을 보게 한다
    for (const listener of [...wakeListeners]) listener();
    return true;
  }

  function wake(
    from: TtsWakeFrom = "gesture",
    { rebuildAfterMs }: TtsWakeOptions = {},
  ) {
    if (from === "resume") {
      // 누름 밖: 이미 있는 소리 출력만 깨운다(닫힌 것을 누름 밖에서 다시 만들지 않는다)
      if (context !== undefined && context.state !== CLOSED)
        resume(context, true);
      return;
    }
    noteRunning();
    const old = context;
    const rebuilt =
      from === "gesture" &&
      rebuildAfterMs !== undefined &&
      old !== undefined &&
      old.state !== CLOSED &&
      (stuck ||
        (gestureAskedAt !== undefined &&
          now() - gestureAskedAt >= rebuildAfterMs)) &&
      rebuild(old);
    if (!rebuilt) {
      const ctx = ensure();
      if (ctx !== undefined) resume(ctx, from === "gesture");
    }
    if (from === "gesture" && context !== undefined && !isAwake())
      gestureAskedAt ??= now();
  }

  const isAwake = () => {
    noteRunning();
    return context !== undefined && context.state === RUNNING;
  };

  function whenAwake(timeoutMs: number, signal?: AbortSignal) {
    return new Promise<boolean>((resolve) => {
      if (isAwake()) {
        resolve(true);
        return;
      }
      if (pendingWakes === 0 || signal?.aborted) {
        resolve(false);
        return;
      }
      let timer: number | undefined;
      const finish = (awake: boolean) => {
        if (timer !== undefined) window.clearTimeout(timer);
        timer = undefined;
        wakeListeners.delete(check);
        signal?.removeEventListener("abort", onAbort);
        resolve(awake);
      };
      function check() {
        if (isAwake()) finish(true);
        else if (pendingWakes === 0) finish(false);
      }
      const onAbort = () => finish(false);
      wakeListeners.add(check);
      signal?.addEventListener("abort", onAbort, { once: true });
      timer = window.setTimeout(() => finish(isAwake()), timeoutMs);
    });
  }

  function play(bytes: ArrayBuffer, options: TtsPlayOptions): TtsPlayback {
    let settle: (result: TtsPlayResult) => void = () => {};
    const result = new Promise<TtsPlayResult>((resolve) => {
      settle = resolve;
    });
    let done = false;
    let started = false;
    let source: BufferSourceLike | undefined;
    let startTimer: number | undefined;
    let endTimer: number | undefined;
    let cancelFrame: (() => void) | undefined;
    /**
     * 시작한 소스의 시계가 실제로 나아갔고 소리 출력이 돌면 그 소리 길이(초), 아니면 없음. 소스를 시작한 뒤에만 채운다. 화면 틀 처리기가 쓴다.
     * 시작 상한 처리기는 아래 advancedFor 로 시계만 본다(검토 rev-ra I-1: 화면 틀이 끝내 오지 않아도 이미 나고 있는 소리를 끊지 않는다).
     */
    let soundingFor: () => number | undefined = () => undefined;
    /**
     * 시작 상한 처리기의 판정: 시계가 나아갔으면 그 소리 길이(초). 소리 출력 상태는 보지 않는다(시계는 돌 때만 나아가므로 나아갔다는 것이 곧 소리가
     * 났다는 것이다 — 화면 틀이 멈춘 동안 소리가 나다가 출력이 멈춰도 이미 난 소리를 끊고 다시 읽지 않는다, 라 재검토 N-1).
     */
    let advancedFor: () => number | undefined = () => undefined;
    preparingCount += 1;

    const finish = (why: TtsPlayResult) => {
      if (done) return;
      done = true;
      if (startTimer !== undefined) window.clearTimeout(startTimer);
      if (endTimer !== undefined) window.clearTimeout(endTimer);
      cancelFrame?.();
      if (started) playingCount -= 1;
      else preparingCount -= 1;
      if (source !== undefined) {
        // 끝 알림 뒤의 stop 은 아무 일도 없다. 끝나지 않은 소리는 여기서 멈춘다(기기 음성으로 바뀐 문장에 받아 온 소리가 섞이지 않게).
        source.onended = null;
        try {
          source.stop();
        } catch {
          // 시작 전 · 이미 멈춤
        }
      }
      settle(why);
    };

    const begin = (durationSeconds: number) => {
      if (done || started) return;
      started = true;
      if (ctx === context) stuck = false;
      preparingCount -= 1;
      playingCount += 1;
      if (startTimer !== undefined) window.clearTimeout(startTimer);
      startTimer = undefined;
      endTimer = window.setTimeout(
        () => finish("no-end"),
        Math.ceil(durationSeconds * MS_PER_SECOND) + options.endExtraMs,
      );
      options.onStart();
    };

    // 시작 상한: 끊기 전에 시계를 직접 본다. 나아갔으면 시작으로 보고 끝까지 내고, 아니면 소리 없이 끝낸다(대신 음성은 음성 접점이 읽는다)
    startTimer = window.setTimeout(() => {
      startTimer = undefined;
      if (started) return;
      const duration = advancedFor();
      if (duration === undefined) finish("start");
      else begin(duration);
    }, options.startTimeoutMs);

    const ctx = ensure();
    if (ctx === undefined) {
      // 소리 출력을 만들 수 없는 브라우저: 시작하지 못한 것과 같다(같은 차례 밖에서 알린다)
      queueMicrotask(() => finish("start"));
      return { result, stop: () => finish("stopped") };
    }
    resume(ctx);

    let decoded: Promise<AudioBufferLike>;
    try {
      decoded = ctx.decodeAudioData(bytes.slice(0));
    } catch {
      decoded = Promise.reject(new Error("decode"));
    }
    decoded.then(
      (buffer) => {
        if (done) return;
        let node: BufferSourceLike;
        try {
          node = ctx.createBufferSource();
          node.buffer = buffer;
          node.connect(ctx.destination);
        } catch {
          finish("decode");
          return;
        }
        source = node;
        const origin = ctx.currentTime;
        node.onended = () => {
          // 아주 짧은 소리는 시계를 보기 전에 끝날 수 있다: 시계가 나아갔으면 시작한 것으로 본다
          if (!started && ctx.currentTime > origin) begin(buffer.duration);
          if (started) finish("ended");
        };
        try {
          node.start();
        } catch {
          finish("start");
          return;
        }
        soundingFor = () =>
          ctx.state === RUNNING && ctx.currentTime > origin
            ? buffer.duration
            : undefined;
        advancedFor = () =>
          ctx.currentTime > origin ? buffer.duration : undefined;
        const check = () => {
          cancelFrame = undefined;
          if (done || started) return;
          const duration = soundingFor();
          if (duration !== undefined) {
            begin(duration);
            return;
          }
          cancelFrame = frame(check);
        };
        check();
      },
      () => finish("decode"),
    );

    return { result, stop: () => finish("stopped") };
  }

  return {
    wake,
    markStuck: () => {
      stuck = true;
    },
    state: () => context?.state,
    clock: () => context?.currentTime,
    isAwake,
    waking: () => pendingWakes > 0,
    whenAwake,
    play,
    playing: () => playingCount > 0,
    preparing: () => preparingCount > 0,
  };
}
