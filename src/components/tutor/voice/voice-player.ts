// 소리를 차례대로 내는 재생기(13절 C324). 한 번에 하나만 읽고, 새 읽기는 앞 읽기를 끊는다.
// 소리를 가져오지 못하거나 내지 못하면 거기서 끝낸다. 기기의 목소리로 바꾸는 길은 없다.

import type { LiveAct, LiveSound } from "@/core/tutor/reading/contract";
import type { TtsAudioOutput, TtsPlayback } from "@/lib/tts/web-audio";
import {
  type FetchSound,
  type Lang,
  type Part,
  type Sound,
  soundShelfOf,
  splitParts,
  type Taken,
} from "./voice-parts";

/** 서버가 설정에서 읽어 수업 화면에 주는 값(src/server/tutor/settings.ts 의 readTutorFrame). */
export type PlayLimits = {
  /** 소리 출력이 깨어나거나 소리가 나기 시작하기를 기다리는 시간(tts.start_timeout_ms). */
  startTimeoutMs: number;
  /** 소리의 길이보다 더 기다리는 시간(speech.speak_end_timeout_extra_seconds). */
  endExtraMs: number;
  /** 한 묶음에서 미리 청해 두는 토막의 수(tts.prefetch_concurrency). 브라우저가 한 서버에 여는 연결은 여섯이라, 아이의 입력이 지나갈 자리를 남긴다. */
  ahead: number;
};
/** 한 토막이 끝나고 다음 토막이 나기 전의 조용한 틈(실험 값, 13절 C327). 요청자가 귀로 듣고 0.3초를 둔 것을 골랐다. */
const GAP_MS = 300;
/** 받은 소리를 브라우저 메모리에 두는 크기. */
const SHELF_BYTES = 16 * 1024 * 1024;

export type NowReading = { key: string; text: string; lang: Lang };
/** 읽기 하나가 끝났을 때 알리는 때. 어느 수업의 무엇인지는 부르는 쪽이 붙인다. */
export type ReadReport = Required<
  Omit<LiveSound, "lessonId" | "kind" | "turn" | "round">
>;
/** 읽기 하나가 지금까지 소리로 어디까지 났는가(LiveAct.heard). */
export type Heard = NonNullable<LiveAct["heard"]>;
export type VoiceState = {
  /** 지금 읽는 것의 이름(소리를 기다리는 동안도 든다). */
  playing: string | null;
  /** 지금 소리가 나고 있는 토막. 읽기가 이어지는 동안에는 다음 토막이 날 때까지 앞 토막이다(문장 사이에 짚은 표시가 다른 곳으로 가지 않게). */
  now: NowReading | null;
  /** 브라우저가 소리를 막고 있어, 화면을 눌러야 하는가. */
  isAsleep: boolean;
  /** 마지막으로 읽으려던 소리를 내지 못했는가. */
  hasFailed: boolean;
  /** 마지막 읽기가 끝난 까닭. 아직 끝난 읽기가 없으면 null. */
  lastResult: ReadReport["result"] | null;
};
/** 누른 읽기에 덧붙이는 것. */
export type TapMore = {
  /** 토막 하나가 끝까지 난 때마다, 지금까지 다 난 토막의 수를 알린다. */
  onPart?: (played: number) => void;
  /** 다 읽은 뒤에 이어서 읽을 것. 앞의 것을 다 읽은 때부터 이 이름으로 읽는다. */
  tail?: { key: string; parts: readonly Part[] };
  onEnd?: Run["onEnd"];
};
type Run = {
  key: string;
  parts: Part[];
  taken: Taken[];
  /** 뒤에 이어질 토막이 더 올 수 있는가. */
  isOpen: boolean;
  isOver: boolean;
  /** 토막이 더 왔거나 다 왔을 때 부른다. */
  onMore: () => void;
  playback: TtsPlayback | null;
  from: number;
  report: ReadReport;
  onEnd: (report: ReadReport) => void;
  onPart?: TapMore["onPart"];
  /** 이름이 바뀌는 자리(tail 의 첫 토막). */
  tail: { key: string; at: number } | null;
};
/** 나중에 토막을 이어 붙이는 읽기. 이미 끝났거나 끊긴 뒤에는 아무 일도 하지 않는다. */
export type Reading = {
  add: (parts: readonly Part[]) => void;
  /** 더 올 토막이 없다. 남은 것을 다 읽으면 끝난다. */
  close: () => void;
  stop: () => void;
  /** 부른 때까지 난 것. 끝났거나 끊긴 뒤에도 부를 수 있다. */
  heard: () => Heard;
};
/**
 * 아직 읽는 중이면 playing 이다(첫 소리를 가져오는 중도 든다. 그때 soundMs 는 null).
 * 누르기 전에 이미 끊긴 말(실패 · 막힘 · 아이가 멈춤)은 silent 이고, 끊긴 때까지만 잰다. 나머지는 글로만 보였기 때문이다.
 */
function heardOf({ report, isOver }: Run, now: number): Heard {
  const { parts, played, firstSoundMs, endMs, result } = report;
  const until = isOver ? (endMs ?? firstSoundMs) : now;
  return {
    parts,
    played,
    soundMs:
      firstSoundMs === null || until === null
        ? null
        : Math.max(0, until - firstSoundMs),
    state: !isOver ? "playing" : result === "ended" ? "ended" : "silent",
  };
}

export function createVoicePlayer({
  output,
  fetchSound,
  limits,
  clock,
  rest,
}: {
  output: Pick<
    TtsAudioOutput,
    "wake" | "isAwake" | "waking" | "whenAwake" | "play"
  > & {
    /** 소리 출력을 재운다. 다시 쓰려면 깨워야 한다. */
    sleep: () => void;
  };
  fetchSound: FetchSound;
  /** 수업 화면이 붙기 전에는 null 이고, 그때에는 깨우기만 하고 읽지 않는다. */
  limits: () => PlayLimits | null;
  /** 지금(ms). */
  clock: () => number;
  /** 이만큼(ms) 기다린다. */
  rest: (ms: number) => Promise<void>;
}) {
  const shelf = soundShelfOf(fetchSound, SHELF_BYTES);
  const listeners = new Set<() => void>();
  let state: VoiceState = {
    playing: null,
    now: null,
    isAsleep: true,
    hasFailed: false,
    lastResult: null,
  };
  let current: Run | null = null;
  const set = (patch: Partial<VoiceState>) => {
    state = { ...state, ...patch };
    for (const listener of listeners) listener();
  };
  const since = (run: Run) => Math.round(clock() - run.from);

  function finish(run: Run, result: ReadReport["result"]) {
    if (run.isOver) return;
    run.isOver = true;
    const { report, playback } = run;
    report.result = result;
    // 다 읽은 것은 마지막 토막이 끝난 때가 이미 적혀 있다
    if (result === "stopped" || result === "failed") report.endMs = since(run);
    playback?.stop();
    run.onMore();
    current = null;
    // 미리 청한 것이 뒤에 쌓여 다음 읽기와 아이의 입력이 지나갈 자리를 막지 않게 한다
    shelf.cutWaiting();
    set({
      playing: null,
      now: null,
      isAsleep: result === "blocked" || state.isAsleep,
      hasFailed: result === "failed" || state.hasFailed,
      lastResult: result,
    });
    run.onEnd(report);
  }
  /** 지금 읽을 토막부터 몇 개를 미리 청한다. */
  function load(run: Run, { ahead }: PlayLimits) {
    const { parts, taken, report } = run;
    while (
      taken.length < Math.min(parts.length, report.played + ahead) &&
      !run.isOver
    ) {
      const at = taken.length;
      const got = shelf.take(parts[at] as Part);
      taken.push(got);
      if (!got.isNew) continue;
      if (at === 0) report.requestMs = since(run);
      got.sound.then((sound) => {
        if (!sound || run.isOver) return;
        if (at === 0) report.loadedMs = since(run);
        report.retakes += sound.retakes;
      });
    }
  }
  /** 소리 하나를 끝까지 낸다. 끝까지 나지 않았으면 그 까닭을 준다. */
  async function play(
    run: Run,
    part: Part,
    { bytes, isPaused }: Sound,
    { startTimeoutMs, endExtraMs }: PlayLimits,
  ) {
    const { report } = run;
    run.playback = output.play(bytes, {
      startTimeoutMs,
      endExtraMs,
      onStart: () => {
        report.firstSoundMs ??= since(run);
        if (isPaused) report.pausedParts += 1;
        set({
          now: { key: run.key, ...part },
          isAsleep: false,
          hasFailed: false,
        });
      },
    });
    const result = await run.playback.result;
    run.playback = null;
    if (result === "ended" || result === "no-end") return null;
    return result === "start" && !output.isAwake() ? "blocked" : "failed";
  }
  async function go(run: Run) {
    const given = limits();
    if (!given || (!output.isAwake() && !output.waking()))
      return finish(run, "blocked");
    load(run, given);
    if (!(await output.whenAwake(given.startTimeoutMs)))
      return finish(run, "blocked");
    /** 앞 토막이 끝난 때. */
    let endedAt: number | null = null;
    while (!run.isOver) {
      const at = run.report.played;
      const part = run.parts[at];
      if (!part) {
        if (!run.isOpen) return finish(run, "ended");
        await new Promise<void>((done) => {
          run.onMore = done;
        });
        continue;
      }
      load(run, given);
      const sound = await run.taken[at]?.sound;
      if (run.isOver) return;
      if (!sound) return finish(run, "failed");
      // 다음 소리를 기다린 시간도 틈에 든다
      const gap = endedAt === null ? 0 : endedAt + GAP_MS - clock();
      if (gap > 0) await rest(gap);
      if (run.isOver) return;
      const why = await play(run, part, sound, given);
      if (run.isOver) return;
      if (why) return finish(run, why);
      endedAt = clock();
      run.report.played += 1;
      run.report.endMs = since(run);
      if (run.tail?.at === run.report.played) {
        run.key = run.tail.key;
        set({ playing: run.key, now: null });
      }
      run.onPart?.(run.report.played);
    }
  }

  const stop = () => {
    if (current) finish(current, "stopped");
  };
  /** 읽기를 시작한다. 앞 읽기는 끊는다. from 은 걸린 시간을 재는 기준이다. */
  function begin(
    key: string,
    parts: readonly Part[],
    from: number,
    onEnd: Run["onEnd"],
    { onPart, tail }: TapMore = {},
  ): Reading {
    stop();
    const run: Run = {
      key,
      parts: [],
      taken: [],
      isOpen: true,
      isOver: false,
      onMore: () => undefined,
      playback: null,
      from,
      report: {
        parts: 0,
        chars: 0,
        requestMs: null,
        loadedMs: null,
        firstSoundMs: null,
        endMs: null,
        played: 0,
        retakes: 0,
        pausedParts: 0,
        result: "ended",
      },
      onEnd,
      onPart,
      tail: null,
    };
    const add: Reading["add"] = (more) => {
      if (run.isOver) return;
      run.parts.push(...splitParts(more));
      run.report.parts = run.parts.length;
      run.report.chars = run.parts.reduce((n, { text }) => n + text.length, 0);
    };
    add(parts);
    if (tail) {
      run.tail = { key: tail.key, at: run.parts.length };
      add(tail.parts);
    }
    current = run;
    set({ playing: key, now: null });
    go(run);
    return {
      add: (more) => {
        add(more);
        const given = limits();
        if (given && !run.isOver) load(run, given);
        run.onMore();
      },
      close: () => {
        run.isOpen = false;
        run.onMore();
      },
      stop: () => finish(run, "stopped"),
      heard: () => heardOf(run, since(run)),
    };
  }

  /** 소리 출력을 깨우고, 정말 깨어났는지 본다. */
  const wake = (from: "gesture" | "resume" = "gesture") => {
    if (output.isAwake()) return;
    output.wake(from);
    if (from === "gesture") set({ isAsleep: false });
    const given = limits();
    if (!given) return;
    output
      .whenAwake(given.startTimeoutMs)
      .then((isAwake) => set({ isAsleep: !isAwake }));
  };
  return {
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    state: () => state,
    /** 누름을 처리하는 안에서 기다림 없이 부른다(resume 은 쪽이 다시 보일 때). */
    wake,
    stop,
    /** 수업을 떠났다. 읽던 것을 멈추고 소리 출력을 재운다. */
    sleep() {
      stop();
      output.sleep();
      set({ isAsleep: true });
    },
    /** 아이가 눌러 듣는다. 같은 것을 읽는 중이면 멈춘다. */
    tap(
      key: string,
      parts: readonly Part[],
      onEnd: Run["onEnd"],
      more?: TapMore,
    ) {
      const isSame = current?.key === key;
      stop();
      if (isSame || splitParts(parts).length === 0) return;
      const from = clock();
      wake();
      begin(key, parts, from, onEnd, more).close();
    },
    /** 선생님의 말처럼 나중에 토막이 더 오는 것을 읽는다. */
    begin,
    /** 다른 수업이 열렸다. 앞 수업에서 받아 둔 소리와 실패했다는 표시를 버린다(수업마다 빠르기가 다를 수 있다). */
    renew() {
      shelf.dropReceived();
      set({ hasFailed: false });
    },
  };
}
export type VoicePlayer = ReturnType<typeof createVoicePlayer>;
