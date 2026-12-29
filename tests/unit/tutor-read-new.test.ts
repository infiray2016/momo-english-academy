// 새 글에서도 똑같이 뜻까지 들려주는 전체 읽기(13절 C351): 언제 읽을지(readFirst)와, 어느 글의 값인지.
import { afterEach, describe, expect, it } from "vitest";
import type { LiveChain } from "@/core/tutor/reading/chain";
import type { LiveAct, LiveView } from "@/core/tutor/reading/contract";
import { readFirstOf } from "@/core/tutor/reading/heard";
import { inPack } from "@/core/tutor/reading/pack";
import { inBasePack, loadLiveSource } from "../fixtures/tutor/engine/base-pack";
import { liveWireOf } from "../fixtures/tutor/engine/fake-teacher";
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

afterEach(closeAll);

const pack = loadPack("six-story");
const main = pack.story.sentences.length;
const [n1 = 0, n2 = 0] = pack.newStories.map(({ paper }) =>
  paper.stage.kind === "write" ? 0 : (paper.stage.story?.sentences.length ?? 0),
);
const base = loadLiveSource();
const lessons = { source: base, lessons: [loadLiveSource(pack), base] };
type Reply = Parameters<typeof liveWireOf>[0];
/** 새 글을 다 읽어 준 뒤의 말은 오늘 글과 같고, 소리를 내지 못한 뒤의 말은 다르다. */
const NEW = {
  afterKo: pack.json?.afterReadKo,
  cutKo:
    "이제 '계속해요'를 누르면 문제를 낼게요. 다시 듣고 싶으면 글 위의 '글 전체 듣기'를 눌러요.",
};

async function open(replies: Reply[] | null, lesson = "six-story") {
  const answer: Answer = ({ step: no }) =>
    replies ? liveWireOf(replies[no - 1] ?? {}) : undefined;
  const s = await serve(lessons, { answer });
  const view = await s.view(s.post("/api/start", { interestKo: null, lesson }));
  return { s, view };
}
const asking = (view: LiveView): LiveAct => ({
  kind: "talk",
  text: "이 말이 무슨 뜻이에요?",
  ...at(view),
});
const heard = (parts: number, played: number = parts) => ({
  readAll: { parts, played, withKo: true as const },
});
const chainOf = (s: Served, view: LiveView): LiveChain =>
  JSON.parse(readIn(s, view, "chains/lesson.json"));
/** 기본 수업을 바로 마치고 새 글을 고른 데까지. */
async function onPaper(replies: Reply[] = []) {
  const { s, view } = await open([{ done: true }, ...replies]);
  const closing = (await step(s, passing(view))).after;
  const paper = (await step(s, practising(closing, "new"))).after;
  expect(paper.desk).toMatchObject({ id: "n1", isNewStory: true });
  return { s, paper };
}

describe("새 글 종이의 readFirst", () => {
  it("새 글이 놓이면 오고, '계속해요'를 내면 없어진다", async () => {
    const { s, paper } = await onPaper();
    expect(paper.readFirst).toEqual(NEW);
    const { now, after } = await step(s, passing(paper));
    expect(now.readFirst).toBeUndefined();
    expect(after.readFirst).toBeUndefined();
  });

  it("먼저 물어도 남고, 그 글을 끝까지 들은 값이 오면 없어진다", async () => {
    const { s, paper } = await onPaper();
    let view = (await step(s, asking(paper))).after;
    expect(view.readFirst).toEqual(NEW);
    view = (await step(s, { ...asking(view), ...heard(n1, 3) })).after;
    expect(view.readFirst).toBeDefined();
    // 뜻만 끝까지 듣고 설명은 다 듣지 않았으면 남는다
    const { readAll } = heard(n1);
    const some = { ...asking(view), readAll: { ...readAll, taught: 4 } };
    view = (await step(s, some)).after;
    expect(view.readFirst).toBeDefined();
    const whole = { ...asking(view), readAll: { ...readAll, taught: n1 } };
    view = (await step(s, whole)).after;
    expect(view.desk?.id).toBe("n1");
    expect(view.readFirst).toBeUndefined();
  });

  it("오늘 글을 끝까지 들은 것은 새 글을 들은 것이 아니다", async () => {
    const { s, view } = await open([{ done: true }]);
    const act = { ...passing(view), ...heard(main) };
    const closing = (await step(s, act)).after;
    const paper = (await step(s, practising(closing, "new"))).after;
    expect(paper.readFirst).toEqual(NEW);
  });

  it("새 글 둘을 이어서 하면 둘째 글에서 다시 온다", async () => {
    const { s, view: opened } = await open(null);
    let view = opened;
    const found: [string, boolean][] = [];
    const toEnd = async () => {
      for (let i = 0; i < 20 && !view.closeOffer; i++) {
        if (view.desk?.isNewStory)
          found.push([view.desk.id, view.readFirst !== undefined]);
        else if (view.turn > 0) expect(view.readFirst).toBeUndefined();
        const act = view.desk?.isViewOnly ? passing(view) : fitting(view);
        view = (await step(s, act)).after;
      }
    };
    await toEnd();
    for (const _ of ["n1", "n2"]) {
      view = (await step(s, practising(view, "new"))).after;
      await toEnd();
    }
    expect(found).toEqual([
      ["n1", true],
      ["n2", true],
    ]);
  }, 30_000);

  it.each([
    ["놓인 뒤", null, true],
    ["물은 뒤", asking, true],
    ["'계속해요'를 낸 뒤 글로 돌아옴", passing, false],
  ] as const)("되살린 수업에서도 같다: %s", async (_, act, has) => {
    const { s, paper } = await onPaper([{}, { useMaterial: "n1" }]);
    let view = paper;
    if (act) view = (await step(s, act(view))).after;
    if (act === passing) {
      view = (await step(s, asking(view))).after;
      view = (await step(s, asking(view))).after;
    }
    await s.close();
    const now = await (await serve({ ...lessons, root: s.root })).state();
    expect(now.resumed).toBe(true);
    expect(now.readFirst !== undefined).toBe(has);
  });
});

describe("어느 글의 값인가", () => {
  it.each([
    ["새 글의 문장 수", n1, true],
    ["오늘 글의 문장 수", main, false],
  ])("새 글 종이의 입력은 그 글과 견준다: %s", async (_, parts, isKept) => {
    const { s, paper } = await onPaper();
    const { after } = await step(s, { ...asking(paper), ...heard(parts, 2) });
    const { input } = chainOf(s, after).steps.at(-1) ?? {};
    expect(input?.readAll).toEqual(
      isKept ? { parts, played: 2, withKo: true } : undefined,
    );
    expect(input?.isReadAllBroken).toBe(isKept ? undefined : true);
  });

  it("이야기 종이가 아닌 책상의 입력은 오늘 글과 견준다", async () => {
    const id = pack.json?.checks[0]?.id ?? "";
    const { s, view } = await open([{ useMaterial: id }]);
    const on = (await step(s, passing(view))).after;
    const { after } = await step(s, { ...asking(on), ...heard(main, 2) });
    expect(chainOf(s, after).steps.at(-1)?.input.readAll?.played).toBe(2);
  });

  it("뜻까지 읽었다는 표시의 꼴이 어긋나면 입력은 받고 이 칸만 버린다", async () => {
    const { s, view } = await open([]);
    const readAll = { parts: main, played: 2, withKo: "yes" };
    const act = { ...asking(view), readAll } as unknown as LiveAct;
    const { after } = await step(s, act);
    const { input } = chainOf(s, after).steps[0] ?? {};
    expect(input).toMatchObject({ isReadAllBroken: true });
    expect(input?.readAll).toBeUndefined();
  });

  it("새 글 종이에 오늘 글의 값이 실린 지난 기록은 새 글을 들은 것이 아니다", async () => {
    const { s, paper } = await onPaper();
    const { after } = await step(s, asking(paper));
    const { steps } = chainOf(s, after);
    const last = steps.at(-1);
    if (!last) throw new Error("걸음이 없다");
    const own = (parts: number) =>
      inPack(pack, () =>
        readFirstOf(last.desk, [
          ...steps.slice(0, -1),
          {
            ...last,
            input: { ...last.input, readAll: { parts, played: parts } },
          },
        ]),
      );
    expect(own(main)).toBeDefined();
    expect(own(n1)).toBeUndefined();
  });
});

describe("'마친 뒤' 줄", () => {
  const afterLineOf = (s: Served) =>
    (s.calls.at(-1)?.body as Body | undefined)?.messages
      .at(-1)
      ?.content.split("\n")
      .findLast((l) => l.startsWith("- 마친 뒤:"));

  it("새 글을 들려준 뒤의 '계속해요'가 와야 물음을 낸다고 알린다", async () => {
    const { s, paper } = await onPaper();
    expect(afterLineOf(s)).toContain(
      "앱이 글을 문장마다 영어와 뜻으로 들려준 뒤에 누른 '계속해요'가 너에게 오면 물음을 낸다",
    );
    await step(s, asking(paper));
    expect(afterLineOf(s)).toContain("'계속해요'가 아직 너에게 오지 않았다");
    expect(afterLineOf(s)).not.toMatch(/혼자 읽고|다 읽었어요/);
  });
});

describe("새 글 종이의 단추 이름", () => {
  it("'계속해요'이고, 끝 종이의 넘긴 횟수에도 든다", async () => {
    const { s, paper } = await onPaper();
    const { after } = await step(s, passing(paper));
    expect(chainOf(s, after).steps.at(-1)?.placeKo).toContain("'계속해요'");
    const sent = (s.calls.at(-1)?.body as Body | undefined)?.messages.at(
      -1,
    )?.content;
    expect(sent).not.toContain("다 읽었어요");
    const { recap } = await s.end(after);
    expect(recap?.passes).toBe(2);
  });
});

it("두 새 글의 문장 수는 오늘 글과 다르다", () => {
  expect(n1).toBeGreaterThan(0);
  expect(n2).toBeGreaterThan(0);
  expect([n1, n2]).not.toContain(main);
});
