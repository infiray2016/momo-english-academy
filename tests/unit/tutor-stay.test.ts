import { afterEach, describe, expect, it } from "vitest";
import { canGoOn, closeStateOf } from "@/components/tutor/close-slip";
import type { LiveChain } from "@/core/tutor/reading/chain";
import type { LiveAct, LiveView } from "@/core/tutor/reading/contract";
import type { WireLive } from "@/core/tutor/reading/live-schema";
import { inBasePack, loadLiveSource } from "../fixtures/tutor/engine/base-pack";
import { liveWireOf } from "../fixtures/tutor/engine/fake-teacher";
import { fakeStage } from "../fixtures/tutor/engine/fake-wire";
import { loadPack, systemFor } from "../fixtures/tutor/engine/seed-lesson";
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
const checks = pack.json?.checks ?? [];
const notes = pack.json?.notes ?? [];
/** 준비된 고르기와 문장 찾기, 그리고 다른 고르기. */
const [CHOOSE = "", OTHER = ""] = checks.flatMap((c) =>
  c.kind === "choose" ? [c.id] : [],
);
const FIND = checks.find((c) => c.kind === "find")?.id ?? "";
const NOTE = notes[0]?.id ?? "";
const base = loadLiveSource();
const lessons = { source: base, lessons: [loadLiveSource(pack), base] };
type Reply = Parameters<typeof liveWireOf>[0];

/** 차례마다 낼 응답을 적어 연 수업. 적지 않은 차례에는 말만 한다. */
async function open(replies: Reply[], lesson = "six-story") {
  const answer: Answer = ({ step: no }): WireLive =>
    liveWireOf(replies[no - 1] ?? {});
  const s = await serve(lessons, { answer });
  const view = await s.view(s.post("/api/start", { interestKo: null, lesson }));
  return { s, view };
}
/** 책상의 문제에 낼 틀린 답. */
function wrongOn(view: LiveView): LiveAct {
  const stage = view.desk?.stage;
  if (!stage || stage.kind === "write") throw new Error("문제가 아니다");
  const { choose, find } = stage;
  const wrong = choose
    ? choose.options.find((o) => o !== choose.answer)
    : view.desk?.story?.sentences.find((x) => x.id !== find?.answerId)?.id;
  return fitting(view, wrong);
}
const stuckOn = (view: LiveView): LiveAct => ({ kind: "stuck", ...at(view) });
const asking = (view: LiveView): LiveAct => ({
  kind: "talk",
  text: "이 말이 무슨 뜻이에요?",
  ...at(view),
});
const lastSent = (s: Served) =>
  (s.calls.at(-1)?.body as Body | undefined)?.messages.at(-1)?.content ?? "";
const factIn = (s: Served, head: string) =>
  lastSent(s)
    .split("\n")
    .filter((l) => l.startsWith(`- ${head}:`));
const stepsOf = (s: Served, view: LiveView) =>
  (JSON.parse(readIn(s, view, "chains/lesson.json")) as LiveChain).steps;
const made = {
  stage: fakeStage("choose", {
    stemEn: "My sister ___ books.",
    stemKo: "언니는 책을 읽어요.",
    options: ["read", "reads"],
    answer: "reads",
  }),
  category: "word" as const,
};

describe("막힌 문제를 그 자리에 둔다", () => {
  it.each([
    ["오늘 글", { useMaterial: "m1" }, "m1"],
    ["쪽지", { useMaterial: NOTE }, NOTE],
    ["다른 문항", { useMaterial: OTHER, isCheck: true }, OTHER],
    ["만든 활동", made, "새 choose"],
  ])(
    "틀린 차례에 %s 를 올려도 그 문항이 틀림 표시와 함께 남는다",
    async (_, reply, name) => {
      const first = { useMaterial: CHOOSE, isCheck: true };
      const { s, view } = await open([first, reply]);
      const on = (await step(s, passing(view))).after;
      const { after } = await step(s, wrongOn(on));
      expect(after.desk).toMatchObject({ id: CHOOSE, done: true });
      expect(after.desk?.canPass).toBe(false);
      expect(after.deskPutAt).toBe(on.deskPutAt);
      expect(after.mark).toEqual({ turn: 2, verdict: "wrong" });
      const { issues } = stepsOf(s, after)[1] ?? {};
      expect(issues?.join()).toContain(`올린 활동(${name})을 놓지 않았다`);
    },
  );

  it.each([CHOOSE, FIND])(
    "'모르겠어요'를 누른 차례에도 남는다: %s",
    async (id) => {
      const { s, view } = await open([
        { useMaterial: id },
        { useMaterial: "m1" },
      ]);
      const on = (await step(s, passing(view))).after;
      const { after } = await step(s, stuckOn(on));
      expect(after.desk).toMatchObject({ id, done: false });
      expect(after.kept).toEqual([]);
    },
  );

  it("같은 id 를 다시 올린 것은 그대로 둔 것과 같다", async () => {
    const same = { useMaterial: CHOOSE };
    const { s, view } = await open([same, same]);
    const on = (await step(s, passing(view))).after;
    const { after } = await step(s, wrongOn(on));
    expect(after.desk).toMatchObject({ id: CHOOSE, done: true });
    expect(after.mark?.verdict).toBe("wrong");
    expect(stepsOf(s, after)[1]?.issues).toEqual([]);
  });

  it("다시 골라 맞히면 '도움 뒤 맞힘'이고, 확인은 하나로 세고, 다음 문항으로 간다", async () => {
    const { s, view } = await open([
      { useMaterial: CHOOSE, isCheck: true },
      { useMaterial: OTHER, isCheck: true },
      { useMaterial: OTHER, isCheck: true },
    ]);
    const on = (await step(s, passing(view))).after;
    const again = (await step(s, wrongOn(on))).after;
    const { after } = await step(s, fitting(again));
    expect(factIn(s, "방금 아이의 답")[0]).toContain("도움 뒤 맞힘.");
    expect(factIn(s, "읽기 확인")[0]).toContain(`1개다(${CHOOSE})`);
    expect(factIn(s, "지금 책상의 문제")).toEqual([]);
    expect(after.desk?.id).toBe(OTHER);
    const { recap } = await s.end(after);
    expect(recap?.base?.check).toEqual({
      tried: 1,
      unaided: 0,
      aided: 1,
      missed: 0,
    });
  });

  it("하던 활동이 있어도 틀린 문제를 치우지 않고, 맞힌 뒤에 다시 놓는다", async () => {
    const { s, view } = await open([
      { useMaterial: CHOOSE },
      { useMaterial: OTHER },
      // 막힌 문제의 이야기인 let_go 가 앞서 지키던 활동을 내려놓지 않는다
      {
        useMaterial: "m1",
        kept: { decision: "let_go", whyKo: "글로 돌아가려고" },
      },
    ]);
    const first = (await step(s, passing(view))).after;
    const second = (await step(s, asking(first))).after;
    expect(second.desk?.id).toBe(OTHER);
    const wrong = (await step(s, wrongOn(second))).after;
    expect(wrong.desk?.id).toBe(OTHER);
    expect(
      factIn(s, "하던 활동(아이가 마치기 전에 덮여 앱이 지키는 것)")[0],
    ).toContain("아이가 지금 책상의 문제를 맞히면");
    // 틀린 뒤에 물은 차례에도 앱이 스스로 바꾸지 않는다
    const asked = (await step(s, asking(wrong))).after;
    expect(asked.desk?.id).toBe(OTHER);
    const { after } = await step(s, fitting(asked));
    expect(after.desk?.id).toBe(CHOOSE);
    expect(after.deskIsBack).toBe(true);
  });

  it("추가 연습에서도 같다", async () => {
    const { s, view } = await open([
      { done: true },
      {},
      { useMaterial: "m1" },
      made,
    ]);
    const closing = (await step(s, passing(view))).after;
    const on = (await step(s, practising(closing, "same"))).after;
    const id = on.desk?.id;
    expect(on.after?.practice?.tried).toBe(0);
    const wrong = (await step(s, wrongOn(on))).after;
    expect(wrong.desk).toMatchObject({ id, done: true });
    const stuck = (await step(s, stuckOn(wrong))).after;
    expect(stuck.desk?.id).toBe(id);
    expect(stuck.after?.practice?.tried).toBe(1);
    expect(factIn(s, "지금 책상의 문제")[0]).toContain("이번이 2번째다");
  });

  it("추가 연습의 새 글에서도 같다", async () => {
    const { s, view } = await open([
      { done: true },
      {},
      {},
      { useMaterial: "n1" },
    ]);
    const closing = (await step(s, passing(view))).after;
    const paper = (await step(s, practising(closing, "new"))).after;
    expect(paper.desk?.isNewStory).toBe(true);
    const on = (await step(s, passing(paper))).after;
    expect(on.desk?.isMarked).toBe(true);
    const { after } = await step(s, wrongOn(on));
    expect(after.desk).toMatchObject({ id: on.desk?.id, done: true });
  });

  it("되살린 수업에서도 같다", async () => {
    const { s, view } = await open([{ useMaterial: CHOOSE }]);
    const on = (await step(s, passing(view))).after;
    const wrong = (await step(s, wrongOn(on))).after;
    await s.close();
    const replies: Reply[] = [{ useMaterial: "m1" }, { useMaterial: OTHER }];
    const again = await serve(
      { ...lessons, root: s.root },
      { answer: () => liveWireOf(replies.shift() ?? {}) },
    );
    const now = await again.state();
    expect(now).toMatchObject({ resumed: true, mark: wrong.mark });
    const stuck = (await step(again, wrongOn(now))).after;
    expect(stuck.desk).toMatchObject({ id: CHOOSE, done: true });
    expect(factIn(again, "지금 책상의 문제")[0]).toContain("이번이 2번째다");
    expect((await step(again, fitting(stuck))).after.desk?.id).toBe(OTHER);
  });

  it("응답을 받지 못하고 이어 가도, 하던 활동이 막힌 문제를 덮지 않는다", async () => {
    const { s, view } = await open([
      { useMaterial: CHOOSE },
      { useMaterial: OTHER },
    ]);
    const first = (await step(s, passing(view))).after;
    const second = (await step(s, asking(first))).after;
    await s.plan(second, "invalid");
    const held = (await step(s, wrongOn(second))).after;
    const after = await s.hold("skip", held);
    expect(after.desk).toMatchObject({ id: OTHER, done: true });
    expect(after.mark?.verdict).toBe("wrong");
    expect(after.kept.map((k) => k.deskId)).toEqual([CHOOSE]);
  });

  it("맞힌 문제에서 '모르겠어요'를 누른 것은 막힌 것이 아니다", async () => {
    const { s, view } = await open([
      { useMaterial: CHOOSE },
      {},
      { useMaterial: "m1" },
    ]);
    const on = (await step(s, passing(view))).after;
    const right = (await step(s, fitting(on))).after;
    expect(right.desk?.canPass).toBe(true);
    expect((await step(s, stuckOn(right))).after.desk?.id).toBe("m1");
  });
});

describe("그 차례에 알리는 사실", () => {
  it("몇 번째 막힌 것인지 틀림과 '모르겠어요'를 함께 센다", async () => {
    const { s, view } = await open([{ useMaterial: CHOOSE }]);
    const on = (await step(s, passing(view))).after;
    const one = (await step(s, stuckOn(on))).after;
    expect(factIn(s, "지금 책상의 문제")).toEqual([
      "- 지금 책상의 문제: 아이가 모르겠다고 했다. 이 문제에서 막힌 것은 이번이 1번째다. 네가 무엇을 올려도 앱은 이 문제를 책상에 그대로 두고, 아이는 그 자리에서 다시 고른다.",
    ]);
    expect(factIn(s, "지금 책상의 활동")).toEqual([]);
    await step(s, wrongOn(one));
    expect(factIn(s, "지금 책상의 문제")[0]).toMatch(
      /: 방금 낸 답이 틀렸다\. .*이번이 2번째다/,
    );
  });

  it("틀린 뒤에 묻기만 하면, 틀렸고 아직 다시 고르지 않았다고 적는다", async () => {
    const { s, view } = await open([{ useMaterial: CHOOSE }]);
    const on = (await step(s, passing(view))).after;
    const wrong = (await step(s, wrongOn(on))).after;
    await step(s, asking(wrong));
    expect(factIn(s, "지금 책상의 활동")[0]).toContain(
      "틀렸고 아직 다시 고르지 않았다",
    );
    expect(lastSent(s)).toContain(
      `[앱] 지금 책상: ${CHOOSE}(choose). 아이가 낸 답이 틀렸고 아직 다시 고르지 않았다.`,
    );
    expect(lastSent(s)).not.toContain("다시 놓인 뒤에는 아직 하지 않았다");
  });

  it("답을 알려 준 도움을 '다른 문항으로'라고 적지 않는다", async () => {
    const { s, view } = await open([
      { useMaterial: CHOOSE },
      { help: "show_answer_next" },
    ]);
    const on = (await step(s, passing(view))).after;
    const wrong = (await step(s, wrongOn(on))).after;
    await step(s, fitting(wrong));
    expect(factIn(s, "지난 차례의 도움")[0]).toContain("답을 알려 주기");
    expect(lastSent(s)).not.toContain("다른 문항으로");
  });
});

describe("막힌 차례에 짚은 곳", () => {
  const point = { sentenceId: "s2", word: null };
  const pointedAfter = async (id: string, reply: Reply) => {
    const { s, view } = await open([{ useMaterial: id }, { point, ...reply }]);
    const on = (await step(s, passing(view))).after;
    const { after } = await step(s, wrongOn(on));
    return { after, last: stepsOf(s, after)[1] };
  };

  it("올리려던 종이가 같은 글이면 책상에 남은 문제에서 짚는다", async () => {
    const { after } = await pointedAfter(CHOOSE, { useMaterial: "m1" });
    expect(after.point).toEqual(point);
  });

  it.each([
    ["문장 찾기", FIND, {}],
    ["글이 다름", CHOOSE, { useMaterial: NOTE }],
  ])("버리고 까닭을 남긴다: %s", async (_, id, reply) => {
    const { after, last } = await pointedAfter(id, reply);
    expect(after.point).toBeNull();
    expect(last?.dropped?.whyKo).toBeTruthy();
    expect(last?.issues.join()).toContain("버렸다");
  });
});

describe("시험용 선생님의 대본", () => {
  it("새 수업에서는 틀림과 '모르겠어요'에 대본을 넘기지 않는다", async () => {
    const s = await serve(lessons);
    let view = await s.view(
      s.post("/api/start", { interestKo: null, lesson: "six-story" }),
    );
    while (!view.desk?.isMarked) view = (await step(s, passing(view))).after;
    const id = view.desk.id;
    view = (await step(s, wrongOn(view))).after;
    view = (await step(s, stuckOn(view))).after;
    expect(view.desk?.id).toBe(id);
    view = (await step(s, fitting(view))).after;
    expect(view.desk?.id).not.toBe(id);
    expect(view.desk?.isMarked).toBe(true);
    expect(stepsOf(s, view).flatMap((t) => t.issues)).toEqual([]);
  });
});

describe("안내문", () => {
  const [own, _basic] = lessons.lessons.map((l) => systemFor(l));

  it("새 수업에는 문제를 바꾸라는 말이 남지 않고, 그 자리에서 다시 고르게 돕는다", () => {
    expect(own).not.toMatch(
      /새 물음 하나로|같은 문제를 되풀이|다른 문항으로|작은 물음으로 바꾸어|첫 입력이 '계속해요'이면|\{\{/,
    );
    expect(own).toContain("앱이 그 문제를 책상에 그대로 두고");
    expect(own).toContain(`"${pack.json?.afterReadKo}"라는 말을 보이고`);
    // 글은 앱이 먼저 한 문장씩 설명하며 가르친다(13절 C352)
    expect(own).toContain("글은 앱이 네 목소리로 먼저 한 문장씩 가르친다");
    expect(own).toContain("더 가르치는 차례를 두지도 않는다");
    expect(own).toContain("혼자 읽어 보라고 하지도 않는다");
    expect(own).not.toMatch(
      /다 읽었어요|혼자 읽어 보는 글|다음 문장을 읽어 주거나|글의 앞에서 시작해/,
    );
  });
});

describe("추가 연습의 마지막 문항", () => {
  /** 기본 수업을 바로 마치고 묶음을 골라, 마지막 문항이 책상에 놓인 데까지. */
  async function onLast(
    more: Answer = () => undefined,
    from = "same" as const,
  ) {
    const s = await serve(lessons, {
      answer: (call) =>
        call.step === 1 ? liveWireOf({ done: true }) : more(call),
    });
    const open = await s.view(
      s.post("/api/start", { interestKo: null, lesson: "six-story" }),
    );
    const closing = (await step(s, passing(open))).after;
    let view = (await step(s, practising(closing, from))).after;
    for (;;) {
      const { size = 0, tried = 0 } = view.after?.practice ?? {};
      if (size === 0) throw new Error("묶음이 없다");
      if (tried === size - 1) return { s, view, size };
      view = (await step(s, fitting(view))).after;
    }
  }
  const afterLine = (s: Served) => factIn(s, "마친 뒤")[0];

  it.each([
    ["틀리면", wrongOn],
    ["'모르겠어요'를 누르면", stuckOn],
  ])("%s 묶음이 열려 있고, 맞힌 차례에 닫힌다", async (_, miss) => {
    const { s, view, size } = await onLast();
    const missed = (await step(s, miss(view))).after;
    expect(missed.closeOffer).toBe(false);
    expect(missed.after?.practice).toMatchObject({ size, tried: size });
    expect(missed.desk?.id).toBe(view.desk?.id);
    expect(afterLine(s)).toContain("새 물음을 올리지 않는다");
    expect(afterLine(s)).not.toMatch(/쓸 수 있는 준비된 물음|묶음이 끝났으니/);
    // 묻기만 한 차례에도 열려 있다
    const asked = (await step(s, asking(missed))).after;
    expect(asked.after?.practice?.tried).toBe(size);
    const { after } = await step(s, fitting(asked));
    expect(after.after?.practice).toBeNull();
    expect(after.closeOffer).toBe(true);
    expect(afterLine(s)).toContain("이번 입력으로 묶음이 끝났으니");
    const { recap } = await s.end(after);
    expect(recap?.practices).toMatchObject([
      { size, isStopped: false, tally: { tried: size, aided: 1, missed: 0 } },
    ]);
  });

  it("되살린 수업에서도 열려 있다가 맞힌 차례에 닫힌다", async () => {
    const { s, view, size } = await onLast();
    const missed = (await step(s, wrongOn(view))).after;
    await s.close();
    const again = await serve({ ...lessons, root: s.root });
    const now = await again.state();
    expect(now).toMatchObject({ resumed: true, closeOffer: false });
    expect(now.after).toEqual(missed.after);
    expect(now.after?.practice?.tried).toBe(size);
    expect((await step(again, fitting(now))).after.closeOffer).toBe(true);
  });

  it("응답을 받지 못하고 이어 가도 같다", async () => {
    const { s, view } = await onLast();
    await s.plan(view, "invalid");
    const missed = await s.hold("skip", (await step(s, wrongOn(view))).after);
    expect(missed.closeOffer).toBe(false);
    expect(missed.desk?.id).toBe(view.desk?.id);
    await s.plan(missed, "invalid");
    const right = (await step(s, fitting(missed))).after;
    expect((await s.hold("skip", right)).closeOffer).toBe(true);
  });

  it("막힌 뒤에 물은 차례에 다른 문항을 올려도 놓지 않는다", async () => {
    let isAsked = false;
    const { s, view } = await onLast(() =>
      isAsked ? liveWireOf({ useMaterial: OTHER }) : undefined,
    );
    const missed = (await step(s, wrongOn(view))).after;
    isAsked = true;
    const { after } = await step(s, asking(missed));
    expect(after.desk).toMatchObject({ id: view.desk?.id, done: true });
    expect(after.closeOffer).toBe(false);
    expect(stepsOf(s, after).at(-1)?.issues.join()).toContain(
      `올린 활동(${OTHER})을 놓지 않았다`,
    );
  });

  it("막힌 채로 선생님이 맺거나 아이가 끝내면 닫히고, 그만둔 묶음으로 적지 않는다", async () => {
    let isOver = false;
    const { s, view } = await onLast(() =>
      isOver ? liveWireOf({ done: true }) : undefined,
    );
    const missed = (await step(s, wrongOn(view))).after;
    isOver = true;
    const closed = (await step(s, stuckOn(missed))).after;
    expect(closed.closeOffer).toBe(true);
    expect((await s.end(closed)).recap?.practices?.[0]?.isStopped).toBe(false);

    const other = await onLast();
    const left = (await step(other.s, wrongOn(other.view))).after;
    const { recap } = await other.s.end(left);
    expect(recap?.endedBy).toBe("teacher");
    expect(recap?.practices?.[0]).toMatchObject({
      isStopped: false,
      tally: { missed: 1 },
    });
  });
});

describe("막힌 차례에 선생님이 맺기를 권하면", () => {
  it.each([
    ["틀림", wrongOn, true],
    ["모르겠어요", stuckOn, false],
  ])(
    "문제가 책상에 남고, 마치는 쪽지에서 돌아가 다시 고를 수 있다: %s",
    async (_, miss, done) => {
      const { s, view } = await open([
        { useMaterial: CHOOSE, isCheck: true },
        { useMaterial: "m1", done: true },
      ]);
      const on = (await step(s, passing(view))).after;
      const { after } = await step(s, miss(on));
      expect(after.closeOffer).toBe(true);
      expect(after.desk).toMatchObject({ id: CHOOSE, done });
      expect(closeStateOf(after, null, true)).toBe("offered");
      expect(canGoOn(after)).toBe(true);
      const right = (await step(s, fitting(after))).after;
      expect(right.mark?.verdict).toBe("right");
      expect(canGoOn(right)).toBe(false);
      const { recap } = await s.end(right);
      expect(recap?.base?.check).toMatchObject({
        tried: 1,
        aided: 1,
        missed: 0,
      });
    },
  );
});
