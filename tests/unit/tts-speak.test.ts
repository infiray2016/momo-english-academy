// 합성 끝점 처리(읽어 주기 AI 음성 묶음 다 — plan 정한 것 4 · 5 · 접점 바, 정본 6.1 '읽어 주기 합성'): 403 · 413 · 400 과 그때 Google 0,
// 'AI 음성 쉬는 중' · 인증 값 없음은 503 '쉬는 중'(Google 0, 상태 그대로), 성공은 소리 바이트, 실패 갈래별 답, 응답 뒤 기록 한 행(글 없음)과
// 상태 판정, 답 · 기록 · 로그에 글 · 이름 · 인증 값 없음. DB 몫(store · status)은 메모리 가짜로 바꾼다 — 실제 표에 닿는 몫은
// tests/integration/tts-speak.test.ts 가 본다(이 기기에서 통합 시험이 돌지 않아 처리 길을 단위로 먼저 본다).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  TTS_STATUS_CLEAR,
  type TtsStatus,
  ttsStatusAfterCall,
  ttsStatusAfterChars,
} from "@/core/tts/down";
import { TTS_TEXT_MAX_CHARS } from "@/core/tts/path";
import { allowedTtsRates } from "@/core/tts/rate";
import type { TtsRosterTeacher } from "@/core/tts/voice";
import type { Db } from "@/server/db";
import { resetTtsTokenCache } from "@/server/tts/credentials";
import type { TtsCallInsert, TtsServerConfig } from "@/server/tts/store";
import { testSettingValues } from "../fixtures/settings";
import { createFakeGoogle, FAKE_AUDIO } from "../fixtures/tts/fake-google";

const mem = vi.hoisted(() => ({
  rows: [] as unknown[],
  status: undefined as unknown,
  config: undefined as unknown,
  configReads: 0,
  /** 기록 넣기 · 상태 판정을 던지게 하는 자리(검토 rev-da M-2 — 하나가 실패해도 다른 하나는 한다). */
  insertError: null as Error | null,
  statusError: null as Error | null,
}));

vi.mock("@/server/access/guard", () => ({
  isSameOrigin: (request: Request) => {
    const origin = request.headers.get("origin");
    const host = request.headers.get("host");
    return !!origin && !!host && new URL(origin).host === host;
  },
  requireAccess: async () => {},
}));
vi.mock("@/server/tts/store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/tts/store")>()),
  cachedTtsConfig: async () => {
    mem.configReads += 1;
    return mem.config;
  },
  insertTtsCall: async (_db: unknown, row: unknown) => {
    if (mem.insertError) throw mem.insertError;
    mem.rows.push(row);
  },
  ttsDayChars: async (_db: unknown, day: string) =>
    (mem.rows as TtsCallInsert[])
      .filter(
        (r) => r.learningDay === day && r.result === "ok" && r.use !== "probe",
      )
      .reduce((n, r) => n + r.chars, 0),
}));
vi.mock("@/server/tts/status", () => ({
  cachedTtsStatus: async () => mem.status,
  noteTtsCallResult: async (
    _db: unknown,
    { result, at, rules }: { result: never; at: Date; rules: never },
  ) => {
    if (mem.statusError) throw mem.statusError;
    mem.status = ttsStatusAfterCall(
      mem.status as TtsStatus,
      { result, at },
      rules,
    );
    return mem.status;
  },
  noteTtsDayChars: async (
    _db: unknown,
    { dayChars, at, rules }: { dayChars: number; at: Date; rules: never },
  ) => {
    mem.status = ttsStatusAfterChars(
      mem.status as TtsStatus,
      { dayChars, at },
      rules,
    );
    return mem.status;
  },
}));

const { handleTtsSpeak } = await import("@/server/tts/speak");
const { ttsServerConfigOf } = await import("@/server/tts/store");

/** 지어낸 목소리 이름(앱 코드 밖 시험 값 — 언어 몫만 맞으면 된다). */
const ROSTER: TtsRosterTeacher[] = [
  {
    key: "mina",
    voice: {
      ai: { chirp3_hd: { en: "en-US-Test-HD-Mina", ko: "ko-KR-Test-HD-Mina" } },
    },
  },
  {
    key: "leo",
    voice: {
      ai: { chirp3_hd: { en: "en-US-Test-HD-Leo", ko: "ko-KR-Test-HD-Leo" } },
    },
  },
];
const NOW = new Date("2026-12-04T19:00:00+09:00");
/** 지어낸 호칭(실제 아이 이름이 아니다). */
const CALL_NAME = "Sky";
const TEXT = `Hi ${CALL_NAME}! What did you eat today?`;

const fake = createFakeGoogle();
const settingValues = testSettingValues();
const read = (key: string) => settingValues[key];
const config = (): TtsServerConfig => ttsServerConfigOf(read, ROSTER);
const rate13 = () => allowedTtsRates("teacher_en", config().rateInputs)[0] ?? 0;

let scheduled: Promise<unknown>[] = [];
const fakeDb = {} as Db;
const deps = (
  env: Record<string, string | undefined> = {
    GOOGLE_TTS_CREDENTIALS: fake.credentialsJson,
  },
) => ({
  db: fakeDb,
  fetch: fake.fetch,
  env,
  now: () => NOW,
  roster: () => ROSTER,
  schedule: (task: () => Promise<unknown>) => {
    scheduled.push(task());
  },
});
const settle = () => Promise.all(scheduled);

function req(body: unknown, headers: Record<string, string> = {}) {
  return new Request("http://localhost/api/tts/speak", {
    method: "POST",
    headers: {
      origin: "http://localhost",
      host: "localhost",
      "content-type": "application/json",
      ...headers,
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}
const good = (over: Record<string, unknown> = {}) => ({
  text: TEXT,
  use: "teacher_en",
  lang: "en-US",
  teacher: "mina",
  rate: rate13(),
  kind: "named",
  ...over,
});

const logs: string[] = [];
beforeEach(() => {
  mem.rows = [];
  mem.status = TTS_STATUS_CLEAR;
  mem.config = config();
  mem.configReads = 0;
  mem.insertError = null;
  mem.statusError = null;
  scheduled = [];
  logs.length = 0;
  fake.synthCalls.length = 0;
  fake.tokenCalls.length = 0;
  resetTtsTokenCache();
  for (const level of ["log", "info", "warn", "error", "debug"] as const) {
    vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
      logs.push(args.map(String).join(" "));
    });
  }
});
afterEach(() => {
  vi.restoreAllMocks();
});

/** 답 · 기록 · 로그 어디에도 보낸 글 · 호칭 · 인증 값 조각이 없는가. */
function expectNoLeak(texts: string[]) {
  const secret = JSON.parse(fake.credentialsJson) as { private_key: string };
  const keyBody = secret.private_key.split("\n")[1] ?? "";
  for (const text of texts) {
    expect(text).not.toContain(CALL_NAME);
    expect(text).not.toContain("eat today");
    expect(text).not.toContain(keyBody);
    expect(text).not.toContain("fake-token");
  }
}

describe("합성 끝점 앞머리", () => {
  it("AC-28d 끝점: 같은 출처가 아니면 403 이고 Google 호출 0 · 기록 0", async () => {
    const response = await handleTtsSpeak(
      req(good(), { origin: "http://evil.test" }),
      deps(),
    );
    expect(response.status).toBe(403);
    await settle();
    expect(fake.calls()).toBe(0);
    expect(mem.rows).toHaveLength(0);
  });

  it("AC-28d 끝점: 본문이 상한을 넘으면 413(머리글이면 본문을 읽기 전에) 이고 Google 호출 0", async () => {
    const big = req(good(), { "content-length": "1000000" });
    const read = vi.spyOn(big, "text");
    expect((await handleTtsSpeak(big, deps())).status).toBe(413);
    expect(read).not.toHaveBeenCalled();
    const long = req(good({ text: "a".repeat(5000) }));
    expect((await handleTtsSpeak(long, deps())).status).toBe(413);
    expect(fake.calls()).toBe(0);
  });

  it("AC-28d 끝점: 글 길이 상한 안의 한국어 글은 본문 크기 머리글(바이트)이 글자 수보다 커도 413 이 아니다", async () => {
    const koRate = allowedTtsRates("teacher_ko", config().rateInputs)[0];
    const body = JSON.stringify(
      good({
        use: "teacher_ko",
        lang: "ko-KR",
        rate: koRate,
        text: "가".repeat(TTS_TEXT_MAX_CHARS),
        kind: "fixed",
      }),
    );
    const bytes = Buffer.byteLength(body, "utf8");
    // 바이트 수는 글자 수 상한의 두 배(고치기 전 머리글 견줌의 값)를 넘는다
    expect(bytes).toBeGreaterThan(2 * TTS_TEXT_MAX_CHARS);
    const response = await handleTtsSpeak(
      req(body, { "content-length": String(bytes) }),
      deps(),
    );
    expect(response.status).toBe(200);
    expect(fake.synthCalls).toHaveLength(1);
  });

  it("AC-28d 끝점: 허용 밖의 쓰임 · 언어 · 빠르기 · 선생님 · 칸이면 400 이고 Google 호출 0 · 기록 0", async () => {
    const bad = [
      "not json",
      good({ use: "probe" }),
      good({ use: "material" }), // 글 자료 목소리가 비어 있다(켜는 판 3 앞)
      good({ lang: "ko-KR" }), // 영어 목소리에 한국어
      good({ lang: "fr-FR" }),
      good({ rate: 0.77 }),
      good({ rate: 3 }),
      good({ teacher: "tori" }),
      good({ teacher: undefined }),
      good({ kind: "other" }),
      good({ text: "" }),
      good({ text: "   " }),
      good({ name: CALL_NAME }), // 받지 않는 칸
      good({ sessionId: "not-a-uuid" }),
    ];
    for (const body of bad) {
      const response = await handleTtsSpeak(req(body), deps());
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ t: "invalid" });
    }
    await settle();
    expect(fake.calls()).toBe(0);
    expect(mem.rows).toHaveLength(0);
  });
});

describe("합성 끝점 길", () => {
  it("AC-28a 끝점: 목소리 이름은 서버가 명단과 계열로 정하고 소리 바이트를 그대로 돌려준다(Google 본문은 칸 다섯)", async () => {
    const response = await handleTtsSpeak(
      req(good({ teacher: "leo" })),
      deps(),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("audio/mpeg");
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(FAKE_AUDIO);
    expect(fake.synthCalls).toHaveLength(1);
    expect(fake.synthCalls[0]?.body).toEqual({
      input: { text: TEXT },
      voice: { languageCode: "en-US", name: "en-US-Test-HD-Leo" },
      audioConfig: { audioEncoding: "MP3", speakingRate: rate13() },
    });
  });

  it("AC-28l 끝점: 응답 뒤에 기록 한 행(글 없음 · 두 시간 칸 · 갈래 · 글자 수 · 고정 글만 열쇠)을 남긴다", async () => {
    const answered = await handleTtsSpeak(req(good()), deps());
    // 응답이 나간 때 기록은 아직 응답 뒤 작업에 있다
    expect(answered.status).toBe(200);
    await settle();
    expect(mem.rows).toHaveLength(1);
    const row = mem.rows[0] as TtsCallInsert;
    expect(row).toMatchObject({
      use: "teacher_en",
      textKind: "named",
      family: "chirp3_hd",
      voice: "en-US-Test-HD-Mina",
      lang: "en-US",
      encoding: "mp3",
      chars: TEXT.length,
      cacheKey: null,
      result: "ok",
      errorCode: null,
      tokenFresh: true,
      learningDay: "2026-12-04",
      profileId: null,
      sessionId: null,
    });
    expect(typeof row.googleMs).toBe("number");
    expect(typeof row.prepMs).toBe("number");
    // 고정 글은 열쇠를 남기고 토큰은 메모리의 것을 쓴다
    await handleTtsSpeak(
      req(good({ text: "Good job!", kind: "fixed" })),
      deps(),
    );
    await settle();
    const fixed = mem.rows[1] as TtsCallInsert;
    expect(fixed.cacheKey).toMatch(/^[0-9a-f]{64}$/);
    expect(fixed.tokenFresh).toBe(false);
    await handleTtsSpeak(
      req(good({ text: "You said pizza.", kind: "made" })),
      deps(),
    );
    await settle();
    expect((mem.rows[2] as TtsCallInsert).cacheKey).toBeNull();
    expectNoLeak(mem.rows.map((r) => JSON.stringify(r)));
  });

  it("AC-28k 끝점: 호칭 든 글을 거르지 않고 보내되 답 · 기록 · 로그에 글 · 호칭 · 인증 값이 없다(실패 길 포함)", async () => {
    const answers: string[] = [];
    fake.queueSynth({ kind: "status", status: 500 }, { kind: "network-error" });
    for (let i = 0; i < 3; i += 1) {
      const response = await handleTtsSpeak(req(good()), deps());
      answers.push(
        response.headers.get("content-type")?.startsWith("audio")
          ? "audio"
          : await response.text(),
      );
    }
    fake.queueToken({ kind: "status", status: 401 });
    resetTtsTokenCache();
    const tokenFail = await handleTtsSpeak(req(good()), deps());
    answers.push(await tokenFail.text());
    await settle();
    expect(fake.synthCalls[0]?.body).toMatchObject({ input: { text: TEXT } });
    expectNoLeak([
      ...answers,
      ...logs,
      ...mem.rows.map((r) => JSON.stringify(r)),
    ]);
    expect(logs.length).toBeGreaterThan(0);
  });

  it("AC-28j 끝점 실패 답: 서버 · 연결 오류 502 · 한도 429 · 늦음 504 · 계정 502, 다시 부르지 않는다", async () => {
    const cases = [
      [{ kind: "status", status: 503 }, 502, "error"],
      [{ kind: "network-error" }, 502, "error"],
      [{ kind: "status", status: 429 }, 429, "limit"],
      [{ kind: "status", status: 403 }, 502, "error"],
    ] as const;
    for (const [reply, status, t] of cases) {
      mem.status = TTS_STATUS_CLEAR;
      fake.queueSynth(reply);
      const before = fake.synthCalls.length;
      const response = await handleTtsSpeak(req(good()), deps());
      expect(response.status).toBe(status);
      expect(await response.json()).toEqual({ t });
      expect(fake.synthCalls.length - before).toBe(1);
    }
    // 늦음: 서버 상한(tts.timeout_ms + 글자 수 × tts.timeout_ms_per_char)을 짧게 둔 설정
    mem.status = TTS_STATUS_CLEAR;
    mem.config = ttsServerConfigOf(
      (key) =>
        key === "tts.timeout_ms"
          ? 1
          : key === "tts.timeout_ms_per_char"
            ? 0
            : read(key),
      ROSTER,
    );
    fake.queueSynth({ kind: "hang" });
    const slow = await handleTtsSpeak(req(good()), deps());
    expect(slow.status).toBe(504);
    expect(await slow.json()).toEqual({ t: "timeout" });
    await settle();
    expect(
      (mem.rows as TtsCallInsert[]).map((r) => [r.result, r.errorCode]),
    ).toEqual([
      ["error", "server"],
      ["error", "connection"],
      ["limit", "limit"],
      ["error", "account"],
      ["timeout", "timeout"],
    ]);
  });

  it("AC-28j 'AI 음성 쉬는 중': 쉬는 동안 503 '쉬는 중'이고 Google 호출 0 · 기록은 쉬는 중 행이며 상태를 바꾸지 않는다", async () => {
    const resting: TtsStatus = {
      ...TTS_STATUS_CLEAR,
      resting: true,
      reason: "outage",
      startedAt: NOW,
      nextCheckAt: new Date(NOW.getTime() + 5 * 60_000),
    };
    mem.status = resting;
    const response = await handleTtsSpeak(req(good()), deps());
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ t: "resting" });
    await settle();
    expect(fake.calls()).toBe(0);
    expect(mem.rows).toMatchObject([
      { result: "resting", errorCode: "outage", googleMs: null },
    ]);
    expect(mem.status).toBe(resting);
  });

  it("AC-N33 인증 값 없음: 503 '쉬는 중'으로 답해 수업은 기기 음성으로 가고, Google 호출 0 · 상태 그대로 · 기록은 config 갈래", async () => {
    for (const env of [
      {},
      { GOOGLE_TTS_CREDENTIALS: "" },
      { GOOGLE_TTS_CREDENTIALS: "{broken" },
    ]) {
      const response = await handleTtsSpeak(req(good()), deps(env));
      expect(response.status).toBe(503);
      expect(await response.json()).toEqual({ t: "resting" });
    }
    await settle();
    expect(fake.calls()).toBe(0);
    expect(mem.status).toEqual(TTS_STATUS_CLEAR);
    expect((mem.rows as TtsCallInsert[]).map((r) => r.errorCode)).toEqual([
      "config",
      "config",
      "config",
    ]);
  });

  it("AC-28j 끝점: 서로 다른 때의 실패가 ai.down_after_failures 번이면 쉬는 중이 되고 다음 요청은 Google 을 부르지 않는다", async () => {
    const gapMs = config().downRules.failureGapMs;
    const times = [0, 1, 2].map(
      (i) => new Date(NOW.getTime() + i * (gapMs + 1000)),
    );
    for (const at of times) {
      fake.queueSynth({ kind: "status", status: 500 });
      await handleTtsSpeak(req(good()), { ...deps(), now: () => at });
      await settle();
    }
    expect(mem.status).toMatchObject({ resting: true, reason: "outage" });
    const before = fake.calls();
    const response = await handleTtsSpeak(req(good()), {
      ...deps(),
      now: () => times[2] ?? NOW,
    });
    expect(response.status).toBe(503);
    expect(fake.calls()).toBe(before);
  });

  it("AC-28l 안전 상한: 그 학습일 글자 수가 tts.safety_daily_chars 에 닿으면 응답 뒤에 'AI 음성 쉬는 중'(safety_chars)이 된다", async () => {
    mem.config = ttsServerConfigOf(
      (key) => (key === "tts.safety_daily_chars" ? TEXT.length * 2 : read(key)),
      ROSTER,
    );
    await handleTtsSpeak(req(good()), deps());
    await settle();
    expect(mem.status).toMatchObject({ resting: false });
    await handleTtsSpeak(req(good()), deps());
    await settle();
    expect(mem.status).toMatchObject({ resting: true, reason: "safety_chars" });
    const third = await handleTtsSpeak(req(good()), deps());
    expect(third.status).toBe(503);
    expect(fake.synthCalls).toHaveLength(2);
  });

  it("AC-28j 응답 뒤 작업: 기록 넣기가 실패해도 상태 판정(실패 셈 · 성공 되돌림)은 하고, 로그는 단계와 오류 이름뿐이다", async () => {
    // 오류 글에 보낸 글이 섞여도(DB 오류는 SQL 과 값을 싣는다) 로그에 옮기지 않는다
    const insertError = new Error(`insert failed: ${TEXT}`);
    insertError.name = "DrizzleQueryError";
    mem.insertError = insertError;
    fake.queueSynth({ kind: "status", status: 500 });
    expect((await handleTtsSpeak(req(good()), deps())).status).toBe(502);
    await settle();
    expect(mem.rows).toHaveLength(0);
    expect(mem.status).toMatchObject({ resting: false, failures: 1 });
    expect((await handleTtsSpeak(req(good()), deps())).status).toBe(200);
    await settle();
    expect(mem.status).toEqual(TTS_STATUS_CLEAR);
    expect(logs.some((l) => l.includes("DrizzleQueryError"))).toBe(true);
    expectNoLeak(logs);
    expect(logs.join("\n")).not.toContain("insert failed");
  });

  it("AC-28j 응답 뒤 작업: 상태 판정이 실패해도 기록 한 행은 남고, 로그는 단계와 오류 이름뿐이다", async () => {
    const statusError = new Error(`update failed: ${TEXT}`);
    statusError.name = "DrizzleQueryError";
    mem.statusError = statusError;
    fake.queueSynth({ kind: "status", status: 500 });
    expect((await handleTtsSpeak(req(good()), deps())).status).toBe(502);
    await settle();
    expect(mem.rows).toMatchObject([{ result: "error", errorCode: "server" }]);
    expect(mem.status).toEqual(TTS_STATUS_CLEAR);
    expect(logs.some((l) => l.includes("DrizzleQueryError"))).toBe(true);
    expectNoLeak(logs);
    expect(logs.join("\n")).not.toContain("update failed");
  });

  it("AC-28c 한국어 줄: teacher_ko 는 선생님의 한국어 목소리와 speech.rate_ko × tts.rate_factor_ko 빠르기만 받는다", async () => {
    const koRate = allowedTtsRates("teacher_ko", config().rateInputs)[0];
    const ok = await handleTtsSpeak(
      req(
        good({
          use: "teacher_ko",
          lang: "ko-KR",
          rate: koRate,
          text: "천천히 말해 볼까요?",
          kind: "fixed",
        }),
      ),
      deps(),
    );
    expect(ok.status).toBe(200);
    expect(fake.synthCalls.at(-1)?.body).toMatchObject({
      voice: { languageCode: "ko-KR", name: "ko-KR-Test-HD-Mina" },
    });
    const wrongRate = await handleTtsSpeak(
      req(good({ use: "teacher_ko", lang: "ko-KR", rate: 0.5 })),
      deps(),
    );
    expect(wrongRate.status).toBe(400);
  });

  it("AC-28p 계열 바꿈: tts.voice_family 만 바꾼 설정이면 같은 요청이 새 계열의 목소리 이름으로 간다", async () => {
    const roster: TtsRosterTeacher[] = ROSTER.map((t) => ({
      ...t,
      voice: {
        ai: {
          ...t.voice.ai,
          other_hd: { en: `en-US-Other-${t.key}`, ko: `ko-KR-Other-${t.key}` },
        },
      },
    }));
    mem.config = ttsServerConfigOf(
      (key) => (key === "tts.voice_family" ? "other_hd" : read(key)),
      roster,
    );
    const response = await handleTtsSpeak(req(good()), deps());
    expect(response.status).toBe(200);
    expect(fake.synthCalls.at(-1)?.body).toMatchObject({
      voice: { name: "en-US-Other-mina" },
    });
    await settle();
    expect(mem.rows).toMatchObject([
      { family: "other_hd", voice: "en-US-Other-mina" },
    ]);
  });
});

describe("상태 판정의 쓰기", () => {
  /** 행 읽기만 되는 가짜 DB: 잠금 트랜잭션을 열면 센다(검토 rev-da M-3 — 성공이고 처음 상태면 열지 않는다). */
  function readOnlyDb(rows: unknown[]) {
    const seen = { transactions: 0 };
    const db = {
      select: () => ({
        from: () => ({ where: () => ({ limit: async () => rows }) }),
      }),
      transaction: async () => {
        seen.transactions += 1;
        throw new Error("locked write");
      },
    } as unknown as Db;
    return { db, seen };
  }
  const statusRow = (over: Partial<TtsStatus>) => ({
    id: 1,
    ...TTS_STATUS_CLEAR,
    ...over,
  });

  it("AC-28j 상태 판정: 성공이고 행이 없거나 이미 처음 상태면 행을 잠그고 쓰지 않는다(판정은 처음 상태 그대로)", async () => {
    const actual = await vi.importActual<typeof import("@/server/tts/status")>(
      "@/server/tts/status",
    );
    const rules = config().downRules;
    for (const rows of [[], [statusRow({})]]) {
      const { db, seen } = readOnlyDb(rows);
      const after = await actual.noteTtsCallResult(db, {
        result: "ok",
        at: NOW,
        rules,
        nowMs: NOW.getTime(),
      });
      expect(after).toEqual(TTS_STATUS_CLEAR);
      expect(seen.transactions).toBe(0);
    }
    // 실패 셈이 남은 행 · 실패 결과는 지금처럼 잠그고 판정한다
    for (const [rows, result] of [
      [[statusRow({ failures: 1, lastFailureAt: NOW })], "ok"],
      [[], "error"],
    ] as const) {
      const { db, seen } = readOnlyDb([...rows]);
      await expect(
        actual.noteTtsCallResult(db, {
          result,
          at: NOW,
          rules,
          nowMs: NOW.getTime(),
        }),
      ).rejects.toThrow("locked write");
      expect(seen.transactions).toBe(1);
    }
    expect(actual.isTtsStatusClear(TTS_STATUS_CLEAR)).toBe(true);
    expect(
      actual.isTtsStatusClear({ ...TTS_STATUS_CLEAR, lastFailureAt: NOW }),
    ).toBe(false);
  });
});
