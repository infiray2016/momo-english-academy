import "server-only";

// AI 읽기 수업의 선생님 부르기(6.1 'AI 읽기 수업의 호출' · 읽기 수업을 앱으로 spec 물음 3 · 5). 거래와 잠금 밖에서만 부른다.
// 보내기 · 쉬는 중 · 기록은 회화와 같은 부품을 쓰고, 여기에는 이 수업만의 규칙 셋을 둔다: 빠른 출력이 거절되면 보통 속도로 내리기,
// 출력이 하나도 오지 않은 실패만 스스로 한 번 다시 보내기, 값을 모르는 호출을 0달러로 읽히지 않게 적기.
import { eq } from "drizzle-orm";
import {
  type AiRequestConfig,
  aiSettingSchemasOf,
  requestConfigOf,
  STRUCTURED_OUTPUTS_BETA,
} from "@/core/ai/combo";
import {
  billedAttemptsOf,
  costOf,
  type MessageLike,
  type PriceBook,
} from "@/core/ai/cost";
import { type AiAttemptResult, aiRestingAt } from "@/core/ai/down";
import { type AttemptFailure, classifyFailure } from "@/core/ai/failure";
import { learningDayOf } from "@/core/learning-day";
import type { TutorRequest } from "@/core/tutor/reading/shape";
import { aiCalls } from "@/db/schema/operations";
import {
  type AttemptBody,
  getAnthropicClient,
  type StreamingAttemptResult,
  sendStreamingAttempt,
} from "@/server/ai/client";
import {
  aiOutputFormatOf,
  alertSameError,
  BASE_SETTING_SCHEMAS,
  isConfigError,
  logConfigProblem,
  warnAnswer,
} from "@/server/ai/run";
import { noteAiCall, readAiStatus } from "@/server/ai/status";
import { type AiCallRow, insertAiCall, loadPriceBook } from "@/server/ai/store";
import type { Db } from "@/server/db";
import { dbErrorTag } from "@/server/db/safe-error";
import { getSettings } from "@/server/settings";
import type { TutorTiming } from "./lesson-row";
import type { TutorSpeed } from "./settings";

const PURPOSE = "reading_tutor";
/** 다시 보내기 전에 쉬는 시간(6.1 의 3초). */
export const RESEND_WAIT_MS = 3000;
/** 스스로 다시 보내는 것까지 한 차례에 보내는 수. */
const SENDS_MAX = 2;
/** 빠른 출력을 받아 주지 않을 때의 상태(요청이 몰림 · 과부하). */
const BUSY_STATUSES: readonly number[] = [429, 529];
/** 쓴 토큰을 끝까지 받지 못해 값을 모르는 호출의 표시. 적힌 비용은 그때까지 알려진 만큼이다. */
export const COST_UNKNOWN = "cost_unknown";
const ZERO_COST = "0.000000";
/** 규격에 어긋난 까닭을 적는 길이. */
const ISSUES_MAX_CHARS = 200;

type Client = ReturnType<typeof getAnthropicClient>;
export type TutorCallDeps = {
  db: Db;
  now: () => Date;
  client?: () => Client;
  /** 다시 보내기 전의 쉼. 시험이 바꾼다. */
  wait?: (ms: number) => Promise<void>;
};
export type TutorCallAsk = {
  profileId: string;
  sessionId: string;
  level: number;
  request: TutorRequest;
  speed: TutorSpeed;
  /** 지금까지 받은 글 전부. 다시 보내면 처음부터 다시 온다. */
  onText: (textSoFar: string) => void;
  /** 서버가 스스로 다시 보내려 한다. */
  onAgain: () => void;
  /** 빠른 출력이 거절되었다. 이 수업의 남은 호출은 보통 속도다. */
  onSlowed: () => Promise<void>;
  /** 아직 이 응답을 기다리는가. 아니면 다시 보내지 않는다. */
  isWanted: () => Promise<boolean>;
};
export type TutorCallResult =
  | {
      ok: true;
      text: string;
      timing: TutorTiming;
      /** 응답이 규격에 맞지 않았다고 적는다. */
      markInvalid: (issues: readonly string[]) => Promise<void>;
    }
  | { ok: false; why: "resting" | "config" | "failed" };

type Prepared = {
  config: AiRequestConfig;
  body: AttemptBody;
  book: PriceBook;
  learningDay: string;
  downAfterFailures: number;
  client: Client;
};

const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

/** 빠른 출력만 거절된 것인가. 지출 한도의 429 는 속도와 관계없다. */
function isFastRefused(failure: AttemptFailure, speed: TutorSpeed): boolean {
  return (
    speed === "fast" &&
    failure.kind === "http" &&
    BUSY_STATUSES.includes(failure.status) &&
    classifyFailure(failure).rest === null
  );
}
/** 모델의 출력이 하나도 오지 않았고, 다시 보내면 될 수 있는 실패인가. */
function isResendable({ failure, snapshot }: Failed): boolean {
  if (snapshot !== null) return false;
  const { rest, countsTowardDown } = classifyFailure(failure);
  return rest === null && countsTowardDown;
}
type Failed = Extract<StreamingAttemptResult, { ok: false }>;

async function prepare(
  { db, now, client = getAnthropicClient }: TutorCallDeps,
  { profileId, level, request }: TutorCallAsk,
): Promise<Prepared> {
  const values = await getSettings(
    { ...BASE_SETTING_SCHEMAS, ...aiSettingSchemasOf(PURPOSE, level) },
    { profileId, db },
  );
  const learningDay = learningDayOf(
    now(),
    values["app.timezone"],
    values["app.day_start_hour"],
  );
  const book = await loadPriceBook(db, learningDay);
  const config = requestConfigOf({ purpose: PURPOSE, level, values, book });
  return {
    config,
    book,
    learningDay,
    downAfterFailures: values["ai.down_after_failures"],
    client: client(),
    body: {
      model: config.model,
      max_tokens: config.maxTokens,
      system: request.system,
      messages: request.messages,
      thinking: config.thinking,
      output_config: {
        effort: config.effort,
        format: aiOutputFormatOf(request.schema),
      },
      // 안내문과 재료는 수업 내내 같은 글이라 앞부분을 캐시로 건다
      cache_control: { type: "ephemeral" },
    } as AttemptBody,
  };
}

type Message = MessageLike & { usage: { speed?: string | null } };
type Usage = Pick<
  AiCallRow,
  | "answeredModel"
  | "inputTokens"
  | "outputTokens"
  | "cacheWriteTokens"
  | "cacheReadTokens"
  | "costUsd"
  | "priceMissing"
  | "speed"
>;
const NO_USAGE: Usage = {
  answeredModel: null,
  inputTokens: 0,
  outputTokens: 0,
  cacheWriteTokens: 0,
  cacheReadTokens: 0,
  costUsd: ZERO_COST,
  priceMissing: false,
  speed: null,
};
function usageOf(message: Message, { config, book }: Prepared): Usage {
  const speed = message.usage.speed ?? null;
  const cost = costOf(billedAttemptsOf(message, config.model), book, { speed });
  return {
    answeredModel: message.model,
    inputTokens: cost.tokens.input,
    outputTokens: cost.tokens.output,
    cacheWriteTokens: cost.tokens.cacheWrite,
    cacheReadTokens: cost.tokens.cacheRead,
    costUsd: cost.costUsd,
    priceMissing: cost.priceMissing,
    speed,
  };
}
/** 상태 코드로 거절된 요청은 과금되지 않는다. 연결된 뒤에 끊기거나 시간을 넘긴 것은 쓴 양을 끝까지 알 수 없다. */
const isCostUnknown = ({ failure, snapshot }: Failed) =>
  failure.kind !== "http" || snapshot !== null;

/** 규격에 맞지 않은 응답이었다고 적는다. 거절은 이미 적혀 있으므로 그대로 둔다. 까닭에는 아이의 글이 들지 않는다. */
async function markInvalid(
  db: Db,
  id: string | null,
  { stop_reason }: Message,
  issues: readonly string[],
): Promise<void> {
  if (id === null || stop_reason === "refusal") return;
  try {
    await db
      .update(aiCalls)
      .set({
        status: "validation_failed",
        errorCode: issues.join(",").slice(0, ISSUES_MAX_CHARS) || null,
      })
      .where(eq(aiCalls.id, id));
  } catch (error) {
    console.error(`읽기 수업의 호출 기록 실패(${dbErrorTag(error)})`);
  }
}

/** 선생님을 부른다. 던지지 않는다(부르는 쪽의 콜백이 던진 것만 던진다). 시도마다 ai_calls 한 행을 남긴다. */
export async function callTutor(
  deps: TutorCallDeps,
  ask: TutorCallAsk,
): Promise<TutorCallResult> {
  const { db, now, wait = sleep } = deps;
  const { profileId, sessionId, onText } = ask;
  const startedMs = now().getTime();
  let ready: Prepared;
  try {
    if (aiRestingAt(await readAiStatus(db, now()), now()))
      return { ok: false, why: "resting" };
    ready = await prepare(deps, ask);
  } catch (error) {
    if (isConfigError(error)) logConfigProblem(PURPOSE, error);
    else console.error(`읽기 수업 부르기 준비 실패(${dbErrorTag(error)})`);
    return { ok: false, why: "config" };
  }
  const { config, learningDay } = ready;
  /** 기록에 실패해도 받은 응답을 버리지 않는다. */
  const record = async (
    row: Pick<AiCallRow, "calledAt" | "status" | "errorCode"> &
      Partial<AiCallRow>,
  ): Promise<string | null> => {
    try {
      return await insertAiCall(db, {
        profileId,
        sessionId,
        learningDay,
        purpose: PURPOSE,
        requestedModel: config.model,
        latencyMs: null,
        ...NO_USAGE,
        ...row,
      });
    } catch (error) {
      console.error(`읽기 수업의 호출 기록 실패(${dbErrorTag(error)})`);
      return null;
    }
  };

  let { speed } = ask;
  /** 'AI 쉬는 중'의 셈에 드는 시도. 빠른 출력만 거절된 것은 넣지 않는다. */
  const counted: AiAttemptResult[] = [];
  const settle = () =>
    noteAiCall(db, {
      purpose: PURPOSE,
      model: config.model,
      attempts: counted,
      at: now(),
    });

  for (let send = 1; ; send++) {
    const calledAt = now();
    let textSoFar = "";
    const result = await sendStreamingAttempt(
      ready.client,
      {
        body: {
          ...ready.body,
          ...(speed === "fast" ? { speed } : {}),
        },
        betas: [...config.betas, STRUCTURED_OUTPUTS_BETA],
        timeoutMs: config.timeoutMs,
        firstTextTimeoutMs: config.timeoutMs,
      },
      { now },
      {
        onText: (delta) => {
          textSoFar += delta;
          onText(textSoFar);
        },
      },
    );
    const times = {
      calledAt,
      latencyMs: result.latencyMs,
      firstSentenceMs: result.firstTextMs,
    };

    if (result.ok) {
      const message = result.message as unknown as Message;
      const usage = usageOf(message, ready);
      if (message.model !== config.model || usage.priceMissing)
        warnAnswer(message, {
          requestId: result.requestId,
          purpose: PURPOSE,
          requested: config.model,
          priceMissing: usage.priceMissing,
          book: ready.book,
        });
      const id = await record({
        ...times,
        ...usage,
        status: message.stop_reason === "refusal" ? "refusal" : "success",
        errorCode: null,
      });
      counted.push({ kind: "answered" });
      await settle();
      return {
        ok: true,
        text: textSoFar,
        timing: {
          firstMs:
            result.firstTextMs === null
              ? null
              : calledAt.getTime() - startedMs + result.firstTextMs,
          totalMs: now().getTime() - startedMs,
        },
        markInvalid: (issues) => markInvalid(db, id, message, issues),
      };
    }

    const { failure, snapshot } = result;
    const { status, errorCode, reason } = classifyFailure(failure);
    const known = snapshot as unknown as Message | null;
    await record({
      ...times,
      ...(known?.usage
        ? usageOf({ ...known, stop_reason: null }, ready)
        : NO_USAGE),
      status,
      errorCode: isCostUnknown(result)
        ? `${errorCode}:${COST_UNKNOWN}`
        : errorCode,
    });
    const isRefused = isFastRefused(failure, speed);
    if (isRefused) {
      speed = "standard";
      await ask.onSlowed();
    } else counted.push(failure);
    if (result.listenerError !== undefined) {
      await settle();
      throw result.listenerError;
    }

    if (send < SENDS_MAX && isResendable(result) && (await ask.isWanted())) {
      ask.onAgain();
      await wait(RESEND_WAIT_MS);
      if (await ask.isWanted()) continue;
    }
    await settle();
    if (reason === "same_error")
      await alertSameError(db, {
        purpose: PURPOSE,
        learningDay,
        model: config.model,
        errorCode,
        downAfterFailures: ready.downAfterFailures,
        at: now(),
      }).catch((error) =>
        console.error(`읽기 수업의 오류 알림 실패(${dbErrorTag(error)})`),
      );
    return { ok: false, why: "failed" };
  }
}
