import "server-only";
// 합성 끝점 POST /api/tts/speak 의 처리(읽어 주기 AI 음성 spec 설계 9 · plan 정한 것 4 · 5 · 접점 바, 13절 C228 · C229 · C255).
// 끝점(route.ts)은 첫 문장에서 가족 접근을 확인한 뒤 이 함수를 부른다. 접근 확인이 세션의 주인도 함께 읽게, 요청 읽기(readTtsSpeak)를 나눠 두었다.
// 차례: 같은 출처(403) → 본문 크기(413) → 값 검증(400) → 다른 집의 세션(403) →
// 'AI 음성 쉬는 중'(503) → 인증 값(없으면 503 '쉬는 중' — 수업은 기기 음성으로 간다) → 접근 토큰 → Google 합성 하나 → 응답.
// 기록(tts_calls) · 상태 판정 · 알림은 응답 뒤(schedule)에 한다. 목소리 이름은 서버가 명단과 설정값으로 정하고(기기가 아무 목소리나 부르지
// 못한다), 빠르기는 설정값에서 나올 수 있는 값인지 본다. 받은 글에 새 검사를 더하지 않는다(정본 6.1 (3)).
// 답 · 기록 · 함수 로그 · 오류 글에 보낸 글 · 이름 · 인증 값을 남기지 않는다(AC-28k · AC-28m · AC-N32 — 로그는 갈래 이름만).
// 'AI 쉬는 중'(ai_status)과 Claude 호출 기록(ai_calls)은 읽지도 쓰지도 않는다(AC-28j · AC-28l).
import { createHash } from "node:crypto";
import { z } from "zod";
import { learningDayOf } from "@/core/learning-day";
import { VoiceChoiceKey } from "@/core/tts/choice";
import type { TtsCallResult } from "@/core/tts/down";
import { ttsRestingAt } from "@/core/tts/down";
import { type TtsTextKind, ttsRecordKeyOf } from "@/core/tts/key";
import { TTS_TEXT_MAX_CHARS } from "@/core/tts/path";
import {
  allowedTtsRates,
  isAllowedTtsRate,
  ttsRateText,
} from "@/core/tts/rate";
import { TTS_ENCODING_INFO } from "@/core/tts/settings";
import { type TtsRosterTeacher, voiceNameOf } from "@/core/tts/voice";
import type { FamilySession, SessionAccess } from "@/server/access/family";
import { isSameOrigin } from "@/server/access/guard";
import { now as appNow } from "@/server/clock";
import { type Db, getDb } from "@/server/db";
import { rosterOf } from "@/server/teacher";
import { accessTokenOf, readTtsCredentials, type TtsEnv } from "./credentials";
import {
  callResultOfFailure,
  recordResultOf,
  synthesizeOnce,
  synthesizeUrlOf,
  type TtsFailure,
} from "./google";
import { cachedTtsStatus, noteTtsCallResult } from "./status";
import {
  cachedTtsConfig,
  insertTtsCall,
  type TtsCallInsert,
  type TtsServerConfig,
} from "./store";

/** 요청 본문 글자 수 상한: 글 상한의 두 배(칸 이름 · 따옴표 이스케이프 여유 — 글 상한에서 낸 값이라 따로 정한 기술 상수가 아니다). */
const BODY_MAX_CHARS = 2 * TTS_TEXT_MAX_CHARS;
/** UTF-8 에서 JS 글자 한 칸(UTF-16 단위)이 차지하는 가장 큰 바이트 수(UTF-8 규약 값 — 한글은 3, 짝 글자는 두 칸에 4). */
const UTF8_MAX_BYTES_PER_CHAR = 3;
/**
 * 본문 크기 머리글(바이트) 상한: 글자 수 상한을 바이트로 바꾼 값(글 상한에서 낸 값 — 새 설계 숫자가 아니다). 머리글은 바이트를 세므로
 * 글자 수 상한과 견주면 한국어 글이 글 길이 상한 안인데도 413 이 난다(검토 rev-da M-1). 읽은 뒤의 견줌은 글자 수로 한다.
 */
const BODY_MAX_BYTES = UTF8_MAX_BYTES_PER_CHAR * BODY_MAX_CHARS;

const HTTP_BAD_REQUEST = 400;
const HTTP_FORBIDDEN = 403;
const HTTP_TOO_LARGE = 413;
const HTTP_TOO_MANY = 429;
const HTTP_BAD_GATEWAY = 502;
const HTTP_UNAVAILABLE = 503;
const HTTP_GATEWAY_TIMEOUT = 504;

/** 답의 JSON 한 줄(글 없음, 접점 바). */
export type TtsAnswer = {
  t: "resting" | "timeout" | "limit" | "error" | "invalid";
};

const json = (body: TtsAnswer, status: number) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });

/** 요청 본문(접점 바). 다른 칸이 있으면 받지 않는다(이름 · 기기 정보 같은 칸이 서버로 새어 들지 않게). */
const SpeakRequestSchema = z.strictObject({
  text: z
    .string()
    .min(1)
    .max(TTS_TEXT_MAX_CHARS)
    .refine((text) => text.trim() !== ""),
  use: z.enum(["teacher_en", "teacher_ko", "material"]),
  lang: z.string().regex(/^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/),
  teacher: z
    .string()
    .regex(/^[a-z0-9_-]{1,40}$/)
    .optional(),
  /** 부모가 고른 후보의 key(13절 C362). 없거나 명단에 없는 후보이면 지금 목소리다. */
  voice: VoiceChoiceKey.optional(),
  rate: z.number().refine(Number.isFinite),
  kind: z.enum(["fixed", "named", "made"]),
  sessionId: z.uuid().optional(),
});
export type TtsSpeakRequest = z.infer<typeof SpeakRequestSchema>;

/** 시험이 바꾸는 자리. 끝점은 schedule 에 next/server 의 after 를 넘긴다. */
export type TtsSpeakDeps = {
  db?: Db;
  fetch?: typeof globalThis.fetch;
  env?: TtsEnv;
  now?: () => Date;
  monotonic?: () => number;
  schedule?: (task: () => Promise<unknown>) => void;
  roster?: () => readonly TtsRosterTeacher[];
};

/** 본문 크기 머리글(바이트)이 상한을 넘는가(본문을 읽기 전에 413 — 회화 턴 끝점과 같은 꼴). */
function declaredTooLarge(request: Request): boolean {
  const declared = Number(request.headers.get("content-length"));
  return Number.isFinite(declared) && declared > BODY_MAX_BYTES;
}

const sha256 = (material: string) =>
  createHash("sha256").update(material).digest("hex");

/** 실패 갈래 → 답. */
function answerOf(failure: TtsFailure): Response {
  if (failure === "timeout")
    return json({ t: "timeout" }, HTTP_GATEWAY_TIMEOUT);
  if (failure === "limit") return json({ t: "limit" }, HTTP_TOO_MANY);
  return json({ t: "error" }, HTTP_BAD_GATEWAY);
}

/** 오류 로그는 갈래 이름만(글 · 이름 · 인증 값 없음). */
function logFailure(stage: string, name: string): void {
  console.error(`AI 음성 합성 실패(${stage} · ${name})`);
}

/**
 * 응답 뒤 작업 하나: 기록을 넣고 상태를 판정한다. 둘을 따로 감싸 한쪽이 실패해도 다른 쪽은 한다(검토 rev-da M-2 — 기록 넣기가 실패해도
 * 실패 셈 · 계정 오류 · 성공 되돌림이 빠지지 않게). 실패해도 답은 이미 나갔으므로 로그(단계와 오류 이름만)만 남긴다.
 */
type AfterRecord = {
  db: Db;
  config: TtsServerConfig;
  row: TtsCallInsert;
  /** 상태에 적용할 결과(없으면 상태를 건드리지 않는다 — '쉬는 중'으로 답했거나 인증 값이 없을 때). */
  callResult: TtsCallResult | null;
  at: Date;
  nowMs: number;
};

/** 어느 집, 어느 아이의 어느 세션이 부른 소리인가(기록의 칸). */
export type TtsCallOwner = {
  familyId: string;
  profileId: string | null;
  sessionId: string | null;
};

/** 이 집의 세션이면 그 아이와 세션, 다른 집의 세션이면 null(부르는 쪽이 거절한다, 13절 C366). */
function callOwnerOf(
  familyId: string,
  session: FamilySession,
): TtsCallOwner | null {
  if (session.kind === "other") return null;
  // 세션이 없는 요청과 이미 지운 세션은 아이와 세션을 비운다(참조 칸이라 넣기가 실패하지 않게)
  return session.kind === "none"
    ? { familyId, profileId: null, sessionId: null }
    : {
        familyId,
        profileId: session.profileId,
        sessionId: session.sessionId,
      };
}

/** 로그에 싣는 오류 이름(메시지는 싣지 않는다 — DB 오류 글에는 SQL 과 값이 섞인다). */
const errorName = (error: unknown) =>
  error instanceof Error ? error.name : "Error";

async function recordAfter(task: AfterRecord): Promise<void> {
  const { db, config, row, at, nowMs } = task;
  try {
    await insertTtsCall(db, row);
  } catch (error) {
    logFailure("기록", errorName(error));
  }
  if (task.callResult === null) return;
  const rules = config.downRules;
  try {
    await noteTtsCallResult(db, { result: task.callResult, at, rules, nowMs });
  } catch (error) {
    logFailure("판정", errorName(error));
  }
}

/** 요청 하나가 쓰는 자원과 시각. */
type TtsRun = Required<Omit<TtsSpeakDeps, "now">> & {
  at: Date;
  nowMs: number;
  /** 요청을 받은 때(monotonic). */
  started: number;
};
/** 시험이 넘기지 않은 자원을 채운다. started 는 요청을 받은 때다. */
export function ttsRunOf(deps: TtsSpeakDeps, started?: number): TtsRun {
  const monotonic = deps.monotonic ?? (() => performance.now());
  const at = (deps.now ?? appNow)();
  return {
    db: deps.db ?? getDb(),
    env: deps.env ?? process.env,
    fetch: deps.fetch ?? globalThis.fetch,
    schedule:
      deps.schedule ??
      ((task: () => Promise<unknown>) => {
        void task();
      }),
    roster: deps.roster ?? rosterOf,
    monotonic,
    at,
    nowMs: at.getTime(),
    started: started ?? monotonic(),
  };
}

/** 설정 묶음. 읽지 못하면 오류 이름만 남기고 null 이다(답은 502 error). */
export async function ttsConfigOf({
  db,
  nowMs,
  roster,
}: TtsRun): Promise<TtsServerConfig | null> {
  try {
    return await cachedTtsConfig(db, { nowMs, roster });
  } catch (error) {
    logFailure("설정", errorName(error));
    return null;
  }
}
export const ttsErrorAnswer = () => json({ t: "error" }, HTTP_BAD_GATEWAY);
export const ttsInvalidAnswer = () => json({ t: "invalid" }, HTTP_BAD_REQUEST);

/** 목소리 이름과 빠르기가 정해진 읽기 하나. */
export type TtsSynthesis = Pick<
  TtsSpeakRequest,
  "text" | "use" | "lang" | "rate" | "kind"
> & { voice: string; owner: TtsCallOwner };

/** '쉬는 중' 확인 → 인증 값 → 접근 토큰 → 합성 하나 → 답. 기록과 상태 판정은 응답 뒤에 한다. 합성 끝점과 부모 화면의 '듣기'가 함께 쓴다. */
export async function synthesizeSpeech(
  input: TtsSynthesis,
  config: TtsServerConfig,
  { db, env, fetch, schedule, monotonic, at, nowMs, started }: TtsRun,
): Promise<Response> {
  const { settings } = config;
  const { voice } = input;
  const kind: TtsTextKind = input.kind;
  const keyParts = {
    family: settings.voiceFamily,
    voice,
    lang: input.lang,
    rate: input.rate,
    encoding: settings.audioEncoding,
    text: input.text,
  };
  // 기록 한 행의 공통 칸(글 · 이름 없음). 글자 수는 Google 로 보낸(보낼) 글의 길이다
  const baseRow = {
    ...input.owner,
    calledAt: at,
    learningDay: learningDayOf(
      at,
      config.downRules.timeZone,
      config.downRules.dayStartHour,
    ),
    use: input.use,
    textKind: kind,
    family: settings.voiceFamily,
    voice,
    lang: input.lang,
    rate: ttsRateText(input.rate),
    encoding: settings.audioEncoding,
    chars: input.text.length,
    cacheKey: ttsRecordKeyOf(kind, keyParts, sha256),
  } satisfies Partial<TtsCallInsert>;
  const later = (row: TtsCallInsert, callResult: TtsCallResult | null) =>
    schedule(() => recordAfter({ db, config, row, callResult, at, nowMs }));
  const prepMs = () => Math.round(monotonic() - started);

  // 'AI 음성 쉬는 중'(장애 · 계정): Google 을 부르지 않고 곧바로 답한다
  let status: Awaited<ReturnType<typeof cachedTtsStatus>>;
  try {
    status = await cachedTtsStatus(db, { nowMs });
  } catch (error) {
    logFailure("상태", errorName(error));
    return json({ t: "error" }, HTTP_BAD_GATEWAY);
  }
  if (ttsRestingAt(status, at)) {
    later(
      {
        ...baseRow,
        googleMs: null,
        prepMs: prepMs(),
        tokenFresh: null,
        result: "resting",
        errorCode: status.reason,
      },
      null,
    );
    return json({ t: "resting" }, HTTP_UNAVAILABLE);
  }

  // 인증 값이 없으면 쉬는 중으로 답한다(기기 음성으로 간다). 장애가 아니라 상태는 건드리지 않는다
  const creds = readTtsCredentials(env);
  if (creds === null) {
    later(
      {
        ...baseRow,
        googleMs: null,
        prepMs: prepMs(),
        tokenFresh: null,
        result: "resting",
        errorCode: "config",
      },
      null,
    );
    return json({ t: "resting" }, HTTP_UNAVAILABLE);
  }

  const token = await accessTokenOf(creds, {
    env,
    fetch,
    nowMs,
    timeoutMs: settings.timeoutMs,
  });
  if (!token.ok) {
    logFailure("토큰", token.failure);
    later(
      {
        ...baseRow,
        googleMs: null,
        prepMs: prepMs(),
        tokenFresh: true,
        result: recordResultOf(callResultOfFailure(token.failure)),
        errorCode: token.failure,
      },
      callResultOfFailure(token.failure),
    );
    return answerOf(token.failure);
  }

  let url: string;
  try {
    url = synthesizeUrlOf(settings.region, env);
  } catch (error) {
    logFailure("설정", errorName(error));
    return json({ t: "error" }, HTTP_BAD_GATEWAY);
  }
  const prep = prepMs();
  const result = await synthesizeOnce(
    {
      text: input.text,
      voice,
      lang: input.lang,
      rate: input.rate,
      encoding: settings.audioEncoding,
    },
    {
      token: token.token,
      url,
      fetch,
      timeoutMs:
        settings.timeoutMs + input.text.length * settings.timeoutMsPerChar,
      monotonic,
    },
  );
  const timing = {
    googleMs: result.googleMs,
    prepMs: prep,
    tokenFresh: token.fresh,
  };
  if (!result.ok) {
    logFailure("합성", result.failure);
    later(
      {
        ...baseRow,
        ...timing,
        result: recordResultOf(callResultOfFailure(result.failure)),
        errorCode: result.failure,
      },
      callResultOfFailure(result.failure),
    );
    return answerOf(result.failure);
  }
  later({ ...baseRow, ...timing, result: "ok", errorCode: null }, "ok");
  // 상태를 적지 않으면 200 이다
  return new Response(result.audio, {
    headers: {
      "content-type": TTS_ENCODING_INFO[settings.audioEncoding].contentType,
      "cache-control": "no-store",
    },
  });
}

/** 읽은 요청. 받을 수 없는 요청이면 input 대신 곧바로 줄 답(403 · 413 · 400)이 있다. started 는 요청을 받은 때(monotonic)다. */
export type TtsSpeakRead = { started: number; sessionId?: string } & (
  | { input: TtsSpeakRequest }
  | { input?: undefined; refusal: Response }
);

/** 요청 읽기와 값 검증. DB 도 Google 도 부르지 않는다. 답은 접근 확인이 끝난 뒤 handleTtsSpeak 이 준다. */
export async function readTtsSpeak(
  request: Request,
  monotonic: () => number = () => performance.now(),
): Promise<TtsSpeakRead> {
  const started = monotonic();
  const refused = (t: TtsAnswer["t"], status: number) => ({
    started,
    refusal: json({ t }, status),
  });
  if (!isSameOrigin(request)) return refused("error", HTTP_FORBIDDEN);
  if (declaredTooLarge(request)) return refused("error", HTTP_TOO_LARGE);
  const raw = await request.text();
  if (raw.length > BODY_MAX_CHARS) return refused("error", HTTP_TOO_LARGE);
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return refused("invalid", HTTP_BAD_REQUEST);
  }
  const parsed = SpeakRequestSchema.safeParse(body);
  if (!parsed.success) return refused("invalid", HTTP_BAD_REQUEST);
  const input = parsed.data;
  return { started, input, sessionId: input.sessionId };
}

/**
 * 합성 끝점 처리. 끝점이 접근을 확인하며 읽은 가족 · 세션의 주인 · 요청을 받는다. 다른 집의 세션이면 Google 을 부르지 않고 403 이다. 답은 소리
 * 바이트(200)이거나 JSON 한 줄이다: 503 resting · 504 timeout · 429 limit · 502 error · 400 invalid · 403 · 413.
 */
export async function handleTtsSpeak(
  { family, session, request }: SessionAccess<TtsSpeakRead>,
  deps: TtsSpeakDeps,
): Promise<Response> {
  if (request.input === undefined) return request.refusal;
  const { input, started } = request;

  const run = ttsRunOf(deps, started);
  const config = await ttsConfigOf(run);
  if (config === null) return ttsErrorAnswer();
  const { settings } = config;
  const voice = voiceNameOf({
    use: input.use,
    teacher: input.teacher,
    lang: input.lang,
    family: settings.voiceFamily,
    roster: config.roster,
    materialVoice: settings.materialVoice,
    voice: input.voice,
  });
  if (
    voice === undefined ||
    !isAllowedTtsRate(input.rate, allowedTtsRates(input.use, config.rateInputs))
  )
    return ttsInvalidAnswer();
  const owner = callOwnerOf(family.id, session);
  if (owner === null) return json({ t: "error" }, HTTP_FORBIDDEN);
  return synthesizeSpeech({ ...input, voice, owner }, config, run);
}
