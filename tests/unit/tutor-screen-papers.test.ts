import { describe, expect, it } from "vitest";
import {
  accepted,
  askedWord,
  backOpenOf,
  deskKeyOf,
  drafted,
  foldedOf,
  lookedAt,
  MAX_TALK,
  NO_EDIT,
  papersOf,
  peeksOf,
  readingOf,
  saidOf,
  slotsOf,
  stageOnPaper,
  topPaper,
} from "@/components/tutor/papers";
import { slipOf } from "@/components/tutor/parts/slip";
import type {
  LiveDesk,
  LiveGiven,
  LiveView,
} from "@/core/tutor/reading/contract";
import { MATERIALS } from "../fixtures/tutor/engine/base-material";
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
} from "../fixtures/tutor/screen/views";

describe("글과 빈칸 문장이 함께 온 choose", () => {
  it("보기를 고를 수 있게 빈칸 문장을 물음 쪽지로 옮긴다", () => {
    const base = deskOf("m2");
    if (base.stage.kind === "write" || !base.stage.choose) throw new Error();
    const stage = stageOnPaper({
      ...base,
      isMade: true,
      stage: {
        ...base.stage,
        choose: { ...base.stage.choose, stemEn: "He __ the bus." },
      },
    });
    expect(stage.kind === "choose" && stage.choose?.stemEn).toBeNull();
    expect(stage.kind === "choose" && stage.choose?.stemKo).toContain(
      "He __ the bus.",
    );
  });
});

describe("선생님이 taskKo 에 적은 할 일", () => {
  const TASK = "두 문장을 보고 골라요.";
  type Stage = LiveDesk["stage"];
  const madeOf = (
    id: string,
    change: (stage: Stage) => Stage,
    over: Partial<LiveDesk> = {},
  ) => {
    const base = deskOf(id, over);
    return stageOnPaper({ ...base, isMade: true, stage: change(base.stage) });
  };
  const withTask = (id: string, taskKo = TASK) =>
    madeOf(id, (stage) => ({ ...stage, taskKo }));

  it("story: 쪽지에 보인다", () => {
    expect(slipOf(withTask("m1"))?.text).toBe(TASK);
  });
  it("find: 물음 뒤에 보인다", () => {
    expect(slipOf(withTask("m4"))?.text).toBe(
      `답을 알려 주는 문장을 찾아 눌러요. ${TASK}`,
    );
  });
  it("빈칸 문장이 없는 choose: 물음 뒤에 보인다", () => {
    expect(slipOf(withTask("m2"))?.text).toBe(
      `형은 학교에 어떻게 가나요? ${TASK}`,
    );
  });
  it("빈칸 문장이 있는 choose: 쪽지에 보이고 문장의 뜻에는 섞이지 않는다", () => {
    const change = (s: Stage): Stage => {
      if (s.kind === "write" || !s.choose) throw new Error();
      const choose = { ...s.choose, stemEn: "He ___ it.", stemKo: "뜻이에요." };
      return { ...s, taskKo: TASK, choose };
    };
    const stage = madeOf("m2", change, { story: null });
    expect(slipOf(stage)?.text).toBe(TASK);
    expect(stage.kind === "choose" && stage.choose?.stemKo).toBe("뜻이에요.");
  });
  it("물음이 있는 compare: 물음 뒤에 보인다", () => {
    expect(slipOf(withTask("m6"))?.text).toBe(
      `형 문장에서 '마셔요'가 어떻게 달라졌는지 그 낱말을 눌러요. ${TASK}`,
    );
  });
  it("물음이 없는 compare: 쪽지에 보인다", () => {
    expect(slipOf(withTask("m5"))?.text).toBe(TASK);
  });
  it("write: 물음 뒤에 보인다", () => {
    expect(slipOf(withTask("m7"))?.text).toBe(
      `형의 아침은 어떤 이야기였어요? 우리말로 한두 마디 적어 줘요. ${TASK}`,
    );
  });
  it("note: 쪽지의 마지막 줄에 보인다", () => {
    const stage = withTask("m11");
    expect(stage.kind === "note" && stage.note?.linesKo).toEqual([
      "문장의 맨 앞에 누가 마시는지 나와요.",
      TASK,
    ]);
  });
  it("build: 쪽지에 보인다", () => {
    const build = { frameEn: null, tiles: ["a"], answerEn: "a", alsoOk: [] };
    const stage = madeOf("m5", (s) => {
      if (s.kind === "write") throw new Error();
      return { ...s, kind: "build", taskKo: TASK, compare: null, build };
    });
    expect(slipOf(stage)?.text).toBe(TASK);
  });
  it("물음과 같은 글이면 한 번만 보인다", () => {
    const ask = "형은 학교에 어떻게 가나요?";
    expect(slipOf(withTask("m2", ask))?.text).toBe(ask);
    const line = "문장의 맨 앞에 누가 마시는지 나와요";
    const stage = withTask("m11", line);
    expect(stage.kind === "note" && stage.note?.linesKo).toHaveLength(1);
  });
  it("준비된 활동의 쪽지와 줄은 그대로이다", () => {
    for (const { id, stage: raw } of MATERIALS) {
      const stage = stageOnPaper(deskOf(id));
      const plain = raw.kind === "write" ? raw.write.promptKo : null;
      expect(slipOf(stage)?.text, id).toBe(
        plain ?? slipOf(raw as typeof stage)?.text,
      );
      if (raw.kind === "note")
        expect(stage.kind === "note" && stage.note, id).toEqual(raw.note);
    }
  });
});

describe("쓰기 종이에 함께 놓이는 글", () => {
  const paperOf = (help: "reread" | null) => {
    const trail = [stepOf(1, deskOf("m7"), talkOf("왜요?"), { help })];
    const paper = topPaper(papersOf(viewOf({ trail, desk: deskOf("m7") })));
    if (!paper) throw new Error();
    return paper;
  };
  it("글을 그리는 부품에는 소리만 나는 종이로, 도움을 받은 뒤에는 뜻을 펴는 종이로 넘긴다", () => {
    for (const [help, kind] of [
      [null, "choose"],
      ["reread", "story"],
    ] as const) {
      const paper = paperOf(help);
      const reading = readingOf(paper);
      expect(reading.stage.kind).toBe(kind);
      expect(reading.story?.sentences).toHaveLength(7);
      expect([reading.key, reading.draft]).toEqual([paper.key, paper.draft]);
    }
  });
});

describe("낱말을 누르는 견주기의 강조", () => {
  const triesOf = (view: Parameters<typeof papersOf>[0]) =>
    topPaper(papersOf(view))?.tries.length;
  const point = { sentenceId: null, word: "drinks" };
  for (const [name, isMade] of [
    ["준비된 m6", false],
    ["새로 만든 것", true],
  ] as const)
    it(`${name}: 답하기 전에는 없고, 답한 뒤에는 있으며, 칸은 잠기지 않는다`, () => {
      const desk = deskOf("m6", { isMade });
      expect(triesOf(viewOf({ desk }))).toBe(0);
      const trail = [stepOf(1, desk, answerOf("drinks"))];
      const view = viewOf({ trail, desk: { ...desk, done: true } });
      expect(triesOf(view)).toBe(1);
      expect(topPaper(papersOf(view))).toMatchObject({
        isDone: false,
        verdict: null,
      });
    });
  it("선생님이 그 종이의 낱말을 짚으면 강조되고, 그 뒤에 말을 주고받아도 남는다", () => {
    const desk = deskOf("m6");
    const opened = stepOf(1, deskOf("m1"), { kind: "seen", words: [] });
    const pointed = { ...opened, point };
    expect(triesOf(viewOf({ trail: [pointed], desk }))).toBe(1);
    const trail = [pointed, stepOf(2, desk, talkOf("왜요?"))];
    expect(triesOf(viewOf({ trail, desk }))).toBe(1);
    const missed = { ...opened, point: { sentenceId: null, word: "bus" } };
    expect(triesOf(viewOf({ trail: [missed], desk }))).toBe(0);
  });
  it("같은 종이에서 말하는 도중에 짚은 것도 남는다", () => {
    const desk = deskOf("m6");
    const trail = [stepOf(1, desk, talkOf("왜요?"), { point })];
    expect(triesOf(viewOf({ trail, desk }))).toBe(1);
  });
});

it("낱말을 묻는 글은 한도를 넘지 않을 때에만 붙는다", () => {
  expect(askedWord("", "early")).toBe("early, 이 낱말 무슨 뜻이에요?");
  const long = "가".repeat(MAX_TALK - 5);
  expect(askedWord(long, "early")).toBe(long);
});
it("칸에 이미 접은 낱말의 물음만 남아 있으면 새 물음으로 바꾼다", () => {
  const asked = askedWord("", "early");
  const both = `${asked} juice, 이 낱말 무슨 뜻이에요?`;
  expect(askedWord(asked, "juice", ["juice"])).toBe(askedWord("", "juice"));
  // 앞 낱말이 펴져 있거나, 아이가 쓴 말이 있거나, 34단어 수업이면 뒤에 붙인다
  expect(askedWord(asked, "juice", ["early", "juice"])).toBe(both);
  expect(askedWord("왜요?", "juice", ["juice"])).toMatch(/^왜요\? juice,/);
  expect(askedWord(asked, "juice")).toBe(both);
});

describe("지나온 종이는 서버의 걸음에서 나온다", () => {
  const read = stepOf(1, deskOf("m1"), { kind: "seen", words: ["early"] });
  const wrong = stepOf(2, deskOf("m2"), answerOf("걸어서"), { mark: "wrong" });
  const right = stepOf(3, deskOf("m2"), answerOf("버스를 타고"), {
    mark: "right",
  });

  it("같은 책상에서 이어진 걸음은 한 장이고, 마지막에 낸 답과 표시가 남는다", () => {
    const view = viewOf({ trail: [read, wrong, right], desk: deskOf("m4") });
    const { list, topKey } = papersOf(view);
    expect(list.map((p) => p.key)).toEqual(["m1#1", "m2#2", "m4#4"]);
    expect(topKey).toBe("m4#4");
    expect(list[1]).toMatchObject({
      verdict: "right",
      draft: { picked: "버스를 타고" },
    });
  });
  it("했던 활동을 선생님이 새로 놓고 아이가 다시 답하면, 앞의 답은 앞 종이에 남는다", () => {
    const again = { ...right, deskPutAt: 2 };
    const view = viewOf({
      trail: [read, { ...wrong, deskPutAt: 1 }, again],
      desk: deskOf("m4"),
      deskPutAt: 3,
    });
    const { list } = papersOf(view);
    expect(list.map((p) => p.key)).toEqual(["m1#1", "m2#2", "m2#3", "m4#4"]);
    expect(list[1]).toMatchObject({
      verdict: "wrong",
      draft: { picked: "걸어서" },
    });
    expect(list[2]).toMatchObject({
      verdict: "right",
      draft: { picked: "버스를 타고" },
    });
  });
  it("새로 놓인 지금 책상은 같은 활동이어도 새 종이이고, 앞 종이에 앞의 답이 남는다", () => {
    const view = viewOf({
      trail: [read, { ...wrong, deskPutAt: 1 }],
      desk: deskOf("m2"),
      deskPutAt: 2,
    });
    const papers = papersOf(view);
    expect(papers.list.map((p) => p.key)).toEqual(["m1#1", "m2#2", "m2#3"]);
    expect(papers.list[1]).toMatchObject({
      verdict: "wrong",
      draft: { picked: "걸어서" },
    });
    expect(topPaper(papers)).toMatchObject({
      verdict: null,
      draft: { picked: null },
    });
  });
  it("보기만 한 종이에는 뜻을 눌러 본 낱말이 남는다", () => {
    const view = viewOf({ trail: [read], desk: deskOf("m2") });
    expect(papersOf(view).list[0]?.draft.words).toEqual(["early"]);
  });
  it("다른 활동을 하고 돌아온 책상은 새 종이이다", () => {
    const find = stepOf(3, deskOf("m4"), answerOf("s1"), { mark: "wrong" });
    const view = viewOf({ trail: [read, wrong, find], desk: deskOf("m2") });
    const papers = papersOf(view);
    expect(papers.list).toHaveLength(4);
    expect(topPaper(papers)?.draft.picked).toBeNull();
  });
  it("지금 책상에서 말만 주고받으면 종이가 늘지 않고 앞에 낸 답이 남는다", () => {
    const desk = deskOf("m2", { done: true });
    const talk = stepOf(3, desk, talkOf("왜요?"));
    const papers = papersOf(viewOf({ trail: [read, wrong, talk], desk }));
    expect(papers.list).toHaveLength(2);
    expect(topPaper(papers)).toMatchObject({
      verdict: "wrong",
      draft: { picked: "걸어서" },
    });
  });
  it("했던 활동을 선생님이 곧바로 새로 올리면 칸이 비고, 앞에 넣던 것이 섞이지 않는다", () => {
    const was = viewOf({
      trail: [read, wrong],
      desk: deskOf("m2", { done: true }),
    });
    const edit = drafted(NO_EDIT, deskKeyOf(was), { picked: "자동차로" });
    expect(topPaper(papersOf(was, edit))?.draft.picked).toBe("자동차로");
    const again = viewOf({ trail: [read, wrong], desk: deskOf("m2") });
    const top = topPaper(papersOf(again, edit));
    expect(top).toMatchObject({ verdict: null, draft: { picked: null } });
    // 비운 종이에서 말만 한 뒤에도 비어 있다
    const talk = stepOf(3, deskOf("m2"), talkOf("왜요?"));
    const next = viewOf({ trail: [read, wrong, talk], desk: deskOf("m2") });
    expect(deskKeyOf(next)).toBe(deskKeyOf(again));
    expect(topPaper(papersOf(next))?.draft.picked).toBeNull();
  });
  it("응답 없는 걸음이 있는 종이만 표시한다", () => {
    const left = { ...wrong, noReply: "cancelled" as const };
    const view = viewOf({ trail: [read, left], desk: deskOf("m4") });
    expect(papersOf(view).list.map((p) => p.isNoReply)).toEqual([
      false,
      true,
      false,
    ]);
  });
  it("기다리는 차례와 응답을 받지 못한 차례에도 낸 답과 앱의 표시가 보인다", () => {
    const desk = deskOf("m2", { done: true });
    const mark = { turn: 2, verdict: "wrong" } as const;
    for (const [phase, pending] of [
      ["teacher", waitingOf(2, answerOf("걸어서"))],
      ["stalled", stalledOf(2, answerOf("걸어서"))],
    ] as const) {
      const papers = papersOf(
        viewOf({ phase, trail: [read], desk, mark, pending }),
      );
      expect(papers.list.map((p) => p.key)).toEqual(["m1#1", "m2#2"]);
      expect(topPaper(papers)).toMatchObject({
        verdict: "wrong",
        draft: { picked: "걸어서" },
      });
    }
  });
  it("차례가 끝나도 종이의 이름이 바뀌지 않는다", () => {
    const desk = deskOf("m2", { done: true });
    const keyOf = (view: Parameters<typeof papersOf>[0]) =>
      papersOf(view).topKey;
    const before = viewOf({ trail: [read], desk: deskOf("m2") });
    const during = viewOf({
      phase: "teacher",
      trail: [read],
      desk,
      pending: waitingOf(2, answerOf("걸어서")),
    });
    const after = viewOf({ trail: [read, wrong], desk });
    expect([before, during, after].map(keyOf)).toEqual(Array(3).fill("m2#2"));
    expect(deskKeyOf(during)).toBe(deskKeyOf(before));
  });
  it("앞에 쓴 글이 되묻는 종이에 보이고, 쓴 종이에는 그 글이 남는다", () => {
    const wrote = stepOf(1, deskOf("m7"), { kind: "write", text: "버스" });
    const { list } = papersOf(viewOf({ trail: [wrote], desk: deskOf("m14") }));
    expect(list[0]).toMatchObject({ before: null, draft: { text: "버스" } });
    expect(list[1]?.before).toBe("버스");
    const { stage } = list[1] ?? {};
    expect(stage?.kind === "write" && stage.first).toBeNull();
  });
  it("만든 문장이 카드의 자리로 돌아온다", () => {
    const answer = "My brother takes the bus.";
    const trail = [stepOf(1, buildDesk(), answerOf(answer))];
    const { list } = papersOf(viewOf({ trail, desk: deskOf("m7") }));
    expect(list[0]?.draft.slots).toEqual([1, 0, 2, 3]);
  });
  it("만들 수 없는 문장이면 카드를 지어 놓지 않는다", () => {
    const { stage } = buildDesk();
    if (stage.kind !== "build" || !stage.build) throw new Error();
    expect(slotsOf(stage.build, "My sister takes the bus.")).toBeNull();
    const framed = {
      frameEn: "My __ takes __.",
      tiles: ["the bus", "brother"],
      answerEn: "My brother takes the bus.",
      alsoOk: [],
    };
    expect(slotsOf(framed, "My brother takes the bus.")).toEqual([1, 0]);
    expect(slotsOf(framed, "My the bus takes brother.")).toEqual([0, 1]);
  });
});

describe("아직 보내지 않은 것", () => {
  const view = viewOf({
    trail: [stepOf(1, deskOf("m2"), answerOf("걸어서"), { mark: "wrong" })],
    desk: deskOf("m2", { done: true }),
  });
  const key = deskKeyOf(view);
  const topWith = (patch: Parameters<typeof drafted>[2]) =>
    topPaper(papersOf(view, drafted(NO_EDIT, key, patch)));

  it("답을 바꾸면 앞의 답에 붙은 표시를 지운다", () => {
    expect(topWith({ words: ["early"] })?.verdict).toBe("wrong");
    expect(topWith({ picked: "물" })).toMatchObject({
      verdict: null,
      draft: { picked: "물" },
    });
  });
  it("다른 책상에 넣던 것은 지금 종이에 얹히지 않는다", () => {
    const edit = drafted(NO_EDIT, "m1#1", { picked: "물" });
    expect(topPaper(papersOf(view, edit))?.draft.picked).toBe("걸어서");
  });
  it("덮인 채 기다리는 활동의 가장 나중 종이에 넣던 것을 얹고 표시한다", () => {
    const twice = [
      stepOf(1, deskOf("m2"), talkOf("왜요?")),
      stepOf(2, deskOf("m5"), { kind: "seen", words: [] }, { deskPutAt: 1 }),
      stepOf(3, deskOf("m2"), talkOf("또 왜요?"), { deskPutAt: 2 }),
    ];
    const back = viewOf({
      trail: twice.slice(0, 2),
      desk: deskOf("m2"),
      deskPutAt: 2,
    });
    const aside = [drafted(NO_EDIT, deskKeyOf(back), { picked: "버스" })];
    const over = {
      trail: twice,
      desk: deskOf("m5"),
      deskPutAt: 3,
      kept: [keptDeskOf({ deskId: "m2" })],
    };
    const { list } = papersOf(viewOf(over), NO_EDIT, aside);
    expect(list.map((p) => p.isKept)).toEqual([false, false, true, false]);
    expect(list.map((p) => p.draft.picked)).toEqual([null, null, "버스", null]);
    const letGo = papersOf(viewOf({ ...over, kept: [] }));
    expect(letGo.list.some((p) => p.isKept)).toBe(false);
  });
  it("뜻을 눌러 본 낱말은 한 번씩만 남는다", () => {
    const once = lookedAt(NO_EDIT, key, "early");
    expect(lookedAt(once, key, "early").looked).toEqual(["early"]);
  });
  it("서버가 받은 답은 빼고, 펴 놓은 뜻은 그대로 둔다", () => {
    const edit = drafted(NO_EDIT, key, { picked: "물", words: ["early"] });
    expect(accepted(edit).draft).toEqual({ words: ["early"] });
  });
});

describe("그 활동에서 도움을 받았는가", () => {
  const m7 = deskOf("m7");
  const seen: LiveGiven = { kind: "seen", words: [] };
  const aidedOf = (...trail: ReturnType<typeof stepOf>[]) =>
    topPaper(
      papersOf(
        viewOf({ trail, desk: m7, deskPutAt: trail.length > 1 ? 2 : 0 }),
      ),
    )?.isAided;
  it("처음 놓였거나, 도움 없이 말만 주고받았으면 아니다", () => {
    expect(aidedOf()).toBe(false);
    expect(aidedOf(stepOf(1, m7, talkOf("네"), { help: "none" }))).toBe(false);
    const lost = stepOf(1, m7, talkOf("왜요?"), { noReply: "failed" });
    expect(aidedOf(lost)).toBe(false);
  });
  it("'모르겠어요'를 누르면 바로, 선생님의 응답을 받지 못했어도 그렇다", () => {
    const pending = waitingOf(1, { kind: "stuck" });
    const waiting = viewOf({ phase: "teacher", desk: m7, pending });
    expect(topPaper(papersOf(waiting))?.isAided).toBe(true);
    const stuck = stepOf(1, m7, { kind: "stuck" }, { noReply: "cancelled" });
    expect(aidedOf(stuck)).toBe(true);
  });
  it("그 활동에서 선생님의 도움을 받으면 그렇고, 덮였다가 돌아온 종이에도 남는다", () => {
    const helped = stepOf(1, m7, talkOf("왜요?"), { help: "reread" });
    expect(aidedOf(helped)).toBe(true);
    const note = stepOf(2, deskOf("m5"), seen, { deskPutAt: 1 });
    expect(aidedOf(helped, note)).toBe(true);
  });
  it("다른 활동에서 받은 도움은 세지 않는다", () => {
    const before = stepOf(1, deskOf("m2"), answerOf("걸어서"), {
      help: "narrow",
    });
    const view = viewOf({ trail: [before], desk: m7, deskPutAt: 1 });
    expect(topPaper(papersOf(view))?.isAided).toBe(false);
  });
});

describe("말풍선 위에 붙는 것", () => {
  it("서버가 받은 말만 보인다", () => {
    expect(saidOf(viewOf())).toBeNull();
    const pending = waitingOf(1, talkOf("왜요?"));
    expect(saidOf(viewOf({ phase: "teacher", pending }))).toEqual({
      nameKo: "내가 보낸 말",
      text: "왜요?",
    });
    const trail = [stepOf(1, deskOf("m1"), { kind: "stuck" })];
    expect(saidOf(viewOf({ trail }))).toEqual({
      nameKo: "내가 누른 단추",
      text: "모르겠어요",
    });
  });
  it("책상에 낸 답은 종이에 남으므로 말로 보이지 않는다", () => {
    const trail = [stepOf(1, deskOf("m2"), answerOf("걸어서"))];
    expect(saidOf(viewOf({ trail }))).toBeNull();
  });
});

describe("새로 편 뜻(peeksOf)", () => {
  const paper = topPaper(papersOf(viewOf({ desk: deskOf("m1") })));
  if (!paper) throw new Error();
  const open = {
    ...paper,
    draft: { ...paper.draft, opened: ["s1"], words: ["early"] },
  };
  it("새로 편 문장만 그 종이의 활동과 함께 준다", () => {
    expect(peeksOf(open, { opened: ["s1", "s3"] }, "s3")).toEqual([
      { deskId: "m1", sentenceId: "s3" },
    ]);
  });
  it("새로 편 낱말은 글에 보인 꼴과, 누른 문장을 함께 준다", () => {
    const at = (word: string, touchedId: string | null) =>
      peeksOf(paper, { words: [word] }, touchedId);
    expect(at("drink", "s3")).toEqual([
      { deskId: "m1", sentenceId: "s3", word: "drinks" },
    ]);
    expect(at("early", "s6")).toEqual([
      { deskId: "m1", sentenceId: "s6", word: "early" },
    ]);
    // 누른 문장을 몰라도 한 문장에만 있으면 그 문장이고, 여럿에 있으면 빈 글이다
    expect(at("wake up", null)).toEqual([
      { deskId: "m1", sentenceId: "s1", word: "wakes up" },
    ]);
    expect(at("early", null)).toEqual([
      { deskId: "m1", sentenceId: "", word: "early" },
    ]);
  });
  it("지나온 종이와 쓰기 종이의 글에서 편 것도 그 종이의 활동으로 준다", () => {
    const trail = [stepOf(1, deskOf("m1"), { kind: "seen", words: [] })];
    const { list } = papersOf(viewOf({ trail, desk: deskOf("m7") }));
    expect(list.flatMap((p) => peeksOf(p, { opened: ["s5"] }, "s5"))).toEqual([
      { deskId: "m1", sentenceId: "s5" },
      { deskId: "m7", sentenceId: "s5" },
    ]);
  });
  it("누른 문장을 모를 때에도 이번에 편 것을 모두 주고, 그 종이에 이미 펴져 있던 것과 접은 것은 빼 둔다", () => {
    const peeked = { opened: ["s1", "s5"], words: ["early", "wake up"] };
    expect(peeksOf(open, peeked, null)).toEqual([
      { deskId: "m1", sentenceId: "s5" },
      { deskId: "m1", sentenceId: "s1", word: "wakes up" },
    ]);
    expect(peeksOf(open, {}, null)).toEqual([]);
  });
  it("앞 종이는 뜻을 접은 채로 편다: 전에 펴 둔 문장과 낱말도 다시 누르면 새로 편 것으로 준다", () => {
    const folded = foldedOf(open);
    expect(folded.draft).toMatchObject({ opened: [], words: [] });
    expect({ ...folded, draft: open.draft }).toEqual(open);
    const peeked = { opened: ["s1", "s5"], words: ["early", "wake up"] };
    expect(peeksOf(folded, peeked, null)).toHaveLength(4);
    expect(peeksOf(folded, { opened: ["s1"] }, "s1")).toEqual([
      { deskId: "m1", sentenceId: "s1" },
    ]);
  });
  it("다른 활동을 지키는 동안 돌아온 종이에 펴진 채로 놓인 뜻은 한 번 더 알릴 것으로 준다", () => {
    const kept = [{ deskId: "m2" }] as LiveView["kept"];
    expect(backOpenOf({ deskIsBack: true, kept }, open)).toEqual([
      { deskId: "m1", sentenceId: "s1" },
      { deskId: "m1", sentenceId: "", word: "early" },
    ]);
    // 지키는 활동이 없거나 돌아온 종이가 아니면 처음 편 때의 알림으로 충분하다
    expect(backOpenOf({ deskIsBack: true, kept: [] }, open)).toEqual([]);
    expect(backOpenOf({ deskIsBack: false, kept }, open)).toEqual([]);
    expect(backOpenOf({ deskIsBack: true, kept }, undefined)).toEqual([]);
    expect(backOpenOf({ deskIsBack: true, kept }, foldedOf(open))).toEqual([]);
  });
  it("접은 것, 뜻을 펴지 않는 누름, 뜻이 없는 낱말은 주지 않는다", () => {
    expect(peeksOf(open, { opened: [] }, "s1")).toEqual([]);
    expect(peeksOf(open, { words: [] }, "s1")).toEqual([]);
    expect(peeksOf(open, { picked: "s1", text: "우유" }, "s1")).toEqual([]);
    expect(peeksOf(open, { words: ["early", "juice"] }, "s2")).toEqual([]);
  });
});
