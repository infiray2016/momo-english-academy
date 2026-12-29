import { afterEach, describe, expect, it, vi } from "vitest";
import {
  type AfterStep,
  afterOf,
  chosenOf,
  fillingOf,
  setsOf,
} from "@/core/tutor/reading/after";
import type {
  LiveAct,
  LiveParent,
  LiveView,
} from "@/core/tutor/reading/contract";
import { inBasePack } from "../fixtures/tutor/engine/base-pack";
import type { NewStory } from "../fixtures/tutor/engine/base-practice";
import {
  afterReplyOf,
  liveWireOf,
} from "../fixtures/tutor/engine/fake-teacher";
import { type Prepared, STORY } from "../fixtures/tutor/engine/past-material";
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

vi.mock("../fixtures/tutor/engine/base-practice", async (original) => {
  const real =
    await original<typeof import("../fixtures/tutor/engine/base-practice")>();
  const { MATERIALS } = await import("../fixtures/tutor/engine/base-material");
  const none = { build: null, compare: null, speak: null, note: null };
  const pick = (id: string, story: NewStory["paper"]["stage"] | null) =>
    ({
      id,
      nameKo: `물음 ${id}`,
      category: "comprehension",
      stage: {
        kind: "choose",
        taskKo: `${id} 의 물음이에요. 골라 봐요.`,
        story: story && story.kind !== "write" ? story.story : null,
        find: null,
        choose: {
          stemEn: null,
          stemKo: "",
          options: [`${id} 의 답`, `${id} 의 다른 것`],
          answer: `${id} 의 답`,
        },
        ...none,
      },
    }) as Prepared;
  const storyOf = (id: "n1" | "n2", who: string): NewStory => {
    const paper: Prepared = {
      id,
      nameKo: "새 이야기 읽기",
      category: "other",
      stage: {
        kind: "story",
        taskKo: "혼자 읽어 봐요.",
        story: {
          title: `${who} Story`,
          sentences: [
            {
              id: "s1",
              en: `${who} runs in the park.`,
              ko: "공원에서 달려요.",
            },
            { id: "s2", en: `${who} sees a dog.`, ko: "개를 봐요." },
          ],
          glossary: [{ en: "park", ko: "공원" }],
        },
        find: null,
        choose: null,
        ...none,
      },
    };
    return {
      id,
      aboutKo: `${who} 이야기`,
      paper,
      items: ["a", "b", "c"].map((c, i) => ({
        ...pick(`${id}${c}`, paper.stage),
        answerLineId: i === 0 ? "s1" : "s2",
      })),
    };
  };
  const MORE_ITEMS = ["p1", "p2", "p3"].map((id) => pick(id, null));
  const NEW_STORIES = [storyOf("n1", "Anna"), storyOf("n2", "Ben")];
  const link = (
    story: string,
    use: string,
    answerKey: string,
    ...tells: string[]
  ) => ({ story, use, kind: "content", answerKey, tells });
  return {
    ...real,
    PRACTICE: { size: 2, sets: 2 },
    MORE_ITEMS,
    NEW_STORIES,
    LINKS: {
      m2: link("main", "check", "bus"),
      m4: link("main", "check", "bus"),
      m3: link("main", "check", "milk"),
      m20: link("main", "check", "bed"),
      p1: link("main", "more", "one"),
      // p2 를 보면 m3 의 답을 알 수 있다
      p2: link("main", "more", "two", "milk"),
      // p3 의 답은 이미 낸 m2 와 같다
      p3: link("main", "more", "bus"),
      n1a: link("n1", "more", "a"),
      n1b: link("n1", "more", "b"),
      n1c: link("n1", "more", "c"),
      n2a: link("n2", "more", "a"),
      n2b: link("n2", "more", "b"),
      n2c: link("n2", "more", "c"),
    },
    ASK_CARDS_KO: ["준비 하나", "준비 둘", "준비 셋"],
    SHELF_ITEMS: [
      ...MATERIALS,
      ...MORE_ITEMS,
      ...NEW_STORIES.flatMap(({ paper, items }) => [paper, ...items]),
    ],
  };
});
afterEach(closeAll);

const ASKS = ["질문 하나", "질문 둘", "질문 셋"];
const CHECK = liveWireOf({ useMaterial: "m2", isCheck: true });
const OFFER = liveWireOf({ done: true, askExamples: ASKS });
const talk = (view: LiveView, text: string, cardKo?: string): LiveAct => ({
  kind: "talk",
  text,
  ...(cardKo === undefined ? {} : { cardKo }),
  ...at(view),
});
const stuck = (view: LiveView): LiveAct => ({ kind: "stuck", ...at(view) });
/** 고르기 활동의 틀린 답. */
const wrong = (view: LiveView) => {
  const stage = view.desk?.stage;
  const choose = stage && stage.kind !== "write" ? stage.choose : null;
  return fitting(
    view,
    choose?.options.find((o) => o !== choose.answer),
  );
};
/** no 번째 호출에 보낸 대화. */
const sentIn = (s: Served, no: number) =>
  (s.calls.at(no)?.body as Body | undefined)?.messages ?? [];
const contentOf = (s: Served) => sentIn(s, -1).at(-1)?.content ?? "";
const afterLineOf = (s: Served) =>
  contentOf(s)
    .split("\n")
    .find((l) => l.startsWith("- 마친 뒤:"));
const chainOf = (s: Served, view: LiveView) =>
  JSON.parse(readIn(s, view, "chains/lesson.json"));
const issuesOf = (s: Served, view: LiveView): string[] =>
  chainOf(s, view).steps.at(-1).issues;

/** 읽고, 확인 물음 m2 를 하나 하고, 선생님이 맺기를 권한 데까지(차례 2, 호출 2). 그 뒤는 later 가 차례로 답하고, 다 쓰면 대본이 답한다. */
async function finished({
  later = [],
  isWrong = false,
  parent,
}: {
  later?: readonly ReturnType<typeof liveWireOf>[];
  isWrong?: boolean;
  parent?: LiveParent;
} = {}) {
  const replies = [CHECK, OFFER, ...later];
  const answer: Answer = ({ step }) => replies[step - 1];
  const s = await serve({}, { answer });
  const open = await s.start(null, parent);
  const onCheck = (await step(s, fitting(open))).after;
  const view = (await step(s, isWrong ? wrong(onCheck) : fitting(onCheck)))
    .after;
  expect(s.calls).toHaveLength(2);
  return { s, view, answer };
}
/** 입력 하나를 내고, 호출이 정확히 하나 늘었는지 본다. */
async function once(s: Served, act: LiveAct) {
  const before = s.calls.length;
  const { after } = await step(s, act);
  expect(s.calls).toHaveLength(before + 1);
  return after;
}

describe("기본 수업을 마친 뒤에 고르는 것", () => {
  it("선생님이 맺기를 권하기 전에는 없고, 권하면 두 쪽의 문제 수와 질문 예시가 온다", async () => {
    const s = await serve({}, { answer: () => CHECK });
    expect((await s.start()).after).toBeNull();
    const { view } = await finished();
    expect(view).toMatchObject({
      closeOffer: true,
      after: {
        baseDoneAt: 2,
        practice: null,
        more: {
          same: { count: 2, blockedKo: null },
          new: { count: 2, blockedKo: null },
          recommend: "new",
        },
        askCards: ASKS,
      },
    });
  });

  it("읽기 확인에서 틀렸으면 지금 읽은 이야기를 권한다", async () => {
    const { view } = await finished({ isWrong: true });
    expect(view.after?.more?.recommend).toBe("same");
    expect(view.after?.more?.whyKo).toContain("헷갈린 곳");
  });

  it("확인으로 표시한 물음을 하나도 해 보지 않았으면 수업에서 틀리거나 모른다고 한 것으로 권하는 쪽을 정한다", async () => {
    const recommendAfter = async (
      act: (view: LiveView) => LiveAct,
      isCheck: boolean,
    ) => {
      const replies = [
        liveWireOf({ useMaterial: "m2" }),
        // 막힌 문제는 맞힐 때까지 책상에 남는다
        ...(act === fitting ? [] : [liveWireOf({})]),
        liveWireOf({ useMaterial: "m3", isCheck }),
        OFFER,
      ];
      const s = await serve({}, { answer: ({ step }) => replies[step - 1] });
      let now = await once(s, fitting(await s.start()));
      now = await once(s, act(now));
      if (act !== fitting) now = await once(s, fitting(now));
      now = await once(s, fitting(now));
      const { recommend, whyKo } = now.after?.more ?? {};
      return { recommend, whyKo };
    };
    const hard = {
      recommend: "same",
      whyKo: "헷갈린 곳이 있었으니, 이 이야기를 한 번 더 보면 좋아요.",
    };
    expect(await recommendAfter(wrong, false)).toEqual(hard);
    expect(await recommendAfter(stuck, false)).toEqual(hard);
    expect(await recommendAfter(fitting, false)).toEqual({
      recommend: "new",
      whyKo: "오늘 읽은 방법으로 새 이야기도 읽어 볼 수 있어요.",
    });
    // 확인을 해 보았으면 확인의 결과가 먼저다
    expect(await recommendAfter(wrong, true)).toEqual({
      recommend: "new",
      whyKo: "이 이야기를 잘 읽었으니, 새 이야기도 읽어 볼 만해요.",
    });
  });

  it("더 풀다가 틀린 것은 권하는 쪽을 바꾸지 않는다", async () => {
    const { s, view } = await finished({ later: [], isWrong: false });
    let now = await once(s, practising(view, "same"));
    now = await once(s, wrong(now));
    expect(now.after?.more?.recommend).toBe("new");
  });

  it("부모님이 더 풀기를 꺼 두었으면 고를 문제가 없고, 보내도 받지 않는다. 질문은 그대로 할 수 있다", async () => {
    const { s, view } = await finished({
      parent: { checkBase: 5, allowMore: false },
    });
    expect(view.after?.more).toBeNull();
    expect(view.closeOffer).toBe(true);
    expect((await s.post("/api/act", practising(view, "same"))).status).toBe(
      409,
    );
    expect(s.calls).toHaveLength(2);
    expect((await once(s, talk(view, "질문이요"))).closeOffer).toBe(true);
    const end = await s.end(await s.state());
    expect(end.recap?.parent).toEqual({ checkBase: 5, allowMore: false });
  });

  it("마치기 전에는 더 풀기를 받지 않고, 상태가 그대로다", async () => {
    const s = await serve({}, { answer: () => CHECK });
    const open = await s.start();
    expect((await s.post("/api/act", practising(open, "new"))).status).toBe(
      409,
    );
    expect(await s.state()).toEqual(open);
    expect(s.calls).toHaveLength(0);
  });

  it("부모 설정의 기준 수가 읽기 확인의 사실에 적히고", async () => {
    const { s } = await finished({
      parent: { checkBase: 7, allowMore: true },
    });
    expect(contentOf(s)).toContain(
      "\n- 읽기 확인: 네가 읽기 확인으로 표시해 낸 물음은 지금까지 1개다(m2). 기준 수는 7개다.",
    );
  });
});

describe("추가 연습의 묶음", () => {
  it("지금 읽은 이야기: 두 묶음을 끝까지 하면 그쪽은 다 푼 것이 되고, 입력마다 호출은 하나다", async () => {
    const { s, view } = await finished();
    const first = await once(s, practising(view, "same"));
    expect(first).toMatchObject({
      closeOffer: false,
      desk: { id: "p1", done: false },
      after: { practice: { no: 1, from: "same", size: 2, tried: 0 } },
    });
    // 답이 이미 나온 p3 과 m4 는 목록에 없다
    expect(afterLineOf(s)).toContain(
      "쓸 수 있는 준비된 물음: p1, p2, m3, m20.",
    );
    const second = await once(s, fitting(first));
    expect(second).toMatchObject({
      closeOffer: false,
      desk: { id: "p2" },
      after: { practice: { tried: 1 } },
    });
    const done = await once(s, fitting(second));
    expect(afterLineOf(s)).toContain("이번 입력으로 묶음이 끝났으니");
    expect(done).toMatchObject({
      closeOffer: true,
      // p2 가 답을 알려 준 m3 이 빠져 하나만 남았다
      after: { practice: null, more: { same: { count: 1 } } },
    });
    const third = await once(s, practising(done, "same"));
    expect(third).toMatchObject({
      desk: { id: "m20" },
      after: { practice: { no: 2, size: 1 } },
    });
    const over = await once(s, fitting(third));
    expect(over.closeOffer).toBe(true);
    expect(over.after?.more).toMatchObject({
      same: { count: 0, blockedKo: "이 이야기로 풀 문제는 다 풀었어요." },
      recommend: "new",
    });
    expect((await s.post("/api/act", practising(over, "same"))).status).toBe(
      400,
    );
    expect((await s.state()).turn).toBe(over.turn);
  });

  it("묶음의 수를 다 썼는데 문항이 남았으면 다 풀었다고 하지 않고, 오늘은 여기까지라고 적는다", async () => {
    // 도중에 그만두면 하지 않은 문항이 남는다
    const { s, view } = await finished({
      later: [
        liveWireOf({ useMaterial: "p1" }),
        OFFER,
        liveWireOf({ useMaterial: "p2" }),
        OFFER,
      ],
    });
    let now = view;
    for (let no = 1; no <= 2; no++) {
      now = await once(s, practising(now, "same"));
      now = await once(s, talk(now, "이제 그만할래요"));
      expect(now.after?.practice).toBeNull();
    }
    expect(now.after?.more).toMatchObject({
      same: { count: 0, blockedKo: "이 이야기 문제는 오늘 여기까지예요." },
      recommend: "new",
      whyKo: "이 이야기 문제는 오늘 여기까지니, 새 이야기로 해 볼 수 있어요.",
    });
    expect((await s.post("/api/act", practising(now, "same"))).status).toBe(
      400,
    );
  });

  it("새 이야기: 글을 먼저 놓고, 읽은 뒤에 그 글의 문제를 낸다. 둘째 묶음은 다른 글이고, 둘 다 하면 남지 않는다", async () => {
    const { s, view } = await finished();
    let now = view;
    for (const id of ["n1", "n2"]) {
      now = await once(s, practising(now, "new"));
      expect(now).toMatchObject({
        desk: { id, isNewStory: true, isViewOnly: true },
        after: { practice: { from: "new", tried: 0 } },
      });
      now = await once(s, passing(now));
      expect(contentOf(s)).toContain("'계속해요'");
      expect(now.desk).toMatchObject({ id: `${id}a` });
      expect(now.desk?.story?.title).not.toBe(STORY.title);
      now = await once(s, fitting(now));
      now = await once(s, fitting(now));
      expect(now.closeOffer).toBe(true);
    }
    expect(now.after?.more).toMatchObject({
      new: { count: 0, blockedKo: "준비한 새 이야기를 다 읽었어요." },
      recommend: "same",
    });
    // 새 글을 읽은 뒤에 오늘 글의 문제를 고르면 오늘 글이 함께 놓인다
    now = await once(s, practising(now, "same"));
    expect(now.desk?.id).toBe("p1");
    expect(now.desk?.story?.title ?? STORY.title).toBe(STORY.title);
    const end = await s.end(now);
    expect(end.recap?.practices).toMatchObject([
      {
        no: 1,
        from: "new",
        storyTitle: "Anna Story",
        size: 2,
        tally: { tried: 2, unaided: 2, aided: 0, missed: 0 },
        isStopped: false,
      },
      { no: 2, storyTitle: "Ben Story", isStopped: false },
      { no: 3, from: "same", storyTitle: STORY.title, isStopped: true },
    ]);
  });

  it("새 글과 문항의 전문은 처음 쓰는 차례에만 보낸다", async () => {
    const { s, view } = await finished();
    const read = await once(s, practising(view, "new"));
    expect(afterLineOf(s)).toContain("먼저 올릴 새 글: n1.");
    expect(afterLineOf(s)).toContain("이번 차례에는 새 글을 올린다.");
    expect(contentOf(s)).toContain("처음 쓰는 재료는 다음과 같다.");
    expect(contentOf(s).match(/Anna runs in the park\./g)).toHaveLength(1);
    await once(s, passing(read));
    expect(contentOf(s)).not.toContain("처음 쓰는 재료는");
    // 수업을 여는 글에는 추가 연습의 글이 없다
    expect(sentIn(s, 0)[0]?.content).not.toContain("Anna");
  });

  it("틀리거나 모른다고 해도 기본 수업을 마친 것과 읽기 확인의 셈은 그대로다", async () => {
    const { s, view } = await finished();
    let now = await once(s, practising(view, "same"));
    now = await once(s, wrong(now));
    expect(now.after).toMatchObject({ baseDoneAt: 2, practice: { tried: 1 } });
    // 같은 문항을 다시 해도 한 문제다
    now = await once(s, fitting(now));
    expect(now.after?.practice?.tried).toBe(1);
    now = await once(s, stuck(now));
    // 모른다고 한 문항은 맞힐 때까지 책상에 남는다
    expect(now.closeOffer).toBe(false);
    now = await once(s, fitting(now));
    expect(now.closeOffer).toBe(true);
    const { recap } = await s.end(now);
    expect(recap).toMatchObject({
      endedBy: "teacher",
      base: {
        doneAt: 2,
        check: { tried: 1, unaided: 1, aided: 0, missed: 0 },
      },
      practices: [
        {
          tally: { tried: 2, unaided: 0, aided: 2, missed: 0 },
          isStopped: false,
        },
      ],
    });
  });

  it("도중에 끝내도 한 것은 남고, 하지 않은 문항은 하다가 만 활동으로 세지 않는다", async () => {
    const { s, view } = await finished();
    let now = await once(s, practising(view, "same"));
    now = await once(s, fitting(now));
    expect(now.desk?.id).toBe("p2");
    const end = await s.end(now);
    expect(s.calls).toHaveLength(4);
    expect(end.recap).toMatchObject({
      endedBy: "teacher",
      base: { doneAt: 2, check: { tried: 1, unaided: 1 } },
      practices: [{ tally: { tried: 1, unaided: 1 }, isStopped: true }],
      unfinished: [],
    });
    expect(end.recap?.items.map((i) => [i.deskId, i.part?.kind])).toEqual([
      ["m1", "teach"],
      ["m2", "check"],
      ["p1", "practice"],
    ]);
  });

  it("아이가 그만하고 싶다고 해 선생님이 맺기를 권하면 묶음이 거기서 끝난다", async () => {
    const { s, view } = await finished({
      later: [liveWireOf({ useMaterial: "p1" }), OFFER],
    });
    const now = await once(s, practising(view, "same"));
    const after = await once(s, talk(now, "이제 그만할래요"));
    expect(after).toMatchObject({
      closeOffer: true,
      after: { practice: null },
    });
    const { recap } = await s.end(after);
    // 묶음 안에서 쓴 말은 맺은 뒤의 질문이 아니다
    expect(recap).toMatchObject({
      practices: [{ isStopped: true, tally: { tried: 0 } }],
      asks: [],
      unfinished: [],
    });
  });

  it("고른 입력에 응답이 없어 이어 가면 앱이 첫 문항을 놓는다. 호출은 늘지 않는다", async () => {
    const { s, view } = await finished();
    await s.plan(view, "hang");
    await s.post("/api/act", practising(view, "same"));
    const now = await s.until(() => s.calls.length === 3);
    const back = await s.hold("skip", await s.hold("cancel", now));
    expect(back).toMatchObject({
      phase: "child",
      closeOffer: false,
      desk: { id: "p1", done: false },
      after: { practice: { no: 1, tried: 0 } },
    });
    expect(s.calls).toHaveLength(3);
    await once(s, fitting(back));
    expect(contentOf(s)).toContain("응답 없이 이어 가며 앱이");
  });

  it("서버를 다시 켜도 묶음의 자리와 고를 것이 같다", async () => {
    const { s, view, answer } = await finished();
    const now = await once(s, practising(view, "new"));
    await s.close();
    const again = await serve({ root: s.root }, { answer });
    expect(await again.state()).toEqual({ ...now, resumed: true });
    const next = (await step(again, passing(now))).after;
    expect(next.desk?.id).toBe("n1a");
  });
});

describe("선생님이 올린 것을 앱이 가른다", () => {
  it("쓸 수 없는 문항이나 빈 응답이면 쓸 수 있는 것을 놓고, 기록에 남기고, 다시 부르지 않는다", async () => {
    const { s, view } = await finished({
      later: [liveWireOf({ useMaterial: "m4" })],
    });
    const now = await once(s, practising(view, "same"));
    expect(now.desk?.id).toBe("p1");
    expect(issuesOf(s, now).join()).toContain("쓸 수 없는 활동(m4)");
    await once(s, fitting(now));
    expect(afterLineOf(s)).toContain("앱이 p1 을 놓았다");

    const empty = await finished({ later: [liveWireOf({})] });
    const put = await once(empty.s, practising(empty.view, "new"));
    expect(put.desk?.id).toBe("n1");
    expect(issuesOf(empty.s, put).join()).toContain("올린 활동이 없어");
  });

  it("읽기 확인의 표시가 빠졌거나 물음 없이 붙었으면 짐작해 채우지 않고 기록에만 남긴다", async () => {
    const replies = [
      liveWireOf({ isCheck: true }),
      liveWireOf({ useMaterial: "m2" }),
      OFFER,
    ];
    const s = await serve({}, { answer: ({ step }) => replies[step - 1] });
    let now = await once(s, talk(await s.start(), "안녕하세요"));
    expect(issuesOf(s, now).join()).toContain("올린 물음이 없어 표시를");
    now = await once(s, fitting(now));
    now = await once(s, fitting(now));
    expect(issuesOf(s, now).join()).toContain(
      "읽기 확인을 하나도 하지 않은 채",
    );
    const { recap } = await s.end(now);
    expect(recap?.base).toMatchObject({ doneAt: 3, check: { tried: 0 } });
    expect(recap?.items.at(-1)?.part).toEqual({ kind: "teach" });
  });

  it("확인에 쓸 수 있는 물음을 표시 없이 냈으면 확인으로 낸 물음이 0개라고 알린다. 그런 물음을 내기 전에는 알리지 않는다", async () => {
    const replies = [
      liveWireOf({}),
      liveWireOf({ useMaterial: "m3" }),
      liveWireOf({ useMaterial: "m2", isCheck: true }),
      OFFER,
    ];
    const s = await serve({}, { answer: ({ step }) => replies[step - 1] });
    let now = await once(s, talk(await s.start(), "안녕하세요"));
    now = await once(s, fitting(now));
    expect(contentOf(s)).not.toContain("\n- 읽기 확인:");
    now = await once(s, fitting(now));
    expect(contentOf(s)).toContain(
      "\n- 읽기 확인: 네가 읽기 확인으로 표시해 낸 물음은 지금까지 0개다. 기준 수는 3개다.",
    );
    now = await once(s, fitting(now));
    expect(contentOf(s)).toContain("지금까지 1개다(m2).");
    // 기본 수업을 마친 뒤에는 알리지 않는다
    await once(s, talk(now, "질문이요"));
    expect(contentOf(s)).not.toContain("\n- 읽기 확인:");
  });

  it("확인 물음에서 '모르겠어요'만 눌렀어도 확인을 해 본 것이다", async () => {
    const replies = [CHECK, OFFER];
    const s = await serve({}, { answer: ({ step }) => replies[step - 1] });
    let now = await once(s, fitting(await s.start()));
    now = await once(s, stuck(now));
    expect(issuesOf(s, now)).toEqual([]);
    const { recap } = await s.end(now);
    expect(recap?.base?.check).toMatchObject({ tried: 1, missed: 1 });
  });

  it("새 글을 읽는 중에 문항을 올리면, 준비된 것이든 만든 것이든 글을 그대로 두고 다 읽은 뒤에 문항을 놓는다", async () => {
    const made = liveWireOf({
      stage: {
        kind: "find",
        taskKo: null,
        story: null,
        find: { questionKo: "개를 보는 문장을 찾아 눌러요.", answerId: "s2" },
        choose: null,
        build: null,
        compare: null,
        speak: null,
        note: null,
      },
      demand: "sentence",
    });
    const { s, view } = await finished({
      later: [
        liveWireOf({ useMaterial: "n1" }),
        liveWireOf({
          useMaterial: "n1b",
          point: { sentenceId: "s2", word: null },
        }),
        made,
        liveWireOf({ useMaterial: "m18" }),
        liveWireOf({ useMaterial: "n1b" }),
        liveWireOf({ useMaterial: "n1b" }),
      ],
    });
    const paper = await once(s, practising(view, "new"));
    let now = await once(s, talk(paper, "park가 뭐예요?"));
    expect(now.desk).toEqual(paper.desk);
    expect(now.point).toBeNull();
    expect(issuesOf(s, now).join()).toContain(
      "아이가 새 글(n1)을 아직 다 읽지 않아 올린 물음(n1b)을 놓지 않았다",
    );
    now = await once(s, stuck(now));
    expect(now.desk).toEqual(paper.desk);
    expect(issuesOf(s, now).join()).toContain("아직 다 읽지 않아");
    // 글 위에 쪽지를 덮은 것은 문항이 아니다. 쪽지를 넘기면 읽던 글로 돌아간다
    now = await once(s, talk(now, "s가 왜 붙어요?"));
    expect(now.desk?.id).toBe("m18");
    now = await once(s, passing(now));
    expect(afterLineOf(s)).toContain("'계속해요'가 아직 너에게 오지 않았다");
    expect(now.desk?.id).toBe("n1");
    now = await once(s, passing(now));
    expect(now.desk?.id).toBe("n1b");
  });

  it("새 글을 읽기 전에 그 문항을 올리면 글을 먼저 놓는다", async () => {
    const { s, view } = await finished({
      later: [liveWireOf({ useMaterial: "n1b" })],
    });
    expect((await once(s, practising(view, "new"))).desk?.id).toBe("n1");
  });

  it("묶음 밖에서 추가 연습의 문항을 올리면 놓지 않는다", async () => {
    const { s, view } = await finished({
      later: [liveWireOf({ useMaterial: "p1" })],
    });
    const now = await once(s, talk(view, "왜요?"));
    expect(now.desk).toEqual(view.desk);
    expect(now.closeOffer).toBe(true);
    expect(issuesOf(s, now).join()).toContain("묶음 밖");
  });

  it("이미 읽은 새 글은 묶음 밖 · 끝나는 차례 · 다른 묶음에서도 놓고, 그 글의 문장을 짚는다. 읽지 않은 새 글은 놓지 않는다", async () => {
    const paper = (id: string, more = {}) =>
      liveWireOf({
        useMaterial: id,
        point: { sentenceId: "s2", word: null },
        ...more,
      });
    const { s, view } = await finished({
      later: [
        ...["n1", "n1a", "n1b"].map((id) => liveWireOf({ useMaterial: id })),
        // 묶음이 끝나는 차례
        paper("n1"),
        // 묶음 밖의 질문
        liveWireOf({ useMaterial: "m1" }),
        paper("n1"),
        paper("n2"),
        // 오늘 글의 묶음 안에서 받은 물음
        liveWireOf({ useMaterial: "p1" }),
        paper("n1"),
        liveWireOf({}),
      ],
    });
    let now = await once(s, practising(view, "new"));
    now = await once(s, passing(now));
    now = await once(s, fitting(now));
    now = await once(s, fitting(now));
    const onPaper = {
      desk: { id: "n1", story: { title: "Anna Story" } },
      point: { sentenceId: "s2" },
    };
    expect(now).toMatchObject({ ...onPaper, closeOffer: true });
    now = await once(s, talk(now, "오늘 글이 뭐였죠?"));
    expect(now.desk?.id).toBe("m1");
    now = await once(s, talk(now, "Anna는 뭘 봤어요?"));
    expect(now).toMatchObject({ ...onPaper, closeOffer: true });
    expect(issuesOf(s, now)).toEqual([]);

    now = await once(s, talk(now, "다른 글도 있어요?"));
    // n2 를 두고 짚은 s2 를 n1 에 그리지 않는다
    expect(now).toMatchObject({ desk: { id: "n1" }, point: null });
    expect(issuesOf(s, now).join()).toContain("묶음 밖");
    expect(issuesOf(s, now).join()).toContain("짚은 곳(s2)을 버렸다");

    now = await once(s, practising(now, "same"));
    // 버린 것을 선생님도 다음 차례에 안다
    expect(contentOf(s)).toContain("- 짚기: 지난 차례에 짚은 곳(s2)은");
    expect(now.desk?.id).toBe("p1");
    now = await once(s, talk(now, "Anna는 뭘 봤어요?"));
    expect(now).toMatchObject({
      ...onPaper,
      after: { practice: { tried: 0 } },
    });
    now = await once(s, passing(now));
    // 덮였던 문항으로 돌아간다
    expect(now.desk?.id).toBe("p1");
  });

  it("앱이 대신 놓은 종이에는 선생님이 짚은 곳을 그리지 않는다", async () => {
    const point = { sentenceId: "s2", word: null };
    for (const reply of [
      liveWireOf({ point }),
      liveWireOf({ useMaterial: "m4", point }),
    ])
      for (const from of ["new", "same"] as const) {
        const { s, view } = await finished({ later: [reply] });
        const now = await once(s, practising(view, from));
        expect(now.desk?.id).toBe(from === "new" ? "n1" : "p1");
        expect(now.point).toBeNull();
        expect(issuesOf(s, now).join()).toContain("짚은 곳(s2)을 버렸다");
      }
    // 고른 것이 그대로 놓였으면 짚은 곳도 그대로다
    const { s, view } = await finished({
      later: [liveWireOf({ useMaterial: "n1", point })],
    });
    const now = await once(s, practising(view, "new"));
    expect(now.point).toMatchObject({ sentenceId: "s2" });
  });

  it("묶음을 끝낸 입력에 새 문항을 올리면 놓지 않고 고르는 종이로 간다", async () => {
    const { s, view } = await finished({
      later: ["p1", "p2", "m20"].map((id) => liveWireOf({ useMaterial: id })),
    });
    let now = await once(s, practising(view, "same"));
    now = await once(s, fitting(now));
    now = await once(s, fitting(now));
    expect(now).toMatchObject({ desk: { id: "p2" }, closeOffer: true });
    expect(issuesOf(s, now).join()).toContain("끝나는 차례");
  });

  it("고르기 전에 하던 활동은 묶음이 도는 동안 끼어들지 않고, 끝난 뒤에도 하다가 만 활동으로 남는다", async () => {
    const replies = [CHECK, OFFER];
    const s = await serve({}, { answer: ({ step }) => replies[step - 1] });
    const onCheck = (await step(s, fitting(await s.start()))).after;
    let now = (await step(s, talk(onCheck, "그만할래요"))).after;
    expect(now).toMatchObject({ desk: { id: "m2" }, closeOffer: true });
    now = await once(s, practising(now, "same"));
    expect(now.desk?.id).toBe("p1");
    now = await once(s, fitting(now));
    now = await once(s, fitting(now));
    expect(now.closeOffer).toBe(true);
    const { recap } = await s.end(now);
    expect(recap?.unfinished.map((u) => u.deskId)).toEqual(["m2"]);
    expect(recap?.base?.check.tried).toBe(0);
  });
});

describe("기록의 가름", () => {
  it("맺은 뒤의 질문은 카드 그대로 · 고침 · 직접으로 갈라 적고, 보낸 카드는 다시 보이지 않는다", async () => {
    const { s, view } = await finished();
    let now = await once(s, talk(view, "질문 하나", "질문 하나"));
    expect(now.closeOffer).toBe(true);
    expect(now.after?.askCards.length).toBeGreaterThanOrEqual(3);
    expect(now.after?.askCards).not.toContain("질문 하나");
    const [card = ""] = now.after?.askCards ?? [];
    now = await once(s, talk(now, `${card} 또요`, card));
    now = await once(s, talk(now, "제 질문이에요"));
    // 그때의 카드에 없는 글이면 직접 쓴 것이다
    now = await once(s, talk(now, "다른 말", "없던 카드"));
    const { recap } = await s.end(now);
    expect(recap?.asks?.map((a) => [a.turn, a.from])).toEqual([
      [3, "card"],
      [4, "edited"],
      [5, "own"],
      [6, "own"],
    ]);
  });

  it("선생님이 내어 준 말을 누른 것은 아이가 한 질문으로 적지 않고, 아이의 말에는 남긴다", async () => {
    const replies = [
      CHECK,
      liveWireOf({
        done: true,
        askExamples: ASKS,
        offers: ["다시 읽어 주세요"],
      }),
    ];
    const s = await serve({}, { answer: ({ step }) => replies[step - 1] });
    let now = await once(s, fitting(await s.start()));
    now = await once(s, fitting(now));
    now = await once(s, {
      kind: "talk",
      text: "다시 읽어 주세요",
      isOffer: true,
      ...at(now),
    });
    now = await once(s, talk(now, "제 질문이에요"));
    const { recap } = await s.end(now);
    expect(recap?.asks?.map((a) => a.text)).toEqual(["제 질문이에요"]);
    expect(recap?.talks).toEqual(["다시 읽어 주세요", "제 질문이에요"]);
  });

  it("선생님이 예시를 적지 않았으면 준비된 것으로 셋을 채운다", async () => {
    const replies = [CHECK, liveWireOf({ done: true, askExamples: ["하나"] })];
    const s = await serve({}, { answer: ({ step }) => replies[step - 1] });
    const now = (await step(s, fitting(await s.start()))).after;
    const { after } = (await step(s, fitting(now))).after;
    expect(after?.askCards).toEqual(["하나", "준비 하나", "준비 둘"]);
  });

  it("새 글이 놓인 것은 도움이 아니고, 선생님이 답이 든 문장을 먼저 읽어 주면 도움이다", async () => {
    const told = liveWireOf({
      lines: [
        { talkKo: "", en: "Anna runs in the park.", meaningKo: "달려요." },
      ],
      useMaterial: "n1a",
    });
    const { s, view } = await finished({
      later: [liveWireOf({ useMaterial: "n1" }), told],
    });
    let now = await once(s, practising(view, "new"));
    now = await once(s, passing(now));
    now = await once(s, fitting(now));
    now = await once(s, fitting(now));
    const { recap } = await s.end(now);
    expect(recap?.items.slice(-2).map((i) => [i.deskId, i.outcome])).toEqual([
      ["n1a", "aided"],
      ["n1b", "unaided"],
    ]);
  });

  it("더 풀기를 골라 낸 입력에는 아이가 쓴 말이 없고, 아이의 말로 세지 않는다", async () => {
    const { s, view } = await finished();
    const now = await once(s, practising(view, "same"));
    expect(contentOf(s)).toContain(
      "아이가 '문제 더 풀래요'를 누르고 '지금 읽은 이야기로 더 연습하기'를 골랐다.",
    );
    const { recap } = await s.end(now);
    expect(recap?.talks).toEqual([]);
  });
});

describe("시험용 대본의 마친 뒤", () => {
  it("'마친 뒤' 줄이 없으면 대본을 바꾸지 않는다", () => {
    expect(afterReplyOf("[앱] 방금 아이가 한 것: …")).toBeNull();
  });
});

describe("걸음에서 셈하는 것", () => {
  it("아무 걸음도 없으면 묶음도 고를 것도 없다", () => {
    expect(setsOf([])).toEqual([]);
    expect(afterOf([], { allowMore: true })).toBeNull();
  });
  it("묶음이 없으면 선생님이 고른 오늘 글의 활동을 그대로 놓고, 대신 놓을 것도 없다", () => {
    const now = {
      turn: 1,
      desk: { id: "m1", done: false },
      deskAfter: { id: "m1", done: false },
      event: { did: false, act: { type: "read" } },
      input: { kind: "seen" },
    } as unknown as AfterStep;
    expect(chosenOf([], now, { useMaterial: "m3", done: false })).toEqual({
      stage: null,
      useMaterial: "m3",
      issue: null,
    });
    expect(fillingOf([], now, { done: false })).toBeNull();
  });
});
