import { afterEach, describe, expect, it } from "vitest";
import type { LiveChain } from "@/core/tutor/reading/chain";
import type { LiveView } from "@/core/tutor/reading/contract";
import { keepOf, saysAnswer } from "@/core/tutor/reading/keep";
import type { PackJson } from "@/core/tutor/reading/material";
import { inPack, type LessonPack, packOf } from "@/core/tutor/reading/pack";
import { inBasePack, loadLiveSource } from "../fixtures/tutor/engine/base-pack";
import { liveWireOf } from "../fixtures/tutor/engine/fake-teacher";
import { seedSource, systemFor } from "../fixtures/tutor/engine/seed-lesson";
import CAKE_JSON from "../fixtures/tutor/engine/test-cake-pack.json";
import {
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

const cakeJson = () => structuredClone(CAKE_JSON) as unknown as PackJson;
const CAKE = packOf(cakeJson());
const base = loadLiveSource();
const cake = loadLiveSource(CAKE);
const both = { source: base, lessons: [cake, base] };

const startWith = (s: Served, lesson?: string) =>
  s.view(
    s.post("/api/start", { interestKo: null, ...(lesson ? { lesson } : {}) }),
  );
const chainOf = (s: Served, view: LiveView): LiveChain =>
  JSON.parse(readIn(s, view, "chains/lesson.json"));
const sentIn = (s: Served, no: number) =>
  s.calls.at(no)?.body as {
    system: { text: string }[] | string;
    messages: { content: string }[];
  };
const optionsOf = (view: LiveView) => {
  const stage = view.desk?.stage;
  return stage && stage.kind !== "write" ? stage : null;
};

describe("꾸러미를 읽는다", () => {
  it("영어 물음은 stemEn 과 questionKo 에 있고, 우리말 뜻은 활동의 칸에 없다", () => {
    const stageOf = (id: string) =>
      CAKE.shelf.find((m) => m.id === id)?.stage as Exclude<
        LessonPack["shelf"][number]["stage"],
        { kind: "write" }
      >;
    expect(stageOf("c2").choose).toMatchObject({
      stemEn: "Why was the cake salty?",
      stemKo: null,
    });
    expect(stageOf("c1").find).toEqual({
      questionKo: "What did I do at home? Find the sentence.",
      answerId: "s4",
    });
    expect(JSON.stringify(CAKE.shelf)).not.toContain("케이크는 왜 짰나요");
    // 바뀐 꼴도 누르면 뜻이 나온다
    expect(stageOf("m1").story?.glossary).toContainEqual({
      en: "hurried",
      ko: "서두르다",
    });
    expect(CAKE.paragraphStarts).toEqual({
      m1: ["s1", "s5", "s10"],
      n1: ["s1"],
      n2: ["s1", "s3"],
    });
  });
});

describe("새 수업의 안내문", () => {
  const system = systemFor(cake);

  it("글에 묶인 자리가 모두 이 글의 것이고, 34단어 글의 낱말이 남지 않는다", () => {
    // 여는 글의 마지막 줄(연 말)은 수업을 열 때 이 수업의 말로 바뀐다. 아래 '끝까지'에서 본다
    const start = cake.startText.split("\n").slice(0, -2).join("\n");
    // 앞 단계에서 배운 낱말의 목록에는 drink 가 있다
    const own = system.replace(/- 아이가 앞 단계에서 이미 배운 낱말.*/, "");
    expect(`${own}\n${start}`).not.toMatch(
      /\{\{|형의 아침|고양이|m1[89]\b|drink|버스|우유|4학년|wakes up/,
    );
    expect(system).toContain("- 단계: 6단계(CEFR A1)");
    expect(system).toContain("영어 한 문장은 10낱말을 넘지 않는다");
    expect(system).toContain('앱이 정한 "Mom\'s Birthday Cake" 하나다');
    expect(system).toContain("- because 뒤에는 까닭이 와요.");
    expect(system).toContain("'hurry 같은 말'");
    expect(system).toContain('"형 문장은", "엄마 문장은"');
    expect(system).toMatch(/oil\([^)]+\), salt\(/);
  });

  it("긴 글을 가르치는 문단이 하나 있다", () => {
    const own = "이 글은 길어서 문장마다 멈추지 않는다.";
    expect(system.split(own)).toHaveLength(2);
  });

  it("여는 글에 문장의 뜻과 끊어 읽기, 물음과 그 우리말 뜻이 함께 있다", () => {
    const lineOf = (id: string) =>
      JSON.parse(
        cake.startText.split("\n").find((l) => l.startsWith(`{"id":"${id}"`)) ??
          "null",
      );
    expect(lineOf("m1").story.sentences[6]).toEqual({
      id: "s7",
      en: "It was salty because my brother used salt, not sugar.",
      ko: "케이크는 짰어요. 형이 설탕이 아니라 소금을 넣었거든요.",
      chunks: [
        ["It was salty", "케이크는 짰어요"],
        [
          "because my brother used salt, not sugar.",
          "왜냐하면 형이 설탕이 아니라 소금을 넣었거든요",
        ],
      ],
      // 앱이 이 문장에서 이미 한 설명
      teachKo: ["It 로 시작하는 문장이에요."],
    });
    expect(lineOf("c2")).toMatchObject({
      story: "m1",
      stemEn: "Why was the cake salty?",
      askKo: "케이크는 왜 짰나요?",
      whenKo: "읽기 확인의 내용 이해로 쓸 수 있다. 시험용 문항이다.",
    });
    // 추가 연습의 것은 고른 뒤에 온다
    expect(lineOf("p1")).toBeNull();
    expect(cake.startText).toContain("- flour: 밀가루. 글에서: He hurried");
  });
});

describe("답이 보인 활동", () => {
  const deskOf = (id: string) => {
    const item = CAKE.shelf.find((m) => m.id === id);
    if (!item) throw new Error(id);
    return { id, stage: item.stage, story: CAKE.story };
  };
  const said = (ko: string, en: string | null = null) =>
    inPack(CAKE, () => saysAnswer([{ ko, en }], deskOf("c2")));

  it("영어 답을 말해도, 그 답을 우리말로 말해도 답이 보인 것이다", () => {
    expect(said("", "My brother used salt, not sugar.")).toBe(true);
    expect(said("형이 소금을 넣었어요.")).toBe(true);
    expect(said("케이크가 왜 그런 맛이었는지 볼까요?")).toBe(false);
  });

  it("가르치며 읽어 준 문장이 답과 같아도, 문제를 놓기 전의 말이면 답이 보인 것이 아니다", async () => {
    const s = await serve(both);
    let view = await startWith(s, "cake");
    // 대본의 가르치는 차례 셋과 확인 셋
    for (let i = 0; i < 4; i++) view = (await step(s, passing(view))).after;
    expect(view.desk?.id).toBe("c1");
    const { steps } = chainOf(s, view);
    const keep = inPack(CAKE, () => keepOf(steps));
    expect([...keep.shownAt]).toEqual([]);
    expect(view.desk?.answerShown).toBe(false);
  });
});

describe("고르기", () => {
  it("고른 수업이 열리고, 없는 수업은 받지 않는다", async () => {
    const s = await serve(both);
    const res = await s.post("/api/start", { interestKo: null, lesson: "x" });
    expect(res.status).toBe(400);
    const open = await startWith(s);
    expect(open.lesson).toMatchObject({ id: "cake", level: 6 });
    expect(open.desk?.story?.title).toBe("Mom's Birthday Cake");
    expect(open.say.map((l) => l.type === "talk" && l.ko)).toEqual(
      cakeJson().openKo,
    );
  });
});

describe("새 수업을 끝까지", () => {
  it("가르치는 차례 셋 → 확인 셋 → 마침 → 더 풀기 → 새 글 → 질문, 그리고 끝 종이", {
    timeout: 30_000,
  }, async () => {
    const s = await serve(both);
    let view = await startWith(s, "cake");
    const first = view;
    const placed: string[] = [];
    for (let i = 0; i < 20 && !view.closeOffer; i++) {
      const act = view.desk?.isViewOnly ? passing(view) : fitting(view);
      view = (await step(s, act)).after;
      placed.push(view.desk?.id ?? "");
    }
    expect(placed).toEqual(["m1", "m1", "m1", "c1", "c2", "c3", "c3"]);
    // 안내문과 첫 글은 이 수업의 것이다
    expect(JSON.stringify(sentIn(s, 0))).toContain("Mom's Birthday Cake");
    expect(JSON.stringify(sentIn(s, 0))).not.toMatch(
      /My Brother's Morning|형이 아침에|고양이도 한 번/,
    );
    expect(JSON.stringify(sentIn(s, 0))).toContain("엄마 생일에 있었던 일을");
    // 영어로 묻는 고르기에 글이 함께 놓인다
    const onC2 = chainOf(s, view).steps.find((t) => t.desk.id === "c2");
    expect(onC2?.desk.story?.title).toBe("Mom's Birthday Cake");

    view = (await step(s, practising(view, "same"))).after;
    // c1 · c2 · c3 과 답이 다른, 오늘 글의 추가 문항
    expect(view.desk?.id).toBe("p1");
    expect(sentIn(s, -1).messages.at(-1)?.content).toContain(
      '"askKo":"형은 왜 서둘러 가게에 갔나요?"',
    );
    view = (await step(s, fitting(view))).after;
    view = (await step(s, fitting(view))).after;
    expect(view.closeOffer).toBe(true);

    view = (await step(s, practising(view, "new"))).after;
    expect(view.desk).toMatchObject({ id: "n1", isNewStory: true });
    expect(sentIn(s, -1).messages.at(-1)?.content).toContain(
      '"paragraphs":[["s1","s2","s3"]]',
    );
    view = (await step(s, passing(view))).after;
    expect(view.desk?.id).toBe("n1a");
    expect(view.desk?.story?.title).toBe("The Little Bird");
    view = (await step(s, fitting(view))).after;
    view = (await step(s, fitting(view))).after;
    expect(view.closeOffer).toBe(true);
    expect(view.after?.askCards.length).toBeGreaterThan(2);
    const [cardKo = ""] = view.after?.askCards ?? [];
    view = (
      await step(s, {
        ...passing(view),
        kind: "talk",
        text: cardKo,
        cardKo,
      } as never)
    ).after;
    const { recap } = await s.end(view);
    expect(recap?.goalKo).toBe(CAKE.goalKo);
    expect(recap?.storyTitle).toBe("Mom's Birthday Cake");
    expect(recap?.base?.check).toMatchObject({ tried: 3, missed: 0 });
    expect(recap?.practices?.map((p) => [p.from, p.storyTitle])).toEqual([
      ["same", "Mom's Birthday Cake"],
      ["new", "The Little Bird"],
    ]);
    expect(recap?.items.find((i) => i.deskId === "c2")?.askKo).toBe(
      "Why was the cake salty?",
    );
    expect(recap?.words.map((w) => [w.word, w.ko])).toContainEqual([
      "flour",
      "밀가루",
    ]);
    expect(chainOf(s, first).lesson).toBe("cake");
    // 한 차례도 규격이나 책상에 걸리지 않았다
    expect(chainOf(s, first).steps.flatMap((t) => t.issues)).toEqual([]);
  });

  it("틀린 활동은 영어 물음 그대로 끝 종이의 '다시 볼 것'에 오르고, 우리말 물음은 화면으로 가지 않는다", async () => {
    const s = await serve(both);
    let view = await startWith(s, "cake");
    for (let i = 0; i < 4; i++) view = (await step(s, passing(view))).after;
    view = (await step(s, fitting(view))).after;
    const options = optionsOf(view)?.choose?.options ?? [];
    view = (await step(s, fitting(view, options[0]))).after;
    const done = await s.end(view);
    expect(done.recap?.left).toEqual(["Why was the cake salty?"]);
    expect(JSON.stringify(done)).not.toContain("케이크는 왜 짰나요");
  });

  it("미나가 영어 물음으로 만든 고르기에도 오늘 글이 함께 놓인다", async () => {
    const s = await serve(both, {
      answer: () =>
        liveWireOf({
          stage: {
            kind: "choose",
            taskKo: null,
            story: null,
            find: null,
            build: null,
            compare: null,
            speak: null,
            note: null,
            choose: {
              stemEn: "What did Dad do?",
              stemKo: "",
              options: ["He laughed.", "He cried."],
              answer: "He laughed.",
            },
          },
          demand: "sentence",
          category: "comprehension",
          answerSentenceId: "s8",
        }),
    });
    const open = await startWith(s, "cake");
    const { after } = await step(s, passing(open));
    expect(after.desk?.story?.title).toBe("Mom's Birthday Cake");
    expect(optionsOf(after)?.choose?.stemEn).toBe("What did Dad do?");
    expect(chainOf(s, after).steps.flatMap((t) => t.issues)).toEqual([]);
    const { recap } = await s.end((await step(s, fitting(after))).after);
    expect(recap?.items.map((i) => i.askKo)).toContain("What did Dad do?");
  });

  it("두 수업을 나란히 돌려도 글이 섞이지 않는다", async () => {
    const [a, b] = await Promise.all([serve(both), serve(both)]);
    let [one, two] = await Promise.all([
      startWith(a, "cake"),
      startWith(b, "base"),
    ]);
    for (let i = 0; i < 4; i++) {
      const [x, y] = await Promise.all([
        step(a, passing(one)),
        step(b, two.desk?.isViewOnly ? passing(two) : fitting(two)),
      ]);
      [one, two] = [x.after, y.after];
    }
    expect(one.desk?.story?.title).toBe("Mom's Birthday Cake");
    expect(two.lesson?.id).toBe("base");
    expect(JSON.stringify(a.calls)).not.toContain("My Brother's Morning");
    expect(JSON.stringify(b.calls)).not.toContain("Birthday Cake");
  });
});

describe("앞 수업을 잇는다", () => {
  it("어느 수업이든 제 글로 잇는다", async () => {
    for (const lesson of ["cake", "base"]) {
      const s = await serve(both);
      const open = await startWith(s, lesson);
      const { after } = await step(s, passing(open));
      await s.close();
      const again = await serve({ ...both, root: s.root });
      const now = await again.state();
      expect(now).toMatchObject({ resumed: true, turn: after.turn });
      expect(now.lesson?.id).toBe(lesson);
    }
  });
});

describe("만들어 둔 6단계 수업 둘", () => {
  const six = (["six-story", "six-fact"] as const).map(seedSource);

  it("안내문의 배울 것과 주제는 글의 것이고, 낱말 뒤의 조사가 맞다", () => {
    const [story = "", fact = ""] = six.map((l) => systemFor(l));
    expect(story).toContain("주제: 일요일에 부엌에서 생긴 일");
    expect(fact).toContain("주제: 꿀벌이 하는 일");
    expect(story + fact).not.toContain("냉장고");
    expect(story).toContain("(flour, 이 말은 '밀가루'라는 뜻이에요)");
    expect(fact).toContain("(honey, 이 말은 '꿀'이라는 뜻이에요)");
  });

  it.each([
    ["six-story", "이야기"],
    ["six-fact", "비문학"],
  ])(
    "%s 를 열어 마침 · 더 풀기 · 새 글까지 간다",
    async (id, genreKo) => {
      const s = await serve({ source: base, lessons: six });
      let view = await startWith(s, id);
      expect(view.lesson).toMatchObject({ id, genreKo, level: 6 });
      const all: LiveView[] = [view];
      const go = async (act: Parameters<typeof step>[1]) => {
        view = (await step(s, act)).after;
        all.push(view);
      };
      const toEnd = async () => {
        for (let i = 0; i < 20 && !view.closeOffer; i++)
          await go(view.desk?.isViewOnly ? passing(view) : fitting(view));
        expect(view.closeOffer).toBe(true);
      };
      await toEnd();
      expect(view.after?.more?.same.blockedKo).toBeNull();
      expect(JSON.stringify(view.after?.more).includes("이 이야기")).toBe(
        genreKo === "이야기",
      );
      // 새 글에는 비문학도 있어 '새 이야기'라고 하지 않는다
      expect(JSON.stringify(view.after?.more)).not.toContain("새 이야기");
      const names = {
        same: `지금 읽은 ${genreKo === "이야기" ? "이야기로" : "글로"} 더 연습하기`,
        new: "새로운 짧은 글로 도전하기",
      };
      expect(view.lesson?.practiceKo).toEqual(names);
      await go(practising(view, "same"));
      await toEnd();
      await go(practising(view, "new"));
      expect(view.desk?.isNewStory).toBe(true);
      // 새 글의 문단을 화면이 안다
      expect(view.lesson?.paragraphStarts[view.desk?.id ?? ""]?.[0]).toBe("s1");
      await toEnd();
      const { recap } = await s.end(view);
      expect(recap?.base?.check).toMatchObject({ tried: 3, missed: 0 });
      expect(recap?.practices).toHaveLength(2);
      expect(recap?.words.every((w) => w.ko !== "")).toBe(true);
      // 선생님도 아이가 누른 이름으로 듣는다
      const told = JSON.stringify(s.calls.map((c) => c.body));
      expect(told).toContain(names.same);
      expect(told).toContain(names.new);
      expect(told).not.toContain("새로운 짧은 이야기로");
      const { steps } = chainOf(s, view);
      expect(steps.flatMap((t) => t.issues)).toEqual([]);
      // 물음의 우리말 뜻은 화면으로 가지 않는다
      const pack = six.find((l) => l.pack.id === id)?.pack;
      for (const { askKo } of [...(pack?.checks ?? []), ...(pack?.more ?? [])])
        expect(JSON.stringify(all)).not.toContain(askKo);
    },
    30_000,
  );
});

// 새 글까지 가는 긴 길이라 기계가 바쁘면 5초를 넘긴다
describe("새 수업의 셈과 기록", { timeout: 30_000 }, () => {
  const six = (["six-story", "six-fact"] as const).map(seedSource);
  /** 새 글의 둘째 문항 n1b 가 놓인 데까지 대본대로 간다. */
  const atN1b = async () => {
    const s = await serve({ source: base, lessons: six });
    let view = await startWith(s, "six-story");
    const go = () => (view.desk?.isViewOnly ? passing(view) : fitting(view));
    for (let i = 0; i < 20 && !view.closeOffer; i++)
      view = (await step(s, go())).after;
    view = (await step(s, practising(view, "new"))).after;
    for (let i = 0; i < 2; i++) view = (await step(s, go())).after;
    expect(view.desk?.id).toBe("n1b");
    return { s, view };
  };
  const peekOn = async (s: Served, view: LiveView, sentenceId: string) => {
    const note = { afterTurn: view.turn, deskId: "n1", sentenceId };
    const { lessonId } = view;
    const res = await s.post("/api/peek", { lessonId, peeks: [note] });
    expect(res.status).toBe(204);
  };

  it.each([
    ["답이 든 문장", "s5", "aided", 1],
    ["답이 든 다른 문장", "s6", "aided", 1],
    ["상관없는 문장", "s1", "unaided", 0],
  ])(
    "답 문장이 여럿인 새 글의 문항에서 %s 의 뜻을 펴 보고 맞힌 것을 센다",
    async (_, line, outcome, count) => {
      const { s, view } = await atN1b();
      await peekOn(s, view, line);
      const { recap } = await s.end((await step(s, fitting(view))).after);
      const item = recap?.items.find((i) => i.deskId === "n1b");
      expect(item?.outcome).toBe(outcome);
      expect(item?.peeked).toHaveLength(count);
    },
  );

  it.each([
    ["고르기", "c5", "c2"],
    ["문장 찾기", "c2", "c5"],
  ])(
    "영어로 묻는 %s 의 물음이 보인 것은 다음 문항의 도움이 아니다",
    async (_, first, next) => {
      const ids = [first, next, next];
      const s = await serve(
        { source: base, lessons: six },
        { answer: ({ step: no }) => liveWireOf({ useMaterial: ids[no - 1] }) },
      );
      let view = await startWith(s, "six-fact");
      view = (await step(s, passing(view))).after;
      view = (await step(s, fitting(view))).after;
      expect(view.desk?.id).toBe(next);
      const { recap } = await s.end((await step(s, fitting(view))).after);
      expect(recap?.items.map((i) => [i.deskId, i.outcome])).toEqual([
        ["m1", null],
        [first, "unaided"],
        [next, "unaided"],
      ]);
    },
  );

  it("다른 확인 문항의 답을 알려 주는 문항에는 무엇을 먼저 쓸지 적혀 있다", () => {
    const missing = six.flatMap(({ pack }) => {
      const checks = pack.checks ?? [];
      return checks.flatMap(({ id, tells, whenKo }) =>
        checks
          .filter(({ answerKey }) => tells?.includes(answerKey))
          .filter(
            (told) =>
              !whenKo
                .split(/(?<=\.) /)
                .some(
                  (line) =>
                    /도 쓰려면 .*먼저 쓴다\.$/.test(line) &&
                    line.split(/[^a-z0-9]+/).includes(told.id),
                ),
          )
          .map((told) => `${pack.id} ${id}→${told.id}`),
      );
    });
    expect(missing).toEqual([]);
  });
});
