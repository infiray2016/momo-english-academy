import { describe, expect, it } from "vitest";
import {
  initialState,
  type LessonState,
  reduce,
} from "@/components/tutor/lesson-state";
import {
  deskKeyOf,
  drafted,
  NO_EDIT,
  papersOf,
  topPaper,
} from "@/components/tutor/papers";
import type { Draft } from "@/components/tutor/parts/player";
import {
  type Kept,
  keepStoreOf,
  keptOf,
  NO_UNSENT,
  restoredOf,
  type Unsent,
} from "@/components/tutor/voice/drafts";
import type { LiveGiven, LiveView, Stage } from "@/core/tutor/reading/contract";
import {
  answerOf,
  buildDesk,
  deskOf,
  keptDeskOf,
  stalledOf,
  stepOf,
  talkOf,
  viewOf,
  waitingOf,
} from "../fixtures/tutor/voice/views";

const fakeStorage = () => {
  const map = new Map<string, string>();
  let writes = 0;
  return {
    map,
    writes: () => writes,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      writes += 1;
      map.set(key, value);
    },
    removeItem: (key: string) => {
      writes += 1;
      map.delete(key);
    },
  };
};
const writing = viewOf({ desk: deskOf("m7") });
const unsentOf = (text: string, talkText = ""): Unsent => ({
  edit: drafted(NO_EDIT, deskKeyOf(writing), { text }),
  aside: [],
  talkText,
  isTalkOpen: talkText !== "",
  talkCard: null,
});
const stageOf = (id: string) => deskOf(id).stage as Stage;
/** 활동마다 고를 수 있는 것 하나. */
const PICKS = [
  ["m2", stageOf("m2").choose?.options[1] ?? ""],
  ["m4", deskOf("m4").story?.sentences[0]?.id ?? ""],
  ["m6", stageOf("m6").compare?.answerWord ?? ""],
] as const;
/** 저장했다가 새로 연 화면에서 읽는다. */
const reopened = (kept: Kept | null) => {
  const storage = fakeStorage();
  keepStoreOf(() => storage, "live-1").write(kept);
  return keepStoreOf(() => storage, "live-1").read();
};

describe("쓰던 글 되살리기", () => {
  it("쓰기 종이와 '선생님께 쓰기' 칸의 글이 같은 책상에 돌아온다", () => {
    const unsent = unsentOf("형은 버", "근데 왜");
    const kept = reopened(keptOf(writing, unsent));
    expect(kept?.deskKey?.startsWith("m7")).toBe(true);
    expect(restoredOf(writing, kept)).toEqual(unsent);
  });
  it("만들던 문장의 카드가 제자리에 돌아온다", () => {
    const view = viewOf({ desk: buildDesk() });
    const edit = drafted(NO_EDIT, deskKeyOf(view), {
      slots: [1, null, null, null],
    });
    const kept = reopened(keptOf(view, { ...NO_UNSENT, edit }));
    expect(restoredOf(view, kept).edit).toEqual(edit);
  });
  it("고르기만 한 답이 고르기 · 찾기 · 견주기 종이에 돌아온다", () => {
    for (const [id, picked] of PICKS) {
      const view = viewOf({ desk: deskOf(id) });
      const edit = drafted(NO_EDIT, deskKeyOf(view), { picked });
      const kept = reopened(keptOf(view, { ...NO_UNSENT, edit }));
      expect(restoredOf(view, kept).edit).toEqual(edit);
    }
  });
  it("그 활동의 보기에 없는 답은 쓰지 않는다", () => {
    for (const id of ["m1", "m2", "m4", "m5", "m6", "m7"]) {
      const view = viewOf({ desk: deskOf(id) });
      const kept = { ...base, deskKey: deskKeyOf(view), picked: "없는 보기" };
      expect(restoredOf(view, kept).edit).toEqual(NO_EDIT);
    }
  });
  it("서버가 이미 받은 고른 답은 되살리지 않는다", () => {
    const open = viewOf({ desk: deskOf("m2") });
    const [[, picked]] = PICKS;
    const edit = drafted(NO_EDIT, deskKeyOf(open), { picked });
    const kept = keptOf(open, { ...NO_UNSENT, edit });
    const view = viewOf({
      phase: "teacher",
      desk: deskOf("m2", { done: true }),
      pending: waitingOf(1, answerOf(picked)),
    });
    expect(restoredOf(view, kept).edit).toEqual(NO_EDIT);
  });
  it("그 활동에 맞지 않는 카드의 자리는 쓰지 않는다", () => {
    const view = viewOf({ desk: buildDesk() });
    const deskKey = deskKeyOf(view);
    for (const build of [[1], [9, null, null, null], [1, 1, null, null]]) {
      const kept = { ...base, deskKey, write: null, build };
      expect(restoredOf(view, kept).edit).toEqual(NO_EDIT);
    }
  });
  it("책상이 바뀌었으면 '선생님께 쓰기' 칸의 글만 돌아온다", () => {
    const kept = keptOf(writing, unsentOf("형은", "왜"));
    const next = viewOf({ desk: deskOf("m2") });
    expect(restoredOf(next, kept)).toMatchObject({
      edit: NO_EDIT,
      talkText: "왜",
    });
  });
  it("다른 수업이나 끝난 수업에는 돌아오지 않는다", () => {
    const kept = keptOf(writing, unsentOf("형은", "왜"));
    const other = viewOf({ lessonId: "live-2", desk: deskOf("m7") });
    expect(restoredOf(other, kept)).toEqual(NO_UNSENT);
    const closed = viewOf({ phase: "closed", desk: deskOf("m7") });
    expect(restoredOf(closed, kept)).toEqual(NO_UNSENT);
    expect(keptOf(closed, unsentOf("형은"))).toBeNull();
  });
  it("서버가 이미 받은 글은 아직 보내지 않은 글로 되살리지 않는다", () => {
    const kept = keptOf(writing, unsentOf("버스", "왜요?"));
    const given = { kind: "write", text: "버스" } as const;
    const desk = deskOf("m7", { done: true });
    const pending = waitingOf(1, given);
    const wrote = viewOf({ phase: "teacher", desk, pending });
    expect(restoredOf(wrote, kept).edit).toEqual(NO_EDIT);
    const talked = viewOf({
      phase: "stalled",
      desk: deskOf("m7"),
      pending: stalledOf(1, talkOf("왜요?")),
    });
    expect(restoredOf(talked, kept).talkText).toBe("");
    const trail = [stepOf(1, deskOf("m7"), talkOf("왜요?"))];
    const answered = viewOf({ trail, desk: deskOf("m7") });
    expect(restoredOf(answered, kept).talkText).toBe("");
  });
  it("응답 없이 닫힌 말은 고쳐 보낼 수 있게 되살린다", () => {
    const kept = keptOf(writing, unsentOf("", "왜요?"));
    const trail = [
      stepOf(1, deskOf("m7"), talkOf("왜요?"), { noReply: "failed" }),
    ];
    const view = viewOf({ trail, desk: deskOf("m7") });
    expect(restoredOf(view, kept)).toMatchObject({
      talkText: "왜요?",
      isTalkOpen: true,
    });
  });
});

describe("덮인 활동에 쓰던 글 되살리기", () => {
  const trail = [stepOf(1, deskOf("m7"), talkOf("왜요?"))];
  const covered = viewOf({
    trail,
    desk: deskOf("m5"),
    deskPutAt: 1,
    kept: [keptDeskOf({ deskId: "m7" })],
  });
  const back = viewOf({
    trail: [
      ...trail,
      stepOf(2, deskOf("m5"), { kind: "seen", words: [] }, { deskPutAt: 1 }),
    ],
    desk: deskOf("m7"),
    deskPutAt: 2,
    deskIsBack: true,
  });
  const { edit } = unsentOf("형은 버");
  const { draft } = edit;

  it("덮인 동안 새로 열어도 따로 두었다가, 돌아온 종이에 넣는다", () => {
    const kept = reopened(keptOf(covered, { ...NO_UNSENT, aside: [edit] }));
    const { edit: now, aside } = restoredOf(covered, kept);
    expect(now).toEqual(NO_EDIT);
    expect(aside).toEqual([edit]);
    // 닫혀 있는 동안 돌아온 때
    const then = restoredOf(back, kept);
    expect(then.edit).toEqual({ ...edit, key: deskKeyOf(back) });
    expect(then.aside).toEqual([]);
  });
  it("고르기만 한 답도 덮인 동안 따로 두었다가 돌아온 종이에 넣는다", () => {
    const [[, picked]] = PICKS;
    const m2 = deskOf("m2");
    const asked = [stepOf(1, m2, talkOf("왜요?"))];
    const on = {
      ...covered,
      trail: asked,
      kept: [keptDeskOf({ deskId: "m2" })],
    };
    const edit = drafted(NO_EDIT, deskKeyOf(viewOf({ desk: m2 })), { picked });
    const kept = reopened(keptOf(on, { ...NO_UNSENT, aside: [edit] }));
    expect(restoredOf(on, kept).aside).toEqual([edit]);
    const again = viewOf({
      trail: asked,
      desk: m2,
      deskPutAt: 2,
      deskIsBack: true,
    });
    expect(restoredOf(again, kept).edit.draft).toEqual({ picked });
  });
  it("덮이기 전에 저장한 것도 덮인 활동의 것으로 되살린다", () => {
    const kept = reopened(keptOf(writing, unsentOf("형은 버")));
    expect(restoredOf(covered, kept).aside).toMatchObject([{ draft }]);
    expect(restoredOf(back, kept).edit.draft).toEqual(draft);
  });
  it("새로 놓인 활동이나 내려놓은 활동에는 되살리지 않는다", () => {
    const kept = keptOf(covered, { ...NO_UNSENT, aside: [edit] });
    const anew = restoredOf({ ...back, deskIsBack: false }, kept);
    expect(anew).toEqual(NO_UNSENT);
    expect(restoredOf({ ...covered, kept: [] }, kept)).toEqual(NO_UNSENT);
  });
  it("앞 판이 저장한 값(따로 둔 것이 없음)도 읽는다", () => {
    const { aside: _, ...old } = { ...base, talk: "왜", isTalkOpen: true };
    expect(restoredOf(writing, reopened(old))).toMatchObject({
      talkText: "왜",
      aside: [],
    });
  });
});

describe("쓰기 종이에 쓰던 글이 지켜지는 세 경우", () => {
  const HALF = "형은 버";
  const m7 = deskOf("m7");
  const got = (state: LessonState, over: Partial<LiveView>) =>
    reduce(state, {
      type: "view",
      view: viewOf(over),
      since: state.heard,
      isReply: false,
    });
  const patched = (state: LessonState, patch: Partial<Draft>) =>
    reduce(state, { type: "draft", patch });
  const draftOf = ({ view, edit, aside }: LessonState) =>
    view && topPaper(papersOf(view, edit, aside))?.draft;
  const wrote = patched(got(initialState, { desk: m7 }), { text: HALF });
  const asked = { trail: [stepOf(1, m7, talkOf("왜요?"))] };
  const pending = waitingOf(1, talkOf("왜요?"));
  const waiting = got(wrote, { phase: "teacher", desk: m7, pending });

  it("선생님께 물어보고 돌아온 뒤", () => {
    expect(draftOf(waiting)?.text).toBe(HALF);
    expect(draftOf(got(waiting, { ...asked, desk: m7 }))?.text).toBe(HALF);
  });
  it("다른 활동에 덮였다가 다시 놓인 뒤", () => {
    const covered = got(waiting, {
      ...asked,
      desk: deskOf("m5"),
      deskPutAt: 1,
      kept: [keptDeskOf({ deskId: "m7" })],
    });
    expect(draftOf(covered)?.text).toBe("");
    const seen: LiveGiven = { kind: "seen", words: [] };
    const back = got(covered, {
      trail: [...asked.trail, stepOf(2, deskOf("m5"), seen, { deskPutAt: 1 })],
      desk: m7,
      deskPutAt: 2,
      deskIsBack: true,
    });
    expect(draftOf(back)?.text).toBe(HALF);
  });
  it("문장의 뜻이나 낱말의 뜻을 편 뒤. 새로 열어도 같다", () => {
    const opened = patched(patched(wrote, { opened: ["s5"] }), {
      words: ["early"],
    });
    expect(draftOf(opened)).toMatchObject({
      text: HALF,
      opened: ["s5"],
      words: ["early"],
    });
    const { view } = opened;
    const kept = view && reopened(keptOf(view, opened));
    expect(view && restoredOf(view, kept).edit.draft).toEqual({ text: HALF });
  });
});

const base: Kept = {
  lessonId: "live-1",
  deskKey: null,
  write: null,
  build: null,
  talk: "",
  isTalkOpen: false,
  aside: [],
};

describe("브라우저 저장소", () => {
  it("쓰던 것이 없으면 지우고, 앞에 쓴 것과 같으면 다시 쓰지 않는다", () => {
    const storage = fakeStorage();
    const store = keepStoreOf(() => storage, "live-1");
    store.write(keptOf(writing, unsentOf("형은")));
    store.write(keptOf(writing, unsentOf("형은")));
    expect([storage.map.size, storage.writes()]).toEqual([1, 1]);
    store.write(keptOf(writing, NO_UNSENT));
    expect(storage.map.size).toBe(0);
  });
  it("다른 수업을 열어도 앞 수업에서 쓰던 것이 남고, 지울 때는 제 것만 지운다", () => {
    const storage = fakeStorage();
    const kept = keptOf(writing, unsentOf("형은"));
    keepStoreOf(() => storage, "live-1").write(kept);
    const other = keepStoreOf(() => storage, "live-2");
    expect(other.read()).toBeNull();
    other.write({ ...base, lessonId: "live-2", talk: "왜" });
    other.write(null);
    expect(keepStoreOf(() => storage, "live-1").read()).toEqual(kept);
  });
  it("오래전에 쓴 수업의 것부터 버린다", () => {
    const storage = fakeStorage();
    const ids = Array.from({ length: 9 }, (_, i) => `live-${i + 1}`);
    for (const lessonId of ids)
      keepStoreOf(() => storage, lessonId).write({ ...base, lessonId });
    const left = ids.filter((id) => keepStoreOf(() => storage, id).read());
    expect(left).toEqual(ids.slice(1));
  });
  it("저장소를 쓸 수 없으면 조용히 건너뛰고 되살리는 것이 없다", () => {
    const blocked = keepStoreOf(() => {
      throw new Error("막힘");
    }, "live-1");
    expect(() => blocked.write(base)).not.toThrow();
    expect(blocked.read()).toBeNull();
    expect(keepStoreOf(() => null, "live-1").read()).toBeNull();
    expect(restoredOf(writing, null)).toEqual(NO_UNSENT);
  });
  it("꼴이 다른 값은 읽지 않는다", () => {
    const oddPick = JSON.stringify({ ...base, picked: 1 });
    const odd = JSON.stringify({ ...base, aside: [{ deskKey: 1 }] });
    const mine = [oddPick, odd, '{"lessonId":"live-1"}'].map(
      (value) => `[["live-1",${value}]]`,
    );
    for (const text of ["{", "1", "[1]", ...mine]) {
      const storage = fakeStorage();
      storage.map.set("momo-tutor-unsent", text);
      expect(keepStoreOf(() => storage, "live-1").read()).toBeNull();
    }
  });
});
