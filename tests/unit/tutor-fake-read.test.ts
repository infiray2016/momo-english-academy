// 시험용 선생님의 대본이 한 문장씩 읽고 설명하는 전체 읽기(13절 C352)와 같은 흐름인가.
import { afterEach, describe, expect, it } from "vitest";
import type { LiveAct, LiveView } from "@/core/tutor/reading/contract";
import { inBasePack, loadLiveSource } from "../fixtures/tutor/engine/base-pack";
import { loadPack } from "../fixtures/tutor/engine/seed-lesson";
import {
  closeAll,
  fitting,
  passing,
  practising,
  type Served,
  serve,
  step,
} from "../fixtures/tutor/engine/testkit";

inBasePack();

afterEach(closeAll);

const IDS = ["six-story", "six-fact"] as const;
const base = loadLiveSource();
const lessons = {
  source: base,
  lessons: [...IDS.map((id) => loadLiveSource(loadPack(id))), base],
};
const startWith = (s: Served, lesson: string) =>
  s.view(s.post("/api/start", { interestKo: null, lesson }));
const sayOf = (view: LiveView) => JSON.stringify(view.say);
/** 첫 확인 문제가 놓일 때까지 누른 '계속해요'의 수. */
async function passesTo(
  s: Served,
  view: LiveView,
  taught: number | null,
  isSkipped = false,
) {
  const parts = view.desk?.story?.sentences.length ?? 0;
  let now = view;
  let count = 0;
  while (now.desk?.isViewOnly && count < 10) {
    // 뜻만은 '글 전체 듣기'로 끝까지 들었어도 설명을 다 들은 것이 아니다
    const readAll = {
      parts,
      played: parts,
      withKo: true as const,
      taught: taught ?? 0,
      ...(isSkipped && { isSkipped: true as const }),
    };
    const act: LiveAct = {
      ...passing(now),
      ...(taught === null ? {} : { readAll }),
    };
    now = (await step(s, act)).after;
    count++;
  }
  return { count, now };
}

describe("시험용 대본", () => {
  it.each(IDS)(
    "설명을 끝까지 들었거나 '문제 풀래요'를 누르면 바로 확인으로 가고, 아니면 셋을 읽어 준다: %s",
    async (id) => {
      const s = await serve(lessons);
      const { length } = loadPack(id).story.sentences;
      const flows: [number, string | undefined][] = [];
      for (const [taught, isSkipped] of [
        [length, false],
        [2, true],
        [length - 1, false],
        [null, false],
      ] as const) {
        const view = await startWith(s, id);
        const { count, now } = await passesTo(s, view, taught, isSkipped);
        flows.push([count, now.desk?.id]);
        await s.end(now);
      }
      const [heard, skipped, cut, none] = flows;
      expect(heard?.[0]).toBe(1);
      expect(skipped).toEqual(heard);
      expect(cut?.[0]).toBe(4);
      expect(none).toEqual(cut);
      expect(heard?.[1]).toBe(cut?.[1]);
    },
    30_000,
  );

  it("가르치다가 끝까지 들으면 남은 문장 읽기를 건너뛰고 확인은 빠뜨리지 않는다", async () => {
    const s = await serve(lessons);
    const view = await startWith(s, "six-story");
    const first = (await step(s, passing(view))).after;
    const parts = first.desk?.story?.sentences.length ?? 0;
    const readAll = {
      parts,
      played: parts,
      withKo: true as const,
      taught: parts,
    };
    const seen = new Set<string>();
    let now = first;
    for (let i = 0; i < 20 && !now.closeOffer; i++) {
      const act = now.desk?.isViewOnly ? passing(now) : fitting(now);
      now = (await step(s, now.desk?.isViewOnly ? { ...act, readAll } : act))
        .after;
      if (now.desk?.isMarked) seen.add(now.desk.id);
    }
    expect(seen.size).toBe(3);
  }, 30_000);

  it("새 글을 올리며 혼자 읽으라고 하지 않는다. 34단어 수업의 말은 그대로다", async () => {
    const s = await serve(lessons);
    for (const id of ["six-fact", "base"]) {
      let now = await startWith(s, id);
      for (let i = 0; i < 20 && !now.closeOffer; i++) {
        const act = now.desk?.isViewOnly ? passing(now) : fitting(now);
        now = (await step(s, act)).after;
      }
      now = (await step(s, practising(now, "new"))).after;
      expect(now.desk?.isNewStory).toBe(true);
      expect(sayOf(now).includes("혼자 읽고 '다 읽었어요'")).toBe(
        id === "base",
      );
      expect(sayOf(now).includes("'계속해요'를 누르면 한 문장씩")).toBe(
        id !== "base",
      );
      await s.end(now);
    }
  }, 30_000);
});
