import { describe, expect, it } from "vitest";
import { settle, voiceKit } from "@/components/tutor/voice/voice-kit";
import {
  type Part,
  sentencesOf,
  soundShelfOf,
  splitParts,
} from "@/components/tutor/voice/voice-parts";

const en = (text: string): Part => ({ text, lang: "en" });
const ko = (text: string): Part => ({ text, lang: "ko" });

describe("한국어 줄을 문장으로 나누기", () => {
  it("마침표 · 물음표 · 느낌표 뒤에서 나누고, 글을 빠뜨리지 않는다", () => {
    expect(
      sentencesOf("잘 봤어요! 이 문장을 볼까요? 형이 일어나요. 끝이에요"),
    ).toEqual([
      "잘 봤어요!",
      "이 문장을 볼까요?",
      "형이 일어나요.",
      "끝이에요",
    ]);
  });
  it("한 문장은 그대로 둔다", () => {
    expect(sentencesOf("여기서 wakes up 은 일어난다는 뜻이에요.")).toEqual([
      "여기서 wakes up 은 일어난다는 뜻이에요.",
    ]);
  });
  it("영어 낱말 안의 점과 줄에 든 영어 문장의 끝에서는 나누지 않는다", () => {
    const line = "Mr. Kim 은 7 a.m. 에 일어나요. 다음을 봐요.";
    expect(sentencesOf(line)).toEqual([
      "Mr. Kim 은 7 a.m. 에 일어나요.",
      "다음을 봐요.",
    ]);
    const inside = "He eats an egg. 는 달걀을 먹는다는 뜻이에요.";
    expect(sentencesOf(inside)).toEqual([inside]);
  });
  it("따옴표 안에서 끝난 말은 뒤의 말과 떼지 않는다", () => {
    const line = "'일어나요.' 라고 하면 돼요.";
    expect(sentencesOf(line)).toEqual([line]);
  });
  it("영어 토막은 나누지 않고, 빈 글은 뺀다", () => {
    expect(splitParts([en("I run. I eat."), ko("  "), en("")])).toEqual([
      en("I run. I eat."),
    ]);
  });
});

describe("받은 소리의 표", () => {
  it("크기를 넘으면 오래 쓰지 않은 것부터 빼고, 받지 못한 것은 두지 않는다", async () => {
    const asked: string[] = [];
    const shelf = soundShelfOf(async ({ text }) => {
      asked.push(text);
      return text === "x"
        ? null
        : { bytes: new ArrayBuffer(4), retakes: 0, isPaused: false };
    }, 8);
    const take = async (text: string) => {
      const { sound, isNew } = shelf.take(en(text));
      await sound;
      await settle();
      return isNew;
    };
    await take("a");
    await take("b");
    expect(await take("a")).toBe(false);
    await take("c");
    expect(await take("a")).toBe(false);
    expect(await take("b")).toBe(true);
    await take("x");
    expect(await take("x")).toBe(true);
    // 같은 글이라도 언어가 다르면 다른 소리다
    expect(shelf.take(ko("a")).isNew).toBe(true);
  });
});

describe("재생기", () => {
  it("한 묶음을 나란히 청하고, 앞 토막이 끝난 뒤에 다음 토막을 낸다", async () => {
    const kit = voiceKit();
    kit.player.tap("all", [en("One."), en("Two."), ko("셋. 넷.")], kit.onEnd);
    await settle();
    expect(kit.asked).toEqual(["One.", "Two.", "셋.", "넷."]);
    for (const text of ["One.", "Two.", "셋.", "넷."]) {
      expect(kit.live()).toEqual([text]);
      await kit.plays.at(-1)?.end();
    }
    expect(kit.player.state().playing).toBeNull();
    expect(kit.reports).toMatchObject([
      { result: "ended", parts: 4, played: 4, chars: 12 },
    ]);
  });
  it("긴 묶음은 읽을 토막부터 넷까지만 미리 청한다", async () => {
    const kit = voiceKit();
    const parts = ["a", "b", "c", "d", "e", "f"].map(en);
    kit.player.tap("all", parts, kit.onEnd);
    await settle();
    expect(kit.asked).toHaveLength(4);
    await kit.plays[0]?.end();
    expect(kit.asked).toHaveLength(5);
  });
  it("지금 읽는 토막은 소리가 실제로 난 때부터이고, 다음 토막이 날 때까지 앞 토막으로 남는다", async () => {
    const kit = voiceKit();
    kit.player.tap("say", [ko("하나예요. 둘이에요.")], kit.onEnd);
    await settle();
    expect(kit.player.state()).toMatchObject({ playing: "say", now: null });
    kit.plays[0]?.start();
    expect(kit.player.state().now).toEqual({ key: "say", ...ko("하나예요.") });
    await kit.plays[0]?.end();
    expect(kit.player.state().now?.text).toBe("하나예요.");
    kit.plays[1]?.start();
    expect(kit.player.state().now?.text).toBe("둘이에요.");
    await kit.plays[1]?.end();
    expect(kit.player.state().now).toBeNull();
  });
  it("읽기를 끊으면 아직 오지 않은 요청도 끊어, 이어 눌러도 나가 있는 것이 넷을 넘지 않는다", async () => {
    const kit = voiceKit({ isHeld: true });
    kit.player.tap("all", ["a", "b", "c", "d", "e"].map(en), kit.onEnd);
    await settle();
    expect(kit.outCount()).toBe(4);
    for (const text of ["f", "b"]) {
      kit.player.tap(text, [en(text)], kit.onEnd);
      await settle();
      expect(kit.outCount()).toBe(1);
    }
    // 끊긴 글을 다시 누르면 새로 청하고, 그 소리가 난다
    expect(kit.asked.filter((text) => text === "b")).toHaveLength(2);
    await kit.give("b");
    expect(kit.live()).toEqual(["b"]);
    kit.player.stop();
    expect(kit.outCount()).toBe(0);
    expect(kit.player.state().hasFailed).toBe(false);
  });
  it("새 읽기는 앞 읽기를 끊고, 겹치지 않는다", async () => {
    const kit = voiceKit();
    kit.player.tap("a", [en("A"), en("B")], kit.onEnd);
    await settle();
    kit.player.tap("c", [en("C")], kit.onEnd);
    await settle();
    expect(kit.live()).toEqual(["C"]);
    expect(kit.player.state().playing).toBe("c");
    expect(kit.reports).toMatchObject([{ result: "stopped", played: 0 }]);
  });
  it("소리를 기다리는 동안 끊긴 읽기는, 소리가 늦게 와도 나지 않는다", async () => {
    const kit = voiceKit({ isHeld: true });
    kit.player.tap("a", [en("A")], kit.onEnd);
    await settle();
    kit.player.stop();
    await kit.give("A");
    expect(kit.plays).toHaveLength(0);
    expect(kit.reports).toMatchObject([{ result: "stopped", loadedMs: null }]);
  });
  it("같은 것을 읽는 중에 다시 부르면 멈춘다", async () => {
    const kit = voiceKit();
    kit.player.tap("a", [en("A")], kit.onEnd);
    await settle();
    kit.player.tap("a", [en("A")], kit.onEnd);
    await settle();
    expect(kit.live()).toEqual([]);
    expect(kit.player.state().playing).toBeNull();
    expect(kit.reports).toHaveLength(1);
  });
  it("같은 글은 한 번만 청하고, 받아 둔 소리에는 청한 때가 없다", async () => {
    const kit = voiceKit({ isHeld: true });
    kit.player.tap("a", [en("A"), en("A")], kit.onEnd);
    await kit.give("A");
    await kit.plays[0]?.end();
    await kit.plays[1]?.end();
    kit.player.tap("c", [en("A")], kit.onEnd);
    await settle();
    await kit.plays.at(-1)?.end();
    expect(kit.asked).toEqual(["A"]);
    expect(kit.reports.at(-1)).toMatchObject({
      result: "ended",
      requestMs: null,
      loadedMs: null,
    });
  });
  it("받지 못하면 거기서 끝내고 알린다. 다음 읽기가 나면 알림을 지운다", async () => {
    const kit = voiceKit();
    kit.failing.add("B");
    kit.player.tap("a", [en("A"), en("B"), en("C")], kit.onEnd);
    await settle();
    await kit.plays[0]?.end();
    expect(kit.plays.map((p) => p.text)).toEqual(["A"]);
    expect(kit.player.state()).toMatchObject({
      playing: null,
      hasFailed: true,
    });
    expect(kit.reports).toMatchObject([{ result: "failed", played: 1 }]);
    kit.player.tap("d", [en("D")], kit.onEnd);
    await settle();
    expect(kit.player.state().hasFailed).toBe(true);
    kit.plays.at(-1)?.start();
    expect(kit.player.state().hasFailed).toBe(false);
  });
  it("받은 소리를 풀지 못해도 실패로 끝낸다", async () => {
    const kit = voiceKit();
    kit.player.tap("a", [en("A")], kit.onEnd);
    await settle();
    await kit.plays[0]?.end("decode");
    expect(kit.reports).toMatchObject([{ result: "failed" }]);
  });
  it("누르기 전에 막힌 읽기는 청하지 않고 끝내며, 깨어난 뒤에 뒤늦게 읽지 않는다", async () => {
    const kit = voiceKit({ isAwake: false });
    kit.player.begin("say:0", [ko("안녕하세요.")], 0, kit.onEnd);
    await settle();
    expect(kit.reports).toMatchObject([
      { result: "blocked", parts: 1, requestMs: null, endMs: null },
    ]);
    expect(kit.player.state().isAsleep).toBe(true);
    kit.player.wake();
    await settle();
    expect(kit.player.state().isAsleep).toBe(false);
    expect(kit.asked).toEqual([]);
  });
  it("눌러도 깨어나지 않으면 다시 막혔다고 알린다", async () => {
    const kit = voiceKit({ isAwake: false, canWake: false });
    kit.player.tap("a", [en("A")], kit.onEnd);
    await settle();
    expect(kit.reports).toMatchObject([{ result: "blocked" }]);
    expect(kit.player.state().isAsleep).toBe(true);
  });
  it("때는 기준부터 잰다", async () => {
    const kit = voiceKit({ isHeld: true });
    kit.time.now = 100;
    kit.player.begin("say:1", [en("A")], 40, kit.onEnd).close();
    kit.time.now = 150;
    await kit.give("A");
    kit.time.now = 170;
    kit.plays[0]?.start();
    kit.time.now = 900;
    await kit.plays[0]?.end();
    expect(kit.reports).toEqual([
      {
        parts: 1,
        chars: 1,
        requestMs: 60,
        loadedMs: 110,
        firstSoundMs: 130,
        endMs: 860,
        played: 1,
        retakes: 0,
        pausedParts: 0,
        result: "ended",
      },
    ]);
  });
});

describe("이어서 읽을 것이 있는 읽기(13절 C350)", () => {
  it("앞의 것을 다 읽은 때부터 이름이 바뀌고, 다 난 토막의 수를 그때마다 알린다", async () => {
    const kit = voiceKit();
    const done: number[] = [];
    const tail = { key: "say:1000", parts: [ko("다 읽었어요. 잘했어요.")] };
    const onPart = (played: number) => done.push(played);
    kit.player.tap("all:m1", [en("a"), en("b")], kit.onEnd, { onPart, tail });
    await settle();
    kit.plays[0]?.start();
    await kit.plays[0]?.end();
    expect(done).toEqual([1]);
    expect(kit.player.state().playing).toBe("all:m1");
    kit.plays[1]?.start();
    await kit.plays[1]?.end();
    expect(done).toEqual([1, 2]);
    expect(kit.player.state().playing).toBe("say:1000");
    expect(kit.live()).toEqual(["다 읽었어요."]);
    // 이어서 읽는 말은 그 이름으로 멈춘다
    kit.player.tap("say:1000", tail.parts, kit.onEnd);
    await settle();
    expect(kit.live()).toEqual([]);
    expect(kit.player.state()).toMatchObject({
      playing: null,
      lastResult: "stopped",
    });
    expect(kit.reports).toHaveLength(1);
    expect(kit.reports[0]).toMatchObject({ parts: 4, played: 2 });
  });
});

describe("토막 사이의 틈(13절 C327)", () => {
  it("토막 사이마다 300ms 를 두고, 첫 토막의 앞과 마지막 토막의 뒤에는 두지 않는다", async () => {
    const kit = voiceKit();
    kit.player.tap("all", [en("A"), en("B"), en("C")], kit.onEnd);
    await settle();
    expect(kit.rests).toEqual([]);
    await kit.plays[0]?.end();
    expect(kit.rests).toEqual([300]);
    await kit.plays[1]?.end();
    await kit.plays[2]?.end();
    expect(kit.rests).toEqual([300, 300]);
    expect(kit.reports).toMatchObject([{ result: "ended", played: 3 }]);
  });
  it("틈 동안에는 다음 토막을 내지 않지만, 소리는 미리 청해 둔다", async () => {
    const kit = voiceKit({ isResting: true });
    const parts = ["a", "b", "c", "d", "e"].map(en);
    kit.player.tap("all", parts, kit.onEnd);
    await settle();
    await kit.plays[0]?.end();
    expect(kit.live()).toEqual([]);
    expect(kit.asked).toHaveLength(5);
    await kit.wakeUp();
    expect(kit.live()).toEqual(["b"]);
  });
  it("다음 소리를 기다린 시간은 틈에서 빼고, 이미 지났으면 바로 낸다", async () => {
    const kit = voiceKit({ isHeld: true });
    kit.player.tap("all", [en("A"), en("B"), en("C")], kit.onEnd);
    await kit.give("A");
    kit.time.now = 1000;
    await kit.plays[0]?.end();
    kit.time.now = 1200;
    await kit.give("B");
    expect(kit.rests).toEqual([100]);
    kit.time.now = 2000;
    await kit.plays[1]?.end();
    kit.time.now = 2900;
    await kit.give("C");
    expect(kit.rests).toEqual([100]);
    expect(kit.live()).toEqual(["C"]);
  });
  it("틈에서 누르면 playing 이고 누른 때까지 재며, 멈춘 뒤에 다음 토막이 나지 않는다", async () => {
    const kit = voiceKit({ isResting: true });
    const parts = [en("A"), en("B")];
    const reading = kit.player.begin("say:1", parts, 0, kit.onEnd);
    reading.close();
    await settle();
    kit.time.now = 100;
    kit.plays[0]?.start();
    kit.time.now = 1000;
    await kit.plays[0]?.end();
    kit.time.now = 1150;
    const half = { parts: 2, played: 1, soundMs: 1050 };
    expect(reading.heard()).toEqual({ ...half, state: "playing" });
    kit.player.stop();
    await kit.wakeUp();
    expect(kit.plays).toHaveLength(1);
    expect(kit.reports).toMatchObject([
      { result: "stopped", played: 1, endMs: 1150 },
    ]);
  });
});

describe("다시 받은 소리의 기록(13절 C327)", () => {
  it("다시 받은 횟수는 새로 청한 읽기에만, 쉼이 낀 채로 낸 토막은 낼 때마다 센다", async () => {
    const kit = voiceKit();
    kit.retaken.set("A", { retakes: 1, isPaused: false });
    kit.retaken.set("B", { retakes: 2, isPaused: true });
    for (const key of ["first", "again"]) {
      kit.player.tap(key, [en("A"), en("B")], kit.onEnd);
      await settle();
      for (const _ of [1, 2]) {
        kit.plays.at(-1)?.start();
        await kit.plays.at(-1)?.end();
      }
    }
    expect(kit.reports).toMatchObject([
      { retakes: 3, pausedParts: 1 },
      { retakes: 0, pausedParts: 1 },
    ]);
  });
});
