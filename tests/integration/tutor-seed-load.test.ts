// AI 읽기 수업의 적재와 읽기(읽기 수업을 앱으로 묶음 3, AC-R14 · AC-R16): 실제 seed/ 의 두 수업과 시험용 수업을 --tutor-only 로 넣는다.
// 앱이 이미 쓰는 DB 에 넣는 길이라, lessons 의 그 행 말고는 어느 표도 바뀌지 않는 것을 표마다의 내용으로 본다.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type PackJson, readPack } from "@/core/tutor/reading/material";
import { lessons } from "@/db/schema/content";
import { settings } from "@/db/schema/operations";
import type { Db } from "@/server/db";
import { type LoadOptions, loadSeed } from "@/server/seed/load";
import { currentSeedRevision } from "@/server/seed/read";
import { readTutorLessons } from "@/server/seed/read-tutor";
import { parseArgs, runSeedLoad } from "../../scripts/seed-load";
import { readSeedTree } from "../../scripts/seed-validate";
import { createTestDatabase, type TestDatabase } from "./test-db";

const NOW = new Date("2026-12-29T03:00:00.000Z");
const ROOT = process.cwd();
const STORY = "tutor/reading/6/5-1.json";
const FACT = "tutor/reading/6/5-2.json";
const TEST = "tutor/reading/4/1-1.json";
const CHANGED_KEY = "seed.complete_through_level";

function realSeed(): Map<string, string> {
  const tree = readSeedTree(join(ROOT, "seed"));
  if (!tree) throw new Error("seed/ 를 읽지 못했다");
  // 두 수업으로 센다. 뒤에 수업이 더 생겨도 이 시험의 수는 그대로다
  return new Map(
    [...tree].filter(
      ([path]) => !path.startsWith("tutor/") || path === STORY || path === FACT,
    ),
  );
}
const files = realSeed();
const withTest = new Map([
  ...files,
  [TEST, readFileSync(join(ROOT, "tests/fixtures", TEST), "utf8")] as const,
]);
const lessonIn = (path: string, from = files) =>
  JSON.parse(from.get(path) ?? "null") as PackJson;
function edited(path: string, change: (lesson: PackJson) => void) {
  const lesson = lessonIn(path, withTest);
  change(lesson);
  return new Map([...withTest, [path, JSON.stringify(lesson)] as const]);
}

let testDb: TestDatabase;
/** 수업을 넣기 전의 가장 큰 개정(규격 행에서 온다). */
let started: number;
const load = (options: Partial<LoadOptions>) =>
  loadSeed(testDb.db, { files, now: NOW, ...options });
const tutorLoad = (options: Partial<LoadOptions> = {}) =>
  load({ tutorOnly: true, ...options });

/** 표마다의 행 수와 내용의 지문. */
async function printOf(db: Db): Promise<Record<string, string>> {
  const tables = (await db.execute(
    sql`select table_name as name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' order by 1`,
  )) as unknown as { name: string }[];
  const out: Record<string, string> = {};
  for (const { name } of tables) {
    const [row] = (await db.execute(
      sql`select count(*)::text || ' ' || coalesce(md5(string_agg(t::text, '|' order by t::text)), '') as print from ${sql.identifier(name)} t`,
    )) as unknown as { print: string }[];
    out[name] = row?.print ?? "";
  }
  return out;
}
async function changedTables(run: () => Promise<unknown>): Promise<string[]> {
  const before = await printOf(testDb.db);
  await run();
  const after = await printOf(testDb.db);
  expect(Object.keys(before).length).toBeGreaterThan(30);
  return Object.keys(after).filter((name) => before[name] !== after[name]);
}

beforeAll(async () => {
  testDb = await createTestDatabase();
  // 앱이 쓰던 DB 처럼: 규격과 설정이 있고, 시드와 값이 다른 설정이 있다
  const report = await load({ referenceOnly: true, completeThrough: 6 });
  expect(report.outcome).toBe("loaded");
  await testDb.db
    .update(settings)
    .set({ value: 5 })
    .where(eq(settings.key, CHANGED_KEY));
  started = await currentSeedRevision({ db: testDb.db });
});
afterAll(async () => {
  await testDb?.drop();
});

describe("AI 읽기 수업의 적재", () => {
  it("미리 돌린 보고에 lessons 두 행만 있고, 아무 표도 바뀌지 않는다", async () => {
    let report: Awaited<ReturnType<typeof tutorLoad>> | undefined;
    expect(
      await changedTables(async () => {
        report = await tutorLoad({ dryRun: true });
      }),
    ).toEqual([]);
    expect(report).toMatchObject({
      outcome: "dry-run",
      tutorOnly: true,
      areas: [],
      violations: [],
      latestRevision: { before: started, after: started },
      inserted: [
        { table: "lessons", cell: "lesson:reading:6:5:tutor:1:1" },
        { table: "lessons", cell: "lesson:reading:6:5:tutor:2:1" },
      ],
    });
    const { cells, ...rest } = report?.counts ?? {};
    expect(cells?.inserted).toEqual({
      level_specs: 0,
      unit_specs: 0,
      lessons: 2,
      level_test_items: 0,
      placement_items: 0,
    });
    expect(Object.values(cells?.skipped ?? {})).toEqual([0, 0, 0, 0, 0]);
    // 낱말 · 그림 · 단가 · 설정 · 이력 · 목표 채움이 모두 0
    expect(JSON.stringify(rest)).not.toMatch(/[1-9]/);
  });

  it("넣으면 lessons 만 바뀌고, 시드와 다른 설정도 그대로다. 다시 넣으면 건너뛴다", async () => {
    expect(await changedTables(() => tutorLoad())).toEqual(["lessons"]);
    expect(await testDb.db.$count(lessons)).toBe(2);
    const [row] = await testDb.db
      .select()
      .from(settings)
      .where(eq(settings.key, CHANGED_KEY));
    expect(row?.value).toBe(5);
    expect(await changedTables(() => tutorLoad())).toEqual([]);
    expect((await tutorLoad()).counts.cells.skipped.lessons).toBe(2);
  });

  it.each([STORY, FACT])(
    "%s: DB 에서 읽은 재료가 파일을 읽은 재료와 글자까지 같다",
    async (path) => {
      const lesson = lessonIn(path);
      const [row] = await testDb.db
        .select()
        .from(lessons)
        .where(eq(lessons.listTitle, lesson.titleKo));
      expect(row).toMatchObject({
        area: "reading",
        level: 6,
        unit: 5,
        kind: "tutor",
        topicVariant: 1,
        newWords: lesson.newWords.map((w) => w.en),
        unitWords: [],
        revision: 1,
        correction: 0,
      });
      // jsonb 는 열쇠의 차례를 바꾼다. 재료의 규격이 되돌린다
      expect(JSON.stringify(row?.content)).not.toBe(JSON.stringify(lesson));
      expect(JSON.stringify(readPack(row?.content))).toBe(
        JSON.stringify(readPack(lesson)),
      );
    },
  );

  it("수업 파일 하나를 더하면 한 행만 늘고, 그 단계의 목록에 바로 나온다", async () => {
    const { db } = testDb;
    expect(
      await readTutorLessons({ area: "reading", level: 4 }, { db }),
    ).toEqual([]);
    const plan = await tutorLoad({ files: withTest, dryRun: true });
    expect(plan.inserted.map((r) => r.cell)).toEqual([
      "lesson:reading:4:1:tutor:1:1",
    ]);
    expect(plan.counts.cells.skipped.lessons).toBe(2);
    expect(await changedTables(() => tutorLoad({ files: withTest }))).toEqual([
      "lessons",
    ]);
    expect(await testDb.db.$count(lessons)).toBe(3);
    expect(
      await readTutorLessons({ area: "reading", level: 4 }, { db }),
    ).toMatchObject([
      {
        unit: 1,
        lessonNo: 1,
        title: lessonIn(TEST, withTest).titleKo,
        cell: "lesson:reading:4:1:tutor:1:1",
      },
    ]);
    expect(
      (await readTutorLessons({ area: "reading", level: 6 }, { db })).map(
        (l) => [l.unit, l.lessonNo, l.title],
      ),
    ).toEqual([
      [5, 1, lessonIn(STORY).titleKo],
      [5, 2, lessonIn(FACT).titleKo],
    ]);
  });

  it("글을 고치고 판을 그대로 두면 거절하고, 정정을 올리면 새 행이 생겨 목록이 그것을 준다. 앞 행은 남는다", async () => {
    const { db } = testDb;
    const change = (lesson: PackJson) => {
      lesson.goalKo = "고친 목표";
    };
    let refused: Awaited<ReturnType<typeof tutorLoad>> | undefined;
    expect(
      await changedTables(async () => {
        refused = await tutorLoad({ files: edited(TEST, change) });
      }),
    ).toEqual([]);
    expect(refused?.outcome).toBe("refused");
    expect(refused?.violations.map((v) => v.rule)).toEqual([
      "version-content-changed",
    ]);
    const [before] = await readTutorLessons(
      { area: "reading", level: 4 },
      { db },
    );
    const report = await tutorLoad({
      files: edited(TEST, (lesson) => {
        change(lesson);
        lesson.correction = 1;
      }),
    });
    expect(report.outcome).toBe("loaded");
    const after = await readTutorLessons({ area: "reading", level: 4 }, { db });
    expect(after).toHaveLength(1);
    expect(after[0]).toMatchObject({ cell: before?.cell, correction: 1 });
    expect(after[0]?.id).not.toBe(before?.id);
    expect(await testDb.db.$count(lessons)).toBe(4);
    // 단원 회차의 시작 개정이 되는 값이 오르지 않는다
    expect(await currentSeedRevision({ db })).toBe(started);
  });

  it("검사에 걸린 수업이 있으면 한 행도 넣지 않는다", async () => {
    let report: Awaited<ReturnType<typeof tutorLoad>> | undefined;
    expect(
      await changedTables(async () => {
        report = await tutorLoad({
          files: edited(TEST, (lesson) => {
            lesson.correction = 2;
            lesson.story.paragraphs.pop();
          }),
        });
      }),
    ).toEqual([]);
    expect(report?.outcome).toBe("refused");
    expect(report?.violations[0]?.message).toContain("문단의 문장이");
  });

  it("고정 수업의 적재는 이 수업들이 DB 와 seed/ 에 있어도 없을 때와 같은 것을 한다", async () => {
    const fixed = { areas: ["talk"] as const, partial: true, dryRun: true };
    const without = new Map(
      [...files].filter(([path]) => !path.startsWith("tutor/")),
    );
    const here = await load({ ...fixed, files: withTest });
    const clean = await createTestDatabase();
    try {
      await loadSeed(clean.db, {
        files: without,
        now: NOW,
        referenceOnly: true,
        completeThrough: 5,
      });
      const there = await loadSeed(clean.db, {
        files: without,
        now: NOW,
        ...fixed,
      });
      expect(here.outcome).toBe("dry-run");
      expect(here.inserted.length).toBeGreaterThan(0);
      expect(here.inserted).toEqual(there.inserted);
      expect(here.validation).toEqual(there.validation);
      expect(here.latestRevision).toEqual(there.latestRevision);
      expect(here.counts.cells).toEqual(there.counts.cells);
    } finally {
      await clean.drop();
    }
  });

  it("명령은 넣을 수업의 칸과 판을 한 줄씩 적는다", async () => {
    const parsed = parseArgs(["--tutor-only", "--dry-run"]);
    if (!parsed.ok) throw new Error(parsed.error);
    const run = await runSeedLoad(parsed.args, {
      files: edited(STORY, (lesson) => {
        lesson.goalKo = "고친 목표";
        lesson.correction = 1;
      }),
      databaseUrl: testDb.url,
      now: () => NOW,
    });
    // 시험용 수업은 앞 시험이 1.1 까지 올렸으므로 1.0 은 이미 있는 판이다
    expect(run.code).toBe(0);
    expect(run.lines[0]).toContain("미리 돌림 · 칸 넣음 1 · 건너뜀 2");
    expect(run.lines[1]).toBe("AI 읽기 수업 lesson:reading:6:5:tutor:1:1 1.1");
    expect(run.lines).toHaveLength(2);
  });
});
