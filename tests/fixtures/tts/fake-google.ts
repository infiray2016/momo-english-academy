// 가짜 Google(읽어 주기 AI 음성 plan 정한 것 9 · '증명'). 앱 코드(src/)는 이 파일을 가져오지 않는다. 실제 Google 을 부르지 않는다.
// 서버의 fetch 자리에 끼우는 가짜다: 토큰 주소(키의 token_uri 또는 '<가짜 주소>/token')는 JWT 주장의 서명을 공개 키로 확인하고 토큰을 주고,
// 합성 주소(':synthesize' 로 끝남)는 정한 답(소리 · 상태 · 연결 끊김 · 늦음 · 깨진 답)을 차례대로 낸다. 받은 요청을 모두 남긴다.
// 서비스 계정 키는 실행 때 새로 만든다(저장소에 키 꼴이 들어가지 않는다). 메일 주소 · 주소는 지어낸 값이다.
import { createVerify, generateKeyPairSync } from "node:crypto";

/** 가짜 토큰 주소(키 파일의 token_uri — 지어낸 주소). */
export const FAKE_TOKEN_URI = "https://oauth2.example.test/token";
/** 가짜 서비스 계정 메일(지어낸 값). */
export const FAKE_CLIENT_EMAIL = "tts-test@example-project.iam.example.test";
/** 가짜 소리 바이트(MP3 머리 'ID3' 와 몇 바이트 — 내용은 쓰지 않는다). */
export const FAKE_AUDIO = new Uint8Array([0x49, 0x44, 0x33, 0x04, 0x00, 0x2a]);
/** 가짜 토큰의 수명(초 — Google 이 주는 값과 같은 꼴). */
export const FAKE_TOKEN_SECONDS = 3599;

export type FakeSynthReply =
  | { kind: "audio"; bytes?: Uint8Array; delayMs?: number }
  | { kind: "status"; status: number }
  | { kind: "network-error" }
  /** 끊길 때까지 답하지 않는다(서버 상한으로 timeout). */
  | { kind: "hang" }
  /** 200 이지만 소리 칸이 없다. */
  | { kind: "bad-body" };

export type FakeTokenReply =
  | { kind: "token" }
  | { kind: "status"; status: number }
  | { kind: "network-error" };

export type FakeSynthCall = {
  url: string;
  authorization: string | null;
  /** 받은 JSON 본문 그대로. */
  body: unknown;
};

export type FakeTokenCall = {
  url: string;
  /** JWT 주장의 서명이 공개 키로 맞았는가. */
  signatureValid: boolean;
  claims: Record<string, unknown>;
};

export type FakeGoogle = {
  fetch: typeof globalThis.fetch;
  synthCalls: FakeSynthCall[];
  tokenCalls: FakeTokenCall[];
  /** 합성 답을 차례대로 쌓는다(비면 소리). */
  queueSynth: (...replies: FakeSynthReply[]) => void;
  /** 토큰 답을 차례대로 쌓는다(비면 토큰). */
  queueToken: (...replies: FakeTokenReply[]) => void;
  /** GOOGLE_TTS_CREDENTIALS 에 넣을 키 파일 내용(실행 때 만든 키). */
  credentialsJson: string;
  /** 키 파일의 개인 키(로그 · 기록에 새지 않는지 볼 때 쓴다). */
  privateKeyPem: string;
  /** 모든 요청 수(토큰 + 합성). */
  calls: () => number;
};

/** RSA 키 길이(시험 값 — Google 서비스 계정 키와 같은 길이). */
const RSA_BITS = 2048;

function decodeSegment(segment: string): Record<string, unknown> {
  return JSON.parse(Buffer.from(segment, "base64url").toString("utf8"));
}

function waitAbort(signal: AbortSignal | null | undefined): Promise<never> {
  return new Promise((_, reject) => {
    if (!signal) return;
    if (signal.aborted) reject(signal.reason);
    signal.addEventListener("abort", () => reject(signal.reason), {
      once: true,
    });
  });
}

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

export function createFakeGoogle(): FakeGoogle {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", {
    modulusLength: RSA_BITS,
  });
  const privateKeyPem = privateKey
    .export({ type: "pkcs8", format: "pem" })
    .toString();
  const credentialsJson = JSON.stringify({
    type: "service_account",
    project_id: "example-project",
    private_key_id: "fake-key-id",
    private_key: privateKeyPem,
    client_email: FAKE_CLIENT_EMAIL,
    token_uri: FAKE_TOKEN_URI,
  });
  const synthCalls: FakeSynthCall[] = [];
  const tokenCalls: FakeTokenCall[] = [];
  const synthQueue: FakeSynthReply[] = [];
  const tokenQueue: FakeTokenReply[] = [];
  let tokenSerial = 0;

  const fetch: typeof globalThis.fetch = async (input, init) => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;
    const bodyText = typeof init?.body === "string" ? init.body : "";
    if (url === FAKE_TOKEN_URI || url.endsWith("/token")) {
      const assertion = new URLSearchParams(bodyText).get("assertion") ?? "";
      const [header = "", claims = "", signature = ""] = assertion.split(".");
      const verifier = createVerify("RSA-SHA256");
      verifier.update(`${header}.${claims}`);
      const signatureValid = verifier.verify(
        publicKey,
        Buffer.from(signature, "base64url"),
      );
      tokenCalls.push({
        url,
        signatureValid,
        claims: claims ? decodeSegment(claims) : {},
      });
      const reply = tokenQueue.shift() ?? { kind: "token" };
      if (reply.kind === "network-error") throw new TypeError("fetch failed");
      if (reply.kind === "status" || !signatureValid)
        return new Response(JSON.stringify({ error: "invalid_grant" }), {
          status: reply.kind === "status" ? reply.status : 400,
        });
      tokenSerial += 1;
      return Response.json({
        access_token: `fake-token-${tokenSerial}`,
        expires_in: FAKE_TOKEN_SECONDS,
        token_type: "Bearer",
      });
    }
    if (url.endsWith(":synthesize")) {
      const headers = new Headers(init?.headers);
      const received = bodyText ? JSON.parse(bodyText) : undefined;
      synthCalls.push({
        url,
        authorization: headers.get("authorization"),
        body: received,
      });
      const reply = synthQueue.shift() ?? { kind: "audio" };
      switch (reply.kind) {
        case "network-error":
          throw new TypeError("fetch failed");
        case "hang":
          return waitAbort(init?.signal);
        case "status":
          // 오류 답 본문에 받은 글을 되싣는다(실제 Google 처럼) — 서버가 이 본문을 로그 · 기록에 옮기면 누출 검사가 잡는다(검토 rev-da M-4)
          return new Response(
            JSON.stringify({
              error: {
                code: reply.status,
                message: `Request failed for input: ${String(received?.input?.text ?? "")}`,
              },
            }),
            {
              status: reply.status,
            },
          );
        case "bad-body":
          return Response.json({});
        case "audio": {
          if (reply.delayMs) await sleep(reply.delayMs);
          const bytes = reply.bytes ?? FAKE_AUDIO;
          return Response.json({
            audioContent: Buffer.from(bytes).toString("base64"),
          });
        }
      }
    }
    return new Response("no rule", { status: 501 });
  };

  return {
    fetch,
    synthCalls,
    tokenCalls,
    queueSynth: (...replies) => synthQueue.push(...replies),
    queueToken: (...replies) => tokenQueue.push(...replies),
    credentialsJson,
    privateKeyPem,
    calls: () => synthCalls.length + tokenCalls.length,
  };
}
