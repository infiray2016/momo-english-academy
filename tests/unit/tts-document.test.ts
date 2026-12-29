// 문서 단위 객체와 합성 끝점 요청기(AI 음성 plan 묶음 라 · 정한 것 2 · 3 · 접점 라 · 바, spec 설계 1 '미리 받기' · 설계 3 '보관' · 설계 5,
// 정본 AC-28f · AC-28i · AC-28m · AC-N35). 미리 받기의 동시 요청 상한, 차례가 온 요청의 따로 나감, 한 문장 요청 두 번까지, 기다림은 차례가
// 온 때부터, '쉬는 중' 답, 글 길이에 걸린 줄 · 수업 밖의 그때 만든 글은 요청 0(아이가 말한 이름이 든 글은 요청이 나감 — 13절 C265), 끊김,
// 메모리 상한, 기기 저장소 쓰기 0 을 본다. 가짜 끝점 · 가짜 시계.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("client-only", () => ({}));

import { TTS_TEXT_MAX_CHARS } from "@/core/tts/path";
import {
  createTtsDocument,
  TTS_MEMORY_MAX_BYTES,
  type TtsLine,
} from "@/lib/tts/document";
import { FAKE_AUDIO_DEFAULTS } from "@/lib/tts/fake-audio";
import { requestTtsAudio, TTS_SPEAK_PATH } from "@/lib/tts/request";
import {
  type AudioContextLike,
  createTtsAudioOutput,
} from "@/lib/tts/web-audio";
import {
  cleanupDevice,
  fakeAudio,
  fakeEndpoint,
  installDevice,
  lessonContext,
  makeDocument,
  ttsClient,
  ttsKeepClient,
} from "./tts-device-harness";

const line = (text: string, extra: Partial<TtsLine> = {}): TtsLine => ({
  text,
  use: "teacher_en",
  lang: "en-US",
  teacher: "mina",
  rate: 1,
  kind: "fixed",
  ...extra,
});

function openDocument(endpoint = fakeEndpoint()) {
  const doc = makeDocument(endpoint);
  doc.beginLesson(lessonContext());
  return { doc, endpoint };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
  installDevice();
});
afterEach(() => cleanupDevice());

describe("미리 받기(AC-28f)", () => {
  it("AC-28f 동시에 나가 있는 미리 받기는 tts.prefetch_concurrency 까지이고 넣은 차례대로 모두 나간다", async () => {
    const { doc, endpoint } = openDocument();
    const texts = Array.from(
      { length: ttsClient.prefetchConcurrency + 2 },
      (_, i) => `Line number ${i}.`,
    );
    for (const text of texts) doc.prefetch(line(text));
    expect(endpoint.open).toBe(ttsClient.prefetchConcurrency);
    await vi.advanceTimersByTimeAsync(1000);
    expect(endpoint.maxOpen).toBe(ttsClient.prefetchConcurrency);
    expect(endpoint.bodies.map((b) => b.text)).toEqual(texts);
    expect(texts.every((t) => doc.peekReady(line(t)))).toBe(true);
  });

  it("AC-28f 차례가 온 줄의 요청은 미리 받기 상한과 따로 곧바로 나간다", async () => {
    const { doc, endpoint } = openDocument(
      fakeEndpoint([], { after: 500, result: "ok" }),
    );
    for (let i = 0; i < ttsClient.prefetchConcurrency; i += 1)
      doc.prefetch(line(`Ahead ${i}.`));
    const ready = doc.whenReady(line("Now please."), {
      deadline: performance.now() + ttsClient.fetchTimeoutMs,
    });
    expect(endpoint.open).toBe(ttsClient.prefetchConcurrency + 1);
    await vi.advanceTimersByTimeAsync(500);
    expect(await ready).toEqual({ ok: true });
  });

  it("AC-28f 요청 본문은 글 · 쓰임 · 언어 · 선생님 · 빠르기 · 갈래 · 세션뿐이고, 같은 줄은 한 번만 받는다", async () => {
    const { doc, endpoint } = openDocument();
    doc.prefetch(line("  Hi, Sky!  ", { kind: "named" }));
    doc.prefetch(line("Hi, Sky!", { kind: "named" }));
    await vi.advanceTimersByTimeAsync(200);
    expect(endpoint.bodies).toEqual([
      {
        text: "Hi, Sky!",
        use: "teacher_en",
        lang: "en-US",
        teacher: "mina",
        rate: 1,
        kind: "named",
        sessionId: "s-1",
      },
    ]);
  });

  it("AC-28i 미리 받기가 실패한 줄은 그것만으로 대신 음성이 되지 않고 차례가 온 뒤 한 번 다시 요청한다(한 문장 요청 두 번까지)", async () => {
    const { doc, endpoint } = openDocument(
      fakeEndpoint([
        { after: 50, result: "error" },
        { after: 50, result: "error" },
      ]),
    );
    doc.prefetch(line("Try again."));
    await vi.advanceTimersByTimeAsync(100);
    const ready = doc.whenReady(line("Try again."), {
      deadline: performance.now() + ttsClient.fetchTimeoutMs,
    });
    await vi.advanceTimersByTimeAsync(100);
    expect(await ready).toEqual({ ok: false, why: "error" });
    expect(endpoint.bodies).toHaveLength(2);
  });

  it("AC-28i 기다림은 읽을 차례가 온 때부터 tts.fetch_timeout_ms 다: 요청 뒤 상한보다 오래 걸렸어도 차례 뒤 상한 안에 오면 AI 음성이다", async () => {
    const late = ttsClient.fetchTimeoutMs + 500;
    const { doc } = openDocument(fakeEndpoint([{ after: late, result: "ok" }]));
    doc.prefetch(line("Slow but fine."));
    await vi.advanceTimersByTimeAsync(1000);
    const ready = doc.whenReady(line("Slow but fine."), {
      deadline: performance.now() + ttsClient.fetchTimeoutMs,
    });
    await vi.advanceTimersByTimeAsync(late);
    expect(await ready).toEqual({ ok: true });
  });

  it("AC-28i 차례가 온 때부터 tts.fetch_timeout_ms 안에 준비되지 않으면 timeout 이다(다시 요청해도 상한은 늘지 않는다)", async () => {
    const { doc } = openDocument(
      fakeEndpoint([], { after: ttsClient.fetchTimeoutMs * 2, result: "ok" }),
    );
    const ready = doc.whenReady(line("Too slow."), {
      deadline: performance.now() + ttsClient.fetchTimeoutMs,
    });
    await vi.advanceTimersByTimeAsync(ttsClient.fetchTimeoutMs - 1);
    let settled = false;
    void ready.then(() => {
      settled = true;
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await ready).toEqual({ ok: false, why: "timeout" });
  });

  it("AC-28i 미리 받기의 '쉬는 중' 답을 받으면 그 수업은 요청하지 않고(미리 받기 · 차례 모두 0) 다음 수업을 열면 다시 요청한다", async () => {
    const { doc, endpoint } = openDocument(
      fakeEndpoint([{ after: 50, result: "resting" }]),
    );
    doc.prefetch(line("First."));
    doc.prefetch(line("Second."));
    await vi.advanceTimersByTimeAsync(200);
    expect(doc.lesson().stopped).toBe("resting");
    const sent = endpoint.bodies.length;
    doc.prefetch(line("Third."));
    expect(
      await doc.whenReady(line("Fourth."), { deadline: performance.now() + 1 }),
    ).toEqual({ ok: false, why: "resting" });
    await vi.advanceTimersByTimeAsync(200);
    expect(endpoint.bodies.length).toBe(sent);
    doc.beginLesson(lessonContext());
    doc.prefetch(line("Third."));
    expect(endpoint.bodies.length).toBe(sent + 1);
  });

  it("AC-28i 아이가 말한 이름이 든 그때 만든 글도 다른 글과 같이 미리 받기 요청이 나가고(13절 C265), 글 길이 상한을 넘는 글은 요청이 없다", async () => {
    const { doc, endpoint } = openDocument();
    doc.prefetch(line("Do you like to play with Jimin?", { kind: "made" }));
    doc.prefetch(line("x".repeat(TTS_TEXT_MAX_CHARS + 1)));
    doc.prefetch(line("Nice to meet you, Sky!", { kind: "made" }));
    await vi.advanceTimersByTimeAsync(200);
    expect(endpoint.bodies.map((b) => b.text)).toEqual([
      "Do you like to play with Jimin?",
      "Nice to meet you, Sky!",
    ]);
  });

  it("AC-28g 기다림을 끊으면 가져오는 중인 요청도 끊고 늦게 온 소리를 쓰지 않으며, 다음 차례에는 그 줄을 새로 받는다", async () => {
    const { doc, endpoint } = openDocument(
      fakeEndpoint([], { after: 400, result: "ok" }),
    );
    const controller = new AbortController();
    const ready = doc.whenReady(line("Cut me."), {
      deadline: performance.now() + ttsClient.fetchTimeoutMs,
      signal: controller.signal,
    });
    await vi.advanceTimersByTimeAsync(100);
    controller.abort();
    expect(await ready).toEqual({ ok: false, cancelled: true });
    expect(endpoint.aborted.map((b) => b.text)).toEqual(["Cut me."]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(doc.peekReady(line("Cut me."))).toBe(false);
    const again = doc.whenReady(line("Cut me."), {
      deadline: performance.now() + ttsClient.fetchTimeoutMs,
    });
    await vi.advanceTimersByTimeAsync(400);
    expect(await again).toEqual({ ok: true });
    expect(endpoint.bodies).toHaveLength(2);
  });

  it("AC-28f 받은 소리는 수업을 넘어 문서가 열린 동안 남고, 메모리 상한(TTS_MEMORY_MAX_BYTES)을 넘으면 오래 쓰지 않은 줄부터 버린다", async () => {
    const half = Math.floor(TTS_MEMORY_MAX_BYTES / 2) + 1;
    const { doc } = openDocument(
      fakeEndpoint([], { after: 10, result: "ok", size: half }),
    );
    doc.prefetch(line("One."));
    await vi.advanceTimersByTimeAsync(20);
    doc.beginLesson(lessonContext());
    expect(doc.peekReady(line("One."))).toBe(true);
    doc.prefetch(line("Two."));
    await vi.advanceTimersByTimeAsync(20);
    expect(doc.peekReady(line("One."))).toBe(false);
    expect(doc.peekReady(line("Two."))).toBe(true);
  });

  it("AC-28h 기계가 스스로 부른 줄(걸린 것 없음)은 깨어 있는 소리 출력에서 같은 글의 준비된 소리를 새 요청 없이 쓴다. 멈춘 수업이면 쓰지 않는다", async () => {
    const { doc, endpoint } = openDocument();
    doc.prefetch(line("Say it again."));
    await vi.advanceTimersByTimeAsync(200);
    doc.wake();
    expect(doc.claim("Say it again.")).toMatchObject({
      path: "ai",
      startTimeoutMs: ttsClient.startTimeoutMs,
    });
    expect(doc.claim("Never fetched.")).toBeUndefined();
    expect(endpoint.bodies).toHaveLength(1);
    for (let i = 0; i < ttsClient.fallbackStreakMax; i += 1)
      doc.afterLine({ path: "device", why: "timeout" });
    expect(doc.lesson().stopped).toBe("streak");
    expect(doc.claim("Say it again.")).toBeUndefined();
  });

  it("AC-28i 글 길이 · 잠김으로 기기 음성이 된 문장은 이어진 대신 음성 셈에 들지 않는다", () => {
    const { doc } = openDocument();
    for (const why of [
      "length",
      "locked",
      "timeout",
      "length",
      "error",
    ] as const)
      doc.afterLine({ path: "device", why });
    expect(doc.lesson()).toEqual({ streak: 2, stopped: null });
  });
});

describe("합성 끝점 요청기(접점 바)", () => {
  const body = {
    text: "Hello.",
    use: "teacher_en" as const,
    lang: "en-US",
    teacher: "rio",
    rate: 0.9,
    kind: "fixed" as const,
  };
  const reply =
    (status: number, type: string, payload: BodyInit | null) => async () =>
      new Response(payload, { status, headers: { "content-type": type } });

  it("AC-28f 같은 출처 POST 한 번(JSON 본문 · 쿠키 같은 출처 · 캐시 없음)이고 200 소리 바이트를 그대로 돌려준다", async () => {
    const calls: [string, RequestInit][] = [];
    const result = await requestTtsAudio(body, {
      fetchImpl: async (input, init) => {
        calls.push([input, init]);
        return new Response(new Uint8Array([1, 2, 3]), {
          status: 200,
          headers: { "content-type": "audio/mpeg" },
        });
      },
    });
    expect(result).toMatchObject({ ok: true });
    expect(result.ok && result.bytes.byteLength).toBe(3);
    expect(calls).toHaveLength(1);
    const [input, init] = calls[0] ?? ["", {}];
    expect(input).toBe(TTS_SPEAK_PATH);
    expect(init).toMatchObject({
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
    });
    expect(JSON.parse(String(init.body))).toEqual(body);
  });

  it("AC-28i 503 { t: resting } 만 '쉬는 중'이고, 그 밖의 답 · 소리가 아닌 200 · 빈 소리 · 연결 실패는 error, 끊으면 aborted 다", async () => {
    expect(
      await requestTtsAudio(body, {
        fetchImpl: reply(503, "application/json", '{"t":"resting"}'),
      }),
    ).toEqual({ ok: false, failure: "resting" });
    for (const [status, type, payload] of [
      [503, "application/json", '{"t":"error"}'],
      [504, "application/json", '{"t":"timeout"}'],
      [429, "application/json", '{"t":"limit"}'],
      [502, "application/json", '{"t":"error"}'],
      [400, "application/json", '{"t":"invalid"}'],
      [401, "text/plain", "no"],
      [200, "application/json", "{}"],
      [200, "audio/mpeg", null],
    ] as const) {
      expect(
        await requestTtsAudio(body, {
          fetchImpl: reply(status, type, payload),
        }),
      ).toEqual({ ok: false, failure: "error" });
    }
    expect(
      await requestTtsAudio(body, {
        fetchImpl: async () => {
          throw new TypeError("network");
        },
      }),
    ).toEqual({ ok: false, failure: "error" });
    const controller = new AbortController();
    controller.abort();
    expect(
      await requestTtsAudio(body, {
        signal: controller.signal,
        fetchImpl: async () => {
          throw new DOMException("aborted", "AbortError");
        },
      }),
    ).toEqual({ ok: false, failure: "aborted" });
  });
});

describe("기기 저장소 · 소리 통로(AC-28m · AC-28g)", () => {
  it("AC-28m 미리 받기 · 기다림 · 읽기 한 바퀴에서 기기 저장소(localStorage · sessionStorage · IndexedDB · Cache Storage)를 건드리지 않는다", async () => {
    const touched: string[] = [];
    const trap = (name: string) =>
      new Proxy(
        {},
        {
          get: () => {
            touched.push(name);
            return () => undefined;
          },
        },
      );
    for (const name of [
      "localStorage",
      "sessionStorage",
      "indexedDB",
      "caches",
    ])
      vi.stubGlobal(name, trap(name));
    const { doc } = openDocument();
    doc.prefetch(line("Store nothing."));
    await vi.advanceTimersByTimeAsync(200);
    doc.wake();
    doc.arm("Store nothing.", {
      path: "ai",
      line: line("Store nothing."),
      calledAt: 0,
    });
    expect(doc.claim("Store nothing.")).toMatchObject({ path: "ai" });
    expect(touched).toEqual([]);
  });

  it("AC-28m · AC-28g 기기 소리 길의 소스는 기기 저장소와 소리 통로 꼴(navigator.audioSession)을 쓰지 않는다", () => {
    const dir = join(process.cwd(), "src/lib/tts");
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".ts"))) {
      const text = readFileSync(join(dir, file), "utf8").replace(
        /^\s*(\/\/|\*).*$/gm,
        "",
      );
      // 표지 파일(voice-mark.ts)만 '이 수업은 기기 음성' 표지 열쇠 하나로 localStorage 에 닿는다(iPad AI 음성 켜기 spec 설계 7-4, 컨트롤러 판정 — 묶음 마)
      expect(text, file).not.toMatch(
        file === "voice-mark.ts"
          ? /sessionStorage|indexedDB|caches\.|audioSession/
          : /localStorage|sessionStorage|indexedDB|caches\.|audioSession/,
      );
    }
  });
});

describe("고침 1: 보내는 길 한 곳 · 미리 받기 차례열(검토 rev-ra M-3 · M-5)", () => {
  it("AC-28i whenReady 를 직접 불러도 글 길이 상한을 넘는 글 · 멈춘 수업의 줄은 소리 요청 없이 그 까닭으로 끝나고, 아이가 말한 이름이 든 그때 만든 글은 다른 글과 같이 요청이 나간다(13절 C265)", async () => {
    const { doc, endpoint } = openDocument();
    const deadline = () => performance.now() + ttsClient.fetchTimeoutMs;
    const named = doc.whenReady(line("Do you like Jimin?", { kind: "made" }), {
      deadline: deadline(),
    });
    await vi.advanceTimersByTimeAsync(500);
    expect(await named).toEqual({ ok: true });
    const sent = ["Do you like Jimin?"];
    expect(endpoint.bodies.map((b) => b.text)).toEqual(sent);
    expect(
      await doc.whenReady(line("x".repeat(TTS_TEXT_MAX_CHARS + 1)), {
        deadline: deadline(),
      }),
    ).toEqual({ ok: false, why: "length" });
    for (let i = 0; i < ttsClient.fallbackStreakMax; i += 1)
      doc.afterLine({ path: "device", why: "timeout" });
    expect(
      await doc.whenReady(line("Stopped now."), { deadline: deadline() }),
    ).toEqual({
      ok: false,
      why: "streak",
    });
    await vi.advanceTimersByTimeAsync(500);
    expect(endpoint.bodies.map((b) => b.text)).toEqual(sent);
  });

  it("AC-28f 미리 받기 중인 줄 하나를 끊어도 차례열이 멈추지 않고 남은 줄이 곧바로 이어 나간다", async () => {
    const { doc, endpoint } = openDocument(
      fakeEndpoint([], { after: 1000, result: "ok" }),
    );
    const texts = Array.from(
      { length: ttsClient.prefetchConcurrency + 1 },
      (_, i) => `Queued ${i}.`,
    );
    for (const text of texts) doc.prefetch(line(text));
    expect(endpoint.bodies).toHaveLength(ttsClient.prefetchConcurrency);
    const controller = new AbortController();
    void doc.whenReady(line("Queued 0."), {
      deadline: performance.now() + 5000,
      signal: controller.signal,
    });
    controller.abort();
    await vi.advanceTimersByTimeAsync(0);
    expect(endpoint.bodies.map((b) => b.text)).toEqual(texts);
  });

  it("AC-28f 수업을 닫으면(endLesson) 미리 받기 차례열을 비우고 미리 받기 중인 요청을 끊어, 닫은 뒤 새 소리 요청이 나가지 않는다", async () => {
    const { doc, endpoint } = openDocument(
      fakeEndpoint([], { after: 1000, result: "ok" }),
    );
    for (let i = 0; i < ttsClient.prefetchConcurrency + 3; i += 1)
      doc.prefetch(line(`Leave ${i}.`));
    const sent = endpoint.bodies.length;
    doc.endLesson();
    expect(endpoint.aborted).toHaveLength(sent);
    doc.prefetch(line("After leaving."));
    await vi.advanceTimersByTimeAsync(5000);
    expect(endpoint.bodies).toHaveLength(sent);
  });

  it("AC-28f 수업을 열지 않은 동안(beginLesson 전 · endLesson 뒤)에는 그때 만든 글의 요청이 나가지 않는다: 미리 받기는 보내지 않고 준비 기다림은 요청 없이 끊김으로 끝난다(이름 확인을 걷은 뒤에도 남는 지킴, 13절 C265)", async () => {
    const endpoint = fakeEndpoint([], { after: 10, result: "ok" });
    const doc = makeDocument(endpoint);
    const deadline = () => performance.now() + ttsClient.fetchTimeoutMs;
    const made = (text: string) => line(text, { kind: "made" });
    // 수업을 열기 전
    doc.prefetch(made("Before the lesson."));
    expect(
      await doc.whenReady(made("Before the lesson."), { deadline: deadline() }),
    ).toEqual({ ok: false, cancelled: true });
    await vi.advanceTimersByTimeAsync(5000);
    expect(endpoint.bodies).toEqual([]);
    // 수업 안에서는 같은 꼴의 글이 나간다
    doc.beginLesson(lessonContext());
    const inLesson = doc.whenReady(made("In the lesson."), {
      deadline: deadline(),
    });
    await vi.advanceTimersByTimeAsync(100);
    expect(await inLesson).toEqual({ ok: true });
    expect(endpoint.bodies.map((b) => b.text)).toEqual(["In the lesson."]);
    // 수업을 닫은 뒤
    doc.endLesson();
    doc.prefetch(made("After the lesson."));
    expect(
      await doc.whenReady(made("After the lesson."), { deadline: deadline() }),
    ).toEqual({ ok: false, cancelled: true });
    await vi.advanceTimersByTimeAsync(5000);
    expect(endpoint.bodies.map((b) => b.text)).toEqual(["In the lesson."]);
    // 고정 글은 지금 동작 그대로다: 미리 받기는 보내지 않고, 준비 기다림은 그 줄을 받는다
    doc.prefetch(line("Fixed after."));
    await vi.advanceTimersByTimeAsync(100);
    expect(endpoint.bodies).toHaveLength(1);
    const fixed = doc.whenReady(line("Fixed after."), { deadline: deadline() });
    await vi.advanceTimersByTimeAsync(100);
    expect(await fixed).toEqual({ ok: true });
    expect(endpoint.bodies.map((b) => b.text)).toEqual([
      "In the lesson.",
      "Fixed after.",
    ]);
  });
});

describe("누름이 깨우는 중(C255 보완 4)", () => {
  const WAKE_MS = Math.floor(ttsClient.startTimeoutMs / 4);

  it("AC-28g 누름에서 부른 깨우기가 끝나기 전까지만 '깨우는 중'이고, 깨어남 기다림은 깨어나면 참 · 상한이 지나면 거짓 · 깨우는 중이 아니면 곧바로 지금 값이다", async () => {
    installDevice({ audio: { initial: "suspended" } });
    const doc = makeDocument(fakeEndpoint(), { wake: { afterMs: WAKE_MS } });
    doc.beginLesson(lessonContext());
    // 수업을 열 때의 깨워 보기(누름 밖일 수 있음)는 '깨우는 중'이 아니다
    expect(doc.isWaking()).toBe(false);
    expect(await doc.whenAwake(ttsClient.startTimeoutMs)).toBe(false);
    doc.wake();
    expect(doc.isWaking()).toBe(true);
    const awake = doc.whenAwake(ttsClient.startTimeoutMs);
    await vi.advanceTimersByTimeAsync(WAKE_MS);
    expect(await awake).toBe(true);
    expect(doc.isWaking()).toBe(false);
    expect(await doc.whenAwake(ttsClient.startTimeoutMs)).toBe(true);
  });

  it("AC-28g 끝나지 않는 깨우기는 tts.start_timeout_ms 에서 거짓으로 끝나고, 끊으면 곧바로 거짓이다", async () => {
    installDevice({ audio: { initial: "suspended" } });
    const doc = makeDocument(fakeEndpoint(), { wake: "pending" });
    doc.beginLesson(lessonContext());
    doc.wake();
    let settled: boolean | undefined;
    void doc.whenAwake(ttsClient.startTimeoutMs).then((v) => {
      settled = v;
    });
    await vi.advanceTimersByTimeAsync(ttsClient.startTimeoutMs - 1);
    expect(settled).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(settled).toBe(false);
    const controller = new AbortController();
    const cut = doc.whenAwake(ttsClient.startTimeoutMs, controller.signal);
    controller.abort();
    expect(await cut).toBe(false);
  });
});

// iPad Google 음성(2026-12-14 plan 묶음 라 · 어긋남 2 · 6 · 접점 '소리 출력 보기' · '객체 만들기', spec 설계 1 · 2, AC-2).
// 소리 출력은 그 쪽의 첫 누름 안에서만 만들고, 수업 동안 재우거나 닫지 않으며, 누름 밖 깨우기(resume)도 '깨우는 중'으로 센다.
describe("iPad 범위 안 소리 출력(묶음 라, AC-2)", () => {
  const WAKE_MS = Math.floor(ttsClient.startTimeoutMs / 4);
  const IPAD_VERDICT = { name: "iPad Safari 27.0" };
  const MAC_VERDICT = { name: "macOS Chrome 146" };

  /** 깨어나기를 시험이 정하는 소리 출력(resume 은 wakeUp 을 부를 때까지 끝나지 않는다). interrupt 는 OS 가 멈춘 것이다(앱의 재우기가 아님). */
  function heldContext(initial: string) {
    let state = initial;
    let made = 0;
    let resumes = 0;
    const pending: (() => void)[] = [];
    const ctx: AudioContextLike = {
      get state() {
        return state;
      },
      get currentTime() {
        return state === "running" ? 1 : 0;
      },
      destination: {},
      resume: () => {
        resumes += 1;
        return new Promise<void>((resolve) => {
          pending.push(() => {
            state = "running";
            resolve();
          });
        });
      },
      decodeAudioData: () => Promise.reject(new Error("unused")),
      createBufferSource: () => {
        throw new Error("unused");
      },
    };
    return {
      create: () => {
        made += 1;
        return ctx;
      },
      wakeUp: () => {
        for (const run of pending.splice(0)) run();
      },
      interrupt: () => {
        state = "interrupted";
      },
      get made() {
        return made;
      },
      get resumes() {
        return resumes;
      },
    };
  }

  async function freshDocumentModule() {
    vi.resetModules();
    return await import("@/lib/tts/document");
  }

  it("AC-31b 소리 출력 보기: 만들기 전에는 state · clock 이 없고, 누름 밖 깨우기(resume)는 소리 출력을 새로 만들지 않는다", async () => {
    const held = heldContext("suspended");
    const output = createTtsAudioOutput({ createContext: held.create });
    expect(output.state()).toBeUndefined();
    expect(output.clock()).toBeUndefined();
    output.wake("resume");
    expect(held.made).toBe(0);
    expect(output.waking()).toBe(false);
    // 첫 누름 전의 resume 은 깨우는 중이 아니므로 깨어남 기다림이 시계를 넘기지 않고 곧바로 거짓이다(묶음 마가 ctx 바꿈으로 받는다)
    expect(await output.whenAwake(ttsClient.startTimeoutMs)).toBe(false);
    output.wake("gesture");
    expect(held.made).toBe(1);
    expect(output.state()).toBe("suspended");
    expect(output.clock()).toBe(0);
    held.wakeUp();
    expect(output.state()).toBe("running");
    expect(output.clock()).toBe(1);
  });

  it('AC-31b 다시 보임의 wake("resume") 는 누름 밖이지만 깨우는 중으로 세어, 그사이 읽기의 깨어남 기다림이 곧바로 거짓이 되지 않고 깨어나면 참이다', async () => {
    const held = heldContext("suspended");
    const doc = createTtsDocument({
      output: createTtsAudioOutput({ createContext: held.create }),
      request: fakeEndpoint().request,
      openWake: false,
    });
    doc.beginLesson(lessonContext());
    doc.wake();
    held.wakeUp();
    await vi.advanceTimersByTimeAsync(0);
    expect(doc.isAwake()).toBe(true);
    // OS 가 숨김 동안 소리 출력을 멈춤(앱은 재우지 않는다)
    held.interrupt();
    expect(doc.isWaking()).toBe(false);
    doc.output.wake("resume");
    expect(held.made).toBe(1);
    expect(doc.isWaking()).toBe(true);
    let settled: boolean | undefined;
    void doc.whenAwake(ttsClient.startTimeoutMs).then((v) => {
      settled = v;
    });
    await vi.advanceTimersByTimeAsync(WAKE_MS);
    expect(settled).toBeUndefined();
    held.wakeUp();
    await vi.advanceTimersByTimeAsync(0);
    expect(settled).toBe(true);
    expect(doc.isWaking()).toBe(false);
  });

  it("AC-31b 끝나지 않는 resume(누를 수 없는 때의 크로뮴처럼)은 tts.start_timeout_ms 뒤 거짓이다(지금의 상한이 받는다)", async () => {
    const held = heldContext("running");
    const output = createTtsAudioOutput({ createContext: held.create });
    output.wake("gesture");
    expect(held.resumes).toBe(0);
    held.interrupt();
    output.wake("resume");
    expect(held.resumes).toBe(1);
    expect(output.waking()).toBe(true);
    let settled: boolean | undefined;
    void output.whenAwake(ttsClient.startTimeoutMs).then((v) => {
      settled = v;
    });
    await vi.advanceTimersByTimeAsync(ttsClient.startTimeoutMs - 1);
    expect(settled).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(settled).toBe(false);
  });

  it("AC-31b iOS 범위 안 객체: 수업을 열 때 소리 출력 0, 첫 누름 처리 안에서 하나, 수업 동안 재우기 0 · 닫기 0", async () => {
    installDevice({ audio: { initial: "suspended" } });
    const { ttsDocumentFor } = await freshDocumentModule();
    const doc = ttsDocumentFor("all", IPAD_VERDICT, { iosScope: true });
    if (doc === undefined) throw new Error("객체 없음");
    doc.beginLesson(lessonContext());
    expect(fakeAudio().contexts).toBe(0);
    expect(doc.output.state()).toBeUndefined();
    expect(doc.isWaking()).toBe(false);
    // 첫 누름('시작!' 등의 unlockFromGesture → tts.wake)
    const pressedAt = performance.now();
    doc.wake();
    expect(fakeAudio().contexts).toBe(1);
    expect(fakeAudio().createdAt).toEqual([pressedAt]);
    await vi.advanceTimersByTimeAsync(0);
    expect(doc.output.state()).toBe("running");
    // 선생님 줄 하나를 내고, 다시 보임의 깨우기와 다음 수업 열기를 지나도 소리 출력은 하나 그대로다
    const playback = doc.output.play(new ArrayBuffer(64), {
      startTimeoutMs: ttsClient.startTimeoutMs,
      endExtraMs: 1000,
      onStart: () => {},
    });
    await vi.advanceTimersByTimeAsync(FAKE_AUDIO_DEFAULTS.durationMs + 100);
    expect(await playback.result).toBe("ended");
    doc.output.wake("resume");
    doc.endLesson();
    doc.beginLesson(lessonContext());
    await vi.advanceTimersByTimeAsync(0);
    expect(fakeAudio().contexts).toBe(1);
    expect(fakeAudio().suspends).toBe(0);
    expect(fakeAudio().closes).toBe(0);
  });

  it("AC-31b iOS 판정이면 iosScope 가 참일 때만 객체를 만들고, iOS 밖 기기는 셋째 값과 무관하게 지금처럼 만들어 수업을 열 때 깨워 본다", async () => {
    installDevice({ audio: { initial: "suspended" } });
    let mod = await freshDocumentModule();
    expect(mod.ttsDocumentFor("all", IPAD_VERDICT)).toBeUndefined();
    expect(
      mod.ttsDocumentFor("all", IPAD_VERDICT, { iosScope: false }),
    ).toBeUndefined();
    expect(
      mod.ttsDocumentFor("non_ios", IPAD_VERDICT, { iosScope: true }),
    ).toBeUndefined();
    expect(
      mod.ttsDocumentFor("off", IPAD_VERDICT, { iosScope: true }),
    ).toBeUndefined();
    expect(mod.peekTtsDocument()).toBeUndefined();
    expect(fakeAudio().contexts).toBe(0);

    for (const third of [undefined, { iosScope: true }, { iosScope: false }]) {
      installDevice({ audio: { initial: "suspended" } });
      mod = await freshDocumentModule();
      const doc = mod.ttsDocumentFor("all", MAC_VERDICT, third);
      if (doc === undefined) throw new Error("객체 없음");
      expect(mod.ttsDocumentFor("non_ios", MAC_VERDICT, third)).toBe(doc);
      doc.beginLesson(lessonContext());
      // 지금 동작: 수업을 열 때 만들어 깨워 본다(누름 밖이라 '깨우는 중'으로 세지 않는다)
      expect(fakeAudio().contexts).toBe(1);
      expect(fakeAudio().resumes).toBe(1);
      expect(doc.isWaking()).toBe(false);
    }
  });
});

describe("가짜 소리 출력의 재우기 · 닫기 셈(묶음 라)", () => {
  it("suspend · close 는 셈에 남고, 만든 시각을 남기며, initial interrupted 는 시계가 서 있다가 resume 으로 돈다", async () => {
    installDevice({ audio: { initial: "interrupted" } });
    const Ctor = (
      globalThis as unknown as {
        AudioContext: new () => AudioContextLike & {
          suspend(): Promise<void>;
          close(): Promise<void>;
        };
      }
    ).AudioContext;
    const madeAt = performance.now();
    const ctx = new Ctor();
    expect(fakeAudio().createdAt).toEqual([madeAt]);
    expect(ctx.state).toBe("interrupted");
    await vi.advanceTimersByTimeAsync(500);
    expect(ctx.currentTime).toBe(0);
    await ctx.resume();
    expect(ctx.state).toBe("running");
    await vi.advanceTimersByTimeAsync(500);
    expect(ctx.currentTime).toBeCloseTo(0.5);
    await ctx.suspend();
    expect(ctx.state).toBe("suspended");
    await vi.advanceTimersByTimeAsync(500);
    expect(ctx.currentTime).toBeCloseTo(0.5);
    await ctx.close();
    expect(ctx.state).toBe("closed");
    expect(fakeAudio().suspends).toBe(1);
    expect(fakeAudio().closes).toBe(1);
  });
});

describe("끝까지 AI 음성: 다시 받기 · 소리 출력 새로 만들기(13절 C363)", () => {
  const REBUILD_MS = ttsKeepClient.startTimeoutMs;
  const keepContext = () =>
    lessonContext({ settings: ttsKeepClient, unit: "keep" });
  const renewOptions = { drop: false, timeoutMs: ttsKeepClient.fetchTimeoutMs };

  /** 만들 때마다 따로 도는 소리 출력. 깨우기 결과를 하나씩 시험이 정한다. */
  function contexts() {
    const made: {
      state: string;
      closed: number;
      resumes: number;
      finish(state: string): void;
    }[] = [];
    let refuse = false;
    const create = (): AudioContextLike | undefined => {
      if (refuse) return undefined;
      const pending: (() => void)[] = [];
      const record = {
        state: "suspended",
        closed: 0,
        resumes: 0,
        finish(state: string) {
          record.state = state;
          for (const run of pending.splice(0)) run();
        },
      };
      made.push(record);
      return {
        get state() {
          return record.state;
        },
        currentTime: 0,
        destination: {},
        resume: () => {
          record.resumes += 1;
          return new Promise<void>((resolve) => {
            pending.push(resolve);
          });
        },
        close: () => {
          record.closed += 1;
          return Promise.resolve();
        },
        decodeAudioData: () => Promise.reject(new Error("unused")),
        createBufferSource: () => {
          throw new Error("unused");
        },
      };
    };
    return {
      made,
      create,
      refuse: () => {
        refuse = true;
      },
    };
  }

  it("AC-31l 시계가 상한보다 0.5ms 이른 때 타이머가 울려도 그 문장이 끝난다(기다림이 멈춘 채 남지 않음)", async () => {
    const endpoint = fakeEndpoint([], {
      after: ttsKeepClient.keepWaitMs * 10,
      result: "ok",
    });
    // 타이머보다 늦게 가는 시계: 첫 타이머가 울리는 때 상한까지 0.5ms 가 남는다
    const startedAt = performance.now();
    let behind = 0;
    const doc = createTtsDocument({
      openWake: false,
      request: endpoint.request,
      output: createTtsAudioOutput(),
      now: () => performance.now() - behind,
    });
    doc.beginLesson(keepContext());
    const deadline = startedAt + ttsKeepClient.keepWaitMs;
    let ready: unknown;
    void doc
      .whenReady(line("Here we go."), {
        deadline,
        keep: { retryWaitsMs: ttsKeepClient.keepRetryWaitsMs },
      })
      .then((r) => {
        ready = r;
      });
    behind = 0.5;
    await vi.advanceTimersByTimeAsync(ttsKeepClient.keepWaitMs);
    expect(ready).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(ready).toEqual({ ok: false, none: true, why: "timeout" });
  });

  it("AC-31m 첫 누름은 깨우기만 하고, 깨지 않은 채 tts.start_timeout_ms 가 지난 뒤의 누름에서만 새로 만들고 옛것을 닫는다", async () => {
    const c = contexts();
    const output = createTtsAudioOutput({ createContext: c.create });
    const press = () => output.wake("gesture", { rebuildAfterMs: REBUILD_MS });
    press();
    await vi.advanceTimersByTimeAsync(REBUILD_MS - 1);
    press();
    expect(c.made).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    press();
    expect(c.made).toHaveLength(2);
    expect(c.made.map((m) => m.closed)).toEqual([1, 0]);
    expect(c.made[1]?.resumes).toBe(1);
  });

  it("AC-31m 누름 밖 깨우기는 새로 만들지 않고, 한 번 돈 소리 출력이 다시 멈추면 첫 누름은 깨우기부터 한다", async () => {
    const c = contexts();
    const output = createTtsAudioOutput({ createContext: c.create });
    const press = () => output.wake("gesture", { rebuildAfterMs: REBUILD_MS });
    press();
    await vi.advanceTimersByTimeAsync(REBUILD_MS * 2);
    output.wake("resume", { rebuildAfterMs: REBUILD_MS });
    expect(c.made).toHaveLength(1);
    c.made[0]?.finish("running");
    await vi.advanceTimersByTimeAsync(0);
    c.made[0]?.finish("interrupted");
    await vi.advanceTimersByTimeAsync(REBUILD_MS * 2);
    press();
    expect(c.made).toHaveLength(1);
  });

  it("AC-31m 옛 소리 출력의 끝나지 않은 깨우기는 새 셈에 남지 않고, 뒤늦게 끝나도 새 셈을 줄이지 않는다", async () => {
    const c = contexts();
    const output = createTtsAudioOutput({ createContext: c.create });
    output.wake("gesture", { rebuildAfterMs: REBUILD_MS });
    await vi.advanceTimersByTimeAsync(REBUILD_MS);
    output.wake("gesture", { rebuildAfterMs: REBUILD_MS });
    expect(output.waking()).toBe(true);
    c.made[0]?.finish("closed");
    await vi.advanceTimersByTimeAsync(0);
    expect(output.waking()).toBe(true);
    let awake: boolean | undefined;
    void output.whenAwake(REBUILD_MS).then((v) => {
      awake = v;
    });
    c.made[1]?.finish("running");
    await vi.advanceTimersByTimeAsync(0);
    expect(awake).toBe(true);
    expect(output.waking()).toBe(false);
  });

  it("AC-31m 새로 만들지 못하면 옛것을 닫지 않고 그대로 깨운다", async () => {
    const c = contexts();
    const output = createTtsAudioOutput({ createContext: c.create });
    output.wake("gesture", { rebuildAfterMs: REBUILD_MS });
    await vi.advanceTimersByTimeAsync(REBUILD_MS);
    c.refuse();
    output.wake("gesture", { rebuildAfterMs: REBUILD_MS });
    expect(c.made).toHaveLength(1);
    expect(c.made[0]?.closed).toBe(0);
    expect(c.made[0]?.resumes).toBe(2);
  });

  it("AC-31m 재생이 거듭 시작되지 않았다고 표시하면 도는 상태여도 다음 누름에서 새로 만든다", async () => {
    const c = contexts();
    const output = createTtsAudioOutput({ createContext: c.create });
    output.wake("gesture", { rebuildAfterMs: REBUILD_MS });
    c.made[0]?.finish("running");
    await vi.advanceTimersByTimeAsync(0);
    output.wake("gesture", { rebuildAfterMs: REBUILD_MS });
    expect(c.made).toHaveLength(1);
    output.markStuck();
    output.wake("gesture", { rebuildAfterMs: REBUILD_MS });
    output.wake("gesture", { rebuildAfterMs: REBUILD_MS });
    expect(c.made).toHaveLength(2);
    expect(c.made[0]?.closed).toBe(1);
  });

  it("AC-31m · AC-31r 문서 단위 객체의 누름 깨우기는 keep 인 수업에서만 소리 출력을 새로 만든다", async () => {
    for (const keep of [true, false]) {
      const c = contexts();
      const doc = createTtsDocument({
        output: createTtsAudioOutput({ createContext: c.create }),
        request: fakeEndpoint().request,
        openWake: false,
      });
      doc.beginLesson(keep ? keepContext() : lessonContext());
      doc.wake();
      await vi.advanceTimersByTimeAsync(REBUILD_MS);
      doc.output.markStuck();
      doc.wake();
      expect(c.made).toHaveLength(keep ? 2 : 1);
      expect(c.made[0]?.closed).toBe(keep ? 1 : 0);
    }
  });

  it("AC-31k 다시 받기(renew): 받아 둔 소리를 버리고 요청 하나로 새로 받는다. 글로 찾으면 가장 나중에 쓴 줄이다", async () => {
    const endpoint = fakeEndpoint();
    const doc = makeDocument(endpoint);
    doc.beginLesson(keepContext());
    doc.prefetch(line("Good job!"));
    doc.prefetch(line("Good job!", { teacher: "rio" }));
    await vi.advanceTimersByTimeAsync(200);
    const old = doc.bytesOf(line("Good job!"));
    expect(old).toBeDefined();
    expect(await doc.renew(line("Good job!"), renewOptions)).toBe(true);
    expect(endpoint.bodies).toHaveLength(2);
    const p = doc.renew(line("Good job!"), { ...renewOptions, drop: true });
    expect(doc.peekReady(line("Good job!"))).toBe(false);
    await vi.advanceTimersByTimeAsync(200);
    expect(await p).toBe(true);
    expect(endpoint.bodies).toHaveLength(3);
    expect(doc.bytesOf(line("Good job!"))).not.toBe(old);
    // 방금 쓴 줄(mina)이 가장 나중이다
    void doc.renew("Good job!", { ...renewOptions, drop: true });
    expect(endpoint.bodies.at(-1)?.teacher).toBe("mina");
  });

  it("AC-31k 다시 받기는 모르는 줄 · 멈춘 수업 · 닫은 수업이면 요청 없이 거짓이고, 실패 · 시간 넘김 · 끊김도 거짓이다", async () => {
    const endpoint = fakeEndpoint([
      { after: 100, result: "error" },
      { after: 100, result: "error" },
      { after: 60_000, result: "ok" },
    ]);
    const doc = makeDocument(endpoint);
    doc.beginLesson(keepContext());
    expect(await doc.renew("Unknown.", renewOptions)).toBe(false);
    expect(endpoint.bodies).toEqual([]);
    doc.prefetch(line("Known."));
    await vi.advanceTimersByTimeAsync(200);
    const failed = doc.renew("Known.", renewOptions);
    await vi.advanceTimersByTimeAsync(200);
    expect(await failed).toBe(false);
    const late = doc.renew("Known.", renewOptions);
    await vi.advanceTimersByTimeAsync(ttsKeepClient.fetchTimeoutMs);
    expect(await late).toBe(false);
    // 이미 나가 있는 요청에 붙어 기다린다(새 요청 없음)
    const cut = new AbortController();
    const joined = doc.renew("Known.", { ...renewOptions, signal: cut.signal });
    expect(endpoint.bodies).toHaveLength(3);
    cut.abort();
    expect(await joined).toBe(false);
    doc.afterLine({ path: "device", why: "resting" });
    expect(await doc.renew("Known.", renewOptions)).toBe(false);
    doc.endLesson();
    expect(await doc.renew("Known.", renewOptions)).toBe(false);
    expect(endpoint.bodies).toHaveLength(3);
  });
});

describe("고른 목소리(13절 C362)", () => {
  const LEDA = { mina: "leda" };
  const leda = (text: string) => line(text, { voice: "leda" });

  it("고른 후보는 요청 본문에 실리고, 같은 글이라도 후보가 다르면 새로 청한다. 고르지 않은 줄의 본문에는 칸이 없다", async () => {
    const { doc, endpoint } = openDocument();
    for (const one of [
      line("Good job!"),
      leda("Good job!"),
      line("Good job!", { voice: "aoede" }),
      leda("Good job!"),
    ])
      doc.prefetch(one);
    await vi.advanceTimersByTimeAsync(1000);
    expect(endpoint.bodies.map((body) => body.voice)).toEqual([
      undefined,
      "leda",
      "aoede",
    ]);
    expect(Object.keys(endpoint.bodies[0] ?? {})).not.toContain("voice");
    expect(doc.peekReady(line("Good job!", { voice: "zephyr" }))).toBe(false);
  });

  it("소리를 다시 청할 때도 고른 후보로 청한다: 실패 뒤의 다시 청하기와 다시 받기(C363)", async () => {
    const endpoint = fakeEndpoint([{ after: 100, result: "error" }]);
    const doc = makeDocument(endpoint);
    doc.beginLesson(
      lessonContext({ settings: ttsKeepClient, unit: "keep", voices: LEDA }),
    );
    const ready = doc.whenReady(leda("Good job!"), {
      deadline: performance.now() + ttsKeepClient.keepWaitMs,
      keep: { retryWaitsMs: ttsKeepClient.keepRetryWaitsMs },
    });
    await vi.advanceTimersByTimeAsync(2000);
    expect(await ready).toMatchObject({ ok: true });
    const again = doc.renew("Good job!", {
      drop: true,
      timeoutMs: ttsKeepClient.fetchTimeoutMs,
    });
    await vi.advanceTimersByTimeAsync(200);
    expect(await again).toBe(true);
    expect(endpoint.bodies.map((body) => body.voice)).toEqual([
      "leda",
      "leda",
      "leda",
    ]);
  });

  const slower = {
    ...ttsClient,
    rateFactor: ttsClient.rateFactor * 0.85,
  };
  it.each([
    ["목소리만 바뀌면", { voices: { mina: "aoede" } }, false],
    ["고른 것을 처음으로 되돌리면", {}, false],
    ["말 빠르기만 바뀌면", { voices: LEDA, settings: slower }, false],
    ["둘 다 같으면", { voices: LEDA }, true],
  ])(
    "다음 수업에서 글만 보고 찾는 소리: %s 앞 수업의 소리를 찾는가",
    async (_, next, found) => {
      const endpoint = fakeEndpoint();
      const doc = makeDocument(endpoint);
      doc.beginLesson(lessonContext({ voices: LEDA }));
      doc.prefetch(leda("Good job!"));
      await vi.advanceTimersByTimeAsync(200);
      doc.wake();
      expect(doc.claim("Good job!")).toMatchObject({ path: "ai" });

      doc.endLesson();
      doc.beginLesson(lessonContext(next));
      doc.wake();
      expect(doc.claim("Good job!")?.path).toBe(found ? "ai" : undefined);
      const again = { drop: false, timeoutMs: ttsClient.fetchTimeoutMs };
      expect(await doc.renew("Good job!", again)).toBe(found);
      expect(endpoint.bodies).toHaveLength(1);
    },
  );
});
