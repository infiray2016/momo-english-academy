import "server-only";
// 'AI 음성 쉬는 중'을 푸는 확인 호출(읽어 주기 AI 음성 spec 설계 5 '확인 호출' · 정본 8절, 13절 C229 (5) · C255, plan 정한 것 10).
// 앱 진입(홈 화면 요청)의 응답 뒤(after())에 부른다. 장애 · 계정으로 쉬는 중이고 다음 확인 시각이 지났을 때만, 다음 확인 시각을 먼저 미루는
// 데 성공한 요청 하나만 Google 을 부른다. 글은 아이 정보가 없는 고정 한 낱말이고, tts_calls 에 쓰임 '확인'으로 남기며 비용과 안전 상한
// 셈에 넣지 않는다(store.ts 의 셈이 probe 를 뺀다). 부모 화면 요청 때의 확인 호출은 1-나가 그 화면을 만들 때 이 함수를 부른다.
// 'AI 쉬는 중'(ai_status)의 확인 호출과 무관하다.
import { and, eq } from "drizzle-orm";
import { HOME_FAMILY_ID } from "@/core/family/home";
import { learningDayOf } from "@/core/learning-day";
import {
  type TtsCallResult,
  type TtsStatus,
  ttsProbeDue,
  ttsStatusAfterProbe,
} from "@/core/tts/down";
import { ttsRateText } from "@/core/tts/rate";
import type { TtsRosterTeacher } from "@/core/tts/voice";
import { ttsStatus } from "@/db/schema/tts";
import { now as appNow } from "@/server/clock";
import { type Db, getDb } from "@/server/db";
import { rosterOf } from "@/server/teacher";
import { accessTokenOf, readTtsCredentials, type TtsEnv } from "./credentials";
import {
  callResultOfFailure,
  recordResultOf,
  synthesizeOnce,
  synthesizeUrlOf,
} from "./google";
import {
  noteTtsRestAlert,
  readTtsStatus,
  rememberTtsStatus,
  updateTtsStatus,
} from "./status";
import { insertTtsCall, readTtsSettingRows, ttsServerConfigOf } from "./store";

/** 확인 호출의 고정 글(아이 정보 없음 — 'AI 쉬는 중'의 확인 호출과 같은 낱말). */
export const TTS_PROBE_TEXT = "ok";
/** 확인 호출의 빠르기: Google 의 기본 빠르기(Google 규약 값 — 확인 호출은 소리를 쓰지 않는다). */
const PROBE_RATE = 1;
const STATUS_ROW_ID = 1;

export type TtsProbeOutcome =
  | "not_due"
  | "claimed_elsewhere"
  | "no_credentials"
  | "no_voice"
  | "ok"
  | "failed";

export type TtsProbeDeps = {
  db?: Db;
  fetch?: typeof globalThis.fetch;
  env?: TtsEnv;
  now?: () => Date;
  monotonic?: () => number;
  roster?: () => readonly TtsRosterTeacher[];
};

/** 확인 호출에 쓰는 목소리: 명단에서 지금 계열의 영어 목소리가 있는 첫 선생님. 언어는 목소리 이름 앞 두 조각(Google 목소리 이름 규약). */
function probeVoiceOf(
  roster: readonly TtsRosterTeacher[],
  family: string,
): { voice: string; lang: string } | undefined {
  const voice = roster
    .map((t) => t.voice.ai?.[family]?.en)
    .find((name) => name !== undefined && name.trim() !== "");
  if (voice === undefined) return undefined;
  return { voice, lang: voice.split("-").slice(0, 2).join("-") };
}

/** 확인 호출 행을 넣는다. 던지지 않는다(실패는 로그 — 단계와 오류 이름만). */
async function insertProbeCall(
  db: Db,
  row: Parameters<typeof insertTtsCall>[1],
): Promise<void> {
  try {
    await insertTtsCall(db, row);
  } catch (error) {
    console.error(
      `AI 음성 확인 호출 실패(기록 · ${error instanceof Error ? error.name : "Error"})`,
    );
  }
}

/** 같은 다음 확인 시각을 본 요청 가운데 하나만 그 시각을 미룬다(미룬 값은 실패했을 때의 다음 확인 시각). 미뤘으면 true. */
async function claimProbe(
  db: Db,
  before: TtsStatus,
  claimed: TtsStatus,
): Promise<boolean> {
  if (before.nextCheckAt === null || claimed.nextCheckAt === null) return false;
  const updated = await db
    .update(ttsStatus)
    .set({ nextCheckAt: claimed.nextCheckAt })
    .where(
      and(
        eq(ttsStatus.id, STATUS_ROW_ID),
        eq(ttsStatus.resting, true),
        eq(ttsStatus.nextCheckAt, before.nextCheckAt),
      ),
    )
    .returning({ id: ttsStatus.id });
  return updated.length > 0;
}

/**
 * 다음 확인 시각이 지났으면 확인 호출 하나를 보내고 상태를 고친다. 던지지 않는다(응답 뒤 작업이라 실패는 로그 — 갈래 이름만).
 * 인증 값이 없으면 부르지 않고 상태도 그대로다.
 */
export async function probeTtsIfDue(
  deps: TtsProbeDeps = {},
): Promise<TtsProbeOutcome> {
  try {
    return await probe(deps);
  } catch (error) {
    console.error(
      `AI 음성 확인 호출 실패(${error instanceof Error ? error.name : "Error"})`,
    );
    return "failed";
  }
}

async function probe(deps: TtsProbeDeps): Promise<TtsProbeOutcome> {
  const db = deps.db ?? getDb();
  const env = deps.env ?? process.env;
  const at = (deps.now ?? appNow)();
  const before = await readTtsStatus(db);
  if (!ttsProbeDue(before, at)) return "not_due";
  const creds = readTtsCredentials(env);
  if (creds === null) return "no_credentials";
  const config = ttsServerConfigOf(
    await readTtsSettingRows(db),
    (deps.roster ?? rosterOf)(),
  );
  const rules = config.downRules;
  const target = probeVoiceOf(config.roster, config.settings.voiceFamily);
  if (target === undefined) return "no_voice";
  // 실패로 끝났다고 보고 다음 확인 시각을 먼저 미룬다(겹친 요청은 여기서 빠진다)
  const assumeFailed: TtsCallResult =
    before.reason === "account" ? "account" : "error";
  const claimed = ttsStatusAfterProbe(
    before,
    { result: assumeFailed, at },
    rules,
  );
  if (!(await claimProbe(db, before, claimed))) return "claimed_elsewhere";

  const fetch = deps.fetch ?? globalThis.fetch;
  const monotonic = deps.monotonic ?? (() => performance.now());
  const started = monotonic();
  const { settings } = config;
  const token = await accessTokenOf(creds, {
    env,
    fetch,
    nowMs: at.getTime(),
    timeoutMs: settings.timeoutMs,
  });
  let result: TtsCallResult;
  let errorCode: string | null = null;
  let googleMs: number | null = null;
  const prepMs = Math.round(monotonic() - started);
  if (!token.ok) {
    errorCode = token.failure;
    result = callResultOfFailure(token.failure);
  } else {
    const synth = await synthesizeOnce(
      {
        text: TTS_PROBE_TEXT,
        voice: target.voice,
        lang: target.lang,
        rate: PROBE_RATE,
        encoding: settings.audioEncoding,
      },
      {
        token: token.token,
        url: synthesizeUrlOf(settings.region, env),
        fetch,
        timeoutMs:
          settings.timeoutMs +
          TTS_PROBE_TEXT.length * settings.timeoutMsPerChar,
        monotonic,
      },
    );
    googleMs = synth.googleMs;
    if (synth.ok) result = "ok";
    else {
      errorCode = synth.failure;
      result = callResultOfFailure(synth.failure);
    }
  }
  // 기록 넣기는 따로 감싼다: 넣기가 실패해도 성공한 확인 호출이 상태를 풀게(검토 rev-da M-2, 로그는 단계와 오류 이름만)
  await insertProbeCall(db, {
    // 확인 호출은 앱 전체의 일이라 누가 들어왔든 요청자의 집에 적는다. 비용 합에는 들지 않는다
    familyId: HOME_FAMILY_ID,
    profileId: null,
    sessionId: null,
    calledAt: at,
    learningDay: learningDayOf(at, rules.timeZone, rules.dayStartHour),
    use: "probe",
    textKind: "fixed",
    family: settings.voiceFamily,
    voice: target.voice,
    lang: target.lang,
    rate: ttsRateText(PROBE_RATE),
    encoding: settings.audioEncoding,
    chars: TTS_PROBE_TEXT.length,
    cacheKey: null,
    googleMs,
    prepMs,
    tokenFresh: token.ok ? token.fresh : true,
    result: recordResultOf(result),
    errorCode,
  });
  // 미룬 행에서 이어 판정한다(잠근 행의 checkStep · startedAt 은 확인 호출 앞과 같다)
  const change = await updateTtsStatus(db, (locked) =>
    ttsStatusAfterProbe(locked, { result, at }, rules),
  );
  rememberTtsStatus(db, change.after, at.getTime());
  // 확인 호출이 계정 오류로 갈래를 바꿔 다시 쉬어도 '새로 들어감'이 아니면 알림은 없다(학습일에 한 번)
  await noteTtsRestAlert(db, { ...change, at, rules });
  if (result !== "ok")
    console.error(`AI 음성 확인 호출 실패(${errorCode ?? "error"})`);
  return result === "ok" ? "ok" : "failed";
}
