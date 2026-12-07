// 문서 단위 객체와 합성 끝점 요청기(AI 음성 plan 묶음 라 · 정한 것 2 · 3 · 접점 라 · 바, spec 설계 1 '미리 받기' · 설계 3 '보관' · 설계 5,
// 정본 AC-28f · AC-28i · AC-28m · AC-N35). 미리 받기의 동시 요청 상한, 차례가 온 요청의 따로 나감, 한 문장 요청 두 번까지, 기다림은 차례가
// 온 때부터, '쉬는 중' 답, 이름 확인 · 글 길이에 걸린 줄은 요청 0, 끊김, 메모리 상한, 기기 저장소 쓰기 0 을 본다. 가짜 끝점 · 가짜 시계.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("client-only", () => ({}));

import { TTS_TEXT_MAX_CHARS } from "@/core/tts/path";
import { TTS_MEMORY_MAX_BYTES, type TtsLine } from "@/lib/tts/document";
import { requestTtsAudio, TTS_SPEAK_PATH } from "@/lib/tts/request";
import {
  cleanupDevice,
  fakeEndpoint,
  installDevice,
  lessonContext,
  makeDocument,
  ttsClient,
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

  it("AC-28i 이름 확인에 걸린 그때 만든 글과 글 길이 상한을 넘는 글은 미리 받기 요청이 없다(고정 글 · 호칭은 나간다)", async () => {
    const { doc, endpoint } = openDocument();
    doc.noteChild("my friend is jimin");
    doc.prefetch(line("Do you like to play with Jimin?", { kind: "made" }));
    doc.prefetch(line("x".repeat(TTS_TEXT_MAX_CHARS + 1)));
    doc.prefetch(line("Nice to meet you, Sky!", { kind: "made" }));
    await vi.advanceTimersByTimeAsync(200);
    expect(endpoint.bodies.map((b) => b.text)).toEqual([
      "Nice to meet you, Sky!",
    ]);
    expect(JSON.stringify(endpoint.bodies)).not.toContain("Jimin");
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

  it("AC-28i 이름 확인 · 글 길이 · 잠김으로 기기 음성이 된 문장은 이어진 대신 음성 셈에 들지 않는다", () => {
    const { doc } = openDocument();
    for (const why of [
      "name",
      "length",
      "locked",
      "timeout",
      "name",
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
      expect(text, file).not.toMatch(
        /localStorage|sessionStorage|indexedDB|caches\.|audioSession/,
      );
    }
  });
});

describe("고침 1: 보내는 길 한 곳 · 미리 받기 차례열(검토 rev-ra M-3 · M-5)", () => {
  it("AC-28i whenReady 를 직접 불러도 이름 확인에 걸린 그때 만든 글 · 글 길이 상한을 넘는 글 · 멈춘 수업의 줄은 소리 요청 없이 그 까닭으로 끝난다", async () => {
    const { doc, endpoint } = openDocument();
    doc.noteChild("my friend is jimin");
    const deadline = () => performance.now() + ttsClient.fetchTimeoutMs;
    expect(
      await doc.whenReady(line("Do you like Jimin?", { kind: "made" }), {
        deadline: deadline(),
      }),
    ).toEqual({ ok: false, why: "name" });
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
    expect(endpoint.bodies).toEqual([]);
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
