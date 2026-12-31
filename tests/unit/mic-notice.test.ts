// 처음 들어온 브라우저의 마이크 확인(13절 C364): 확인 한 번 뒤의 화면과 확인한 표시.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  MIC_NOTICE_TEXT,
  MicNotice,
  micNoticeNextOf,
} from "@/components/session/mic-notice";
import {
  MIC_CHECKED_KEY,
  markMicUnavailable,
  markMicWorking,
  micChecked,
  readMicState,
} from "@/lib/mic-state";

vi.mock("client-only", () => ({}));

function stubStorage() {
  const map = new Map<string, string>();
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (key: string) => map.get(key) ?? null,
      setItem: (key: string, value: string) => map.set(key, value),
      removeItem: (key: string) => map.delete(key),
    },
  });
  return map;
}
afterEach(() => vi.unstubAllGlobals());

const html = () =>
  renderToStaticMarkup(
    createElement(MicNotice, {
      speech: undefined,
      onOk: () => {},
      onUnavailable: () => {},
    }),
  );

describe("처음 들어온 브라우저의 마이크 확인(C364)", () => {
  it("AC-5c 소리가 들어와야 '잘 돼요'이고, 허용하지 않은 것만 막힘으로 간다", () => {
    expect(micNoticeNextOf({ ok: true }, true)).toBe("ok");
    expect(
      micNoticeNextOf(
        {
          ok: false,
          code: "not-allowed",
          group: "mic-unavailable",
        },
        true,
      ),
    ).toBe("blocked");
    for (const code of ["no-speech", "timeout", "audio-capture"])
      expect(micNoticeNextOf({ ok: false, code, group: "retry" }, true)).toBe(
        "not-heard",
      );
    expect(
      micNoticeNextOf({ ok: false, code: "network", group: "network" }, false),
    ).toBe("offline");
    // 인터넷은 되는데 음성 인식만 연결되지 않는 브라우저
    expect(
      micNoticeNextOf({ ok: false, code: "network", group: "network" }, true),
    ).toBe("not-working");
    // 화면을 떠난 끊김은 실패로 보이지 않는다
    expect(
      micNoticeNextOf(
        {
          ok: false,
          code: "interrupted-hidden",
          group: "retry",
        },
        true,
      ),
    ).toBe("ask");
  });

  it("AC-5c 확인한 브라우저에서는 안내만, 아니면 마이크를 켜는 단추가 보인다", () => {
    const map = stubStorage();
    expect(micChecked()).toBe(false);
    expect(html()).toContain(MIC_NOTICE_TEXT.start);
    markMicUnavailable("not-allowed");
    markMicWorking();
    expect(readMicState()).toBeUndefined();
    expect(map.has(MIC_CHECKED_KEY)).toBe(true);
    expect(html()).not.toContain(MIC_NOTICE_TEXT.start);
    expect(html()).toContain("알겠어요");
  });
});
