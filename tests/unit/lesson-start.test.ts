// 수업 고르기의 첫 화면 읽어 주기 잠금 풀기(가르치고 배우는 수업 plan 정한 것 11 · 위험 4 · 묶음 마-2, 정본 15절 AC-3i 의 첫 화면 몫 ·
// AC-N20). 문서 단위 잠금 풀기(src/lib/speech/unlock.ts)를 가짜 읽어 주기 접점으로 보고, 수업 고르기(useLessonStart().start)가 누름 처리
// 안 — 첫 await 앞 — 에서 그것을 부르는지 본다. 고르기 훅은 정적 그림으로 한 번 그려 start 를 꺼낸다(효과 · 상태 갱신은 돌지 않음).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => ({
  unlock: vi.fn(() => true),
  startLesson: vi.fn(
    async (_: unknown): Promise<unknown> => ({ ok: true, sessionId: "s-1" }),
  ),
  push: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: calls.push, refresh: calls.refresh }),
}));
vi.mock("@/server/actions/session", () => ({
  startLesson: calls.startLesson,
  saveAttempts: async () => ({ ok: true, accepted: [], rejected: [] }),
}));
vi.mock("@/lib/attempt-queue", () => ({
  createAttemptQueue: () => ({ flush: async () => {}, dispose: () => {} }),
}));
vi.mock("@/lib/speech/unlock", () => ({
  unlockSpeechInDocument: calls.unlock,
}));
vi.mock("client-only", () => ({}));

import { useLessonStart } from "@/app/(child)/[area]/lessons/use-lesson-start";
import { AREAS, type Area } from "@/core/seed/structure";
import type * as UnlockModule from "@/lib/speech/unlock";

/** 고르기 훅을 한 번 그려 start 를 꺼낸다. */
function startOf(area?: Area): ReturnType<typeof useLessonStart>["start"] {
  let start: ReturnType<typeof useLessonStart>["start"] | undefined;
  function Probe() {
    start = useLessonStart([1, 2], area).start;
    return null;
  }
  renderToStaticMarkup(createElement(Probe));
  if (!start) throw new Error("훅을 그리지 못했다");
  return start;
}

describe("수업 고르기의 잠금 풀기(정한 것 11 · AC-3i)", () => {
  beforeEach(() => {
    vi.stubGlobal("window", {
      setTimeout: globalThis.setTimeout,
      clearTimeout: globalThis.clearTimeout,
      localStorage: undefined,
    });
    for (const fn of Object.values(calls)) fn.mockClear();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("AI 읽기 수업을 시작하면 기기 음성을 부르지 않고, 첫 await 앞에서 그 수업의 소리를 깨운다", async () => {
    const wakeVoice = vi.fn();
    const started = startOf("reading")("lesson-1", false, { wakeVoice });
    expect(wakeVoice).toHaveBeenCalledTimes(1);
    expect(calls.startLesson).not.toHaveBeenCalled();
    await started;
    expect(calls.unlock).not.toHaveBeenCalled();
    expect(calls.push).toHaveBeenCalledWith("/session/s-1");
  });

  it("이미 있는 수업은 네 영역 모두 전과 같이 기기 음성의 잠금을 푼다", async () => {
    for (const area of AREAS) {
      calls.unlock.mockClear();
      const started = startOf(area)("lesson-1");
      expect(calls.unlock.mock.calls, area).toEqual([
        [undefined, undefined, { talk: area === "talk" }],
      ]);
      await started;
    }
  });

  it("AC-3i 수업 카드를 누르면 첫 await 앞(누름 처리 안)에서 문서 단위 잠금 풀기를 한 번 부르고, 그 뒤에 세션을 열어 /session/<id> 로 간다", async () => {
    const start = startOf();
    const pending = start("lesson-1");
    // 누름 처리 안: start 가 처음 멈추기 전에 이미 불렸다(서버 요청보다 먼저)
    expect(calls.unlock).toHaveBeenCalledTimes(1);
    expect(calls.startLesson).not.toHaveBeenCalled();
    await pending;
    expect(calls.startLesson).toHaveBeenCalledTimes(1);
    expect(calls.unlock.mock.invocationCallOrder[0]).toBeLessThan(
      calls.startLesson.mock.invocationCallOrder[0] ?? 0,
    );
    expect(calls.push).toHaveBeenCalledWith("/session/s-1");
  });

  it("AC-3i 확인 쪽지에서 다른 수업을 고른 때(confirmAbort)도 누름이라 잠금 풀기를 부르고, 열지 못해도(거부) 고르기는 그대로 끝난다", async () => {
    calls.startLesson.mockResolvedValueOnce({ ok: false, reason: "locked" });
    const start = startOf();
    await start("lesson-2", true);
    expect(calls.unlock).toHaveBeenCalledTimes(1);
    expect(calls.startLesson).toHaveBeenCalledWith(
      {
        lessonId: "lesson-2",
        confirmAbort: true,
      },
      undefined,
    );
    expect(calls.refresh).toHaveBeenCalledTimes(1);
  });
});

describe("문서 단위 잠금 풀기(src/lib/speech/unlock.ts — 가짜 접점)", () => {
  async function real() {
    return vi.importActual<typeof UnlockModule>("@/lib/speech/unlock");
  }

  it("AC-N20 읽어 주기 API 가 있으면 소리 없는 글 하나(크기 0)를 읽고 true", async () => {
    const { unlockSpeechInDocument } = await real();
    const spoken: { text: string; volume: number }[] = [];
    class FakeUtterance {
      volume = 1;
      constructor(readonly text: string) {}
    }
    const ok = unlockSpeechInDocument({
      speechSynthesis: {
        speak: (u) => {
          const { text, volume } = u as unknown as FakeUtterance;
          spoken.push({ text, volume });
        },
      },
      SpeechSynthesisUtterance:
        FakeUtterance as unknown as typeof SpeechSynthesisUtterance,
    });
    expect(ok).toBe(true);
    expect(spoken).toEqual([{ text: " ", volume: 0 }]);
  });

  it("AC-N20 읽어 주기 API 가 없거나(서버 · 미지원 기기) 던지면 아무것도 막지 않고 false", async () => {
    const { unlockSpeechInDocument } = await real();
    expect(unlockSpeechInDocument(undefined)).toBe(false);
    expect(unlockSpeechInDocument({})).toBe(false);
    expect(
      unlockSpeechInDocument({
        speechSynthesis: null,
        SpeechSynthesisUtterance: class {} as never,
      }),
    ).toBe(false);
    expect(
      unlockSpeechInDocument({
        speechSynthesis: {
          speak: () => {
            throw new Error("not-allowed");
          },
        },
        SpeechSynthesisUtterance: class {
          volume = 1;
        } as never,
      }),
    ).toBe(false);
  });
});

describe("문서 단위 잠금 풀기의 소리 출력 깨우기(AI 음성 plan 어긋남 14 · 정본 AC-28g · AC-28h (가))", () => {
  async function real() {
    return vi.importActual<typeof UnlockModule>("@/lib/speech/unlock");
  }
  const target = () => {
    const spoken: string[] = [];
    class FakeUtterance {
      volume = 1;
      constructor(readonly text: string) {}
    }
    return {
      spoken,
      target: {
        speechSynthesis: { speak: () => spoken.push(" ") },
        SpeechSynthesisUtterance:
          FakeUtterance as unknown as typeof SpeechSynthesisUtterance,
      },
    };
  };

  it("AC-28g iOS 밖이고 문서 단위 객체가 이미 있으면 같은 누름 안에서 소리 출력도 깨우고, 기기 음성 풀기는 그대로 한다", async () => {
    const { unlockSpeechInDocument, wakeTtsOutsideIos } = await real();
    const wake = vi.fn();
    const { spoken, target: t } = target();
    expect(
      unlockSpeechInDocument(t, () =>
        wakeTtsOutsideIos({ wake } as never, () => false),
      ),
    ).toBe(true);
    expect(wake).toHaveBeenCalledTimes(1);
    expect(spoken).toEqual([" "]);
  });

  it("AC-28h iOS · iPadOS WebKit 이면 문서 단위 객체가 있어도 깨우지 않고, 객체가 없으면 기기를 읽지도 만들지도 않는다", async () => {
    const { wakeTtsOutsideIos } = await real();
    const wake = vi.fn();
    wakeTtsOutsideIos({ wake } as never, () => true);
    const isIos = vi.fn(() => false);
    wakeTtsOutsideIos(undefined, isIos);
    expect(wake).not.toHaveBeenCalled();
    expect(isIos).not.toHaveBeenCalled();
  });

  it("AC-28h 기본 연결: tts.mode off 와 iPad 판정에서는 문서 단위 객체를 만들지 않으므로 잠금 풀기가 고치기 전과 같다(소리 출력 0)", async () => {
    vi.resetModules();
    const created = vi.fn();
    vi.stubGlobal("AudioContext", created);
    const { ttsDocumentFor, peekTtsDocument } =
      await vi.importActual<typeof import("@/lib/tts/document")>(
        "@/lib/tts/document",
      );
    expect(ttsDocumentFor("off", { name: "macOS Chrome 146" })).toBeUndefined();
    expect(
      ttsDocumentFor("non_ios", { name: "iPad Safari 27.0" }),
    ).toBeUndefined();
    expect(peekTtsDocument()).toBeUndefined();
    const { unlockSpeechInDocument } = await real();
    const { spoken, target: t } = target();
    expect(unlockSpeechInDocument(t)).toBe(true);
    expect(spoken).toEqual([" "]);
    expect(created).not.toHaveBeenCalled();
  });

  it("AC-28h 브라우저가 아니면(서버 렌더 · window 없음) 문서 단위 객체를 만들지 않는다(가정끼리 공유되는 객체가 서버에 생기지 않게)", async () => {
    vi.resetModules();
    const { ttsDocumentFor, peekTtsDocument } =
      await vi.importActual<typeof import("@/lib/tts/document")>(
        "@/lib/tts/document",
      );
    expect(typeof window).toBe("undefined");
    expect(
      ttsDocumentFor("non_ios", { name: "macOS Chrome 146" }),
    ).toBeUndefined();
    expect(peekTtsDocument()).toBeUndefined();
    vi.stubGlobal("window", globalThis);
    const made = ttsDocumentFor("non_ios", { name: "macOS Chrome 146" });
    expect(made).toBeDefined();
    expect(made).toBe(peekTtsDocument());
  });
});

describe("문서 단위 잠금 풀기는 가벼운 모듈만 가져온다(AI 음성 묶음 라 고침 2 — 수업 목록 묶음 크기)", () => {
  /** 파일이 값으로 가져오는 모듈(import type 은 빼고). */
  function valueImportsOf(file: string): string[] {
    const text = readFileSync(join(process.cwd(), file), "utf8");
    return Array.from(
      text.matchAll(/^import\s+(?!type\b)[^;]*?from\s+"([^"]+)";/gm),
      (m) => m[1] ?? "",
    );
  }

  it("AC-28h unlock.ts 와 그것이 가져오는 lib 모듈은 음성 접점(browser.ts) · lib/tts 의 무거운 모듈을 값으로 가져오지 않는다", () => {
    const heavy =
      /(^|\/)browser$|lib\/tts\/(document|gate|web-audio|request)$|\.\/(document|gate|web-audio|request)$/;
    const files = [
      "src/lib/speech/unlock.ts",
      "src/lib/speech/device-facts.ts",
      "src/lib/tts/peek.ts",
      "src/lib/tts/doc-marks.ts",
    ];
    for (const file of files) {
      expect(
        valueImportsOf(file).filter((m) => heavy.test(m)),
        file,
      ).toEqual([]);
    }
    // 잠금 풀기는 가벼운 보기와 문서 표지만 가져온다(음성 접점 · 문서 단위 객체 · 듣기 규칙 모듈 core/speech/listen 모두 없음).
    // 문서 표지(doc-marks)는 가져오는 모듈이 없다(iPad Google 음성 묶음 바)
    expect(valueImportsOf("src/lib/speech/unlock.ts")).toEqual([
      "@/lib/tts/doc-marks",
      "@/lib/tts/peek",
    ]);
    expect(valueImportsOf("src/lib/tts/doc-marks.ts")).toEqual([]);
  });

  it("AC-28h 음성 접점 · 마이크 상태가 쓰는 deviceFacts 는 가벼운 모듈로 옮긴 같은 함수다(iOS 판정의 재료가 같다)", async () => {
    const browser = await vi.importActual<
      typeof import("@/lib/speech/browser")
    >("@/lib/speech/browser");
    const facts = await vi.importActual<
      typeof import("@/lib/speech/device-facts")
    >("@/lib/speech/device-facts");
    expect(browser.deviceFacts).toBe(facts.deviceFacts);
  });

  it("AC-28h 문서 단위 객체를 만들면 가벼운 보기(peek)에도 같은 객체가 등록된다", async () => {
    vi.resetModules();
    vi.stubGlobal("window", globalThis);
    const doc =
      await vi.importActual<typeof import("@/lib/tts/document")>(
        "@/lib/tts/document",
      );
    const peek =
      await vi.importActual<typeof import("@/lib/tts/peek")>("@/lib/tts/peek");
    expect(peek.peekTtsWakeable()).toBeUndefined();
    expect(
      doc.ttsDocumentFor("non_ios", { name: "iPad Safari 27.0" }),
    ).toBeUndefined();
    expect(peek.peekTtsWakeable()).toBeUndefined();
    const made = doc.ttsDocumentFor("non_ios", { name: "macOS Chrome 146" });
    if (made === undefined) throw new Error("객체 없음");
    expect(peek.peekTtsWakeable()).toBe(made);
    expect(peek.peekTtsIos()).toBe(false);
    expect(doc.peekTtsDocument()).toBe(made);
    // 켜는 판 2(all)의 iPad 처럼 iOS 판정으로 만든 객체는 그 판정을 함께 등록해, 잠금 풀기가 깨우지 않는다(같은 함수 isIosWebkit).
    // iOS 판정은 범위 안(iosScope)일 때만 객체를 돌려준다(iPad Google 음성 묶음 라)
    expect(
      doc.ttsDocumentFor(
        "all",
        { name: "iPad Safari 27.0" },
        { iosScope: true },
      ),
    ).toBe(made);
    expect(peek.peekTtsIos()).toBe(true);
    const unlock = await vi.importActual<typeof UnlockModule>(
      "@/lib/speech/unlock",
    );
    const wake = vi.spyOn(made, "wake");
    unlock.wakeTtsOutsideIos();
    expect(wake).not.toHaveBeenCalled();
  });
});

// ── iPad Google 음성: 회화 고르기 누름의 잠금 풀기(spec 설계 6 (4) · plan 묶음 바 · 어긋남 7, 정본 15절 AC-31g, 13절 C262) ──────────

describe("고르기 훅이 영역을 잠금 풀기에 알린다(설계 6 (4) · AC-31g)", () => {
  beforeEach(() => {
    vi.stubGlobal("window", {
      setTimeout: globalThis.setTimeout,
      clearTimeout: globalThis.clearTimeout,
      localStorage: undefined,
    });
    for (const fn of Object.values(calls)) fn.mockClear();
  });
  afterEach(() => vi.unstubAllGlobals());

  /** 영역을 넘긴 고르기 훅의 start. */
  function startIn(area?: "reading" | "writing" | "speaking" | "talk") {
    let start: ReturnType<typeof useLessonStart>["start"] | undefined;
    function Probe() {
      start = useLessonStart([1, 2], area).start;
      return null;
    }
    renderToStaticMarkup(createElement(Probe));
    if (!start) throw new Error("훅을 그리지 못했다");
    return start;
  }

  it("AC-31g 회화 수업 고르기는 누름 처리 안에서 잠금 풀기에 talk 참을 알리고, 다른 영역 · 영역을 넘기지 않은 쪽(홈 · 결과)은 talk 거짓이다", async () => {
    await startIn("talk")("lesson-t");
    await startIn("reading")("lesson-r");
    await startIn()("lesson-x");
    expect(calls.unlock.mock.calls).toEqual([
      [undefined, undefined, { talk: true }],
      [undefined, undefined, { talk: false }],
      [undefined, undefined, { talk: false }],
    ]);
    expect(calls.push).toHaveBeenCalledTimes(3);
  });

  it("AC-31g 부르는 쪽 셋(수업 목록 · 지난 수업 · 마무리 카드)이 영역을 넘긴다(마무리 카드는 talk)", () => {
    const read = (file: string) =>
      readFileSync(join(process.cwd(), file), "utf8");
    expect(read("src/app/(child)/[area]/lessons/lesson-board.tsx")).toMatch(
      /useLessonStart\(waitHintSeconds, area, \{\s*level: view\.band\.level,/,
    );
    expect(
      read("src/app/(child)/[area]/lessons/past/past-lessons.tsx"),
    ).toMatch(/useLessonStart\(waitHintSeconds, area, \{ level,/);
    expect(read("src/components/conversation/closing-cards.tsx")).toMatch(
      /useLessonStart\(waitHintSeconds, "talk"\)/,
    );
  });
});

describe("문서 단위 잠금 풀기의 회화 규칙과 기기 음성 표지(설계 6 (나) · AC-31g · 위험 7)", () => {
  /** 문서 메모리가 빈 새 문서의 잠금 풀기 · 문서 표지(같은 모듈 그래프). */
  async function freshDocument() {
    vi.resetModules();
    const marks = await vi.importActual<typeof import("@/lib/tts/doc-marks")>(
      "@/lib/tts/doc-marks",
    );
    const unlock = await vi.importActual<typeof UnlockModule>(
      "@/lib/speech/unlock",
    );
    return { marks, unlock };
  }
  const target = () => {
    const spoken: string[] = [];
    class FakeUtterance {
      volume = 1;
      constructor(readonly text: string) {}
    }
    return {
      spoken,
      target: {
        speechSynthesis: { speak: () => spoken.push(" ") },
        SpeechSynthesisUtterance:
          FakeUtterance as unknown as typeof SpeechSynthesisUtterance,
      },
    };
  };
  const noWake = () => {};

  it("AC-31g 범위 설정에서 회화 고르기 누름은 소리 없는 발화를 하지 않고(0) 기기 음성 표지도 서지 않는다", async () => {
    const { marks, unlock } = await freshDocument();
    marks.registerScopeSettings(true);
    const { spoken, target: t } = target();
    expect(unlock.unlockSpeechInDocument(t, noWake, { talk: true })).toBe(
      false,
    );
    expect(spoken).toEqual([]);
    expect(marks.deviceVoiceCalled()).toBe(false);
  });

  it("AC-31g 범위 설정이어도 다른 영역 고르기는 지금처럼 소리 없는 발화를 하고 기기 음성 표지가 선다", async () => {
    const { marks, unlock } = await freshDocument();
    marks.registerScopeSettings(true);
    const { spoken, target: t } = target();
    expect(unlock.unlockSpeechInDocument(t, noWake, { talk: false })).toBe(
      true,
    );
    expect(spoken).toEqual([" "]);
    expect(marks.deviceVoiceCalled()).toBe(true);
  });

  it("AC-31g 범위 밖 설정(거짓 · 아직 등록 안 됨)에서는 회화 고르기도 지금처럼 발화하고 기기 음성 표지가 선다", async () => {
    for (const registered of [false, undefined]) {
      const { marks, unlock } = await freshDocument();
      if (registered !== undefined) marks.registerScopeSettings(registered);
      const { spoken, target: t } = target();
      expect(
        unlock.unlockSpeechInDocument(t, noWake, { talk: true }),
        String(registered),
      ).toBe(true);
      expect(spoken).toEqual([" "]);
      expect(marks.deviceVoiceCalled()).toBe(true);
    }
  });

  it("AC-31g 셋째 값을 넘기지 않은 지금 부름(홈 · 결과 · 옛 시험)은 범위 설정에서도 지금처럼 발화하고, 읽어 주기 API 가 없으면 표지가 서지 않는다", async () => {
    const { marks, unlock } = await freshDocument();
    marks.registerScopeSettings(true);
    expect(unlock.unlockSpeechInDocument(undefined, noWake)).toBe(false);
    expect(marks.deviceVoiceCalled()).toBe(false);
    const { spoken, target: t } = target();
    expect(unlock.unlockSpeechInDocument(t, noWake)).toBe(true);
    expect(spoken).toEqual([" "]);
    expect(marks.deviceVoiceCalled()).toBe(true);
  });
});
