// 문서 경계(iPad AI 음성 켜기 spec 설계 6 (나) (3) · plan 묶음 바 · 위험 7 · 8 · 11, 정본 15절 AC-31g, 13절 C262 · C263 (3)).
// 지킴 조각(DocBoundaryGuard, components/doc-boundary-guard)의 판정 — 범위 설정에서 회화를 그린 문서가 그 회화 세션 길을 떠나면 닿은 쪽을 한 번 새로 불러온다 — 을
// 쪽 길 차례로 보고, 표지 조각(ScopeSettingsMark)이 기기 판정 · 설정 두 값으로 등록할 범위 설정 참거짓과 아이 화면 틀(app/(child)/layout)이
// 설정 두 키를 집 선생님 읽기와 나란히 읽어 넘기는지(읽지 못하면 범위 설정 아님) 본다. 실제 DB · 브라우저는 쓰지 않는다.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type * as DocBoundaryModule from "@/components/doc-boundary";
import type * as DocBoundaryGuardModule from "@/components/doc-boundary-guard";
import type { DiscardMode } from "@/core/speech/discard-settings";
import type { TtsMode } from "@/core/tts/settings";
import type * as DocMarksModule from "@/lib/tts/doc-marks";

const IPAD = { name: "iPad Safari 27.0" };
const MAC = { name: "macOS Chrome 146" };

/** 문서 메모리가 빈 새 문서(쪽을 새로 불러온 꼴)의 지킴 조각 · 문서 표지 모듈. */
async function freshDocument(): Promise<{
  boundary: typeof DocBoundaryModule;
  guard: typeof DocBoundaryGuardModule;
  marks: typeof DocMarksModule;
}> {
  vi.resetModules();
  const marks = await import("@/lib/tts/doc-marks");
  const boundary = await import("@/components/doc-boundary");
  const guard = await import("@/components/doc-boundary-guard");
  return { boundary, guard, marks };
}

/** 지킴 조각이 쪽 길을 읽는 훅(시험이 쪽 길을 바꾼다). */
const nav = vi.hoisted(() => ({ path: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.path }));

describe("지킴 조각: 회화 세션 길을 떠날 때 새로 불러오기(설계 6 (3) · AC-31g)", () => {
  it("AC-31g 범위 설정에서 그린 회화 세션 쪽을 떠나면(홈 · 수업 목록 · 결과 · 다른 세션 · 부모 쪽) 닿은 쪽을 한 번 새로 불러온다", async () => {
    for (const to of [
      "/",
      "/talk/lessons",
      "/result/r-1",
      "/session/s-2",
      "/parent",
    ]) {
      const { guard, marks } = await freshDocument();
      const reload = vi.fn();
      const watch = guard.createDocBoundaryWatch({ reload });
      watch.visit("/talk/lessons");
      watch.visit("/session/s-1");
      // 회화 틀이 범위 설정에서 그렸다(묶음 사의 몫 — 여기서는 표지만 세운다)
      marks.markScopeTalk();
      watch.visit(to);
      expect(reload, to).toHaveBeenCalledTimes(1);
    }
  });

  it("AC-31g 뒤로 가기(브라우저 뒤 단추로 쪽 길만 바뀜)로 떠나도 한 번 새로 불러오고, 그 뒤 길이 더 바뀌어도 다시 부르지 않는다", async () => {
    const { guard, marks } = await freshDocument();
    const reload = vi.fn();
    const watch = guard.createDocBoundaryWatch({ reload });
    watch.visit("/talk/lessons");
    watch.visit("/session/s-1");
    marks.markScopeTalk();
    // 뒤로 가기: 앞 쪽 길로 돌아감(앱 길잡이가 쪽 길을 바꾼 것과 같은 꼴)
    watch.visit("/talk/lessons");
    watch.visit("/");
    watch.visit("/session/s-3");
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("Google 소리로 연 세션은 자기 결과와 거기서 누른 다음 수업까지 새로 불러오지 않고, 결과에서 다른 쪽으로 가면 한 번 부른다(C378 (2))", async () => {
    const { guard, marks } = await freshDocument();
    const reload = vi.fn();
    const watch = guard.createDocBoundaryWatch({ reload });
    watch.visit("/speaking/lessons");
    marks.markNextOnGoogle();
    watch.visit("/session/s-1");
    marks.markScopeTalk();
    marks.markGoogleSession("s-1");
    watch.visit("/result/s-1");
    watch.visit("/result/s-1/");
    // '다음 수업'의 누름이 소리 출력을 깨웠다
    marks.markNextOnGoogle();
    watch.visit("/session/s-2");
    marks.markGoogleSession("s-2");
    watch.visit("/result/s-2");
    expect(reload).not.toHaveBeenCalled();
    watch.visit("/");
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("누름 없이 결과에서 다른 세션으로 가거나 남의 결과로 가면 지금처럼 새로 불러온다(C378 (2))", async () => {
    for (const path of [
      // 앞서 목록에서 누른 것은 그 세션에서 쓰였다
      ["/session/s-1", "/result/s-1", "/session/s-0"],
      ["/session/s-1", "/result/s-9"],
      ["/session/s-1", "/session/s-2"],
    ]) {
      const { guard, marks } = await freshDocument();
      const reload = vi.fn();
      const watch = guard.createDocBoundaryWatch({ reload });
      marks.markNextOnGoogle();
      watch.visit(path[0] ?? "");
      marks.markScopeTalk();
      marks.markGoogleSession("s-1");
      for (const next of path.slice(1)) watch.visit(next);
      expect(reload, path.join(" → ")).toHaveBeenCalledTimes(1);
    }
  });

  it("AC-31g 회화 세션 길 안에서 옮기면(같은 길 다시 그림) 새로 불러오지 않는다", async () => {
    const { guard, marks } = await freshDocument();
    const reload = vi.fn();
    const watch = guard.createDocBoundaryWatch({ reload });
    watch.visit("/session/s-1");
    marks.markScopeTalk();
    watch.visit("/session/s-1");
    watch.visit("/session/s-1/");
    expect(reload).not.toHaveBeenCalled();
  });

  it("AC-31g 마무리 카드로 넘어갈 때(같은 세션 길에서 틀만 바뀜)는 새로 불러오지 않고, 그 뒤 쪽을 떠날 때 한 번 부른다", async () => {
    const { guard, marks } = await freshDocument();
    const reload = vi.fn();
    const watch = guard.createDocBoundaryWatch({ reload });
    watch.visit("/session/s-1");
    marks.markScopeTalk();
    // 마무리 카드는 같은 /session/<id> 에 그린다(쪽 길이 바뀌지 않음)
    watch.visit("/session/s-1");
    expect(reload).not.toHaveBeenCalled();
    watch.visit("/talk/lessons");
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("AC-31g scopeTalkOpened() 가 아니면(범위 설정에서 회화를 그리지 않은 문서) 세션 길을 떠나도 새로 불러오지 않는다", async () => {
    const { guard } = await freshDocument();
    const reload = vi.fn();
    const watch = guard.createDocBoundaryWatch({ reload });
    watch.visit("/session/s-1");
    watch.visit("/reading/lessons");
    watch.visit("/session/s-2");
    watch.visit("/");
    expect(reload).not.toHaveBeenCalled();
  });

  // non_ios · off 에서 쪽 불러오기 수가 지금과 같은지(회화 틀이 표지를 세우지 않음)는 묶음 사의 틀 시험과 e2e 가 본다(검토 review-ba M-2 · 조건 2)
  it("AC-31g 회화를 그리지 않은 문서(표지 없음)는 설정과 상관없이(non_ios · off · 버리는 듣기 끔 · iPad 밖 기기 — 표지 조각은 범위 설정 아님을 등록) 세션 길을 떠나도 새로 불러오기 0", async () => {
    const cases: [{ name: string }, TtsMode, DiscardMode][] = [
      [IPAD, "non_ios", "ios"],
      [IPAD, "off", "ios"],
      [IPAD, "all", "off"],
      [MAC, "all", "all"],
    ];
    for (const [verdict, ttsMode, discardMode] of cases) {
      const { boundary, guard, marks } = await freshDocument();
      const on = boundary.scopeSettingsMarkOf(verdict, {
        ttsMode,
        discardMode,
      });
      marks.registerScopeSettings(on);
      expect(marks.scopeSettingsOf(), `${verdict.name} ${ttsMode}`).toBe(false);
      const reload = vi.fn();
      const watch = guard.createDocBoundaryWatch({ reload });
      // 지킴 조각은 '범위 설정에서 회화를 엶' 표지만 본다(세우는 일은 묶음 사의 회화 틀)
      watch.visit("/session/s-1");
      watch.visit("/talk/lessons");
      expect(reload).not.toHaveBeenCalled();
      expect(marks.scopeTalkOpened()).toBe(false);
    }
  });

  it("AC-31g 처음 그린 쪽(이전 길 없음)과 세션 길이 아닌 쪽 사이의 이동은 표지가 있어도 새로 불러오지 않는다", async () => {
    const { guard, marks } = await freshDocument();
    marks.markScopeTalk();
    const reload = vi.fn();
    const watch = guard.createDocBoundaryWatch({ reload });
    watch.visit("/talk/lessons");
    watch.visit("/");
    expect(reload).not.toHaveBeenCalled();
  });

  it("AC-31g 세션 길 읽기: /session/<id> 만 세션 길이고 끝 빗금은 같은 길로 본다", async () => {
    const { guard } = await freshDocument();
    expect(guard.sessionPathOf("/session/s-1")).toBe("/session/s-1");
    expect(guard.sessionPathOf("/session/s-1/")).toBe("/session/s-1");
    expect(guard.sessionPathOf("/talk/lessons")).toBeNull();
    expect(guard.sessionPathOf("/session")).toBeNull();
    expect(guard.sessionPathOf("/result/s-1")).toBeNull();
  });

  it("AC-31g 새로 불러오기 직전에 문서 표지 '떠나는 중'을 세우고(reload 보다 먼저), 새로 불러오지 않는 이동에서는 세우지 않는다", async () => {
    const { guard, marks } = await freshDocument();
    const order: string[] = [];
    const watch = guard.createDocBoundaryWatch({
      reload: () => order.push(`reload:${marks.docLeaving()}`),
    });
    watch.visit("/session/s-1");
    watch.visit("/session/s-1");
    expect(marks.docLeaving()).toBe(false);
    marks.markScopeTalk();
    watch.visit("/session/s-1/");
    expect(marks.docLeaving()).toBe(false);
    watch.visit("/talk/lessons");
    expect(order).toEqual(["reload:true"]);
    expect(marks.docLeaving()).toBe(true);
  });

  it("AC-31g 같은 커밋에서 지킴 조각의 효과가 새 쪽의 효과보다 먼저 돌아, 새 쪽(다른 회화 세션)이 효과에서 '떠나는 중'을 본다", async () => {
    const { guard, marks } = await freshDocument();
    const { createElement, Fragment, useEffect } = await import("react");
    const { act } = await import("react");
    const { createRoot } = await import("react-dom/client");
    const order: string[] = [];
    const reload = vi.fn(() => order.push("reload"));
    vi.stubGlobal("window", {
      location: { reload },
      HTMLIFrameElement: class {},
    });
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    function Page({ id }: { id: string }) {
      useEffect(() => {
        order.push(`page:${id}:leaving=${marks.docLeaving()}`);
      }, [id]);
      return null;
    }
    // 루트 틀과 같은 차례: 지킴 조각 → children
    const tree = (id: string) =>
      createElement(
        Fragment,
        null,
        createElement(guard.DocBoundaryGuard),
        createElement(Page, { key: id, id }),
      );
    // 그림이 없는 나무라 DOM 을 만들지 않는다 — 뿌리가 붙이는 이벤트 듣기만 받는 가짜 그릇
    const listening = () => ({
      addEventListener() {},
      removeEventListener() {},
    });
    const container = {
      ...listening(),
      nodeType: 1,
      nodeName: "DIV",
      tagName: "DIV",
      ownerDocument: listening(),
    };
    const root = createRoot(container as never);
    try {
      nav.path = "/session/s-1";
      await act(async () => root.render(tree("s-1")));
      marks.markScopeTalk();
      nav.path = "/session/s-2";
      await act(async () => root.render(tree("s-2")));
      expect(order).toEqual([
        "page:s-1:leaving=false",
        "reload",
        "page:s-2:leaving=true",
      ]);
      expect(reload).toHaveBeenCalledTimes(1);
    } finally {
      await act(async () => root.unmount());
      vi.unstubAllGlobals();
    }
  });
});

describe("표지 조각: 범위 설정 참거짓(설계 6 (4) · 위험 7 · C263 (3))", () => {
  it("AC-31g iPad · tts.mode all · 버리는 듣기 켬이면 범위 설정, 설정을 읽지 못하면(null) 범위 설정 아님", async () => {
    const { boundary } = await freshDocument();
    expect(
      boundary.scopeSettingsMarkOf(IPAD, {
        ttsMode: "all",
        discardMode: "ios",
      }),
    ).toBe(true);
    expect(boundary.scopeSettingsMarkOf(IPAD, null)).toBe(false);
    expect(
      boundary.scopeSettingsMarkOf(MAC, { ttsMode: "all", discardMode: "ios" }),
    ).toBe(false);
  });

  it("AC-31g 지킴 조각 · 표지 조각은 그림 없이(null) 그려지고, 루트 틀은 지킴 조각 하나를 children 앞에 둔다", async () => {
    const source = readFileSync(join(process.cwd(), "src/app/layout.tsx"), {
      encoding: "utf8",
    });
    expect(source.match(/<DocBoundaryGuard\s*\/>/g)).toHaveLength(1);
    expect(source).toMatch(/<body>\s*<DocBoundaryGuard \/>\s*\{children\}/);
    for (const file of [
      "src/components/doc-boundary.tsx",
      "src/components/doc-boundary-guard.tsx",
    ]) {
      const text = readFileSync(join(process.cwd(), file), {
        encoding: "utf8",
      });
      expect(text.startsWith('"use client";'), file).toBe(true);
      // 새 화면 · 새 문구 없음(AC-N43): 한국어 글자는 주석에만
      const code = text
        .split("\n")
        .filter((line) => !line.trim().startsWith("//"))
        .join("\n")
        .replace(/\/\*\*[\s\S]*?\*\//g, "");
      expect(code, file).not.toMatch(/[가-힣]/);
    }
  });

  it("AC-31g 루트 틀은 지킴 조각과 앱 안 브라우저 안내 띠만 가져온다. 지킴 조각은 문서 표지 · next/navigation · React 만, 안내 띠는 기기 이름과 링크의 코드를 읽는 작은 모듈과 React 만 가져온다(모든 쪽 묶음에 음성 층이 실리지 않게, 검토 M-1 · C364)", () => {
    /** 파일이 값으로 가져오는 모듈(import type · 형만 가져오기는 빼고). */
    const valueImportsOf = (file: string) =>
      Array.from(
        readFileSync(join(process.cwd(), file), "utf8").matchAll(
          /^import\s+(?!type\b)[^;]*?from\s+"([^"]+)";/gm,
        ),
        (m) => m[1] ?? "",
      );
    const root = valueImportsOf("src/app/layout.tsx");
    expect(root.filter((m) => m.startsWith("@/"))).toEqual([
      "@/components/doc-boundary-guard",
      "@/components/in-app-notice",
    ]);
    expect(valueImportsOf("src/components/in-app-notice.tsx")).toEqual([
      "react",
      "@/core/speech/in-app",
      // 초대 링크의 코드를 함께 넘긴다. 아무것도 가져오지 않는 작은 모듈이다(C367)
      "@/lib/link-code",
    ]);
    expect(valueImportsOf("src/lib/link-code.ts")).toEqual([]);
    expect(valueImportsOf("src/core/speech/in-app.ts")).toEqual(["./device"]);
    expect(valueImportsOf("src/core/speech/device.ts")).toEqual([]);
    expect(valueImportsOf("src/components/doc-boundary-guard.tsx")).toEqual([
      "next/navigation",
      "react",
      "@/lib/tts/doc-marks",
    ]);
  });
});

// ── 아이 화면 틀의 설정 읽기(C263 (3) — 잇달아 기다리는 질의를 늘리지 않는다) ──────────────

const layoutCalls = vi.hoisted(() => ({
  order: [] as string[],
  teacher: undefined as undefined | (() => Promise<unknown>),
  settings: undefined as
    | undefined
    | ((schemas: Record<string, unknown>) => Promise<Record<string, unknown>>),
}));

vi.mock("@/server/access/guard", () => ({
  requireAccess: async () => {
    layoutCalls.order.push("access");
  },
}));
vi.mock("next/server", () => ({
  connection: async () => {
    layoutCalls.order.push("connection");
  },
}));
vi.mock("@/server/teacher", () => ({
  householdTeacher: () => {
    layoutCalls.order.push("teacher");
    return layoutCalls.teacher ? layoutCalls.teacher() : Promise.resolve(null);
  },
}));
vi.mock("@/server/settings", () => ({
  getSettings: (schemas: Record<string, unknown>) => {
    layoutCalls.order.push("settings");
    return layoutCalls.settings
      ? layoutCalls.settings(schemas)
      : Promise.resolve({});
  },
}));
// 지금 아이를 적을지 읽는 것도 같은 틀에서 나란히 기다린다(여러 자녀 고침 1 — 값은 tests/integration/two-children.test.ts 가 본다)
vi.mock("@/server/profile", () => ({
  readChildFrame: async () => ({ remember: false }),
}));
vi.mock("server-only", () => ({}));
vi.mock("client-only", () => ({}));

/** 그림 나무에서 표지 조각 요소의 설정 값을 찾는다. */
function markSettingsOf(node: ReactNode, mark: unknown): unknown {
  if (!isValidElement(node)) return undefined;
  const el = node as ReactElement<{ children?: ReactNode; settings?: unknown }>;
  if (el.type === mark) return el.props.settings;
  const kids = el.props.children;
  for (const kid of Array.isArray(kids) ? kids : [kids]) {
    const found = markSettingsOf(kid, mark);
    if (found !== undefined) return found;
  }
  return undefined;
}

describe("아이 화면 틀: tts.mode · speech.discard_mode 읽기(어긋남 7 · 위험 8 · C263 (3))", () => {
  beforeEach(() => {
    layoutCalls.order = [];
    layoutCalls.teacher = undefined;
    layoutCalls.settings = undefined;
  });

  async function layout() {
    vi.resetModules();
    const { default: ChildLayout } = await import("@/app/(child)/layout");
    const { ScopeSettingsMark } = await import("@/components/doc-boundary");
    return { ChildLayout, ScopeSettingsMark };
  }

  it("AC-31g 설정 두 키를 질의 한 번으로 읽고, 집 선생님 읽기와 나란히 기다린다(앞 읽기가 끝나기 전에 시작) — 표지 조각에 두 값을 넘긴다", async () => {
    let releaseTeacher: (v: unknown) => void = () => {};
    layoutCalls.teacher = () =>
      new Promise((resolve) => {
        releaseTeacher = resolve;
      });
    const asked: string[][] = [];
    layoutCalls.settings = async (schemas) => {
      asked.push(Object.keys(schemas));
      return {
        "tts.mode": "all",
        "speech.discard_mode": "ios",
        "tts.session_from_level": 4,
      };
    };
    const { ChildLayout, ScopeSettingsMark } = await layout();
    const pending = ChildLayout({ children: null } as never);
    // 집 선생님 읽기가 아직 끝나지 않았는데 설정 읽기가 이미 불렸다(잇달아가 아니라 나란히)
    await vi.waitFor(() => expect(layoutCalls.order).toContain("settings"));
    expect(layoutCalls.order).toContain("teacher");
    releaseTeacher(null);
    const tree = await pending;
    expect(asked).toEqual([
      ["tts.mode", "speech.discard_mode", "tts.session_from_level"],
    ]);
    // 접근 쿠키 확인이 설정 읽기보다 먼저다(지금 차례 그대로)
    expect(layoutCalls.order.indexOf("access")).toBeLessThan(
      layoutCalls.order.indexOf("settings"),
    );
    expect(markSettingsOf(tree, ScopeSettingsMark)).toEqual({
      ttsMode: "all",
      discardMode: "ios",
      sessionFromLevel: 4,
    });
  });

  it("세션 문턱 행이 없거나 꼴이 틀려도 범위 설정은 그대로 넘기고 문턱만 없다(C378 (2))", async () => {
    for (const row of [{}, { "tts.session_from_level": "4" }]) {
      layoutCalls.settings = async () => ({
        "tts.mode": "all",
        "speech.discard_mode": "ios",
        ...row,
      });
      const { ChildLayout, ScopeSettingsMark } = await layout();
      const tree = await ChildLayout({ children: null } as never);
      expect(markSettingsOf(tree, ScopeSettingsMark)).toEqual({
        ttsMode: "all",
        discardMode: "ios",
        sessionFromLevel: undefined,
      });
    }
  });

  it("AC-31g 설정을 읽지 못하면(키 없음 · 꼴이 틀림 · DB 오류) 표지 조각에 null 을 넘겨 범위 설정 아님(지금 동작)이 되고 쪽은 그대로 그린다", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    for (const fail of [
      async () => {
        throw new Error("db");
      },
      async () => ({ "tts.mode": "loud", "speech.discard_mode": "ios" }),
      async () => ({ "tts.mode": "all" }),
    ]) {
      layoutCalls.settings = fail;
      const { ChildLayout, ScopeSettingsMark } = await layout();
      const tree = await ChildLayout({ children: null } as never);
      expect(markSettingsOf(tree, ScopeSettingsMark)).toBeNull();
    }
    // 오류 글(아이 이름 · SQL 이 실릴 수 있음)은 남기지 않고 오류 이름만
    for (const [line] of errors.mock.calls)
      expect(String(line)).not.toMatch(/db$|loud/);
    errors.mockRestore();
  });
});
