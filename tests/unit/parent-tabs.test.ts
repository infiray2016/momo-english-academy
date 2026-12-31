// 부모 화면 탭 틀과 PIN 화면(부모 화면 1차 묶음 0, 13절 C280): 탭 일곱과 조각 자리, 조각 하나의 실패, 들어올 때 일, PIN 화면 그림.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const work = vi.hoisted(() => ({
  calls: [] as string[],
  failing: new Set<string>(),
  /** 밀린 첨삭과 떠난 대화 닫기가 받은 아이 id. */
  children: [] as string[],
}));
const step = vi.hoisted(
  () => (name: string) => async (of?: { profileId?: string }) => {
    work.calls.push(name);
    if (of?.profileId) work.children.push(of.profileId);
    if (work.failing.has(name)) throw new Error("비밀이 든 오류 글");
  },
);

vi.mock("next/navigation", () => ({
  redirect: () => {},
  unstable_rethrow: (error: unknown) => {
    if (error instanceof Error && error.name === "NextSignal") throw error;
  },
  useRouter: () => ({ refresh: () => {} }),
}));
/** 서버에서 그린 form 이 어느 액션을 부르는지 알아보는 주소(가짜 closeParentDoor 가 $$FORM_ACTION 으로 낸다). */
const CLOSE_DOOR_MARK = vi.hoisted(() => "/close-parent-door");
vi.mock("@/server/actions/parent-door", () => ({
  openParentDoor: async () => ({ ok: true }),
  resetParentPin: async () => ({ ok: true }),
  closeParentDoor: Object.assign(async () => {}, {
    $$FORM_ACTION: () => ({
      name: "close",
      action: CLOSE_DOOR_MARK,
      method: "POST",
      encType: "multipart/form-data",
      data: null,
    }),
  }),
}));
vi.mock("@/server/ai/probe", () => ({ probeAiIfDue: step("ai-probe") }));
vi.mock("@/server/tts/probe", () => ({ probeTtsIfDue: step("tts-probe") }));
vi.mock("@/server/ai/cost-watch", () => ({
  raiseCostAlertsIfDue: step("cost"),
}));
vi.mock("@/server/writing", () => ({
  retryPendingFeedback: step("feedback"),
}));
vi.mock("@/server/conversation", () => ({ closeIdleTalks: step("idle") }));
vi.mock("@/server/parent/weekly-review", () => ({
  createWeeklyReviewIfDue: step("weekly"),
}));
vi.mock("@/server/profile", () => ({
  readHouseholdProfile: async () => {
    throw new Error("응답 뒤에는 지금 아이를 읽지 않는다");
  },
}));

import ParentError from "@/app/(parent)/parent/error";
import { PinForm } from "@/app/(parent)/parent/pin-form";
import { PinChangeForm } from "@/app/(parent)/parent/settings/pin-change-form";
import { PARENT_TABS, renderPanel } from "@/app/(parent)/parent/tabs";
import { DOOR_TEXT } from "@/core/parent/text/door";
import type { ParentContext } from "@/server/parent/context";
import { runEntryWork } from "@/server/parent/entry";

const CTX = {} as ParentContext;
const FAMILY = "family-1";
let errorLog: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  work.calls.length = 0;
  work.failing.clear();
  work.children.length = 0;
  errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  errorLog.mockRestore();
});

const logged = () => errorLog.mock.calls.flat().join("\n");

describe("탭 목록과 조각 배치", () => {
  it("탭 일곱이 학습 · 관리 두 묶음으로 나뉘고, 기록 탭에만 이름 옆 수의 자리가 있다", () => {
    expect(PARENT_TABS.map(({ id, group, href }) => [group, id, href])).toEqual(
      [
        ["study", "home", "/parent"],
        ["study", "analysis", "/parent/analysis"],
        ["study", "progress", "/parent/progress"],
        ["manage", "usage", "/parent/usage"],
        ["manage", "records", "/parent/records"],
        ["manage", "settings", "/parent/settings"],
        ["manage", "family", "/parent/family"],
      ],
    );
    expect(PARENT_TABS.filter((t) => t.badge).map((t) => t.id)).toEqual([
      "records",
    ]);
    // 가족 탭의 이름은 요청자의 집에만 보인다(C366)
    expect(PARENT_TABS.filter((t) => t.homeOnly).map((t) => t.id)).toEqual([
      "family",
    ]);
    // 분석은 새 읽기 수업의 기록 방식이 정해진 뒤에 만든다(C337). 그때까지 이름이 보이지 않는다
    expect(PARENT_TABS.filter((t) => t.unbuilt).map((t) => t.id)).toEqual([
      "analysis",
    ]);
  });

  it("조각 자리는 plan 의 차례대로이고 겹치지 않는다", () => {
    const ids = Object.fromEntries(
      PARENT_TABS.map((t) => [t.id, t.panels.map(([id]) => id)]),
    );
    expect(ids).toEqual({
      home: [
        "family-notice",
        "need",
        "today",
        "week",
        "progress-cells",
        "weekly-summary",
        "topic",
      ],
      analysis: ["weekly-full", "skills", "mistakes", "growth", "goals"],
      progress: [
        "position",
        "conditions",
        "level-change",
        "level-history",
        "level-guide",
      ],
      usage: ["usage-learning", "usage-ai", "usage-storage"],
      records: ["recent", "talks", "alerts"],
      settings: [
        "teacher",
        "voice",
        "reading",
        "child",
        "pin",
        "family-self",
        "devices",
      ],
      family: ["families"],
    });
    const all = Object.values(ids).flat();
    expect(new Set(all).size).toBe(all.length);
  });

  it("조각 하나가 실패하면 그 자리에 안내를 두고, 오류 글은 로그에 남기지 않는다", async () => {
    const ok = await renderPanel("today", async () => "그림", CTX, "안내");
    expect(ok).toBe("그림");
    const failed = await renderPanel(
      "week",
      async () => {
        throw new Error("아이 글이 든 오류");
      },
      CTX,
      "안내",
    );
    expect(failed).toBe("안내");
    expect(logged()).toContain("week");
    expect(logged()).not.toContain("아이 글이 든 오류");
  });

  it("Next 의 이동 신호는 조각의 실패로 삼키지 않는다", async () => {
    const signal = Object.assign(new Error("redirect"), { name: "NextSignal" });
    await expect(
      renderPanel(
        "week",
        async () => {
          throw signal;
        },
        CTX,
        null,
      ),
    ).rejects.toBe(signal);
    expect(errorLog).not.toHaveBeenCalled();
  });
});

describe("들어올 때 일(runEntryWork)", () => {
  it("홈은 여섯 일을 하고 부모 화면은 밀린 첨삭과 떠난 대화 닫기를 뺀 넷을 차례로 한다", async () => {
    await runEntryWork("home", {
      familyId: FAMILY,
      profileId: "profile-1",
    });
    expect(work.calls).toEqual([
      "ai-probe",
      "tts-probe",
      "feedback",
      "idle",
      "cost",
      "weekly",
    ]);
    work.calls.length = 0;
    await runEntryWork("parent", { familyId: FAMILY });
    expect(work.calls).toEqual(["ai-probe", "tts-probe", "cost", "weekly"]);
  });

  it("일 하나가 실패해도 나머지를 하고 던지지 않으며, 오류 글은 로그에 남기지 않는다", async () => {
    for (const name of ["ai-probe", "feedback", "cost"]) work.failing.add(name);
    await expect(
      runEntryWork("home", {
        familyId: FAMILY,
        profileId: "profile-1",
      }),
    ).resolves.toBeUndefined();
    expect(work.calls).toHaveLength(6);
    expect(errorLog).toHaveBeenCalledTimes(3);
    expect(logged()).not.toContain("비밀이 든 오류 글");
  });

  it("홈에서만 하는 일은 넘겨받은 아이의 것이고, 응답 뒤에 지금 아이를 다시 읽지 않는다", async () => {
    await runEntryWork("home", {
      familyId: FAMILY,
      profileId: "profile-2",
    });
    expect(work.children).toEqual(["profile-2", "profile-2"]);
    expect(errorLog).not.toHaveBeenCalled();
  });
});

describe("'아이 화면으로'(AC-12f)", () => {
  /** 그 이름의 단추를 담은 form. 링크로 두면 부모 세션이 닫히지 않는다. */
  const closingForm = new RegExp(
    `<form[^>]*action="${CLOSE_DOOR_MARK}"[^>]*>(?:(?!</form>).)*<button[^>]*type="submit"[^>]*>${DOOR_TEXT.toChild}</button>`,
  );

  it("AC-12f 오류 화면의 '아이 화면으로'는 부모 세션을 닫는 액션(closeParentDoor)을 부른다", () => {
    const shown = renderToStaticMarkup(
      createElement(ParentError, {
        error: new Error("오류"),
        reset: () => {},
        retry: () => {},
      }),
    );
    expect(shown).toMatch(closingForm);
    expect(shown).not.toContain("<a ");
  });

  it("AC-12f PIN 화면의 '아이 화면으로'도 같은 액션을 부른다", () => {
    const shown = renderToStaticMarkup(
      createElement(PinForm, { recovery: true, notice: "" }),
    );
    expect(shown).toMatch(closingForm);
    expect(shown).not.toContain("<a ");
  });
});

describe("부모 PIN 칸", () => {
  it("AC-P1 처음에는 '설정됨'과 '변경'만 있고 PIN 칸은 없으며, 상태를 읽어 주는 자리는 빈 채로 있다", () => {
    const shown = renderToStaticMarkup(createElement(PinChangeForm));
    expect(shown).toContain(DOOR_TEXT.pinSet);
    expect(shown).toContain('aria-label="부모 PIN 변경"');
    expect(shown).not.toContain("<input");
    // 빈 동안 높이와 간격을 차지하지 않되 화면에서 없애지 않는다
    expect(shown).toMatch(/<p role="status" class="sr-only"><\/p>/);
  });
});

describe("PIN 화면", () => {
  const html = (props: { recovery: boolean; notice: string }) =>
    renderToStaticMarkup(createElement(PinForm, props));

  it("복구 길(AC-P1): 복구 코드가 준비된 집에만 'PIN 을 잊었을 때'가 보인다", () => {
    expect(html({ recovery: true, notice: "" })).toContain(DOOR_TEXT.forgot);
    expect(html({ recovery: false, notice: "" })).not.toContain(
      DOOR_TEXT.forgot,
    );
  });

  it("PIN 칸은 가린 숫자 칸이고 처음 안내가 상태 줄에 보인다", () => {
    const shown = html({ recovery: false, notice: "15:42까지 잠김" });
    expect(shown).toContain('type="password"');
    expect(shown).toContain('inputMode="numeric"');
    expect(shown).toMatch(/role="status"[^>]*>15:42까지 잠김/);
    expect(shown).toContain(DOOR_TEXT.toChild);
  });
});
