// 점검 틀용 대역(write-guided 쪽): 세션 틀이 부르는 서버 액션. 실제 서버는 부르지 않고 쪽 안의 가짜 서버(window.__write — pages/write-guided/entry.tsx)가
// 답하고 부른 값을 남긴다.
type WritePage = { action(name: string, input: unknown): Promise<unknown> };

const call =
  (name: string) =>
  (input?: unknown): Promise<never> =>
    (window as unknown as { __write: WritePage }).__write.action(
      name,
      input,
    ) as Promise<never>;

export const saveAttempts = call("saveAttempts");
export const finishSession = call("finishSession");
export const leaveSession = call("leaveSession");
export const recheckAiRest = call("recheckAiRest");
export const reportSessionMic = call("reportSessionMic");
export const startLesson = call("startLesson");
export const evaluateSpeakingAnswer = call("evaluateSpeakingAnswer");
export const checkGuidedWriting = call("checkGuidedWriting");
export const thinkoutNext = call("thinkoutNext");
export const submitDraft = call("submitDraft");
export const submitRewrite = call("submitRewrite");
export const draftFeedbackStatus = call("draftFeedbackStatus");
export const chooseTeacher = call("chooseTeacher");
