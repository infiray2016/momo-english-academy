import { afterEach, describe, expect, it } from "vitest";
import type { LiveChain } from "@/core/tutor/reading/chain";
import type { LiveAct, LiveView } from "@/core/tutor/reading/contract";
import { readAct } from "@/core/tutor/reading/input";
import { inBasePack, loadLiveSource } from "../fixtures/tutor/engine/base-pack";
import { loadPack } from "../fixtures/tutor/engine/seed-lesson";
import {
  at,
  type Body,
  closeAll,
  passing,
  readIn,
  type Served,
  serve,
  step,
} from "../fixtures/tutor/engine/testkit";

inBasePack();

afterEach(closeAll);

const pack = loadPack("six-story");
const parts = pack.story.sentences.length;
const base = loadLiveSource();
const lessons = { source: base, lessons: [loadLiveSource(pack), base] };
const startWith = (s: Served, lesson = "six-story") =>
  s.view(s.post("/api/start", { interestKo: null, lesson }));
const asking = (view: LiveView): LiveAct => ({
  kind: "talk",
  text: "이거 무슨 이야기예요?",
  ...at(view),
});
const lastSent = (s: Served) =>
  (s.calls.at(-1)?.body as Body | undefined)?.messages.at(-1)?.content ?? "";
/** 마지막으로 보낸 글의 '글 전체 듣기' 줄. */
const factIn = (s: Served) =>
  lastSent(s)
    .split("\n")
    .filter((l) => l.startsWith("- 글 전체 듣기:"));
const heardOf = (played: number, of = parts) => ({
  readAll: { parts: of, played },
});

describe("readFirst: '계속해요'에 앱이 글 전체를 읽어 준다", () => {
  it("오늘 글이 놓인 처음에 있고, '계속해요'를 내면 응답을 기다리는 동안에도 없어진다", async () => {
    const s = await serve(lessons);
    const open = await startWith(s);
    expect(open.readFirst).toEqual({
      afterKo: pack.json?.afterReadKo,
      // 다 듣지 못하고 멈추면 선생님이 못 들은 곳부터 읽어 준다
      cutKo: expect.stringContaining("못 들은 곳부터"),
    });
    const { now, after } = await step(s, passing(open));
    expect(now.phase).toBe("teacher");
    expect(now.readFirst).toBeUndefined();
    expect(after.desk?.id).toBe("m1");
    expect(after.readFirst).toBeUndefined();
  });

  it("먼저 물어도 남아 있고, 글 전체를 끝까지 들은 값이 오면 없어진다", async () => {
    const s = await serve(lessons);
    let view = await startWith(s);
    view = (await step(s, asking(view))).after;
    expect(view.readFirst).toBeDefined();
    view = (await step(s, { ...asking(view), ...heardOf(5) })).after;
    expect(view.readFirst).toBeDefined();
    view = (await step(s, { ...asking(view), ...heardOf(parts) })).after;
    expect(view.readFirst).toBeUndefined();
  });

  it("책상이 오늘 글이 아니면 없다", async () => {
    const s = await serve(lessons);
    const open = await startWith(s);
    const { after } = await step(s, {
      kind: "talk",
      text: "다른 거 할래요",
      ...at(open),
    });
    expect(after.desk?.id).not.toBe("m1");
    expect(after.readFirst).toBeUndefined();
  });

  it.each([
    ["물은 뒤", asking, true],
    ["'계속해요'를 낸 뒤", passing, false],
  ] as const)("되살린 수업에서도 같다: %s", async (_, act, has) => {
    const s = await serve(lessons);
    await step(s, act(await startWith(s)));
    await s.close();
    const now = await (await serve({ ...lessons, root: s.root })).state();
    expect(now.resumed).toBe(true);
    expect(now.readFirst !== undefined).toBe(has);
  });

  it.each([
    ["문제 풀래요", { played: 3, taught: 3, isSkipped: true as const }],
    ["소리 없이 낸 계속해요", null],
  ])(
    "응답을 받지 못한 '%s'는 넘긴 것이 아니라서, 듣던 곳부터 이어 들을 수 있다",
    async (_, own) => {
      const s = await serve(lessons);
      const open = await startWith(s);
      await s.plan(open, "invalid");
      const readAll = own && { parts, withKo: true as const, ...own };
      const act = { ...passing(open), ...(readAll && { readAll }) };
      const { after } = await step(s, act);
      expect(after.phase).toBe("stalled");
      expect(after.readFirst).toBeUndefined();
      expect((await s.hold("skip", after)).readFirst).toBeDefined();
    },
  );

  it("응답을 받지 못한 '문제 풀래요' 뒤에 이어 듣고 물으면, 건너뛰었다고 알리지 않는다", async () => {
    const s = await serve(lessons);
    const open = await startWith(s);
    await s.plan(open, "invalid");
    const upTo = (taught: number) => ({
      readAll: { parts, played: taught, withKo: true as const, taught },
    });
    const skip = { readAll: { ...upTo(3).readAll, isSkipped: true as const } };
    const { after } = await step(s, { ...passing(open), ...skip });
    const back = await s.hold("skip", after);
    let view = (await step(s, { ...asking(back), ...upTo(10) })).after;
    const sent = lastSent(s);
    expect(factIn(s)[0]).toContain("10문장까지 나고 멈췄다");
    expect(factIn(s)[0]).not.toContain("문제 풀래요");
    expect(sent).toContain("'계속해요'가 아직 너에게 오지 않았다");
    expect(sent).not.toContain("단추를 눌렀다");
    // 이번에 누른 '문제 풀래요'는 응답을 받으므로 건너뛴 것이다
    const act = { readAll: { ...upTo(10).readAll, isSkipped: true as const } };
    view = (await step(s, { ...passing(view), ...act })).after;
    expect(factIn(s)[0]).toContain("'문제 풀래요'를 눌렀다");
    expect(view.readFirst).toBeUndefined();
  });
});

describe("readAll: 어디까지 들었는지를 사실에 적는다", () => {
  it.each([
    [parts, `처음부터 끝까지 들려주었다(${parts}문장). 알아들었는지는`],
    [5, `${parts}문장 가운데 5문장까지 나고 멈췄다.`],
    [0, "한 문장도 끝까지 나지 않았다."],
  ])("%i문장", async (played, said) => {
    const s = await serve(lessons);
    const open = await startWith(s);
    await step(s, { ...passing(open), ...heardOf(played) });
    expect(factIn(s)).toHaveLength(1);
    expect(factIn(s)[0]).toContain(said);
  });

  it("같은 값이 다시 실려 와도 한 번만 적고, 더 들었으면 다시 적는다", async () => {
    const s = await serve(lessons);
    let view = await startWith(s);
    const facts: number[] = [];
    for (const played of [3, 3, 7, 7]) {
      view = (await step(s, { ...asking(view), ...heardOf(played) })).after;
      facts.push(factIn(s).length);
    }
    expect(facts).toEqual([1, 0, 1, 0]);
  });

  it("응답을 받지 못한 차례의 값은 선생님이 모르므로 다음 차례에 적는다", async () => {
    const s = await serve(lessons);
    const open = await startWith(s);
    await s.plan(open, "invalid");
    const act = { ...passing(open), ...heardOf(parts) };
    const skipped = await s.hold("skip", (await step(s, act)).after);
    await step(s, passing(skipped));
    expect(factIn(s)).toHaveLength(1);
  });

  it.each([
    ["정수가 아님", { parts, played: 1.5 }],
    ["음수", { parts, played: -1 }],
    ["들은 것이 더 많음", { parts, played: parts + 1 }],
    ["문장 수가 다름", { parts: parts - 1, played: parts - 1 }],
    ["글", "다 들음"],
    ["null", null],
  ])("어긋난 값이면 입력은 받고 이 칸만 버린다: %s", async (_, readAll) => {
    const s = await serve(lessons);
    const open = await startWith(s);
    const act = { ...asking(open), readAll } as unknown as LiveAct;
    const { after } = await step(s, act);
    expect(after.turn).toBe(1);
    expect(after.readFirst).toBeDefined();
    expect(factIn(s)).toEqual([]);
    const chain: LiveChain = JSON.parse(readIn(s, after, "chains/lesson.json"));
    expect(chain.steps[0]?.input).toMatchObject({ isReadAllBroken: true });
    expect(chain.steps[0]?.input.readAll).toBeUndefined();
  });

  it("없으면 아무 칸도 더하지 않는다", async () => {
    const s = await serve(lessons);
    const open = await startWith(s);
    expect(readAct(passing(open))).toEqual(passing(open));
    await step(s, passing(open));
    expect(factIn(s)).toEqual([]);
  });
});
