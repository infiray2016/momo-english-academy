// 마이크 점검 쪽 '긴 듣기'의 말해 주는 화면(둘째 기기, 브리프 2026-12-31-마이크/brief-listen-long). 칸마다 정해진 글을 문장마다 소리 내어 읽는다.
// - 소리는 앱의 합성 끝점(lib/tts/request)에서 문장마다 한 번 받아 메모리에 두고 되풀이해 낸다. 재생은 수업의 소리 출력(lib/tts/web-audio)이다.
// - 박자는 l-round 의 칸을 그대로 쓴다: 칸이 시작되고 L_SPEAK_AT_MS 뒤에 읽기 시작하고, 듣는 창을 넘길 문장은 읽지 않는다.
// - '그만하기'를 누를 때까지 계속 읽는다: 듣는 쪽을 늦게 시작하거나 판 수를 다르게 정해도 말 없는 칸이 생기지 않게 한다.
// - 읽은 칸마다 문장의 시작 · 끝을 로그로 보낸다. 배포 로그가 한 시간만 남으므로 줄마다 지난 칸들의 요약(past)을 함께 실어, 마지막 줄 하나로 모두 견준다. 듣는 쪽이 통째로 놓친 판이 정말 소리가 난 판인지를 칸 번호로 견준다. 글은 보내지 않는다.
// - React · DOM 없는 모듈이다. 단위 시험(tests/unit/mic-probe-round-l-sound.test.ts)이 가짜 소리로 돌린다.
import type { TtsAudioOutput, TtsPlayback } from "@/lib/tts/web-audio";
import { L_PASSAGES, type LPassageKey } from "./l-count";
import {
  L_LATE_MS,
  L_SPEAK_AT_MS,
  L_SPEAK_LAST_MS,
  type LEnv,
  type LSlot,
  type LTimers,
  lLiner,
  lNextSlot,
  lSlotAt,
  lSlotOf,
} from "./l-round";

/** 문장 사이의 쉼. 차례대로 돌려 쓴다. */
export const L_GAPS_MS = [600, 800, 1_000] as const;
/** 소리 하나를 받아 보는 수와 그 사이. */
const LOAD_TRIES = 3;
const LOAD_RETRY_MS = 500;

export type LSayView = {
  step: "loading" | "wait" | "say" | "done" | "failed";
  /** 지난 칸 수. */
  played: number;
  nextAt: number | null;
  /** 바로 앞 칸에서 소리를 내지 못했는가. */
  trouble: boolean;
};

export type LSpeakerDeps = LTimers & {
  wall(): number;
  /** 문장 하나의 소리. 받지 못하면 null(던지지 않는다). */
  load(text: string): Promise<ArrayBuffer | null>;
  output: Pick<TtsAudioOutput, "wake" | "play">;
  startTimeoutMs: number;
  endExtraMs: number;
  awake(on: boolean): void;
  env(): LEnv | null;
  send(body: string, reply: (ok: boolean) => void): void;
};

/** 줄에 싣는 지난 칸의 수(여섯 시간 반쯤). 다 실어도 줄의 상한 아래다. */
export const L_PAST_MAX = 200;
/** 지난 칸 하나: 칸 번호와 소리 난 문장 수(글의 문장 수와 같으면 다 읽은 것), 읽지 않았으면 까닭. */
export type LPast = [slot: number, said: number | LSilent];

/** 소리를 내지 못한 칸의 까닭: 늦게 깸 · 받아 둔 소리가 없음. */
type LSilent = "late" | "no-sound";

export class LSpeaker {
  private readonly sounds = new Map<string, ArrayBuffer>();
  private readonly line: ReturnType<typeof lLiner>;
  private playback: TtsPlayback | null = null;
  private timer: number | null = null;
  private played = 0;
  private past: LPast[] = [];
  private trouble = false;
  private over = false;

  constructor(
    private readonly deps: LSpeakerDeps,
    private readonly show: (view: LSayView) => void,
  ) {
    this.line = lLiner("say", deps.wall);
  }

  /** 시작 누름 안에서 부른다(소리 출력은 누름 안에서만 깨어난다). */
  start() {
    this.deps.output.wake("gesture");
    this.deps.awake(true);
    this.render("loading");
    void this.load().then(() => {
      if (this.over) return;
      this.log("begin", {
        env: this.deps.env(),
        sounds: this.sounds.size,
      });
      if (this.sounds.size === 0) {
        this.end("failed");
        return;
      }
      const wall = this.deps.wall();
      const here = lSlotOf(wall);
      this.wait(here.startAt + L_SPEAK_AT_MS > wall ? here : lNextSlot(wall));
    });
  }

  /** 소리가 나지 않을 때의 누름. */
  wake() {
    this.deps.output.wake("gesture");
  }

  stop() {
    if (this.over) return;
    this.log("end", {
      why: "stopped",
      played: this.played,
      past: this.past,
    });
    this.end("done");
  }

  /** 다시 보이면 화면 꺼짐 막기를 다시 건다. */
  shown() {
    if (!this.over) this.deps.awake(true);
  }

  leave() {
    if (!this.over) this.end("done");
  }

  /** 아직 없는 소리를 하나씩 받는다. */
  private async load() {
    for (const text of Object.values(L_PASSAGES).flat()) {
      for (let i = 0; i < LOAD_TRIES && !this.sounds.has(text); i += 1) {
        if (i > 0) await this.pause(LOAD_RETRY_MS);
        if (this.over) return;
        const bytes = await this.deps.load(text);
        if (bytes !== null) this.sounds.set(text, bytes);
      }
      // 첫 소리부터 못 받으면 나머지도 받지 못한다
      if (this.sounds.size === 0) return;
    }
  }

  private wait(slot: LSlot) {
    const at = slot.startAt + L_SPEAK_AT_MS;
    this.render("wait", at);
    this.timer = this.deps.later(
      () => {
        this.timer = null;
        void this.say(slot, at);
      },
      Math.max(0, at - this.deps.wall()),
    );
  }

  private async say(slot: LSlot, at: number) {
    const { deps } = this;
    const sounds = this.soundsOf(slot.passage);
    const silent: LSilent | null =
      deps.wall() - at > L_LATE_MS
        ? "late"
        : sounds === null
          ? "no-sound"
          : null;
    /** 문장마다 [시작, 끝](칸이 시작된 때부터 ms). */
    const lines: [number, number][] = [];
    const failed: string[] = [];
    if (silent === null && sounds !== null) {
      this.render("say");
      deps.output.wake("resume");
      const sinceSlot = () => Math.round(deps.wall() - slot.startAt);
      for (const [i, bytes] of sounds.entries()) {
        if (sinceSlot() > L_SPEAK_LAST_MS) break;
        const from = sinceSlot();
        this.playback = deps.output.play(bytes, {
          startTimeoutMs: deps.startTimeoutMs,
          endExtraMs: deps.endExtraMs,
          onStart: () => undefined,
        });
        const result = await this.playback.result;
        this.playback = null;
        if (this.over) return;
        if (result === "ended" || result === "no-end") {
          lines.push([from, sinceSlot()]);
        } else {
          failed.push(result);
        }
        await this.pause(L_GAPS_MS[i % L_GAPS_MS.length] ?? L_GAPS_MS[0]);
        if (this.over) return;
      }
    }
    this.played += 1;
    this.trouble = silent !== null || failed.length > 0;
    this.past = [
      ...this.past,
      [slot.no, silent ?? lines.length] satisfies LPast,
    ].slice(-L_PAST_MAX);
    this.log("said", {
      slot: slot.no,
      way: slot.way,
      passage: slot.passage,
      silent,
      // 글의 문장 수 · 소리가 난 문장의 때 · 소리가 나지 않은 문장의 까닭
      sentences: L_PASSAGES[slot.passage].length,
      lines,
      failed,
      // 이 칸까지의 지난 칸
      past: this.past,
    });
    // 못 받은 소리는 쉬는 동안 다시 받아 본다
    if (sounds === null) await this.load();
    if (this.over) return;
    this.wait(lSlotAt(slot.no + 1));
  }

  /** 글 한 벌의 소리. 하나라도 없으면 null 이다(빠진 문장을 못 들은 것으로 세지 않게). */
  private soundsOf(passage: LPassageKey): ArrayBuffer[] | null {
    const found = L_PASSAGES[passage].flatMap(
      (text) => this.sounds.get(text) ?? [],
    );
    return found.length === L_PASSAGES[passage].length ? found : null;
  }

  private end(step: "done" | "failed") {
    this.over = true;
    if (this.timer !== null) this.deps.cancelLater(this.timer);
    this.timer = null;
    this.playback?.stop();
    this.deps.awake(false);
    this.render(step);
  }

  private pause(ms: number): Promise<void> {
    return new Promise((resolve) => {
      this.deps.later(resolve, ms);
    });
  }

  private log(part: string, fields: Record<string, unknown>) {
    this.deps.send(this.line(part, fields), () => undefined);
  }

  private render(step: LSayView["step"], nextAt: number | null = null) {
    this.show({
      step,
      played: this.played,
      nextAt,
      trouble: this.trouble,
    });
  }
}
