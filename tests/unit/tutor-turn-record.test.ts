// 끝난 차례의 기록(tutor_turns 한 행)과, 판이 달라 이을 수 없는 수업에 남은 입력.
import { describe, expect, it } from "vitest";
import type { LiveAct, LiveView } from "@/core/tutor/reading/contract";
import { engine } from "@/core/tutor/reading/engine";
import type { TutorNow, TutorTurn } from "@/core/tutor/reading/shape";
import { liveWireOf } from "../fixtures/tutor/engine/fake-teacher";
import { rulesWith, seedSource } from "../fixtures/tutor/engine/seed-lesson";
import {
  at,
  fitting,
  passing,
  practising,
} from "../fixtures/tutor/engine/testkit";

const source = seedSource("six-story");
const viewOf = ({ state }: TutorNow): LiveView =>
  engine.view(source, state, {
    now: 0,
    slowAfterMs: 1,
    isResumed: false,
    voice: { mode: "off", isReady: false, rates: { en: 1, ko: 1 } },
  });
const stuck = (view: LiveView): LiveAct => ({ kind: "stuck", ...at(view) });
const talk = (view: LiveView, text: string): LiveAct => ({
  kind: "talk",
  text,
  ...at(view),
});
const open = () =>
  engine.open(source, { lessonId: "lesson-1", rules: rulesWith({}) });
const ask = (now: TutorNow, act: LiveAct) =>
  engine.act(source, now.state, act, {
    receivedAt: 0,
    fillName: (text) => text,
  });
/** 입력 하나와 응답 하나. */
function turnOf(
  now: TutorNow,
  act: (view: LiveView) => LiveAct,
  reply: Parameters<typeof liveWireOf>[0],
) {
  const { state } = ask(now, act(viewOf(now)));
  const next = engine.answered(
    source,
    state,
    JSON.stringify(liveWireOf(reply)),
    0,
  );
  if (next.type !== "answered") throw new Error("응답을 읽지 못했다");
  return next;
}

describe("차례 하나의 기록", () => {
  it("가르침 · 읽기 확인 · 물음 · 추가 연습을 갈라 적고, 답에만 결과를 적는다", () => {
    const turns: TutorTurn[] = [];
    let now: TutorNow = open();
    const go = (
      act: Parameters<typeof turnOf>[1],
      reply: Parameters<typeof turnOf>[2],
    ) => {
      const next = turnOf(now, act, reply);
      turns.push(next.turn);
      now = next;
    };
    go(passing, { useMaterial: "c1", isCheck: true });
    go(stuck, {});
    go(fitting, { done: true });
    go((view) => talk(view, "왜 그래요?"), {});
    go((view) => practising(view, "new"), { useMaterial: "n1" });
    go((view) => talk(view, "이 말이 뭐예요?"), {});
    expect(turns).toMatchObject([
      {
        turnNo: 1,
        segment: "teach",
        inputKind: "seen",
        deskKind: "story",
        materialId: "m1",
        sentenceId: null,
        result: null,
        helped: null,
        output: { desk: { id: "c1" }, isCheck: true },
      },
      {
        turnNo: 2,
        segment: "check",
        inputKind: "stuck",
        materialId: "c1",
        result: "dontKnow",
        helped: false,
      },
      {
        turnNo: 3,
        segment: "check",
        inputKind: "answer",
        materialId: "c1",
        result: "aided",
        helped: true,
        output: { done: true },
      },
      {
        turnNo: 4,
        segment: "ask",
        inputKind: "talk",
        input: { kind: "talk", text: "왜 그래요?" },
        result: null,
        helped: null,
      },
      {
        turnNo: 5,
        segment: "extra_new",
        inputKind: "practice",
        batchNo: 1,
        result: null,
      },
      { turnNo: 6, segment: "extra_new", inputKind: "talk", batchNo: 1 },
    ]);
    expect(turns.map((t) => t.noReply)).toEqual(Array(6).fill(null));
    // 문장 찾기에서 고른 문장만 적는다
    const { stage } = source.lesson.materials.find((m) => m.id === "c1") ?? {};
    expect(turns[2]?.sentenceId).toBe(
      stage?.kind === "find" ? stage.find?.answerId : null,
    );
    expect(turns[1]?.checkKind).not.toBeNull();
    // 한 행은 그대로 JSON 이 된다
    expect(JSON.parse(JSON.stringify(turns))).toEqual(turns);
  });

  it("응답 없이 넘어간 입력도 까닭과 함께 한 행으로 남는다", () => {
    const first = open();
    const asked = ask(first, passing(viewOf(first)));
    const hold = { lessonId: "lesson-1", turn: 1, round: 1 };
    const failed = engine.stall(source, asked.state, "failed", 0);
    const { turn } = engine.skip(source, failed.state, hold);
    expect(turn).toMatchObject({
      turnNo: 1,
      inputKind: "seen",
      output: null,
      noReply: "failed",
    });
    const closed = engine.close(
      source,
      { state: asked.state, peeks: [] },
      "stale",
    );
    expect(closed.turn).toMatchObject({ turnNo: 1, noReply: "stale" });
  });
});

describe("판이 달라 이을 수 없는 수업에 남은 입력", () => {
  it("보관한 입력이 있으면 결과 없이 적고, 없거나 꼴이 다르면 적지 않는다", () => {
    const first = open();
    expect(engine.leftoverOf(first.state)).toBeNull();
    const now = turnOf(first, passing, { useMaterial: "c1" });
    const { state } = ask(now, fitting(viewOf(now)));
    expect(engine.leftoverOf(state)).toMatchObject({
      turnNo: 2,
      segment: "teach",
      inputKind: "answer",
      materialId: "c1",
      output: null,
      noReply: "version",
      result: null,
      helped: null,
    });
    const other = structuredClone(state) as unknown as {
      chain: { held: { input: { kind: string } } };
    };
    other.chain.held.input.kind = "unknown";
    expect(engine.leftoverOf(other as unknown as typeof state)).toBeNull();
    expect(engine.leftoverOf({} as unknown as typeof state)).toBeNull();
  });
});
