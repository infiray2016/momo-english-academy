import "server-only";

// AI 읽기 수업이 읽는 설정값(12절 lesson.* · speech.rate* · tts.rate_factor* · 여는 화면의 값). 모델과 시간 한도는 call.ts 가 ai.* 에서 읽는다.
import { z } from "zod";
import { bandOf } from "@/core/level-band";
import { CHECK_COUNTS } from "@/core/parent/settings";
import { type LessonVoice, speedFactorOf } from "@/core/tts/choice";
import { spedFactorsOf, ttsRateOf } from "@/core/tts/rate";
import { SPEED_FACTOR_KEYS } from "@/core/tts/settings";
import type { LiveView } from "@/core/tutor/reading/contract";
import type { TutorRules } from "@/core/tutor/reading/shape";
import type { DbOrTx } from "@/server/db";
import {
  appDayStartHourSchema,
  appTimezoneSchema,
  getSettings,
} from "@/server/settings";
import { readTtsCredentials } from "@/server/tts/credentials";

const count = z.int().min(1);
const rate = z.number().positive();
export const TUTOR_SPEEDS = ["fast", "standard"] as const;
export type TutorSpeed = (typeof TUTOR_SPEEDS)[number];
type At = { profileId: string; db: DbOrTx };

/** 수업을 여는 때에 정해져 그 수업 내내 쓰는 값. */
export async function readTutorRules(
  at: At,
): Promise<{ rules: TutorRules; speed: TutorSpeed }> {
  const s = await getSettings(
    {
      "lesson.check_items.reading": z.literal(CHECK_COUNTS),
      "lesson.extra_practice.reading": z.boolean(),
      "lesson.check_items_min": count,
      "lesson.check_items_step": count,
      "lesson.check_items_max": count,
      "lesson.extra_batch_items": count,
      "lesson.extra_texts_per_lesson": z.int().min(0),
      "lesson.tutor_speed": z.enum(TUTOR_SPEEDS),
    },
    at,
  );
  return {
    rules: {
      parent: {
        checkBase: s["lesson.check_items.reading"],
        allowMore: s["lesson.extra_practice.reading"],
      },
      check: {
        min: s["lesson.check_items_min"],
        step: s["lesson.check_items_step"],
        max: s["lesson.check_items_max"],
      },
      extra: {
        batchItems: s["lesson.extra_batch_items"],
        texts: s["lesson.extra_texts_per_lesson"],
      },
    },
    speed: s["lesson.tutor_speed"],
  };
}

const MS_PER_SECOND = 1000;
/** 화면 자료를 만들 때 쓰는 값. 소리는 인증 값이 있는지만 보고, 단계의 빠르기와 그 수업에 적힌 목소리(chosen)를 함께 준다. */
export async function readTutorScreen(
  level: number,
  at: At,
  chosen: LessonVoice | null,
): Promise<{ slowAfterMs: number; voice: NonNullable<LiveView["voice"]> }> {
  const bandKey = `speech.rate.${bandOf(level)}`;
  const s = await getSettings(
    {
      "lesson.tutor_slow_seconds": rate,
      [bandKey]: rate,
      "speech.rate_ko": rate,
      "tts.rate_factor": rate,
      "tts.rate_factor_ko": rate,
      [SPEED_FACTOR_KEYS.slow]: rate,
      [SPEED_FACTOR_KEYS.fast]: rate,
    } as Record<string, typeof rate>,
    at,
  );
  const speedFactor = speedFactorOf(chosen?.speed ?? "normal", {
    slow: s[SPEED_FACTOR_KEYS.slow],
    fast: s[SPEED_FACTOR_KEYS.fast],
  });
  const { rateFactor, rateFactorKo } = spedFactorsOf(
    {
      rateFactor: s["tts.rate_factor"],
      rateFactorKo: s["tts.rate_factor_ko"],
    },
    speedFactor,
  );
  const voices = chosen?.voices ?? {};
  return {
    slowAfterMs: s["lesson.tutor_slow_seconds"] * MS_PER_SECOND,
    voice: {
      mode: "real",
      isReady: readTtsCredentials(process.env) !== null,
      rates: {
        en: ttsRateOf(s[bandKey], rateFactor),
        ko: ttsRateOf(s["speech.rate_ko"], rateFactorKo),
      },
      ...(Object.keys(voices).length === 0 ? {} : { voices }),
      ...(speedFactor === 1 ? {} : { speedFactor }),
    },
  };
}

const seconds = z.number().positive();
/**
 * 수업 화면을 여는 쪽(session/[id]/page.tsx)이 화면에 주는 값. 수업의 자료(LiveView)보다 먼저 있어야 하는 것들이다:
 * 여는 동안의 기다림 표시와, 재생기의 한도 셋.
 */
export async function readTutorFrame(at?: Pick<At, "db">) {
  const s = await getSettings(
    {
      "ui.wait_hint_seconds": z.tuple([seconds, seconds]),
      "tts.start_timeout_ms": z.int().positive(),
      "tts.prefetch_concurrency": count,
      "speech.speak_end_timeout_extra_seconds": z.number().nonnegative(),
    },
    at,
  );
  return {
    waitHintSeconds: s["ui.wait_hint_seconds"],
    playLimits: {
      startTimeoutMs: s["tts.start_timeout_ms"],
      endExtraMs: s["speech.speak_end_timeout_extra_seconds"] * MS_PER_SECOND,
      ahead: s["tts.prefetch_concurrency"],
    },
  };
}

export type TutorDay = { timezone: string; dayStartHour: number };
/** 학습일을 세는 값. */
export async function readTutorDay(at: At): Promise<TutorDay> {
  const s = await getSettings(
    {
      "app.timezone": appTimezoneSchema,
      "app.day_start_hour": appDayStartHourSchema,
    },
    at,
  );
  return {
    timezone: s["app.timezone"],
    dayStartHour: s["app.day_start_hour"],
  };
}
