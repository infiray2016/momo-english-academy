// AI 읽기 수업의 시드(읽기 수업을 앱으로 묶음 3): 칸과 파일 경로, 판의 규칙, 단계 규격으로 하는 검사, 고정 수업의 셈에 섞이지 않는 것, 적재 명령의 인자.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseTutorLesson } from "@/core/seed/schema/tutor";
import { selectSolveTargets } from "@/core/seed/solve-check";
import {
  cellKey,
  parseCellKey,
  parseSeedPath,
  tutorFilePath,
} from "@/core/seed/structure";
import {
  collectCells,
  exitCodeOf,
  type SeedReport,
  validateSeed,
} from "@/core/seed/validate";
import {
  cellGroupOf,
  planVersionRows,
  type VersionRow,
} from "@/core/seed/version-pick";
import type { PackItem, PackJson } from "@/core/tutor/reading/material";
import { parseArgs } from "../../scripts/seed-load";
import { readSeedTree } from "../../scripts/seed-validate";

const ROOT = process.cwd();
const read = (path: string) => readFileSync(join(ROOT, path), "utf8");
const lessonOf = (path: string) => JSON.parse(read(path)) as PackJson;
const STORY = "tutor/reading/6/5-1.json";
const FACT = "tutor/reading/6/5-2.json";
const TEST = "tutor/reading/4/1-1.json";
const testLesson = () => lessonOf(`tests/fixtures/${TEST}`);

const seed = readSeedTree(join(ROOT, "seed"));
if (!seed) throw new Error("seed/ 를 읽지 못했다");
/** 규격 파일과 목록만 남긴 시드(단계 규격과 낱말은 실제 것이다). */
const reference = new Map([...seed].filter(([path]) => !/\/\d/.test(path)));
const validate = (lessons: Record<string, unknown>): SeedReport =>
  validateSeed(
    new Map([
      ...reference,
      ...Object.entries(lessons).map(
        ([path, lesson]) =>
          [
            path,
            typeof lesson === "string" ? lesson : JSON.stringify(lesson),
          ] as const,
      ),
    ]),
    { mode: "pr", areas: [], tutorAreas: ["reading"] },
  );
/** 수업 하나를 고친 뒤 걸린 규칙과 말. */
function wrong(
  change: (lesson: PackJson) => void,
  path = STORY,
  lesson = lessonOf(`seed/${path}`),
) {
  change(lesson);
  const report = validate({ [path]: lesson });
  expect(exitCodeOf(report)).toBe(1);
  expect(report.summary.failed).toBe(1);
  expect(report.tutor[0]?.passed).toBe(false);
  return report.errors.map((e) => `${e.rule} ${e.path} ${e.message}`);
}
function need<T>(value: T | undefined): T {
  if (value === undefined) throw new Error("시험 자료에 있어야 할 것이 없다");
  return value;
}
const choiceOf = (lesson: PackJson) => {
  const item = lesson.checks.find((i) => i.kind === "choose");
  if (item?.kind !== "choose") throw new Error("고르기 문항이 없다");
  return item;
};

describe("칸과 파일 경로", () => {
  it("한 파일이 수업 하나이고, 경로와 칸 키를 만든 대로 다시 푼다", () => {
    const at = { area: "reading", level: 6, unit: 5, no: 2 } as const;
    expect(tutorFilePath(at)).toBe(FACT);
    expect(parseSeedPath(FACT)).toEqual({ kind: "tutor", ...at });
    const key = cellKey({ type: "tutor", ...at });
    expect(key).toBe("lesson:reading:6:5:tutor:2:1");
    expect(parseCellKey(key)).toEqual({ type: "tutor", ...at });
  });

  it.each([
    "tutor/talk/6/5-1.json",
    "tutor/reading/13/5-1.json",
    "tutor/reading/6/6-1.json",
    "tutor/reading/1/0-1.json",
    "tutor/reading/6/5-0.json",
    "tutor/reading/6/05-1.json",
    "tutor/reading/6/5.json",
    "tutor/reading/6/5-1.json/x",
  ])("%s 는 시드의 자리가 아니다", (path) => {
    expect(parseSeedPath(path)).toBeNull();
  });

  it.each([
    "lesson:writing:6:5:tutor:1:1",
    "lesson:reading:6:5:tutor:1:2",
    "lesson:reading:6:0:tutor:1:1",
  ])("%s 는 칸이 아니다", (key) => {
    expect(parseCellKey(key)).toBeNull();
  });
});

describe("판의 규칙", () => {
  const row = (
    cell: string,
    revision: number,
    correction: number,
    hash = cell,
  ): VersionRow => ({ table: "lessons", cell, revision, correction, hash });
  const first = "lesson:reading:6:5:tutor:1:1";
  const second = "lesson:reading:6:5:tutor:2:1";

  it("칸 자신이 묶음이라, 고정 수업과 다른 AI 읽기 수업이 있는 단원에도 1.0 으로 들어간다", () => {
    expect(cellGroupOf(first)).toBe(first);
    const plan = planVersionRows(
      [row(second, 1, 0)],
      [row("lesson:reading:6:5:assigned:1:1", 3, 0), row(first, 1, 0)],
    );
    expect(plan.violations).toEqual([]);
    expect(plan.insert).toHaveLength(1);
    expect(plan.latestAfter).toBe(3);
  });

  it("고정 수업의 규칙은 그대로다: 행이 있는 단원의 새 칸은 가장 큰 개정을 넘어야 한다", () => {
    const plan = planVersionRows(
      [row("lesson:reading:6:5:assigned:2:1", 1, 0)],
      [row("lesson:reading:6:5:assigned:1:1", 1, 0)],
    );
    expect(plan.violations.map((v) => v.rule)).toEqual([
      "new-cell-in-open-group",
    ]);
  });

  it("고정 수업의 단원에 AI 읽기 수업만 있으면 아직 빈 묶음이다", () => {
    const plan = planVersionRows(
      [row("lesson:reading:6:5:assigned:1:1", 1, 0)],
      [row(first, 1, 0)],
    );
    expect(plan.violations).toEqual([]);
  });

  it("글을 고치면 정정을 올려야 하고, 올리지 않으면 거절한다", () => {
    const before = [row(first, 1, 0, "앞 글")];
    expect(
      planVersionRows([row(first, 1, 0, "고친 글")], before).violations[0]
        ?.rule,
    ).toBe("version-content-changed");
    expect(
      planVersionRows([row(first, 1, 1, "고친 글")], before).insert,
    ).toHaveLength(1);
  });
});

describe("수업 파일의 검사", () => {
  it.each([
    ["six-story", STORY],
    ["six-fact", FACT],
  ])("%s: 글자가 기준 버전 그대로이고 새 칸 셋만 더 있다", (name, path) => {
    const baseline = JSON.parse(
      read(`tests/fixtures/tutor/baseline/${name}.json`),
    );
    const { askIn, revision, correction, ...rest } = lessonOf(`seed/${path}`);
    expect(JSON.stringify(rest)).toBe(JSON.stringify(baseline));
    expect({ askIn, revision, correction }).toEqual({
      askIn: "en",
      revision: 1,
      correction: 0,
    });
  });

  it("6단계의 두 수업과 시험용 4단계 수업이 그 단계의 규격으로 통과한다", () => {
    const report = validate({
      [STORY]: lessonOf(`seed/${STORY}`),
      [FACT]: lessonOf(`seed/${FACT}`),
      [TEST]: testLesson(),
    });
    expect(report.errors).toEqual([]);
    expect(exitCodeOf(report)).toBe(0);
    expect(
      report.tutor.map(({ file, sizes }) => [file, sizes.map((s) => s.words)]),
    ).toEqual([
      [STORY, [123, 70, 77]],
      [FACT, [127, 70, 78]],
      [TEST, [56, 25]],
    ]);
  });

  it("문장이 그 단계의 길이를 넘으면 잡는다(새 글도)", () => {
    const long = " and he was very happy with it";
    expect(
      wrong((p) => {
        need(p.story.sentences[3]).en = `Dad hurried to the store${long}.`;
      }),
    ).toEqual([
      expect.stringMatching(/^tutor-sentence story\.sentences\.3\.en s4: /),
    ]);
    expect(
      wrong((p) => {
        const line = need(need(p.newStories[0]).story.sentences[0]);
        line.en = `It rained${long}${long}.`;
        delete line.chunks;
      }),
    ).toContainEqual(
      expect.stringMatching(
        /^tutor-sentence newStories\.0\.story\.sentences\.0\.en/,
      ),
    );
  });

  it("오늘 글의 단어 수가 그 단계의 범위 밖이면 잡는다. 새 글은 위쪽 끝만 본다", () => {
    const drop = (p: PackJson) => {
      const { sentences, paragraphs } = p.story;
      const gone = new Set(sentences.splice(-5).map((s) => s.id));
      p.story.paragraphs = paragraphs
        .map((ids) => ids.filter((id) => !gone.has(id)))
        .filter((ids) => ids.length > 0);
    };
    expect(wrong(drop)).toContainEqual(
      expect.stringMatching(/^tutor-amount story\.sentences 오늘 글이/),
    );
    const grow = (story: PackJson["story"]) => {
      for (let i = 0; i < 9; i++) {
        const line = structuredClone(need(story.sentences[i]));
        line.id = `more${i}`;
        story.sentences.push(line);
        need(story.paragraphs.at(-1)).push(line.id);
      }
    };
    expect(wrong((p) => grow(p.story))).toEqual([
      expect.stringMatching(/^tutor-amount story\.sentences 오늘 글이/),
    ]);
    expect(wrong((p) => grow(need(p.newStories[0]).story))).toEqual([
      expect.stringMatching(/^tutor-amount newStories\.0\.story\.sentences/),
    ]);
  });

  it("단어 수가 규격에 없는 단계는 문장 수로 본다", () => {
    const lesson = testLesson();
    lesson.level = 1;
    const errors = wrong(() => {}, "tutor/reading/1/1-1.json", lesson);
    expect(errors).toContainEqual(
      expect.stringMatching(/^tutor-amount story\.sentences 오늘 글이 12문장/),
    );
  });

  it("답이 둘인 문항을 잡는다: 같은 보기가 둘 · 문장 찾기의 답 문장이 둘", () => {
    expect(
      wrong((p) => {
        const item = choiceOf(p);
        const at = item.options.findIndex((o) => o !== item.answer);
        item.options[at] = item.answer.toUpperCase().replace(/\.$/, "");
      }),
    ).toEqual([expect.stringContaining("같은 보기가 둘 있다")]);
    expect(
      wrong((p) => {
        need(p.checks.find((i) => i.kind === "find")).answerLines = [
          "s1",
          "s2",
        ];
      }),
    ).toEqual([expect.stringContaining("답 문장이 하나가 아니다")]);
  });

  it("글에 없는 문장 id 와 설명이 빠진 문장을 잡는다", () => {
    expect(
      wrong((p) => {
        need(p.checks[0]).answerLines = ["s99"];
      }),
    ).toEqual([expect.stringContaining("답이 든 문장이 글에 없다")]);
    expect(
      wrong((p) => {
        need(p.story.sentences[2]).teachKo = [];
      }),
    ).toEqual([expect.stringMatching(/^schema story\.sentences\.2\.teachKo /)]);
  });

  it("askIn 과 물음의 말이 어긋나면 잡는다", () => {
    const first = (p: PackJson): PackItem => need(p.checks[0]);
    expect(
      wrong((p) => {
        delete first(p).askEn;
      }),
    ).toEqual([expect.stringContaining("영어 물음이 없다")]);
    expect(
      wrong((p) => {
        first(p).askEn = "아빠의 계획은 무엇이었나요?";
      }),
    ).toEqual([expect.stringContaining("askEn 이 영어가 아니다")]);
    expect(
      wrong((p) => {
        choiceOf(p).options[0] = "설탕이 없었어요.";
      }).join(),
    ).toContain("보기에 영어가 아닌 것이 있다");
    expect(
      wrong(
        (p) => {
          first(p).askKo = "Where does the cat sleep?";
        },
        TEST,
        testLesson(),
      ),
    ).toEqual([expect.stringContaining("askKo 에 우리말이 없다")]);
  });

  it("그 단계의 낱말이 아닌데 뜻을 보여 줄 곳이 없으면 잡는다", () => {
    expect(
      wrong((p) => {
        p.story.glossary = p.story.glossary.filter((g) => g.en !== "loud");
      }),
    ).toEqual([
      expect.stringMatching(/^tutor-words story\.glossary .*: loud$/),
    ]);
  });

  it("규격이 모르는 칸 · 경로와 다른 단원 · 올린 개정 · JSON 이 아닌 파일을 잡는다", () => {
    expect(
      wrong((p) => {
        Object.assign(need(p.checks[0]), { revealKo: ["도넛"] });
      }),
    ).toEqual(["schema checks.0.revealKo 규격에 없는 칸이다"]);
    expect(
      wrong((p) => {
        p.unit = 4;
      }),
    ).toEqual([expect.stringMatching(/^path /)]);
    expect(
      wrong((p) => {
        p.revision = 2;
      }),
    ).toEqual([expect.stringMatching(/^tutor-version revision /)]);
    const broken = validate({ [STORY]: "{" });
    expect(broken.errors.map((e) => [e.rule, e.cell])).toEqual([
      ["json", "lesson:reading:6:5:tutor:1:1"],
    ]);
  });

  it("다른 파일을 베끼고 이름을 그대로 두면 잡는다", () => {
    const report = validate({
      [STORY]: lessonOf(`seed/${STORY}`),
      "tutor/reading/6/5-3.json": lessonOf(`seed/${STORY}`),
    });
    expect(report.errors.map((e) => e.rule)).toEqual(["tutor-id"]);
  });

  it("규격 밖의 칸이 없으면 읽은 수업이 그대로 나온다", () => {
    const lesson = testLesson();
    expect(parseTutorLesson(lesson)).toEqual({ ok: true, lesson });
  });
});

/** 시드를 두 번 검증하는 시험의 제한. 혼자 돌면 1초 남짓이지만, 나란히 도는 CI 에서는 기본 5초를 넘긴다. */
const SLOW_MS = 30_000;

describe("고정 수업의 셈", () => {
  // 실제 시드 전체는 한 번 보는 데 몇 초가 걸리므로, 고정 수업은 단원 하나만 남긴다
  const without = new Map(
    [...seed].filter(
      ([path]) =>
        reference.has(path) || path.endsWith("lessons/reading/4/1.json"),
    ),
  );
  const both = new Map([
    ...without,
    ...[...seed].filter(([path]) => path.startsWith("tutor/")),
  ]);

  it.each(["pr", "complete"] as const)(
    "%s 검증의 보고가 AI 읽기 수업이 있어도 없을 때와 같다(완전성의 빈 칸 · 풀이 검사 · 통계)",
    (mode) => {
      const options = { mode, ...(mode === "complete" ? { through: 6 } : {}) };
      const { tutor, ...withLessons } = validateSeed(both, options);
      const { tutor: none, ...before } = validateSeed(without, options);
      expect(tutor.length).toBeGreaterThanOrEqual(2);
      expect(none).toEqual([]);
      expect(withLessons).toEqual(before);
      expect(before.summary.passed).toBeGreaterThan(0);
    },
    SLOW_MS,
  );

  it("칸을 모으는 쪽과 풀이 검사의 대상에 들지 않는다", () => {
    const { tutorFiles, cells } = collectCells(both);
    expect(tutorFiles).toEqual([]);
    expect(cells).toHaveLength(collectCells(without).cells.length);
    const targets = selectSolveTargets(both, { force: true }).targets;
    expect(targets.length).toBeGreaterThan(0);
    expect(targets.some((t) => t.file.startsWith("tutor/"))).toBe(false);
  });
});

describe("적재 명령", () => {
  it("--tutor-only 는 고정 수업의 적재를 고르는 인자와 함께 쓰지 못한다", () => {
    expect(parseArgs(["--tutor-only", "--dry-run", "--json"])).toMatchObject({
      ok: true,
      args: { tutorOnly: true, dryRun: true, json: true },
    });
    expect(parseArgs([])).toMatchObject({ args: { tutorOnly: false } });
    for (const more of [
      ["--areas", "reading"],
      ["--partial"],
      ["--complete-through", "6"],
      ["--reference-only", "--complete-through", "6"],
    ])
      expect(parseArgs(["--tutor-only", ...more])).toMatchObject({ ok: false });
  });

  it("dev-load 의 tutor_only 는 기본 끔이고, 켜면 마이그레이션 없이 --tutor-only 만 돈다. 운영 적재(main)는 쓰지 않는다", () => {
    const dev = read(".github/workflows/dev-load.yml");
    expect(dev).toMatch(
      / {6}tutor_only:\n(?: {8}.*\n)*? {8}type: boolean\n(?: {8}.*\n)*? {8}default: false\n/,
    );
    expect(dev).toContain(
      "      - name: migrate\n        if: $" + "{{ !inputs.tutor_only }}\n",
    );
    expect(dev).toMatch(
      /if \[ "\$TUTOR_ONLY" = "true" \]; then\n\s+pnpm seed:load --tutor-only\n\s+elif/,
    );
    expect(read(".github/workflows/main.yml")).not.toContain("--tutor-only");
  });
});
