// 읽기 확인(13절 C332): 글을 다 본 뒤 아이가 이해했는지 짧게 알아보는 자리.
// 문제 수는 부모님이 고른 기준 수(13절 C333)에서 안내문으로 들어가고, 읽기 확인에 쓰는 준비된 활동은 앱이 맞고 틀림을 정하며 도움의 셈은 다른 준비된 활동과 같은 규칙을 따른다.
import { describe, expect, it } from "vitest";
import type { DidStep } from "@/core/tutor/reading/chain";
import type { LiveAct } from "@/core/tutor/reading/contract";
import { type Desk1, openTable1 } from "@/core/tutor/reading/desk";
import { eventOfLive } from "@/core/tutor/reading/input";
import {
  ASKS_MAX,
  ASKS_MIN,
  parseLive,
  WIRE_LIVE,
} from "@/core/tutor/reading/live-schema";
import { recapOf } from "@/core/tutor/reading/recap";
import { checkRangeOf } from "@/core/tutor/reading/source";
import { ANSWER_IN, MATERIALS } from "../fixtures/tutor/engine/base-material";
import { inBasePack, loadLiveSource } from "../fixtures/tutor/engine/base-pack";
import { liveWireOf } from "../fixtures/tutor/engine/fake-teacher";
import { STORY } from "../fixtures/tutor/engine/past-material";
import {
  loadPack,
  rulesWith,
  systemFor,
} from "../fixtures/tutor/engine/seed-lesson";

inBasePack();

const source = loadLiveSource();
const shelf = new Map(MATERIALS.map((m) => [m.id, m]));
const deskOf = (id: string): Desk1 => openTable1(shelf, id, STORY).desk;
const itemOf = (id: string) =>
  MATERIALS.find((m) => m.id === id) as (typeof MATERIALS)[number];
type Bare<T> = T extends unknown
  ? Omit<T, "lessonId" | "deskId" | "turn" | "clickedAt">
  : never;
const input = (desk: Desk1, act: Bare<LiveAct>) =>
  ({
    ...act,
    lessonId: "live-1",
    deskId: desk.id,
    turn: 1,
    clickedAt: 0,
  }) as LiveAct;
const stepOf = (
  turn: number,
  desk: Desk1,
  act: Bare<LiveAct>,
  more: Partial<DidStep> = {},
): DidStep => ({
  turn,
  desk,
  input: input(desk, act),
  noReply: null,
  ...eventOfLive(desk, input(desk, act)),
  say: [],
  help: "none",
  point: null,
  deskAfter: desk,
  ...more,
});
const pick = (answer: string) =>
  ({ kind: "answer", answer, text: answer, seconds: 1 }) as const;
/** 읽기 확인의 물음을 놓으며 선생님이 실제로 한 말들(12-28 의 미리 보기). 답은 없고 '형'이라는 말은 들어 있다. */
const PLAIN = [
  { ko: "이렇게 형의 아침 이야기를 끝까지 같이 읽었어요.", en: null },
  { ko: "맞아요, 형은 아침에 우유를 마셔요.", en: null },
];
const seen: Bare<LiveAct> = { kind: "seen", words: [], seconds: 1 };

/** 읽기 확인의 물음으로 더한 준비된 활동과 그 맞는 답. */
const CHECKS = [
  ["m20", "s7"],
  ["m21", "우리 형"],
  ["m22", "달걀을 먹어요"],
  ["m23", "부지런해요"],
  ["m24", "s2"],
  ["m25", "우리 형 침대"],
] as const;
const textOf = (id: string) => {
  const { stage } = itemOf(id);
  if (stage.kind === "find") return stage.find?.questionKo ?? "";
  return stage.kind === "choose"
    ? [stage.choose?.stemKo, ...(stage.choose?.options ?? [])].join(" ")
    : "";
};

describe("읽기 확인의 문제 수는 설정값이다", () => {
  const system = systemFor(source);

  it("부모님이 고르지 않으면 기본 3문제, 2 ~ 5문제가 안내문으로 들어가고 빈칸이 남지 않는다", () => {
    expect(checkRangeOf(rulesWith({ checkBase: 3 }))).toEqual({
      base: 3,
      min: 2,
      max: 5,
    });
    expect(system).toContain(
      "문제 수는 3개가 기본이고, 2개에서 5개 사이에서 정한다",
    );
    expect(system).not.toContain("{{check");
  });

  it.each([
    [3, 2, 5],
    [5, 2, 7],
    [7, 2, 7],
  ] as const)(
    "부모님이 %d문제를 고르면 %d ~ %d문제이고, 안내문의 그 밖의 글은 같다",
    (checkBase, min, max) => {
      const own = systemFor(source, { checkBase, allowMore: true });
      const line = (n: number, a: number, b: number) =>
        `문제 수는 ${n}개가 기본이고, ${a}개에서 ${b}개 사이에서 정한다`;
      expect(own).toContain(line(checkBase, min, max));
      expect(own).not.toContain("{{");
      expect(own.replace(line(checkBase, min, max), line(3, 2, 5))).toBe(
        system,
      );
    },
  );

  it("문제 수가 늘어도 가르치는 차례는 그대로다", () => {
    for (const text of [
      "글을 읽어 주고 풀어 주는 차례는 3개일 때와 같다",
      "읽기 확인으로 낸 물음에는 `isCheck` 를 true 로 적는다",
    ])
      expect(system).toContain(text);
  });

  it("6단계 수업에서는 아이가 남은 문장을 건너뛴 뒤에도 확인을 시작한다", () => {
    const six = systemFor(loadLiveSource(loadPack("six-story")));
    expect(six).toContain(
      "언제나 글을 다 가르쳤거나 아이가 '문제 풀래요'로 남은 문장을 건너뛴 뒤에 시작한다",
    );
    expect(six).not.toContain("언제나 글을 다 가르친 뒤에");
  });

  it("수는 기준이고 채워야 하는 몫이 아니며, 수업의 흐름은 선생님이 정한다", () => {
    for (const text of [
      "아래의 수와 짜임은 기준으로 삼는 값이고, 그 아이와 그날의 수업에 맞게 네가 정한다",
      "채워야 하는 수가 아니다",
      "수를 맞추려고 물음을 지어내지 않는다",
    ])
      expect(system).toContain(text);
  });

  it("요청 29 의 열 가지가 읽기 확인 절에 하나씩 적혀 있다", () => {
    const from = system.indexOf("## 읽기 확인");
    const section = system.slice(from, system.indexOf("## 마친 뒤"));
    expect(from).toBeGreaterThan(-1);
    for (const text of [
      // 충분히 가르친 다음 짧게 확인하고 마무리
      "충분히 가르치고, 아이가 글을 이해했는지 짧게 확인하고, 맺는다",
      // 정보 찾기 · 내용 이해 · 문장 관계와 순서와 간단한 추론
      "정보 찾기(무엇을 알려 주는 문장이 어디인지 글에서 찾기)",
      "내용 이해(문장이나 글이 누가 무엇을 한다는 뜻인지)",
      "관계와 추론(He 같은 말이 누구인지, 어느 일이 먼저인지, 글에 적힌 것으로 미루어 알 수 있는 것)",
      // 수업 중 확인한 것과 같은 답을 다시 묻지 않기
      "수업 중에 아이가 스스로 답해 보인 것은 다시 묻지 않는다",
      "답이 같은 물음을 꼴만 바꿔 거듭 내지 않는다",
      // 영어 문장 쓰기와 문법 빈칸은 기본 문제가 아니다
      "영어 문장을 쓰거나 만들게 하는 활동과 낱말의 꼴을 고르는 빈칸은 읽기 확인의 기본 문제로 쓰지 않는다",
      // 어려워하면 더 내지 않고 그 문제에서 다시 고르게 돕는다
      "문제를 더 내어 메우지도 않는다",
      // 아이가 더 풀고 싶을 때만 늘린다. 묻는 일은 앱이 한다(13절 C333)
      "더 풀어 볼지는 맺은 뒤에 앱이 아이에게 묻는다",
      // 답을 미리 알려 준 물음은 혼자 한 것으로 적지 않는다
      "앱은 그런 답을 아이가 혼자 한 것으로 적지 않는다",
      // 연습과 공식 단원 평가는 따로다
      "점수를 매기는 단원 평가는 앱이 따로 하고, 여기서 한 것은 거기에 들어가지 않는다",
    ])
      expect(section).toContain(text);
    // 고르게 하는 일은 앱의 쪽지가 하므로 내어 주는 말로 묻게 하지 않는다
    expect(section).not.toContain("`offers`");
  });
});

describe("마친 뒤의 차림은 앱이 이끈다(13절 C333)", () => {
  const system = systemFor(source);
  const [, rest = ""] = system.split("\n## 마친 뒤\n");
  const section = rest.split("\n## ")[0] ?? "";

  it("앱이 고르게 하는 것, 더 풀기, 새 이야기, 질문을 적는다", () => {
    for (const text of [
      "'문제 더 풀래요', '선생님께 질문할래요', '여기서 끝낼래요'",
      "틀려도 이미 마친 수업은 그대로다",
      "적혀 온 물음 가운데 이 아이에게 맞는 것",
      "답에는 한두 줄로 짧게 반응하고",
      "한두 줄로 소개하며 그 글을 책상에 올린다",
      "아이가 물은 문장은 오늘 글을 가르칠 때처럼",
    ])
      expect(section).toContain(text);
    // 앱이 빼는 것을 선생님이 가리게 하지 않는다. 묶음의 문제 수도 앱이 사실로 준다
    expect(section).not.toMatch(/금지|절대|\d문제|두 문제/);
  });

  it("앱이 주는 사실의 두 줄을 같은 이름으로 설명한다", () => {
    const [, facts = ""] = system.split("\n## 앱이 세어 주는 사실\n");
    expect(facts).toContain("\n- 읽기 확인: ");
    expect(facts).toContain("\n- 마친 뒤: ");
  });

  it("질문 예시의 수는 규격의 값과 같다", () => {
    const line = system.split("\n").find((l) => l.includes(". `askExamples`"));
    expect(line).toContain(`${ASKS_MIN} ~ ${ASKS_MAX}개`);
  });

  it("글은 언제나 펴져 있다. 접혀 있다거나 펴 보라는 말이 없다(13절 C335)", () => {
    expect(system).not.toMatch(/지문|접힌|접혀|글[을이] 펴/);
  });
});

describe("쓰기 종이는 꺼 두었다(13절 C336)", () => {
  const { startText } = loadLiveSource();
  const system = systemFor(source);
  const made = liveWireOf({
    stage: { kind: "write", taskKo: null, write: { promptKo: "무엇을 해요?" } },
  });

  it("안내문과 준비된 활동의 목록에 쓰기 종이가 없다. 그 밖의 준비된 활동은 모두 있다", () => {
    // 아는 낱말의 목록(woman, write, young)에 든 영어 낱말 write 는 종류의 이름이 아니다
    for (const text of [system.replace("woman, write, young", ""), startText])
      expect(text).not.toMatch(/write|쓰기 종이|넘어갈래요|내 말로 설명하기/);
    const writes = MATERIALS.filter(({ stage }) => stage.kind === "write");
    expect(writes.map((m) => m.id)).toEqual(["m7", "m13", "m14", "m15"]);
    for (const { id, stage } of MATERIALS)
      expect(startText.includes(`{"id":"${id}",`), id).toBe(
        stage.kind !== "write",
      );
    for (const { id } of writes)
      expect(`${system}\n${startText}`).not.toMatch(new RegExp(`\\b${id}\\b`));
  });

  it("새로 만드는 활동의 종류로 낼 수 없다. 받는 쪽은 지난 기록의 것을 그대로 읽는다", () => {
    expect(WIRE_LIVE.safeParse(liveWireOf({})).success).toBe(true);
    expect(WIRE_LIVE.safeParse(made).success).toBe(false);
    expect(parseLive(JSON.stringify(made))).toMatchObject({
      ok: true,
      value: { stage: { kind: "write" } },
    });
  });

  it("답을 글로 적어 달라고 하지 않고, 답이 필요한 물음은 책상의 활동으로 낸다고 적는다. 아이가 묻는 칸은 '질문하기'다", () => {
    expect(system).not.toMatch(/적어 봐요|선생님께 쓰기|쓰기 칸/);
    expect(system).toContain(
      "답이 필요한 물음은 책상의 활동(고르기, 문장 찾기, 두 문장 비교하기)으로 낸다",
    );
    expect(system).toContain("궁금한 것을 '질문하기' 칸으로 물을 수 있다");
  });
});

describe("읽기 확인에 쓰는 준비된 활동", () => {
  it("세 갈래가 모두 준비되어 있고, 쓰이는 때에 갈래가 적혀 있다", () => {
    const kindOf = (id: string) =>
      itemOf(id).whenKo?.match(
        /읽기 확인의 (정보 찾기|내용 이해|관계와 추론)/,
      )?.[1];
    expect(
      ["m2", "m3", "m4", "m20", "m21", "m22", "m23", "m24", "m25"].map(kindOf),
    ).toEqual([
      "내용 이해",
      "내용 이해",
      "정보 찾기",
      "정보 찾기",
      "관계와 추론",
      "관계와 추론",
      "관계와 추론",
      "정보 찾기",
      "관계와 추론",
    ]);
    // 새 문장으로 묻는 둘은 읽기 확인이 아니라 마친 뒤의 더 풀기에 쓴다(13절 C333)
    for (const id of ["m8", "m9"]) {
      expect(kindOf(id)).toBeUndefined();
      expect(itemOf(id).whenKo).toContain("더 풀기에 쓰려고 남겨 둔 것이다");
    }
    // 답이 같은 m2 와 m4 는 읽기 확인에 함께 쓰지 않게 적는다
    expect(itemOf("m2").whenKo).toContain("둘 가운데 하나만 쓴다");
    expect(itemOf("m4").whenKo).toContain("둘을 함께 쓰지 않는다");
    // 쓰기 · 문장 만들기 · 꼴을 살피는 활동에는 읽기 확인이라는 말이 없다
    for (const { stage, category, whenKo } of MATERIALS)
      if (
        stage.kind === "write" ||
        stage.kind === "build" ||
        category === "grammar"
      )
        expect(whenKo ?? "").not.toContain("읽기 확인");
  });

  it("더한 여섯은 글 이해 갈래이고, 답이 보기나 글의 문장에 하나 있으며, 선생님에게 가는 목록에 실린다", () => {
    const ids = STORY.sentences.map((s) => s.id);
    for (const [id, answer] of CHECKS) {
      const { stage, category } = itemOf(id);
      expect(category).toBe("comprehension");
      if (stage.kind === "choose") {
        const { options = [], answer: own, stemEn } = stage.choose ?? {};
        expect(own).toBe(answer);
        expect(options.filter((o) => o === answer)).toHaveLength(1);
        expect(new Set(options).size).toBe(options.length);
        // 빈칸 문장이 아니라 글의 내용을 묻는다
        expect(stemEn).toBeNull();
      } else {
        expect(stage.kind).toBe("find");
        expect(stage.kind === "find" && stage.find?.answerId).toBe(answer);
        expect(ids).toContain(answer);
      }
      // 도움을 셀 문장이 오늘 글에 있다
      expect(ANSWER_IN[id]?.length).toBeGreaterThan(0);
      for (const line of ANSWER_IN[id] ?? []) expect(ids).toContain(line);
      expect(source.startText).toContain(`"id":"${id}"`);
    }
  });

  it("물음과 보기가 다른 확인 물음(m2 · m3)의 답을 알려 주지 않는다", () => {
    for (const [id] of CHECKS) expect(textOf(id)).not.toMatch(/버스|우유|주스/);
  });

  it.each(CHECKS)(
    "%s: 앞에 도움이 없으면 혼자 맞힌 것으로, 틀리면 틀림으로 적힌다",
    (id, answer) => {
      const desk = deskOf(id);
      const outcomeOf = (picked: string) =>
        recapOf(
          [
            stepOf(1, deskOf("m1"), seen, { deskAfter: desk, say: PLAIN }),
            stepOf(2, desk, pick(picked)),
          ],
          deskOf("m1"),
          "person",
          source,
        ).items.find((i) => i.deskId === id);
      // 물음을 놓으며 한 보통 말에 '형'이 들어 있어도 답이 보인 것으로 세지 않는다
      expect(outcomeOf(answer)).toMatchObject({
        outcome: "unaided",
        answerShown: false,
      });
      const { stage } = itemOf(id);
      const other =
        stage.kind === "choose"
          ? (stage.choose?.options.find((o) => o !== answer) ?? "")
          : "s3";
      expect(outcomeOf(other)?.outcome).toBe("wrong");
    },
  );

  it.each(CHECKS)(
    "%s: 답이 든 문장을 선생님이 먼저 들려주었으면 혼자 맞힌 것으로 적지 않는다",
    (id, answer) => {
      const desk = deskOf(id);
      const [line] = ANSWER_IN[id] ?? [];
      const told = STORY.sentences.find((s) => s.id === line);
      const recap = recapOf(
        [
          stepOf(1, deskOf("m1"), seen, {
            say: [{ ko: told?.ko ?? "", en: told?.en ?? null }],
          }),
          stepOf(2, deskOf("m1"), seen, { deskAfter: desk }),
          stepOf(3, desk, pick(answer)),
        ],
        deskOf("m1"),
        "person",
        source,
      );
      expect(recap.items.find((i) => i.deskId === id)?.outcome).toBe("aided");
      expect(recap.totals).toMatchObject({ unaided: 0, aided: 1 });
    },
  );

  it("확인 물음 하나를 맞힌 것이 다른 확인 물음의 결과를 바꾸는 짝은 쓰이는 때에 적어 둔 것뿐이다", () => {
    const asked = [["m2", "버스를 타고"], ["m3", "우유"], ...CHECKS] as const;
    const plain = PLAIN.slice(0, 1);
    const changed = asked.flatMap(([first, a]) =>
      asked
        .filter(([then]) => then !== first)
        .flatMap(([then, b]) => {
          const [one, two] = [deskOf(first), deskOf(then)];
          const { items } = recapOf(
            [
              stepOf(1, deskOf("m1"), seen, { deskAfter: one, say: plain }),
              stepOf(2, one, pick(a), { deskAfter: two, say: plain }),
              stepOf(3, two, pick(b)),
            ],
            deskOf("m1"),
            "person",
            source,
          );
          const outcome = items.find((i) => i.deskId === then)?.outcome;
          return outcome === "unaided"
            ? []
            : [`${first} 뒤 ${then}: ${outcome}`];
        }),
    );
    // m21 의 물음(누가 달걀을 먹나요)이 m22 의 답(달걀을 먹어요)을 알려 준다. 둘의 쓰이는 때에 하나만 쓰라고 적어 두었다
    // m25 의 물음(고양이가 자는 침대는)은 m20 이 찾게 하는 것을 알려 준다. m25 의 쓰이는 때에 차례를 적어 두었다
    expect(changed).toEqual(["m21 뒤 m22: aided", "m25 뒤 m20: aided"]);
    expect(itemOf("m25").whenKo).toContain("m20 을 먼저 쓴다");
    for (const id of ["m21", "m22"])
      expect(itemOf(id).whenKo).toContain("둘 가운데 하나만 쓴다");
  });
});
