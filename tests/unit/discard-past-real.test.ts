// 버리는 듣기 차례 기계의 past-real 입력(13절 C292 보완 2 (2)): 층이 쉬는 동안 음성 접점에서 바로 연 듣기를 앞 세션으로 받는다. 부르는 곳은 말하기 ·
// 쓰기 세션의 문(session-discard)뿐이고 회화는 부르지 않는다 — 부르지 않은 길이 그대로인 것은 회화 쪽 시험(discard-flow 등)이 손대지 않은 채 붙잡는다.
import { describe, expect, it } from "vitest";
import {
  type DiscardFlowInput,
  type DiscardStep,
  discardTimesOf,
  startDiscardFlow,
  stepDiscardFlow,
} from "@/core/speech/discard";
import { discardSettingsFrom } from "@/core/speech/discard-settings";
import { speechSettingsFrom } from "@/core/speech/listen";
import { testSettingValues } from "../fixtures/settings";

const values = testSettingValues();
const read = (key: string) => values[key];
const TIMES = discardTimesOf(
  discardSettingsFrom(read),
  speechSettingsFrom(read),
);
/** 못 들은 듣기가 끝난 때 · 아이가 다시 누른 때(ms, 장면 자료). */
const ENDED_AT = 3000;
const PRESSED_AT = 3100;

/** 쪽을 연 뒤 첫 누름까지. */
const opened = () => stepDiscardFlow(startDiscardFlow(TIMES).state, UNLOCK, 0);
const UNLOCK: DiscardFlowInput = { type: "unlock" };
const send = (step: DiscardStep, input: DiscardFlowInput, at: number) =>
  stepDiscardFlow(step.state, input, at);
const acts = (step: DiscardStep) =>
  step.effects.map((e) => e.type).filter((type) => type !== "view");

describe("past-real 입력(C292 보완 2 (2))", () => {
  it("부르면 못 들은 듣기 바로 뒤에 버림이 열리고 다음 누름이 그 버림을 기다리며, 부르지 않으면 버림 없이 곧바로 진짜가 열린다", () => {
    const told = send(opened(), { type: "past-real", kind: "deaf" }, ENDED_AT);
    expect(acts(told)).toEqual(["discard-start"]);
    expect(acts(send(told, { type: "press" }, PRESSED_AT))).not.toContain(
      "real-start",
    );

    const untold = send(opened(), { type: "press" }, PRESSED_AT);
    expect(acts(untold)).toContain("real-start");
    expect(acts(untold)).not.toContain("discard-start");
  });

  it("부른 뒤는 그 듣기가 이 기계에서 열려 같은 때에 끝난 것과 같은 효과 · 같은 깨울 때다", () => {
    for (const kind of ["deaf", "result", "unavailable"] as const) {
      const inside = send(
        send(opened(), { type: "press" }, 0),
        { type: "real-end", kind },
        ENDED_AT,
      );
      const told = send(opened(), { type: "past-real", kind }, ENDED_AT);
      expect(told.state.phase, kind).toBe(inside.state.phase);
      expect(told.wakeAt, kind).toBe(inside.wakeAt);
      expect(acts(told), kind).toEqual(acts(inside));
    }
  });

  it("이미 앞 듣기가 있거나 듣는 중인 기계(처음부터 층을 쓰는 회화의 상태)에서는 아무 일도 하지 않는다", () => {
    const listening = send(opened(), { type: "press" }, 0);
    const after = send(listening, { type: "real-end", kind: "deaf" }, ENDED_AT);
    for (const step of [listening, after]) {
      const next = send(step, { type: "past-real", kind: "deaf" }, PRESSED_AT);
      expect(acts(next)).toEqual([]);
      expect(next.state.phase).toBe(step.state.phase);
      expect(next.wakeAt).toBe(step.wakeAt);
    }
  });
});
