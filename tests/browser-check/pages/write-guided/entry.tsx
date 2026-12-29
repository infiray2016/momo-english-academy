// 점검 틀: 문장 틀 쓰기의 여섯 자리 수업(13절 C270 · C271 · C273). 실제 세션 틀(SessionFrame)을 앱의 실제 스타일과 정규 시드 쓰기 4단계 첫 수업으로 그리고,
// 서버 액션 · 음성(가짜 Web Speech)만 쪽 안의 가짜로 바꾼다. 장면은 열기 전에 window.__writeChecks(쓰기 확인의 AI 응답)와 window.__writeHeard(말한 문장)를 차례로 정하고,
// 연 뒤 window.__write 의 기록(부른 액션)과 window.__fakeSpeech 의 읽은 글을 본다. 확인 응답은 서버와 같은 함수(boxedCheckOf)를 거친다.
import { createRoot } from "react-dom/client";
import { SessionFrame } from "@/app/(child)/session/[id]/session-frame";
import type { WritingLesson } from "@/core/seed/schema/lesson";
import { activitiesOf } from "@/core/session/preview";
import {
  discardSessionFrom,
  discardSettingsFrom,
} from "@/core/speech/discard-settings";
import { speechSettingsFrom } from "@/core/speech/listen";
import { boxedCheckOf, boxedVerdictOf } from "@/core/writing/boxed";
import { guidedSpareItemsOf, isBoxed } from "@/core/writing/guided";
import { markMicNoticeSeen } from "@/lib/mic-state";
import { installFakeWebSpeech } from "@/lib/speech/fake-web-speech";
import type { SessionView } from "@/server/session";
import lessonSeed from "../../../../seed/lessons/writing/4/1.json";
import settingsSeed from "../../../../seed/settings.json";

/**
 * AI 응답 하나: 앱의 판정을 그대로 받아 적은 칭찬 · 까닭, 판정이 어긋난 답(contrary — 모두 맞다고 하며 칭찬), 못 부름(fail — 실패 · 하루 상한).
 * 맞고 틀림과 고칠 곳은 늘 앱이 정한다(13절 C273).
 */
type Check = "fail" | { praise: string; reason?: string; contrary?: boolean };

const values = new Map<string, unknown>(
  settingsSeed.settings.map((row) => [row.key, row.value]),
);
const setting = <T,>(key: string): T => {
  if (!values.has(key)) throw new Error(`설정 ${key} 없음`);
  return values.get(key) as T;
};
const lesson = lessonSeed.lessons[0] as unknown as WritingLesson;
const { teach, content } = lesson;
if (!teach || content.shape !== "guided") throw new Error("4단계 수업 꼴");
const guided = content;
const cap = setting<number>("lesson.spares_per_session.writing");
const activities = activitiesOf({ area: "writing", level: 4, content, teach });

const page = window as unknown as {
  __writeChecks?: Check[];
  __writeHeard?: string[];
  __write: {
    calls: { name: string; input: unknown }[];
    action(name: string, input: unknown): Promise<unknown>;
  };
};
const checks = [...(page.__writeChecks ?? [])];
let soloCorrect: boolean[] = [];

function checkReply(input: { activityNo: number; sentences: string[] }) {
  const spare = activities[input.activityNo - 1]?.kind === "spare";
  const picked = spare
    ? guidedSpareItemsOf(soloCorrect, cap).flatMap(
        (i) => guided.sentences[i]?.spare ?? [],
      )
    : guided.sentences;
  const frames = picked.filter(isBoxed);
  const { correct: judged, fix: planned } = boxedVerdictOf(
    frames,
    input.sentences,
  );
  const check = checks.shift() ?? "fail";
  const ai =
    check === "fail"
      ? undefined
      : {
          praise: check.praise,
          sentences: judged.map((ok, index) => ({
            index,
            correct: check.contrary ? true : ok,
          })),
          fixes:
            planned && !check.contrary
              ? [{ ...planned, reason: check.reason ?? "" }]
              : [],
        };
  const { correct, praise, fixes } = boxedCheckOf(frames, input.sentences, ai);
  if (!spare) soloCorrect = correct;
  const [fix] = fixes;
  return {
    ok: true,
    praise,
    correct,
    ...(fix
      ? {
          fix: {
            sentenceIndex: fix.sentenceIndex,
            original: fix.original,
            options: [...fix.distractors, fix.corrected],
            correct: fix.corrected,
            reason: fix.reason,
          },
        }
      : {}),
  };
}

page.__write = {
  calls: [],
  async action(name, input) {
    page.__write.calls.push({ name, input });
    if (name === "checkGuidedWriting")
      return checkReply(input as Parameters<typeof checkReply>[0]);
    if (name === "saveAttempts")
      return {
        ok: true,
        accepted: (input as { clientAttemptId: string }[]).map(
          (a) => a.clientAttemptId,
        ),
        rejected: [],
      };
    return { ok: true };
  },
};

installFakeWebSpeech({
  name: "문장 틀 쓰기",
  source: "손으로 씀 — 장면이 정한 문장을 그대로 말함",
  synthesis: {
    voices: [
      {
        name: "Test English",
        lang: "en-US",
        localService: true,
        default: true,
      },
      {
        name: "Test Korean",
        lang: "ko-KR",
        localService: true,
        default: false,
      },
    ],
    utterances: [{ startAfter: 5, endAfter: 20 }],
  },
  recognitions: (page.__writeHeard ?? []).map((transcript) => ({
    events: [
      { at: 10, type: "start" },
      { at: 20, type: "audiostart" },
      { at: 100, type: "speechstart" },
      {
        at: 300,
        type: "result",
        results: [{ transcript, isFinal: true }],
      },
      { at: 320, type: "speechend" },
    ],
  })),
});
// 마이크 안내는 이 장면의 일이 아니다
markMicNoticeSeen();

const view = {
  sessionId: "00000000-0000-4000-8000-000000000001",
  area: "writing",
  level: 4,
  unit: 1,
  lessonNo: 1,
  title: lesson.title,
  activities,
  current: 1,
  finals: [],
  micGuided: [],
  config: {
    speech: speechSettingsFrom((key) => setting(key)),
    discard: discardSettingsFrom((key) => setting(key)),
    discardSession: discardSessionFrom((key) => setting(key)),
    maxRetries: setting("speech.max_retries"),
    silentItemsMax: setting("speech.silent_items_max"),
    ui: {
      waitHintSeconds: setting("ui.wait_hint_seconds"),
      matchPhraseLevels: setting("ui.match_phrase_levels"),
      autoNextSeconds: setting("ui.auto_next_seconds"),
    },
    speaking: {
      answerMatchPass: setting("speaking.answer_match_pass"),
      answerMaxSeconds: 1,
      prepareSeconds: setting("speaking.prepare_seconds"),
      slowRateFactor: setting("speech.slow_rate_factor"),
    },
  },
  homophones: [],
  lemmaEntries: [],
  meaningWords: [],
  appJudged: false,
  answerShapes: activities.map(() => null),
  openSessionIds: [],
  lesson,
  preview: lesson.preview.map((p) => ({ ...p, added: false })),
  wordPictures: {},
  keyPictures: {},
  showKo: false,
  aiResting: false,
  aiQuestionsResting: false,
  guided: { input: "word-box", sentences: null },
  composition: null,
  rewrite: null,
  spares: {
    show: [],
    skip: activities.flatMap((a, i) => (a.kind === "spare" ? [i + 1] : [])),
    cap,
    outcomes: [],
  },
  teaching: {
    teacher: null,
    praiseSeconds: setting("talk.teacher_praise_seconds"),
    teacherChoices: [],
  },
} as unknown as SessionView;

const root = document.getElementById("root");
if (root) createRoot(root).render(<SessionFrame view={view} />);
