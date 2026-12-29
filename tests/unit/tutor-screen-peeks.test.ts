import { describe, expect, it } from "vitest";
import { initialState } from "@/components/tutor/lesson-state";
import { peekBoxOf, peekTimeOf } from "@/components/tutor/peeks";
import type { LivePeek, LivePeeks } from "@/core/tutor/reading/contract";
import {
  deskOf,
  stalledOf,
  stepOf,
  talkOf,
  viewOf,
  waitingOf,
} from "../fixtures/tutor/screen/views";

const peek = (sentenceId: string, over: Partial<LivePeek> = {}): LivePeek => ({
  deskId: "m1",
  sentenceId,
  afterTurn: 0,
  ...over,
});
/** 보낸 것을 모두 적는 서버. isOk 를 거짓으로 두면 받지 않는다. */
const boxOf = () => {
  const server = { isOk: true, got: [] as LivePeeks[] };
  const box = peekBoxOf(async (body) => {
    server.got.push(body);
    return server.isOk;
  });
  const idsOf = () => server.got.map((b) => b.peeks.map((p) => p.sentenceId));
  return { server, box, idsOf };
};

describe("뜻을 편 그때 알리기", () => {
  it("편 것을 기다리지 않고 바로 보내고, 받은 것은 다시 보내지 않는다", async () => {
    const { server, box, idsOf } = boxOf();
    const told = box.tell("live-1", [peek("s1")]);
    expect(server.got).toEqual([{ lessonId: "live-1", peeks: [peek("s1")] }]);
    await told;
    await box.flush("live-1");
    await box.tell("live-1", [peek("s2")]);
    expect(idsOf()).toEqual([["s1"], ["s2"]]);
  });
  it("보내지 못한 것은 다음 알림과 함께, 펼 때의 차례 그대로 보낸다", async () => {
    const { server, box } = boxOf();
    server.isOk = false;
    await box.tell("live-1", [peek("s1", { afterTurn: 2, waiting: true })]);
    server.isOk = true;
    await box.tell("live-1", [peek("s2", { afterTurn: 3 })]);
    expect(server.got[1]?.peeks).toEqual([
      peek("s1", { afterTurn: 2, waiting: true }),
      peek("s2", { afterTurn: 3 }),
    ]);
    await box.flush("live-1");
    expect(server.got).toHaveLength(2);
  });
  it("입력이나 끝내기 직전에도 보내지 못한 것을 보내고, 또 실패하면 계속 든다", async () => {
    const { server, box, idsOf } = boxOf();
    server.isOk = false;
    await box.tell("live-1", [peek("s1")]);
    await box.flush("live-1");
    server.isOk = true;
    await box.flush("live-1");
    await box.flush("live-1");
    expect(idsOf()).toEqual([["s1"], ["s1"], ["s1"]]);
  });
  it("수업이 바뀌면 버린다. 바뀐 뒤에야 실패를 안 것도 같다", async () => {
    const { server, box, idsOf } = boxOf();
    server.isOk = false;
    await box.tell("live-1", [peek("s1")]);
    const late = box.tell("live-1", [peek("s2")]);
    await box.flush("live-2");
    await late;
    server.isOk = true;
    await box.flush("live-1");
    await box.tell("live-2", [peek("s3")]);
    expect(idsOf()).toEqual([["s1"], ["s1", "s2"], ["s3"]]);
  });
  it("서버의 한도를 지킨다: 한 번에 50개까지, 40글자를 넘는 것은 뺀다", async () => {
    const { box, idsOf } = boxOf();
    const long = "s".repeat(41);
    const many = Array.from({ length: 60 }, (_, i) => `s${i}`);
    await box.tell("live-1", [
      peek(long),
      peek("s1", { deskId: long }),
      peek("s1", { word: long }),
    ]);
    expect(idsOf()).toEqual([]);
    await box.tell(
      "live-1",
      many.map((id) => peek(id)),
    );
    expect(idsOf()).toEqual([many.slice(0, 50), many.slice(50)]);
  });
});

describe("편 때(afterTurn · waiting)", () => {
  const trail = [stepOf(1, deskOf("m1"), talkOf("왜요?"))];
  const at = (over: object) => peekTimeOf({ ...initialState, ...over });
  const sent = { turn: 2, given: { kind: "stuck" as const } };
  it("아이의 차례에는 지난 입력의 차례이고, 기다린다는 칸을 넣지 않는다", () => {
    expect(at({ view: viewOf() })).toStrictEqual({ afterTurn: 0 });
    expect(at({ view: viewOf({ trail }) })).toStrictEqual({ afterTurn: 1 });
  });
  it("보내고 답을 기다리는 동안에는 그 입력의 차례이고, 기다리는 중이라고 적는다", () => {
    const waiting = { afterTurn: 2, waiting: true };
    const view = viewOf({ trail });
    expect(at({ view, sent, isSending: true })).toStrictEqual(waiting);
    const pending = waitingOf(2, talkOf("왜요?"));
    expect(at({ view: { ...view, phase: "teacher", pending } })).toStrictEqual(
      waiting,
    );
    const stalled = stalledOf(2, talkOf("왜요?"));
    expect(
      at({ view: { ...view, phase: "stalled", pending: stalled } }),
    ).toStrictEqual(waiting);
  });
  it("닿지 않아 아이가 다시 내야 하면, 아직 답하기 전이다", () => {
    expect(
      at({ view: viewOf({ trail }), sent, isSending: false }),
    ).toStrictEqual({ afterTurn: 1 });
  });
});
