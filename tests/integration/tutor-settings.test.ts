// 읽기 수업의 설정값(읽기 수업을 앱으로 AC-R8). 여는 때의 값이 그 수업 내내 쓰인다.
import { and, eq, isNull } from "drizzle-orm";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import type { TutorOpen } from "@/core/tutor/reading/contract";
import type { TutorRules } from "@/core/tutor/reading/shape";
import { settings } from "@/db/schema/operations";
import type { Db } from "@/server/db";
import { readTutorFrame } from "@/server/tutor/settings";
import type { TutorKit } from "@/server/tutor/source";
import { TEST_SETTINGS } from "../fixtures/settings";
import { setupTalkDb, type TalkDb } from "./talk-fixture";
import {
  answerRule,
  benchOf,
  fakeEngine,
  fakeKit,
  openLesson,
  openSession,
  rowOf,
  turnBody,
} from "./tutor-fixture";

let bed: TalkDb;
let db: Db;
beforeAll(async () => {
  bed = await setupTalkDb();
  db = bed.db;
});
afterAll(() => bed.testDb.drop());

const put = (key: keyof typeof TEST_SETTINGS, value: unknown) =>
  db
    .update(settings)
    .set({ value })
    .where(and(eq(settings.key, key), isNull(settings.profileId)));
const KEYS = [
  "lesson.check_items.reading",
  "lesson.extra_practice.reading",
  "lesson.tutor_speed",
  "lesson.tutor_slow_seconds",
  "tts.rate_factor",
] as const;
beforeEach(async () => {
  for (const key of KEYS) await put(key, TEST_SETTINGS[key].value);
});

/** 엔진이 받은 규칙을 모은다. */
function watching(): { kit: TutorKit; seen: TutorRules[] } {
  const seen: TutorRules[] = [];
  return {
    seen,
    kit: {
      ...fakeKit,
      engine: {
        ...fakeEngine,
        open: (source, at) => {
          seen.push(at.rules);
          return fakeEngine.open(source, at);
        },
      },
    },
  };
}

describe("AC-R8 부모의 설정", () => {
  it("바꾼 값은 새 수업부터 쓰이고, 하던 수업은 그대로다", async () => {
    const { kit, seen } = watching();
    const { sessionId, profileId, lessonId } = await openLesson(db, { kit });
    await put("lesson.check_items.reading", 5);
    await put("lesson.extra_practice.reading", false);
    await put("lesson.tutor_speed", "standard");
    expect(await rowOf(db, sessionId)).toMatchObject({
      checkBase: 3,
      allowMore: true,
      speed: "fast",
    });
    await benchOf(db, { kit }).move(sessionId, {
      kind: "end",
      end: { lessonId: sessionId },
    });
    const next = await openSession(db, { profileId, lessonId, kit });
    expect(await rowOf(db, next)).toMatchObject({
      checkBase: 5,
      allowMore: false,
      speed: "standard",
    });
    expect(seen).toEqual([
      {
        parent: { checkBase: 3, allowMore: true },
        check: { min: 2, step: 2, max: 7 },
        extra: { batchItems: 2, texts: 2 },
      },
      {
        parent: { checkBase: 5, allowMore: false },
        check: { min: 2, step: 2, max: 7 },
        extra: { batchItems: 2, texts: 2 },
      },
    ]);
  });

  it("여는 동안의 기다림과 재생기의 한도 셋은 설정에서 온다", async () => {
    await put("ui.wait_hint_seconds", [2, 7]);
    await put("tts.start_timeout_ms", 1500);
    await put("tts.prefetch_concurrency", 3);
    await put("speech.speak_end_timeout_extra_seconds", 6);
    expect(await readTutorFrame({ db })).toEqual({
      waitHintSeconds: [2, 7],
      playLimits: { startTimeoutMs: 1500, endExtraMs: 6000, ahead: 3 },
    });
  });

  it("오래 걸린다고 알리는 때와 읽는 빠르기는 설정에서 온다", async () => {
    await put("lesson.tutor_slow_seconds", 9);
    const { sessionId } = await openLesson(db);
    let given: unknown;
    const bench = benchOf(db, {
      kit: {
        ...fakeKit,
        engine: {
          ...fakeEngine,
          view: (source, state, at) => {
            given = at;
            return fakeEngine.view(source, state, at);
          },
        },
      },
    });
    await bench.open(sessionId);
    expect(given).toMatchObject({
      slowAfterMs: 9000,
      voice: {
        mode: "real",
        rates: { en: expect.any(Number), ko: expect.any(Number) },
      },
    });
  });

  /** 맺고 나서 다시 연 수업. 열 때마다 끝 종이를 준다. */
  async function endedLesson() {
    const { sessionId } = await openLesson(db);
    const bench = benchOf(db);
    bench.fake.push(answerRule(["잘했어요."], { done: true }));
    await bench.turnLines(sessionId, turnBody(sessionId));
    const reopen = async () => {
      const res = await bench.open(sessionId, "?enter=1");
      expect(res.status).toBe(200);
      const { view } = (await res.json()) as TutorOpen;
      expect(view.phase).toBe("closed");
      return view;
    };
    return { sessionId, reopen };
  }

  it("AC-R7 끝 종이의 소리는 적어 둔 것이 아니라 여는 때의 설정에서 온다", async () => {
    const { sessionId, reopen } = await endedLesson();
    const ended = await reopen();
    expect(ended.voice).toMatchObject({
      mode: "real",
      isReady: expect.any(Boolean),
    });
    await put("tts.rate_factor", 0.5);
    const again = await reopen();
    expect(again.voice?.rates?.en).not.toBe(ended.voice?.rates?.en);
    expect((await rowOf(db, sessionId)).recap).not.toHaveProperty("voice");
  });

  it("AC-R7 소리 설정을 읽지 못해도 끝 종이는 소리 없이 열린다", async () => {
    const log = vi.spyOn(console, "error").mockReturnValue();
    const { reopen } = await endedLesson();
    await reopen();
    await put("tts.rate_factor", "빠르게");
    expect(await reopen()).not.toHaveProperty("voice");
    expect(log).toHaveBeenCalledWith(expect.stringContaining("소리 없이"));
    log.mockRestore();
  });
});
