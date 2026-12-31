// 점검 틀: 말하기 · 쓰기 세션의 마이크 보호(13절 C292 · 보완 2). 실제 세션 틀(SessionFrame) · 실제 음성 사슬(브라우저 접점 → 버림 층 → 읽기)을 정규 시드
// 4단계 첫 수업으로 그리고, 서버 액션과 Web Speech 만 쪽 안의 가짜로 바꾼다. 장면은 열기 전에 window.__scene 을 정하고(아래 Scene), 연 뒤
// window.__write.calls(부른 액션)와 window.__fakeSpeech(인식 부름 · 읽은 글과 시각)를 본다. 기기 꼴은 장면이 UA 로 정한다.
import { usePathname } from "next/navigation";
import { createRoot } from "react-dom/client";
import { ResultView } from "@/app/(child)/result/[id]/result-view";
import { SessionFrame } from "@/app/(child)/session/[id]/session-frame";
import { DocBoundaryGuard } from "@/components/doc-boundary-guard";
import type { Teacher } from "@/core/seed/schema/teachers";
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
import { teacherViewOf } from "@/core/teacher/roster";
import { ttsClientSettingsOf, ttsSettingsFrom } from "@/core/tts/settings";
import { markMicNoticeSeen } from "@/lib/mic-state";
import { installFakeWebSpeech } from "@/lib/speech/fake-web-speech";
import {
  registerScopeSettings,
  registerSessionFromLevel,
} from "@/lib/tts/doc-marks";
import { FAKE_AUDIO_DEFAULTS, installFakeAudio } from "@/lib/tts/fake-audio";
import { prepareSessionWake, wakeSessionVoice } from "@/lib/tts/session-wake";
import type { SessionView } from "@/server/session";
import type { ResultView as ResultData } from "@/server/session/result";
import type { SessionTtsView } from "@/server/tts/config";
import speakSeed from "../../../../seed/lessons/speaking/4/1.json";
import writeSeed from "../../../../seed/lessons/writing/4/1.json";
import settingsSeed from "../../../../seed/settings.json";
import teachersSeed from "../../../../seed/teachers.json";

// 이 쪽에는 서버가 없다. 못 들은 듣기의 기록(13절 C378)을 보내면 받았다고 답한다. WebKit 은 file:// 에서 못 보낸 요청을 쪽 오류로 낸다.
const pageFetch = window.fetch.bind(window);
window.fetch = async (input, init) =>
  input === "/api/voice-note"
    ? new Response(null, { status: 204 })
    : input === "/api/tts/speak"
      ? spokenByGoogle(init)
      : pageFetch(input, init);
/** 합성 끝점의 대역: 받은 본문을 남기고 소리 바이트를 준다(소리 출력도 가짜라 내용은 보지 않는다). */
async function spokenByGoogle(init: RequestInit | undefined) {
  page.__tts.push(JSON.parse(String(init?.body)));
  if (scene.draft) {
    // 아이가 이어 쓰는 동안 답이 온다(자동 저장 DRAFT_AUTOSAVE_MS 보다 앞)
    await new Promise((done) => setTimeout(done, 1200));
    return Response.json({ t: "resting" }, { status: 503 });
  }
  return new Response(new ArrayBuffer(64), {
    headers: { "content-type": "audio/mpeg" },
  });
}

type Scene = {
  area: "speaking" | "writing";
  /** 여는 활동(그 앞 활동은 끝난 것으로 둔다). */
  at: { kind: Activity["kind"]; index?: number };
  /** 인식마다의 일(버림도 하나로 센다, 마지막 것이 되풀이된다): audiostart 까지의 시간(ms)과 들릴 글(없으면 소리 없음). after 는 audiostart 뒤 말하기까지의 시간(ms). */
  runs: { as: number; hears?: string; after?: number }[];
  /** 회화의 Google 소리 길로 여는가(13절 C378 (2)). 수업 카드의 누름을 흉내 낸 단추(#start)를 눌러 연다. 새로 불러온 쪽은 곧바로 연다. */
  google?: boolean;
  /** 시드와 다르게 볼 설정값. */
  settings?: Record<string, unknown>;
  /** 앞서 새로 열기 안내에 닿았던 활동으로 여는가. */
  guided?: boolean;
  /** 여는 활동만 남기고 모두 끝난 것으로 두고, 끝내면 결과 화면으로 · '다음 수업'이면 둘째 세션으로 옮겨 간다(지킴 조각도 그린다). */
  flow?: boolean;
  /** 고른 선생님이 없어 '선생님을 골라요'부터 여는가. */
  choose?: boolean;
  /** 쓰기 6단계의 초고 활동으로 여는가. 합성 끝점은 늦게 '쉬는 중'으로 답한다. */
  draft?: boolean;
};

const page = window as unknown as {
  __scene: Scene;
  /** 합성 끝점이 받은 본문. */
  __tts: { text: string; use: string; teacher: string; sessionId: string }[];
  /** flow 의 지금 쪽 길(stubs/next-navigation). */
  __path?: string;
  __write: {
    calls: { name: string; input: unknown }[];
    action(name: string, input: unknown): Promise<unknown>;
  };
};
const scene = page.__scene;
page.__tts = [];
if (scene.google)
  installFakeAudio({
    ...FAKE_AUDIO_DEFAULTS,
    initial: "suspended",
    durationMs: 300,
  });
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

const SESSION = "00000000-0000-4000-8000-000000000001";
const NEXT_SESSION = "00000000-0000-4000-8000-000000000002";
const seedLesson = (scene.area === "speaking" ? speakSeed : writeSeed)
  .lessons[0];
if (!seedLesson) throw new Error("4단계 첫 수업이 없다");
const { teach, ...plainLesson } = seedLesson;
// 6단계 시드가 아직 없어 초고 활동에 드는 칸만 손으로 쓴다
const lesson = scene.draft
  ? {
      ...plainLesson,
      content: {
        shape: "composition",
        task: "주말에 한 일을 써요.",
        example: "I went to the park.",
        hints: [],
      },
    }
  : seedLesson;
const level = scene.draft ? 6 : 4;
const activities = activitiesOf({
  area: scene.area,
  level,
  content: lesson.content,
  teach: scene.draft ? undefined : teach,
  thinkout: scene.draft,
} as unknown as ActivityModelInput);
const teacherViews = (teachersSeed.teachers as unknown as Teacher[]).map(
  teacherViewOf,
);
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
    // 새로 불러오기 앞에 보낸 것도 장면이 볼 수 있게 이 창에 둔다. 쪽이 닫히며 숨을 때의 저장과 가르려고 화면이 보이던 때의 것만 둔다
    if (
      name === "saveAttempts" &&
      scene.draft &&
      document.visibilityState === "visible"
    )
      sessionStorage.setItem(
        "saved",
        (sessionStorage.getItem("saved") ?? "") + JSON.stringify(input),
      );
    if (name === "startLesson") return { ok: true, sessionId: NEXT_SESSION };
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
  recognitions: scene.runs.map(({ as, hears, after = 100 }) => ({
    events: [
      { at: 5, type: "start" },
      { at: as, type: "audiostart" },
      ...(hears === undefined
        ? []
        : [
            { at: as + after, type: "speechstart" as const },
            {
              at: as + after + 200,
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
  sessionId: SESSION,
  area: scene.area,
  level,
  unit: 1,
  lessonNo: 1,
  title: lesson.title,
  activities,
  current,
  finals: activities.flatMap((_, i) =>
    i + 1 < current || (scene.flow && i + 1 > current) ? [i + 1] : [],
  ),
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
  openSessionIds: [SESSION, NEXT_SESSION],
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
  composition: scene.draft
    ? {
        amount: { unit: "words", min: 30, max: 50 },
        thinkout: {
          state: "done",
          summary: "공원에 갔어요.",
          words: ["park"],
          starters: ["I went to"],
        },
        thinkoutTurn: null,
        draftText: null,
      }
    : null,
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
    teacherChoices: scene.choose ? teacherViews : [],
  },
} as unknown as SessionView;

const root = document.getElementById("root");
const tts: SessionTtsView | null = scene.google
  ? {
      on: true,
      // '쉬는 중'으로 새로 불러온 쪽이면 서버도 그렇게 답한다
      resting: window.location.search.includes("voice=resting"),
      settings: ttsClientSettingsOf(ttsSettingsFrom(read)),
      teacherKey: "mina",
    }
  : null;

/** flow: 쪽 길대로 세션 → 결과 → 둘째 세션. 루트 틀처럼 지킴 조각이 앞에 있다. */
function Flow() {
  const path = usePathname();
  return (
    <>
      <DocBoundaryGuard />
      {path === `/result/${SESSION}` ? (
        <ResultView
          view={resultView}
          voice={tts && { tts, discard: view.config.discard }}
        />
      ) : path === `/session/${NEXT_SESSION}` ? (
        <SessionFrame
          key={path}
          view={{ ...view, sessionId: NEXT_SESSION, current: 1, finals: [] }}
          tts={tts}
        />
      ) : (
        <SessionFrame key={path} view={view} tts={tts} />
      )}
    </>
  );
}
const resultView = {
  sessionId: SESSION,
  area: scene.area,
  level,
  unit: 1,
  kind: "regular",
  writingPart: null,
  title: lesson.title,
  next: { kind: "lesson", lessonId: "00000000-0000-4000-8000-000000000003" },
  waitHintSeconds: view.config.ui.waitHintSeconds,
  speech: view.config.speech,
  starsPerLesson: 1,
  metWords: lesson.preview.slice(0, 2),
  recapView: {
    lineKo: teach.recap.closeKo,
    frame: { frameEn: teach.recap.frameEn, chips: teach.recap.chips },
    teacher: teacherViews[0] ?? null,
  },
} as unknown as ResultData;

page.__path = `/session/${SESSION}`;
const show = () => {
  if (root)
    createRoot(root).render(
      scene.flow ? <Flow /> : <SessionFrame view={view} tts={tts} />,
    );
};
if (scene.google && !window.location.search.includes("voice=")) {
  registerScopeSettings(true);
  registerSessionFromLevel(setting("tts.session_from_level"));
  void prepareSessionWake({ renew: true }).then(() => {
    const card = document.createElement("button");
    card.id = "start";
    card.textContent = "수업 카드";
    card.onclick = () => {
      wakeSessionVoice();
      card.remove();
      show();
    };
    document.body.append(card);
  });
} else show();
