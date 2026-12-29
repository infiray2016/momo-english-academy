// 화면 자료 줄이기와 되돌리기(읽기 수업을 앱으로 AC-R20).
import { describe, expect, it } from "vitest";
import type { LiveView } from "@/core/tutor/reading/contract";
import { engine } from "@/core/tutor/reading/engine";
import type { TutorNow } from "@/core/tutor/reading/shape";
import { fullOf, slimOf } from "@/core/tutor/reading/wire";
import { fakeTextOf } from "../fixtures/tutor/engine/fake-teacher";
import PAST from "../fixtures/tutor/engine/past-lessons.json";
import { type PastLesson, replayOps } from "../fixtures/tutor/engine/replay";
import {
  rulesWith,
  type SeedLessonId,
  seedSource,
} from "../fixtures/tutor/engine/seed-lesson";
import { fitting, passing, practising } from "../fixtures/tutor/engine/testkit";

const MAX_BYTES = 50_000;
const LONG_TURNS = 26;
const TIMEOUT_MS = 60_000;
const viewOf = (id: SeedLessonId, { state }: TutorNow): LiveView =>
  engine.view(seedSource(id), state, {
    now: 0,
    slowAfterMs: 12_000,
    isResumed: false,
    voice: { isOff: false } as unknown as NonNullable<LiveView["voice"]>,
  });
const bytesOf = (value: unknown) => Buffer.byteLength(JSON.stringify(value));

describe("화면 자료", () => {
  it.each(PAST as PastLesson[])(
    "$lesson $turns 차례: 조작마다 줄였다가 되돌린 것이 같다",
    { timeout: TIMEOUT_MS },
    (past) => {
      const id = past.lesson as SeedLessonId;
      const fixed = engine.fixedOf(seedSource(id));
      let seen = 0;
      replayOps(seedSource(id), past, (now) => {
        const view = viewOf(id, now);
        const sent = JSON.parse(JSON.stringify(slimOf(view, fixed)));
        expect(fullOf(sent, fixed)).toEqual(JSON.parse(JSON.stringify(view)));
        seen++;
      });
      expect(seen).toBe(past.ops.length);
    },
  );

  it.each(["six-story", "six-fact"] as const)(
    "%s: 26차례 수업의 마지막 화면 자료가 50KB 를 넘지 않는다",
    { timeout: TIMEOUT_MS },
    (id) => {
      const source = seedSource(id);
      const fixed = engine.fixedOf(source);
      let now: TutorNow = engine.open(source, {
        lessonId: "lesson-1",
        rules: rulesWith({ checkBase: 7 }),
      });
      for (let no = 1; no <= LONG_TURNS; no++) {
        const view = viewOf(id, now);
        const more = view.after?.more;
        const act =
          view.closeOffer && more && more[more.recommend].blockedKo === null
            ? practising(view, more.recommend)
            : view.desk?.isViewOnly
              ? passing(view)
              : fitting(view);
        const next = engine.act(source, now.state, act, {
          receivedAt: 0,
          fillName: (text) => text,
        });
        const { messages } = next.request;
        now = engine.answered(
          source,
          next.state,
          fakeTextOf(source.lesson, messages),
          0,
        );
      }
      const view = viewOf(id, now);
      expect(view.turn).toBe(LONG_TURNS);
      const slim = slimOf(view, fixed);
      expect(bytesOf(slim)).toBeLessThanOrEqual(MAX_BYTES);
      expect(bytesOf(slim)).toBeLessThan(bytesOf(view) / 2);
      expect(JSON.stringify(slim)).not.toContain("answerLines");
    },
  );
});
