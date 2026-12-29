// 듣기 요약(clientListen)을 받는 서버 입구 다섯이 꼴이 맞지 않는 요약만 비우고 요청은 받는다(13절 C301 보완 1 — 새 칸을 싣는 배포보다 앞서는 되돌림의
// 바닥). 바른 요약과 요약 없는 요청은 그대로다. 저장된 행까지는 통합 시험(talk-discard-listen)이 본다.
import { describe, expect, it } from "vitest";
import { parseTalkAttemptInput } from "@/core/conversation/attempt";
import {
  type ClientListen,
  clientListenRowOf,
} from "@/core/conversation/client-listen";
import { parseAttemptInput } from "@/core/session/attempt";
import { saveLessonFollowAlong } from "@/server/conversation";
import { KoHelpRequestSchema } from "@/server/conversation/ko-help";
import type { TalkServerDeps } from "@/server/conversation/state";
import { parseTalkTurnRequest } from "@/server/conversation/turn";

const MARK = "ZEBRA";
const SESSION = "00000000-0000-4000-8000-000000000001";
const entry = { o: "result", by: "silence", d: 4000, snd: true } as const;
const good: ClientListen = {
  br: "iPad Safari 27.0",
  r3d: false,
  listens: [entry],
  mf: 0,
};
/** 이 코드가 받지 않는 요약: 모르는 칸(항목 · 요약 · tv 안) · 틀린 값 · 요약이 아닌 것. */
const BAD: Record<string, unknown> = {
  "항목의 모르는 칸": { ...good, listens: [{ ...entry, zz: MARK }] },
  "tv 의 모르는 칸": {
    ...good,
    listens: [{ ...entry, tv: { p: "ai", zz: MARK } }],
  },
  "요약의 모르는 칸": { ...good, zz: MARK },
  "틀린 값": { ...good, listens: [{ ...entry, d: -1 }] },
  "요약이 아닌 글": MARK,
  "빈 값": null,
};

const talkAttempt = {
  v: 1,
  kind: "talk-wrapup",
  step: "final",
  target: "fan",
  heard: ["fan"],
  failures: 1,
  index: 0,
};
const sessionAttempts: Record<string, object> = {
  "repeat-word": { heard: ["a"], failures: 0 },
  "repeat-sentence": { heard: ["a"], failures: 0 },
  question: { heard: ["a"], failures: 0 },
  together: { index: 0, tries: [{ heard: "a" }] },
  "writing-own-repeat": { skipped: "no_mic" },
  "own-speak": { heard: ["a"] },
};
const turnBody = {
  sessionId: SESSION,
  clientAttemptId: "turn-1",
  input: { mode: "speech", text: "I'm good." },
  hint: { opened: 0, heard: [] },
};
const koBody = {
  sessionId: SESSION,
  clientAttemptId: "ko-1",
  question: "사과가 영어로 뭐예요?",
  hint: { opened: 0 },
};

/** 입구 하나: 요약을 실은 요청을 읽은 값. */
const DOORS: Record<
  string,
  { base: object; parse: (raw: unknown) => object | undefined }
> = {
  "회화 시도": {
    base: talkAttempt,
    parse: (raw) => parseTalkAttemptInput(raw),
  },
  ...Object.fromEntries(
    Object.entries(sessionAttempts).map(([kind, content]) => [
      `수업 시도 ${kind}`,
      {
        base: { v: 2, kind, step: "final", ...content },
        parse: (raw: unknown) => parseAttemptInput(raw),
      },
    ]),
  ),
  "회화 턴": {
    base: turnBody,
    parse: (raw) => {
      const parsed = parseTalkTurnRequest(raw);
      return parsed?.kind === "child" ? parsed.request : undefined;
    },
  },
  "한국어 질문": {
    base: koBody,
    parse: (raw) => KoHelpRequestSchema.safeParse(raw).data,
  },
};

describe("듣기 요약을 받는 입구(C301 보완 1)", () => {
  for (const [name, { base, parse }] of Object.entries(DOORS)) {
    it(`${name}: 꼴이 맞지 않는 요약은 비우고 나머지는 요약 없는 요청과 같게 받는다`, () => {
      const plain = parse(base);
      expect(plain).toEqual(base);
      for (const [why, clientListen] of Object.entries(BAD)) {
        const out = parse({ ...base, clientListen });
        expect(out, why).toEqual(base);
        expect(JSON.stringify(out), why).not.toContain(MARK);
        expect(JSON.stringify(out), why).toBe(JSON.stringify(plain));
      }
    });

    it(`${name}: 바른 요약은 보낸 그대로 읽힌다`, () => {
      const body = { ...base, clientListen: good };
      expect(parse(body)).toEqual(body);
    });
  }

  it("회화 턴: 비운 요약은 아이 행에 '모름'의 출처만 남긴다", () => {
    const rowOf = (input: object) => {
      const parsed = parseTalkTurnRequest({
        ...turnBody,
        input,
        clientListen: BAD["항목의 모르는 칸"],
      });
      if (parsed?.kind !== "child") throw new Error("턴을 받지 않았다");
      const { request } = parsed;
      return clientListenRowOf(request.input, request.clientListen);
    };
    expect(rowOf({ mode: "speech", text: "I'm good." })).toBeNull();
    expect(rowOf({ mode: "dont_know", nospeech: true })).toEqual({
      src: "nospeech",
    });
  });

  it("수업 시도: 판 1 시도는 요약 없이 지금처럼 읽히고, 요약을 실으면 지금처럼 거절된다", () => {
    const v1 = { v: 1, kind: "repeat-word", step: "final", heard: ["a"] };
    const input = { ...v1, failures: 0 };
    expect(parseAttemptInput(input)).toEqual(input);
    expect(parseAttemptInput({ ...input, clientListen: good })).toBeUndefined();
  });

  it("요약을 받지 않는 종류와 요약 밖의 틀린 칸은 지금처럼 거절된다", () => {
    const listening = { v: 2, kind: "listening", step: "final", tries: [1] };
    expect(
      parseAttemptInput({ ...listening, clientListen: good }),
    ).toBeUndefined();
    for (const { base, parse } of Object.values(DOORS))
      expect(parse({ ...base, zz: MARK })).toBeUndefined();
  });

  it("따라 말하기 저장: 요약의 꼴 때문에 거절하지 않고, 다른 칸이 틀리면 지금처럼 거절한다", async () => {
    // 꼴 검사를 지나면 DB 를 부른다 — 던지는 가짜 DB 라 '꼴이 틀림(invalid)'과 '저장 못 함(unavailable)'으로 갈린다
    const deps = {
      db: new Proxy(
        {},
        {
          get() {
            throw new Error("DB 를 부름");
          },
        },
      ),
      now: () => new Date(0),
    } as unknown as TalkServerDeps;
    const body = {
      sessionId: SESSION,
      clientAttemptId: "follow-1",
      segment: "prep",
      index: 0,
      target: "apple",
      heard: ["apple"],
      failures: 0,
    };
    const reasonOf = async (raw: object) => {
      const out = await saveLessonFollowAlong(raw, deps);
      return out.ok ? "ok" : out.reason;
    };
    expect(await reasonOf(body)).toBe("unavailable");
    expect(await reasonOf({ ...body, clientListen: good })).toBe("unavailable");
    for (const [why, clientListen] of Object.entries(BAD))
      expect(await reasonOf({ ...body, clientListen }), why).toBe(
        "unavailable",
      );
    expect(await reasonOf({ ...body, index: -1 })).toBe("invalid");
  });
});
