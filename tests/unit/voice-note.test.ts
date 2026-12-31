// 회화 화면의 목소리 기록(13절 C363, 04절 parent_alerts 의 종류 voice_note, 정본 11절 AC-31q): 규격 · 보내는 함수 · 끝점의 답. 한 행을 넣는 몫과
// 알림 수에서 빠지는 것은 통합 시험(integration/voice-note)이 본다.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const stage = vi.hoisted(() => ({
  sameOrigin: true,
  record: vi.fn((_note: unknown, _deps: unknown) => Promise.resolve(true)),
}));
vi.mock("@/server/access/guard", () => ({
  requireAccess: () => Promise.resolve(),
  isSameOrigin: () => stage.sameOrigin,
}));
vi.mock("@/server/alerts/voice-note", () => ({
  recordVoiceNote: stage.record,
}));
vi.mock("@/server/clock", () => ({ now: () => new Date(0) }));

import { POST } from "@/app/api/voice-note/route";
import { MIC_BROWSER_MAX } from "@/core/profile/start";
import { type VoiceNote, VoiceNoteSchema } from "@/core/tts/voice-note";
import {
  createVoiceNoter,
  holdVoiceNoter,
  VOICE_NOTE_PATH,
} from "@/lib/tts/voice-note";

const S = "11111111-1111-4111-8111-111111111111";
const NOTE = {
  s: S,
  did: "silent",
  why: "timeout",
  ae: "running",
  br: "iPad Safari 27.0",
} as const;

describe("목소리 기록 규격", () => {
  it("AC-31q 세션 id · 한 일 · 까닭 · 소리 출력 상태 · 기기 이름만 받고, 글 · 이름 칸이나 목록 밖 값은 받지 않는다", () => {
    expect(VoiceNoteSchema.parse(NOTE)).toEqual(NOTE);
    for (const bad of [
      { ...NOTE, text: "I like apples" },
      { ...NOTE, name: "Momo" },
      { ...NOTE, s: "s-1" },
      { ...NOTE, did: "played" },
      { ...NOTE, why: "because" },
      { ...NOTE, ae: "asleep" },
      { ...NOTE, br: "" },
      { ...NOTE, br: "x".repeat(MIC_BROWSER_MAX + 1) },
    ])
      expect(VoiceNoteSchema.safeParse(bad).success).toBe(false);
  });

  it("AC-31q 까닭은 open_ai 에만 없어도 된다", () => {
    const { why: _why, ...plain } = NOTE;
    expect(
      VoiceNoteSchema.safeParse({ ...plain, did: "open_ai" }).success,
    ).toBe(true);
    for (const did of ["open_device", "silent", "press", "reload", "guide"])
      expect(VoiceNoteSchema.safeParse({ ...plain, did }).success, did).toBe(
        false,
      );
  });
});

describe("보내는 함수", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("AC-31q 같은 일 · 같은 까닭은 한 번만 보내고, 까닭이 다르면 따로 보낸다. 보내는 꼴은 규격에 맞는다", () => {
    const posted: VoiceNote[] = [];
    const noter = createVoiceNoter({
      sessionId: S,
      browser: "x".repeat(MIC_BROWSER_MAX + 50),
      post: (note) => {
        posted.push(note);
        return Promise.resolve();
      },
    });
    noter.note({ did: "open_ai" });
    noter.note({ did: "open_ai", ae: "running" });
    noter.note({ did: "silent", why: "timeout" });
    noter.note({ did: "silent", why: "timeout" });
    noter.note({ did: "silent", why: "error", ae: "running" });
    expect(posted.map((n) => [n.did, n.why])).toEqual([
      ["open_ai", undefined],
      ["silent", "timeout"],
      ["silent", "error"],
    ]);
    for (const note of posted)
      expect(VoiceNoteSchema.safeParse(note).success).toBe(true);
  });

  it("AC-31q 쪽이 바뀌어도 끊기지 않게 keepalive 로 보내고, 거절 · 던짐을 삼킨다", async () => {
    const fetched = vi.fn((_url: string, _init: RequestInit) =>
      Promise.reject(new TypeError("offline")),
    );
    vi.stubGlobal("fetch", fetched);
    createVoiceNoter({ sessionId: S, browser: "iPad" }).note({
      did: "reload",
      why: "mic",
    });
    await Promise.resolve();
    expect(fetched).toHaveBeenCalledTimes(1);
    expect(fetched.mock.calls[0]?.[0]).toBe(VOICE_NOTE_PATH);
    expect(fetched.mock.calls[0]?.[1]).toMatchObject({
      method: "POST",
      keepalive: true,
    });
    const broken = createVoiceNoter({
      sessionId: S,
      browser: "iPad",
      post: () => {
        throw new Error("no fetch");
      },
    });
    expect(() => broken.note({ did: "open_ai" })).not.toThrow();
  });

  it("AC-31q 틀을 그 자리에서 다시 그리면 같은 화면이라 '화면을 엶'을 다시 보내지 않고, 화면을 떠났다가 다시 열면 보낸다", () => {
    vi.useFakeTimers();
    const posted: string[] = [];
    const hold = () =>
      holdVoiceNoter({
        sessionId: S,
        browser: "iPad",
        post: (note) => {
          posted.push(note.did);
          return Promise.resolve();
        },
      });
    const first = hold();
    first.note({ did: "open_ai" });
    first.release();
    const again = hold();
    again.note({ did: "open_ai" });
    vi.runAllTimers();
    expect(posted).toEqual(["open_ai"]);
    again.release();
    vi.runAllTimers();
    const later = hold();
    later.note({ did: "open_ai" });
    expect(posted).toEqual(["open_ai", "open_ai"]);
    later.release();
    vi.runAllTimers();
  });
});

describe("끝점 POST /api/voice-note", () => {
  const send = (body: string) =>
    POST(
      new Request("http://test.local/api/voice-note", {
        method: "POST",
        body,
      }) as Parameters<typeof POST>[0],
    );
  beforeEach(() => {
    stage.sameOrigin = true;
    stage.record.mockReset();
    stage.record.mockResolvedValue(true);
  });

  it("AC-31q 규격에 맞으면 넣고 204, 규격 밖 · 깨진 몸통은 400, 긴 몸통은 413, 다른 출처는 403 이며 셋은 넣지 않는다", async () => {
    expect((await send(JSON.stringify(NOTE))).status).toBe(204);
    expect(stage.record).toHaveBeenCalledTimes(1);
    expect(stage.record.mock.calls[0]?.[0]).toEqual(NOTE);
    stage.record.mockClear();
    expect((await send(JSON.stringify({ ...NOTE, text: "hi" }))).status).toBe(
      400,
    );
    expect((await send("{")).status).toBe(400);
    expect((await send("x".repeat(2001))).status).toBe(413);
    stage.sameOrigin = false;
    expect((await send(JSON.stringify(NOTE))).status).toBe(403);
    expect(stage.record).not.toHaveBeenCalled();
  });

  it("C378 못 들은 듣기도 같은 끝점이 받고, 칸을 다 채운 요약도 길이에 걸리지 않으며, 글이 섞이면 400 이다", async () => {
    const ms = 600_000;
    const l = {
      o: "error:language-not-supported",
      by: "stall-after-stop",
      d: ms,
      as: ms,
      snd: false,
      fr: ms,
      tc: ms,
      pe: ms,
      ss: ms,
      rs: 100,
      ts: "speaking",
      te: "timeout",
      hid: false,
      dc: {
        ...{ g: "discard", sr: false, as: ms, d: ms, s0: ms, s1: ms, w: ms },
        ...{ np: 1000, n: 1000, qa: ms, ql: false },
      },
      ...{ k0: ms, ks: ms, kd: ms, kn: 1000, cf: 0.55, na: 100, int: false },
      ...{ mx: false, lg: "ko-KR" },
      tv: { p: "ai", ac: "interrupted", ck: false, dn: 1000, dr: "recover" },
      ...{ fn: 10_000, sn: 10_000, sc: true, hm: ms, os: ms, ov: true, be: ms },
      ...{ dt: "0a1b2c3d", at: 1_798_702_572_000 },
    };
    const note = { s: S, did: "unheard", br: "x".repeat(MIC_BROWSER_MAX), l };
    expect((await send(JSON.stringify(note))).status).toBe(204);
    expect(stage.record.mock.calls[0]?.[0]).toEqual(note);
    stage.record.mockClear();
    const leaky = { ...note, l: { ...l, text: "I like apples" } };
    expect((await send(JSON.stringify(leaky))).status).toBe(400);
    expect(stage.record).not.toHaveBeenCalled();
  });

  it("AC-31q DB 오류면 503 이고 로그에는 오류의 갈래 이름만 남긴다", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    stage.record.mockRejectedValue(new Error(`insert failed ${S}`));
    expect((await send(JSON.stringify(NOTE))).status).toBe(503);
    const written = log.mock.calls.flat().join(" ");
    expect(written).toContain("목소리 기록 실패");
    expect(written).not.toContain(S);
    log.mockRestore();
  });
});
