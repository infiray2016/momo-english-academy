// 실제로 한 수업의 기록(상태 파일)을 엔진으로 되풀이한다.
// 실제 기록은 저장소에 넣지 않는다. 기록이 있는 컴퓨터에서 TUTOR_RECORDS 에 폴더를 적으면 돌고, 없으면 건너뛴다.
// 어디서나 도는 것은 past-lessons.json 이다. 기준 버전의 코드에 가짜 아이와 가짜 선생님을 붙여(실패 · 취소 · 이어 가기 · 어긋난 응답 · 더 풀기를 섞어) 만든 수업 넷이다.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readState, savedOf } from "@/core/tutor/reading/state";
import PAST from "../fixtures/tutor/engine/past-lessons.json";
import {
  type PastLesson,
  type PastState,
  printOf,
  replayOps,
  replayPast,
  sameStateOf,
  stepOps,
} from "../fixtures/tutor/engine/replay";
import {
  contentOf,
  type SeedLessonId,
  seedSource,
  sourceFor,
  systemFor,
} from "../fixtures/tutor/engine/seed-lesson";

const root = process.env.TUTOR_RECORDS;
const records =
  root && existsSync(root)
    ? readdirSync(root).filter((name) =>
        existsSync(join(root, name, "state.json")),
      )
    : [];

/** 끝까지 되풀이하는 시험의 시간 상한. 차례가 늘수록 앞의 도움을 세는 일이 길어진다. */
const TIMEOUT_MS = 60_000;

describe.skipIf(records.length === 0)("실제 수업의 기록", () => {
  it.each(records)("%s 의 상태를 읽어 다시 저장한 글이 같다", (name) => {
    const text = readFileSync(join(root ?? "", name, "state.json"), "utf8");
    const saved = JSON.parse(text) as { state: Record<string, unknown> };
    expect(
      JSON.stringify({ ...saved, state: savedOf(readState(saved.state)) }),
    ).toBe(text.trimEnd());
  });
  it.for(records)(
    "%s 를 되풀이한 마지막 상태와 끝 종이가 같다",
    { timeout: TIMEOUT_MS },
    (name, { skip }) => {
      const dir = join(root ?? "", name);
      const jsonOf = (file: string) =>
        JSON.parse(readFileSync(join(dir, file), "utf8"));
      const past = jsonOf("state.json").state as PastState;
      // 여는 말은 판마다 달랐다. 그 기록의 것으로 재료를 만들어, 안내문이 달라진 기록도 상태와 끝 종이를 견준다
      const id = past.chain.lesson as SeedLessonId;
      const source = sourceFor({
        ...contentOf(id),
        openKo: past.chain.opening.map(({ ko }) => ko),
      });
      const two = (n: number) => String(n).padStart(2, "0");
      const promptOf = (n: number) => jsonOf(`prompts/${two(n)}.json`);
      // 안내문이 다른 앞선 판의 기록은 규칙도 달랐다. 상태의 글만 위에서 견준다
      if (
        past.chain.steps.length > 0 &&
        promptOf(1).system !== systemFor(source, past.chain.parent)
      )
        return skip("안내문이 지금과 다른 판의 기록이다");
      const { state, recap, requests } = replayPast(
        source,
        past,
        (n) => jsonOf(`responses/${two(n)}.json`).text,
      );
      for (const { call, request } of requests) {
        const { system, messages } = promptOf(call);
        expect(request).toMatchObject({ system, messages });
      }
      expect(sameStateOf(state)).toEqual(sameStateOf(past));
      const { parent: _, ...own } = recap;
      expect({ ...own, parent: past.chain.parent }).toEqual(
        jsonOf("recap.json"),
      );
    },
  );
});

describe("기준 버전의 코드로 한 가짜 수업", () => {
  it.each(PAST as PastLesson[])(
    "$lesson $turns 차례: 나간 요청 · 받지 않은 입력 · 마지막 상태 · 끝 종이가 같고, 받은 상태를 고치지 않는다",
    { timeout: TIMEOUT_MS },
    (past) => {
      const source = seedSource(past.lesson as SeedLessonId);
      let before: { state: unknown; text: string } | null = null;
      const { state, recap, requests, refused } = replayOps(
        source,
        past,
        (now) => {
          if (before) expect(JSON.stringify(before.state)).toBe(before.text);
          before = { state: now.state, text: JSON.stringify(now.state) };
        },
      );
      expect(requests).toEqual(past.ops.map((op) => op.request));
      expect(refused).toEqual(past.ops.map((op) => op.refused));
      expect(printOf(sameStateOf(state))).toBe(past.state);
      const { parent: _, ...own } = recap;
      expect(printOf(own)).toBe(past.recap);
      expect(JSON.stringify(savedOf(readState(structuredClone(state))))).toBe(
        JSON.stringify(state),
      );
    },
  );
  it("수업 넷(같은 글의 수업 둘씩)을 한 조작씩 번갈아 돌려도 따로 돌린 것과 같다", {
    timeout: TIMEOUT_MS,
  }, () => {
    const lessons = (PAST as PastLesson[]).map((past) => ({
      past,
      run: stepOps(seedSource(past.lesson as SeedLessonId), past),
    }));
    const ended = new Map<PastLesson, ReturnType<typeof replayOps>>();
    while (ended.size < lessons.length)
      for (const { past, run } of lessons) {
        if (ended.has(past)) continue;
        const next = run.next();
        if (next.done) ended.set(past, next.value);
      }
    for (const [past, { state, recap, requests, refused }] of ended) {
      expect(requests).toEqual(past.ops.map((op) => op.request));
      expect(refused).toEqual(past.ops.map((op) => op.refused));
      expect(printOf(sameStateOf(state))).toBe(past.state);
      const { parent: _, ...own } = recap;
      expect(printOf(own)).toBe(past.recap);
    }
  });
});
