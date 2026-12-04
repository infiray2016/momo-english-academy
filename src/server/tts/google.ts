import "server-only";
// Google Cloud Text-to-Speech 일괄 합성 하나(읽어 주기 AI 음성 spec 설계 9 · plan 정한 것 6, 13절 C223 · C228).
// REST text:synthesize 만 부른다(스트리밍 · SSML 없음). 보내는 본문은 글 · 목소리 이름 · 언어 · 빠르기 · 소리 형식뿐이다(AC-28d —
// 이름 · 세션 · 기기 정보 같은 다른 칸을 싣지 않는다). 실패한 호출을 다시 부르지 않는다(다시 요청은 기기가 차례가 온 때 한 번 한다).
// 답의 글 · 오류 본문은 읽어 남기지 않고 갈래만 돌려준다.
import { z } from "zod";
import type { TtsCallResult } from "@/core/tts/down";
import { TTS_ENCODING_INFO, type TtsEncoding } from "@/core/tts/settings";
import {
  fakeGoogleBaseOf,
  type TokenFailure,
  type TtsEnv,
} from "./credentials";

/** 리전이 global 일 때의 합성 주소(Google 규약 값). */
const GLOBAL_HOST = "texttospeech.googleapis.com";
/** 리전 끝점 이름 꼴('<리전>-texttospeech.googleapis.com', Google 규약 — 리전 글은 소문자 · 숫자 · '-' 만 받아 주소에 섞인 다른 글을 막는다). */
const REGION_PATTERN = /^[a-z0-9-]+$/;
const GLOBAL_REGION = "global";
const SYNTHESIZE_PATH = "/v1/text:synthesize";

/** 합성 하나에 보내는 값(이것 말고는 Google 로 가지 않는다). */
export type GoogleSynthesisInput = Readonly<{
  text: string;
  voice: string;
  lang: string;
  rate: number;
  encoding: TtsEncoding;
}>;

/** 합성 실패의 갈래(tts_calls.error_code 의 이름이 된다). */
export type GoogleFailure =
  | "timeout"
  | "connection"
  | "server"
  | "limit"
  | "account"
  | "rejected"
  | "bad_audio";

export type GoogleSynthesisResult =
  | { ok: true; audio: ArrayBuffer; googleMs: number }
  | { ok: false; failure: GoogleFailure; googleMs: number };

/** 토큰 받기 · 합성의 실패 갈래(같은 이름). */
export type TtsFailure = GoogleFailure | TokenFailure;

/** 실패 갈래 → 'AI 음성 쉬는 중' 셈의 결과(core/tts/down). 받은 소리를 쓰지 못한 답(bad_audio)은 서버 오류로 본다. */
export function callResultOfFailure(failure: TtsFailure): TtsCallResult {
  switch (failure) {
    case "timeout":
    case "limit":
    case "account":
    case "rejected":
      return failure;
    default:
      return "error";
  }
}

/** 셈의 결과 → tts_calls.result(계정 · 요청 오류는 오류 행이고 갈래는 error_code 에 남는다). */
export function recordResultOf(
  result: TtsCallResult,
): "ok" | "timeout" | "error" | "limit" {
  if (result === "ok" || result === "timeout" || result === "limit")
    return result;
  return "error";
}

/** 합성 주소.가짜 Google 이 있으면(배포 밖) 그 주소, 아니면 리전에 맞춘 Google 주소다. 리전 글이 꼴에 맞지 않으면 던진다. */
export function synthesizeUrlOf(region: string, env: TtsEnv): string {
  const fake = fakeGoogleBaseOf(env);
  if (fake !== undefined) return `${fake}${SYNTHESIZE_PATH}`;
  if (region === GLOBAL_REGION)
    return `https://${GLOBAL_HOST}${SYNTHESIZE_PATH}`;
  if (!REGION_PATTERN.test(region))
    throw new RangeError("tts.region 의 꼴이 틀렸다");
  return `https://${region}-${GLOBAL_HOST}${SYNTHESIZE_PATH}`;
}

/** Google 로 보내는 본문(칸 다섯만). */
export function synthesisBodyOf(input: GoogleSynthesisInput): unknown {
  return {
    input: { text: input.text },
    voice: { languageCode: input.lang, name: input.voice },
    audioConfig: {
      audioEncoding: TTS_ENCODING_INFO[input.encoding].google,
      speakingRate: input.rate,
    },
  };
}

const SynthesisResponseSchema = z.object({ audioContent: z.string().min(1) });

const HTTP_BAD_REQUEST = 400;
const HTTP_UNAUTHORIZED = 401;
const HTTP_FORBIDDEN = 403;
const HTTP_TOO_MANY = 429;
const HTTP_SERVER_ERROR_MIN = 500;

/** Google 답 상태의 갈래. 401 · 403 은 계정 · 권한, 429 는 한도, 5xx 는 서버, 그 밖의 4xx 는 요청 오류다(장애가 아니다). */
export function failureOfGoogleStatus(status: number): GoogleFailure {
  if (status === HTTP_UNAUTHORIZED || status === HTTP_FORBIDDEN)
    return "account";
  if (status === HTTP_TOO_MANY) return "limit";
  if (status >= HTTP_SERVER_ERROR_MIN) return "server";
  if (status >= HTTP_BAD_REQUEST) return "rejected";
  return "server";
}

/**
 * 합성 하나. timeoutMs(tts.timeout_ms + 글자 수 × tts.timeout_ms_per_char)를 넘기면 끊고 timeout 이다. googleMs 는 보낸 때부터 답을 다
 * 읽은 때까지다(monotonic 시계, 부르는 쪽이 넘김).
 */
export async function synthesizeOnce(
  input: GoogleSynthesisInput,
  {
    token,
    url,
    fetch,
    timeoutMs,
    monotonic,
  }: {
    token: string;
    url: string;
    fetch: typeof globalThis.fetch;
    timeoutMs: number;
    monotonic: () => number;
  },
): Promise<GoogleSynthesisResult> {
  const started = monotonic();
  const elapsed = () => Math.round(monotonic() - started);
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json; charset=utf-8",
      },
      body: JSON.stringify(synthesisBodyOf(input)),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      return {
        ok: false,
        failure: failureOfGoogleStatus(response.status),
        googleMs: elapsed(),
      };
    }
    const parsed = SynthesisResponseSchema.safeParse(await response.json());
    if (!parsed.success)
      return { ok: false, failure: "bad_audio", googleMs: elapsed() };
    const audio = Buffer.from(parsed.data.audioContent, "base64");
    if (audio.length === 0)
      return { ok: false, failure: "bad_audio", googleMs: elapsed() };
    // 받은 바이트 그대로(새 ArrayBuffer 하나로 옮긴다 — Buffer 의 공유 풀을 답에 싣지 않게)
    const bytes = new ArrayBuffer(audio.length);
    new Uint8Array(bytes).set(audio);
    return { ok: true, audio: bytes, googleMs: elapsed() };
  } catch (error) {
    const failure: GoogleFailure =
      error instanceof Error && error.name === "TimeoutError"
        ? "timeout"
        : error instanceof SyntaxError
          ? "bad_audio"
          : "connection";
    return { ok: false, failure, googleMs: elapsed() };
  }
}
