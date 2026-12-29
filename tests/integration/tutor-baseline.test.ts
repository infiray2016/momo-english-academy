// 기준 버전과 글자까지 같은지(읽기 수업을 앱으로 AC-R2): 두 수업을 DB 에 넣었다가 읽어 만든 안내문 · 시작 글 · 재료의 줄 · 출력 규격을 기준 버전이 만든 것과 견준다.
// 견줄 값은 기준 버전의 코드로 만든 글의 지문(baseline-print.json)이다. 수업 파일의 글을 고치면(개정 · 고침) 그 수업의 지문은 더 맞지 않으므로, 고친 까닭을 적고 이 표를 다시 만든다.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { engine } from "@/core/tutor/reading/engine";
import { inPack } from "@/core/tutor/reading/pack";
import {
  checkRangeOf,
  type LiveSource,
  materialsTextNow,
} from "@/core/tutor/reading/source";
import { lessons } from "@/db/schema/content";
import { aiOutputFormatOf } from "@/server/ai/run";
import { loadSeed } from "@/server/seed/load";
import { buildTutorSource } from "@/server/tutor/source";
import { readSeedTree } from "../../scripts/seed-validate";
import PRINTS from "../fixtures/tutor/engine/baseline-print.json";
import PAST from "../fixtures/tutor/engine/past-lessons.json";
import {
  hashOf,
  type PastLesson,
  replayOps,
} from "../fixtures/tutor/engine/replay";
import { rulesWith } from "../fixtures/tutor/engine/seed-lesson";
import { createTestDatabase, type TestDatabase } from "./test-db";

const FILES = {
  "six-story": "tutor/reading/6/5-1.json",
  "six-fact": "tutor/reading/6/5-2.json",
} as const;
type Id = keyof typeof FILES;
const IDS = Object.keys(FILES) as Id[];

let testDb: TestDatabase;
const sources = new Map<Id, LiveSource>();

beforeAll(async () => {
  testDb = await createTestDatabase();
  const tree = readSeedTree(join(process.cwd(), "seed"));
  if (!tree) throw new Error("seed/ 를 읽지 못했다");
  const own = new Set<string>(Object.values(FILES));
  const files = new Map(
    [...tree].filter(([path]) => !path.startsWith("tutor/") || own.has(path)),
  );
  const now = new Date("2026-12-29T03:00:00.000Z");
  const { db } = testDb;
  await loadSeed(db, { files, now, referenceOnly: true, completeThrough: 6 });
  await loadSeed(db, { files, now, tutorOnly: true });
  const rows = await db.select().from(lessons).where(eq(lessons.kind, "tutor"));
  for (const id of IDS) {
    const { titleKo } = JSON.parse(
      readFileSync(join(process.cwd(), "seed", FILES[id]), "utf8"),
    );
    const row = rows.find((r) => r.listTitle === titleKo);
    if (!row) throw new Error(`적재한 수업이 없다: ${id}`);
    sources.set(id, (await buildTutorSource(db, row)) as LiveSource);
  }
});
afterAll(async () => {
  await testDb?.drop();
});
const sourceOf = (id: Id): LiveSource => {
  const source = sources.get(id);
  if (!source) throw new Error(`재료가 없다: ${id}`);
  return source;
};

describe.each(IDS)("%s: 기준 버전이 만든 글과 같다", (id) => {
  const print = PRINTS[id];
  it.each([3, 5, 7] as const)("안내문(읽기 확인의 기준 %i)", (checkBase) => {
    const range = checkRangeOf(rulesWith({ checkBase }));
    expect(hashOf(sourceOf(id).systemOf(range))).toBe(print.systems[checkBase]);
  });
  it("시작 글 · 차례 글의 틀 · 재료의 줄", () => {
    const source = sourceOf(id);
    const { lesson, startText, turnText } = source;
    expect({
      start: hashOf(startText),
      turn: hashOf(turnText),
      materials: inPack(lesson, () => hashOf(materialsTextNow(lesson.shelf))),
    }).toEqual({
      start: print.start,
      turn: print.turn,
      materials: print.materials,
    });
  });
  it("출력 규격과, 실제로 나가는 첫 요청", () => {
    const source = sourceOf(id);
    const opened = engine.open(source, {
      lessonId: "lesson-1",
      rules: rulesWith({}),
    });
    const { request } = engine.act(
      source,
      opened.state,
      {
        kind: "seen",
        words: [],
        seconds: 1,
        lessonId: "lesson-1",
        deskId: "m1",
        turn: 1,
        clickedAt: 0,
      },
      { receivedAt: 0, fillName: (text) => text },
    );
    expect(hashOf(JSON.stringify(aiOutputFormatOf(request.schema)))).toBe(
      print.format,
    );
    expect(hashOf(request.system)).toBe(print.systems[3]);
    const [first] = request.messages;
    expect(first?.role).toBe("user");
    expect(first?.content.startsWith(source.startText)).toBe(true);
  });
});

describe("상태를 DB 에 넣었다가 읽는다", () => {
  it.each(PAST as PastLesson[])(
    "$lesson $turns 차례: 읽은 글이 넣기 전과 같다",
    async (past) => {
      const { state } = replayOps(sourceOf(past.lesson as Id), past);
      const text = JSON.stringify(state);
      const [row] = (await testDb.db.execute(
        sql`select ${text}::json as state`,
      )) as unknown as { state: unknown }[];
      expect(JSON.stringify(row?.state)).toBe(text);
    },
  );
});
