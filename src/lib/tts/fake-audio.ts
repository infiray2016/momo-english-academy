// 시험용 가짜 소리 출력(AI 음성 plan 정한 것 9 · 묶음 라). window.AudioContext 를 대역으로 바꿔, 깨어 있음 · 깨우기 · 풀기 · 시계 · 끝 알림을
// 설정대로 흉내 내고 기록(window.__fakeAudio)에 남긴다. 소리는 만들지 않고 글도 받지 않는다(바이트 길이만 본다).
// 단위 시험은 window 를 globalThis 로 두고 부르고, e2e(묶음 마)는 Playwright addInitScript(installFakeAudio, 설정)로 쪽에 넣는다.
// 그래서 이 함수 밖의 이름(가져온 값 · 모듈 상수)을 쓰지 않고 `import type` 도 쓰지 않는다. 클래스 대신 함수 안의 객체를 쓴다.
// 예약은 부를 때마다 window.setTimeout · window.performance 를 읽는다(가짜 시계 · Playwright 시계가 덮은 것을 타려고).
// 설정은 늘 전부 넘긴다(기본값은 FAKE_AUDIO_DEFAULTS 를 펼쳐 쓴다 — 함수 안에서 바깥 상수를 읽을 수 없다).
// 앱 코드는 이 파일을 가져오지 않는다(시험 · e2e 만).

/** 가짜 소리 출력의 동작(기록의 config 를 바꾸면 다음 동작부터 따른다). */
export type FakeAudioConfig = {
  /**
   * 새로 만든 소리 출력의 상태: running(누른 적 있는 문서의 크롬처럼 누름 없이 돎) · suspended · interrupted(iOS 가 멈춘 상태 — 시계가 서
   * 있고 resume ok 면 running 으로).
   */
  initial: "running" | "suspended" | "interrupted";
  /** resume 의 결과: ok(running 으로) · never(그대로 — 누름 없이 깨우지 못하는 브라우저). */
  resume: "ok" | "never";
  /** 풀기: ok · fail. */
  decode: "ok" | "fail";
  /** 시계: runs · stuck(running 이어도 나아가지 않음 — 출력이 죽음). */
  clock: "runs" | "stuck";
  /** 푼 소리의 길이(ms). */
  durationMs: number;
  /** 재생 끝 알림: fires · never. */
  end: "fires" | "never";
  /** 1초의 ms(소리 길이 · 시계를 초로 바꾸는 단위 — 바깥 상수를 쓸 수 없어 설정으로 넘긴다). */
  msPerSecond: number;
};

/** 기본 설정(문제없이 도는 소리 출력). */
export const FAKE_AUDIO_DEFAULTS: FakeAudioConfig = {
  initial: "running",
  resume: "ok",
  decode: "ok",
  clock: "runs",
  durationMs: 800,
  end: "fires",
  msPerSecond: 1000,
};

export type FakeAudioRecord = {
  config: FakeAudioConfig;
  /** 만든 소리 출력 수. */
  contexts: number;
  /** 소리 출력을 만든 시각(performance.now ms, 만든 차례대로). */
  createdAt: number[];
  /** resume 을 부른 수. */
  resumes: number;
  /** suspend(재우기)를 부른 수(iPad 범위 안 수업 동안 0 이어야 한다 — iPad Google 음성 spec 설계 2). */
  suspends: number;
  /** close(닫기)를 부른 수(같음). */
  closes: number;
  /** 풀기를 부른 수와 그때 받은 바이트 길이. */
  decodes: number[];
  /** 재생을 시작한(start 를 부른) 시각(performance.now ms). */
  starts: number[];
  /** 소리가 실제로 난(시계가 돌며 재생된) 수 — 끝 알림까지 간 재생과 도중에 멈춘 재생 모두. */
  sounded: number;
  /** stop 을 부른 수. */
  stops: number;
  /** 지금 소리를 내는 재생 수. */
  playing: number;
};

export function installFakeAudio(given: FakeAudioConfig): void {
  const w = window as unknown as Record<string, unknown> & {
    setTimeout(fn: () => void, ms: number): number;
    clearTimeout(id: number | undefined): void;
    performance: { now(): number };
  };
  const config: FakeAudioConfig = Object.assign({}, given);
  const record: FakeAudioRecord = {
    config,
    contexts: 0,
    createdAt: [],
    resumes: 0,
    suspends: 0,
    closes: 0,
    decodes: [],
    starts: [],
    sounded: 0,
    stops: 0,
    playing: 0,
  };
  w.__fakeAudio = record;

  function FakeAudioContext(this: unknown) {
    record.contexts += 1;
    record.createdAt.push(w.performance.now());
    let state: string = record.config.initial;
    /** 시계가 쌓은 초(running 이고 시계가 돌 때만 나아간다). */
    let banked = 0;
    let runningSince: number | undefined =
      state === "running" ? w.performance.now() : undefined;
    const waiting: (() => void)[] = [];
    const elapsed = () =>
      runningSince === undefined || record.config.clock === "stuck"
        ? banked
        : banked +
          (w.performance.now() - runningSince) / record.config.msPerSecond;
    const ctx = {
      get state() {
        return state;
      },
      get currentTime() {
        return elapsed();
      },
      destination: {},
      resume() {
        record.resumes += 1;
        if (state === "running" || record.config.resume !== "ok")
          return Promise.resolve();
        state = "running";
        runningSince = w.performance.now();
        for (const run of waiting.splice(0)) run();
        return Promise.resolve();
      },
      suspend() {
        record.suspends += 1;
        if (state === "closed") return Promise.resolve();
        banked = elapsed();
        runningSince = undefined;
        state = "suspended";
        return Promise.resolve();
      },
      close() {
        record.closes += 1;
        banked = elapsed();
        runningSince = undefined;
        state = "closed";
        return Promise.resolve();
      },
      decodeAudioData(data: ArrayBuffer) {
        record.decodes.push(data.byteLength);
        if (record.config.decode !== "ok" || data.byteLength === 0)
          return Promise.reject(new Error("EncodingError"));
        // 진짜처럼 넘긴 버퍼를 떼어 간다(부르는 쪽이 원본을 넘기면 다시 읽을 수 없다)
        try {
          structuredClone(data, { transfer: [data] });
        } catch {
          // 떼어 갈 수 없는 환경
        }
        return Promise.resolve({
          duration: record.config.durationMs / record.config.msPerSecond,
        });
      },
      createBufferSource() {
        let timer: number | undefined;
        let live = false;
        let stopped = false;
        const node = {
          buffer: null as { duration: number } | null,
          onended: null as (() => void) | null,
          connect() {
            return undefined;
          },
          start() {
            record.starts.push(w.performance.now());
            const run = () => {
              if (stopped) return;
              if (record.config.clock === "stuck") return;
              live = true;
              record.sounded += 1;
              record.playing += 1;
              if (record.config.end !== "fires") return;
              timer = w.setTimeout(
                () => {
                  timer = undefined;
                  if (!live) return;
                  live = false;
                  record.playing -= 1;
                  node.onended?.();
                },
                (node.buffer?.duration ?? 0) * record.config.msPerSecond,
              );
            };
            if (state === "running") run();
            else waiting.push(run);
          },
          stop() {
            record.stops += 1;
            stopped = true;
            w.clearTimeout(timer);
            if (live) {
              live = false;
              record.playing -= 1;
            }
            // 진짜는 stop 뒤에도 끝 알림을 낸다(같은 차례 밖에서)
            w.setTimeout(() => node.onended?.(), 0);
          },
        };
        return node;
      },
    };
    return ctx;
  }
  w.AudioContext = FakeAudioContext;
  w.webkitAudioContext = undefined;
}
