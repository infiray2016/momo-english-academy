// 앱이 뜻까지 들려준 글 전체 듣기(13절 C351): 선생님에게 알리는 줄과, 들려준 문장의 문제를 맞힌 것의 셈.
import { afterEach, describe, expect, it, vi } from "vitest";
import { isTaught } from "@/components/tutor/recap-parts";
import type { LiveChain } from "@/core/tutor/reading/chain";
import type {
  LiveAct,
  LiveRecapItem,
  LiveView,
} from "@/core/tutor/reading/contract";
import { inBasePack, loadLiveSource } from "../fixtures/tutor/engine/base-pack";
import { liveWireOf } from "../fixtures/tutor/engine/fake-teacher";
import { fakeStage } from "../fixtures/tutor/engine/fake-wire";
import { loadPack } from "../fixtures/tutor/engine/seed-lesson";
import {
  type Answer,
  at,
  type Body,
  closeAll,
  fitting,
  passing,
  practising,
  readIn,
  type Served,
  serve,
  step,
} from "../fixtures/tutor/engine/testkit";

inBasePack();

// 끝 화면의 가름만 쓴다. 그림은 화면을 묶을 때 생겨 여기에는 없다
vi.mock("virtual:images", () => ({ words: {}, portraits: {}, faces: {} }));
afterEach(closeAll);

const pack = loadPack("six-story");
const main = pack.story.sentences.length;
const base = loadLiveSource();
const lessons = { source: base, lessons: [loadLiveSource(pack), base] };
type Reply = Parameters<typeof liveWireOf>[0];
const { checks = [], notes = [], newStories = [] } = pack.json ?? {};
const NOTE = notes[0]?.id ?? "";
const NEW = newStories[0];
const newParts = NEW?.story.sentences.length ?? 0;
const noOf = (id: string) => Number(id.slice(1));
/** 답이 든 문장이 하나인 오늘 글의 문항: 앞쪽의 것과 뒤쪽의 것. */
const [EARLY, LATE] = checks
  .filter((c) => c.answerLines.length === 1)
  .sort((a, b) => noOf(a.answerLines[0] ?? "") - noOf(b.answerLines[0] ?? ""))
  .filter((_, i, all) => i === 0 || i === all.length - 1);
if (!EARLY || !LATE || !NEW) throw new Error("시험할 문항이 없다");
/** 앞쪽 문항의 답 문장만 지난 데까지. */
const PART = noOf(EARLY.answerLines[0] ?? "");
expect(noOf(LATE.answerLines[0] ?? "")).toBeGreaterThan(PART);

async function open(replies: Reply[], lesson = "six-story") {
  const answer: Answer = ({ step: no }) => liveWireOf(replies[no - 1] ?? {});
  const s = await serve(lessons, { answer });
  const view = await s.view(s.post("/api/start", { interestKo: null, lesson }));
  return { s, view };
}
const asking = (view: LiveView): LiveAct => ({
  kind: "talk",
  text: "이거 무슨 이야기예요?",
  ...at(view),
});
const heard = (played: number, parts = main) => ({
  readAll: { parts, played, withKo: true as const },
});
const onlyEn = (played: number, parts = main) => ({
  readAll: { parts, played },
});
const chainOf = (s: Served, view: LiveView): LiveChain =>
  JSON.parse(readIn(s, view, "chains/lesson.json"));
const factsIn = (s: Served, view: LiveView) =>
  chainOf(s, view).steps.at(-1)?.factsKo ?? "";
const lineIn = (s: Served, view: LiveView) =>
  factsIn(s, view)
    .split("\n")
    .filter((l) => l.startsWith("- 글 전체 듣기:"));
const itemOf = (view: LiveView, id: string): LiveRecapItem => {
  const item = view.recap?.items.findLast((i) => i.deskId === id);
  if (!item) throw new Error(`끝 종이에 ${id} 가 없다`);
  return item;
};
function wrongOn(view: LiveView): LiveAct {
  const stage = view.desk?.stage;
  if (!stage || stage.kind === "write") throw new Error("문제가 아니다");
  const { choose, find } = stage;
  return fitting(
    view,
    choose
      ? choose.options.find((o) => o !== choose.answer)
      : view.desk?.story?.sentences.find((x) => x.id !== find?.answerId)?.id,
  );
}

describe("'글 전체 듣기' 줄", () => {
  it.each([
    [
      main,
      `앱이 오늘 글을 처음부터 끝까지, 문장마다 영어와 뜻으로 들려주었다(${main}문장). 알아들었는지는 앱이 모른다.`,
    ],
    [
      6,
      `앱이 오늘 글을 문장마다 영어와 뜻으로 들려주다가 ${main}문장 가운데 6문장까지 나고 멈췄다. 뜻을 아직 듣지 않은 첫 문장은 s7 이다.`,
    ],
    [
      0,
      "앱이 오늘 글을 처음부터 이어서 들려주려 했지만 한 문장도 끝까지 나지 않았다. 뜻을 아직 듣지 않은 첫 문장은 s1 이다.",
    ],
  ])("오늘 글 %i문장", async (played, said) => {
    const { s, view } = await open([]);
    const { after } = await step(s, { ...passing(view), ...heard(played) });
    expect(lineIn(s, after)).toEqual([`- 글 전체 듣기: ${said}`]);
  });

  const REST = "아이가 남은 문장을 듣지 않고 '문제 풀래요'를 눌렀다.";
  it.each([
    [
      { played: main, taught: main },
      `앱이 오늘 글을 처음부터 끝까지, 문장마다 영어와 뜻과 설명으로 들려주었다(${main}문장). 알아들었는지는 앱이 모른다.`,
    ],
    [
      { played: 6, taught: 6, isSkipped: true as const },
      `앱이 오늘 글을 문장마다 영어와 뜻과 설명으로 들려주다가 ${main}문장 가운데 6문장까지 나고 멈췄다. 설명을 아직 듣지 않은 첫 문장은 s7 이다. ${REST}`,
    ],
    [
      { played: main, taught: 2 },
      `앱이 오늘 글을 문장마다 영어와 뜻과 설명으로 들려주다가 ${main}문장 가운데 2문장까지 나고 멈췄다. 설명을 아직 듣지 않은 첫 문장은 s3 이다. 영어와 뜻만은 끝까지 들었다.`,
    ],
    [
      { played: main, taught: 0 },
      `앱이 오늘 글을 처음부터 끝까지, 문장마다 영어와 뜻으로 들려주었다(${main}문장). 설명은 아직 하지 않았다.`,
    ],
    [
      { played: 0, taught: 0, isSkipped: true as const },
      `앱이 오늘 글을 처음부터 이어서 들려주려 했지만 한 문장도 끝까지 나지 않았다. 설명을 아직 듣지 않은 첫 문장은 s1 이다. ${REST}`,
    ],
  ])("설명까지 들은 문장과 뜻만 들은 문장을 가른다: %o", async (own, said) => {
    const { s, view } = await open([]);
    const readAll = { parts: main, withKo: true as const, ...own };
    const { after } = await step(s, { ...passing(view), readAll });
    expect(lineIn(s, after)).toEqual([`- 글 전체 듣기: ${said}`]);
    const name = "isSkipped" in own ? "문제 풀래요" : "계속해요";
    expect(readIn(s, after, "chains/lesson.json")).toContain(
      `'${name}' 단추를 눌러`,
    );
    // 선생님이 받는 글에도 누른 단추의 이름이 하나뿐이다
    const sent = (s.calls.at(-1)?.body as Body | undefined)?.messages.at(-1);
    expect(sent?.content).toContain(`'${name}' 단추를 눌렀다`);
    const other = name === "계속해요" ? "문제 풀래요" : "계속해요";
    expect(sent?.content).not.toContain(`'${other}' 단추를 눌렀다`);
  });

  it("같은 데까지 듣고 물은 뒤에 '문제 풀래요'를 누르면 그것을 다시 알린다", async () => {
    const { s, view } = await open([]);
    const readAll = {
      parts: main,
      played: 3,
      withKo: true as const,
      taught: 3,
    };
    let now = (await step(s, { ...asking(view), readAll })).after;
    expect(lineIn(s, now)).toHaveLength(1);
    now = (await step(s, { ...asking(now), readAll })).after;
    expect(lineIn(s, now)).toEqual([]);
    const act = {
      ...passing(now),
      readAll: { ...readAll, isSkipped: true as const },
    };
    now = (await step(s, act)).after;
    expect(lineIn(s, now)[0]).toContain(REST);
  });

  it("새 글은 새 글이라고 적고, 오늘 글의 값과 따로 본다", async () => {
    const { s, view } = await open([{ done: true }]);
    const act = { ...passing(view), ...heard(main) };
    let now = (await step(s, act)).after;
    now = (await step(s, practising(now, "new"))).after;
    now = (await step(s, { ...asking(now), ...heard(2, newParts) })).after;
    expect(lineIn(s, now)).toEqual([
      `- 글 전체 듣기: 앱이 새 글(n1)을 문장마다 영어와 뜻으로 들려주다가 ${newParts}문장 가운데 2문장까지 나고 멈췄다. 뜻을 아직 듣지 않은 첫 문장은 s3 이다.`,
    ]);
    now = (await step(s, { ...asking(now), ...heard(2, newParts) })).after;
    expect(lineIn(s, now)).toEqual([]);
    now = (await step(s, { ...passing(now), ...heard(newParts, newParts) }))
      .after;
    expect(lineIn(s, now)[0]).toContain(
      `앱이 새 글(n1)을 처음부터 끝까지, 문장마다 영어와 뜻으로 들려주었다(${newParts}문장).`,
    );
  });

  it("영어만 들려주던 기록의 줄은 그대로이고, 그 뒤에 뜻까지 들으면 다시 알린다", async () => {
    const { s, view } = await open([]);
    let now = (await step(s, { ...asking(view), ...onlyEn(6) })).after;
    expect(lineIn(s, now)).toEqual([
      `- 글 전체 듣기: 앱이 오늘 글을 처음부터 이어서 들려주다가 ${main}문장 가운데 6문장까지 나고 멈췄다.`,
    ]);
    now = (await step(s, { ...asking(now), ...heard(6) })).after;
    expect(lineIn(s, now)[0]).toContain("영어와 뜻으로");
  });
});

/** 들은 뒤에 문항을 놓아 맞히고 끝낸다. */
async function answerAfter(id: string, more: Partial<LiveAct>) {
  const { s, view } = await open([{ useMaterial: id, isCheck: true }]);
  const on = (await step(s, { ...passing(view), ...more } as LiveAct)).after;
  expect(on.desk?.id).toBe(id);
  const { after } = await step(s, fitting(on));
  const facts = factsIn(s, after);
  return { ended: await s.end(after), facts };
}

describe("뜻을 들려준 문장의 문제를 맞힌 것", () => {
  it("끝까지 들은 뒤에 맞힌 확인 문제는 배우고 나서 맞힌 것이다", async () => {
    const { ended, facts } = await answerAfter(LATE.id, heard(main));
    const item = itemOf(ended, LATE.id);
    expect(item).toMatchObject({
      outcome: "aided",
      answerShown: false,
      priorHelp: true,
      helps: [{ turn: 1, deskId: "m1", kind: "told", answerShown: true }],
    });
    expect(isTaught(item)).toBe(true);
    expect(ended.recap?.totals).toMatchObject({ unaided: 0, aided: 1 });
    expect(ended.recap?.base?.check).toMatchObject({ unaided: 0, aided: 1 });
    // 짚어 준 낱말에는 들지 않는다
    expect(ended.recap?.explained).toEqual([]);
    // 선생님에게는 답이 '도움 뒤 맞힘'인 것만 알리고, 네가 말했다고 적지 않는다
    expect(facts).toMatch(/방금 아이의 답: 도움 뒤 맞힘/);
    expect(facts).not.toMatch(/네가 이 문장|네 말에 이미|답이 보인/);
  });

  it("문항마다, 선생님이 같은 차례에 글을 다 읽어 준 것과 결과가 같다", async () => {
    const lines = pack.story.sentences.map(({ en, ko }) => ({
      talkKo: "",
      en,
      meaningKo: ko,
    }));
    const outcomeOf = async (id: string, isByApp: boolean) => {
      const read = isByApp ? {} : { lines };
      const { s, view } = await open([read, { useMaterial: id }]);
      const act = { ...asking(view), ...(isByApp ? heard(main) : {}) };
      let now = (await step(s, act)).after;
      now = (await step(s, passing(now))).after;
      now = (await step(s, fitting(now))).after;
      const { outcome, helps } = itemOf(await s.end(now), id);
      return { id, outcome, helps };
    };
    for (const { id, answerLines } of checks) {
      const own = await outcomeOf(id, true);
      expect(own).toEqual(await outcomeOf(id, false));
      // 글 전체를 묻는 문항은 읽어 준 것만으로는 답이 드러나지 않는다
      expect(own.outcome).toBe(answerLines.length > 0 ? "aided" : "unaided");
    }
  }, 30_000);

  it("도중에 멈췄으면 들은 문장의 문제만 그렇다", async () => {
    const early = await answerAfter(EARLY.id, heard(PART));
    expect(itemOf(early.ended, EARLY.id).outcome).toBe("aided");
    // 답 문장의 뜻이 끝까지 나지 않았다
    const cut = await answerAfter(EARLY.id, heard(PART - 1));
    expect(itemOf(cut.ended, EARLY.id)).toMatchObject({
      outcome: "unaided",
      helps: [],
    });
    const late = await answerAfter(LATE.id, heard(PART));
    expect(itemOf(late.ended, LATE.id)).toMatchObject({
      outcome: "unaided",
      helps: [],
    });
  });

  it("오늘 글을 다 들었어도, 새 글에서 들은 문장은 새 글의 것으로 센다", async () => {
    const { s, view } = await open([{ done: true }]);
    const act = { ...passing(view), ...heard(main) };
    let now = (await step(s, act)).after;
    now = (await step(s, practising(now, "new"))).after;
    now = (await step(s, { ...passing(now), ...heard(newParts, newParts) }))
      .after;
    const id = now.desk?.id ?? "";
    expect(id).not.toBe("n1");
    now = (await step(s, fitting(now))).after;
    const { helps } = itemOf(await s.end(now), id);
    expect(helps).toContainEqual(
      expect.objectContaining({ deskId: "n1", kind: "told" }),
    );
  });

  it("뜻 없이 영어만 들은 지난 기록은 세지 않는다", async () => {
    const { ended } = await answerAfter(LATE.id, onlyEn(main));
    const item = itemOf(ended, LATE.id);
    expect(item).toMatchObject({ outcome: "unaided", helps: [] });
  });

  it("앞 입력보다 새로 들은 문장만 그 차례의 것이다", async () => {
    const { s, view } = await open([{}, {}, {}, { useMaterial: EARLY.id }]);
    let now = view;
    for (const played of [PART, main, main]) {
      const act = { ...asking(now), ...heard(played) };
      now = (await step(s, act)).after;
    }
    now = (await step(s, { ...passing(now), ...heard(main) })).after;
    now = (await step(s, fitting(now))).after;
    const { helps } = itemOf(await s.end(now), EARLY.id);
    expect(helps?.map((h) => h.turn)).toEqual([1]);
  });

  it("같은 차례에 선생님도 말했으면 도움은 하나로 적는다", async () => {
    const line = pack.story.sentences.find(
      (x) => x.id === EARLY.answerLines[0],
    );
    const { s, view } = await open([
      {
        lines: [{ talkKo: "", en: line?.en ?? "", meaningKo: line?.ko ?? "" }],
      },
      { useMaterial: EARLY.id },
    ]);
    let now = (await step(s, { ...asking(view), ...heard(main) })).after;
    now = (await step(s, passing(now))).after;
    now = (await step(s, fitting(now))).after;
    expect(itemOf(await s.end(now), EARLY.id).helps).toEqual([
      { turn: 1, deskId: "m1", kind: "told", answerShown: true },
    ]);
  });

  it("막힌 문제를 두고 글을 다시 놓은 동안 들은 뒤, 돌아온 문제를 맞힌 것도 도움이다", async () => {
    const { s, view } = await open([
      { useMaterial: LATE.id, isCheck: true },
      {},
      { useMaterial: NOTE },
      { useMaterial: "m1", kept: { decision: "later", whyKo: "글을 먼저" } },
    ]);
    let now = (await step(s, passing(view))).after;
    now = (await step(s, wrongOn(now))).after;
    now = (await step(s, asking(now))).after;
    expect(now.desk?.id).toBe(NOTE);
    now = (await step(s, asking(now))).after;
    expect(now.desk?.id).toBe("m1");
    now = (await step(s, { ...passing(now), ...heard(main) })).after;
    expect(now.desk?.id).toBe(LATE.id);
    now = (await step(s, fitting(now))).after;
    const item = itemOf(await s.end(now), LATE.id);
    expect(item.outcome).toBe("aided");
    expect(item.helps).toContainEqual({
      turn: 5,
      deskId: "m1",
      kind: "told",
      answerShown: true,
    });
    // 그 문제에서 이미 틀렸으므로 배운 것만으로 맞힌 것은 아니다
    expect(isTaught(item)).toBe(false);
  });

  it("만든 활동의 도움을 적는 줄에 선생님이 말한 것처럼 나오지 않는다", async () => {
    const line = EARLY.answerLines[0] ?? "";
    const { s, view } = await open([
      {
        stage: fakeStage("choose", {
          stemEn: "What day was it?",
          stemKo: "",
          options: ["Sunday", "Monday"],
          answer: "Sunday",
        }),
        category: "comprehension",
        answerSentenceId: line,
      },
    ]);
    const act = { ...passing(view), ...heard(main) };
    const on = (await step(s, act)).after;
    expect(on.desk?.isMade).toBe(true);
    const { after } = await step(s, asking(on));
    expect(factsIn(s, after)).toContain("- 만든 활동의 도움:");
    expect(factsIn(s, after)).toContain("앱이 센 도움은 없다");
  });
});

describe("새 글의 문제", () => {
  const [item] = NEW.items.filter((i) => i.answerLines.length > 0);
  const first = Math.min(...(item?.answerLines ?? []).map(noOf));
  async function onNew(more: Partial<LiveAct>) {
    const { s, view } = await open([
      { done: true },
      { useMaterial: NEW?.id ?? "" },
      { useMaterial: item?.id ?? "" },
    ]);
    let now = (await step(s, passing(view))).after;
    now = (await step(s, practising(now, "new"))).after;
    now = (await step(s, { ...passing(now), ...more } as LiveAct)).after;
    expect(now.desk?.id).toBe(item?.id);
    now = (await step(s, fitting(now))).after;
    return itemOf(await s.end(now), item?.id ?? "");
  }

  it("끝까지 들은 뒤에 맞히면 배우고 나서 맞힌 것이다", async () => {
    const own = await onNew(heard(newParts, newParts));
    expect(own.outcome).toBe("aided");
    expect(own.helps).toEqual([
      { turn: 3, deskId: "n1", kind: "told", answerShown: true },
    ]);
    expect(isTaught(own)).toBe(true);
  });

  it.each([
    ["답이 든 문장을 듣지 않음", heard(first - 1, newParts)],
    ["영어만 들음", onlyEn(newParts, newParts)],
    ["듣지 않음", {}],
  ])("%s: 지금 셈 그대로다", async (_, more) => {
    expect(await onNew(more)).toMatchObject({ outcome: "unaided", helps: [] });
  });
});
