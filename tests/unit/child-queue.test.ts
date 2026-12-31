// 한 기기를 아이 둘이 쓸 때의 기기 저장소(여러 자녀 spec 설계 2 · 4, FR-6 · AC-K6, 13절 C356): 남은 답과 쓰던 입력에 아이 id 를 붙여 형제의 것을
// 보내지도 지우지도 않고, 화면이 그려진 아이와 기기 표지가 다르면 홈을 새로 연다. 한 기기가 두 집을 오갈 수 있어 아이가 한 명인 집도 같다(C366).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ATTEMPT_QUEUE_KEY,
  createAttemptQueue,
  type QueuedAttempt,
} from "@/lib/attempt-queue";
import {
  CHILD_MARK_KEY,
  openHomeAfresh,
  watchChildMark,
  writeChildMark,
} from "@/lib/child-mark";
import {
  createSessionInputStore,
  SESSION_INPUT_KEY,
} from "@/lib/session-input";

const FIRST = { id: "11111111-1111-4111-8111-111111111111", several: true };
const SECOND = { id: "22222222-2222-4222-8222-222222222222", several: true };
const ONLY = { ...FIRST, several: false };

function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (k) => map.get(k) ?? null,
    key: (i) => [...map.keys()][i] ?? null,
    removeItem: (k) => void map.delete(k),
    setItem: (k, v) => void map.set(k, v),
  };
}
const attempt = (id: string, sessionId = "s-1"): QueuedAttempt => ({
  clientAttemptId: id,
  sessionId,
  activityNo: 1,
  input: { v: 1, kind: "preview", step: "final" },
});
const offline = async () => {
  throw new TypeError("Load failed");
};
const stored = (storage: Storage) =>
  (
    JSON.parse(storage.getItem(ATTEMPT_QUEUE_KEY) ?? '{"items":[]}') as {
      items: { clientAttemptId: string; child?: string }[];
    }
  ).items.map(({ clientAttemptId, child }) => [clientAttemptId, child]);

describe("남은 답의 아이 표시", () => {
  it("첫째가 끊긴 채 낸 답은 둘째가 쓰는 동안 보내지도 지우지도 않고, 첫째로 돌아오면 보낸다. 표시는 서버로 보내지 않는다", async () => {
    const storage = memoryStorage();
    const mine = createAttemptQueue({ storage, child: FIRST, send: offline });
    await mine.add(attempt("a-1"));
    expect(stored(storage)).toEqual([["a-1", FIRST.id]]);

    const sent: QueuedAttempt[][] = [];
    const send = async (batch: QueuedAttempt[]) => {
      sent.push(batch);
      return { accepted: batch.map((a) => a.clientAttemptId), rejected: [] };
    };
    const theirs = createAttemptQueue({ storage, child: SECOND, send });
    await theirs.add(attempt("b-1", "s-2"));
    expect(sent).toEqual([[attempt("b-1", "s-2")]]);
    expect(stored(storage)).toEqual([["a-1", FIRST.id]]);

    await createAttemptQueue({ storage, child: FIRST, send }).flush();
    expect(sent[1]).toEqual([attempt("a-1")]);
    expect(stored(storage)).toEqual([]);
  });

  it("표시가 없는 옛 답은 보내 보고, 서버가 지금 아이의 것이 아니라고 하면 남긴다", async () => {
    const storage = memoryStorage();
    await createAttemptQueue({ storage, send: offline }).add(attempt("old-1"));
    await createAttemptQueue({ storage, send: offline }).add(attempt("old-2"));
    expect(stored(storage)).toEqual([
      ["old-1", undefined],
      ["old-2", undefined],
    ]);
    const send = vi.fn(async () => ({
      accepted: ["old-1"],
      rejected: [],
      notMine: ["old-2"],
    }));
    await createAttemptQueue({ storage, child: SECOND, send }).flush();
    expect(send).toHaveBeenCalledTimes(1);
    expect(stored(storage)).toEqual([["old-2", undefined]]);
  });

  it("아이가 한 명이어도 표시를 붙이고, 자기 것과 표시가 없는 옛것만 보낸다. 표시에는 아이 id 만 있다", async () => {
    const storage = memoryStorage();
    await createAttemptQueue({ storage, child: SECOND, send: offline }).add(
      attempt("b-1", "s-2"),
    );
    await createAttemptQueue({ storage, send: offline }).add(attempt("old"));
    await createAttemptQueue({ storage, child: ONLY, send: offline }).add(
      attempt("a-1"),
    );
    expect(JSON.parse(storage.getItem(ATTEMPT_QUEUE_KEY) ?? "")).toEqual({
      items: [
        { ...attempt("b-1", "s-2"), child: SECOND.id },
        attempt("old"),
        { ...attempt("a-1"), child: ONLY.id },
      ],
    });
    const sent: string[] = [];
    await createAttemptQueue({
      storage,
      child: ONLY,
      send: async (batch) => {
        const accepted = batch.map((a) => a.clientAttemptId);
        sent.push(...accepted);
        return { accepted, rejected: [] };
      },
    }).flush();
    expect(sent).toEqual(["old", "a-1"]);
    expect(stored(storage)).toEqual([["b-1", SECOND.id]]);
  });

  it("지금 아이를 모르면 표시가 있는 답은 보내지 않는다", async () => {
    const storage = memoryStorage();
    await createAttemptQueue({ storage, child: ONLY, send: offline }).add(
      attempt("a-1"),
    );
    const send = vi.fn();
    await createAttemptQueue({ storage, send }).flush();
    expect(send).not.toHaveBeenCalled();
    expect(stored(storage)).toEqual([["a-1", ONLY.id]]);
  });

  it("서버가 이 집에서 수업을 찾지 못한 답: 표시가 없는 옛것은 남기고 되풀이해 보내지 않으며, 자기 표시가 있는 것은 지운다", async () => {
    const storage = memoryStorage();
    await createAttemptQueue({ storage, send: offline }).add(attempt("old"));
    const sent: string[][] = [];
    const send = async (batch: QueuedAttempt[]) => {
      const ids = batch.map((a) => a.clientAttemptId);
      sent.push(ids);
      return { accepted: ids, rejected: [], unknown: ids };
    };
    const queue = createAttemptQueue({ storage, child: ONLY, send });
    await queue.add(attempt("a-1"));
    await queue.add(attempt("a-2"));
    expect(sent).toEqual([["old", "a-1"], ["a-2"]]);
    expect(stored(storage)).toEqual([["old", undefined]]);
    // 다음에 여는 화면이 다시 보내 본다
    await createAttemptQueue({ storage, child: SECOND, send }).flush();
    expect(sent.at(-1)).toEqual(["old"]);
  });
});

describe("쓰던 입력의 아이 표시", () => {
  it("둘째가 수업을 열어도 첫째가 쓰던 글은 남고, 자기 것 가운데 끝난 세션의 줄만 지운다", () => {
    const storage = memoryStorage();
    createSessionInputStore(storage, FIRST).write("s-1", 3, { text: "I am" });
    const theirs = createSessionInputStore(storage, SECOND);
    theirs.write("s-2", 1, { tries: [1] });
    theirs.write("s-3", 1, { tries: [2] });
    theirs.prune(["s-3"]);
    const back = createSessionInputStore(storage, FIRST);
    expect(back.read("s-1", 3)).toEqual({ text: "I am" });
    expect(back.read("s-2", 1)).toBeUndefined();
    expect(back.read("s-3", 1)).toEqual({ tries: [2] });
    back.prune([]);
    expect(createSessionInputStore(storage).read("s-1", 3)).toBeUndefined();
  });

  it("아이가 한 명인 집이 수업을 열어도 다른 아이의 줄은 남고, 자기 줄은 지금처럼 지운다", () => {
    const storage = memoryStorage();
    createSessionInputStore(storage, SECOND).write("s-2", 3, { text: "I am" });
    const only = createSessionInputStore(storage, ONLY);
    only.write("s-1", 1, { tries: [1] });
    only.prune([]);
    expect(JSON.parse(storage.getItem(SESSION_INPUT_KEY) ?? "")).toEqual({
      "s-2": { child: SECOND.id, "3": { text: "I am" } },
    });
  });

  it("표시가 없는 옛 줄은 누구 것인지 몰라 남기고, 그 수업에서 다시 쓰면 표시가 붙는다", () => {
    const storage = memoryStorage();
    createSessionInputStore(storage).write("old", 1, { tries: [1] });
    createSessionInputStore(storage, SECOND).prune([]);
    const only = createSessionInputStore(storage, ONLY);
    only.prune([]);
    expect(only.read("old", 1)).toEqual({ tries: [1] });
    only.write("old", 1, { tries: [2] });
    only.prune([]);
    expect(storage.getItem(SESSION_INPUT_KEY)).toBe("{}");
  });

  it("활동을 모두 지우면 표시만 남기지 않는다", () => {
    const storage = memoryStorage();
    const store = createSessionInputStore(storage, FIRST);
    store.write("s-1", 1, { tries: [1] });
    store.write("s-1", 2, { tries: [2] });
    store.clear("s-1", 1);
    expect(store.read("s-1", 2)).toEqual({ tries: [2] });
    store.clear("s-1", 2);
    expect(storage.getItem(SESSION_INPUT_KEY)).toBe("{}");
  });
});

describe("기기 표지와 낡은 창", () => {
  let storage: Storage;
  let win: EventTarget & { localStorage: Storage };
  let doc: EventTarget & { visibilityState: string };
  const replace = vi.fn();
  beforeEach(() => {
    storage = memoryStorage();
    win = Object.assign(new EventTarget(), {
      localStorage: storage,
      location: { replace },
    });
    doc = Object.assign(new EventTarget(), { visibilityState: "visible" });
    vi.stubGlobal("window", win);
    vi.stubGlobal("document", doc);
    replace.mockReset();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("표지에는 아이 id 만 있다. 아이가 한 명이면 적지 않는다", () => {
    watchChildMark(ONLY)();
    expect(storage.length).toBe(0);
    watchChildMark(FIRST)();
    expect(storage.getItem(CHILD_MARK_KEY)).toBe(FIRST.id);
    expect(storage.length).toBe(1);
    expect(replace).not.toHaveBeenCalled();
  });

  it.each([
    ["다른 창에서 바꿈", () => win.dispatchEvent(new Event("storage"))],
    ["'뒤로'로 되살아남", () => win.dispatchEvent(new Event("pageshow"))],
    ["창으로 돌아옴", () => win.dispatchEvent(new Event("focus"))],
    ["앱으로 돌아옴", () => doc.dispatchEvent(new Event("visibilitychange"))],
  ])(
    "%s: 표지가 다른 아이면 홈을 한 번만 새로 열고 표지를 지운다",
    (_, fire) => {
      const stop = watchChildMark(FIRST);
      fire();
      expect(replace).not.toHaveBeenCalled();
      writeChildMark(SECOND.id);
      fire();
      fire();
      expect(replace.mock.calls).toEqual([["/"]]);
      expect(storage.getItem(CHILD_MARK_KEY)).toBeNull();
      stop();
      writeChildMark(SECOND.id);
      fire();
      expect(replace).toHaveBeenCalledTimes(1);
    },
  );

  it("아이가 한 명일 때 그려진 창도, 그 뒤에 더한 둘째를 고르면 홈을 새로 연다", () => {
    watchChildMark(ONLY);
    writeChildMark(SECOND.id);
    win.dispatchEvent(new Event("storage"));
    expect(replace).toHaveBeenCalledTimes(1);
  });

  it("표지만 낡은 때(다른 길로 바뀜)는 홈을 한 번 새로 열고 나면 맞는다", () => {
    writeChildMark(FIRST.id);
    watchChildMark(SECOND);
    expect(replace).toHaveBeenCalledTimes(1);
    watchChildMark(SECOND);
    expect(storage.getItem(CHILD_MARK_KEY)).toBe(SECOND.id);
    expect(replace).toHaveBeenCalledTimes(1);
  });

  it("기기 저장소를 쓸 수 없어도 던지지 않고, 홈은 새로 열 수 있다", () => {
    Object.defineProperty(win, "localStorage", {
      get: () => {
        throw new DOMException("막힘", "SecurityError");
      },
    });
    watchChildMark(FIRST);
    win.dispatchEvent(new Event("storage"));
    expect(replace).not.toHaveBeenCalled();
    openHomeAfresh();
    expect(replace).toHaveBeenCalledTimes(1);
  });
});

describe("아이 id 가 없는 요청은 화면이 그려진 아이의 id 를 함께 보낸다", () => {
  it.each([
    "src/app/(child)/[area]/lessons/use-lesson-start.ts",
    "src/app/(child)/session/[id]/session-frame.tsx",
  ])("%s 의 saveAttempts 는 대기열이 표시로 붙인 그 아이의 id 다", (file) => {
    const source = readFileSync(
      join(import.meta.dirname, "../..", file),
      "utf8",
    );
    expect(source.match(/(?<!\w)saveAttempts\([^)]*\)/g)).toEqual([
      "saveAttempts(batch, child?.id)",
    ]);
  });

  // 부르는 자리마다 마지막 인자가 화면의 아이 id 인지 글로 본다(빠지면 낡은 창에서 둘째에게 적용된다)
  it.each([
    ["src/app/(child)/[area]/lessons/use-lesson-start.ts", "startLesson", 1],
    [
      "src/app/(child)/[area]/placement/placement-flow.tsx",
      "startPlacement",
      1,
    ],
    [
      "src/app/(child)/[area]/placement/placement-flow.tsx",
      "reportPlacementMic",
      2,
    ],
    ["src/app/(child)/session/[id]/session-frame.tsx", "reportSessionMic", 1],
    ["src/components/teacher/teacher-choice.tsx", "chooseTeacher", 1],
    ["src/components/conversation/talk-frame.tsx", "markTalkNotice", 4],
    ["src/components/conversation/talk-frame.tsx", "reportSessionMic", 2],
  ])("%s 의 %s", (file, action, calls) => {
    const source = readFileSync(
      join(import.meta.dirname, "../..", file),
      "utf8",
    );
    const found = [
      ...source.matchAll(
        new RegExp(`(?<!\\w)${action}\\([^;]*?\\)(?=\\.catch|;)`, "g"),
      ),
    ];
    expect(found).toHaveLength(calls);
    for (const [call] of found)
      expect(call).toMatch(/screenChild\?\.id,?\s*\)$/);
  });
});
