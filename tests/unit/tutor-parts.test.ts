// 읽기 시제품 서버의 순수한 부분(입력의 자리 · 안내문 · 규격 · 말의 줄 · 모은 문장 · 끝 종이)의 시험. 네트워크를 쓰지 않는다.
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { causesBefore, causesOf } from "@/core/tutor/reading/causes";
import type { DidStep, KeepStep } from "@/core/tutor/reading/chain";
import type { LiveAct, Stage1 } from "@/core/tutor/reading/contract";
import {
  advanceTable1,
  answers1Of,
  type Desk1,
  openTable1,
} from "@/core/tutor/reading/desk";
import { facts1Of } from "@/core/tutor/reading/facts";
import { eventOfLive, readTalkAs } from "@/core/tutor/reading/input";
import { answerLinesOf, keepOf, saysAnswer } from "@/core/tutor/reading/keep";
import {
  type Kept,
  parseLive,
  WIRE_LIVE,
} from "@/core/tutor/reading/live-schema";
import { nowStepOf } from "@/core/tutor/reading/outcome";
import { recapOf } from "@/core/tutor/reading/recap";
import {
  closedLinesOf,
  liveSayOf,
  type SaidLine,
  sayLinesOf,
} from "@/core/tutor/reading/say";
import { Refused } from "@/core/tutor/reading/shape";
import {
  answerLineOf,
  contentWords,
  touchesOf,
} from "@/core/tutor/reading/spots";
import { deskPutAtOf } from "@/core/tutor/reading/steps";
import {
  againTextOf,
  fairFactsOf,
  keepTextOf,
  madeHelpTextOf,
} from "@/core/tutor/reading/teacher-text";
import { WIRE_TURN1 } from "@/core/tutor/reading/turn-schema";
import {
  ANSWER_IN,
  ASKED_KO,
  MATERIALS,
} from "../fixtures/tutor/engine/base-material";
import {
  COUNT_RULES,
  describeBase,
  inBasePack,
  loadLiveSource,
} from "../fixtures/tutor/engine/base-pack";
import { MORE_ITEMS } from "../fixtures/tutor/engine/base-practice";
import { liveWireOf } from "../fixtures/tutor/engine/fake-teacher";
import { fakeStage } from "../fixtures/tutor/engine/fake-wire";
import {
  MATERIALS as PAST_MATERIALS,
  STORY,
} from "../fixtures/tutor/engine/past-material";
import { systemFor } from "../fixtures/tutor/engine/seed-lesson";

inBasePack();

const source = loadLiveSource();
/** 저장소에 든 실제 Claude 수업의 기록. 읽기만 하고, 없는 곳(워크트리만 옮긴 곳)에서는 그 시험을 건너뛴다. */
const realLesson = (id: string) =>
  fileURLToPath(
    new URL(
      `../../../../../.superpowers/sdd/2026-12-23-AI-수업-구조-재검토/exp-records/exp17-live1-call/${id}/chains/lesson.json`,
      import.meta.url,
    ),
  );
const REAL_LESSON = realLesson("live-20261226-220934");
const REAL_LESSON_1 = realLesson("live-20261226-212426");
const REAL_LESSON_3 = realLesson("live-20261226-233315");
const REAL_LESSON_6 = realLesson("live-20261227-004429");
const REAL_LESSON_8 = realLesson("live-20261227-012904");
const shelf = new Map(MATERIALS.map((m) => [m.id, m]));
const deskOf = (id: string): Desk1 => openTable1(shelf, id, STORY).desk;
const madeOf = (id: string, stage: Stage1): Desk1 => ({
  ...openTable1(new Map([[id, { stage, category: "other" }]]), id, STORY).desk,
  isMade: true,
});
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
const eventIn = (id: string, act: Bare<LiveAct>) =>
  eventOfLive(deskOf(id), input(deskOf(id), act));
type Said = (typeof STORY.sentences)[number];
const newChoose = fakeStage("choose", {
  stemEn: "My sister ___ to school.",
  stemKo: "언니는 학교에 가요.",
  options: ["go", "goes"],
  answer: "goes",
});

describeBase("입력의 자리: 선생님에게 보내는 글 다섯", () => {
  it.each<[string, string, Bare<LiveAct>, string]>([
    [
      "answer(choose)",
      "m2",
      { kind: "answer", answer: "걸어서", text: "걸어서", seconds: 5 },
      `[입력의 자리: 책상의 활동 m2(choose)에 낸 답] choose 에서 보기를 하나 골랐다: "걸어서". 이 입력에는 고른 까닭이 들어 있지 않다. 앱의 판정: 틀림. 걸린 시간 빨리.`,
    ],
    [
      "answer(find)",
      "m4",
      { kind: "answer", answer: "s5", text: "아무 글", seconds: 9.4 },
      `[입력의 자리: 책상의 활동 m4(find)에 낸 답] find 에서 문장을 눌렀다: "He takes the bus to school." 이 입력에는 이 문장을 고른 까닭이 들어 있지 않다. 앱의 판정: 맞음. 걸린 시간 보통.`,
    ],
    [
      "answer(compare)",
      "m6",
      { kind: "answer", answer: "drinks", text: "drinks", seconds: 3 },
      `[입력의 자리: 책상의 활동 m6(compare)에 낸 답] compare 에서 낱말을 하나 눌렀다: "drinks". 이 입력에는 고른 까닭이 들어 있지 않다. 걸린 시간 빨리.`,
    ],
    [
      "write",
      "m7",
      { kind: "write", text: "형은 버스를 타요", seconds: 20 },
      `[입력의 자리: 책상의 활동 m7(write)에 쓴 글. 물음: "형의 아침은 어떤 이야기였어요? 우리말로 한두 마디 적어 줘요."] 아이가 이렇게 썼다: "형은 버스를 타요"`,
    ],
    [
      "seen",
      "m1",
      { kind: "seen", words: ["wake up"], seconds: 40 },
      `[입력의 자리: 책상의 활동 m1(story)에서 '계속해요'를 누름] 낱말 "wake up"의 뜻을 눌러 보고 '계속해요' 단추를 눌러 다음으로 넘어가자고 했다. 읽었거나 알아들었다는 뜻은 아니다. 글을 읽었는지, 어디까지 봤는지는 앱이 모른다. 걸린 시간 오래.`,
    ],
    [
      "talk",
      "m2",
      { kind: "talk", text: "저도 버스 타요?" },
      `[입력의 자리: '질문하기' 칸. 지금 책상의 활동 m2(choose)에 낸 답이 아니다] 아이가 이렇게 썼다: "저도 버스 타요?"`,
    ],
    [
      "stuck",
      "m2",
      { kind: "stuck" },
      `[입력의 자리: '모르겠어요' 단추. 책상의 활동 m2(choose)을 하다가 눌렀다] 아이가 모르겠다고 했다.`,
    ],
  ])("%s", (_, id, act, text) => {
    expect(eventIn(id, act).event.textKo).toBe(text);
  });

  it("만든 문장은 그대로 사실이라 덧붙이지 않고, 뜻을 눌러 보지 않았으면 단추만 적는다", () => {
    const cards = fakeStage("build", {
      frameEn: null,
      tiles: ["I", "drink", "milk"],
      answerEn: "I drink milk.",
      alsoOk: [],
    });
    const desk = madeOf("t1", cards);
    const answer = "I drink milk.";
    const built = eventOfLive(
      desk,
      input(desk, { kind: "answer", answer, text: answer, seconds: 12 }),
    );
    expect(built.event.textKo).toBe(
      `[입력의 자리: 책상의 활동 t1(build)에 낸 답] build 에서 카드로 문장을 만들었다: "I drink milk." 걸린 시간 보통.`,
    );
    const seen = eventIn("m5", { kind: "seen", words: [], seconds: 2 });
    expect(seen.event.textKo).toContain(
      "] '다 봤어요' 단추를 눌러 다음으로 넘어가자고 했다. 글을 읽었는지, 어디까지 봤는지는 앱이 모른다. 걸린 시간 빨리.",
    );
  });

  it("선생님에게는 초를 주지 않고 셋으로 나누며, 기록에는 초가 남는다", () => {
    const paceOf = (seconds: number) =>
      eventIn("m4", { kind: "answer", answer: "s5", text: "", seconds });
    for (const [seconds, pace] of [
      [0, "빨리"],
      [7, "빨리"],
      [8, "보통"],
      [29, "보통"],
      [30, "오래"],
    ] as const) {
      const { event, didKo } = paceOf(seconds);
      expect(event.textKo).toContain(`걸린 시간 ${pace}.`);
      expect(event.textKo).not.toMatch(/\d+초|s5/);
      expect(didKo).toContain(`s5 "He takes the bus to school."`);
      expect(didKo).toContain(`걸린 시간 ${seconds}초`);
      expect(event.act).toMatchObject({ seconds });
    }
  });

  it("말하기와 모르겠어요는 활동을 한 것이 아니고, 말은 물음표가 있어도 said 하나다", () => {
    const talk = eventIn("m2", { kind: "talk", text: "왜요?" });
    expect(talk).toMatchObject({
      mark: null,
      event: { did: false, act: { type: "said", text: "왜요?" } },
    });
    expect(eventIn("m2", { kind: "stuck" })).toMatchObject({
      mark: null,
      event: { did: false, act: { type: "stuck" } },
    });
  });

  it("표시는 준비된 choose 와 find 에만 있고, 새로 만든 활동과 견주기에는 없다", () => {
    const right = { kind: "answer", text: "", seconds: 1 } as const;
    expect(eventIn("m2", { ...right, answer: "버스를 타고" }).mark).toBe(
      "right",
    );
    expect(eventIn("m4", { ...right, answer: "s1" }).mark).toBe("wrong");
    expect(eventIn("m6", { ...right, answer: "drinks" }).mark).toBeNull();
    const made = madeOf("t1", newChoose);
    const own = eventOfLive(made, input(made, { ...right, answer: "goes" }));
    expect(own.mark).toBeNull();
    expect(own.event.textKo).not.toContain("앱의 판정");
  });

  it("책상의 활동에 맞지 않는 입력은 받지 않는다", () => {
    const answer = { kind: "answer", text: "", seconds: 1 } as const;
    for (const [id, act] of [
      ["m2", { ...answer, answer: "비행기로" }],
      ["m4", { ...answer, answer: "s99" }],
      ["m1", { ...answer, answer: "s1" }],
      ["m5", { ...answer, answer: "drink" }],
      ["m2", { kind: "write", text: "가", seconds: 1 }],
      ["m2", { kind: "seen", words: [], seconds: 1 }],
    ] as [string, Bare<LiveAct>][])
      expect(() => eventIn(id, act), id).toThrow(Refused);
  });

  it("책상에 없는 낱말과 카드로 만들 수 없는 문장은 받지 않는다", () => {
    const answerOn = (desk: Desk1, answer: string) => () =>
      eventOfLive(
        desk,
        input(desk, { kind: "answer", answer, text: answer, seconds: 1 }),
      );
    for (const word of ["drink", "Brother", "milk."])
      expect(answerOn(deskOf("m6"), word), word).not.toThrow();
    for (const word of ["zebra", "drin", "juice milk", "."])
      expect(answerOn(deskOf("m6"), word), word).toThrow(Refused);

    const cards = {
      tiles: ["My brother", "takes", "take", "the bus"],
      answerEn: "My brother takes the bus.",
      alsoOk: [],
    };
    const free = madeOf("t1", fakeStage("build", { ...cards, frameEn: null }));
    for (const text of ["my brother take the bus", "The bus takes my brother."])
      expect(answerOn(free, text), text).not.toThrow();
    for (const text of ["My brother rides the bus.", "takes takes", "My bus"])
      expect(answerOn(free, text), text).toThrow(Refused);
    const framed = madeOf(
      "t2",
      fakeStage("build", { ...cards, frameEn: "Look! My ___ takes ___ now." }),
    );
    expect(answerOn(framed, "Look! My take takes the bus now.")).not.toThrow();
    for (const text of [
      "My take takes the bus now.",
      "Look! My a takes b now.",
    ])
      expect(answerOn(framed, text), text).toThrow(Refused);
  });

  it("뜻을 눌러 본 낱말은 그 종이에 보이는 것만 받는다", () => {
    const see =
      (id: string, ...words: string[]) =>
      () =>
        eventIn(id, { kind: "seen", words, seconds: 1 });
    expect(see("m1", "wake up", "arrives", "take")).not.toThrow();
    expect(see("m5", "drinks")).not.toThrow();
    expect(see("m17", "sings")).not.toThrow();
    expect(see("m1", "early", "zebra")).toThrow(Refused);
    expect(see("m5", "early")).toThrow(Refused);
    expect(see("m1", "")).toThrow(Refused);
  });
});

describeBase("안내문과 설정", () => {
  it("보내는 안내문에 speak 와 음성 인식의 글이 없고, 채우지 않은 자리가 없다", () => {
    const system = systemFor(source);
    expect(system).not.toMatch(/speak|음성 인식|소리로도|\{\{/);
    expect(system).toContain("종류(`kind`)는 여섯이다");
    expect(system.split("## 이 수업의 원칙")).toHaveLength(2);
  });

  it("차례 글에는 그 차례의 사실만 있고, 칸을 적는 법은 안내문에 규격의 차례대로 한 번 적힌다", () => {
    expect(source.turnText).toBe(
      "[앱] 지금 책상: {{deskNow}}\n[앱] 방금 아이가 한 것: {{event}}\n[앱] 기록에서 센 사실:\n{{facts}}",
    );
    const system = systemFor(source);
    const [, rest = "", ...more] = system.split("\n## 네 차례에 정하는 것\n");
    expect(more).toEqual([]);
    const items = rest.split("\n").filter((l) => /^\d+\. /.test(l));
    expect(items.map((l) => /^(\d+)\. (?:`(\w+)`|책상)/.exec(l)?.[2])).toEqual([
      "say",
      "offers",
      "read",
      "move",
      "help",
      undefined,
      "done",
      "kept",
      "isCheck",
      "askExamples",
    ]);
    // 책상의 칸은 한 항목에 모아 적는다
    for (const key of ["useMaterial", "stage", "point"])
      expect(items[5]).toContain(`\`${key}\``);
  });
});

describeBase("아이에게 하는 말", () => {
  const sectionOf = (name: string) => {
    const [, rest = ""] = systemFor(source).split(`\n## ${name}\n`);
    return rest.split("\n## ")[0] ?? "";
  };
  const talk = sectionOf("아이에게 하는 말");

  it("한 차례의 말을 정해진 칸으로 나누지 않고, 아이가 무엇을 알 수 있어야 하는지로 말한다", () => {
    // 13절 C324: 가르치는 차례의 말은 한두 문장으로 묶지 않고, 아이가 한 번에 듣고 따라올 수 있는 만큼으로 한다
    expect(talk).toContain(
      "듣지 못한 쉬운 문장 두셋을 읽어 주고 풀어 주는 정도가 한 차례에 알맞고",
    );
    expect(talk).not.toContain("한국어 문장 하나나 둘");
    expect(talk).toContain("정해진 첫마디는 없다");
    // 말을 칸으로 나누고 첫마디를 정해 주던 줄(13절 C315: 선생님의 말을 일정한 꼴로 강제하지 않는다)
    for (const old of [
      "- 첫 문장: ",
      "- 둘째 문장: ",
      '"맞아요, 이 문장이에요"',
      '"괜찮아요, 같이 봐요"',
    ])
      expect(talk).not.toContain(old);
    // 따로 한마디씩 하게 이끌던 줄
    const system = systemFor(source);
    for (const old of [
      "자연스럽게 수업으로 돌아온다",
      "네 말이 하던 활동의 물음으로 이어지면 된다",
      "반응과 설명만 적는다",
    ])
      expect(system).not.toContain(old);
  });

  it("아이가 한 것은 그대로, 까닭은 글에 대한 설명으로 말하게 한다", () => {
    for (const text of [
      // 넘기는 단추만 눌렀을 때 다 보았다고 말하지 않게, 무엇을 말할지를 적는다(재판정 1 의 차례 1 "다 봤군요!", 13절 C324 로 '계속해요')
      "'계속해요'를 눌렀으면 하던 이야기를 잇는다",
      "그대로 되읽는 것",
      "필요한 때에만 한다",
      "기록에 없으므로 말하지 않는다",
      "앱이 '도움 없이 맞힘'이라고 세어 보내도 앱이 센 도움이 없었다는 뜻일 뿐이라, 아이에게 혼자 했다고 말할 근거가 되지 않는다",
      "까닭은 아이가 아니라 글에 대한 설명으로 말한다",
    ])
      expect(talk).toContain(text);
    // 수업에서 글자 그대로 되풀이된 보기 글은 안내문에 두지 않는다(task64 판정 I1)
    for (const copied of [
      "He 는 앞에 나온 형이고",
      "형이 마시는 것이라 drinks 예요",
      "영어로는 이렇게 적어요",
    ])
      expect(systemFor(source)).not.toContain(copied);
    expect(systemFor(source)).not.toContain("실제로 한 것을 짚어 말한다");
  });

  it("답을 냈으면 맞았는지를 아이가 알 수 있게 하고, 알리는 말은 선생님이 정한다", () => {
    for (const text of [
      "그 답으로 알게 된 것을 말한다",
      "그 말에서 답이 맞았는지도 알 수 있게 한다",
      "네가 만든 활동",
      "네가 적은 답과 글에 견주어",
    ])
      expect(talk).toContain(text);
  });

  it("통하지 않은 설명은 방법을 바꾸고, 누구의 이야기인지를 가리고, 글의 뜻으로 돌아온다", () => {
    const system = systemFor(source);
    for (const text of [
      "같은 말을 되풀이하지 않고 방법을 바꾼다",
      "누구의 이야기인지를 가려서 받는다",
      "아이의 '나'를 그대로 옮기지 않고",
      "이 수업은 글을 읽고 뜻을 아는 수업이다",
      "글의 어디를 보면 되는지를 더 작게 나누어 알려 주는 것도 방법이다",
      "'나'나 '내'로 옮기지 않고 I 라고 부른다",
      "글을 아이와 끝까지 함께 본 뒤에는 바로 맺지 않고, 아래 '읽기 확인'으로 아이가 글을 이해했는지 짧게 알아본 뒤에 맺는다",
      "아이가 힘들어하거나 그만하고 싶어 하면 줄이거나 건너뛴다",
      "읽기 확인을 마쳤으면 맺기 좋은 때다",
      "여기서 끝낼지를 단추로 고르게 한다",
      "맺는 말에서 답을 적어 달라고 하지 않고, 문제를 하나 더 풀자고도 하지 않는다",
      "아이가 그만하고 싶다고 하면 그 말을 받아 주고 `done` 을 낸다",
      "아이가 지쳤거나 그만하고 싶어 하면 설명을 늘리지 않는다",
      "더 할 설명은 아이가 누르거나 물은 것을 보고 잇는다",
      "지어낸 이야기임을 아이가 알 수 있게 한다",
      "아이가 더 하기를 골랐으면 아이가 하려는 것을 따른다",
      "고친 문장을 `en` 칸에 따로 적고",
      "그 답의 낱말을 네 말에 옮겨 적지 않는다",
      "지금 고르기의 답만을 먼저 적은 차례의 도움은 그 활동에 세지 않는다",
      "아이가 He 를 물었으면 He 가 든 문장에 남는다",
      "맞는지 먼저 살핀다",
      "어디까지 맞고 어떤 때에는 맞지 않는지를 함께 말한다",
      "아이는 언제든(네 응답을 기다리는 동안에도) '그만할래요' 단추로",
      "사람의 삶(먹은 것, 가족, 집, 키우는 동물)을 사실처럼 지어내지 않고",
      "아이의 말에 두 가지가 들어 있으면 둘 다 받는다",
    ])
      expect(system).toContain(text);
  });

  it("글에 없는 영어 문장을 들려줄 때는 말이 그 문장을 이어 준다", () => {
    const line = talk.split("\n").find((l) => l.startsWith("- `say` 의 한 줄"));
    expect(line).toContain(
      "바로 앞의 `talkKo` 가 그 문장이 무엇인지 이어 준다",
    );
    expect(line).toContain(
      "글에 있는 문장은 읽히는 동안 책상의 글에서 짚이므로 따로 이어 주지 않아도 된다",
    );
    expect(line).toContain("이어 주는 말은 정해져 있지 않다");
  });
});

describeBase("'다 봤어요'는 읽었다는 뜻이 아니다", () => {
  it("안내문이 앱이 본 것과 모르는 것을 예로 적고, 다 보았다고 세지 않는다", () => {
    const system = systemFor(source);
    for (const text of [
      '"단추를 눌렀네요"는 앱이 본 것이고 "끝까지 읽었네요"나 "알아들었네요"는 앱이 모르는 것이다',
      "아이가 답한 활동과, 넘기는 단추를 누른 글 · 쪽지 · 견주기 종이를 갈래마다 센다",
    ])
      expect(system).toContain(text);
    expect(system).not.toContain("다 본 활동");
  });

  it("안내문이 '다 봤어요' 뒤에는 그 종이가 책상에 없을 수 있다는 사실을 적는다", () => {
    expect(systemFor(source)).toContain(
      '네 말이 보일 때에는 그 종이가 이미 책상에 없을 수 있으므로, 왼쪽이나 오른쪽 같은 자리가 아니라 누구의 문장인지로 가리킨다("아빠 문장은"). 문장을 보여 줄 때는 빈칸을 채운 온전한 문장을 `en` 칸에 적는다.',
    );
  });

  it("칸의 이름은 안내문에서도 '질문하기'다", () => {
    const system = systemFor(source);
    expect(system).toContain("'질문하기' 칸");
    expect(system).not.toContain("선생님께 말하기");
  });
});

describeBase("문법 사실: 한 문장만 떼어 말해도 맞는 글", () => {
  it("확인을 거친 사실은 지키고, 설명하는 말은 선생님이 고른다", () => {
    const system = systemFor(source);
    const [, rest = ""] = system.split("## 문법 사실\n");
    const section = rest.split("\n## ")[0] ?? "";
    // 13절 C324: 확인을 거친 사실은 지키고, 설명하는 말은 선생님이 고른다(쪽지에 맡기지 않는다)
    expect(section).toContain(
      "설명하는 말은 그때의 아이와 문장에 맞게 네가 고르되(외워 둔 한 문장을 되풀이하지 않는다), 사실은 이대로 지킨다",
    );
    expect(section).not.toContain("규칙을 네 말로 줄여 말하지 않고");
    // 재료 꾸러미의 사실이 그대로 적힌다
    for (const line of source.lesson.json.elementKo)
      expect(section).toContain(`\n- ${line}`);
  });

  it("아이에게 하는 말의 예는 종이에 보이는 낱말로 가리킨다", () => {
    const system = systemFor(source);
    expect(system).toContain(
      "'누가', 'wake 같은 말'처럼 종이에 보이는 낱말로 가리켜 말한다",
    );
    expect(system).not.toContain("하는 일 말");
  });
});

describeBase("오늘 글은 비워 두어도 놓인다", () => {
  const empty = { stage: null, category: "other", useMaterial: null } as const;
  const mainFind = fakeStage("find", {
    questionKo: "고양이는 어디에서 자나요?",
    answerId: "s7",
  });
  const mainChoose = fakeStage("choose", {
    stemEn: null,
    stemKo: "고양이는 어디에서 자나요?",
    options: ["침대", "소파"],
    answer: "침대",
  });

  it("앞 책상에 글이 없었어도 새 find 와 stemEn 없는 새 choose 에 오늘 글이 함께 놓인다", () => {
    const start = openTable1(shelf, "m1", STORY);
    // 글이 없는 종이: 쪽지 · 견주기 · 쓰기
    for (const id of ["m10", "m5", "m7"]) {
      const { table } = advanceTable1(start, { ...empty, useMaterial: id });
      expect(table.desk.story, id).toBeNull();
      for (const stage of [mainFind, mainChoose]) {
        expect(stage.story).toBeNull();
        const next = advanceTable1(table, { ...empty, stage }).table;
        expect(next.desk.story, `${id} ${stage.kind}`).toEqual(STORY);
      }
    }
  });

  it("선생님이 새 글을 낸 뒤에는 그 글이 놓이고, m1 을 올리면 오늘 글로 돌아온다(안내문에 적은 예외)", () => {
    const story = {
      title: "My Dog",
      sentences: [{ id: "s1", en: "My dog runs.", ko: "우리 개는 달려요." }],
      glossary: [],
    };
    const start = openTable1(shelf, "m1", STORY);
    const own = advanceTable1(start, {
      ...empty,
      stage: { ...mainFind, kind: "story", find: null, story },
    }).table;
    const next = { ...empty, stage: mainFind };
    expect(advanceTable1(own, next).table.desk.story).toEqual(story);
    // 제 글이 없는 준비된 활동을 올릴 때도 같다
    const m4 = { ...empty, useMaterial: "m4" };
    expect(advanceTable1(own, m4).table.desk.story).toEqual(story);
    const back = advanceTable1(own, { ...empty, useMaterial: "m1" }).table;
    expect(advanceTable1(back, next).table.desk.story).toEqual(STORY);
  });

  it("안내문이 그 사실을 적는다", () => {
    const system = systemFor(source);
    for (const text of [
      "오늘 글을 보고 답하게 할 때는 `story` 를 비워 둔다. 비워 두면 앞 책상에 글이 없었어도 앱이 오늘 글을 함께 놓는다. 새 글을 낼 때만 `story` 를 채운다.",
      "`stemEn` 없이 글의 내용을 물으면 앱이 오늘 글을 함께 놓는다.",
      "준비된 활동을 올릴 때도, 그 활동에 제 글이 따로 없으면 같다. 하던 활동은 덮이기 전에 보이던 글과 함께 다시 놓인다.",
    ])
      expect(system).toContain(text);
    expect(system).not.toContain("책상에 있던 글이 함께 보인다");
  });
});

describeBase("응답의 규격", () => {
  const wire = liveWireOf({
    lines: [{ talkKo: "좋아요.", en: "", meaningKo: "" }],
  });

  it("say 가 맨 앞이고 세 글 칸이며, 바로 뒤에 offers 가 오고, 그 밖의 칸은 지난 규격과 같고, speak 와 write 가 없고 kept 와 isCheck · askExamples 가 뒤에 붙는다", () => {
    const shape = WIRE_LIVE.shape;
    expect(Object.keys(shape)).toEqual([
      "say",
      "offers",
      ...Object.keys(WIRE_TURN1.shape).filter((k) => k !== "say"),
      "kept",
      "isCheck",
      "askExamples",
    ]);
    expect(shape.kept.shape.decision.options).toEqual([
      "none",
      "return",
      "later",
      "let_go",
    ]);
    expect(Object.keys(shape.stage.shape)).toEqual([
      ...Object.keys(WIRE_TURN1.shape.stage.shape),
      "answerSentenceId",
    ]);
    expect(Object.keys(shape.say.element.shape)).toEqual([
      "talkKo",
      "en",
      "meaningKo",
    ]);
    const kinds = shape.stage.shape.kind.options as readonly string[];
    expect(kinds).toEqual(
      WIRE_TURN1.shape.stage.shape.kind.options.filter(
        (k) => k !== "speak" && k !== "write",
      ),
    );
    expect(JSON.stringify(z.toJSONSchema(WIRE_LIVE))).not.toMatch(
      /speak|write/,
    );
  });

  it("맞는 응답을 읽고, speak 와 지난 꼴의 say 는 받지 않는다", () => {
    expect(parseLive(JSON.stringify(wire)).ok).toBe(true);
    const speak = {
      ...wire,
      stage: { ...wire.stage, kind: "speak", bodyJson: '{"mode":"repeat"}' },
    };
    expect(parseLive(JSON.stringify(speak)).ok).toBe(false);
    const old = { ...wire, say: [{ ko: "좋아요.", en: "" }] };
    expect(parseLive(JSON.stringify(old)).ok).toBe(false);
    expect(parseLive("{").ok).toBe(false);
  });

  it("답이 든 문장의 칸은 없으면 null 이고, 없거나 모르는 값이어도 응답을 버리지 않는다", () => {
    const readOf = (stage: object) => {
      const read = parseLive(
        JSON.stringify({ ...wire, stage: { ...wire.stage, ...stage } }),
      );
      return read.ok ? read.value.answerSentenceId : read;
    };
    expect(readOf({ answerSentenceId: "s6" })).toBe("s6");
    expect(readOf({ answerSentenceId: " s6 " })).toBe("s6");
    for (const none of [null, "", undefined, 6])
      expect(readOf({ answerSentenceId: none })).toBeNull();
    const choose = liveWireOf({ stage: newChoose, answerSentenceId: "s2" });
    expect(choose.stage.answerSentenceId).toBe("s2");
    expect(wire.stage.answerSentenceId).toBeNull();
    expect(WIRE_LIVE.safeParse(wire).success).toBe(true);
    const system = systemFor(source);
    expect(system).toContain("\n- `answerSentenceId`: ");
    expect(system).toContain("맞고 틀림을 정하는 데는 쓰지 않는다");
  });

  it("하던 활동의 칸이 없거나 모르는 값이어도 응답을 버리지 않고 '정한 것 없음'으로 읽는다", () => {
    const later = { decision: "later", whyKo: "먼저 볼 것이 있다" };
    const read = parseLive(JSON.stringify({ ...wire, kept: later }));
    expect(read).toMatchObject({ ok: true, value: { kept: later } });
    expect(read.issues).toEqual([]);
    const { kept: _, ...old } = wire;
    for (const odd of [old, { ...wire, kept: { decision: "drop" } }]) {
      const now = parseLive(JSON.stringify(odd));
      expect(now).toMatchObject({
        ok: true,
        value: { kept: { decision: "none", whyKo: "" } },
      });
      expect(now.issues.join()).toContain("kept");
    }
  });
});

describeBase("막지 않고 걸린 것에 적기", () => {
  const issuesOf = (...lines: SaidLine[]) => {
    const read = parseLive(JSON.stringify(liveWireOf({ lines })));
    expect(read.ok).toBe(true);
    return read.issues.join("\n");
  };

  it("뜻이 빈 영어 문장과 말이 하나도 없는 응답을 적는다", () => {
    const talk = { talkKo: "네.", en: "", meaningKo: "" };
    expect(issuesOf(talk)).toBe("");
    expect(
      issuesOf(talk, { talkKo: "", en: "Dogs run.", meaningKo: " " }),
    ).toContain("뜻이 빈 줄");
    expect(issuesOf()).toContain("말이 하나도 없다");
    expect(issuesOf({ talkKo: " ", en: "", meaningKo: "" })).toContain(
      "말이 하나도 없다",
    );
  });
});

describeBase("말의 줄", () => {
  const lines = [
    {
      talkKo: "이 문장을 봐요.",
      en: "I drink juice!",
      meaningKo: "저는 주스를 마십니다.",
    },
    {
      talkKo: "",
      en: "My dog drinks water.",
      meaningKo: "우리 개는 물을 마셔요.",
    },
    { talkKo: "잘 봤어요.", en: "", meaningKo: "" },
    { talkKo: " ", en: "", meaningKo: "" },
  ];
  const live = liveSayOf(lines);

  it("한국어 말과 영어 문장이 갈리고, 재료에 있는 문장은 재료의 뜻을 쓴다", () => {
    expect(live).toEqual([
      { type: "talk", ko: "이 문장을 봐요." },
      {
        type: "sentence",
        en: "I drink juice!",
        meaningKo: "나는 주스를 마셔요.",
        meaningFrom: "material",
      },
      {
        type: "sentence",
        en: "My dog drinks water.",
        meaningKo: "우리 개는 물을 마셔요.",
        meaningFrom: "teacher",
      },
      { type: "talk", ko: "잘 봤어요." },
    ]);
    expect(sayLinesOf(live)).toEqual([
      { ko: "이 문장을 봐요.", en: null },
      { ko: "나는 주스를 마셔요.", en: "I drink juice!" },
      { ko: "우리 개는 물을 마셔요.", en: "My dog drinks water." },
      { ko: "잘 봤어요.", en: null },
    ]);
  });

  it("준비된 활동(견주기 · 쪽지 · 새 문장)의 뜻도 재료의 뜻이다", () => {
    for (const en of [
      "Dad reads books.",
      "My dog runs fast.",
      "My cat drinks milk.",
    ])
      expect(liveSayOf([{ talkKo: "", en, meaningKo: "다른 뜻" }])).toEqual([
        expect.objectContaining({ meaningFrom: "material" }),
      ]);
  });

  it("흘려 받는 글에서는 닫힌 줄만 읽는다", () => {
    const text = JSON.stringify({
      say: [
        { talkKo: '괄호 } 와 " 따옴표', en: "", meaningKo: "" },
        { talkKo: "둘", en: "", meaningKo: "" },
      ],
      move: { say: [{ talkKo: "아님", en: "", meaningKo: "" }] },
    });
    const first = text.indexOf("},") + 1;
    expect(closedLinesOf(text.slice(0, first - 1))).toEqual([]);
    expect(closedLinesOf(text.slice(0, first)).map((l) => l.talkKo)).toEqual([
      '괄호 } 와 " 따옴표',
    ]);
    expect(closedLinesOf(text)).toHaveLength(2);
    expect(closedLinesOf('{"say":[{"ko":"옛 꼴"}]}')).toEqual([]);
  });
});

describeBase("끝 종이는 기록에서만 센다", () => {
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

  it("한 활동만 차례대로 적고, 도움과 남은 물음과 쓴 말을 가른다", () => {
    const recap = recapOf(
      [
        stepOf(1, deskOf("m1"), { kind: "seen", words: [], seconds: 1 }),
        stepOf(2, deskOf("m2"), pick("걸어서"), { help: "narrow" }),
        stepOf(3, deskOf("m2"), { kind: "talk", text: "나는 걸어가요" }),
        stepOf(4, deskOf("m2"), pick("버스를 타고"), {
          deskAfter: deskOf("m3"),
        }),
        stepOf(5, deskOf("m3"), { kind: "stuck" }, { deskAfter: deskOf("m9") }),
      ],
      deskOf("m1"),
      "person",
      source,
    );
    expect(recap.items.map((i) => [i.turn, i.deskId, i.outcome])).toEqual([
      [1, "m1", null],
      [2, "m2", "wrong"],
      [4, "m2", "aided"],
      [5, "m3", "dontKnow"],
    ]);
    expect(recap.items[0]?.childText).toBeNull();
    expect(recap).toMatchObject({
      totals: { unaided: 0, aided: 1, wrong: 1, dontKnow: 1 },
      talks: ["나는 걸어가요"],
      left: ["형은 무엇을 마시나요?"],
      endedBy: "person",
    });
    expect(recap.words.map((w) => w.word)).toEqual(["wake", "early", "arrive"]);
    expect(recap.words.every((w) => w.ko !== "" && w.story > 0)).toBe(true);
  });

  it("낱말은 아이가 읽은 글과 한 활동에서만 센다", () => {
    const wordsOf = (...steps: DidStep[]) =>
      recapOf(steps, deskOf("m1"), "person", source).words.map(
        (w) => `${w.word} ${w.story}`,
      );
    const seen: Bare<LiveAct> = { kind: "seen", words: [], seconds: 1 };
    const put = { deskAfter: deskOf("m8") };
    expect(wordsOf()).toEqual(["wake 0", "early 0", "arrive 0"]);
    const readOnly = stepOf(1, deskOf("m1"), seen, put);
    expect(wordsOf(readOnly)).toEqual(["wake 1", "early 2", "arrive 1"]);
    expect(
      wordsOf(readOnly, stepOf(2, deskOf("m8"), pick("일찍 일어나요"))),
    ).toEqual(["wake 1", "early 3", "arrive 1"]);
    // 글을 '계속해요'로 넘기지 않았어도, 글이 함께 보이는 활동을 했으면 읽은 글이다
    expect(wordsOf(stepOf(1, deskOf("m2"), pick("걸어서")))).toEqual([
      "wake 1",
      "early 2",
      "arrive 1",
    ]);
  });

  it("같은 글을 여러 번 다시 놓아도 '읽은 글에 n번'은 한 번만 센다", () => {
    const find = fakeStage("find", {
      questionKo: "학교에 일찍 도착하는 문장을 찾아요.",
      answerId: "s6",
    });
    const again = (id: string) =>
      stepOf(2, madeOf(id, { ...find, story: STORY }), pick("s6"));
    const words = recapOf(
      [
        stepOf(1, deskOf("m1"), { kind: "seen", words: [], seconds: 1 }),
        again("t1"),
        again("t3"),
        // 다른 글은 그대로 더한다
        stepOf(3, deskOf("m8"), pick("일찍 일어나요")),
      ],
      deskOf("m1"),
      "person",
      source,
    ).words.map((w) => `${w.word} ${w.story}`);
    expect(words).toEqual(["wake 1", "early 3", "arrive 1"]);
  });

  it("남은 물음에 무엇의 답을 찾는지 함께 적는다", () => {
    const { items, left } = recapOf(
      [stepOf(1, deskOf("m4"), pick("s1"))],
      deskOf("m1"),
      "person",
      source,
    );
    const text =
      "형은 학교에 어떻게 가나요? 답을 알려 주는 문장을 찾아 눌러요.";
    expect(left).toEqual([text]);
    expect(items[0]?.askKo).toBe(text);
    // 종이에 보이는 앞 물음(m2)과 글자까지 같다
    const m2 = deskOf("m2").stage;
    expect(ASKED_KO.m4).toBe(m2.kind === "choose" && m2.choose?.stemKo);
    expect(MATERIALS.find((m) => m.id === "m4")?.shownKo).toContain(
      ASKED_KO.m4,
    );
  });

  it("말하기 칸에 쓴 말은 물음이나 모름으로 읽혀도 쓴 말로 남는다", () => {
    const talk = (turn: number, text: string, signal: string) => {
      const step = stepOf(turn, deskOf("m2"), { kind: "talk", text });
      return { ...step, event: readTalkAs(step.event, signal) };
    };
    const steps = [
      talk(1, "버스예요?", "question"),
      talk(2, "모르겠어요", "dont_know"),
      talk(3, "나는 걸어가요", "chat"),
    ];
    expect(steps.map((s) => s.event.act.type)).toEqual([
      "asked",
      "stuck",
      "said",
    ]);
    const before = stepOf(1, deskOf("m2"), { kind: "talk", text: "버스예요?" });
    expect(steps[0]?.event).toMatchObject({
      did: false,
      textKo: before.event.textKo,
    });
    const recap = recapOf(steps, deskOf("m1"), "person", source);
    expect(recap.talks).toEqual(["버스예요?", "모르겠어요", "나는 걸어가요"]);
    expect(recap.totals.dontKnow).toBe(1);
  });
});

describeBase("도움은 닿는 문장에만 남는다", () => {
  const { lexicon } = source;
  const RIGHT = { m2: "버스를 타고", m3: "우유", m4: "s5" } as const;
  /** id 의 활동에서 text 를 물은 뒤 처음에 바로 맞힌다. */
  function askThenRight(
    text: string,
    more: Partial<DidStep> = {},
    id: keyof typeof RIGHT = "m2",
  ) {
    const desk = deskOf(id);
    const stepOf = (turn: number, act: Bare<LiveAct>): DidStep => ({
      turn,
      desk,
      input: input(desk, act),
      noReply: null,
      ...eventOfLive(desk, input(desk, act)),
      say: [],
      help: "none",
      point: null,
      deskAfter: desk,
    });
    const talk = stepOf(1, { kind: "talk", text });
    const asked = {
      ...talk,
      event: readTalkAs(talk.event, "question"),
      ...more,
    };
    const answered = stepOf(2, {
      kind: "answer",
      answer: RIGHT[id],
      text: "",
      seconds: 1,
    });
    const recap = recapOf([asked, answered], desk, "person", source);
    const factsOf = (rules?: typeof COUNT_RULES) =>
      facts1Of({
        steps: [asked],
        now: answered,
        demands: {},
        deferred: null,
        dropped: null,
        words: [],
        lexicon,
        rules,
      }).answer;
    return {
      outcome: recap.items[0]?.outcome,
      totals: recap.totals,
      now: factsOf(COUNT_RULES),
      past: factsOf(),
    };
  }

  it.each<[string, string, Partial<DidStep>]>([
    ["물음만", "wakes up 이 무슨 뜻이에요?", {}],
    ["아무 문장도 가리키지 않은 물음만", "다시 알려 주세요", {}],
    [
      "물음에 낱말 뜻으로 답함(실제 수업의 차례 2)",
      "wakes up 이 무슨 뜻이에요?",
      {
        help: "word_meaning",
        say: [
          { ko: "wake up 은 '일어나다'라는 뜻이에요.", en: null },
          { ko: "우리 형은 일찍 일어나요.", en: "My brother wakes up early." },
        ],
        point: { sentenceId: "s1", word: "wakes up" },
      },
    ],
  ])(
    "답과 관계없는 것을 물은 뒤 처음에 맞히면 혼자 맞힌 것이다: %s",
    (_, text, more) => {
      expect(askThenRight(text, more)).toEqual({
        outcome: "unaided",
        totals: { unaided: 1, aided: 0, wrong: 0, dontKnow: 0 },
        now: "unaided",
        past: "aided",
      });
    },
  );

  it.each<[string, string, Partial<DidStep>]>([
    ["답 문장에 닿는 물음", "bus 가 뭐예요?", {}],
    [
      "닿는 문장을 찾지 못한 물음에 선생님이 도움을 적음",
      "잘 모르겠는데 다시 알려 주세요",
      { help: "narrow" },
    ],
    [
      "물음은 관계없지만 선생님이 범위를 좁혀 줌",
      "wakes up 이 무슨 뜻이에요?",
      { help: "narrow" },
    ],
    [
      "물음은 관계없지만 선생님이 답을 말함",
      "wakes up 이 무슨 뜻이에요?",
      { help: "word_meaning", say: [{ ko: "형은 버스를 타요.", en: null }] },
    ],
  ])("지금처럼 도움 뒤 맞힘이다: %s", (_, text, more) => {
    expect(askThenRight(text, more)).toMatchObject({
      outcome: "aided",
      now: "aided",
      past: "aided",
    });
  });

  const say = (ko: string) => [{ ko, en: null }];
  it.each<[keyof typeof RIGHT, string, Partial<DidStep>]>([
    [
      "m3",
      "주스 아니에요?",
      {
        help: "reread",
        say: say("아니에요. 형이 마시는 문장을 다시 읽어 봐요."),
      },
    ],
    [
      "m3",
      "주스예요?",
      {
        help: "compare_sentences",
        say: say("맨 앞이 누구인지 견주어 봐요."),
      },
    ],
    [
      "m4",
      "도착한다는 문장 맞아요?",
      {
        help: "reread",
        say: say("아니에요. 다섯 번째 문장을 다시 읽어 봐요."),
      },
    ],
    [
      "m4",
      "도착한다는 문장 맞아요?",
      {
        help: "compare_sentences",
        say: say("두 문장을 견주어 봐요."),
      },
    ],
    // 보기를 대며 물었으면 도움을 '없음'으로 적었어도 답을 떠본 것이다
    ["m3", "주스 아니에요?", { help: "none", say: say("다시 생각해 봐요.") }],
  ])(
    "답을 떠보는 물음 뒤에 맞히면 도움 뒤 맞힘이다: %s %s %o",
    (id, text, more) => {
      expect(askThenRight(text, more, id)).toMatchObject({
        outcome: "aided",
        totals: { unaided: 0, aided: 1 },
        now: "aided",
        past: "aided",
      });
    },
  );

  describe("낱말 뜻을 풀며 새 활동을 놓은 차례", () => {
    type Id = keyof typeof RIGHT;
    const KO_EARLY = "early 는 '일찍'이라는 뜻이에요.";
    const KO_BUS = "bus 는 '버스'예요.";
    /** from 의 책상에서 act 를 낸 차례에 선생님이 help 를 적고 id 를 놓았고, 그것을 처음에 바로 맞힌다. */
    function putThenRight(
      id: Id,
      ko: string,
      help: DidStep["help"] = "word_meaning",
      from = "m1",
      act: Bare<LiveAct> = { kind: "seen", words: [], seconds: 1 },
    ) {
      const stepOf = (turn: number, desk: Desk1, given: Bare<LiveAct>) => {
        const own = input(desk, given);
        return nowStepOf({
          turn,
          input: own,
          desk,
          ...eventOfLive(desk, own),
        });
      };
      const put: DidStep = {
        ...stepOf(1, deskOf(from), act),
        say: say(ko),
        help,
        deskAfter: deskOf(id),
      };
      const right = { kind: "answer", answer: RIGHT[id], text: "" } as const;
      const now = stepOf(2, deskOf(id), { ...right, seconds: 1 });
      const all = [put, now];
      const factsOf = (rules?: typeof COUNT_RULES) =>
        facts1Of({
          steps: [put],
          now,
          demands: {},
          deferred: null,
          dropped: null,
          words: [],
          lexicon,
          rules,
        }).answer;
      return {
        outcome: recapOf(all, deskOf(from), "person", source).items.at(-1)
          ?.outcome,
        now: factsOf(COUNT_RULES),
        past: factsOf(),
      };
    }

    it("푼 낱말이 새 활동의 답 문장에 없으면 도움 없이 맞힌 것이다. 지난 규칙의 셈은 그대로다", () => {
      const own = { outcome: "unaided", now: "unaided", past: "aided" };
      expect(putThenRight("m2", KO_EARLY)).toEqual(own);
      // 답하는 활동을 마친 차례에 낱말을 풀며 다음 활동을 놓은 때도 같다
      const pick = (answer: string) =>
        ({ kind: "answer", answer, text: answer, seconds: 1 }) as const;
      expect(
        putThenRight("m3", KO_EARLY, "word_meaning", "m2", pick(RIGHT.m2)),
      ).toEqual(own);
    });

    it.each<[string, Id, string, DidStep["help"]]>([
      ["푼 낱말이 답 문장에 있음", "m2", KO_BUS, "word_meaning"],
      [
        "푼 낱말 하나가 답 문장에 있음",
        "m4",
        `${KO_EARLY} ${KO_BUS}`,
        "word_meaning",
      ],
      ["닿는 문장을 말에서 찾지 못함", "m2", "He 는 형이에요.", "word_meaning"],
      [
        "세지 않는 낱말(He)만 답 문장에 있고 다른 낱말도 풂",
        "m2",
        `He 는 형이고, ${KO_EARLY}`,
        "word_meaning",
      ],
      [
        "세지 않는 낱말(brother)만 답 문장에 있고 다른 낱말도 풂",
        "m3",
        `brother 는 형이고, ${KO_EARLY}`,
        "word_meaning",
      ],
      ["세지 않는 낱말만 풂", "m3", "He 는 형이에요.", "word_meaning"],
      ["답을 말함", "m2", "버스를 타고 가요.", "word_meaning"],
      ["낱말 뜻이 아닌 도움", "m2", KO_EARLY, "narrow"],
      ["답을 보여 주는 도움", "m2", KO_EARLY, "show_answer_next"],
    ])("지금처럼 도움 뒤 맞힘이다: %s", (_, id, ko, help) => {
      expect(putThenRight(id, ko, help)).toEqual({
        outcome: "aided",
        now: "aided",
        past: "aided",
      });
    });

    it("틀린 활동에서 낱말을 풀며 같은 문장을 묻는 활동을 놓으면 도움 뒤 맞힘이다", () => {
      const wrong = { kind: "answer", answer: "걸어서", text: "" } as const;
      expect(
        putThenRight("m4", KO_EARLY, "word_meaning", "m2", {
          ...wrong,
          seconds: 1,
        }),
      ).toMatchObject({ outcome: "aided", now: "aided", past: "aided" });
    });

    it.skipIf(!existsSync(REAL_LESSON_6))(
      "실제 수업 기록(12-27 00:44)을 다시 넣으면 early 를 푼 차례에 놓인 m2 는 도움 없이 맞힌 것이다",
      () => {
        const { steps } = JSON.parse(readFileSync(REAL_LESSON_6, "utf8")) as {
          steps: DidStep[];
        };
        const { items } = recapOf(steps, deskOf("m1"), "person", source);
        const of = (id: string) =>
          items.filter((i) => i.deskId === id).map((i) => i.outcome);
        expect(of("m2")).toEqual(["unaided"]);
        expect(of("m4")).toEqual(["wrong", "dontKnow", "aided"]);
      },
    );
  });

  it("영어 보기는 낱말 단위로, 대소문자를 가리지 않고 본다", () => {
    const desk = madeOf(
      "t1",
      fakeStage("choose", {
        stemEn: "___ takes the bus to school.",
        stemKo: "누가 타나요?",
        options: ["She", "He"],
        answer: "He",
      }),
    );
    const askedIn = (text: string) => {
      const { event } = eventOfLive(desk, input(desk, { kind: "talk", text }));
      const step = {
        turn: 1,
        desk,
        event: readTalkAs(event, "question"),
        mark: null,
        say: [],
        help: "none",
        point: null,
        deskAfter: desk,
      } as const;
      return causesOf(step, lexicon, COUNT_RULES).map((c) => c.sentence);
    };
    expect(touchesOf(desk, lexicon, COUNT_RULES)).toEqual(["s5"]);
    expect(askedIn("wakes 는 SHE예요?")).toEqual(["s5", "s1"]);
    expect(askedIn("wakes 는 sheep 이에요?")).toEqual(["s1"]);
  });

  it("답이 있는 준비된 활동(추가 연습의 오늘 글 문항까지)과 문장 하나의 뜻을 묻는 m15 는 모두 답 문장이 적혀 있고, 적힌 것을 어림 대신 쓴다", () => {
    const onMain = [...MATERIALS, ...MORE_ITEMS];
    const mainShelf = new Map(onMain.map((m) => [m.id, m]));
    const withAnswer = onMain.filter(
      (m) => answers1Of(m.stage) !== null || m.id === "m15",
    );
    expect(Object.keys(ANSWER_IN)).toEqual(withAnswer.map((m) => m.id));
    const ids = STORY.sentences.map((s) => s.id);
    for (const { id } of withAnswer) {
      expect(ids).toEqual(expect.arrayContaining([...(ANSWER_IN[id] ?? [])]));
      const { desk } = openTable1(mainShelf, id, STORY);
      expect(touchesOf(desk, lexicon, COUNT_RULES)).toEqual(ANSWER_IN[id]);
    }
    expect(ANSWER_IN.m2).toEqual(["s5"]);
    expect(ANSWER_IN.m15).toEqual(["s5"]);
    // 규칙을 주지 않으면 지난 실험의 어림 그대로다
    expect(touchesOf(deskOf("m2"), lexicon)).toEqual(["s5", "s6"]);
  });
});

describeBase("하던 활동", () => {
  const NONE: Kept = { decision: "none", whyKo: "" };
  let turn = 0;
  const act = (
    desk: Desk1,
    given: Bare<LiveAct>,
    deskAfter: Desk1,
    kept: Kept = NONE,
    more: Partial<KeepStep> = {},
  ): KeepStep => ({
    turn: ++turn,
    desk,
    input: input(desk, given),
    event: eventOfLive(desk, input(desk, given)).event,
    deskAfter,
    say: [],
    output: { kept, useMaterial: null },
    ...more,
  });
  const keep = (...steps: KeepStep[]) => {
    // 차례는 걸음의 자리로 다시 매긴다
    const all = steps.map((step, i) => ({ ...step, turn: i + 1 }));
    const { waiting, letGo, isBack } = keepOf(all);
    const idsOf = (list: typeof waiting) => list.map((k) => k.desk.id);
    return { waiting: idsOf(waiting), letGo: idsOf(letGo), isBack };
  };
  const talk = { kind: "talk", text: "왜요?" } as const;
  const seen: Bare<LiveAct> = { kind: "seen", words: [], seconds: 1 };
  const pick = (answer: string) =>
    ({ kind: "answer", answer, text: answer, seconds: 1 }) as const;
  const did = (desk: Desk1): Desk1 => ({ ...desk, done: true });
  const [m2, m3, m5] = ["m2", "m3", "m5"].map(deskOf) as [Desk1, Desk1, Desk1];
  const m7 = deskOf("m7");
  const pick2: Bare<LiveAct> = { kind: "write", text: "버스", seconds: 1 };
  const later: Kept = { decision: "later", whyKo: " 먼저 견주려고 " };
  const letGo: Kept = { decision: "let_go", whyKo: "다른 것을 하자고 했다" };

  it.skipIf(!existsSync(REAL_LESSON))(
    "실제 수업 기록(12-26 22:09)을 다시 넣으면 모르겠다고 한 t1 은 하던 활동이 아니고, 물음에 덮인 m8 은 하던 활동이다",
    () => {
      const { steps } = JSON.parse(readFileSync(REAL_LESSON, "utf8")) as {
        steps: DidStep[];
      };
      const waits = steps.map((_, i) =>
        keepOf(steps.slice(0, i + 1)).waiting.map((k) => k.desk.id),
      );
      expect(steps[5]).toMatchObject({
        desk: { id: "t1" },
        input: { kind: "stuck" },
        deskAfter: { id: "m10" },
      });
      expect(waits.flat()).not.toContain("t1");
      // 차례 8 의 물음에 덮였고 차례 11 의 응답이 다시 올렸다
      expect(waits.map((ids) => ids.join())).toEqual(
        steps.map(({ turn }) => (turn >= 8 && turn < 11 ? "m8" : "")),
      );
      const told = keepTextOf(steps.slice(0, 6), steps[6] as DidStep);
      expect(told).toContain("- 모른다고 한 활동: t1(");
      expect(told).not.toContain("- 하던 활동(");
    },
  );

  it("응답 없이 이어 가며 돌아온 활동의 답이 화면에 남은 말에 있으면 답이 보인 활동이다", () => {
    const say = [{ ko: "형은 버스를 타고 가요.", en: null }];
    const run = (said: typeof say) =>
      keepOf([
        act(m2, talk, m5, later, { say: said as KeepStep["say"] }),
        act(m5, seen, m2, NONE, { output: null, noReply: "cancelled" }),
      ]);
    const { events, shownAt, isBack } = run(say);
    expect(isBack).toBe(true);
    expect(events.map((e) => e.type)).toEqual(["covered", "backBySkip"]);
    expect(shownAt.has("m2")).toBe(true);
    expect(run([]).shownAt.has("m2")).toBe(false);
  });

  it("답을 내는 활동만, 하기 전에 덮인 때에만 지킨다", () => {
    expect(keep(act(m2, talk, m2)).waiting).toEqual([]);
    expect(keep(act(m2, talk, m5)).waiting).toEqual(["m2"]);
    // 글로 쓰는 종이는 꼭 해야 하는 활동이 아니라서 지키지 않는다(13절 C325)
    expect(keep(act(deskOf("m7"), talk, m2)).waiting).toEqual([]);
    // 보기만 하는 활동과, 틀리게라도 답한 활동은 아니다
    expect(keep(act(m5, talk, m2)).waiting).toEqual([]);
    expect(keep(act(m2, pick("걸어서"), m5)).waiting).toEqual([]);
    expect(
      keep(act(m2, pick("걸어서"), did(m2)), act(did(m2), talk, m5)).waiting,
    ).toEqual([]);
  });

  it("읽던 오늘 글도 '계속해요'를 누르기 전에 덮이면 지킨다. 쪽지 · 견주기 · 선생님이 낸 새 글 · 이미 넘긴 오늘 글은 아니다", () => {
    const m1 = deskOf("m1");
    expect(keep(act(m1, talk, m5))).toMatchObject({ waiting: ["m1"] });
    expect(keep(act(m1, talk, m5), act(m5, seen, m1))).toMatchObject({
      waiting: [],
      isBack: true,
    });
    // 읽다가 모르겠다고 한 것도 아직 넘기지 않은 글이다
    expect(keep(act(m1, { kind: "stuck" }, m5)).waiting).toEqual(["m1"]);
    expect(keep(act(m1, seen, m5)).waiting).toEqual([]);
    const passed = [act(m1, seen, m2), act(m2, pick("버스를 타고"), m1)];
    expect(keep(...passed, act(m1, talk, m5)).waiting).toEqual([]);
    // 넘긴 오늘 글을 선생님이 새 활동으로 다시 적어 놓아도 같은 글이다
    const copy = madeOf("t2", m1.stage);
    expect(keep(...passed, act(copy, talk, m5)).waiting).toEqual([]);
    const dog = madeOf(
      "t1",
      fakeStage("story", {
        title: "My Dog",
        sentences: [{ id: "s1", en: "My dog runs.", ko: "우리 개는 달려요." }],
        glossary: [],
      }) as Stage1,
    );
    for (const desk of [m5, deskOf("m10"), dog])
      expect(keep(act(desk, talk, m2)).waiting, desk.id).toEqual([]);
  });

  it("덮인 오늘 글을 다른 id 로 넘기면 기다리지도, 내려놓은 것으로 남지도 않는다", () => {
    const m1 = deskOf("m1");
    const copy = madeOf("t1", m1.stage);
    const on = [act(m1, talk, copy)];
    expect(keep(...on).waiting).toEqual(["m1"]);
    expect(keepTextOf(on, act(copy, talk, copy))).toContain("- 하던 활동(");
    // 넘긴 차례에 선생님에게 알리는 글에도 없다
    expect(keepTextOf(on, act(copy, seen, did(copy)))).not.toContain(
      "하던 활동(",
    );
    expect(keep(...on, act(copy, seen, m2)).waiting).toEqual([]);
    const gone = [act(m1, talk, copy, letGo)];
    expect(keep(...gone).letGo).toEqual(["m1"]);
    expect(keep(...gone, act(copy, seen, m2)).letGo).toEqual([]);
    // 다른 활동을 한 것은 상관없다
    expect(keep(act(m1, talk, m5), act(m5, seen, m3)).waiting).toEqual(["m1"]);
  });

  it("읽던 글은 선생님에게 읽던 글이라고 적는다", () => {
    const m1 = deskOf("m1");
    const open = keepTextOf([], act(m1, talk, m1));
    expect(open).toBe(
      "\n- 지금 책상의 글: 오늘 글이고, '계속해요'가 아직 너에게 오지 않았다. 다른 활동을 올리면 앱이 이 글을 읽던 글로 지키고, 올린 활동을 아이가 마친 뒤에 다시 놓는다.",
    );
    expect(keepTextOf([], act(m1, seen, m1))).toBe("");
    const on = keepTextOf([act(m1, talk, m5)], act(m5, seen, m5));
    expect(on).toContain(`m1(story, 읽던 글 "${STORY.title}")`);
    expect(on).toContain("이번 차례 뒤에 앱이 이 활동을 다시 놓는다");
  });

  it("가장 최근에 덮인 것이 맨 앞이고, 다시 놓이면 빠진다", () => {
    const two = [act(m2, talk, m3), act(m3, talk, m5)];
    expect(keep(...two)).toMatchObject({
      waiting: ["m3", "m2"],
      isBack: false,
    });
    const back = [...two, act(m5, seen, m3)];
    expect(keep(...back)).toMatchObject({ waiting: ["m2"], isBack: true });
    // 답한 뒤에도 같은 종이인 동안은 돌아온 활동이고, 새 활동이 놓이면 아니다
    const answered = [...back, act(m3, pick("물"), did(m3))];
    expect(keep(...answered).isBack).toBe(true);
    expect(keep(...answered, act(did(m3), talk, m5))).toMatchObject({
      waiting: ["m2"],
      isBack: false,
    });
    // 돌아왔지만 또 하기 전에 덮였다
    expect(keep(...back, act(m3, talk, m5)).waiting).toEqual(["m3", "m2"]);
  });

  it("선생님이 만든 활동은 '모르겠어요'를 누르면 지키지 않는다. 그 뒤에 말을 하고 덮여도, 선생님이 다시 올렸다가 덮여도 같다", () => {
    const stuck = { kind: "stuck" } as const;
    const made = madeOf("t1", newChoose);
    expect(keep(act(made, stuck, m5)).waiting).toEqual([]);
    expect(keep(act(made, stuck, made), act(made, talk, m5)).waiting).toEqual(
      [],
    );
    const again = [
      act(made, stuck, m5),
      act(m5, seen, made),
      act(made, talk, m5),
    ];
    expect(keep(...again).waiting).toEqual([]);
    // 틀리게 답한 활동을 다시 놓은 것도 같다
    const wrong = [act(made, pick("go"), made), act(made, talk, m5)];
    expect(keep(...wrong).waiting).toEqual([]);
    // 선생님께 쓴 '모르겠어요'는 활동에 낸 입력이 아니다. 선생님이 모른다는 말로 읽었어도 물은 활동은 지킨다
    const said = act(made, { kind: "talk", text: "이 말을 모르겠어요" }, m5);
    const read = { ...said, event: readTalkAs(said.event, "dont_know") };
    expect(read.event.act.type).toBe("stuck");
    expect(keep(read).waiting).toEqual(["t1"]);
    // 준비된 고르기는 맞힐 때까지 지킨다(13절 C350)
    expect(keep(act(m2, stuck, m2), act(m2, talk, m5)).waiting).toEqual(["m2"]);
  });

  it("모르겠다고 한 책상을 바꾸는 차례의 let_go 는 앞서 지키던 활동을 내려놓지 않는다", () => {
    const steps = [
      act(m2, talk, m3),
      act(m3, { kind: "stuck" }, m5, { ...letGo, whyKo: "더 쉬운 물음으로" }),
    ];
    expect(keep(...steps)).toMatchObject({ waiting: ["m2"], letGo: [] });
  });

  it("later 의 까닭은 지키는 활동에, let_go 의 까닭은 내려놓은 활동에 남는다", () => {
    expect(keepOf([act(m2, talk, m5, later)]).waiting).toMatchObject([
      { desk: { id: "m2" }, whyKo: "먼저 견주려고" },
    ]);
    // later 로 활동을 또 올리면 계속 지키고, 까닭은 새로 적은 것이 된다
    const more = { ...later, whyKo: "하나 더 보려고" };
    const on = [act(m2, talk, m5, later), act(m5, seen, deskOf("m16"), more)];
    expect(keepOf(on).waiting).toMatchObject([
      { desk: { id: "m2" }, whyKo: "하나 더 보려고" },
    ]);
    // 까닭이 없어도 지키고, none 에 적힌 글은 까닭으로 쓰지 않는다
    for (const kept of [
      { ...later, whyKo: " " },
      { decision: "none", whyKo: "정할 것 없음" } as const,
    ])
      expect(keepOf([act(m2, talk, m5, kept)]).waiting).toMatchObject([
        { whyKo: null },
      ]);
    const gone = keepOf([act(m2, talk, m3, letGo)]);
    expect(gone.waiting).toEqual([]);
    expect(gone.letGo).toMatchObject([
      { desk: { id: "m2" }, whyKo: "다른 것을 하자고 했다" },
    ]);
  });

  it("let_go 는 맨 앞의 하나만 내려놓고, 내려놓은 것도 다시 놓이면 빠진다", () => {
    const two = [act(m2, talk, m3), act(m3, talk, m5)];
    const one = [...two, act(m5, seen, m2, letGo)];
    expect(keep(...one)).toEqual({ waiting: [], letGo: ["m3"], isBack: true });
    expect(keep(...one, act(m2, pick("걸어서"), m3)).letGo).toEqual([]);
    // 지금 책상이 덮이는 차례의 let_go 는 그 책상의 것이다
    expect(keep(act(m2, talk, m3), act(m3, talk, m5, letGo))).toMatchObject({
      waiting: ["m2"],
      letGo: ["m3"],
    });
  });

  describe("누르기 전에 바뀐 보기만 하는 종이", () => {
    const m18 = deskOf("m18");
    const why = "규칙 쪽지를 보여 주려고";
    const moved = (kept: Kept = NONE, whyKo = ` ${why} `) => ({
      output: { kept, useMaterial: null, move: { nameKo: "쪽지", whyKo } },
    });
    const swap = (desk = m5, after = m18) =>
      act(desk, talk, after, NONE, moved());

    it("앱이 지키지 않고, 바뀐 것과 그 차례의 까닭을 남긴다", () => {
      const step = swap();
      const { waiting, letGo: gone, events } = keepOf([step]);
      expect(waiting).toEqual([]);
      const left = { desk: { id: "m5" }, coveredAt: step.turn, whyKo: why };
      expect(gone).toMatchObject([left]);
      expect(events).toMatchObject([
        { type: "swapped", turn: step.turn, ...left },
      ]);
      const dog = madeOf(
        "t1",
        fakeStage("story", {
          title: "My Dog",
          sentences: [{ id: "s1", en: "My dog runs.", ko: "개가 달려요." }],
          glossary: [],
        }) as Stage1,
      );
      for (const desk of [deskOf("m10"), dog])
        expect(keep(swap(desk)).letGo, desk.id).toEqual([desk.id]);
      // 까닭이 비었거나 응답이 없으면 null 이다
      for (const more of [moved(NONE, " "), { output: null }])
        expect(keepOf([act(m5, talk, m18, NONE, more)]).letGo).toMatchObject([
          { whyKo: null },
        ]);
    });

    it("그대로 두었거나 '다 봤어요'를 누른 뒤에 바뀐 것은 남지 않는다. 오늘 글은 지금처럼 지킨다", () => {
      for (const steps of [
        [act(m5, talk, m5)],
        [act(m5, seen, m18)],
        [act(m5, seen, did(m5)), act(did(m5), talk, m18)],
        // 앞에서 한 번 넘긴 종이를 다시 올렸다가 바꾼 것
        [act(m5, seen, m2), act(m2, pick("걸어서"), m5), swap()],
      ])
        expect(keepOf(steps)).toMatchObject({ letGo: [], events: [] });
      expect(keep(swap(deskOf("m1"), m5))).toMatchObject({
        waiting: ["m1"],
        letGo: [],
      });
    });

    it("같은 id 가 다시 놓이면 빠지고, 거기서 또 바뀌면 하나만 남는다", () => {
      const again = [swap(), act(m18, seen, m5)];
      expect(keep(...again).letGo).toEqual([]);
      expect(keep(...again, act(m5, seen, m2)).letGo).toEqual([]);
      expect(keep(...again, swap()).letGo).toEqual(["m5"]);
    });

    it("선생님의 return · later · let_go 와 지키는 차례는 그대로다", () => {
      const on = [act(m2, talk, m3), act(m3, talk, m5)];
      const swapBy = (kept: Kept, after = m18) =>
        keepOf([...on, act(m5, talk, after, kept, moved(kept))]);
      const waits = (kept: Kept, after?: Desk1) =>
        swapBy(kept, after).waiting.map((k) => [k.desk.id, k.whyKo]);
      expect(waits(NONE)).toEqual([
        ["m3", null],
        ["m2", null],
      ]);
      expect(waits(later)).toEqual([
        ["m3", "먼저 견주려고"],
        ["m2", null],
      ]);
      expect(waits({ decision: "return", whyKo: "" }, m3)).toEqual([
        ["m2", null],
      ]);
      expect(waits(letGo)).toEqual([["m2", null]]);
      // 선생님이 까닭을 적고 내려놓은 것과 종류도 까닭도 다르다
      const { events, letGo: gone } = swapBy(letGo);
      expect(events.slice(2).map((e) => [e.type, e.desk.id, e.whyKo])).toEqual(
        expect.arrayContaining([
          ["letGo", "m3", "다른 것을 하자고 했다"],
          ["swapped", "m5", why],
        ]),
      );
      expect(gone.map((k) => k.desk.id).sort()).toEqual(["m3", "m5"]);
    });

    it("바뀐 바로 다음 차례의 사실에 한 번만 적는다", () => {
      const LINE =
        "\n- 누르기 전에 바뀐 종이: m5(compare). 아이가 '다 봤어요'를 누르지 않았다. 앱은 다시 놓지 않는다. 아직 필요한 설명이면 네가 다시 올린다.";
      const on = [swap()];
      const next = act(m18, talk, m18);
      expect(keepTextOf(on, next)).toBe(LINE);
      expect(keepTextOf([...on, next], act(m18, seen, m18))).toBe("");
      // 응답 없이 닫힌 차례의 사실은 선생님이 받지 못했으므로 그다음 차례에 적는다
      const lost = act(m18, talk, m18, NONE, {
        output: null,
        noReply: "cancelled",
      });
      expect(keepTextOf([...on, lost], next)).toBe(LINE);
      expect(keepTextOf([...on, lost, next], next)).toBe("");
    });

    it.skipIf(!existsSync(REAL_LESSON_6))(
      "실제 수업 기록(12-27 00:44)을 다시 넣으면 규칙 쪽지로 바뀐 m5 가 남는다",
      () => {
        const { steps } = JSON.parse(readFileSync(REAL_LESSON_6, "utf8")) as {
          steps: DidStep[];
        };
        const told = steps.flatMap((step, i) =>
          keepTextOf(steps.slice(0, i), step).includes("바뀐 종이: m5(compare)")
            ? [step.turn]
            : [],
        );
        expect(told).toEqual([9]);
        const { unfinished } = recapOf(steps, deskOf("m1"), "person", source);
        expect(unfinished).toContainEqual({
          deskId: "m5",
          askKo: "두 문장에서 다른 곳을 봐요.",
          state: "letGo",
          whyKo: expect.stringContaining("m18"),
          isSwapped: true,
        });
      },
    );
  });

  it("kept 칸이 없는 지난 기록도 읽는다", () => {
    const old = act(m2, talk, m5, NONE, { output: {} });
    expect(keep(old).waiting).toEqual(["m2"]);
    const none = act(m2, talk, m2, NONE, { output: null });
    expect(keep(none).waiting).toEqual([]);
  });

  describe("선생님에게 알리는 사실", () => {
    const textOf = (steps: KeepStep[], desk: Desk1, given: Bare<LiveAct>) =>
      keepTextOf(steps, act(desk, given, desk));
    const KEPT = `- 하던 활동(아이가 마치기 전에 덮여 앱이 지키는 것): m2(choose, 물음 "형은 학교에 어떻게 가나요?").`;
    const OPEN =
      "- 지금 책상의 활동: 아이가 답을 내야 하고 아직 하지 않았다. 다른 활동을 올리면 앱이 이 활동을 하던 활동으로 지키고, 올린 활동을 아이가 마친 뒤에 다시 놓는다.";

    it("앱이 이번 차례 뒤에 할 일을 아이가 마쳤는지에 따라 적는다", () => {
      const steps = [act(m2, talk, m5)];
      expect(textOf(steps, m5, seen)).toBe(
        `\n${KEPT} 아이가 지금 책상에서 '다 봤어요' 단추를 눌렀다. 네가 다른 것을 정하지 않으면 이번 차례 뒤에 앱이 이 활동을 다시 놓는다.`,
      );
      expect(textOf([act(m2, talk, m3)], m3, pick("물"))).toBe(
        `\n${KEPT} 아이가 지금 책상의 활동을 마쳤다. 네가 다른 것을 정하지 않으면 이번 차례 뒤에 앱이 이 활동을 다시 놓는다.`,
      );
      expect(textOf(steps, m5, talk)).toBe(
        `\n${KEPT} 아이가 지금 책상의 활동을 마치면 앱이 이 활동을 다시 놓는다. 그 전에 돌아가려면 같은 id 로 올린다.`,
      );
      const two = [act(m2, talk, m3), act(m3, talk, m5)];
      expect(textOf(two, m5, seen)).toContain(
        "앱이 맨 앞의 활동을 다시 놓는다",
      );
    });

    it("답을 내야 하고 아직 하지 않은 책상에서만, 덮으면 지킨다고 적는다", () => {
      expect(textOf([], m2, talk)).toBe(`\n${OPEN}`);
      expect(textOf([], m2, pick("걸어서"))).toBe("");
      expect(textOf([], did(m2), talk)).toBe("");
      expect(textOf([], m5, talk)).toBe("");
    });

    it("모르겠다고 한 활동은 하지 않은 활동과 갈라 적는다", () => {
      const stuck = { kind: "stuck" } as const;
      const made = madeOf("t1", newChoose);
      const HERE =
        "- 지금 책상의 활동: 아이가 모르겠다고 했다. 다른 활동을 올리면 앱은 이 활동을 지키지 않고, 스스로 다시 놓지 않는다.";
      expect(textOf([], made, stuck)).toBe(`\n${HERE}`);
      expect(textOf([act(made, stuck, made)], made, talk)).toBe(`\n${HERE}`);
      const left = [act(made, stuck, m5)];
      expect(textOf(left, m5, seen)).toBe(
        `\n- 모른다고 한 활동: t1(choose, 물음 "언니는 학교에 가요. / My sister ___ to school."). 아이가 '모르겠어요'를 누른 뒤 다른 활동으로 바뀌었다. 하지 않고 덮인 활동이 아니라서 앱이 다시 놓지 않는다.`,
      );
      // 뒤에 다시 올려 답했으면 모른다고 한 활동이 아니다
      const did = [...left, act(m5, seen, made), act(made, pick("go"), m5)];
      expect(textOf(did, m5, seen)).toBe("");
      // 보기만 하는 활동에서 누른 것은 모른다고 한 활동으로 적지 않는다
      expect(textOf([act(m5, stuck, m7)], m7, pick2)).not.toContain(
        "모른다고 한 활동",
      );
    });

    it("활동의 답은 적지 않는다", () => {
      const made = madeOf("t1", newChoose);
      for (const [desk, answers] of [
        [m2, ["버스를 타고", "버스"]],
        [m3, ["우유"]],
        [deskOf("m4"), ["s5", "takes"]],
        [deskOf("m6"), ["drinks"]],
        [made, ["goes"]],
      ] as const) {
        const covered = [act(desk, talk, m5)];
        for (const text of [
          textOf(covered, m5, seen),
          textOf(covered, m5, talk),
          textOf([], desk, talk),
        ]) {
          expect(text).not.toBe("");
          for (const answer of answers)
            expect(text, desk.id).not.toContain(answer);
        }
      }
    });
  });

  it("안내문이 앱이 하는 일과 네 가지 정하기를 적고, 지난 줄은 없다", () => {
    const system = systemFor(source);
    const [, rest = ""] = system.split("\n## 하던 활동\n");
    const section = rest.split("\n## ")[0] ?? "";
    expect(section).toContain("같은 글, 같은 물음으로 다시 놓는다");
    expect(section).toContain(
      "답했거나 '모르겠어요'를 누른 활동은 앱이 지키지 않으며, 다시 볼지는 네가 정한다.",
    );
    for (const name of ["none", "return", "later", "let_go"])
      expect(section).toContain(`\n- \`${name}\`: `);
    expect(section).toContain(
      "쪽지와 견주기, 네가 낸 새 글은 지키지 않는다. 아이가 넘기는 단추를 누르기 전에 네가 그런 종이를 다른 것으로 바꾸면, 앱은 다시 놓지 않고 바뀐 종이로 기록에 남긴다. 아직 필요한 설명이면 네가 다시 올린다.",
    );
    expect(section).not.toMatch(/마라|않는다\. 절대|금지/);
    expect(system).not.toContain("덮인 활동: 아이가");
  });
});

describeBase("답이 선생님의 말에 보인 활동", () => {
  const ko = (text: string) => [{ ko: text, en: null }];
  const en = (text: string) => [{ ko: "뜻이에요.", en: text }];
  const build = madeOf(
    "t2",
    fakeStage("build", {
      frameEn: null,
      tiles: ["My brother", "takes", "the bus"],
      answerEn: "My brother takes the bus.",
      alsoOk: [],
    }),
  );
  const made = madeOf("t1", newChoose);
  it.each<[string, Desk1, DidStep["say"], DidStep["say"]]>([
    [
      "find",
      deskOf("m4"),
      en("He takes the bus to school!"),
      en("He arrives at school early."),
    ],
    [
      "choose(한국어 보기)",
      deskOf("m2"),
      ko("형은 버스를 타고 가요."),
      ko("걸어서 가는지 다시 읽어 봐요."),
    ],
    [
      "choose(문장의 뜻)",
      deskOf("m3"),
      [{ ko: "우유예요", en: "It is." }],
      ko("주스"),
    ],
    ["choose(영어 보기)", made, ko("언니니까 Goes예요."), ko("good 이에요.")],
    [
      "choose(빈칸을 채운 문장)",
      made,
      en("My sister goes to school."),
      en("My sister drinks milk."),
    ],
    ["build", build, en("my brother takes the bus"), en("He takes the bus.")],
    [
      "compare",
      deskOf("m6"),
      ko("drinks처럼 s 가 붙어요."),
      ko("drink 를 봐요."),
    ],
  ])("%s", (_, desk, shown, other) => {
    expect(saysAnswer(shown, desk)).toBe(true);
    expect(saysAnswer(other, desk)).toBe(false);
  });

  const chooseOf = (options: string[], answer: string) =>
    madeOf(
      "t9",
      fakeStage("choose", {
        stemEn: null,
        stemKo: "",
        options,
        answer,
      }) as Stage1,
    );
  it.each<[string, string[], string, string, boolean]>([
    [
      "보기를 모두 부름",
      ["run", "runs"],
      "runs",
      "run 일까요, runs 일까요? 골라 봐요.",
      false,
    ],
    [
      "모두 부른 뒤 답을 말함",
      ["run", "runs"],
      "runs",
      "run 일까요, runs 일까요? 맞아요, runs 예요.",
      true,
    ],
    [
      "보기 셋 가운데 둘만 부름",
      ["run", "runs", "running"],
      "runs",
      "run 일까요, runs 일까요?",
      true,
    ],
    ["다른 보기만 부름", ["run", "runs"], "runs", "run 은 아니에요.", false],
    [
      "아니라고 견줌",
      ["run", "runs"],
      "runs",
      "run 이 아니라 runs 예요.",
      true,
    ],
    [
      "쓰는 때를 견줌",
      ["run", "runs"],
      "runs",
      "I 뒤에는 run, my dog 뒤에는 runs 를 써요.",
      true,
    ],
    [
      "답이 든 문장 뒤에 다른 보기를 부름",
      ["run", "runs"],
      "runs",
      "My dog runs fast. 여기서는 run 이 아니에요.",
      true,
    ],
    [
      "물음표 없이 부름(애매하면 보인 것으로 셈)",
      ["run", "runs"],
      "runs",
      "run 과 runs 가운데 골라 봐요.",
      true,
    ],
    [
      "따옴표로 끝난 물음",
      ["run", "runs"],
      "runs",
      "'run 일까요, runs 일까요?' 골라 봐요.",
      false,
    ],
    [
      "긴 보기만 부른 물음은 모두 부른 것이 아님",
      ["go", "go home"],
      "go home",
      "go home 일까요?",
      true,
    ],
    [
      "답 안에 다른 보기가 듦",
      ["go", "go home"],
      "go home",
      "go home 이에요.",
      true,
    ],
    [
      "다른 보기 안에 답이 듦",
      ["go", "go home"],
      "go",
      "go home 은 아니에요.",
      false,
    ],
    [
      "한국어 보기의 끝 구두점",
      ["버스를 타요.", "걸어가요."],
      "버스를 타요.",
      "버스를 타요! 맞아요.",
      true,
    ],
    [
      "한국어 보기를 모두 부름",
      ["버스를 타요.", "걸어가요."],
      "버스를 타요.",
      "버스를 타요, 걸어가요?",
      false,
    ],
  ])("고르기의 보기: %s", (_, options, answer, said, isShown) => {
    expect(saysAnswer(ko(said), chooseOf(options, answer))).toBe(isShown);
    // 여러 줄로 나누어 말해도 같다
    const lines = said.split(/(?<=[.?!]'?) /).flatMap((t) => ko(t));
    expect(saysAnswer(lines, chooseOf(options, answer))).toBe(isShown);
  });

  it.skipIf(!existsSync(REAL_LESSON) || !existsSync(REAL_LESSON_1))(
    "실제 수업 기록 둘에서 두 보기를 견주어 설명한 차례는 답이 보인 차례다",
    () => {
      const stepsIn = (path: string) =>
        (JSON.parse(readFileSync(path, "utf8")) as { steps: DidStep[] }).steps;
      const [first, second] = [REAL_LESSON_1, REAL_LESSON].map(stepsIn) as [
        DidStep[],
        DidStep[],
      ];
      const at = (steps: DidStep[], turn: number) => {
        const { say, deskAfter } = steps[turn - 1] as DidStep;
        return [deskAfter.id, saysAnswer(say, deskAfter)];
      };
      expect(at(first, 10)).toEqual(["t2", true]);
      expect(at(second, 9)).toEqual(["t2", true]);
      expect(at(second, 10)).toEqual(["t2", true]);
      expect([...keepOf(second).shownAt]).toEqual([["t2", 9]]);
      const { items } = recapOf(second, deskOf("m1"), "tool", source);
      expect(
        items.filter((i) => i.answerShown).map((i) => [i.turn, i.deskId]),
      ).toEqual([[11, "t2"]]);
    },
  );

  it("쓰는 활동과 보기만 하는 활동에는 표시하지 않는다", () => {
    const say = [
      { ko: "형은 버스를 타요. drinks", en: "My brother drinks milk." },
    ];
    for (const id of ["m1", "m5", "m7", "m10"])
      expect(saysAnswer(say, deskOf(id)), id).toBe(false);
  });

  /** 오늘 글과 낱말이 겹치지 않는 글의 find. 지난 셈은 이 활동의 답을 말한 것을 도움으로 알아보지 못한다. */
  const dogs: Desk1 = {
    ...madeOf("x1", {
      ...fakeStage("find", { questionKo: "누가 달리나요?", answerId: "s1" }),
      story: {
        title: "Dogs",
        sentences: [
          { id: "s1", en: "Dogs run.", ko: "개들은 달려요." },
          { id: "s2", en: "Fish swim.", ko: "물고기는 헤엄쳐요." },
        ],
        glossary: [],
      },
    } as Stage1),
    isMade: false,
  };
  const stepOf = (
    turn: number,
    act: Bare<LiveAct>,
    say: DidStep["say"] = [],
    deskAfter: Desk1 = dogs,
  ): DidStep => ({
    turn,
    desk: dogs,
    input: input(dogs, act),
    noReply: null,
    ...eventOfLive(dogs, input(dogs, act)),
    say,
    help: "none",
    point: null,
    deskAfter,
  });
  const talk = { kind: "talk", text: "네" } as const;
  const right = { kind: "answer", answer: "s1", text: "", seconds: 1 } as const;
  const done = { ...dogs, done: true };

  it("맞혀도 혼자 맞힌 것이 아니고, 선생님에게 가는 셈도 같다", () => {
    const outcomesOf = (said: DidStep["say"]) => {
      const past = [stepOf(1, talk, said)];
      const now = stepOf(2, right, [], done);
      const recap = recapOf([...past, now], deskOf("m1"), "person", source);
      const facts = facts1Of({
        steps: past,
        now,
        demands: {},
        deferred: null,
        dropped: null,
        words: [],
        lexicon: source.lexicon,
        rules: COUNT_RULES,
      });
      const fair = fairFactsOf(facts, past, now, source);
      expect(fair.totals).toEqual(recap.totals);
      expect(fair.answer).toBe(recap.items[0]?.outcome);
      return recap;
    };
    expect(outcomesOf(en("Fish swim."))).toMatchObject({
      items: [{ outcome: "unaided", answerShown: false }],
      totals: { unaided: 1, aided: 0 },
    });
    expect(outcomesOf(en("Dogs run."))).toMatchObject({
      items: [{ outcome: "aided", answerShown: true }],
      totals: { unaided: 0, aided: 1 },
    });
  });

  it("답한 뒤에 답을 말한 것은 표시하지 않고, 표시는 다음 차례의 사실에 적힌다", () => {
    const after = [stepOf(1, right, en("Dogs run."), done)];
    expect(keepOf(after).shownAt.size).toBe(0);
    const before = [stepOf(1, talk, en("Dogs run.")), stepOf(2, talk)];
    expect(keepOf(before).shownAt.get("x1")).toBe(1);
    const line =
      "- 답이 보인 활동: 지금 책상의 활동은 답이 네 말에 이미 보였다. 아이가 맞혀도 앱은 혼자 한 것으로 세지 않는다.";
    expect(keepTextOf(before, stepOf(3, right))).toBe(`\n${line}`);
    expect(keepTextOf([stepOf(1, talk)], stepOf(2, right))).toBe("");
  });

  it("답이 보인 채로 한 활동은 그 차례가 지난 뒤에도 끝까지 사실에 남는다", () => {
    const m7 = deskOf("m7");
    const wrote = { kind: "write", text: "버스", seconds: 1 } as const;
    const onM7 = (turn: number, act: Bare<LiveAct>): DidStep => ({
      ...stepOf(turn, talk),
      desk: m7,
      input: input(m7, act),
      ...eventOfLive(m7, input(m7, act)),
      deskAfter: m7,
    });
    const past = [stepOf(1, talk, en("Dogs run.")), stepOf(2, right, [], m7)];
    const line =
      "- 답이 보인 채로 한 활동: x1(차례 2). 아이가 이 답을 혼자 아는지는 아직 확인되지 않았다.";
    expect(keepTextOf(past, onM7(3, talk))).toContain(`\n${line}`);
    const later = [...past, onM7(3, talk), onM7(4, wrote), onM7(5, talk)];
    expect(keepTextOf(later, onM7(6, talk))).toContain(`\n${line}`);
    // 같은 활동을 답이 보인 채로 또 했으면 차례를 함께 적는다
    const twice = [...past, stepOf(3, right, [], m7)];
    expect(keepTextOf(twice, onM7(4, talk))).toContain("x1(차례 2, 3).");
    // 답이 보이지 않은 채로 했거나, 모르겠다고만 했으면 적지 않는다
    const alone = [stepOf(1, talk), stepOf(2, right, en("Dogs run."), m7)];
    expect(keepTextOf(alone, onM7(3, talk))).not.toContain("답이 보인 채로");
    const stuck = [past[0] as DidStep, stepOf(2, { kind: "stuck" }, [], m7)];
    expect(keepTextOf(stuck, onM7(3, talk))).not.toContain("답이 보인 채로");
  });

  it("안내문이 답을 말한 차례에 그 답을 묻는 활동을 올리면 어떻게 되는지를 미리 적는다", () => {
    const line = systemFor(source)
      .split("\n")
      .find((l) => l.startsWith("- 답이 보인 활동: "));
    for (const text of [
      "아이가 맞혀도 혼자 한 것으로 세지 않는다",
      "답을 말한 차례에 그 답을 묻는 활동을 올린 때도 같다",
      "답이 말에 없는 다음 차례에 올린다",
    ])
      expect(line).toContain(text);
  });
});

describeBase("끝 종이에 오를 물음을 미리 알린다", () => {
  const stepOf = (
    turn: number,
    id: string,
    act: Bare<LiveAct>,
    after: string,
    noReply: DidStep["noReply"] = null,
  ): DidStep => {
    const desk = deskOf(id);
    const given = input(desk, act);
    const { event, mark } = eventOfLive(desk, given);
    const now = nowStepOf({ turn, input: given, desk, event, mark });
    return { ...now, help: "none", noReply, deskAfter: deskOf(after) };
  };
  const pick = (answer: string) =>
    ({ kind: "answer", answer, text: answer, seconds: 1 }) as const;
  const stuck = { kind: "stuck" } as const;
  const talk = (text: string) => ({ kind: "talk", text }) as const;
  const seen: Bare<LiveAct> = { kind: "seen", words: [], seconds: 1 };
  // 지금 차례는 아직 응답이 없어 책상이 그대로다
  const textOf = (...steps: DidStep[]) => {
    const now = steps.at(-1) as DidStep;
    const own = { ...now, deskAfter: now.desk };
    return againTextOf(steps.slice(0, -1), own, deskOf("m1"), source);
  };
  const HEAD =
    "\n- 지금 수업을 끝내면 끝 종이의 '다음에 다시 볼 것'에 오를 물음: ";
  const BUS = `"형은 학교에 어떻게 가나요?"`;

  it("방금의 입력까지 세어 틀림 · 모름으로 끝난 물음을 한 번씩 적고, 없으면 적지 않는다", () => {
    expect(textOf(stepOf(1, "m1", seen, "m2"))).toBe("");
    expect(textOf(stepOf(1, "m2", pick("버스를 타고"), "m2"))).toBe("");
    expect(textOf(stepOf(1, "m2", pick("걸어서"), "m2"))).toBe(HEAD + BUS);
    // 책상에 놓여 있고 아직 하지 않은 활동은 지금 끝내면 하다가 만 활동이다
    expect(textOf(stepOf(1, "m2", talk("왜요?"), "m2"))).toBe(
      `${HEAD}${BUS}(하다가 만 활동)`,
    );
    expect(textOf(stepOf(1, "m2", stuck, "m2"))).toBe(HEAD + BUS);
    // 도움을 받고 맞힌 것은 다시 볼 것이 아니다
    const after = [
      stepOf(1, "m2", stuck, "m2"),
      stepOf(2, "m2", pick("버스를 타고"), "m3"),
      stepOf(3, "m3", pick("물"), "m3"),
    ];
    expect(textOf(...after)).toBe(`${HEAD}"형은 무엇을 마시나요?"`);
  });

  it("누르기 전에 바뀐 쪽지와 견주기는 아이의 끝 화면에 오르지 않으므로 적지 않는다", () => {
    const swapped = [
      stepOf(1, "m5", talk("왜요?"), "m18"),
      stepOf(2, "m18", talk("이건 뭐예요?"), "m5"),
      stepOf(3, "m5", talk("네"), "m18"),
    ];
    expect(textOf(...swapped, stepOf(4, "m18", seen, "m18"))).toBe("");
  });

  it("하다가 만 활동과 응답을 받지 못한 것도 적고, 답은 적지 않는다", () => {
    const text = textOf(
      stepOf(1, "m2", talk("왜요?"), "m5"),
      stepOf(2, "m5", talk("이건 뭐예요?"), "m5", "cancelled"),
      stepOf(3, "m5", talk("네"), "m5"),
    );
    expect(text).toBe(
      `${HEAD}${BUS}(하다가 만 활동), "이건 뭐예요?"(응답을 받지 못한 아이의 말)`,
    );
    // 응답을 받지 못했어도 맞힌 물음은 적지 않는다
    const seenThen = (answer: string) =>
      textOf(
        stepOf(1, "m2", pick(answer), "m2", "failed"),
        stepOf(2, "m2", talk("네"), "m2"),
      );
    expect(seenThen("걸어서")).toBe(HEAD + BUS);
    expect(seenThen("버스를 타고")).toBe("");
  });
});

describeBase("선생님이 만든 활동의 도움", () => {
  const { lexicon } = source;
  const story = (en: string, ko: string) => ({
    title: "Dogs",
    sentences: [
      { id: "s1", en, ko },
      { id: "s2", en: "Fish swim.", ko: "물고기는 헤엄쳐요." },
    ],
    glossary: [],
  });
  const findOf = (id: string, answerId: string, more: object = {}) =>
    madeOf(id, {
      ...fakeStage("find", { questionKo: "어느 문장인가요?", answerId }),
      ...more,
    } as Stage1);
  const chooseOf = (
    id: string,
    stemEn: string | null,
    options: string[],
    answer: string,
  ) =>
    madeOf(
      id,
      fakeStage("choose", { stemEn, stemKo: "골라요.", options, answer }),
    );
  const buildOf = (id: string, answerEn: string) =>
    madeOf(
      id,
      fakeStage("build", {
        frameEn: null,
        tiles: answerEn.replace(".", "").split(" "),
        answerEn,
        alsoOk: [],
      }),
    );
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
  const talk = { kind: "talk", text: "네" } as const;
  const stuck = { kind: "stuck" } as const;
  const pick = (answer: string) =>
    ({ kind: "answer", answer, text: answer, seconds: 1 }) as const;
  const heard = (en: string, ko = "뜻이에요.") => ({ say: [{ ko, en }] });
  const m7 = deskOf("m7");
  /** 앞의 걸음 뒤에 desk 를 놓고 answer 를 낸 끝 종이의 항목. */
  const lastItem = (past: DidStep[], desk: Desk1, answer: string) =>
    recapOf(
      [...past, stepOf(past.length + 1, desk, pick(answer))],
      deskOf("m1"),
      "person",
      source,
    ).items.at(-1);
  const CAT = "My cat sleeps on his bed.";
  const EARLY = "My brother wakes up early.";

  it.each<[string, Desk1, string]>([
    ["find", findOf("t1", "s7"), "s7"],
    ["find(id 의 대소문자)", findOf("t1", " S7 "), "s7"],
    [
      "choose(빈칸을 채운 문장이 글의 문장)",
      chooseOf("t1", "My cat ___ on his bed.", ["sleep", "sleeps"], "sleeps"),
      "sleeps",
    ],
    ["build", buildOf("t1", CAT), CAT],
  ])(
    "앞에서 들려준 문장을 답으로 하면 참, 도움이 없던 문장이면 거짓이고, 맞고 틀림은 비워 둔다: %s",
    (_, desk, answer) => {
      const told = [stepOf(1, m7, talk, heard(CAT))];
      expect(lastItem(told, desk, answer)).toMatchObject({
        outcome: null,
        priorHelp: true,
      });
      for (const past of [[], [stepOf(1, m7, talk, heard("I drink juice."))]])
        expect(lastItem(past, desk, answer)).toMatchObject({
          outcome: null,
          priorHelp: false,
        });
    },
  );

  it.each<[string, Partial<DidStep> & { desk?: Desk1; act?: Bare<LiveAct> }]>([
    ["틀림", { desk: deskOf("m4"), act: pick("s1") }],
    ["모른다고 함", { desk: deskOf("m4"), act: stuck }],
    [
      "짚음",
      { deskAfter: deskOf("m4"), point: { sentenceId: "s5", word: null } },
    ],
    ["도움을 줌", { desk: deskOf("m4"), help: "reread" }],
    ["우리말로 답을 말함", { say: [{ ko: "형은 버스를 타요.", en: null }] }],
    ["책상에 보여 줌", { deskAfter: deskOf("m10") }],
  ])(
    "준비된 활동과 같은 규칙으로 센다: %s",
    (_, { desk = m7, act = talk, ...more }) => {
      const past = [stepOf(1, desk, act, more)];
      expect(lastItem(past, findOf("t1", "s5"), "s5")?.priorHelp).toBe(true);
      expect(lastItem(past, findOf("t1", "s7"), "s7")?.priorHelp).toBe(false);
    },
  );

  it("물은 문장도 도움이고, 자기 활동에서 앞서 다른 답을 낸 것도 도움이다", () => {
    const asked = stepOf(1, m7, { kind: "talk", text: "bus 가 뭐예요?" });
    const past = [{ ...asked, event: readTalkAs(asked.event, "question") }];
    expect(lastItem(past, findOf("t1", "s5"), "s5")?.priorHelp).toBe(true);
    const desk = findOf("t1", "s5");
    expect(lastItem([stepOf(1, desk, pick("s2"))], desk, "s5")?.priorHelp).toBe(
      true,
    );
  });

  it("답이 든 문장을 앱이 알 수 없으면 모름(null)이다", () => {
    const told = [stepOf(1, m7, talk, heard(CAT))];
    for (const [desk, answer] of [
      [findOf("t1", "s99"), "s1"],
      [
        chooseOf("t1", "My cat ___ milk.", ["drink", "drinks"], "drinks"),
        "drinks",
      ],
      [
        chooseOf("t1", null, ["나의 침대", "형의 침대"], "형의 침대"),
        "형의 침대",
      ],
      [buildOf("t1", "My cat drinks milk."), "My cat drinks milk."],
    ] as const)
      expect(lastItem(told, desk, answer)).toMatchObject({
        outcome: null,
        priorHelp: null,
      });
    // 정해 둔 답이 없는 준비된 활동도 같다. 칸은 늘 있다
    const wrote = stepOf(2, m7, { kind: "write", text: "버스", seconds: 1 });
    const { items } = recapOf([...told, wrote], m7, "person", source);
    expect(items.map((i) => i.priorHelp)).toEqual([null]);
  });

  describe("선생님이 답이 든 문장을 적은 choose", () => {
    const ask = (id: string, stemKo: string, options: string[]) =>
      madeOf(
        id,
        fakeStage("choose", {
          stemEn: null,
          stemKo,
          options,
          answer: options[0] as string,
        }),
      );
    const when = ask("t1", "형은 학교에 언제 도착하나요?", ["일찍", "늦게"]);
    /** 활동을 만들어 올린 걸음. */
    const putOn = (
      turn: number,
      desk: Desk1,
      answerSentenceId: string | null,
      more: Partial<DidStep> = {},
    ) =>
      stepOf(turn, m7, talk, {
        deskAfter: desk,
        output: { stage: desk.stage, answerSentenceId },
        ...more,
      });

    it("find 의 답 문장과 같은 셈이 되고, 맞고 틀림은 그대로 비어 있다", () => {
      const early = heard("He arrives at school early.");
      const priorOf = (past: DidStep[]) => lastItem(past, when, "일찍");
      expect(
        priorOf([stepOf(1, m7, talk, early), putOn(2, when, "s6")]),
      ).toMatchObject({ outcome: null, priorHelp: true });
      expect(
        priorOf([stepOf(1, m7, talk, early), putOn(2, when, "S6")]),
      ).toMatchObject({ outcome: null, priorHelp: true });
      const juice = heard("I drink juice.");
      expect(
        priorOf([stepOf(1, m7, talk, juice), putOn(2, when, "s6")]),
      ).toMatchObject({ outcome: null, priorHelp: false });
      // 틀린 답을 내도 앱은 판정하지 않는다
      expect(lastItem([putOn(1, when, "s6")], when, "늦게")).toMatchObject({
        outcome: null,
        priorHelp: false,
      });
    });

    it("답을 채운 문장이 글의 문장과 같으면, 적은 문장보다 그 문장이 앞선다", () => {
      const cat = chooseOf(
        "t1",
        "My cat ___ on his bed.",
        ["sleeps"],
        "sleeps",
      );
      const rules = { ...COUNT_RULES, answerLines: { t1: EARLY } };
      expect(answerLineOf(cat, rules)).toBe(CAT);
      expect(touchesOf(cat, lexicon, rules)).toEqual(["s7"]);
      expect(answerLineOf(when, rules)).toBe(EARLY);
    });

    it.each<[string, Bare<LiveAct>]>([
      ["모른다고 함", stuck],
      ["틀림", pick("주스")],
    ])(
      "잘못 적은 문장이 준비된 활동의 셈을 후하게 만들지 않는다: 만든 활동에서 %s",
      (_, act) => {
        const drink = ask("t1", "형은 아침에 무엇을 마시나요?", [
          "우유",
          "주스",
        ]);
        const m3 = deskOf("m3");
        for (const id of [null, "s3", "s2"]) {
          const past = [
            putOn(1, drink, id),
            stepOf(2, drink, act, { deskAfter: m3 }),
          ];
          const right = stepOf(3, m3, pick("우유"));
          const all = [...past, right];
          const { items, totals } = recapOf(all, m7, "person", source);
          expect(items.at(-1), `${id}`).toMatchObject({
            outcome: "aided",
            priorHelp: true,
          });
          expect(totals).toMatchObject({ unaided: 0, aided: 1 });
          // 준비된 활동을 틀렸을 때의 앞선 도움도 같다
          expect(lastItem(past, m3, "물")).toMatchObject({
            outcome: "wrong",
            priorHelp: true,
          });
        }
      },
    );

    it("적지 않았거나 책상의 글에 없는 id 이면 모름이다", () => {
      const early = heard("He arrives at school early.");
      for (const id of [null, "s99"]) {
        const past = [stepOf(1, m7, talk, early), putOn(2, when, id)];
        expect(lastItem(past, when, "일찍")?.priorHelp).toBeNull();
        expect(madeHelpTextOf(past, stepOf(3, when, talk), source)).toBe("");
      }
    });

    it("그때 놓인 새 글의 id 는 그 새 글의 문장이다", () => {
      const dogs = story("Dogs run.", "개들은 달려요.");
      const who = ask("t1", "누가 달리나요?", ["개", "물고기"]);
      const desk = {
        ...who,
        story: dogs,
        stage: { ...who.stage, story: dogs } as Stage1,
      };
      const priorOf = (en: string) =>
        lastItem(
          [putOn(1, desk, "s1"), stepOf(2, desk, talk, heard(en))],
          desk,
          "개",
        )?.priorHelp;
      expect(priorOf("Dogs run.")).toBe(true);
      expect(priorOf("My brother wakes up early.")).toBe(false);
    });

    it("선생님에게도 어느 차례에 무엇이 있었는지 알린다", () => {
      const past = [
        stepOf(1, m7, talk, heard("He arrives at school early.")),
        putOn(2, when, "s6"),
      ];
      const text = madeHelpTextOf(past, stepOf(3, when, talk), source);
      expect(text).toContain(
        "앞에서 도움이 있었다. 차례 1: 네가 이 문장을 뜻과 함께 들려주었다.",
      );
      expect(text).not.toContain("s6");
    });

    it("덮였다가 다시 놓여도 처음 만들 때 적은 문장을 쓴다", () => {
      const m5 = deskOf("m5");
      const past = [
        putOn(1, when, "s6"),
        stepOf(2, when, talk, {
          ...heard("He arrives at school early."),
          deskAfter: m5,
          output: { useMaterial: "m5", answerSentenceId: null },
        }),
        stepOf(3, m5, { kind: "seen", words: [], seconds: 1 } as const, {
          deskAfter: when,
          // 새 활동을 함께 올렸지만 앱이 하던 활동을 놓은 때
          output: { stage: when.stage, answerSentenceId: "s2" },
        }),
      ];
      expect(answerLinesOf(past)).toEqual({
        t1: "He arrives at school early.",
      });
      expect(lastItem(past, when, "일찍")?.priorHelp).toBe(true);
    });

    it.skipIf(!existsSync(REAL_LESSON_3))(
      "실제 수업 기록(12-26 23:33)의 t4 와 t5 는, 답 문장을 적으면 도움이 있었던 것으로 나온다",
      () => {
        const { steps } = JSON.parse(readFileSync(REAL_LESSON_3, "utf8")) as {
          steps: DidStep[];
        };
        const priorsOf = (all: DidStep[]) =>
          recapOf(all, deskOf("m1"), "tool", source)
            .items.filter((i) => /^t[1-6]$/.test(i.deskId) && i.childText)
            .map((i) => [i.deskId, i.outcome, i.priorHelp]);
        // 그 응답에는 새 칸이 없어 기록 그대로는 모름이다
        expect(priorsOf(steps)).toEqual([
          ["t2", null, null],
          ["t3", null, false],
          ["t4", null, null],
          ["t5", null, null],
          ["t6", null, true],
        ]);
        const answers: Record<string, string> = { t4: "s2", t5: "s6" };
        const given = steps.map((s): DidStep => {
          const id = answers[s.deskAfter.id];
          const isPut = id !== undefined && s.desk.id !== s.deskAfter.id;
          return isPut
            ? { ...s, output: { ...s.output, answerSentenceId: id } }
            : s;
        });
        expect(priorsOf(given)).toEqual([
          ["t2", null, null],
          ["t3", null, false],
          ["t4", null, true],
          ["t5", null, true],
          ["t6", null, true],
        ]);
        const toldAt = (turn: number) =>
          madeHelpTextOf(
            given.slice(0, turn - 1),
            nowStepOf(given[turn - 1] as DidStep),
            source,
          );
        expect(toldAt(14)).toMatch(
          /차례 8: .*차례 10: .*네가 이 문장을 뜻과 함께/,
        );
        expect(toldAt(15)).toMatch(/앞에서 도움이 있었다\. .*차례 2: /);
        // 답이 보인 채로 한 t2 는 뒤의 차례에도 사실로 남는다
        for (const turn of [12, 16])
          expect(
            keepTextOf(steps.slice(0, turn - 1), steps[turn - 1] as DidStep),
          ).toContain("- 답이 보인 채로 한 활동: t2(차례 11). ");
      },
    );
  });

  it("그때 놓인 다른 글의 문장도 센다. 그 글을 읽게 놓은 것은 도움이 아니다", () => {
    const dogs = story("Dogs run.", "개들은 달려요.");
    const read = madeOf("t1", {
      ...fakeStage("find", { questionKo: "", answerId: "" }),
      kind: "story",
      find: null,
      story: dogs,
    } as Stage1);
    const seen: Bare<LiveAct> = { kind: "seen", words: [], seconds: 1 };
    const put = stepOf(1, m7, talk, { deskAfter: read });
    const priorOf = (more: Partial<DidStep>, answerId = "s1") =>
      lastItem(
        [put, stepOf(2, read, seen, more)],
        findOf("t2", answerId, { story: dogs }),
        answerId,
      )?.priorHelp;
    expect(priorOf({})).toBe(false);
    expect(priorOf(heard("Dogs run."))).toBe(true);
    expect(priorOf(heard("Dogs run."), "s2")).toBe(false);
    expect(priorOf({ say: [{ ko: "개들은 달려요!", en: null }] })).toBe(true);
    expect(priorOf({ point: { sentenceId: "s1", word: null } })).toBe(true);
    expect(priorOf({ point: { sentenceId: "s1", word: null } }, "s2")).toBe(
      false,
    );
  });

  it("준비된 활동의 결과와 같은 뜻이다", () => {
    const cases: [DidStep[], string, string, string, boolean][] = [
      [[], "m2", "버스를 타고", "unaided", false],
      [[stepOf(1, deskOf("m2"), stuck)], "m2", "버스를 타고", "aided", true],
      [[], "m4", "s1", "wrong", false],
      [
        [stepOf(1, m7, talk, heard("He takes the bus to school."))],
        "m4",
        "s1",
        "wrong",
        true,
      ],
    ];
    for (const [past, id, answer, outcome, priorHelp] of cases)
      expect(lastItem(past, deskOf(id), answer)).toMatchObject({
        outcome,
        priorHelp,
      });
  });

  describe("보기만 하는 종이에서 문장을 가리키지 않고 물은 말", () => {
    const WHAT = "이거 잘 모르겠어요. 쉽게 알려 주세요.";
    const seen: Bare<LiveAct> = { kind: "seen", words: [], seconds: 1 };
    const askOn = (
      paper: Desk1,
      text = WHAT,
      signal = "question",
      more: Partial<DidStep> = {},
    ): DidStep => {
      const step = stepOf(1, paper, { kind: "talk", text }, more);
      return { ...step, event: readTalkAs(step.event, signal) };
    };
    const spotsOf = (step: DidStep, rules?: typeof COUNT_RULES) =>
      [
        ...new Set(causesOf(step, lexicon, rules).map((c) => c.sentence)),
      ].sort();
    const ALL = STORY.sentences.map((s) => s.id);
    const noteOf = (...linesKo: string[]) =>
      madeOf("t1", fakeStage("note", { linesKo, examples: [] }));
    const m18 = deskOf("m18");

    it.each<[string, Desk1, string[]]>([
      ["규칙 쪽지", m18, ["s2", "s3"]],
      ["견주기", deskOf("m5"), ["s2", "s3"]],
      ["예문이 있는 쪽지", deskOf("m10"), ["s5"]],
      ["낱말만 풀어 준 쪽지", noteOf("early 는 '일찍'이에요."), ["s1", "s6"]],
      [
        "세지 않는 낱말(He)도 함께 풀어 준 쪽지",
        noteOf("egg 는 '달걀'이에요.", "He 는 형이에요."),
        ["s4", "s5", "s6"],
      ],
    ])("그 종이가 다루는 문장에만 남는다: %s", (_, paper, own) => {
      const help = {
        help: "compare_sentences",
        say: [{ ko: "괜찮아요, 천천히 봐요.", en: null }],
      } as const;
      // 선생님은 같은 말을 물음으로도, 모른다는 말로도 읽는다
      for (const signal of ["question", "dont_know"]) {
        expect(spotsOf(askOn(paper, WHAT, signal), COUNT_RULES)).toEqual(own);
        const helped = askOn(paper, WHAT, signal, help);
        expect(spotsOf(helped, COUNT_RULES)).toEqual(own);
        expect(spotsOf(helped)).toEqual(ALL);
      }
    });

    it.each<[string, Desk1]>([
      ["오늘 글", deskOf("m1")],
      ["글에 없는 예문만 있는 견주기", deskOf("m16")],
      ["글에 없는 예문만 있는 쪽지", deskOf("m17")],
      ["영어가 없는 쪽지", noteOf("천천히 다시 봐요.")],
      ["세지 않는 낱말만 풀어 준 쪽지", noteOf("He 는 형이에요.")],
      ["쓰는 활동", m7],
    ])(
      "다루는 문장을 알 수 없으면 어느 문장에도 남지 않는다. 지난 규칙은 모든 문장이다: %s",
      (_, on) => {
        const help = {
          help: "narrow",
          say: [{ ko: "괜찮아요, 천천히 봐요.", en: null }],
        } as const;
        for (const signal of ["question", "dont_know"])
          for (const more of [{}, help]) {
            const step = askOn(on, WHAT, signal, more);
            expect(spotsOf(step, COUNT_RULES)).toEqual([]);
            expect(spotsOf(step)).toEqual(ALL);
          }
      },
    );

    it("말에 문장을 가리키는 낱말이 있으면 그 문장에도 남는다", () => {
      const BUS = "bus 를 모르겠어요";
      expect(spotsOf(askOn(m18, BUS), COUNT_RULES)).toEqual(["s5"]);
      expect(spotsOf(askOn(m18, BUS, "dont_know"), COUNT_RULES)).toEqual([
        "s2",
        "s3",
        "s5",
      ]);
    });

    it.each(["question", "dont_know"])(
      "그 뒤에 처음 놓인 활동은, 종이가 다룬 문장을 묻는 것만 도움 뒤다: %s",
      (signal) => {
        const past = [askOn(m18, WHAT, signal), stepOf(2, m18, seen)];
        const outcomeOf = (id: string, answer: string) =>
          lastItem(past, deskOf(id), answer)?.outcome;
        expect(outcomeOf("m2", "버스를 타고")).toBe("unaided");
        expect(outcomeOf("m4", "s5")).toBe("unaided");
        expect(outcomeOf("m3", "우유")).toBe("aided");
        for (const [id, isHelped] of [
          ["s2", true],
          ["s3", true],
          ["s7", false],
        ] as const)
          expect(lastItem(past, findOf("t1", id), id)?.priorHelp).toBe(
            isHelped,
          );
      },
    );
  });

  describe("좁혀 남길 때 세지 않는 낱말(He · brother)을 부른 말", () => {
    const HE = "He 는 앞에 나온 형을 다시 부르는 말이에요.";
    const tv = madeOf(
      "t2",
      fakeStage("choose", {
        stemEn: "She ___ TV.",
        stemKo: "그녀는 텔레비전을 봐요.",
        options: ["watch", "watches"],
        answer: "watches",
      }),
    );
    /** on 의 책상에서 text 라고 쓰고 선생님이 more 로 답한 뒤, 처음 놓인 활동을 바로 맞힌다. */
    const outcomeAfter = (
      on: Desk1,
      text: string,
      signal: string,
      [id, answer]: readonly [string, string],
      more: Partial<DidStep> = {},
    ) => {
      const step = stepOf(1, on, { kind: "talk", text }, more);
      const asked = { ...step, event: readTalkAs(step.event, signal) };
      return lastItem([asked], deskOf(id), answer)?.outcome;
    };
    const M2 = ["m2", "버스를 타고"] as const;
    const M3 = ["m3", "우유"] as const;

    it.each<[string, Desk1, string, readonly [string, string]]>([
      ["규칙 쪽지", deskOf("m18"), "he 가 누구예요?", M2],
      ["견주기", deskOf("m5"), "He 를 모르겠어요", M2],
      ["He 를 설명하는 쪽지", deskOf("m10"), "brother 가 뭐예요?", M3],
      ["글과 가깝지 않은 새 문장", tv, "he 가 누구예요?", M2],
    ])("그 낱말이 든 문장을 묻는 활동은 도움 뒤다: %s", (_, on, text, next) => {
      for (const signal of ["question", "dont_know"])
        expect(outcomeAfter(on, text, signal, next), signal).toBe("aided");
    });

    it("영어 없이 물었어도 선생님이 그 낱말을 풀어 주었으면 도움 뒤다", () => {
      const told = {
        help: "word_meaning",
        say: [{ ko: HE, en: null }],
      } as const;
      for (const on of [deskOf("m18"), tv])
        for (const signal of ["question", "dont_know"]) {
          const resultOf = (more?: Partial<DidStep>) =>
            outcomeAfter(on, "그 사람이 누구예요?", signal, M2, more);
          expect(resultOf(told)).toBe("aided");
          // 풀어 준 것이 없으면 가리키지 않은 말이다
          expect(resultOf()).toBe("unaided");
        }
    });

    describe("답하는 책상", () => {
      const WHO = "He 는 누구예요?";
      const BROTHER = "brother 가 뭐예요?";
      const UNSURE = "이거 모르겠어요";
      const WORDS = [
        [WHO, HE],
        [BROTHER, "brother 는 '형'이에요."],
      ] as const;
      const meaning = (ko: string) =>
        ({ help: "word_meaning", say: [{ ko, en: null }] }) as const;

      it.each<[string, string, string, readonly [string, string]]>([
        ["m3 에서 He", "m3", WHO, M2],
        ["m15 에서 brother", "m15", BROTHER, M3],
      ])(
        "낱말을 물은 뒤 그 낱말이 든 문장을 묻는 활동은 도움 뒤다: %s",
        (_, on, text, next) => {
          for (const signal of ["question", "dont_know"])
            expect(outcomeAfter(deskOf(on), text, signal, next), signal).toBe(
              "aided",
            );
        },
      );

      it("낱말을 부르지 않은 말은 그 활동의 답 문장에만 남는다", () => {
        for (const signal of ["question", "dont_know"])
          expect(outcomeAfter(deskOf("m3"), UNSURE, signal, M2), signal).toBe(
            "unaided",
          );
      });

      it("낱말을 물은 뒤에도 그 낱말이 들지 않은 문장이 답인 활동은 도움 없이다", () => {
        const m2 = deskOf("m2");
        const m3 = deskOf("m3");
        for (const signal of ["question", "dont_know"]) {
          expect(outcomeAfter(m2, WHO, signal, M3, meaning(HE))).toBe(
            "unaided",
          );
          expect(outcomeAfter(m3, BROTHER, signal, M2)).toBe("unaided");
        }
        for (const [text, ko] of WORDS) {
          const step = stepOf(1, m3, { kind: "talk", text }, meaning(ko));
          const asked = { ...step, event: readTalkAs(step.event, "question") };
          for (const id of ["s2", "s7"])
            expect(lastItem([asked], findOf("t1", id), id)?.priorHelp).toBe(
              false,
            );
        }
      });

      it("m3 에서 He 를 물은 뒤 He 가 없는 문장이 답인 m9 는 도움 없이다", () => {
        const M9 = ["m9", "우리 고양이"] as const;
        // 모른다는 말로 읽은 때는 다르다. 모른다고 한 m3 의 답 문장에도 남고, m9 가 그 문장을 함께 묻는다
        expect(outcomeAfter(deskOf("m3"), WHO, "question", M9)).toBe("unaided");
      });

      it("오늘 글(m1)에서 He 를 물은 뒤에는 He 가 든 문장의 활동만 도움 뒤다", () => {
        for (const signal of ["question", "dont_know"]) {
          const resultOf = (next: readonly [string, string]) =>
            outcomeAfter(deskOf("m1"), WHO, signal, next);
          expect(resultOf(M3), signal).toBe("unaided");
          expect(resultOf(M2), signal).toBe("aided");
        }
      });

      it("오늘 글(m1)에서 bus 를 모른다고 한 뒤 bus 가 없는 문장이 답인 m3 은 도움 없이다", () => {
        const text = "bus 를 모르겠어요";
        const resultOf = (next: readonly [string, string]) =>
          outcomeAfter(deskOf("m1"), text, "dont_know", next);
        expect(resultOf(M3)).toBe("unaided");
        expect(resultOf(M2)).toBe("aided");
      });

      it.each(WORDS)(
        "아이가 묻지 않았으면 선생님의 말에 그 낱말이 나와도 번지지 않는다: %s",
        (text, ko) => {
          const [on, right, next] =
            text === WHO
              ? (["m3", "우유", M2] as const)
              : (["m2", M2[1], M3] as const);
          const desk = deskOf(on);
          for (const signal of ["question", "dont_know"])
            expect(outcomeAfter(desk, UNSURE, signal, next, meaning(ko))).toBe(
              "unaided",
            );
          for (const act of [pick(right), stuck]) {
            const said = stepOf(1, desk, act, { say: [{ ko, en: null }] });
            expect(lastItem([said], deskOf(next[0]), next[1])?.outcome).toBe(
              "unaided",
            );
          }
          // 같은 낱말을 아이가 물었으면 도움 뒤다
          expect(outcomeAfter(desk, text, "question", next, meaning(ko))).toBe(
            "aided",
          );
        },
      );

      it("말에서 문장을 찾은 물음은 그 문장에만 남고, 함께 든 낱말(my · brother)로 넓어지지 않는다", () => {
        const text = "My brother drink milk. 이렇게 말해도 돼요?";
        for (const on of ["m2", "m3", "m4", "m15"]) {
          const step = stepOf(1, deskOf(on), { kind: "talk", text });
          const asked = { ...step, event: readTalkAs(step.event, "question") };
          expect(
            causesOf(asked, lexicon, COUNT_RULES).map((c) => c.sentence),
            on,
          ).toEqual(["s2", "s3"]);
          for (const id of ["s1", "s7"])
            expect(lastItem([asked], findOf("t1", id), id)?.priorHelp).toBe(
              false,
            );
        }
      });

      it("모른다는 말로 읽은 때에도 말에서 문장을 찾았으면 함께 든 낱말로 넓어지지 않는다", () => {
        const text = "My brother drink milk. 이렇게 말해도 돼요?";
        const spotsOf = (on: string, signal: string) => {
          const step = stepOf(1, deskOf(on), { kind: "talk", text });
          const said = { ...step, event: readTalkAs(step.event, signal) };
          return causesOf(said, lexicon, COUNT_RULES)
            .map((c) => c.sentence)
            .sort();
        };
        expect(spotsOf("m3", "dont_know")).toEqual(["s2", "s3"]);
        expect(spotsOf("m3", "dont_know")).toEqual(spotsOf("m3", "question"));
        // 모른다고 한 활동의 답 문장에는 늘 남는다
        expect(spotsOf("m2", "dont_know")).toEqual(["s2", "s3", "s5"]);
      });

      it("지난 규칙의 셈은 그대로다. 부른 낱말을 보지 않고 활동의 답 문장에만 남긴다", () => {
        for (const signal of ["question", "dont_know"]) {
          const step = stepOf(1, deskOf("m3"), { kind: "talk", text: WHO });
          const asked = { ...step, event: readTalkAs(step.event, signal) };
          // 지난 규칙은 답 문장을 낱말로 어림해 m3 이 두 문장에 닿는다
          expect(causesOf(asked, lexicon).map((c) => c.sentence)).toEqual([
            "s2",
            "s3",
          ]);
        }
        const step = stepOf(1, deskOf("m4"), {
          kind: "talk",
          text: "milk 를 모르겠어요",
        });
        const unsure = { ...step, event: readTalkAs(step.event, "dont_know") };
        expect(causesOf(unsure, lexicon).map((c) => c.sentence)).toEqual([
          "s5",
        ]);
      });

      it("도움이 닿은 것과 답이 말에 보인 것은 다른 칸이다", () => {
        const m2 = deskOf("m2");
        const itemAfter = (text: string, ko: string) => {
          const step = stepOf(
            1,
            deskOf("m3"),
            { kind: "talk", text },
            { say: [{ ko, en: null }], deskAfter: m2 },
          );
          const asked = { ...step, event: readTalkAs(step.event, "question") };
          return lastItem([asked], m2, M2[1]);
        };
        expect(itemAfter(WHO, HE)).toMatchObject({
          outcome: "aided",
          answerShown: false,
        });
        expect(itemAfter(UNSURE, HE)).toMatchObject({
          outcome: "unaided",
          answerShown: false,
        });
        for (const text of [WHO, UNSURE])
          expect(itemAfter(text, "형은 버스를 타고 가요.")).toMatchObject({
            outcome: "aided",
            answerShown: true,
          });
      });

      describe("책상의 답과 상관없는 것을 물은 차례", () => {
        const m3 = deskOf("m3");
        const CAT_ASK =
          "고양이 나온다ㅎㅎ 근데 고양이는 왜 형 침대에서 자요? 자기 집 없어요?";
        const CAT_LINE = { ko: "우리 고양이는 형 침대에서 자요.", en: CAT };
        const MILK_LINE = {
          ko: "형은 우유를 마셔요.",
          en: "My brother drinks milk.",
        };
        /** m3 이 놓인 때에 물은 뒤 처음 놓인 활동을 바로 맞힌다. */
        const outcomeOf = (
          text: string,
          say: DidStep["say"],
          next: readonly [string, string] = M3,
          more: Partial<DidStep> = {},
        ) =>
          outcomeAfter(m3, text, "question", next, {
            help: "reread",
            say,
            ...more,
          });

        it("선생님이 물은 문장만 말했으면 도움은 물은 문장에만 남는다", () => {
          const say = [
            { ko: "고양이는 푹신한 곳을 좋아하나 봐요.", en: null },
            CAT_LINE,
          ];
          const priorOnCat = (help: "reread" | "compare_sentences") => {
            const step = stepOf(1, m3, { kind: "talk", text: CAT_ASK });
            const event = readTalkAs(step.event, "question");
            const asked = { ...step, event, say, help };
            return lastItem([asked], findOf("t1", "s7"), "s7")?.priorHelp;
          };
          // 견주기 도움도 같다
          for (const help of ["reread", "compare_sentences"] as const) {
            expect(outcomeOf(CAT_ASK, say, M3, { help })).toBe("unaided");
            expect(priorOnCat(help)).toBe(true);
          }
        });

        it("선생님이 책상의 답 문장이나 답도 말했으면 도움 뒤다", () => {
          for (const line of [MILK_LINE, { ko: "답은 우유예요.", en: null }])
            expect(outcomeOf(CAT_ASK, [CAT_LINE, line])).toBe("aided");
        });

        it("선생님의 말에서 문장을 찾지 못했으면 도움 뒤다", () => {
          const say = [{ ko: "다시 읽어 봐요.", en: null }];
          expect(outcomeOf(CAT_ASK, say)).toBe("aided");
        });

        it("답을 보여 주는 도움이나 답 문장을 짚은 것은 그대로 센다", () => {
          for (const more of [
            { help: "show_answer_next" },
            { point: { sentenceId: "s3", word: null } },
          ] as const)
            expect(outcomeOf(CAT_ASK, [CAT_LINE], M3, more)).toBe("aided");
        });

        it("물은 문장을 말하고도 범위를 좁혀 주었으면 도움 뒤다", () => {
          const say = [
            CAT_LINE,
            { ko: "이제 My brother 로 시작하는 문장을 찾아봐요.", en: null },
          ];
          expect(outcomeOf(CAT_ASK, say, M3, { help: "narrow" })).toBe("aided");
        });

        it("찾기에서 다른 문장을 물었으면 답을 떠본 것일 수 있어 도움 뒤다", () => {
          const on = deskOf("m4");
          const say = [
            {
              ko: "형은 학교에 일찍 도착해요.",
              en: "He arrives at school early.",
            },
          ];
          const more = { help: "reread", say } as const;
          const text = "도착한다는 문장 맞아요?";
          const next = ["m4", "s5"] as const;
          expect(outcomeAfter(on, text, "question", next, more)).toBe("aided");
        });

        it.each(["이거 뭐예요?", "주스예요? 고양이는 왜 침대에서 자요?"])(
          "가리킨 문장을 찾지 못했거나 보기를 부른 물음이면 도움 뒤다: %s",
          (text) => {
            expect(outcomeOf(text, [CAT_LINE])).toBe("aided");
          },
        );
      });

      describe("쓰기 칸에 답을 먼저 적은 차례", () => {
        const BUS = "버스요! 근데 고양이는 왜 형 침대에서 자요?";
        const M4 = ["m4", "s5"] as const;
        const m2 = deskOf("m2");
        /** m2 가 놓인 때에 쓰기 칸에 쓴 말. 선생님은 쓴 말을 되받으며 다시 읽게 한다. */
        const wroteOn = (turn: number, text: string, signal = "question") => {
          const step = stepOf(
            turn,
            m2,
            { kind: "talk", text },
            {
              help: "reread",
              say: [{ ko: "'버스요'라고 쓴 것 봤어요.", en: null }],
            },
          );
          return { ...step, event: readTalkAs(step.event, signal) };
        };
        const outcomeOf = (
          past: DidStep[],
          [id, answer]: readonly [string, string],
        ) => lastItem(past, deskOf(id), answer)?.outcome;

        it.each(["question", "other"])(
          "그 차례의 도움은 그 활동에 세지 않는다: %s",
          (signal) => {
            expect(outcomeOf([wroteOn(1, BUS, signal)], M2)).toBe("unaided");
          },
        );

        it("같은 문장에 닿는 다른 활동에도 세지 않는다. 선생님이 그 답에 도움을 적었으면 센다", () => {
          const right = stepOf(2, m2, pick(M2[1]));
          const wrote = wroteOn(1, BUS);
          expect(outcomeOf([wrote, right], M4)).toBe("unaided");
          const helped = { ...wrote, help: "narrow" } as const;
          expect(outcomeOf([helped, right], M4)).toBe("aided");
        });

        it("답을 적고 다른 것을 물은 말이면 도움 없이다", () => {
          const text = "버스요.. 근데 He 가 누구에요?";
          expect(outcomeOf([wroteOn(1, text)], M2)).toBe("unaided");
        });

        it.each<[string, string, string, Desk1, readonly [string, string]]>([
          ["물음", "형은 버스 타고 가는 거 맞아요?", "question", m2, M2],
          ["답만 적은 물음", "버스요?", "question", m2, M2],
          ["아니라는 말", "버스는 아닌 것 같아요", "other", m2, M2],
          [
            "문장이 형의 이야기인지 물은 말(실제 수업)",
            "버스는 있는데 He 라고 써있어요.. He가 누구에요? 형 맞아요?",
            "question",
            m2,
            M2,
          ],
          [
            "모른다는 말",
            "우유인지 주스인지 모르겠어요",
            "dont_know",
            deskOf("m3"),
            M3,
          ],
          [
            "답을 적었지만 모른다고 읽힌 말",
            "우유요. 모르겠어요",
            "dont_know",
            deskOf("m3"),
            M3,
          ],
          [
            "자기 이야기(실제 수업)",
            "저는 아침에 시리얼 먹어요 우유 부어서!",
            "other",
            deskOf("m3"),
            M3,
          ],
          [
            "답을 다른 보기로 바꿔 적은 말",
            "우유요! 아니 주스요!",
            "other",
            deskOf("m3"),
            M3,
          ],
          [
            "보기 둘을 함께 적은 말",
            "주스요! 우유요!",
            "other",
            deskOf("m3"),
            M3,
          ],
        ])(
          "답 낱말이 들어 있어도 답을 적은 말이 아니면 도움 뒤다: %s",
          (_, text, signal, on, next) => {
            const more = {
              help: "narrow",
              say: [{ ko: "문장 맨 앞을 다시 봐요.", en: null }],
            } as const;
            expect(outcomeAfter(on, text, signal, next, more)).toBe("aided");
          },
        );

        it.each(["He 가 누구예요?", "걸어서요"])(
          "답이 없는 물음이나 틀린 답이면 도움 뒤다: %s",
          (text) => {
            expect(outcomeOf([wroteOn(1, text)], M2)).toBe("aided");
          },
        );

        it("앞 차례나 뒤 차례에 남은 도움은 그대로 센다", () => {
          const wrong = (turn: number) => stepOf(turn, m2, pick("걸어서"));
          expect(outcomeOf([wrong(1), wroteOn(2, BUS)], M2)).toBe("aided");
          expect(outcomeOf([wroteOn(1, BUS), wrong(2)], M2)).toBe("aided");
        });

        it("다른 활동이 놓인 때에 적은 말이면 도움 뒤다", () => {
          const step = { ...wroteOn(1, BUS), desk: deskOf("m4") };
          expect(outcomeOf([step], M2)).toBe("aided");
        });

        it("지난 규칙의 셈은 그대로다", () => {
          const now = stepOf(2, m2, pick(M2[1]));
          const countOf = (rules?: typeof COUNT_RULES) =>
            causesBefore([wroteOn(1, BUS)], now, lexicon, rules).length;
          expect(countOf()).toBeGreaterThan(0);
          expect(countOf(COUNT_RULES)).toBe(0);
        });
      });
    });
  });

  describe("문장 하나의 뜻을 묻는 쓰기 m15", () => {
    const WHAT = "이거 잘 모르겠어요";
    const m15 = deskOf("m15");
    const talkAs = (signal: string) => {
      const step = stepOf(1, m15, { kind: "talk", text: WHAT });
      return { ...step, event: readTalkAs(step.event, signal) };
    };

    it.each<[string, DidStep]>([
      ["단추", stepOf(1, m15, stuck)],
      ["물음으로 읽은 말", talkAs("question")],
      ["모른다는 말로 읽은 말", talkAs("dont_know")],
    ])("거기서 모르겠다고 한 것은 묻는 문장(s5)에만 남는다: %s", (_, step) => {
      const outcomeOf = (id: string, answer: string) =>
        lastItem([step], deskOf(id), answer)?.outcome;
      // 물음으로 읽은 말은 아무 문장도 가리키지 않았으면 그것만으로는 남지 않는다
      const own = step.event.act.type === "asked" ? "unaided" : "aided";
      expect(outcomeOf("m3", "우유")).toBe("unaided");
      expect(outcomeOf("m2", "버스를 타고")).toBe(own);
      expect(outcomeOf("m4", "s5")).toBe(own);
      // 글 전체를 묻는 m7 에서는 어느 문장에도 남지 않는다
      for (const [id, answer] of [
        ["m3", "우유"],
        ["m2", "버스를 타고"],
      ] as const)
        expect(
          lastItem([{ ...step, desk: m7, deskAfter: m7 }], deskOf(id), answer),
        ).toMatchObject({ outcome: "unaided" });
    });
  });

  describe("글에 없는 새 문장을 채우는 고르기", () => {
    const fillOf = (stemEn: string, stemKo: string, answer: string) =>
      madeOf(
        "t2",
        fakeStage("choose", {
          stemEn,
          stemKo,
          options: [answer, "run"],
          answer,
        }),
      );
    const milk = fillOf(
      "My cat ___ milk.",
      "우리 고양이는 우유를 마셔요.",
      "drinks",
    );

    it("우리말 물음이 아니라 채운 영어 문장으로 닿는 문장을 정한다. 지난 규칙은 그대로다", () => {
      expect(touchesOf(milk, lexicon, COUNT_RULES)).toEqual(["s2", "s3"]);
      expect(touchesOf(milk, lexicon)).toEqual(["s2", "s3", "s7"]);
      const said = {
        say: [{ ko: "고양이 한 마리가 마시는 것이라 drinks 예요.", en: null }],
      };
      for (const act of [pick("drinks"), pick("run"), stuck]) {
        const past = [stepOf(1, milk, act, said)];
        const helpOn = (id: string) =>
          lastItem(past, findOf("t4", id), id)?.priorHelp;
        // 새 문장과 낱말이 겹칠 뿐인 오늘 글의 문장에는 넘어가지 않는다
        for (const id of ["s7", "s2", "s3"]) expect(helpOn(id), id).toBe(false);
      }
    });

    it("채운 문장이 글의 어느 문장과도 가깝지 않으면, 거기서 묻고 도운 것은 어느 문장에도 남지 않는다", () => {
      const cats = fillOf("I ___ cats.", "나는 고양이를 좋아해요.", "like");
      expect(touchesOf(cats, lexicon, COUNT_RULES)).toEqual([]);
      const spotsOf = (step: DidStep) => causesOf(step, lexicon, COUNT_RULES);
      const step = stepOf(1, cats, { kind: "talk", text: "이거 뭐예요?" });
      const asked = { ...step, event: readTalkAs(step.event, "question") };
      expect(spotsOf({ ...asked, help: "narrow" })).toEqual([]);
      expect(spotsOf(stepOf(1, cats, stuck, { help: "reread" }))).toEqual([]);
      const next = {
        ...asked,
        help: "narrow",
        deskAfter: deskOf("m2"),
      } as const;
      // 이 활동에서 막힌 아이에게 준 도움이라 새로 놓인 활동의 도움이 아니다
      expect(spotsOf(next)).toEqual([]);
      // 말에 든 오늘 글의 낱말은 지금처럼 그 문장에 남는다
      const bus = { ...asked, say: [{ ko: "bus 는 '버스'예요.", en: null }] };
      expect(spotsOf(bus).map((c) => c.sentence)).toEqual(["s5"]);
    });
  });

  it.skipIf(!existsSync(REAL_LESSON_8))(
    "실제 수업 기록(12-27 01:29)을 다시 넣으면 s7 을 묻는 t4 의 앞에는 도움이 없다",
    () => {
      const { steps } = JSON.parse(readFileSync(REAL_LESSON_8, "utf8")) as {
        steps: DidStep[];
      };
      const { items, unfinished } = recapOf(
        steps,
        deskOf("m1"),
        "tool",
        source,
      );
      expect(items.find((i) => i.deskId === "t4")?.priorHelp).toBe(false);
      expect(unfinished.map((u) => [u.deskId, u.state, u.isSwapped])).toEqual([
        ["t6", "kept", false],
        ["m18", "letGo", true],
      ]);
    },
  );

  describe("들려준 문장은 그 문장에만 남는다", () => {
    const leftBy = (more: Partial<DidStep>, rules?: typeof COUNT_RULES) => [
      ...new Set(
        causesOf(stepOf(1, m7, talk, more), lexicon, rules).map(
          (c) => c.sentence,
        ),
      ),
    ];
    it.each<[string, Partial<DidStep>, string[], string[]]>([
      ["글의 문장", heard(EARLY), ["s1"], ["s1", "s6"]],
      [
        "그 문장의 낱말을 함께 풀이함",
        {
          say: [
            { ko: "early 는 '일찍'이에요.", en: null },
            ...heard(EARLY).say,
          ],
        },
        ["s1", "s6"],
        ["s1", "s6"],
      ],
      [
        "한 줄 안에서 들려주고 그 낱말을 풀이함",
        {
          say: [{ ko: `${EARLY} early 는 '일찍'이에요.`, en: null }],
        },
        ["s1", "s6"],
        ["s1", "s6"],
      ],
      [
        "문장 부호로 끝나지 않는 말은 문장이 아니라 낱말로 봄",
        heard("at school", "학교에서"),
        ["s5", "s6"],
        ["s5", "s6"],
      ],
      [
        "다른 낱말도 풀이함",
        {
          say: [
            { ko: "arrive 는 '도착하다'예요.", en: null },
            ...heard(EARLY).say,
          ],
        },
        ["s1", "s6"],
        ["s1", "s6"],
      ],
      [
        "낱말만 풀이함",
        { say: [{ ko: "early 는 '일찍'이에요.", en: null }] },
        ["s1", "s6"],
        ["s1", "s6"],
      ],
      [
        "우리말 줄 안의 문장",
        { say: [{ ko: `${EARLY} 이 문장이에요.`, en: null }] },
        ["s1"],
        ["s1", "s6"],
      ],
      [
        "낱말 하나만 겹치는 새 문장",
        heard("I walk to school."),
        [],
        ["s5", "s6"],
      ],
      ["바꾸어 말한 새 문장", heard("He arrives late."), ["s6"], ["s6"]],
      [
        "거의 같은 새 문장",
        heard("He is at school early."),
        ["s1", "s6"],
        ["s1", "s5", "s6"],
      ],
      [
        "글의 문장에 이어 붙인 말",
        heard("He takes the bus to school and arrives early."),
        ["s1", "s5", "s6"],
        ["s1", "s5", "s6"],
      ],
    ])("%s", (_, more, live, past) => {
      expect(leftBy(more, COUNT_RULES).sort()).toEqual(live);
      expect(leftBy(more).sort()).toEqual(past);
    });

    it("책상에 놓은 예문과 짚은 예문도 그 문장에만 남는다", () => {
      const m10 = deskOf("m10");
      const point = { sentenceId: null, word: "bus" };
      expect(leftBy({ deskAfter: m10, point }, COUNT_RULES)).toEqual(["s5"]);
      expect(leftBy({ deskAfter: m10, point }).sort()).toEqual(["s5", "s6"]);
    });

    it("글과 관계없는 예문을 짚은 것은 어느 문장에도 남지 않는다", () => {
      const m17 = deskOf("m17");
      const put = { deskAfter: m17, point: { sentenceId: null, word: "runs" } };
      expect(leftBy(put, COUNT_RULES)).toEqual([]);
      expect(leftBy(put)).toHaveLength(7);
    });

    it("답을 정하지 않는 책상에서 문장을 들려주며 도운 것도, 뜻에 겹치는 말(일찍)로 다른 문장에 남지 않는다", () => {
      const helped = {
        ...heard(EARLY, "우리 형은 일찍 일어나요."),
        help: "reread",
      } as const;
      expect(leftBy(helped, COUNT_RULES)).toEqual(["s1"]);
      expect(leftBy(helped).sort()).toEqual(["s1", "s6"]);
    });

    const GETS = {
      ko: "형은 학교에 일찍 가요.",
      en: "He gets to school early.",
    };
    it.each([
      ["새 문장만", [GETS]],
      ["새 문장 다음에 글의 문장", [GETS, ...heard(EARLY).say]],
      ["글의 문장 다음에 새 문장", [...heard(EARLY).say, GETS]],
      [
        "낱말이 겹치는 새 문장 다음에 새 문장",
        [...heard("I eat early.").say, GETS],
      ],
    ])(
      "답 문장을 바꾸어 말해 준 것은 같은 차례의 앞줄과 상관없이 도움이다: %s",
      (_, say) => {
        const past = [stepOf(1, m7, talk, { say })];
        expect(lastItem(past, findOf("t1", "s6"), "s6")?.priorHelp).toBe(true);
      },
    );

    it.each<[string, DidStep["say"], string, string]>([
      [
        "m3",
        [
          ...heard("I drink juice.").say,
          { ko: "drink 는 '마시다'예요.", en: null },
        ],
        "우유",
        "aided",
      ],
      [
        "m2",
        [
          ...heard("I walk to school.").say,
          { ko: "school 은 '학교'예요.", en: null },
        ],
        "버스를 타고",
        "aided",
      ],
    ])(
      "영어 예문을 함께 들려주어도 낱말 뜻 도움은 남는다: %s",
      (id, say, answer, outcome) => {
        const past = [stepOf(1, m7, talk, { say })];
        expect(lastItem(past, deskOf(id), answer)).toMatchObject({
          outcome,
          priorHelp: true,
        });
      },
    );

    it("새 문장으로 묻는 활동(m8)에서 모른다고 한 것은 낱말이 겹치는 오늘 글의 문장에 남지 않는다", () => {
      const past = [stepOf(1, deskOf("m8"), stuck)];
      for (const id of ["s1", "s5", "s6", "s7"])
        expect(lastItem(past, findOf("t1", id), id)?.priorHelp, id).toBe(false);
    });

    it.each([
      [
        "choose",
        chooseOf("t1", "He arrives at school ___.", ["early", "late"], "early"),
        "early",
      ],
      [
        "build",
        buildOf("t1", "He arrives at school early."),
        "He arrives at school early.",
      ],
    ])(
      "만든 활동의 답은 그 문장 하나다. 낱말이 겹치는 다른 문장을 들려준 것은 세지 않는다: %s",
      (_, desk, answer) => {
        const past = [
          stepOf(1, m7, talk, heard("He takes the bus to school.")),
        ];
        expect(lastItem(past, desk, answer)?.priorHelp).toBe(false);
      },
    );

    it("놓은 활동의 할 일에 답이 적혀 있으면 도움이다", () => {
      const desk = (taskKo: string) =>
        madeOf("t1", {
          ...fakeStage("choose", {
            stemEn: "___ takes the bus to school.",
            stemKo: "골라요.",
            options: ["I", "He"],
            answer: "He",
          }),
          taskKo,
        } as Stage1);
      const priorOf = (on: Desk1) =>
        lastItem([stepOf(1, m7, talk, { deskAfter: on })], on, "He")?.priorHelp;
      expect(priorOf(desk("He 를 골라요."))).toBe(true);
      expect(priorOf(desk("알맞은 말을 골라요."))).toBe(false);
    });
  });

  describe("선생님에게 가는 사실", () => {
    const t3 = findOf("t3", "s7");
    const now = (desk: Desk1) => stepOf(3, desk, talk);
    const HEAD =
      "\n- 만든 활동의 도움: 지금 책상의 활동은 네가 만들었다. 이 활동의 답이 든 문장에는 ";
    it("무엇이 언제 있었는지를 적고, 없으면 없었다고 적는다", () => {
      const past = [
        stepOf(1, m7, talk, heard(CAT)),
        stepOf(2, m7, talk, { ...heard("I drink juice."), deskAfter: t3 }),
      ];
      expect(madeHelpTextOf(past, now(t3), source)).toBe(
        `${HEAD}앞에서 도움이 있었다. 차례 1: 네가 이 문장을 뜻과 함께 들려주었다.`,
      );
      expect(madeHelpTextOf(past.slice(1), now(t3), source)).toBe(
        `${HEAD}앞에서 앱이 센 도움은 없다. 앱이 세지 못한 도움이 있을 수 있어, 아이에게 혼자 했다고 말할 근거는 아니다.`,
      );
    });

    it("도움의 갈래마다 다르게 적고, 만든 활동의 답은 맞고 틀림을 말하지 않는다", () => {
      const past = [
        stepOf(1, t3, pick("s1"), {
          help: "reread",
          point: { sentenceId: "s7", word: null },
        }),
        stepOf(2, t3, stuck, {
          say: [{ ko: "침대가 나오는 문장이에요.", en: null }],
        }),
      ];
      const text = madeHelpTextOf(past, now(t3), source);
      expect(text).toBe(
        `${HEAD}앞에서 도움이 있었다. 차례 1: 아이가 네가 적은 정답과 다른 답을 냈다, 네가 도움(다시 읽어 주기)을 주었다, 네가 이 문장을 짚었다. 차례 2: 아이가 모르겠다고 했다, 네가 이 문장에 닿는 말을 했다.`,
      );
      expect(text).not.toMatch(/틀렸|맞혔|s7|sleeps/);
    });

    it("문장의 셈에 걸리지 않는 한 글자 낱말이 답이어도, 답이 말에 보였으면 끝 종이와 같이 도움이 있었다고 적는다", () => {
      const desk = chooseOf("t1", "___ drink juice.", ["I", "He"], "I");
      const past = [
        stepOf(1, m7, talk, {
          say: [{ ko: "I 는 '나'예요.", en: null }],
          deskAfter: desk,
        }),
      ];
      expect(madeHelpTextOf(past, stepOf(2, desk, talk), source)).toBe(
        `${HEAD}앞에서 도움이 있었다. 차례 1: 이 활동의 답이 네 말에 보였다.`,
      );
      expect(lastItem(past, desk, "I")).toMatchObject({
        priorHelp: true,
        answerShown: true,
      });
    });

    it("준비된 활동, 답 문장을 알 수 없는 활동, 이미 한 활동에는 적지 않는다", () => {
      const unknown = chooseOf("t1", null, ["나", "형"], "형");
      for (const desk of [deskOf("m4"), unknown, { ...t3, done: true }])
        expect(madeHelpTextOf([], now(desk), source)).toBe("");
    });

    it("안내문이 만든 활동의 도움을 어떻게 세는지 적는다", () => {
      const system = systemFor(source);
      expect(system).toContain("\n- 만든 활동의 도움: ");
      expect(system).toContain("낱말이 겹치는 다른 문장에는 남지 않는다");
      expect(system).toContain(
        "낱말의 뜻을 풀이한 것은 그 낱말이 든 문장 모두에 남는다",
      );
      // 두루 나오는 낱말은 세지 않는다. 글이 셈과 같다
      const line = system
        .split("\n")
        .find((l) => l.startsWith("- 들려준 문장: "));
      const [, common = ""] = /다만 ([^.]+)처럼/.exec(line ?? "") ?? [];
      const words = common.match(/[a-z]+/gi) ?? [];
      expect(words).toEqual(expect.arrayContaining(["he", "I", "the"]));
      for (const word of words)
        expect([...contentWords(word, lexicon)], word).toEqual([]);
    });
  });

  it.skipIf(!existsSync(REAL_LESSON))(
    "실제 수업 기록(12-26 22:09)을 다시 넣으면 들려준 문장을 찾은 t3 과, 낱말의 뜻을 알려 준 문장을 찾은 t5 는 참이다",
    () => {
      const { steps } = JSON.parse(readFileSync(REAL_LESSON, "utf8")) as {
        steps: DidStep[];
      };
      const recap = recapOf(steps, deskOf("m1"), "tool", source);
      expect(
        recap.items
          .filter((i) => i.kind !== "story" && i.kind !== "note")
          .map((i) => [i.deskId, i.outcome, i.priorHelp]),
      ).toEqual([
        ["m2", "unaided", false],
        ["m4", "wrong", true],
        ["t1", "dontKnow", true],
        ["m5", null, null],
        ["t2", null, null],
        ["m8", "aided", true],
        ["t3", null, true],
        ["t4", null, null],
        ["m7", null, null],
        ["t5", null, true],
      ]);
      expect(recap.totals).toEqual({
        unaided: 1,
        aided: 1,
        wrong: 1,
        dontKnow: 1,
      });
      const toldAt = (turn: number) =>
        madeHelpTextOf(
          steps.slice(0, turn - 1),
          steps[turn - 1] as DidStep,
          source,
        );
      expect(toldAt(13)).toContain(
        "앞에서 도움이 있었다. 차례 9: 네가 이 문장을 뜻과 함께 들려주었다.",
      );
      // 차례 1 에 early 의 뜻을 알려 주었다
      expect(toldAt(16)).toContain(
        "앞에서 도움이 있었다. 차례 1: 네가 이 문장에 닿는 말을 했다.",
      );
    },
  );

  it.skipIf(!existsSync(REAL_LESSON_1))(
    "실제 수업 기록(12-26 21:24)에서도 early 의 뜻을 알려 준 뒤 '일찍 도착하는' 문장을 찾은 t3 은 참이다",
    () => {
      const { steps } = JSON.parse(readFileSync(REAL_LESSON_1, "utf8")) as {
        steps: DidStep[];
      };
      const { items } = recapOf(steps, deskOf("m1"), "tool", source);
      expect(items.find((i) => i.deskId === "t3")).toMatchObject({
        outcome: null,
        priorHelp: true,
      });
    },
  );
});

describeBase("끝 종이의 물음은 어느 영어 문장인지 함께 적는다", () => {
  const made = (stage: object) =>
    madeOf("t1", { ...newChoose, ...stage } as Stage1);
  const itemOf = (desk: Desk1, answer: string) => {
    const given = input(desk, {
      kind: "answer",
      answer,
      text: answer,
      seconds: 1,
    });
    const { event, mark } = eventOfLive(desk, given);
    const now = nowStepOf({ turn: 1, input: given, desk, event, mark });
    const start = deskOf("m1");
    return {
      askKo: recapOf([now], start, "person", source).items[0]?.askKo,
      told: againTextOf([], now, start, source),
    };
  };
  const M8 =
    "이 문장에서 형은 무엇을 하나요? / My brother takes the bus early.";

  it("새 문장으로 묻는 준비된 활동: 선생님에게 알리는 글도 같다", () => {
    const { askKo, told } = itemOf(deskOf("m8"), "우유를 마셔요");
    expect(askKo).toBe(M8);
    expect(told).toContain(`"${M8}"`);
  });

  it("빈칸 문장은 빈칸 그대로 적어 답을 보이지 않는다", () => {
    expect(itemOf(made({}), "goes").askKo).toBe(
      "언니는 학교에 가요. / My sister ___ to school.",
    );
  });

  it("오늘 글로 묻는 활동과 이미 문장이 적힌 물음에는 더하지 않는다", () => {
    expect(itemOf(deskOf("m2"), "걸어서").askKo).toBe(
      "형은 학교에 어떻게 가나요?",
    );
    const stemEn = "I walk to school.";
    const choose = {
      stemEn,
      stemKo: `"${stemEn}"는 무슨 뜻인가요?`,
      options: ["걸어가요", "뛰어가요"],
      answer: "걸어가요",
    };
    expect(itemOf(made({ choose }), "걸어가요").askKo).toBe(choose.stemKo);
  });

  it("여러 문장인 새 글로 물으면 글의 제목을 적는다", () => {
    const story = {
      title: "Dogs",
      sentences: [
        { id: "s1", en: "Dogs run.", ko: "개들은 달려요." },
        { id: "s2", en: "Fish swim.", ko: "물고기는 헤엄쳐요." },
      ],
      glossary: [],
    };
    const choose = {
      stemEn: null,
      stemKo: "누가 달리나요?",
      options: ["개", "물고기"],
      answer: "개",
    };
    expect(itemOf(made({ story, choose }), "개").askKo).toBe(
      "누가 달리나요? / Dogs",
    );
  });
});

describeBase("말풍선은 다음 말이 올 때까지 남는다", () => {
  it("안내문이 그 사실을 적는다", () => {
    expect(systemFor(source)).toContain(
      "네 말은 네 다음 말이 올 때까지 말풍선에 남는다. 아이가 새로 놓인 활동을 하는 동안에도 보인다.",
    );
  });
});

describeBase("시제품의 준비된 활동", () => {
  it("지난 재료에서 쓰기 넷(m7 · m13 · m14 · m15)의 물음과 m10 · m17 의 글, 쓰이는 때(읽기 확인의 m2 · m3 · m4 와 더 풀기의 m8 · m9)만 다르고, 쪽지 m18 · m19 와 읽기 확인 물음 m20 ~ m25 가 맨 뒤에 붙는다", () => {
    const changed = MATERIALS.filter(
      (item, i) => JSON.stringify(item) !== JSON.stringify(PAST_MATERIALS[i]),
    );
    expect(MATERIALS).toHaveLength(PAST_MATERIALS.length + 8);
    expect(changed.map(({ id }) => id)).toEqual([
      "m2",
      "m3",
      "m4",
      "m7",
      "m8",
      "m9",
      "m10",
      "m13",
      "m14",
      "m15",
      "m17",
      "m18",
      "m19",
      "m20",
      "m21",
      "m22",
      "m23",
      "m24",
      "m25",
    ]);
    // 쓰이는 때만 더한 다섯은 활동의 내용이 지난 재료 그대로다
    for (const id of ["m2", "m3", "m4", "m8", "m9"])
      expect({
        ...MATERIALS.find((m) => m.id === id),
        whenKo: undefined,
      }).toEqual(PAST_MATERIALS.find((m) => m.id === id));
    const [m10, m14, m15, m17] = ["m10", "m14", "m15", "m17"].map((id) =>
      changed.find((m) => m.id === id),
    );
    expect(m15?.whenKo).toContain("m4 에서 이 문장을 찾은 뒤");
    expect(m15?.whenKo).toMatch(
      /알려 준다\. 이 물음의 답은 이 문장의 뜻이므로, 네 말에 그 뜻이 없는 차례에 놓는다\.$/,
    );
    // 규칙의 한쪽만 말하지 않고 예문을 설명한다
    expect(m17?.stage.kind === "note" && m17.stage.note?.linesKo).toEqual([
      "엄마와 개는 나도 너도 아닌 다른 한 사람, 한 마리예요. 그래서 sings, runs 처럼 s 가 붙어요.",
    ]);
    expect(m10?.stage.kind === "note" && m10.stage.note).toEqual({
      linesKo: [
        "He 는 앞에서 말한 남자 한 사람을 다시 가리키는 말이에요. 이 글에서는 형이에요.",
        "takes the bus 는 '버스를 탄다'예요.",
      ],
      examples: [
        {
          en: "He takes the bus to school.",
          ko: "형은 버스를 타고 학교에 가요.",
        },
      ],
    });
    // 읽기 수업이라 쓰기는 모두 우리말로 답하는 물음이다(13절 C324)
    expect(
      MATERIALS.flatMap(({ id, stage }) =>
        stage.kind === "write" ? [[id, stage.write.promptKo]] : [],
      ),
    ).toEqual([
      ["m7", "형의 아침은 어떤 이야기였어요? 우리말로 한두 마디 적어 줘요."],
      ["m13", "형이 아침에 한 일 하나는 무엇이에요? 우리말로 적어 줘요."],
      ["m14", "오늘 글에서 누가 무엇을 했어요? 하나만 우리말로 적어 줘요."],
      [
        "m15",
        "'He takes the bus to school.'은 어떤 이야기예요? 우리말로 적어 줘요.",
      ],
    ]);
    // 낱말만 쓴 아이에게 문장으로 다시 쓰게 하는 길이 아니다
    expect(m14?.whenKo).toBe(
      "m7 이나 m15 에 아이가 낱말만 적어 누구의 무슨 일인지 알 수 없었고, 고르기나 찾기로는 알아볼 수 없을 때에만 쓴다. 아이에게 문장으로 다시 써 보라는 뜻이 아니다.",
    );
  });

  it("쪽지 m18 은 오늘 글의 두 문장만 견주고, 예문도 그 두 문장이다", () => {
    const m18 = MATERIALS.find((m) => m.id === "m18");
    expect(m18).toMatchObject({
      category: "grammar",
      whenKo:
        "아이가 낱말 꼴의 까닭을 물었고, 말로 답하는 것보다 두 문장을 견주어 보이는 편이 낫겠을 때. 오늘 글의 두 문장만 견준다",
    });
    const own = m18?.stage.kind === "note" ? m18.stage.note : null;
    expect(own?.linesKo).toEqual([
      "내가 마실 때는 drink 그대로예요.",
      "형은 나도 너도 아닌 다른 한 사람이라, 형이 마실 때는 s 가 붙어서 drinks 예요.",
    ]);
    const ofStory = ["s2", "s3"].map((id) => {
      const { en, ko } = STORY.sentences.find((s) => s.id === id) as Said;
      return { en, ko };
    });
    expect(own?.examples).toEqual(ofStory);
    // 올리면 예문의 두 문장에만 도움이 남는다
    const desk = deskOf("m7");
    const talk = input(desk, { kind: "talk", text: "네" });
    const now = { turn: 1, input: talk, desk, ...eventOfLive(desk, talk) };
    const put = { ...nowStepOf(now), deskAfter: deskOf("m18") };
    const { lexicon } = source;
    expect(
      causesOf(put, lexicon, COUNT_RULES).map((c) => [c.kind, c.sentence]),
    ).toEqual([
      ["shown", "s2"],
      ["shown", "s3"],
    ]);
  });

  it("쪽지 m19 는 다른 때를 모으고 예문이 없다. 놓아도 화면과 끝 종이와 셈이 깨지지 않는다", () => {
    expect(MATERIALS.find((m) => m.id === "m19")).toMatchObject({
      nameKo: "다른 때도 보는 종이",
      category: "grammar",
      whenKo:
        "아이가 다른 때(you, we, they, he, she 같은 것)를 물었을 때, 또는 아이가 스스로 말한 규칙에 다른 때가 빠져 있을 때. 그대로인 때와 s 가 붙는 때가 모두 적혀 있다",
      stage: {
        kind: "note",
        taskKo: null,
        note: {
          linesKo: [
            "나(I), 너(you), 여럿(we, they)이 마실 때는 drink 그대로예요.",
            "나와 너 말고 다른 한 사람(he, she, my brother)이나 동물 한 마리(my dog)가 마실 때는 s 가 붙어서 drinks 예요.",
          ],
          examples: [],
        },
      },
    });
    const [m2, m18, m19] = ["m2", "m18", "m19"].map(deskOf) as [
      Desk1,
      Desk1,
      Desk1,
    ];
    const put = (
      turn: number,
      desk: Desk1,
      act: Bare<LiveAct>,
      deskAfter: Desk1,
    ): DidStep => {
      const given = input(desk, act);
      const { event, mark } = eventOfLive(desk, given);
      const now = nowStepOf({ turn, input: given, desk, event, mark });
      return { ...now, help: "none", deskAfter };
    };
    // 준비된 쪽지라 m18 처럼 덮인 활동만 지켜지고, 쪽지는 누르기 전에 바뀐 종이로만 남는다
    const ask = { kind: "talk", text: "we 는요?" } as const;
    const steps = [put(1, m2, ask, m18), put(2, m18, ask, m19)];
    expect(keepOf(steps).waiting.map((k) => k.desk.id)).toEqual(["m2"]);
    const stuck = put(3, m19, { kind: "stuck" }, m19);
    const { items, unfinished } = recapOf(
      [...steps, stuck],
      m2,
      "person",
      source,
    );
    expect(items.at(-1)?.askKo).toBe(
      "나(I), 너(you), 여럿(we, they)이 마실 때는 drink 그대로예요. 나와 너 말고 다른 한 사람(he, she, my brother)이나 동물 한 마리(my dog)가 마실 때는 s 가 붙어서 drinks 예요.",
    );
    expect(unfinished.map((u) => [u.deskId, u.state, u.isSwapped])).toEqual([
      ["m2", "kept", false],
      ["m18", "letGo", true],
    ]);
    // '다 봤어요'도 다른 쪽지처럼 받는다
    expect(
      eventIn("m19", { kind: "seen", words: [], seconds: 1 }).event.did,
    ).toBe(true);
    // drink 의 두 꼴을 적었으므로 m18 과 같은 두 문장에 도움이 남는다
    const { lexicon } = source;
    const shownIn = (step: DidStep) =>
      causesOf(step, lexicon, COUNT_RULES)
        .filter((c) => c.kind === "shown")
        .map((c) => c.sentence);
    expect(shownIn(steps[1] as DidStep)).toEqual(["s2", "s3"]);
    // 쪽지 위에서 '모르겠어요'를 눌러도 도움은 그 두 문장에만 남는다(쪽지의 괄호에 적힌 I · he · my 가 든 문장 모두로 번지지 않는다)
    const stuckOn = causesOf(stuck, lexicon, COUNT_RULES).map(
      (c) => c.sentence,
    );
    expect([...new Set(stuckOn)].sort()).toEqual(["s2", "s3"]);
    // 쪽지에서 he 일 때를 물어 m19 가 올라왔으면, 물음은 he 가 든 문장이 아니라 그 쪽지의 문장에 닿는다(버스 문제가 도움 뒤가 되지 않게)
    const heTalk = put(
      2,
      m18,
      { kind: "talk", text: "he 일 때도 s 가 붙어요?" },
      m19,
    );
    const heAsk = { ...heTalk, event: readTalkAs(heTalk.event, "question") };
    const askedIn = causesOf(heAsk, lexicon, COUNT_RULES)
      .filter((c) => c.kind === "asked")
      .map((c) => c.sentence);
    expect(askedIn).toEqual(["s2", "s3"]);
  });

  it("m15 의 물음은 놓인 때에 기대지 않고, 바뀌었다가 다시 놓여도 어디에서나 같은 글이다", () => {
    const ASK =
      "'He takes the bus to school.'은 어떤 이야기예요? 우리말로 적어 줘요.";
    const [m15, m18] = [deskOf("m15"), deskOf("m18")];
    const stepOf = (
      turn: number,
      desk: Desk1,
      act: Bare<LiveAct>,
      deskAfter: Desk1,
    ): DidStep => {
      const given = input(desk, act);
      const { event, mark } = eventOfLive(desk, given);
      const now = nowStepOf({ turn, input: given, desk, event, mark });
      return { ...now, help: "none", deskAfter };
    };
    const why = stepOf(1, m15, { kind: "talk", text: "왜 s 가 붙어요?" }, m18);
    expect(m15.stage).toMatchObject({ write: { promptKo: ASK } });
    const seen: Bare<LiveAct> = { kind: "seen", words: [], seconds: 1 };
    const back = stepOf(2, m18, seen, m15);
    // 모르겠다고 한 쓰기 종이는 물음으로 부른다
    const stuck = stepOf(1, m15, { kind: "stuck" }, m18);
    expect(keepTextOf([stuck], back)).toContain(`m15(write, 물음 "${ASK}")`);
    const wrote = { kind: "write", text: "버스 타요", seconds: 1 } as const;
    const did = stepOf(3, back.deskAfter, wrote, m18);
    const { items } = recapOf([why, back, did], m15, "person", source);
    expect(items.at(-1)).toMatchObject({ deskId: "m15", askKo: ASK });
  });

  it("소리 내어 답하라는 물음이 없다(시제품에는 마이크가 없다)", () => {
    const asks = MATERIALS.flatMap(({ stage }) =>
      stage.kind === "write" ? [stage.write.promptKo] : [],
    );
    expect(asks.length).toBeGreaterThan(0);
    for (const ask of asks) expect(ask).not.toMatch(/말해|들려/);
  });
});

describeBase("책상이 놓인 차례", () => {
  const stepOf = (
    turn: number,
    desk: Desk1,
    act: Bare<LiveAct>,
    deskAfter: Desk1,
  ) => ({
    turn,
    desk,
    event: eventOfLive(desk, input(desk, act)).event,
    deskAfter,
  });
  const pick = (answer: string) =>
    ({ kind: "answer", answer, text: answer, seconds: 1 }) as const;
  const did = (desk: Desk1): Desk1 => ({ ...desk, done: true });

  it("다른 활동이 놓이거나, 한 활동이 안 한 것으로 돌아오면 그 응답의 차례가 된다", () => {
    const m1 = deskOf("m1");
    const m2 = deskOf("m2");
    const steps = [
      stepOf(1, m1, { kind: "seen", words: [], seconds: 1 }, m2),
      stepOf(2, m2, pick("걸어서"), did(m2)),
      stepOf(3, did(m2), { kind: "talk", text: "왜요?" }, did(m2)),
      // 선생님이 같은 활동을 새로 놓았다
      stepOf(4, did(m2), pick("걸어서"), m2),
      stepOf(5, m2, pick("버스를 타고"), did(m2)),
    ];
    expect(steps.map((_, i) => deskPutAtOf(steps.slice(0, i)))).toEqual([
      0, 1, 1, 1, 4,
    ]);
    expect(deskPutAtOf(steps)).toBe(4);
  });
});
