// 서버 합성의 Google 몫(읽어 주기 AI 음성 묶음 다 — plan 정한 것 6 · '서버 인증 값' · 접점 바): 인증 값 읽기 · JWT 서명 · 접근 토큰과 인스턴스
// 메모리 · 합성 하나의 본문 칸과 실패 갈래 · 주소. 가짜 Google(fetch 주입)만 부른다. 통합 시험이 이 기기에서 돌지 않아 단위로 먼저 본다.
import { beforeEach, describe, expect, it } from "vitest";
import {
  accessTokenOf,
  fakeGoogleBaseOf,
  readTtsCredentials,
  resetTtsTokenCache,
  signedAssertion,
  tokenUrlOf,
} from "@/server/tts/credentials";
import {
  callResultOfFailure,
  failureOfGoogleStatus,
  recordResultOf,
  synthesisBodyOf,
  synthesizeOnce,
  synthesizeUrlOf,
} from "@/server/tts/google";
import {
  createFakeGoogle,
  FAKE_AUDIO,
  FAKE_CLIENT_EMAIL,
  FAKE_TOKEN_SECONDS,
  FAKE_TOKEN_URI,
} from "../fixtures/tts/fake-google";

const fake = createFakeGoogle();
const env = { GOOGLE_TTS_CREDENTIALS: fake.credentialsJson };
const T0 = Date.parse("2026-12-04T10:00:00+09:00");
const MS = 1000;
/** 시험 값: 서버가 토큰 · 합성을 기다리는 상한(설정 tts.timeout_ms 자리). */
const TIMEOUT_MS = 200;
/** 늦음 시험의 짧은 상한(시험 값). */
const SHORT_TIMEOUT_MS = 20;
const monotonic = () => performance.now();

beforeEach(() => {
  resetTtsTokenCache();
  fake.synthCalls.length = 0;
  fake.tokenCalls.length = 0;
});

describe("인증 값 읽기", () => {
  it("AC-N32 인증 값: GOOGLE_TTS_CREDENTIALS 가 없거나 비었거나 JSON · 칸이 틀리면 없음이다", () => {
    expect(readTtsCredentials({})).toBeNull();
    expect(readTtsCredentials({ GOOGLE_TTS_CREDENTIALS: "  " })).toBeNull();
    expect(
      readTtsCredentials({ GOOGLE_TTS_CREDENTIALS: "{not json" }),
    ).toBeNull();
    const parsed = JSON.parse(fake.credentialsJson);
    for (const drop of ["client_email", "private_key", "token_uri"]) {
      const broken = { ...parsed };
      delete broken[drop];
      expect(
        readTtsCredentials({ GOOGLE_TTS_CREDENTIALS: JSON.stringify(broken) }),
      ).toBeNull();
    }
  });

  it("AC-N32 인증 값: 키 파일 내용 그대로면 칸 셋을 읽고 다른 칸은 읽지 않는다", () => {
    const creds = readTtsCredentials(env);
    expect(creds).toEqual({
      clientEmail: FAKE_CLIENT_EMAIL,
      privateKey: fake.privateKeyPem,
      tokenUri: FAKE_TOKEN_URI,
    });
  });

  it("AC-N32 가짜 주소: GOOGLE_TTS_BASE_URL 은 배포(VERCEL_ENV) 밖에서만 읽는다", () => {
    const base = "http://127.0.0.1:9999/";
    expect(fakeGoogleBaseOf({ GOOGLE_TTS_BASE_URL: base })).toBe(
      "http://127.0.0.1:9999",
    );
    expect(
      fakeGoogleBaseOf({ GOOGLE_TTS_BASE_URL: base, VERCEL_ENV: "preview" }),
    ).toBeUndefined();
    const creds = readTtsCredentials(env);
    if (!creds) throw new Error("creds");
    expect(
      tokenUrlOf(creds, {
        VERCEL_ENV: "production",
        GOOGLE_TTS_BASE_URL: base,
      }),
    ).toBe(FAKE_TOKEN_URI);
    expect(
      synthesizeUrlOf("global", {
        VERCEL_ENV: "preview",
        GOOGLE_TTS_BASE_URL: base,
      }),
    ).toBe("https://texttospeech.googleapis.com/v1/text:synthesize");
  });
});

describe("JWT · 접근 토큰", () => {
  it("AC-N32 JWT: RS256 으로 서명하고 주장은 메일 · 범위 · 받는 곳 · 한 시간 수명이다", async () => {
    const creds = readTtsCredentials(env);
    if (!creds) throw new Error("creds");
    const assertion = signedAssertion(creds, {
      audience: FAKE_TOKEN_URI,
      nowMs: T0,
    });
    expect(assertion.split(".")).toHaveLength(3);
    const token = await accessTokenOf(creds, {
      env,
      fetch: fake.fetch,
      nowMs: T0,
      timeoutMs: TIMEOUT_MS,
    });
    expect(token).toEqual({ ok: true, token: "fake-token-1", fresh: true });
    expect(fake.tokenCalls).toHaveLength(1);
    const [call] = fake.tokenCalls;
    expect(call?.signatureValid).toBe(true);
    expect(call?.claims).toMatchObject({
      iss: FAKE_CLIENT_EMAIL,
      aud: FAKE_TOKEN_URI,
      scope: "https://www.googleapis.com/auth/cloud-platform",
    });
    const claims = call?.claims as { iat: number; exp: number };
    expect(claims.exp - claims.iat).toBe(3600);
  });

  it("AC-28l 토큰: 인스턴스 메모리에 두고 다시 받지 않다가(fresh 거짓) 끝나기 가까우면 새로 받는다", async () => {
    const creds = readTtsCredentials(env);
    if (!creds) throw new Error("creds");
    const opts = { env, fetch: fake.fetch, timeoutMs: TIMEOUT_MS };
    expect(await accessTokenOf(creds, { ...opts, nowMs: T0 })).toMatchObject({
      fresh: true,
    });
    expect(
      await accessTokenOf(creds, { ...opts, nowMs: T0 + 60 * MS }),
    ).toMatchObject({
      ok: true,
      fresh: false,
    });
    expect(fake.tokenCalls).toHaveLength(1);
    // 수명 끝 직전(갱신 여유 안)이면 새로 받는다
    const nearEnd = T0 + (FAKE_TOKEN_SECONDS - 60) * MS;
    expect(
      await accessTokenOf(creds, { ...opts, nowMs: nearEnd }),
    ).toMatchObject({
      ok: true,
      fresh: true,
    });
    expect(fake.tokenCalls).toHaveLength(2);
  });

  it("AC-28j 토큰 실패 갈래: 400 · 401 · 403 은 계정, 429 는 한도, 5xx 는 서버, 연결 끊김은 연결이다", async () => {
    const creds = readTtsCredentials(env);
    if (!creds) throw new Error("creds");
    const opts = { env, fetch: fake.fetch, nowMs: T0, timeoutMs: TIMEOUT_MS };
    const cases = [
      [400, "account"],
      [401, "account"],
      [403, "account"],
      [429, "limit"],
      [503, "server"],
    ] as const;
    for (const [status, failure] of cases) {
      fake.queueToken({ kind: "status", status });
      expect(await accessTokenOf(creds, opts)).toEqual({ ok: false, failure });
    }
    fake.queueToken({ kind: "network-error" });
    expect(await accessTokenOf(creds, opts)).toEqual({
      ok: false,
      failure: "connection",
    });
    // 틀린 개인 키는 서명 단계에서 계정 갈래(Google 을 부르지 않음)
    const before = fake.tokenCalls.length;
    expect(
      await accessTokenOf({ ...creds, privateKey: "not a key" }, opts),
    ).toEqual({ ok: false, failure: "account" });
    expect(fake.tokenCalls).toHaveLength(before);
  });
});

describe("합성 하나", () => {
  const input = {
    text: "Hi Sky! How are you today?",
    voice: "en-US-Test-HD-One",
    lang: "en-US",
    rate: 0.8,
    encoding: "mp3",
  } as const;
  const opts = (timeoutMs = TIMEOUT_MS) => ({
    token: "fake-token-1",
    url: synthesizeUrlOf("global", {}),
    fetch: fake.fetch,
    timeoutMs,
    monotonic,
  });

  it("AC-28d Google 본문: 칸은 글 · 목소리 이름 · 언어 · 빠르기 · 소리 형식뿐이다", async () => {
    const result = await synthesizeOnce(input, opts());
    expect(result.ok).toBe(true);
    if (result.ok) expect(new Uint8Array(result.audio)).toEqual(FAKE_AUDIO);
    expect(fake.synthCalls).toHaveLength(1);
    const [call] = fake.synthCalls;
    expect(call?.body).toEqual({
      input: { text: input.text },
      voice: { languageCode: "en-US", name: "en-US-Test-HD-One" },
      audioConfig: { audioEncoding: "MP3", speakingRate: 0.8 },
    });
    expect(call?.authorization).toBe("Bearer fake-token-1");
    expect(synthesisBodyOf(input)).toEqual(call?.body);
  });

  it("AC-28j 합성 실패 갈래: 401 · 403 계정 · 429 한도 · 5xx 서버 · 400 요청 오류 · 연결 · 늦음 · 소리 없는 답", async () => {
    const cases = [
      [{ kind: "status", status: 401 }, "account"],
      [{ kind: "status", status: 403 }, "account"],
      [{ kind: "status", status: 429 }, "limit"],
      [{ kind: "status", status: 500 }, "server"],
      [{ kind: "status", status: 400 }, "rejected"],
      [{ kind: "network-error" }, "connection"],
      [{ kind: "bad-body" }, "bad_audio"],
    ] as const;
    for (const [reply, failure] of cases) {
      fake.queueSynth(reply);
      const result = await synthesizeOnce(input, opts());
      expect(result).toMatchObject({ ok: false, failure });
    }
    fake.queueSynth({ kind: "hang" });
    expect(await synthesizeOnce(input, opts(SHORT_TIMEOUT_MS))).toMatchObject({
      ok: false,
      failure: "timeout",
    });
  });

  it("AC-28j 갈래 → 셈 · 기록: 연결 · 서버 · 소리 없는 답은 오류, 계정 · 요청 오류는 기록에서 오류 행이다", () => {
    expect(callResultOfFailure("connection")).toBe("error");
    expect(callResultOfFailure("server")).toBe("error");
    expect(callResultOfFailure("bad_audio")).toBe("error");
    expect(callResultOfFailure("account")).toBe("account");
    expect(callResultOfFailure("rejected")).toBe("rejected");
    expect(callResultOfFailure("timeout")).toBe("timeout");
    expect(callResultOfFailure("limit")).toBe("limit");
    expect(recordResultOf("account")).toBe("error");
    expect(recordResultOf("rejected")).toBe("error");
    expect(recordResultOf("ok")).toBe("ok");
    expect(failureOfGoogleStatus(404)).toBe("rejected");
  });

  it("AC-28d 주소: global 은 기본 주소, 리전은 '<리전>-' 주소이고 꼴이 틀린 리전 글은 던진다", () => {
    expect(synthesizeUrlOf("global", {})).toBe(
      "https://texttospeech.googleapis.com/v1/text:synthesize",
    );
    expect(synthesizeUrlOf("asia-northeast1", {})).toBe(
      "https://asia-northeast1-texttospeech.googleapis.com/v1/text:synthesize",
    );
    expect(() => synthesizeUrlOf("evil.example/x?", {})).toThrow();
    expect(
      synthesizeUrlOf("global", { GOOGLE_TTS_BASE_URL: "http://127.0.0.1:1" }),
    ).toBe("http://127.0.0.1:1/v1/text:synthesize");
  });
});
