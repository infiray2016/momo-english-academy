// 아이 화면의 'AI 쉬는 중' 표지(정본 4절 홈 · 수업 목록 'AI 쉬는 중' 행 · AC-8b · AC-8h, 부모 화면 1차 묶음 가). 조각은 renderToStaticMarkup 으로
// 그려 본다(효과는 돌지 않아 마이크가 있어야 하는 말하기 · 회화 홈 카드는 판정 전 꼴이다 — 누르는 길은 e2e).
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { type ComponentProps, createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { LessonBoard } from "@/app/(child)/[area]/lessons/lesson-board";
import { restMarkOf } from "@/app/(child)/[area]/lessons/lesson-card";
import { HomeCards, startHereAreaOf } from "@/app/(child)/home-cards";
import { TeacherProvider } from "@/components/teacher/teacher-provider";
import type { LevelSpec } from "@/core/seed/schema/reference";
import { AREAS } from "@/core/seed/structure";
import { aiNeededLesson } from "@/core/session/attempt";
import type { TeacherView } from "@/core/teacher/roster";
import { areaNeedsAi, type HomeCard } from "@/server/home";
import type { LessonListView } from "@/server/lesson-list";
import { TEST_SETTINGS } from "../fixtures/settings";

vi.mock("client-only", () => ({}));
vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));
vi.mock("@/server/actions/session", () => ({}));

const card = (over: Partial<HomeCard> = {}): HomeCard => ({
  area: "reading",
  gate: null,
  level: 6,
  unit: 2,
  thisWeek: 2,
  today: { done: false, newLessonDone: false },
  firstLesson: false,
  ...over,
});
const MINA: TeacherView = {
  key: "mina",
  nameKo: "미나",
  introKo: "",
  traitsKo: [],
  greetingEn: "",
  color: { room: "#dfeee0", accent: "#2f6f3a" },
  modelPath: "/teachers/mina.vrm",
  portraitPath: "/teachers/mina.webp",
  voice: { pitch: 1, prefer: [] },
};
const homeHtml = (cards: HomeCard[], teacher: TeacherView | null = null) =>
  renderToStaticMarkup(
    createElement(
      TeacherProvider,
      { value: teacher } as ComponentProps<typeof TeacherProvider>,
      createElement(HomeCards, { cards, teacher }),
    ),
  );

describe("홈 카드", () => {
  it("AC-8b AI 가 필요한 활동만 있는 영역 · 단계만 쉰다: 회화 모두, 쓰기 5단계부터, 말하기 9단계부터", () => {
    const from = (area: (typeof AREAS)[number]) =>
      Array.from({ length: 12 }, (_, i) => i + 1).find((level) =>
        areaNeedsAi(area, level),
      );
    expect(AREAS.map((area) => [area, from(area)])).toEqual([
      ["reading", undefined],
      ["writing", 5],
      ["speaking", 9],
      ["talk", 1],
    ]);
  });

  // 홈은 단계 숫자로, 수업을 여는 관문은 수업 내용 꼴로 가른다. 단계를 옮기면(C273 처럼) 둘이 함께 바뀌어야 한다
  const SEED = join(process.cwd(), "seed");
  const readSeed = (...path: string[]) =>
    JSON.parse(readFileSync(join(SEED, ...path), "utf8"));

  it("AC-8b 시드 수업 전부에서 홈의 단계 판정과 수업 판정(aiNeededLesson)이 같다", () => {
    let checked = 0;
    for (const area of ["reading", "writing", "speaking"] as const)
      for (const level of readdirSync(join(SEED, "lessons", area)))
        for (const file of readdirSync(join(SEED, "lessons", area, level))) {
          const { lessons } = readSeed("lessons", area, level, file) as {
            lessons: { lessonNo: number; content: object }[];
          };
          for (const { lessonNo, content } of lessons) {
            checked += 1;
            expect(
              aiNeededLesson({ area, content }),
              `${area} ${level}단계 ${file} 수업 ${lessonNo}`,
            ).toBe(areaNeedsAi(area, Number(level)));
          }
        }
    expect(checked).toBeGreaterThan(0);
  });

  it("AC-8b 아직 시드 수업이 없는 단계까지, 홈의 단계 판정이 단계 기준표(level-specs.json)의 쓰기 꼴 · 발표와 같다", () => {
    const { levelSpecs } = readSeed("level-specs.json") as {
      levelSpecs: LevelSpec[];
    };
    const specNeedsAi = (spec: LevelSpec) => {
      if (spec.area === "writing")
        return (
          spec.amount.kind === "composition" ||
          (spec.amount.kind === "guided" && spec.amount.input !== "word-box")
        );
      if (spec.area === "speaking") return spec.presentation !== undefined;
      return spec.area === "talk";
    };
    expect(new Set(levelSpecs.map((s) => s.area))).toEqual(new Set(AREAS));
    for (const spec of levelSpecs)
      expect(
        areaNeedsAi(spec.area, spec.level),
        `${spec.area} ${spec.level}단계`,
      ).toBe(specNeedsAi(spec));
  });

  it("AC-8b 쉬는 카드에 '[이름](이/가) 잠깐 쉬어요'가 붙고 수업 목록으로 가는 링크가 아니다. 고르기 전에는 '선생님이'다", () => {
    const cards = [card(), card({ area: "writing", aiRest: true })];
    const out = homeHtml(cards, MINA);
    expect(out.match(/data-ai-rest-mark/g)).toHaveLength(1);
    expect(out).toContain("미나가 잠깐 쉬어요");
    expect(out).toContain('href="/reading/lessons"');
    expect(out).not.toContain('href="/writing/lessons"');
    expect(homeHtml(cards)).toContain("선생님이 잠깐 쉬어요");
    expect(homeHtml([card({ area: "writing" })])).not.toContain("쉬어요");
  });

  it("쉬는 카드에는 '여기부터 해요'를 붙이지 않는다", () => {
    const cards = [
      card({ today: { done: true, newLessonDone: true } }),
      card({ area: "writing", aiRest: true }),
      card({ area: "speaking" }),
    ];
    expect(startHereAreaOf(cards, true)).toBe("speaking");
  });

  it("표지는 누르면 보이는 안내의 첫 문장이다", () => {
    expect(restMarkOf("미나")).toBe("미나가 잠깐 쉬어요");
    expect(restMarkOf(undefined)).toBe("선생님이 잠깐 쉬어요");
  });
});

describe("수업 목록", () => {
  const item = (lessonNo: number) => ({
    ref: { unit: 1, kind: "assigned" as const, lessonNo },
    lessonId: `lesson-${lessonNo}`,
    title: `수업 ${lessonNo}`,
    done: false,
    inProgress: false,
  });
  const view = (aiRestLessonIds: string[]): LessonListView => ({
    band: { level: 6, unit: 1, cells: [], bars: null },
    current: { front: [item(1), item(2)], back: [] },
    top: [],
    hereStart: { kind: "lesson", ref: item(1).ref },
    lockedNext: null,
    past: false,
    practice: [],
    notice: null,
    aiRestLessonIds,
  });
  const boardHtml = (ids: string[], over: Partial<LessonListView> = {}) =>
    renderToStaticMarkup(
      createElement(LessonBoard, {
        area: "writing",
        view: { ...view(ids), ...over },
        titles: {},
        tutorTeacherName: "미나",
        waitHintSeconds: TEST_SETTINGS["ui.wait_hint_seconds"].value as [
          number,
          number,
        ],
      }),
    );

  it("AC-8b AI 가 필요한 수업 카드에만 표지가 붙고, 표지는 카드마다 하나다", () => {
    const out = boardHtml(["lesson-1"]);
    expect(out.match(/data-ai-rest-mark/g)).toHaveLength(1);
    expect(out).toContain("선생님이 잠깐 쉬어요");
    expect(out).not.toContain("여기부터 해요");
    const open = boardHtml([]);
    expect(open).not.toContain("data-ai-rest-mark");
    expect(open).toContain("여기부터 해요");
  });

  it("읽기에서는 AI 읽기 수업 카드에만 표지가 붙고, 묶음은 고정 수업보다 앞에 있다", () => {
    const tutor = ["가", "나"].map((name) => ({
      lessonId: `tutor-${name}`,
      title: `이야기 ${name}`,
      done: false,
      inProgress: false,
    }));
    const out = boardHtml(["tutor-가", "tutor-나"], { tutor });
    expect(out.match(/data-ai-rest-mark/g)).toHaveLength(2);
    expect(out).toContain("여기부터 해요");
    expect(out.indexOf("이야기 나")).toBeLessThan(out.indexOf("수업 1"));
    expect(boardHtml([])).not.toContain("data-tutor-lessons");
  });

  it("고정 수업이 없는 단계에서는 AI 읽기 수업의 묶음만 있고 첫 카드에 '여기부터 해요'가 붙는다", () => {
    const out = boardHtml([], {
      current: { front: [], back: [] },
      hereStart: { kind: "tutor", lessonId: "t" },
      tutor: [
        { lessonId: "t", title: "이야기", done: false, inProgress: false },
      ],
    });
    expect(out).not.toContain("data-current-unit");
    expect(out.match(/여기부터 해요/g)).toHaveLength(1);
  });
});
