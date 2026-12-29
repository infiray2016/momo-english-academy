// '목소리' 칸의 '듣기'(13절 C362): 두 문장을 이어 읽고, 끝나거나 멈추면 소리 출력을 재우며, 받은 소리를 다시 쓴다. 소리와 요청은 가짜다.
import { describe, expect, it } from "vitest";
import {
  type SampleAsk,
  VOICE_SAMPLE_PATH,
  voiceSampleOf,
} from "@/app/(parent)/parent/settings/voice-sample";
import type { TtsPlayResult } from "@/lib/tts/web-audio";

const LIMITS = { startTimeoutMs: 1000, endExtraMs: 5000, ahead: 4 };
const MINA: SampleAsk = { teacher: "mina", voice: "leda", speed: "slow" };
const LEO: SampleAsk = { teacher: "leo", voice: "puck", speed: "slow" };
const settle = () => new Promise<void>((done) => setTimeout(done, 0));

type Reply = () => Response | Promise<Response>;
/** 소리 대신 요청의 '선생님 언어'를 답한다. reply 를 주면 그 언어에는 그것을 답한다. */
function kitOf(reply: Partial<Record<"en" | "ko", Reply>> = {}) {
  const log: string[] = [];
  const asked: unknown[] = [];
  const signals: AbortSignal[] = [];
  let finish: (result: TtsPlayResult) => void = () => undefined;
  const sample = voiceSampleOf({
    output: {
      wake: (from) => log.push(`깨움 ${from}`),
      whenAwake: async () => true,
      play: (bytes) => {
        const text = new TextDecoder().decode(bytes);
        log.push(text);
        const result = new Promise<TtsPlayResult>((done) => {
          finish = done;
        });
        const end = finish;
        return {
          result,
          stop: () => {
            log.push(`멈춤 ${text}`);
            end("stopped");
          },
        };
      },
    },
    sleep: () => log.push("재움"),
    request: async (path, { body, redirect, signal }) => {
      expect([path, redirect]).toEqual([VOICE_SAMPLE_PATH, "manual"]);
      const ask = JSON.parse(String(body)) as {
        teacher: string;
        lang: "en" | "ko";
      };
      asked.push(ask);
      if (signal) signals.push(signal);
      return (
        (await reply[ask.lang]?.()) ??
        new Response(`${ask.teacher} ${ask.lang}`)
      );
    },
  });
  return {
    ...sample,
    log,
    asked,
    signals,
    /** 지금 나는 소리를 끝낸다. */
    end: async (result: TtsPlayResult = "ended") => {
      finish(result);
      await settle();
    },
  };
}

describe("목소리 듣기", () => {
  it("누름 안에서 깨우고 영어와 한국어를 함께 청해 차례로 읽은 뒤 재운다", async () => {
    const kit = kitOf();
    const reading = kit.play(MINA, "c1", LIMITS);
    expect(kit.log).toEqual(["깨움 gesture"]);
    expect(kit.asked).toEqual([
      { ...MINA, lang: "en", childId: "c1" },
      { ...MINA, lang: "ko", childId: "c1" },
    ]);
    await settle();
    await kit.end();
    await kit.end();
    expect(await reading).toBe("ended");
    expect(kit.log).toEqual(["깨움 gesture", "mina en", "mina ko", "재움"]);
  });

  it("같은 것은 받아 둔 소리로 읽고, 다른 빠르기나 다른 아이이면 새로 받는다", async () => {
    const kit = kitOf();
    const listen = async (ask: SampleAsk, childId: string) => {
      const reading = kit.play(ask, childId, LIMITS);
      await settle();
      await kit.end();
      await kit.end();
      expect(await reading).toBe("ended");
      return kit.asked.length;
    };
    expect(await listen(MINA, "c1")).toBe(2);
    expect(await listen(MINA, "c1")).toBe(2);
    expect(await listen({ ...MINA, speed: "fast" }, "c1")).toBe(4);
    expect(await listen(MINA, "c2")).toBe(6);
  });

  it("멈추면 소리와 요청을 끊고 재우며, 읽는 것이 없을 때는 아무 일도 하지 않는다", async () => {
    const kit = kitOf();
    kit.stop();
    expect(kit.log).toEqual([]);
    const reading = kit.play(MINA, "c1", LIMITS);
    await settle();
    kit.stop();
    expect(await reading).toBe("stopped");
    expect(kit.signals.every((signal) => signal.aborted)).toBe(true);
    expect(kit.log).toEqual([
      "깨움 gesture",
      "mina en",
      "멈춤 mina en",
      "재움",
    ]);
  });

  it("다른 '듣기'를 누르면 앞의 것이 멈추고 새 것만 읽는다. 그 사이에 재우지 않는다", async () => {
    const kit = kitOf();
    const before = kit.play(MINA, "c1", LIMITS);
    await settle();
    const next = kit.play(LEO, "c1", LIMITS);
    await settle();
    expect(await before).toBe("stopped");
    await kit.end();
    await kit.end();
    expect(await next).toBe("ended");
    expect(kit.log).toEqual([
      "깨움 gesture",
      "mina en",
      "멈춤 mina en",
      "깨움 gesture",
      "leo en",
      "leo ko",
      "재움",
    ]);
  });

  const moved = Object.defineProperty(new Response(null), "type", {
    value: "opaqueredirect",
  });
  it.each<[string, Reply, string]>([
    ["쉬는 중", () => new Response(null, { status: 503 }), "failed"],
    ["연결이 끊김", () => Promise.reject(new Error("끊김")), "failed"],
    ["다른 아이", () => new Response(null, { status: 409 }), "other_child"],
    ["부모 세션이 끝남", () => moved, "door"],
  ])("소리를 받지 못하면 까닭을 알리고 재운다: %s", async (_, en, end) => {
    const kit = kitOf({ en });
    expect(await kit.play(MINA, "c1", LIMITS)).toBe(end);
    expect(kit.log).toEqual(["깨움 gesture", "재움"]);
  });

  it("받은 소리를 내지 못하면 실패이고, 받지 못한 문장만 다음에 다시 청한다", async () => {
    let count = 0;
    const kit = kitOf({
      ko: () => {
        count += 1;
        return new Response("ko", { status: count === 1 ? 502 : 200 });
      },
    });
    const first = kit.play(MINA, "c1", LIMITS);
    await settle();
    await kit.end();
    expect(await first).toBe("failed");
    const second = kit.play(MINA, "c1", LIMITS);
    await settle();
    expect(kit.asked).toHaveLength(3);
    await kit.end("start");
    expect(await second).toBe("failed");
    expect(kit.log.at(-1)).toBe("재움");
  });
});
