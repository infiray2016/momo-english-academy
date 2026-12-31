// 수업 카드의 누름이 Google 길로 열릴 말하기 · 쓰기의 소리 출력을 깨우는가(13절 C378 (2)). 그 밖의 누름은 지금 그대로 기기 음성의 잠금을 푼다.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Area } from "@/core/seed/structure";

const calls = vi.hoisted(() => ({
  unlock: vi.fn(() => true),
  wake: vi.fn(),
  documentFor: vi.fn(),
  order: [] as string[],
}));

vi.mock("client-only", () => ({}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {} }),
}));
vi.mock("@/server/actions/session", () => ({
  startLesson: async () => {
    calls.order.push("startLesson");
    return { ok: true, sessionId: "s-1" };
  },
  saveAttempts: async () => ({ ok: true, accepted: [], rejected: [] }),
}));
vi.mock("@/lib/attempt-queue", () => ({
  createAttemptQueue: () => ({ flush: async () => {}, dispose: () => {} }),
}));
vi.mock("@/lib/speech/unlock", () => ({
  unlockSpeechInDocument: calls.unlock,
}));
vi.mock("@/lib/tts/peek", () => ({
  peekTtsWakeable: () => ({ wake: calls.wake }),
}));
vi.mock("@/lib/tts/document", () => ({ ttsDocumentFor: calls.documentFor }));

const IPAD_UA =
  "Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0 Mobile/15E148 Safari/604.1";

beforeEach(() => {
  vi.resetModules();
  for (const fn of [calls.unlock, calls.wake, calls.documentFor])
    fn.mockClear();
  calls.order.length = 0;
  vi.stubGlobal("window", {
    setTimeout: globalThis.setTimeout,
    clearTimeout: globalThis.clearTimeout,
    localStorage: undefined,
  });
  vi.stubGlobal("navigator", { userAgent: IPAD_UA, maxTouchPoints: 5 });
  calls.wake.mockImplementation(() => calls.order.push("wake"));
});
afterEach(() => vi.unstubAllGlobals());

/** 문서 표지를 세운 새 문서. */
async function documentWith({
  scope = true,
  from = 4 as number | "none",
} = {}) {
  const marks = await import("@/lib/tts/doc-marks");
  marks.registerScopeSettings(scope);
  marks.registerSessionFromLevel(from === "none" ? undefined : from);
  const wake = await import("@/lib/tts/session-wake");
  const { useLessonStart } = await import(
    "@/app/(child)/[area]/lessons/use-lesson-start"
  );
  const press = async (area: Area, level: number | undefined) => {
    let start: ReturnType<typeof useLessonStart>["start"] | undefined;
    function Probe() {
      start = useLessonStart(
        [1, 2],
        area,
        level === undefined ? undefined : { level, renew: true },
      ).start;
      return null;
    }
    renderToStaticMarkup(createElement(Probe));
    await start?.("lesson-1");
  };
  return { marks, wake, press };
}

describe("수업 카드의 누름", () => {
  it("Google 길로 열릴 말하기 · 쓰기이면 기기 음성을 부르지 않고, 서버 요청보다 먼저 소리 출력을 깨운다", async () => {
    const { press } = await documentWith();
    for (const area of ["speaking", "writing"] as const) await press(area, 4);
    expect(calls.unlock).not.toHaveBeenCalled();
    expect(calls.order).toEqual(["wake", "startLesson", "wake", "startLesson"]);
  });

  it("1~3단계 · 읽기 · 회화 · 단계를 모르는 자리 · 끈 설정 · 범위 설정이 아닌 기기는 지금 그대로 기기 음성의 잠금을 푼다", async () => {
    const on = await documentWith();
    await on.press("speaking", 3);
    await on.press("reading", 6);
    await on.press("talk", 6);
    await on.press("speaking", undefined);
    vi.resetModules();
    await (await documentWith({ from: 13 })).press("speaking", 12);
    vi.resetModules();
    await (await documentWith({ from: "none" })).press("writing", 12);
    vi.resetModules();
    await (await documentWith({ scope: false })).press("writing", 12);
    expect(calls.unlock).toHaveBeenCalledTimes(7);
    expect(calls.wake).not.toHaveBeenCalled();
  });
});

describe("하던 수업의 카드(누르면 곧바로 그 세션으로 간다)", () => {
  it("Google 길로 열릴 단계에서만 소리 출력을 깨우고, 기기 음성의 잠금은 풀지 않는다", async () => {
    const { wake } = await documentWith();
    wake.wakeForSession("reading", 6);
    wake.wakeForSession("writing", 3);
    expect(calls.wake).not.toHaveBeenCalled();
    wake.wakeForSession("writing", 4);
    expect(calls.wake).toHaveBeenCalledTimes(1);
    expect(calls.unlock).not.toHaveBeenCalled();
  });

  it("목록과 결과의 하던 수업 카드가 옮기기 전에 그것을 부른다", () => {
    for (const file of [
      "src/app/(child)/[area]/lessons/lesson-board.tsx",
      "src/app/(child)/result/[id]/result-view.tsx",
    ])
      expect(readFileSync(join(process.cwd(), file), "utf8"), file).toMatch(
        /wakeForSession\([^)]*\);\s*router\.push\(`\/session\//,
      );
  });

  it("깨운 누름은 결과에서 다음 세션으로 갈 때 새로 불러오지 않게 하는 표지를 세우고, 한 번 읽으면 내려간다", async () => {
    const { marks, wake } = await documentWith();
    expect(marks.takeNextOnGoogle()).toBe(false);
    wake.wakeForSession("speaking", 4);
    expect(marks.takeNextOnGoogle()).toBe(true);
    expect(marks.takeNextOnGoogle()).toBe(false);
  });
});

describe("화면이 열릴 때의 준비", () => {
  it("문서 단위 객체를 iPad 의 범위 안 꼴로 미리 만들어 둔다", async () => {
    const { wake } = await documentWith();
    const reload = vi.fn();
    await wake.prepareSessionWake({ renew: true }, reload);
    expect(calls.documentFor).toHaveBeenCalledWith(
      "all",
      expect.objectContaining({ name: expect.stringContaining("iPad") }),
      { iosScope: true },
    );
    expect(reload).not.toHaveBeenCalled();
  });

  it("앞 수업이 기기 음성을 부른 문서이면 목록만 새로 불러오고, 떠나는 문서에서는 아무 일도 하지 않는다", async () => {
    const { marks, wake } = await documentWith();
    marks.markDeviceVoice();
    const reload = vi.fn();
    await wake.prepareSessionWake({ renew: false }, reload);
    expect(reload).not.toHaveBeenCalled();
    await wake.prepareSessionWake({ renew: true }, reload);
    expect(reload).toHaveBeenCalledTimes(1);
    marks.markLeaving();
    await wake.prepareSessionWake({ renew: true }, reload);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(calls.documentFor).not.toHaveBeenCalled();
  });
});
