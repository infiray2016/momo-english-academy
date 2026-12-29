import { describe, expect, it } from "vitest";
import {
  didItemsOf,
  peekedEnOf,
  recapPartsOf,
  withoutParts,
  writtenKoOf,
} from "@/components/tutor/recap-parts";
import type { LiveGiven, LiveRecapItem } from "@/core/tutor/reading/contract";
import {
  answerOf,
  deskOf,
  didDeskOf,
  itemOf,
  recapOf,
  stepOf,
  talkOf,
} from "../fixtures/tutor/screen/views";

const SEEN: LiveGiven = { kind: "seen", words: [] };

describe("선생님이 짚어 준 말", () => {
  it("더 긴 말에 그대로 든 말은 한 번만 적는다", () => {
    expect(
      withoutParts(["wasn't any", "Some", "wasn't any oil", "any", "an"]),
    ).toEqual(["Some", "wasn't any oil", "an"]);
  });
});

describe("펴 본 뜻", () => {
  const trail = [stepOf(1, deskOf("m7"), { kind: "stuck" })];
  const enOf = (peeked: LiveRecapItem["peeked"]) =>
    peekedEnOf({ turn: 1, peeked }, trail);
  it("그 문장이 보인 종이의 글에서 영어를 찾고, 없으면 id 를 적는다", () => {
    const s5 = { deskId: "m7", sentenceId: "s5" };
    const line = deskOf("m7").story?.sentences[4]?.en;
    expect(enOf([s5])).toEqual([line]);
    expect(enOf([{ ...s5, sentenceId: "s99" }])).toEqual(["s99"]);
    expect(enOf([{ ...s5, deskId: "t9" }])).toEqual(["s5"]);
    expect(enOf([{ ...s5, sentenceId: "", word: "takes" }])).toEqual(["takes"]);
  });
  it("알리지 않았거나 편 것이 없으면 없다", () => {
    for (const none of [undefined, null, []]) expect(enOf(none)).toEqual([]);
  });
  it("같은 활동이 나중에 다른 글과 함께 다시 놓여도, 편 때의 글에서 찾는다", () => {
    const { story } = deskOf("m7");
    const other = story && {
      ...story,
      sentences: story.sentences.map((s) => ({ ...s, en: `New ${s.id}.` })),
    };
    const again = stepOf(
      4,
      deskOf("m7", { story: other }),
      { kind: "stuck" },
      { deskPutAt: 3 },
    );
    const at = (turn: number, afterTurn?: number) =>
      peekedEnOf(
        { turn, peeked: [{ deskId: "m7", sentenceId: "s5", afterTurn }] },
        [...trail, again],
      );
    expect(at(1)).toEqual([story?.sentences[4]?.en]);
    expect(at(4)).toEqual(["New s5."]);
    // 앞에서 편 것이 나중 활동의 답에 닿아도 펼 때 보인 글이다
    expect(at(4, 0)).toEqual([story?.sentences[4]?.en]);
    expect(at(4, 3)).toEqual(["New s5."]);
  });
});

describe("끝 화면의 세 덩이", () => {
  it("한 활동을 이름과 횟수로 세고, '모르겠어요'는 한 것으로 세지 않는다", () => {
    const { did } = recapPartsOf(
      recapOf({
        items: [
          itemOf(1, "story", "이야기 읽기"),
          itemOf(2, "choose", "어떻게 가나요?", { childText: "걸어서" }),
          itemOf(3, "choose", "어떻게 가나요?", { childText: "버스" }),
          itemOf(4, "write", "말해 볼래요?", { outcome: "dontKnow" }),
          itemOf(5, "write", "말해 볼래요?", { childText: "버스를 타요" }),
        ],
      }),
      [stepOf(1, deskOf("m1"), SEEN)],
    );
    expect(did.kinds).toEqual([
      { nameKo: "알맞은 말 고르기", count: 2 },
      { nameKo: "내 말로 설명하기", count: 1 },
    ]);
    expect(did.turned).toEqual([{ nameKo: "이야기", count: 1 }]);
  });
  it("넘기는 단추만 누른 종이는 답을 낸 활동과 갈라 한결같이 센다", () => {
    const { did } = recapPartsOf(
      recapOf({
        items: [
          itemOf(1, "story", "이야기"),
          itemOf(2, "compare", "두 문장"),
          itemOf(3, "note", "쪽지"),
          itemOf(4, "compare", "누르는 견주기", { childText: "drinks" }),
          // 새로 만든 견주기에서 '모르겠어요'를 누름. 결과가 없어도 본 것으로 세지 않는다
          itemOf(5, "compare", "누르는 견주기"),
        ],
      }),
      [
        stepOf(1, deskOf("m1"), SEEN),
        stepOf(2, deskOf("m5"), SEEN),
        stepOf(3, deskOf("m18"), SEEN),
        stepOf(4, deskOf("m6"), answerOf("drinks")),
        stepOf(5, deskOf("m6"), { kind: "stuck" }),
      ],
    );
    expect(did.kinds).toEqual([{ nameKo: "두 문장 비교하기", count: 1 }]);
    expect(did.turned).toEqual([
      { nameKo: "이야기", count: 1 },
      { nameKo: "비교하기", count: 1 },
      { nameKo: "선생님 쪽지", count: 1 },
    ]);
  });
  it("한 종이에서 '계속해요'를 여러 번 눌러도 한 번으로 세고, 이미 한 활동에서 누른 것은 세지 않는다", () => {
    const did = didDeskOf("m2");
    const trail = [
      stepOf(1, deskOf("m1"), SEEN),
      stepOf(2, deskOf("m1", { done: true }), SEEN),
      stepOf(3, did, answerOf("버스를 타고"), { deskPutAt: 2 }),
      stepOf(4, did, SEEN, { deskPutAt: 2 }),
      // 뒤에 새로 놓인 같은 이야기는 다른 종이다
      stepOf(5, deskOf("m1"), SEEN, { deskPutAt: 4 }),
    ];
    const items = [
      itemOf(1, "story", "이야기"),
      itemOf(2, "story", "이야기"),
      itemOf(3, "choose", "물음", { childText: "버스를 타고" }),
      itemOf(4, "choose", "물음"),
      itemOf(5, "story", "이야기"),
    ];
    expect(didItemsOf(items, trail).map((i) => i.turn)).toEqual([1, 3, 5]);
    const { turned, kinds } = recapPartsOf(recapOf({ items }), trail).did;
    expect(turned).toEqual([{ nameKo: "이야기", count: 2 }]);
    expect(kinds).toEqual([{ nameKo: "알맞은 말 고르기", count: 1 }]);
  });
  it("만들거나 쓴 문장과 한 말만 그대로 옮긴다", () => {
    const { did } = recapPartsOf(
      recapOf({
        items: [
          itemOf(1, "choose", "물음", { childText: "걸어서" }),
          itemOf(2, "build", "만들기", { childText: "He takes the bus." }),
          itemOf(3, "write", "쓰기", { childText: "버스를 타요" }),
        ],
        talks: ["왜요?", "왜요?"],
      }),
      [],
    );
    expect(did.made).toEqual(["He takes the bus.", "버스를 타요"]);
    expect(did.talks).toEqual(["왜요?", "왜요?"]);
  });
  it("끝내 맞히지 못한 것만 다시 볼 것에 적고, 도움을 받고 맞힌 것은 갈라 한 번씩 적는다", () => {
    const of = (deskId: string, childText: string | null = "답") => ({
      deskId,
      childText,
    });
    const { again, did } = recapPartsOf(
      recapOf({
        items: [
          itemOf(1, "choose", "가", { ...of("m2"), outcome: "wrong" }),
          itemOf(2, "choose", "가", { ...of("m2"), outcome: "aided" }),
          itemOf(3, "find", "나", { ...of("m4"), outcome: "unaided" }),
          itemOf(4, "write", "다", { ...of("m7", null), outcome: "dontKnow" }),
          itemOf(5, "choose", "마", { ...of("m3", null), outcome: "dontKnow" }),
          itemOf(6, "choose", "마", { ...of("m3"), outcome: "aided" }),
          itemOf(7, "choose", "마", { ...of("m3"), outcome: "aided" }),
        ],
        left: ["다", "라"],
      }),
      [],
    );
    expect(again.map((a) => a.text)).toEqual(["다", "라"]);
    expect(did.helped).toEqual(["가", "마"]);
  });
  it("맞힌 물음은 선생님의 응답을 받지 못했어도 다시 볼 것에 적지 않는다", () => {
    const failed = {
      deskId: "m2",
      childText: "답",
      noReply: "failed",
    } as const;
    const { again } = recapPartsOf(
      recapOf({
        items: [
          itemOf(1, "choose", "가", { ...failed, outcome: "wrong" }),
          itemOf(2, "choose", "가", { ...failed, outcome: "unaided" }),
        ],
      }),
      [],
    );
    expect(again).toEqual([]);
  });
  it("맞힌 활동이 다시 놓여 틀렸으면 다시 볼 것에만 적고, 응답을 받지 못했으면 그 표시도 한다", () => {
    const of = { deskId: "m2", childText: "답" } as const;
    const partsOf = (noReply: LiveRecapItem["noReply"]) =>
      recapPartsOf(
        recapOf({
          items: [
            itemOf(1, "choose", "가", { ...of, outcome: "aided" }),
            itemOf(2, "choose", "가", { ...of, outcome: "wrong", noReply }),
          ],
          left: ["가"],
        }),
        [],
      );
    for (const noReply of [null, "failed"] as const) {
      const { again, did } = partsOf(noReply);
      expect(again).toEqual([
        { text: "가", kind: "ask", isNoReply: noReply !== null },
      ]);
      expect(did.helped).toEqual([]);
    }
  });
  it("선생님의 응답을 받지 못한 물음과 말을 표시와 함께 적는다", () => {
    const { again } = recapPartsOf(
      recapOf({
        items: [
          itemOf(2, "note", "쪽지", { noReply: "failed" }),
          itemOf(3, "find", "나", { childText: "z", outcome: "unaided" }),
        ],
        talks: ["왜요?", "네"],
      }),
      [
        stepOf(1, deskOf("m1"), talkOf("왜요?"), { noReply: "cancelled" }),
        stepOf(4, deskOf("m1"), talkOf("네")),
      ],
    );
    expect(again).toEqual([
      { text: "왜요?", kind: "talk", isNoReply: true },
      { text: "쪽지", kind: "ask", isNoReply: true },
    ]);
  });
  it("하다가 만 활동의 물음을 적고, 같은 물음을 두 번 적지 않는다", () => {
    const { again } = recapPartsOf(
      recapOf({
        items: [itemOf(1, "choose", "가", { outcome: "dontKnow" })],
        left: ["가"],
        unfinished: [
          { deskId: "m2", askKo: "가", state: "kept", whyKo: null },
          { deskId: "m4", askKo: "나", state: "letGo", whyKo: "까닭의 글" },
        ],
      }),
      [],
    );
    expect(again).toEqual([
      { text: "가", kind: "unfinished", isNoReply: false },
      { text: "나", kind: "unfinished", isNoReply: false },
    ]);
  });
  it("누르기 전에 바뀐 쪽지는 하다가 만 활동으로 적지 않는다. 칸이 없는 지난 기록은 그대로 적는다", () => {
    const left = { state: "letGo", whyKo: "까닭의 글" } as const;
    const { again } = recapPartsOf(
      recapOf({
        unfinished: [
          { ...left, deskId: "m18", askKo: "쪽지의 글", isSwapped: true },
          { ...left, deskId: "m2", askKo: "가", isSwapped: false },
          { ...left, deskId: "m4", askKo: "나" },
        ],
      }),
      [],
    );
    expect(again.map((a) => a.text)).toEqual(["가", "나"]);
  });
  it("읽은 이야기와 다시 볼 것이 없으면 없는 대로 둔다", () => {
    const parts = recapPartsOf(recapOf({ storyTitle: null }), []);
    expect(parts).toEqual({
      storyTitle: null,
      did: {
        kinds: [],
        alone: [],
        helped: [],
        taught: [],
        turned: [],
        made: [],
        talks: [],
        tapped: [],
        explained: [],
      },
      again: [],
    });
  });
});

describe("쓴 글과 보인 글의 견줌", () => {
  const at = {
    turn: 3,
    from: "say",
    deskId: null,
    text: "형은 버스를 타고 학교에 가요.",
  } as const;
  const overlap = { now: null, earlier: null, tap: null };
  type Written = NonNullable<LiveRecapItem["written"]>;
  const wrote = (
    written: (Omit<Written, "overlap"> & Partial<Written>) | null | undefined,
  ) =>
    itemOf(4, "write", "물음", {
      childText: "형은 버스를 타요",
      written: written && { overlap, ...written },
    });

  it("보인 글이 들어 있을 때만 아이에게 사실 한 줄을 보인다", () => {
    expect(writtenKoOf(wrote({ match: "now", at }))).toBe(
      "화면에 보이던 글이 들어 있어요",
    );
    expect(writtenKoOf(wrote({ match: "earlier", at }))).toBe(
      "앞에서 본 글이 들어 있어요",
    );
    const tapped = { ...at, from: "tap", deskId: "m1" } as const;
    for (const written of [
      { match: "none", at: null } as const,
      { match: "none", at: tapped } as const,
      null,
      undefined,
    ])
      expect(writtenKoOf(wrote(written))).toBeNull();
  });
  it("겹침의 수가 아무리 높아도 아이에게는 보이지 않는다", () => {
    const full = { ...at, share: 1 };
    const all = { now: full, earlier: full, tap: full };
    expect(
      writtenKoOf(wrote({ match: "none", at: null, overlap: all })),
    ).toBeNull();
  });
});
