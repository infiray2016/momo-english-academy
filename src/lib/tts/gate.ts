// 준비 기다림 감싸개(AI 음성 spec 설계 3 '준비 기다림 감싸개' · '발화 감시' (1) · 설계 5 '대신 음성', plan 정한 것 1 · 2 · 11 · 접점 마, 묶음 라).
// 사슬은 음성 접점(browser) → 버리는 듣기 층(iOS 만) → 이 감싸개 → 선생님 감싸개 → 화면이다. 화면이 부르는 읽기는 모두 여기를 지난다.
// 읽기마다: 이 판에서 AI 음성으로 읽는 줄인지 가르고 → 이름 확인 · 글 길이 · 멈춘 수업 · 잠김이면 곧바로 기기 음성 → 아니면 읽기를 부른 때부터
// tts.fetch_timeout_ms 동안 소리를 기다린 뒤, 준비됐으면 문서 단위 객체에 그 소리를 걸고(arm), 바뀌는 조건이면 대신 음성 표지를 걸고 안쪽 읽기를
// 부른다. 바뀌는 자리는 문장 사이뿐이다: 바뀌기로 한 문장은 처음부터 끝까지 기기 음성이다(요청자 '한 발화 도중 음성이 갑자기 바뀌지 않도록').
// 기다리는 동안은 안쪽(층 · 접점)에 읽기가 넘어가 있지 않다(기계는 가져오는 중을 보지 않는다). 읽기 끊기 · 다른 읽기 · 듣기 · 마이크 확인 ·
// 쪽 숨김 · 닫기는 기다림과 가져오는 중인 요청을 함께 끊고, 그 읽기는 { kind: "cancelled", fetching: true } 로 끝난다(정한 것 11).
// 감싸개 하나가 수업 하나다: 만들 때 문서 단위 객체의 수업 상태를 비운다.
import type { DeviceVerdict } from "@/core/speech/device";
import type { SpeechSettings } from "@/core/speech/listen";
import { isKoreanLang, type VoiceUse } from "@/core/teacher/voice";
import { normalizeTtsText, ttsTextKindOf } from "@/core/tts/key";
import { ttsFallbackUnit } from "@/core/tts/mode";
import type { NameGuardPeople } from "@/core/tts/name-guard";
import { type TtsFallbackWhy, ttsLinePlan } from "@/core/tts/path";
import { ttsRateOf } from "@/core/tts/rate";
import type { TtsClientSettings } from "@/core/tts/settings";
import type {
  SpeakOptions,
  SpeakOutcome,
  SpeechPort,
} from "@/lib/speech/types";
import type { TtsArm, TtsDocument, TtsLine } from "./document";

export type TtsGateOptions = {
  document: TtsDocument;
  settings: TtsClientSettings;
  /** 틀의 선생님 키(읽기 선택 칸 tts.teacher 가 없을 때 — '인사 듣기'는 후보마다 tts.teacher 로 넘긴다). */
  teacherKey: string | undefined;
  verdict: Pick<DeviceVerdict, "name">;
  /** 아는 낱말을 빈칸으로 이은 글(접점 사). */
  knownWords: string;
  /** 이름 확인의 면제 이름(호칭 · 영어 이름 · 명단의 선생님 이름과 Tori). */
  people: NameGuardPeople;
  /** speech.lang — 읽기 선택 칸에 lang 이 없을 때의 요청 언어. */
  speech: Pick<SpeechSettings, "lang">;
  sessionId?: string | undefined;
};

/** 감싸개가 돌려주는 접점: SpeechPort 에 '가져오는 중인가'만 더한다(미리 받기 메서드는 없다 — AC-28f). */
export type TtsGatedPort = SpeechPort & {
  /** 소리를 기다리는 읽기가 있는가(화면의 가져오는 중 누름 판정용). */
  isFetching(): boolean;
};

/**
 * 읽기 하나를 이 판의 AI 음성 줄로 바꾼다(감싸개와 화면의 미리 받기가 같은 줄 열쇠를 내게 같은 함수를 쓴다). AI 음성으로 읽지 않는 읽기면
 * 없음: 한국어 줄 · 글 자료(켜는 판 3), 빠르기를 넘기지 않은 읽기, 선생님 키가 없는 읽기. 쓰임은 선생님 영어다(회화 화면의 쓰임 — 접점 나
 * TALK_SCREEN_USES): 선생님 감싸개가 넣는 높이 · 목소리 순서나 읽기 선택 칸 tts 가 있으면 선생님 영어로 본다(화면의 미리 받기는 선생님
 * 감싸개 밖에서 부르므로 tts 칸으로 가른다). 빠르기는 기기가 넘긴 값 × tts.rate_factor 를 한 번에 맞춘다(중간에 반올림하지 않는다).
 */
export function ttsLineFor(
  text: string,
  options: SpeakOptions | undefined,
  {
    teacherKey,
    settings,
    speech,
  }: {
    teacherKey: string | undefined;
    settings: Pick<TtsClientSettings, "rateFactor">;
    speech: Pick<SpeechSettings, "lang">;
  },
): TtsLine | undefined {
  const lang = options?.lang ?? speech.lang;
  if (isKoreanLang(lang)) return undefined;
  const teacherLine =
    options?.tts !== undefined ||
    options?.pitch !== undefined ||
    options?.voicePrefer !== undefined;
  if (!teacherLine) return undefined;
  const use: VoiceUse = "teacher_en";
  const teacher = options?.tts?.teacher ?? teacherKey;
  if (teacher === undefined || options?.rate === undefined) return undefined;
  return {
    text,
    use,
    lang,
    teacher,
    rate: ttsRateOf(options.rate, settings.rateFactor),
    kind: ttsTextKindOf({
      kind: options.tts?.kind ?? "fixed",
      named: options.tts?.named ?? false,
    }),
    ...(options.tts?.koHelp === true ? { koHelp: true } : {}),
  };
}

export function ttsGate(
  port: SpeechPort,
  options: TtsGateOptions,
): TtsGatedPort {
  const { document: doc, settings } = options;
  const lineContext = {
    teacherKey: options.teacherKey,
    settings,
    speech: options.speech,
  };
  const now = () => performance.now();
  doc.beginLesson({
    settings,
    unit: ttsFallbackUnit(options.verdict, settings.iosFallbackScope),
    knownWords: options.knownWords,
    people: options.people,
    sessionId: options.sessionId,
  });

  let disposed = false;
  /** 소리를 기다리는 읽기(하나뿐 — 새 읽기가 앞 기다림을 끊는다). */
  let waiting: { cancel(): void } | undefined;

  function cancelWaiting() {
    const current = waiting;
    waiting = undefined;
    current?.cancel();
  }

  /** 길을 걸고 안쪽 읽기를 부른다(같은 차례에서 — 누름 처리 안일 수 있다). 끝나면 쓰이지 않은 표지를 걷는다. */
  function speakArmed(
    text: string,
    speakOptions: SpeakOptions | undefined,
    arm: TtsArm,
  ): Promise<SpeakOutcome> {
    doc.arm(text, arm);
    return port.speak(text, speakOptions).finally(() => doc.disarm(text, arm));
  }

  function speakDevice(
    text: string,
    speakOptions: SpeakOptions | undefined,
    why: TtsFallbackWhy,
    calledAt: number,
  ): Promise<SpeakOutcome> {
    doc.afterLine({ path: "device", why });
    return speakArmed(text, speakOptions, { path: "device", why, calledAt });
  }

  function speakAi(
    text: string,
    speakOptions: SpeakOptions | undefined,
    line: TtsLine,
    calledAt: number,
  ): Promise<SpeakOutcome> {
    return speakArmed(text, speakOptions, {
      path: "ai",
      line,
      calledAt,
      onPath: (result) => doc.afterLine(result),
    });
  }

  function speak(
    text: string,
    speakOptions?: SpeakOptions,
  ): Promise<SpeakOutcome> {
    cancelWaiting();
    if (disposed) return port.speak(text, speakOptions);
    const line = ttsLineFor(text, speakOptions, lineContext);
    if (line === undefined)
      return speakArmed(text, speakOptions, { path: "plain" });
    const calledAt = now();
    const plan = ttsLinePlan({
      lesson: doc.lesson(),
      text: normalizeTtsText(text),
      nameHit: line.kind === "made" && doc.nameHit(text, line.koHelp),
      awake: doc.isAwake(),
    });
    if (plan.path === "device")
      return speakDevice(text, speakOptions, plan.why, calledAt);
    // 이미 받아 둔 소리는 기다리지 않고 같은 차례에서 읽는다(다시 듣기 누름 안)
    if (doc.peekReady(line)) return speakAi(text, speakOptions, line, calledAt);
    return new Promise<SpeakOutcome>((resolve) => {
      const controller = new AbortController();
      const wait = {
        cancel() {
          controller.abort();
          resolve({ kind: "cancelled", fetching: true });
        },
      };
      waiting = wait;
      doc
        .whenReady(line, {
          deadline: calledAt + settings.fetchTimeoutMs,
          signal: controller.signal,
        })
        .then((ready) => {
          if (waiting !== wait) return;
          waiting = undefined;
          if (ready.ok) {
            resolve(speakAi(text, speakOptions, line, calledAt));
          } else if ("why" in ready) {
            resolve(speakDevice(text, speakOptions, ready.why, calledAt));
          } else {
            resolve({ kind: "cancelled", fetching: true });
          }
        });
    });
  }

  const onVisibility = () => {
    if (document.hidden) cancelWaiting();
  };
  document.addEventListener("visibilitychange", onVisibility);

  return {
    device: () => port.device(),
    unlockFromGesture: () => port.unlockFromGesture(),
    speak,
    cancelSpeaking: () => {
      cancelWaiting();
      port.cancelSpeaking();
    },
    listen: (rule, on) => {
      cancelWaiting();
      return port.listen(rule, on);
    },
    checkMicrophone: () => {
      cancelWaiting();
      return port.checkMicrophone();
    },
    dispose: () => {
      if (!disposed) {
        disposed = true;
        cancelWaiting();
        // 수업을 떠나면 남은 미리 받기 줄을 더 보내지 않는다(검토 rev-ra M-5)
        doc.endLesson();
        document.removeEventListener("visibilitychange", onVisibility);
      }
      port.dispose();
    },
    ...(port.openDiscard === undefined
      ? {}
      : { openDiscard: port.openDiscard.bind(port) }),
    ...(port.synthState === undefined
      ? {}
      : { synthState: port.synthState.bind(port) }),
    isFetching: () => waiting !== undefined,
  };
}
