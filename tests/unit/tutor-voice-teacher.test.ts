import { describe, expect, it } from "vitest";
import {
  type TeacherVoiceAt,
  teacherReaderOf,
} from "@/components/tutor/voice/teacher-voice";
import { settle, voiceKit } from "@/components/tutor/voice/voice-kit";
import {
  ttsRequestOf,
  type VoiceLesson,
} from "@/components/tutor/voice/voice-page";
import type {
  LiveSay,
  LiveSound,
  LiveView,
} from "@/core/tutor/reading/contract";
import { answerOf, stalledOf, viewOf } from "../fixtures/tutor/voice/views";

const talk = (ko: string): LiveSay => ({ type: "talk", ko });
const line = (en: string): LiveSay => ({
  type: "sentence",
  en,
  meaningKo: "읽지 않는 뜻",
  meaningFrom: "material",
});
const rates = { en: 0.85, ko: 1 };
const voice = { mode: "fake", isReady: true, rates } as const;

function readerKit({
  startAt = null,
  ...how
}: Parameters<typeof voiceKit>[0] & { startAt?: number | null } = {}) {
  const kit = voiceKit(how);
  const told: LiveSound[] = [];
  const page = { isHidden: false };
  let start = startAt;
  const reader = teacherReaderOf({
    voice: kit.player,
    tell: (sound) => told.push(sound),
    clock: () => kit.time.now,
    takeStart: () => {
      const at = start;
      start = null;
      return at;
    },
    isHidden: () => page.isHidden,
  });
  const show = async (
    at: Partial<Omit<TeacherVoiceAt, "view">> & { isOn?: boolean },
    view: Partial<LiveView> = {},
  ) => {
    const full = viewOf({ voice, lessonId: "L", ...view });
    reader.update({
      view: full,
      no: full.turn,
      say: full.say,
      isOld: false,
      isOn: true,
      ...at,
    });
    await settle();
  };
  /** 아이가 차례 turn 을 냈다. */
  const give = (turn: number) => show({ no: turn, say: [] });
  /** 선생님의 말이 오는 중이다. */
  const coming = (turn: number, say: LiveSay[], round = 1) =>
    show(
      { no: turn, say },
      {
        phase: "teacher",
        turn: turn - 1,
        pending: { ...stalledOf(turn, answerOf("답")), round, why: null },
      },
    );
  const came = (turn: number, say: LiveSay[]) =>
    show({ no: turn, say }, { phase: "child", turn });
  return { ...kit, reader, told, page, show, give, coming, came };
}

describe("선생님의 말을 스스로 읽기", () => {
  it("한국어 말과 영어 문장을 앱의 끝점에 맞는 꼴로, 서버가 준 빠르기와 세션 id 로 청한다", () => {
    const lesson = { lessonId: "L", rates };
    const same = { teacher: "mina", kind: "made", sessionId: "L" };
    expect(ttsRequestOf({ text: "안녕.", lang: "ko" }, lesson)).toEqual({
      ...same,
      text: "안녕.",
      use: "teacher_ko",
      lang: "ko-KR",
      rate: 1,
    });
    expect(ttsRequestOf({ text: "Hi.", lang: "en" }, lesson)).toEqual({
      ...same,
      text: "Hi.",
      use: "teacher_en",
      lang: "en-US",
      rate: 0.85,
    });
  });
  it("부모가 고른 미나의 목소리가 있을 때만 그 후보를 함께 보낸다(13절 C362)", () => {
    const hi = { text: "Hi.", lang: "en" } as const;
    const lesson = { lessonId: "L", rates };
    const plain = ttsRequestOf(hi, lesson);
    expect(
      ttsRequestOf(hi, { ...lesson, voices: { mina: "leda", leo: "fenrir" } }),
    ).toEqual({ ...plain, voice: "leda" });
    const none: VoiceLesson["voices"][] = [undefined, {}, { leo: "fenrir" }];
    for (const voices of none)
      expect(JSON.stringify(ttsRequestOf(hi, { ...lesson, voices }))).toBe(
        JSON.stringify(plain),
      );
    expect(plain).not.toHaveProperty("voice");
  });
  it("'~을 보다'의 물결표는 소리로 보내지 않고, 수 사이의 것은 둔다", () => {
    const textOf = (text: string) =>
      ttsRequestOf({ text, lang: "ko" }, { lessonId: "L", rates }).text;
    expect(textOf("look at 은 '~을 보다'예요.")).toBe(
      "look at 은 '을 보다'예요.",
    );
    expect(textOf("by 는 '~ 옆에서'예요.")).toBe("by 는 '옆에서'예요.");
    expect(textOf("~거든요")).toBe("거든요");
    expect(textOf("3~5개를 골라요.")).toBe("3~5개를 골라요.");
    // 풀어 쓴 한글(NFD)도 모아 쓴 글로 보낸다
    expect(textOf(" 읽어요. ".normalize("NFD"))).toBe("읽어요.");
  });
  it("수업을 여는 첫 말을 '수업 시작'을 누른 때부터 재어 읽는다", async () => {
    const kit = readerKit({ startAt: 10 });
    kit.time.now = 60;
    await kit.show({ say: [talk("안녕하세요."), line("He runs.")] });
    expect(kit.live()).toEqual(["안녕하세요."]);
    await kit.plays[0]?.end();
    await kit.plays[1]?.end();
    expect(kit.asked).toEqual(["안녕하세요.", "He runs."]);
    expect(kit.told).toMatchObject([
      { lessonId: "L", kind: "say", turn: 0, round: 0, requestMs: 50 },
    ]);
    expect(kit.told[0]?.result).toBe("ended");
    // 같은 말이 다시 그려져도 다시 읽지 않는다
    await kit.show({ say: [talk("안녕하세요."), line("He runs.")] });
    expect(kit.plays).toHaveLength(2);
  });
  it("줄이 오는 대로 뒤에 이어 읽고, 응답이 다 온 뒤에 한 번 알린다", async () => {
    const kit = readerKit();
    kit.time.now = 100;
    await kit.give(1);
    kit.time.now = 400;
    await kit.coming(1, [talk("하나예요.")]);
    expect(kit.live()).toEqual(["하나예요."]);
    await kit.plays[0]?.end();
    expect(kit.told).toEqual([]);
    await kit.coming(1, [talk("하나예요."), line("Two.")]);
    expect(kit.live()).toEqual(["Two."]);
    const all = [talk("하나예요."), line("Two."), talk("셋이에요.")];
    await kit.came(1, all);
    await kit.plays[1]?.end();
    expect(kit.live()).toEqual(["셋이에요."]);
    await kit.plays[2]?.end();
    expect(kit.told).toMatchObject([
      { turn: 1, round: 1, parts: 3, played: 3, requestMs: 300 },
    ]);
    await kit.came(1, all);
    expect(kit.plays).toHaveLength(3);
  });
  it("아이가 입력을 내면 읽던 말을 멈추고, 남은 줄을 버린다", async () => {
    const kit = readerKit({ startAt: 0 });
    await kit.show({ say: [talk("하나예요. 둘이에요.")] });
    await kit.give(1);
    expect(kit.live()).toEqual([]);
    expect(kit.told).toMatchObject([{ turn: 0, result: "stopped" }]);
  });
  it("아이가 누른 소리가 말을 끊으면, 뒤에 온 줄도 읽지 않는다", async () => {
    const kit = readerKit();
    await kit.give(1);
    await kit.coming(1, [talk("하나예요.")]);
    kit.player.tap("s1", [{ text: "I eat.", lang: "en" }], kit.onEnd);
    await kit.came(1, [talk("하나예요."), talk("둘이에요.")]);
    expect(kit.live()).toEqual(["I eat."]);
    await kit.plays.at(-1)?.end();
    expect(kit.live()).toEqual([]);
    expect(kit.told).toMatchObject([{ turn: 1, result: "stopped" }]);
  });
  it("앞에서 다 한 말로 돌아온 것은 읽지 않고, 받다 만 말은 멈춘다", async () => {
    const kit = readerKit({ startAt: 0 });
    const old = [talk("앞의 말이에요.")];
    await kit.show({ say: old });
    await kit.plays[0]?.end();
    await kit.give(1);
    await kit.coming(1, [talk("받다 만 말이에요.")]);
    await kit.show({ no: 0, say: old, isOld: true }, { phase: "stalled" });
    expect(kit.live()).toEqual([]);
    expect(kit.plays).toHaveLength(2);
    // 다시 물어보면 같은 차례의 둘째 부름으로 읽는다
    kit.time.now = 1000;
    await kit.give(1);
    kit.time.now = 1200;
    await kit.coming(1, [talk("다시 한 말이에요.")], 2);
    await kit.came(1, [talk("다시 한 말이에요.")]);
    await kit.plays.at(-1)?.end();
    expect(kit.told.map((t) => [t.turn, t.round, t.result])).toEqual([
      [0, 0, "ended"],
      [1, 1, "stopped"],
      [1, 2, "ended"],
    ]);
    expect(kit.told[2]?.requestMs).toBe(200);
  });
  it("새로 고쳐 되살린 수업의 지난 말은 읽지 않고, 다음 말부터 읽는다", async () => {
    const kit = readerKit();
    await kit.came(3, [talk("지난 말이에요.")]);
    expect(kit.asked).toEqual([]);
    expect(kit.told).toEqual([]);
    await kit.give(4);
    await kit.came(4, [talk("새 말이에요.")]);
    expect(kit.live()).toEqual(["새 말이에요."]);
  });
  it("보낸 것을 서버가 받지 않아 앞의 말로 돌아오면 다시 읽지 않고, 다음에 누른 때부터 잰다", async () => {
    const kit = readerKit({ startAt: 0 });
    const say = [talk("첫 말이에요.")];
    await kit.show({ say });
    await kit.give(1);
    await kit.show({ say });
    expect(kit.plays).toHaveLength(1);
    kit.time.now = 500;
    await kit.give(1);
    kit.time.now = 510;
    await kit.came(1, [talk("다음 말이에요.")]);
    await kit.plays.at(-1)?.end();
    expect(kit.told.at(-1)).toMatchObject({ turn: 1, requestMs: 10 });
  });
  it("막힌 때에는 blocked 로 한 번 알리고 뒤의 줄도 읽지 않는다", async () => {
    const kit = readerKit({ isAwake: false });
    await kit.coming(2, [talk("하나예요.")]);
    kit.player.wake();
    await kit.came(2, [talk("하나예요."), talk("둘이에요.")]);
    expect(kit.asked).toEqual([]);
    expect(kit.told).toMatchObject([{ turn: 2, result: "blocked" }]);
  });
  it("쪽이 숨은 동안 온 말은 읽지 않고, 다시 보여도 뒤늦게 읽지 않는다. 다음 말부터 읽는다", async () => {
    const kit = readerKit();
    await kit.give(1);
    kit.page.isHidden = true;
    await kit.coming(1, [talk("하나예요.")]);
    kit.page.isHidden = false;
    const all = [talk("하나예요."), talk("둘이에요.")];
    await kit.coming(1, all);
    await kit.came(1, all);
    await kit.came(1, all);
    expect(kit.asked).toEqual([]);
    expect(kit.told).toMatchObject([
      { turn: 1, round: 1, parts: 2, played: 0, result: "stopped" },
    ]);
    await kit.give(2);
    await kit.came(2, [talk("셋이에요.")]);
    expect(kit.live()).toEqual(["셋이에요."]);
  });
  it("소리가 꺼져 있으면 청하지 않고, 말이 다 온 뒤에 muted 로 한 번 알린다", async () => {
    const kit = readerKit({ startAt: 0 });
    const say = [talk("하나예요. 둘이에요.")];
    await kit.show({ say, isOn: false });
    await kit.show({ say, isOn: true });
    expect(kit.asked).toEqual([]);
    expect(kit.told).toMatchObject([
      { turn: 0, round: 0, parts: 2, played: 0, result: "muted" },
    ]);
  });
  it("소리를 낼 수 없는 서버와 voice 칸이 없는 옛 서버에는 아무것도 청하지 않는다", async () => {
    for (const voice of [
      { mode: "off", isReady: false, rates },
      { mode: "real", isReady: false, rates },
      undefined,
    ] as const) {
      const kit = readerKit({ startAt: 0 });
      await kit.show({ say: [talk("안녕하세요.")] }, { voice });
      expect(kit.asked).toEqual([]);
      expect(kit.told).toEqual([]);
    }
  });
});
