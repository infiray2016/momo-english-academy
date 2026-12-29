// 쓰기 4~5 문장 틀 수업의 여섯 자리(정본 02-2 '4~12단계' 표 4~5 쓰기 행 · 쓰기 4단계 행, 13절 C270 · C184). 수업은 정규 시드 쓰기 4단계 단원 1
// 첫 수업을 그대로 읽는다. 차례(짝 하나 → 내 문장 듣고 따라 말하기) · 시도 꼴 · 낼 짝 문장 · 되짚기 · 지표 · 고칠 곳 '왜' · 화면 조각을 본다.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("client-only", () => ({}));
vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));
vi.mock("@/server/actions/session", () => ({}));
vi.mock("@/server/actions/teacher", () => ({}));
vi.mock("@/server/actions/conversation", () => ({}));
vi.mock("@/server/actions/writing", () => ({}));
vi.mock("@/server/actions/speaking", () => ({}));

import { CHIP_NAME } from "@/components/session/teach/chips";
import { GuidedWritingActivity } from "@/components/session/writing-guided";
import { LessonFileSchema, type LessonOf } from "@/core/seed/schema/lesson";
import {
  type AttemptInput,
  inputFitsActivity,
  lemmaLookup,
  parseAttemptInput,
  resumePointOf,
  serverActionOnly,
  soloOutcomeOf,
} from "@/core/session/attempt";
import { activitiesOf } from "@/core/session/preview";
import { activityGroupsOf } from "@/core/session/progress";
import { recapItemsOf, recapLineOf } from "@/core/session/recap";
import {
  spareOutcomeOf,
  togetherOutcomeOf,
} from "@/core/session/spare-outcome";
import { sparesFromFinals } from "@/core/session/spares";
import {
  progressHiddenOf,
  spareChoiceOnDevice,
  teachSlotAt,
} from "@/core/session/teach-frame";
import { chipLightOf, chipSegmentsOf } from "@/core/session/teach-line";
import { teachMetricsOf } from "@/core/session/teach-metrics";
import { boxedCheckOf } from "@/core/writing/boxed";
import {
  afterGuidedCheck,
  applyFix,
  type BoxedFrame,
  fixWithWhy,
  guidedSpareItemsOf,
} from "@/core/writing/guided";

const read = (path: string): unknown =>
  JSON.parse(readFileSync(join(process.cwd(), "seed", path), "utf8"));
const settingOf = (key: string): number => {
  const { settings } = read("settings.json") as {
    settings: { key: string; value: unknown }[];
  };
  const value = settings.find((row) => row.key === key)?.value;
  if (typeof value !== "number") throw new Error(`${key} 없음`);
  return value;
};
const CAP = settingOf("lesson.spares_per_session.writing");
const RECAP = {
  minEvidence: settingOf("lesson.recap_min_evidence"),
  canRatio: settingOf("lesson.recap_can_ratio"),
};

const lesson = LessonFileSchema.parse(read("lessons/writing/4/1.json"))
  .lessons[0] as LessonOf["writing"];
const { teach, content } = lesson;
if (!teach || content.shape !== "guided") throw new Error("4단계 수업 꼴");
const { sentences } = content;
const base = { area: "writing", level: 4, content } as const;
const activities = activitiesOf({ ...base, teach });
const noOf = (kind: string) => {
  const index = activities.findIndex((a) => a.kind === kind);
  if (index < 0) throw new Error(`${kind} 없음`);
  return index + 1;
};
const ctx = {
  level: 4,
  answerMatchPass: 0.8,
  homophones: [],
  unitWords: lesson.unitWords,
  lemmaOf: lemmaLookup([]),
  appJudgedQuestions: false,
  repeatGoodRate: 0.8,
  meaningWords: [],
};
const input = (raw: Record<string, unknown>): AttemptInput => {
  const parsed = parseAttemptInput({ v: 2, step: "final", ...raw });
  if (!parsed) throw new Error("시도 꼴");
  return parsed;
};
const solo = (correct?: boolean[]) =>
  input({
    kind: "writing-guided",
    sentences: sentences.map((s) => s.model),
    ...(correct ? { correct } : {}),
  });
const spare = (items: number[], correct?: boolean[]) =>
  input({
    kind: "writing-guided",
    slot: "spare",
    items,
    sentences: items.map((i) => sentences[i]?.spare?.model ?? ""),
    ...(correct ? { correct } : {}),
  });
const finalsOf = (first: AttemptInput, pair?: AttemptInput) =>
  new Map([
    [noOf("writing-guided"), first] as const,
    ...(pair ? [[noOf("spare"), pair] as const] : []),
  ]);
const choose = (first: AttemptInput, cap = CAP) =>
  sparesFromFinals({ activities, lesson, finals: finalsOf(first), ctx, cap });

describe("문장 틀 수업의 차례(정본 쓰기 4단계 행)", () => {
  it("오늘 배울 것 → 새 단어 → 본보기 → 같이 해 보기 → 과제 → 문장 틀 → 짝 하나 → 내 문장 따라 말하기다", () => {
    expect(activities.map((a) => a.kind)).toEqual([
      "today",
      "preview",
      ...teach.models.map(() => "model"),
      ...teach.together.map(() => "together"),
      "writing-task",
      "writing-guided",
      "spare",
      "writing-own-repeat",
    ]);
    expect(activities[noOf("spare") - 1]).toEqual({
      kind: "spare",
      base: "writing-guided",
      index: 0,
    });
  });

  it("teach 가 없는 문장 틀 수업의 차례와, 짝이 빠진 문장이 있는 수업의 짝 없음은 지금 그대로다", () => {
    expect(activitiesOf(base).map((a) => a.kind)).toEqual([
      "preview",
      "writing-task",
      "writing-guided",
      "writing-own-repeat",
    ]);
    const { spare: _spare, ...noSpare } = sentences[0] as (typeof sentences)[0];
    const partial = {
      ...content,
      sentences: [noSpare, ...sentences.slice(1)],
    };
    expect(
      activitiesOf({ ...base, content: partial, teach }).some(
        (a) => a.kind === "spare",
      ),
    ).toBe(false);
  });

  it("위 띠 · 진행 막대: 과제와 틀은 혼자 해 보기, 짝은 스스로 해 보기, 내 문장 따라 말하기는 그 뒤 따로다", () => {
    expect(teachSlotAt(activities, noOf("writing-guided"))).toBe("solo");
    expect(teachSlotAt(activities, noOf("spare"))).toBe("spare");
    expect(teachSlotAt(activities, noOf("writing-own-repeat"))).toBeUndefined();
    expect(
      activityGroupsOf(activities, 1, new Set()).map((g) => g.name),
    ).toEqual([
      "오늘 배울 것",
      "살펴보기",
      "같이 해 보기",
      "혼자 해 보기",
      "스스로 해 보기",
      "따라 말하기",
    ]);
    // 다 맞혀 짝을 내지 않으면 문장 틀을 끝낸 때부터 막대에서 뺀다
    const done = new Set(
      Array.from({ length: noOf("writing-guided") }, (_, i) => i + 1),
    );
    expect([...progressHiddenOf(activities, done, [noOf("spare")])]).toEqual([
      noOf("spare"),
    ]);
  });
});

describe("am · is · are 칩(role be)", () => {
  it("본보기와 되짚기 문장은 누가 · 이에요 · 무엇 칩이 차례로 붙고, 1~3단계의 is 칩은 쓰지 않는다", () => {
    const lines = [
      ...teach.models.map((m) => ({ en: m.en, chips: m.chips })),
      { en: teach.recap.frameEn, chips: teach.recap.chips },
    ];
    for (const { en, chips } of lines) {
      expect(chips.map((c) => c.role)).toEqual(["who", "be", "what"]);
      expect(chips[1]?.text).toMatch(/^(am|is|are)$/);
      // 문장 안에서 차례로 찾아진다(칩 줄을 따로 그리지 않음)
      expect(
        chipSegmentsOf(en, chips)?.filter((s) => s.chip !== undefined),
      ).toHaveLength(chips.length);
    }
  });

  it("본보기의 선생님 줄은 칩 이름 '누가' · '이에요'를 차례로 불러 말에 맞춰 켜진다", () => {
    for (const { chips, lineKo } of lesson.teach?.models ?? []) {
      const [who, be] = chipLightOf(
        chips,
        lineKo,
        (role) => CHIP_NAME[role as keyof typeof CHIP_NAME],
      );
      expect(who).toBeLessThan(be ?? 0);
      expect(be).toBeLessThan(1);
    }
  });
});

describe("문장 틀 시도 꼴과 짝 고르기", () => {
  it("짝 시도는 혼자와 같은 꼴에 slot · 문장 번호를 달고, 서버 액션만 저장한다", () => {
    const spareActivity = activities[noOf("spare") - 1];
    const guided = activities[noOf("writing-guided") - 1];
    if (!spareActivity || !guided) throw new Error("활동 없음");
    expect(inputFitsActivity(spareActivity, spare([0], [true]))).toBe(true);
    expect(inputFitsActivity(guided, spare([0], [true]))).toBe(false);
    expect(inputFitsActivity(spareActivity, solo([true, true, true]))).toBe(
      false,
    );
    expect(serverActionOnly(spare([0], [true]))).toBe(true);
    // 판 1 시도에는 새 칸이 없다
    expect(
      parseAttemptInput({
        v: 1,
        kind: "writing-guided",
        step: "final",
        sentences: ["I am a singer."],
        correct: [true],
      }),
    ).toBeUndefined();
  });

  it("혼자 결과: 모두 맞으면 맞음, 하나라도 틀리면 틀림, 확인이 없으면(AI 실패) U 다", () => {
    const guided = activities[noOf("writing-guided") - 1];
    if (!guided) throw new Error("활동 없음");
    const of = (correct?: boolean[]) =>
      soloOutcomeOf(guided, lesson, solo(correct), ctx);
    expect(of([true, true, true])).toBe("correct");
    expect(of([true, false, true])).toBe("wrong");
    expect(of()).toBe("unscored");
  });

  it("틀린 문장이 있을 때만 짝을 내고, 짝 문장은 틀린 차례대로 상한까지다", () => {
    const no = noOf("spare");
    expect(choose(solo([true, false, true]))).toEqual({ show: [no], skip: [] });
    expect(choose(solo([true, true, true]))).toEqual({ show: [], skip: [no] });
    expect(choose(solo())).toEqual({ show: [], skip: [no] });
    expect(guidedSpareItemsOf([true, false, false], CAP)).toEqual([1, 2]);
    expect(guidedSpareItemsOf([false, false, false], 1)).toEqual([0]);
    expect(guidedSpareItemsOf([true, true, true], CAP)).toEqual([]);
    // 기기도 같은 함수: 이 화면에서 받은 확인 결과로 바로 고른다
    expect(
      spareChoiceOnDevice({
        activities,
        lesson,
        server: { show: [], skip: [no], cap: CAP, outcomes: [] },
        attempts: [
          {
            activityNo: noOf("writing-guided"),
            input: solo([false, true, true]),
          },
        ],
        ctx,
      }).show,
    ).toEqual([no]);
  });

  it("짝 결과와 같이 해 보기(한 칸 고르기) 채점", () => {
    const pair = activities[noOf("spare") - 1];
    const together = activities[noOf("together") - 1];
    const t = teach.together[0];
    if (
      pair?.kind !== "spare" ||
      together?.kind !== "together" ||
      t?.type !== "fill-blank"
    )
      throw new Error("활동 꼴");
    expect(spareOutcomeOf(pair, lesson, spare([1], [true]), ctx)).toBe(
      "correct",
    );
    expect(
      spareOutcomeOf(pair, lesson, spare([1, 2], [true, false]), ctx),
    ).toBe("wrong");
    expect(spareOutcomeOf(pair, lesson, spare([1]), ctx)).toBe("unscored");
    const pick = (choice: number) =>
      togetherOutcomeOf(
        together,
        lesson,
        input({ kind: "together", index: 0, tries: [{ choice }] }),
        ctx,
      );
    expect(pick(t.answerNo)).toBe("correct");
    expect(pick(t.answerNo === 1 ? 2 : 1)).toBe("wrong");
  });
});

describe("되짚기 · 지표는 문장마다 하나로 센다", () => {
  const recap = (first: AttemptInput, pair?: AttemptInput) => ({
    lesson,
    activities,
    finals: finalsOf(first, pair),
    ctx,
  });
  it("첫 확인에 맞은 문장과 짝에서 맞은 문장이 독립 해냄, 짝도 틀리면 해내지 못함, 확인이 없으면 U 다", () => {
    const outcomes = (first: AttemptInput, pair?: AttemptInput) =>
      recapItemsOf(recap(first, pair)).map((i) => i.outcome);
    expect(outcomes(solo([true, false, true]), spare([1], [true]))).toEqual([
      "independent",
      "independent",
      "independent",
    ]);
    expect(outcomes(solo([true, false, false]), spare([1], [false]))).toEqual([
      "independent",
      "not_done",
      "not_done",
    ]);
    expect(outcomes(solo())).toEqual(["unscored", "unscored", "unscored"]);
  });

  it("세 문장을 해내면 closeKo, 확인이 없으면 closeKoPracticed 다", () => {
    expect(
      recapLineOf({ ...recap(solo([true, true, true])), settings: RECAP })
        ?.line,
    ).toBe("closeKo");
    expect(recapLineOf({ ...recap(solo()), settings: RECAP })?.line).toBe(
      "closeKoPracticed",
    );
  });

  it("지표: 혼자 첫 시도 · 스스로 해냄도 문장 수로 센다", () => {
    const at = new Date(0);
    const metrics = teachMetricsOf([
      {
        profileNo: 1,
        lessonRef: {
          id: "l",
          area: "writing",
          level: 4,
          unit: 1,
          lessonNo: 1,
        },
        lesson,
        activities,
        startedAt: at,
        attempts: [
          {
            activityNo: noOf("writing-guided"),
            input: solo([true, false, false]),
            attemptedAt: at,
          },
          {
            activityNo: noOf("spare"),
            input: spare([1, 2], [true, false]),
            attemptedAt: at,
          },
        ],
        ctx,
      },
    ]);
    expect(metrics.soloFirst).toMatchObject({ hits: 1, total: 3 });
    expect(metrics.selfDone).toMatchObject({ hits: 1, total: 2, missing: 0 });
    expect(
      metrics.items
        .filter((i) => i.slot === "spare")
        .map((i) => [i.kind, i.index, i.first.hits]),
    ).toEqual([
      ["writing-guided", 1, 1],
      ["writing-guided", 2, 0],
    ]);
  });
});

describe("확인 뒤의 흐름(서버 · 세션 틀과 같은 순수 함수를 차례로 부른다)", () => {
  const soloNo = noOf("writing-guided");
  const pairNo = noOf("spare");
  const ownNo = noOf("writing-own-repeat");
  const RIGHT = sentences.map((s) => s.model);
  /** 넣은 문장 → 앱 판정(AI 없이) → 고칠 곳을 바르게 고름 → 확인 뒤 차례. */
  const walk = (submitted: string[], { fixed = true } = {}) => {
    const out = boxedCheckOf(sentences as BoxedFrame[], submitted);
    const [fix] = out.fixes;
    const now = submitted.map((s, i) =>
      fixed && fix?.sentenceIndex === i
        ? applyFix(s, fix.original, fix.corrected)
        : s,
    );
    const { spoken, silent } = afterGuidedCheck({
      activities,
      submitted,
      now,
      correct: out.correct,
      frames: sentences,
    });
    const finals = new Set([
      ...Array.from({ length: soloNo }, (_, i) => i + 1),
      ...silent,
    ]);
    const { skip } = spareChoiceOnDevice({
      activities,
      lesson,
      server: { show: [], skip: [pairNo], cap: CAP, outcomes: [] },
      attempts: [{ activityNo: soloNo, input: solo(out.correct) }],
      ctx,
    });
    const steps: number[] = [];
    for (;;) {
      const point = resumePointOf(activities, finals, skip);
      if ("done" in point)
        return { correct: out.correct, fix: fix?.corrected, steps, spoken };
      steps.push(point.next);
      finals.add(point.next);
    }
  };
  const put = (changes: Record<number, string>) =>
    RIGHT.map((s, i) => changes[i] ?? s);

  it("모두 맞음: 고칠 곳 · 짝 없이 세 문장을 따라 말하고 끝난다", () => {
    expect(walk(RIGHT)).toEqual({
      correct: [true, true, true],
      fix: undefined,
      steps: [ownNo],
      spoken: RIGHT,
    });
  });

  it("한 칸 틀림: 그 칸을 고치고 짝 → 세 문장 따라 말하기", () => {
    expect(walk(put({ 1: "My friend am a good artist." }))).toEqual({
      correct: [true, false, true],
      fix: "is",
      steps: [pairNo, ownNo],
      spoken: RIGHT,
    });
  });

  it("한 문장의 두 칸 틀림: 두 칸을 한 번에 고쳐 바른 문장만 따라 말한다", () => {
    expect(walk(put({ 2: "My is mom a good driver." }))).toEqual({
      correct: [true, true, false],
      fix: "mom is",
      steps: [pairNo, ownNo],
      spoken: RIGHT,
    });
  });

  it("셋 다 틀림: 고칠 곳은 한 문장, 고치지 않은 두 문장은 따라 말하지 않는다", () => {
    expect(
      walk([
        "I is a good singer.",
        "My friend am a good artist.",
        "My mom am a good driver.",
      ]),
    ).toEqual({
      correct: [false, false, false],
      fix: "am",
      steps: [pairNo, ownNo],
      spoken: [RIGHT[0]],
    });
  });

  it("고치지 않고 다시 연 때: 들려줄 바른 문장이 없으면 따라 말하기도 함께 끝난다", () => {
    expect(
      walk(
        [
          "I is a good singer.",
          "My friend am a good artist.",
          "My mom am a good driver.",
        ],
        { fixed: false },
      ),
    ).toMatchObject({ steps: [pairNo], spoken: [] });
  });
});

describe("고칠 곳의 '왜'(정본 4~5 쓰기 행)", () => {
  const fix = {
    sentenceIndex: 1,
    original: "am",
    corrected: "is",
    distractors: ["am"],
    reason: "",
  };
  it("확인의 이유가 비면 그 문장의 시드 '왜'를 쓰고, 시드 '왜'도 없으면 고칠 곳을 보이지 않는다", () => {
    const whys = sentences.map((s) => s.whyKo);
    expect(fixWithWhy(fix, whys)?.reason).toBe(whys[1]);
    expect(fixWithWhy({ ...fix, reason: "이유예요." }, whys)?.reason).toBe(
      "이유예요.",
    );
    expect(fixWithWhy(fix, [])).toBeUndefined();
  });
});

describe("짝 화면 조각", () => {
  it("짝은 과제 글 없이 고른 짝 틀과 단어 상자만 보인다", () => {
    const items = [1];
    const out = renderToStaticMarkup(
      createElement(GuidedWritingActivity, {
        example: content.example,
        sentences: items.map((i) => {
          const s = sentences[i]?.spare;
          if (!s) throw new Error("짝 없음");
          return s;
        }),
        input: "word-box",
        waitHintSeconds: [1, 2] as const,
        onChange: () => {},
        check: async () => ({ ok: false as const, reason: "skipped" as const }),
        onResting: () => {},
        onLeave: () => {},
        onDone: () => {},
      }),
    );
    expect(out).not.toContain(content.task);
    expect(out.match(/data-guided-sentence=/g)).toHaveLength(1);
    expect(out).toContain("My teacher");
    for (const word of sentences[1]?.spare?.wordBox ?? [])
      expect(out).toContain(`data-word-chip="${word}"`);
  });
});
