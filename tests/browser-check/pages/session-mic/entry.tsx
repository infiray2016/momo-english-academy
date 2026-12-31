// 점검 틀: 말하기 · 쓰기 세션의 마이크 보호(13절 C292 · 보완 2). 실제 세션 틀(SessionFrame) · 실제 음성 사슬(브라우저 접점 → 버림 층 → 읽기)을 정규 시드
// 4단계 첫 수업으로 그리고, 서버 액션과 Web Speech 만 쪽 안의 가짜로 바꾼다. 장면은 열기 전에 window.__scene 을 정하고(아래 Scene), 연 뒤
// window.__write.calls(부른 액션)와 window.__fakeSpeech(인식 부름 · 읽은 글과 시각)를 본다. 기기 꼴은 장면이 UA 로 정한다.
import { createRoot } from "react-dom/client";
import { SessionFrame } from "@/app/(child)/session/[id]/session-frame";
import {
  type Activity,
  type ActivityModelInput,
  activitiesOf,
} from "@/core/session/preview";
import {
  discardSessionFrom,
  discardSettingsFrom,
} from "@/core/speech/discard-settings";
import { listenFixFrom, speechSettingsFrom } from "@/core/speech/listen";
import { markMicNoticeSeen } from "@/lib/mic-state";
import { installFakeWebSpeech } from "@/lib/speech/fake-web-speech";
import type { SessionView } from "@/server/session";
import speakSeed from "../../../../seed/lessons/speaking/4/1.json";
import writeSeed from "../../../../seed/lessons/writing/4/1.json";
import settingsSeed from "../../../../seed/settings.json";

// 이 쪽에는 서버가 없다. 못 들은 듣기의 기록(13절 C378)을 보내면 받았다고 답한다. WebKit 은 file:// 에서 못 보낸 요청을 쪽 오류로 낸다.
const pageFetch = window.fetch.bind(window);
window.fetch = async (input, init) =>
  input === "/api/voice-note"
    ? new Response(null, { status: 204 })
    : pageFetch(input, init);

type Scene = {
  area: "speaking" | "writing";
  /** 여는 활동(그 앞 활동은 끝난 것으로 둔다). */
  at: { kind: Activity["kind"]; index?: number };
  /** 인식마다의 일(버림도 하나로 센다, 마지막 것이 되풀이된다): audiostart 까지의 시간(ms)과 들릴 글(없으면 소리 없음). */
  runs: { as: number; hears?: string }[];
  /** 시드와 다르게 볼 설정값. */
  settings?: Record<string, unknown>;
  /** 앞서 새로 열기 안내에 닿았던 활동으로 여는가. */
  guided?: boolean;
};

const page = window as unknown as {
  __scene: Scene;
  __write: {
    calls: { name: string; input: unknown }[];
    action(name: string, input: unknown): Promise<unknown>;
  };
};
const scene = page.__scene;
const values = new Map<string, unknown>(
  settingsSeed.settings.map((row) => [row.key, row.value]),
);
for (const [key, value] of Object.entries(scene.settings ?? {}))
  values.set(key, value);
const setting = <T,>(key: string): T => {
  if (!values.has(key)) throw new Error(`설정 ${key} 없음`);
  return values.get(key) as T;
};
const read = (key: string) => setting(key);

const lesson = (scene.area === "speaking" ? speakSeed : writeSeed).lessons[0];
if (!lesson) throw new Error("4단계 첫 수업이 없다");
const activities = activitiesOf({
  area: scene.area,
  level: 4,
  content: lesson.content,
  teach: lesson.teach,
} as unknown as ActivityModelInput);
const current =
  activities.findIndex(
    (a) =>
      a.kind === scene.at.kind &&
      (scene.at.index === undefined ||
        ("index" in a && a.index === scene.at.index)),
  ) + 1;
if (current === 0) throw new Error(`활동 ${scene.at.kind} 없음`);

page.__write = {
  calls: [],
  async action(name, input) {
    page.__write.calls.push({ name, input });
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
  name: "말하기 · 쓰기 세션의 마이크",
  source: "손으로 씀 — 장면이 정한 인식을 차례로 돌려준다",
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
    utterances: [{ startAfter: 5, endAfter: 60 }],
  },
  recognitions: scene.runs.map(({ as, hears }) => ({
    events: [
      { at: 5, type: "start" },
      { at: as, type: "audiostart" },
      ...(hears === undefined
        ? []
        : [
            { at: as + 100, type: "speechstart" as const },
            {
              at: as + 300,
              type: "result" as const,
              results: [{ transcript: hears, isFinal: true }],
            },
          ]),
    ],
    // 실제 기기처럼 stop 뒤 end 까지 시간이 걸린다
    onStop: [{ at: 120, type: "end" }],
  })),
});
// 마이크 안내는 이 장면의 일이 아니다
markMicNoticeSeen();

const view = {
  sessionId: "00000000-0000-4000-8000-000000000001",
  area: scene.area,
  level: 4,
  unit: 1,
  lessonNo: 1,
  title: lesson.title,
  activities,
  current,
  finals: Array.from({ length: current - 1 }, (_, i) => i + 1),
  micGuided: scene.guided ? [current] : [],
  config: {
    speech: { ...speechSettingsFrom(read), ...listenFixFrom(read) },
    discard: discardSettingsFrom(read),
    discardSession: discardSessionFrom(read),
    maxRetries: setting("speech.max_retries"),
    silentItemsMax: setting("speech.silent_items_max"),
    ui: {
      waitHintSeconds: setting("ui.wait_hint_seconds"),
      matchPhraseLevels: setting("ui.match_phrase_levels"),
      autoNextSeconds: setting("ui.auto_next_seconds"),
    },
    speaking: {
      answerMatchPass: setting("speaking.answer_match_pass"),
      answerMaxSeconds: 15,
      prepareSeconds: setting("speaking.prepare_seconds"),
      slowRateFactor: setting("speech.slow_rate_factor"),
    },
  },
  homophones: [],
  lemmaEntries: [],
  meaningWords: [],
  appJudged: false,
  answerShapes: activities.map(() => null),
  openSessionIds: ["00000000-0000-4000-8000-000000000001"],
  lesson,
  preview: lesson.preview.map((p) => ({ ...p, added: false })),
  wordPictures: {},
  keyPictures: {},
  showKo: false,
  aiResting: false,
  aiQuestionsResting: false,
  guided:
    scene.area === "writing"
      ? {
          input: "word-box",
          sentences: ["I am a good singer.", "My friend is a good artist."],
        }
      : null,
  composition: null,
  rewrite: null,
  spares: {
    show: [],
    skip: activities.flatMap((a, i) => (a.kind === "spare" ? [i + 1] : [])),
    cap: setting(`lesson.spares_per_session.${scene.area}`),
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
