import type { StartJudgement } from "@/core/lesson-list/state";

/** 수업 시작의 결과. 고정 수업의 시작(index.ts)과 AI 읽기 수업의 시작(tutor.ts)이 함께 쓴다. */
export type StartOutcome =
  | { ok: true; sessionId: string }
  | {
      ok: false;
      reason:
        | Extract<StartJudgement, { ok: false }>["reason"]
        | "needs_confirm"
        | "invalid"
        | "no_profile"
        | "unavailable"
        // 1-가 하루 안전 상한에 닿은 학습일의 AI 가 필요한 수업(13절 C50 (2) · C80 — '토리가 잠깐 쉬어요')
        | "ai_resting";
      /** feedback_pending 의 첫 세션(서버 액션이 그 첨삭을 한 번 더 부른다). */
      draftSessionId?: string;
    };
