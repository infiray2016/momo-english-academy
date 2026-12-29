// 추가 연습의 새 글에서 선생님이 답을 먼저 말한 뒤 맞힌 것을 '도움 없이 맞힘'으로 적지 않는지 본다(13절 C333). 준비된 실제 재료로, 가짜 선생님으로만 돈다.
// '실제' 라고 적은 말은 2026-12-28 의 미리 보기 두 번에서 실제 선생님이 한 말 그대로다.
import { afterEach, describe, expect, it } from "vitest";
import type { LiveAct, LiveView } from "@/core/tutor/reading/contract";
import { inBasePack } from "../fixtures/tutor/engine/base-pack";
import { liveWireOf } from "../fixtures/tutor/engine/fake-teacher";
import {
  at,
  type Body,
  closeAll,
  fitting,
  isGoing,
  passing,
  practising,
  type Served,
  serve,
  step,
} from "../fixtures/tutor/engine/testkit";

inBasePack();

afterEach(closeAll);

type Reply = ReturnType<typeof liveWireOf>;
type Turn = [act: (view: LiveView) => LiveAct, reply: Reply];
/** 선생님의 한국어 말 한 줄로 된 응답. */
const said = (
  talkKo: string,
  more: Parameters<typeof liveWireOf>[0] = {},
): Reply => liveWireOf({ lines: [{ talkKo, en: "", meaningKo: "" }], ...more });
const put = (useMaterial: string) => liveWireOf({ useMaterial });
const talk =
  (text: string) =>
  (view: LiveView): LiveAct => ({ kind: "talk", text, ...at(view) });
const stuck = (view: LiveView): LiveAct => ({ kind: "stuck", ...at(view) });
const choose = (from: "same" | "new") => (view: LiveView) =>
  practising(view, from);

/** 마지막 호출에 보낸 글. */
const sentIn = (s: Served) =>
  (s.calls.at(-1)?.body as Body | undefined)?.messages.at(-1)?.content ?? "";

/** 입력과 그 응답을 차례로 돌리고 끝낸다. */
async function lessonOf(turns: readonly Turn[]) {
  const s = await serve(
    {},
    { answer: ({ step }) => turns[step - 1]?.[1] ?? liveWireOf({}) },
  );
  let view = await s.start();
  for (const [act] of turns) view = (await step(s, act(view))).after;
  expect(s.calls).toHaveLength(turns.length);
  const { recap } = await s.end(view);
  const itemOf = (id: string) => recap?.items.find((i) => i.deskId === id);
  return { s, view, recap, itemOf };
}
/** 확인 물음 하나를 하고 기본 수업을 마친 데까지. */
const BASE: readonly Turn[] = [
  [fitting, liveWireOf({ useMaterial: "m2", isCheck: true })],
  [fitting, liveWireOf({ done: true })],
];
/** 첫 새 글을 고르고 그만둔다. 그러면 다음 새 글은 n2 다. */
const FIRST: readonly Turn[] = [
  [choose("new"), put("n1")],
  [talk("그만할래요"), liveWireOf({ done: true })],
];
/** item 의 글이 놓이기까지. 글을 놓는 차례의 응답은 intro 다. */
const openWith = (item: string, intro?: string): Turn[] => {
  const paper = item.slice(0, 2);
  return [
    ...BASE,
    ...(paper === "n2" ? FIRST : []),
    [
      choose("new"),
      intro === undefined ? put(paper) : said(intro, { useMaterial: paper }),
    ],
  ];
};

describe("새 글을 읽는 중에 선생님이 답을 우리말로 풀어 말한 뒤", () => {
  it.each([
    ["n1a", "아빠가 저녁에 피아노를 친다는 문장이 맨 처음에 있어요."],
    ["n1b", "아빠는 피아노도 잘 치고 노래도 잘하세요."],
    ["n1c", "아이는 바닥에 앉아서 듣고 있어요."],
    ["n1d", "아빠가 듣고 있는 아이를 보고 웃고 있어요."],
    ["n1d", "He 는 앞 문장에 나온 아빠예요."],
    ["n1d", "He 는 앞 문장의 아빠를 다시 가리키는 말이에요."],
    ["n1d", "He 는 앞에 나온 아빠를 가리켜요."],
    ["n1d", "He 는 앞에 나온 '우리 아빠'예요."],
    ["n2a", "할머니가 정원에서 개구리를 보셨어요."],
    ["n2b", "할머니는 그 그림을 마음에 들어 하세요."],
    ["n2c", "할머니는 정원에서 일하고 계세요."],
    ["n2d", "작은 개구리를 찾은 사람은 할머니예요."],
    ["n2d", "She 는 앞에 나온 할머니를 가리켜요."],
  ])("%s: %s → 도움을 받고 맞힘", async (id, text) => {
    const turns: Turn[] = [
      ...openWith(id),
      [talk("무슨 이야기인지 모르겠어요"), said(text)],
      [passing, put(id)],
      [fitting, liveWireOf({})],
    ];
    const { itemOf } = await lessonOf(turns);
    const item = itemOf(id);
    expect(item?.outcome).toBe("aided");
    expect(item?.helps).toContainEqual({
      turn: turns.length - 2,
      deskId: id.slice(0, 2),
      kind: "told",
      answerShown: true,
    });
  });

  it("'모르겠어요'를 누른 아이에게 다시 읽어 주며 답한 뒤에도 같다", async () => {
    const { itemOf, recap } = await lessonOf([
      ...openWith("n1c"),
      [stuck, said("아이는 바닥에 앉아서 듣고 있어요.", { help: "reread" })],
      [passing, put("n1c")],
      [fitting, liveWireOf({})],
    ]);
    expect(itemOf("n1c")?.outcome).toBe("aided");
    expect(recap?.practices?.[0]?.tally).toMatchObject({
      unaided: 0,
      aided: 1,
    });
  });

  it("답이 없는 말만 했으면 도움 없이 맞힌 것이다", async () => {
    const { itemOf } = await lessonOf([
      ...openWith("n1c"),
      [
        talk("어려워요"),
        said("천천히 읽어도 돼요. 낱말을 누르면 뜻이 나와요."),
      ],
      [passing, put("n1c")],
      [fitting, put("n1d")],
      [fitting, liveWireOf({})],
    ]);
    expect(itemOf("n1c")).toMatchObject({ outcome: "unaided", helps: [] });
    expect(itemOf("n1d")).toMatchObject({ outcome: "unaided", helps: [] });
  });
});

describe("새 글을 소개하는 말", () => {
  const AFTER_INTRO = async (id: string, intro: string) => {
    const { itemOf } = await lessonOf([
      ...openWith(id, intro),
      [passing, put(id)],
      [fitting, liveWireOf({})],
    ]);
    return itemOf(id)?.outcome;
  };
  // 실제: 첫 미리 보기의 소개. n1 의 첫 문장을 그대로 풀어 준 말이라 그 문장을 찾는 n1a 만 도움 뒤가 된다
  const EVENING =
    "좋아요, 이번에는 새 이야기예요. 아빠가 저녁에 피아노를 치는 이야기예요.";
  // 실제: 둘째 미리 보기의 소개 둘
  const PIANO =
    "좋아요, 새 이야기예요. 이번에는 아빠와 피아노가 나오는 짧은 글이에요.";
  const GARDEN =
    "좋아요, 또 새 이야기예요. 이번에는 할머니와 정원, 그리고 작은 동물이 나와요.";
  it.each([
    ["n1a", EVENING, "aided"],
    ["n1b", EVENING, "unaided"],
    ["n1c", EVENING, "unaided"],
    ["n1d", EVENING, "unaided"],
    ["n1a", PIANO, "unaided"],
    ["n1d", PIANO, "unaided"],
    ["n1b", "피아노도 치고 노래도 잘하는 아빠 이야기예요.", "aided"],
    ["n2a", GARDEN, "unaided"],
    ["n2c", GARDEN, "aided"],
    ["n2d", GARDEN, "unaided"],
    ["n2b", "아이의 그림을 좋아하는 할머니 이야기예요.", "aided"],
  ])("%s: %s → %s", async (id, intro, outcome) => {
    expect(await AFTER_INTRO(id, intro)).toBe(outcome);
  });
});

describe("문항을 놓는 차례와 앞 문항의 답에 한 말", () => {
  it.each([
    // 실제: 새 글을 다 읽은 뒤의 말
    ["n1d", "좋아요, 이제 아빠 이야기로 첫 문제를 풀어 볼게요."],
    ["n1d", "다 읽었군요. 이제 아빠 이야기로 물음 하나를 풀어 봐요."],
    ["n1d", "아빠 이야기에서 누가 웃는지 찾아봐요."],
    ["n1d", "누가 웃는지 아빠 이야기에서 찾아봐요."],
    ["n2d", "다 읽었군요. 이제 할머니 이야기에서 문장 하나를 찾아봐요."],
    ["n2d", "할머니 이야기에서 개구리를 찾은 사람이 누구인지 봐요."],
    // He · She 와 그 사람이 서로 다른 문장에 있다
    ["n1d", "아빠 이야기로 하나 더 풀어 볼게요. He 가 누구인지 생각해 봐요."],
    [
      "n2d",
      "할머니 이야기로 하나 더 풀어 볼게요. She 가 누구인지 생각해 봐요.",
    ],
  ])("%s: %s → 답을 보인 말이 아니다", async (id, text) => {
    const { itemOf } = await lessonOf([
      ...openWith(id),
      [passing, said(text, { useMaterial: id })],
      [fitting, liveWireOf({})],
    ]);
    expect(itemOf(id)).toMatchObject({
      outcome: "unaided",
      helps: [],
      answerShown: false,
    });
  });

  it.each([
    ["n1d", "아빠 이야기에서 He 가 누구인지 떠올려 봐요."],
    ["n2d", "할머니 이야기에서 She 가 누구인지 떠올려 봐요."],
  ])(
    "%s: %s → 한 문장에서 그 사람의 이야기라며 물었으니 답을 보인 말이다",
    async (id, text) => {
      const { itemOf } = await lessonOf([
        ...openWith(id),
        [passing, said(text, { useMaterial: id })],
        [fitting, liveWireOf({})],
      ]);
      const item = itemOf(id);
      expect(item?.outcome).toBe("aided");
      expect(item?.helps).toMatchObject([{ kind: "told", answerShown: true }]);
    },
  );

  it.each([
    ["n1b", "맞아요. 저녁에 피아노를 치시죠. 노래도 잘하시고요.", "aided"],
    // 실제: n1a 를 맞힌 뒤의 말. 뒤에 온 n1c 의 답은 들어 있지 않다
    [
      "n1c",
      "맞아요, in the evening 은 '저녁에'라서 아빠가 저녁에 피아노를 친다는 걸 알 수 있어요.",
      "unaided",
    ],
    ["n1d", "맞아요. 아이를 보고 웃는 아빠 이야기도 있었지요.", "aided"],
  ])("n1a 를 맞힌 뒤의 말 다음에 %s: %s → %s", async (id, text, outcome) => {
    const { itemOf } = await lessonOf([
      ...openWith("n1a"),
      [passing, put("n1a")],
      [fitting, said(text)],
      [passing, put(id)],
      [fitting, liveWireOf({})],
    ]);
    expect(itemOf("n1a")?.outcome).toBe("unaided");
    expect(itemOf(id)?.outcome).toBe(outcome);
  });

  it("실제: n1b 를 맞힌 뒤에 He 가 아빠라고 풀어 주었으면, He 를 묻는 n1d 는 도움 뒤다", async () => {
    const { itemOf } = await lessonOf([
      ...openWith("n1b"),
      [passing, put("n1b")],
      [
        fitting,
        said(
          "맞아요. He sings well, too. 에서 He 는 앞 문장의 아빠라서, 아빠는 노래도 잘해요.",
          { useMaterial: "n1d" },
        ),
      ],
      [fitting, liveWireOf({})],
    ]);
    expect(itemOf("n1b")?.outcome).toBe("unaided");
    expect(itemOf("n1d")?.outcome).toBe("aided");
  });

  it("n1b 를 맞힌 뒤에 He 가 아빠를 가리킨다고만 말했어도 같다", async () => {
    const { itemOf } = await lessonOf([
      ...openWith("n1b"),
      [passing, put("n1b")],
      [
        fitting,
        said("맞아요. 여기서 He 는 아빠를 가리켜요.", { useMaterial: "n1d" }),
      ],
      [fitting, liveWireOf({})],
    ]);
    expect(itemOf("n1b")?.outcome).toBe("unaided");
    expect(itemOf("n1d")?.outcome).toBe("aided");
  });

  it("새 글이 놓이기 전의 수업에서 같은 낱말을 말한 것은 도움이 아니다", async () => {
    const { itemOf } = await lessonOf([
      [
        fitting,
        said("오늘 저녁에 노래를 하거나 그림을 그릴 때도 이렇게 말해요.", {
          useMaterial: "m2",
          isCheck: true,
        }),
      ],
      [fitting, liveWireOf({ done: true })],
      [choose("new"), put("n1")],
      [passing, put("n1a")],
      [fitting, put("n1b")],
      [fitting, liveWireOf({})],
    ]);
    expect(itemOf("n1a")?.outcome).toBe("unaided");
    expect(itemOf("n1b")?.outcome).toBe("unaided");
  });
});

describe("새 문항과 새 글의 재료가 수업에서 쓰이는 것", () => {
  it("문장 찾기 문항의 요구 수준을 앱이 처음부터 안다", async () => {
    const { s } = await lessonOf([
      [fitting, put("m20")],
      [fitting, put("m24")],
      [fitting, liveWireOf({ done: true })],
      [choose("same"), put("p1")],
      [fitting, liveWireOf({ done: true })],
      [choose("new"), put("n1")],
      [passing, put("n1a")],
      [fitting, liveWireOf({})],
    ]);
    expect(sentIn(s)).toContain(
      "올린 find 의 요구 수준: 문장 찾기 → 문장 찾기 → 미루어 알기 → 문장 찾기",
    );
  });

  it("새 글의 문장을 들려주면 준비된 뜻을 보인다", async () => {
    const { view } = await lessonOf([
      ...openWith("n1"),
      [
        talk("둘째 문장을 읽어 주세요"),
        liveWireOf({
          lines: [
            {
              talkKo: "",
              en: "He sings well, too.",
              meaningKo: "그는 노래해.",
            },
          ],
        }),
      ],
    ]);
    expect(view.say).toEqual([
      {
        type: "sentence",
        en: "He sings well, too.",
        meaningKo: "아빠는 노래도 잘해요.",
        meaningFrom: "material",
      },
    ]);
  });

  it("n2a 와 n2d 는 서로 답을 알려 주므로 한 묶음에 함께 나오지 않는다", async () => {
    for (const [first, other] of [
      ["n2a", "n2d"],
      ["n2d", "n2a"],
    ] as const) {
      const { s } = await lessonOf([
        ...openWith("n2"),
        [passing, put(first)],
        [fitting, liveWireOf({})],
      ]);
      const line = sentIn(s)
        .split("\n")
        .find((l) => l.startsWith("- 마친 뒤:"));
      expect(line).toContain("쓸 수 있는 준비된 물음: n2b, n2c.");
      expect(line).not.toContain(other);
    }
  });

  it("시험용 대본이 실제 재료로 두 쪽의 묶음을 모두 끝까지 걷는다. 입력마다 호출은 하나다", async () => {
    const s = await serve();
    let view = await s.start();
    let inputs = 0;
    const go = async (act: LiveAct) => {
      view = (await step(s, act)).after;
      inputs++;
      expect(view.phase).toBe("child");
      expect(s.calls).toHaveLength(inputs);
    };
    while (isGoing(view)) await go(fitting(view));
    for (let more = view.after?.more; more; more = view.after?.more) {
      await go(practising(view, more.recommend));
      while (isGoing(view)) await go(fitting(view));
    }
    const { recap } = await s.end(view);
    expect(recap?.practices).toHaveLength(4);
    for (const { tally, isStopped, size } of recap?.practices ?? []) {
      expect(isStopped).toBe(false);
      expect(tally.tried).toBe(size);
    }
  }, 30_000);
});
