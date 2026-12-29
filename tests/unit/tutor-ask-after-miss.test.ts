// 막힌 문제에서 아이가 질문한 뒤에도 그 문제가 사라지지 않는가(13절 C350, 고침 2).
import { afterEach, describe, expect, it } from "vitest";
import type { LiveChain } from "@/core/tutor/reading/chain";
import type { LiveAct, LiveView } from "@/core/tutor/reading/contract";
import { inBasePack, loadLiveSource } from "../fixtures/tutor/engine/base-pack";
import { liveWireOf } from "../fixtures/tutor/engine/fake-teacher";
import { fakeStage } from "../fixtures/tutor/engine/fake-wire";
import { loadPack } from "../fixtures/tutor/engine/seed-lesson";
import {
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
const NOTE = pack.json?.notes[0]?.id ?? "";
const base = loadLiveSource();
const lessons = { source: base, lessons: [loadLiveSource(pack), base] };
type Reply = Parameters<typeof liveWireOf>[0];
const made: Reply = {
  stage: fakeStage("choose", {
    stemEn: "My sister ___ books.",
    stemKo: "언니는 책을 읽어요.",
    options: ["read", "reads"],
    answer: "reads",
  }),
  category: "word",
};
const letGo = { decision: "let_go", whyKo: "아이가 넘어가자고 했다" } as const;

/** next 에 넣은 것을 다음 응답으로 낸다. 비어 있으면 말만 한다. */
async function open(lesson = "six-story") {
  const next: Reply[] = [];
  const answer = () => liveWireOf(next.shift() ?? {});
  const s = await serve(lessons, { answer });
  const view = await s.view(s.post("/api/start", { interestKo: null, lesson }));
  const did = async (act: LiveAct, reply: Reply = {}) => {
    next.push(reply);
    return (await step(s, act)).after;
  };
  return { s, view, did, answer };
}
type Did = Awaited<ReturnType<typeof open>>["did"];
/** 추가 연습의 no 번째 문항이 책상에 놓인 데까지. */
async function practiceAt(did: Did, start: LiveView, no: number) {
  let view = await did(passing(start), { done: true });
  view = await did(practising(view, "same"));
  for (let i = 1; i < no; i++) {
    const usable = view.desk?.id;
    view = await did(fitting(view), { useMaterial: "p2" });
    expect(view.desk?.id).not.toBe(usable);
  }
  return view;
}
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
const stuckOn = (view: LiveView): LiveAct => ({ kind: "stuck", ...at(view) });
const asking = (view: LiveView, text = "왜 틀렸어요?"): LiveAct => ({
  kind: "talk",
  text,
  ...at(view),
});
const lastSent = (s: Served) =>
  (s.calls.at(-1)?.body as Body | undefined)?.messages.at(-1)?.content ?? "";
const factIn = (s: Served, head: string) =>
  lastSent(s)
    .split("\n")
    .filter((l) => l.startsWith(`- ${head}`));
const stepsOf = (s: Served, view: LiveView) =>
  (JSON.parse(readIn(s, view, "chains/lesson.json")) as LiveChain).steps;

describe("막힌 문제에서 질문했을 때", () => {
  it("그 종이에 함께 놓인 글을 올리면 문제가 그대로 남고, 다시 골라 맞힌다", async () => {
    const { s, view, did } = await open();
    const on = await did(passing(view), { useMaterial: "c3", isCheck: true });
    const wrong = await did(wrongOn(on));
    const asked = await did(asking(wrong), { useMaterial: "m1" });
    expect(asked.desk).toMatchObject({ id: "c3", done: true, canPass: false });
    expect(asked.deskPutAt).toBe(on.deskPutAt);
    expect(asked.kept).toEqual([]);
    expect(stepsOf(s, asked).at(-1)?.issues.join()).toContain(
      "올린 활동(m1)을 놓지 않았다",
    );
    const right = await did(fitting(asked));
    expect(factIn(s, "방금 아이의 답")[0]).toContain("도움 뒤 맞힘.");
    expect((await s.end(right)).recap?.base?.check).toEqual({
      tried: 1,
      unaided: 0,
      aided: 1,
      missed: 0,
    });
  });

  it("내어 준 말을 누른 때와, 같은 문제를 다시 올린 때도 그대로 둔다", async () => {
    const { view, did } = await open();
    const on = await did(passing(view), { useMaterial: "c3" });
    const wrong = await did(wrongOn(on), { offers: ["다시 읽어 주세요."] });
    const tapped = await did(
      { ...asking(wrong, "다시 읽어 주세요."), isOffer: true } as LiveAct,
      { useMaterial: "m1" },
    );
    expect(tapped.desk).toMatchObject({ id: "c3", done: true });
    const again = await did(asking(tapped), { useMaterial: "c3" });
    expect(again.desk).toMatchObject({ id: "c3", done: true });
    expect(again.deskPutAt).toBe(on.deskPutAt);
  });

  it("쪽지를 올리면 지켰다가 돌려주고, 막힌 횟수를 이어서 센다", async () => {
    const { s, view, did } = await open();
    const on = await did(passing(view), { useMaterial: "c1", isCheck: true });
    const stuck = await did(stuckOn(on));
    const note = await did(asking(stuck), { useMaterial: NOTE });
    expect(note.desk?.id).toBe(NOTE);
    expect(note.kept.map((k) => k.deskId)).toEqual(["c1"]);
    const back = await did(passing(note));
    expect(factIn(s, "하던 활동")[0]).toContain("c1(");
    expect(factIn(s, "모른다고 한 활동")).toEqual([]);
    expect(back.desk).toMatchObject({ id: "c1", canPass: false });
    expect(back.deskIsBack).toBe(true);
    await did(wrongOn(back));
    expect(factIn(s, "지금 책상의 문제")[0]).toContain("이번이 2번째다");
    const third = await did(wrongOn(await s.state()));
    expect(factIn(s, "지금 책상의 문제")[0]).toContain("이번이 3번째다");
    const right = await did(fitting(third));
    expect((await s.end(right)).recap?.base?.check).toMatchObject({
      tried: 1,
      aided: 1,
    });
  });

  it.each([
    ["만든 활동", made],
    ["다른 문제", { useMaterial: "c1" }],
  ])("%s 을 마치면 돌아온다", async (_, reply) => {
    const { s, view, did } = await open();
    const on = await did(passing(view), { useMaterial: "c3", isCheck: true });
    const wrong = await did(wrongOn(on));
    const other = await did(asking(wrong), reply);
    expect(other.desk?.id).not.toBe("c3");
    const back = await did(fitting(other));
    expect(back.desk?.id).toBe("c3");
    expect(back.kept).toEqual([]);
    // 돌아온 문제를 다른 것이 덮기 전과 같은 자리로 센다
    const right = await did(fitting(back));
    const check = (await s.end(right)).recap?.items.filter(
      (i) => i.deskId === "c3",
    );
    expect(check?.map((i) => i.part?.kind)).toEqual(["check", "check"]);
  });

  it("덮은 것을 마친 차례에 선생님이 다음 문제를 올려도 막힌 문제를 먼저 놓는다", async () => {
    const { s, view, did } = await open();
    const on = await did(passing(view), { useMaterial: "c3", isCheck: true });
    const note = await did(asking(await did(wrongOn(on))), {
      useMaterial: NOTE,
    });
    const back = await did(passing(note), { useMaterial: "c4", isCheck: true });
    expect(factIn(s, "하던 활동")[0]).toContain("이 문제를 먼저 놓는다");
    expect(back.desk).toMatchObject({ id: "c3", done: false, canPass: false });
    expect(back.kept).toEqual([]);
    expect(stepsOf(s, back).at(-1)?.issues[0]).toContain(
      "올린 활동(c4)을 놓지 않고",
    );
    const next = await did(fitting(back), { useMaterial: "c4", isCheck: true });
    expect(next.desk?.id).toBe("c4");
    // 놓지 않은 c4 를 두 번 낸 것으로 세지 않는다
    const end = await did(fitting(next));
    expect((await s.end(end)).recap?.base?.check).toMatchObject({ tried: 2 });
  });

  it("돌아온 문제에는 다른 문제를 가리켜 짚은 곳이나, 찾기의 답으로 보이는 짚음을 남기지 않는다", async () => {
    const point = { sentenceId: "s1", word: null };
    const { s, view, did } = await open();
    const on = await did(passing(view), { useMaterial: "c1", isCheck: true });
    const note = await did(asking(await did(stuckOn(on))), {
      useMaterial: NOTE,
    });
    // 올린 c4 대신 c1 이 놓였다. c4 를 보며 짚은 문장이 c1 의 답이다
    const back = await did(passing(note), { useMaterial: "c4", point });
    expect(back.desk?.id).toBe("c1");
    expect(back.point).toBeNull();
    const again = await did(asking(await did(stuckOn(back))), {
      useMaterial: NOTE,
    });
    const found = await did(passing(again), { point });
    expect(found.desk?.id).toBe("c1");
    expect(found.point).toBeNull();
    expect(stepsOf(s, found).at(-1)?.dropped?.whyKo).toContain(
      "짚은 문장이 답으로 보인다",
    );
  });

  it("돌아온 고르기에서 다시 볼 문장을 짚은 것은 그대로 보인다", async () => {
    const point = { sentenceId: "s8", word: null };
    const { view, did } = await open();
    const on = await did(passing(view), { useMaterial: "c4", isCheck: true });
    const note = await did(asking(await did(wrongOn(on))), {
      useMaterial: NOTE,
    });
    const back = await did(passing(note), { point });
    expect(back.desk?.id).toBe("c4");
    expect(back.point).toEqual(point);
  });

  it.each([
    ["later", ["c3"]],
    ["let_go", []],
  ] as const)(
    "그 차례에 %s 를 적으면 올린 것을 놓는다",
    async (decision, kept) => {
      const { view, did } = await open();
      const on = await did(passing(view), { useMaterial: "c3" });
      const note = await did(asking(await did(wrongOn(on))), {
        useMaterial: NOTE,
      });
      const next = await did(passing(note), {
        useMaterial: "c4",
        kept: { decision, whyKo: "까닭" },
      });
      expect(next.desk?.id).toBe("c4");
      expect(next.kept.map((k) => k.deskId)).toEqual(kept);
      const after = await did(fitting(next));
      expect(after.desk?.id).toBe(kept[0] ?? "c4");
    },
  );

  it("아직 답하지 않은 채 덮인 문제는 전처럼 선생님이 올린 것을 먼저 놓는다", async () => {
    const { view, did } = await open();
    const on = await did(passing(view), { useMaterial: "c3" });
    const note = await did(asking(on), { useMaterial: NOTE });
    const next = await did(passing(note), { useMaterial: "c4" });
    expect(next.desk?.id).toBe("c4");
    expect(next.kept.map((k) => k.deskId)).toEqual(["c3"]);
  });

  it("넘어가자고 하면 let_go 로 내려놓고, 다시 볼 것에 남는다", async () => {
    const { s, view, did } = await open();
    const on = await did(passing(view), { useMaterial: "c3" });
    const wrong = await did(wrongOn(on));
    const next = await did(asking(wrong, "다음 거 할래요"), {
      useMaterial: "m1",
      kept: letGo,
    });
    expect(next.desk?.id).toBe("m1");
    expect(next.kept).toEqual([]);
    const after = await did(passing(next));
    expect(after.desk?.id).toBe("m1");
    const { recap } = await s.end(after);
    expect(recap?.left).toHaveLength(1);
    expect(recap?.unfinished).toEqual([]);
  });

  it.each([
    ["아무것도 올리지 않으면", {}],
    ["놓을 수 없는 활동을 올리면", { useMaterial: "n1" }],
  ] as const)(
    "let_go 를 적고 %s 앱이 오늘 글을 놓아 넘어갈 수 있다",
    async (_, reply) => {
      const { s, view, did } = await open();
      const on = await did(passing(view), { useMaterial: "c3" });
      const wrong = await did(wrongOn(on));
      const next = await did(asking(wrong, "다음 거 할래요"), {
        ...reply,
        kept: letGo,
      });
      expect(next.desk).toMatchObject({ id: "m1", canPass: true });
      expect(next.kept).toEqual([]);
      expect(stepsOf(s, next).at(-1)?.issues.join()).toContain(
        "넘어가자고 한 문제 c3 이 책상에 남아 오늘 글(m1)을 놓았다",
      );
      const after = await did(passing(next), { useMaterial: "c4" });
      expect(after.desk?.id).toBe("c4");
      expect((await s.end(after)).recap?.left).toHaveLength(1);
    },
  );

  it("let_go 를 적지 않았거나, 같은 문제를 다시 올렸거나, 함께 마치자고 하면 문제를 그대로 둔다", async () => {
    for (const reply of [
      {},
      { useMaterial: "c3", kept: letGo },
      { done: true, kept: letGo },
    ]) {
      const { view, did } = await open();
      const on = await did(passing(view), { useMaterial: "c3" });
      const asked = await did(asking(await did(wrongOn(on))), reply);
      expect(asked.desk?.id).toBe("c3");
    }
  });

  it("끊었다가 다시 열어도 같다", async () => {
    const { s, view, did } = await open();
    const on = await did(passing(view), { useMaterial: "c3" });
    const wrong = await did(wrongOn(on));
    const note = await did(asking(wrong), { useMaterial: NOTE });
    await s.close();
    const again = await serve(
      { ...lessons, root: s.root },
      { answer: () => liveWireOf({}) },
    );
    const now = await again.state();
    expect(now.kept).toEqual(note.kept);
    const back = (await step(again, passing(now))).after;
    expect(back.desk?.id).toBe("c3");
    await step(again, wrongOn(back));
    expect(factIn(again, "지금 책상의 문제")[0]).toContain("이번이 2번째다");
  });

  it("아직 답하지 않은 문제에서 물은 때는 전과 같다", async () => {
    const { view, did } = await open();
    const on = await did(passing(view), { useMaterial: "c3" });
    const asked = await did(asking(on), { useMaterial: "m1" });
    expect(asked.desk?.id).toBe("m1");
    expect(asked.kept.map((k) => k.deskId)).toEqual(["c3"]);
  });
});

describe("선생님에게 알리는 사실", () => {
  it.each([
    ["틀림", wrongOn],
    ["모르겠어요", stuckOn],
  ])(
    "글이 함께 있다 · 글을 올리면 그대로 둔다 · 다른 것은 지켰다가 놓는다: %s",
    async (_, miss) => {
      const { s, view, did } = await open();
      const on = await did(passing(view), { useMaterial: "c3" });
      await did(asking(await did(miss(on))));
      const [line = "", ...more] = factIn(s, "지금 책상의 활동");
      expect(more).toEqual([]);
      expect(line).toMatch(/글이 이 종이에 함께 있어/);
      expect(line).toMatch(/그대로 둔다.*지켰다가.*다시 놓는다/);
      expect(line).not.toContain("지키지 않고");
    },
  );

  it("세 번 틀려 답을 들은 뒤에 고른 것도 '답이 보인 활동'이다", async () => {
    const { s, view, did } = await open();
    const on = await did(passing(view), { useMaterial: "c3" });
    const stage = on.desk?.stage;
    const answer =
      stage && stage.kind !== "write" ? (stage.choose?.answer ?? "") : "";
    expect(answer).not.toBe("");
    let now = await did(wrongOn(on));
    now = await did(wrongOn(now));
    expect(now.desk?.answerShown).toBe(false);
    now = await did(wrongOn(now), {
      help: "show_answer_next",
      lines: [{ talkKo: `답은 "${answer}"예요.`, en: "", meaningKo: "" }],
    });
    expect(now.desk).toMatchObject({ answerShown: true, done: true });
    const right = await did(fitting(now));
    expect(factIn(s, "답이 보인 활동")).toHaveLength(1);
    await did(asking(right));
    expect(factIn(s, "답이 보인 채로 한 활동")[0]).toContain("c3(");
    const { recap } = await s.end(await s.state());
    expect(recap?.items.at(-1)).toMatchObject({
      outcome: "aided",
      answerShown: true,
    });
  });
});

describe("추가 연습에서 막힌 뒤 질문했을 때", () => {
  it.each([
    [1, "오늘 글", { useMaterial: "m1" }, true],
    [2, "오늘 글", { useMaterial: "m1" }, true],
    [1, "다른 묶음의 글", { useMaterial: "n1" }, true],
    [2, "다른 묶음의 글", { useMaterial: "n1" }, true],
    [1, "만든 활동", made, false],
    [2, "만든 활동", made, false],
    [1, "쪽지", { useMaterial: NOTE }, false],
    [2, "쪽지", { useMaterial: NOTE }, false],
  ])(
    "%i번째 문항에서 %s: 묶음이 열려 있고 같은 문항으로 돌아온다",
    async (no, _, reply, stays) => {
      const { s, view, did } = await open();
      const on = await practiceAt(did, view, no);
      const id = on.desk?.id;
      const wrong = await did(wrongOn(on));
      const asked = await did(asking(wrong), reply);
      expect(asked.closeOffer).toBe(false);
      expect(asked.after?.practice?.tried).toBe(no);
      expect(asked.desk?.id === id).toBe(stays);
      let back = asked;
      if (!stays)
        back = await did(
          asked.desk?.isViewOnly ? passing(asked) : fitting(asked),
          // 돌려줄 문항이 있으면 다른 묶음의 글을 올려도 새 문항으로 대신하지 않는다
          { useMaterial: "n1" },
        );
      expect(back.desk?.id).toBe(id);
      expect(back.after?.practice?.tried).toBe(no);
      let end = await did(fitting(back));
      expect(end.closeOffer).toBe(no === 2);
      if (no === 1) {
        end = await did(asking(end), { useMaterial: "p2" });
        end = await did(fitting(end));
      }
      expect(end.closeOffer).toBe(true);
      expect((await s.end(end)).recap?.practices).toMatchObject([
        { isStopped: false, tally: { tried: 2, aided: 1, missed: 0 } },
      ]);
    },
  );

  it("막힌 마지막 문항이 덮여 있으면 새 문항을 놓지 않는다", async () => {
    const { s, view, did } = await open();
    const on = await practiceAt(did, view, 2);
    const note = await did(asking(await did(wrongOn(on))), {
      useMaterial: NOTE,
    });
    const back = await did(passing(note), { useMaterial: "p3" });
    expect(factIn(s, "마친 뒤")[0]).toContain("새 물음을 올리지 않는다");
    expect(back.desk?.id).toBe(on.desk?.id);
  });

  it("넘어가자고 하면 첫 문항에서는 다음 문항으로 가고, 마지막 문항에서는 묶음이 끝난다", async () => {
    const a = await open();
    const first = await practiceAt(a.did, a.view, 1);
    const next = await a.did(asking(await a.did(wrongOn(first)), "다음 거요"), {
      useMaterial: "p2",
      kept: letGo,
    });
    expect(next.desk?.id).toBe("p2");
    expect(next.kept).toEqual([]);
    expect((await a.did(fitting(next))).closeOffer).toBe(true);

    for (const reply of [{}, { useMaterial: "p3" }, { useMaterial: NOTE }]) {
      const b = await open();
      const last = await practiceAt(b.did, b.view, 2);
      const over = await b.did(
        asking(await b.did(wrongOn(last)), "그만 넘어가요"),
        { ...reply, kept: letGo },
      );
      expect(over.closeOffer).toBe(true);
      expect(over.kept).toEqual([]);
    }
  });

  it.each(["same", "new"] as const)(
    "첫 문항(%s)에서 let_go 만 적어도 오늘 글을 거쳐 다음 문항으로 간다",
    async (from) => {
      const { view, did } = await open();
      let on = await did(passing(view), { done: true });
      on = await did(practising(on, from));
      if (on.desk?.stage.kind === "story") on = await did(passing(on));
      const left = await did(asking(await did(wrongOn(on)), "다음 거요"), {
        kept: letGo,
      });
      expect(left.desk?.id).toBe("m1");
      expect(left.closeOffer).toBe(false);
      const next = await did(passing(left));
      expect(next.desk?.isViewOnly).toBe(false);
      expect(next.desk?.id).not.toBe(on.desk?.id);
      expect(next.desk?.story).toEqual(on.desk?.story);
    },
  );

  it("덮인 채로 끊었다가 다시 열어도 묶음이 열려 있다", async () => {
    const { s, view, did } = await open();
    const on = await practiceAt(did, view, 2);
    const note = await did(asking(await did(stuckOn(on))), {
      useMaterial: NOTE,
    });
    await s.close();
    const again = await serve(
      { ...lessons, root: s.root },
      { answer: () => liveWireOf({}) },
    );
    const now = await again.state();
    expect(now.after).toEqual(note.after);
    expect(now.closeOffer).toBe(false);
    const back = (await step(again, passing(now))).after;
    expect(back.desk?.id).toBe(on.desk?.id);
    expect((await step(again, fitting(back))).after.closeOffer).toBe(true);
  });
});
