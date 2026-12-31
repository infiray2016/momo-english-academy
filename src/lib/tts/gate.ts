// 준비 기다림 감싸개(AI 음성 spec 설계 3 '준비 기다림 감싸개' · '발화 감시' (1) · 설계 5 '대신 음성', plan 정한 것 1 · 2 · 11 · 접점 마, 묶음 라).
// 사슬은 음성 접점(browser) → 버리는 듣기 층(iOS 만) → 이 감싸개 → 선생님 감싸개 → 화면이다. 화면이 부르는 읽기는 모두 여기를 지난다.
// 읽기마다: 이 판에서 AI 음성으로 읽는 줄인지 가르고 → 글 길이 · 멈춘 수업 · 잠김이면 곧바로 기기 음성 → 아니면 읽기를 부른 때부터
// tts.fetch_timeout_ms 동안 소리를 기다린 뒤, 준비됐으면 문서 단위 객체에 그 소리를 걸고(arm), 바뀌는 조건이면 대신 음성 표지를 걸고 안쪽 읽기를
// 부른다. 바뀌는 자리는 문장 사이뿐이다: 바뀌기로 한 문장은 처음부터 끝까지 기기 음성이다(요청자 '한 발화 도중 음성이 갑자기 바뀌지 않도록').
// 기다리는 동안은 안쪽(층 · 접점)에 읽기가 넘어가 있지 않다(기계는 가져오는 중을 보지 않는다). 읽기 끊기 · 다른 읽기 · 듣기 · 마이크 확인 ·
// 쪽 숨김 · 닫기는 기다림과 가져오는 중인 요청을 함께 끊고, 그 읽기는 { kind: "cancelled", fetching: true } 로 끝난다(정한 것 11).
// 감싸개 하나가 수업 하나다: 만들 때 문서 단위 객체의 수업 상태를 비운다.
// 누름이 소리 출력을 깨우는 중이면(C255 보완 4) 잠김으로 정하기 전에 tts.start_timeout_ms 까지 깨어나기를 기다린 뒤 길을 다시 정한다.
// 이 기다림도 위의 기다림과 같이 끊기고 같은 꼴로 끝난다.
// tts.keep_ai 가 참이면(keep — 13절 C363) 기기 음성으로 가는 까닭은 '쉬는 중'뿐이다. 그 밖의 까닭은 그 문장만 소리 없음(speakNone)이고 다음 문장은
// 다시 AI 음성이다. 기다림의 상한은 tts.keep_wait_ms(앞 문장이 실패했으면 tts.fetch_timeout_ms)이고 그 안에서 실패한 요청을 다시 보낸다.
import type { DeviceVerdict } from "@/core/speech/device";
import type { SpeechSettings } from "@/core/speech/listen";
import { isKoreanLang, type VoiceUse } from "@/core/teacher/voice";
import { normalizeTtsText, ttsTextKindOf } from "@/core/tts/key";
import { ttsFallbackUnit } from "@/core/tts/mode";
import {
  type TtsFallbackWhy,
  type TtsLinePlan,
  ttsKeepWaitOf,
  ttsLinePlan,
} from "@/core/tts/path";
import { ttsRateOf } from "@/core/tts/rate";
import type { TtsClientSettings } from "@/core/tts/settings";
import type {
  SpeakOptions,
  SpeakOutcome,
  SpeechPort,
} from "@/lib/speech/types";
import type { TtsArm, TtsDocument, TtsLine } from "./document";

/** 한국어 줄도 AI 음성으로 읽는 화면이 넘긴다(말하기 · 쓰기 세션 — 13절 C378 (2)). rate 는 speech.rate_ko 다. */
export type TtsKorean = Readonly<{ rate: number }>;

export type TtsGateOptions = {
  document: TtsDocument;
  settings: TtsClientSettings;
  /** 없으면 한국어 줄은 AI 음성으로 읽지 않는다(회화). */
  korean?: TtsKorean | undefined;
  /** 틀의 선생님 키(읽기 선택 칸 tts.teacher 가 없을 때 — '인사 듣기'는 후보마다 tts.teacher 로 넘긴다). */
  teacherKey: string | undefined;
  /** 선생님별 고른 목소리의 후보 key(그 수업에 적힌 값, 13절 C362). 고르지 않았으면 칸이 없다. */
  voices?: Readonly<Record<string, string>> | undefined;
  verdict: Pick<DeviceVerdict, "name">;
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
 * 없음: 한국어 줄(korean 을 넘긴 화면은 선생님 한국어로 읽음) · 글 자료(켜는 판 3), 빠르기를 넘기지 않은 읽기, 선생님 키가 없는 읽기. 쓰임은 선생님 영어다(회화 화면의 쓰임 — 접점 나
 * TALK_SCREEN_USES): 선생님 감싸개가 넣는 높이 · 목소리 순서나 읽기 선택 칸 tts 가 있으면 선생님 영어로 본다(화면의 미리 받기는 선생님
 * 감싸개 밖에서 부르므로 tts 칸으로 가른다). 빠르기는 기기가 넘긴 값 × tts.rate_factor 를 한 번에 맞춘다(중간에 반올림하지 않는다).
 */
export function ttsLineFor(
  text: string,
  options: SpeakOptions | undefined,
  {
    teacherKey,
    voices,
    korean,
    settings,
    speech,
  }: {
    teacherKey: string | undefined;
    voices?: Readonly<Record<string, string>> | undefined;
    korean?: TtsKorean | undefined;
    settings: Pick<TtsClientSettings, "rateFactor"> &
      Partial<Pick<TtsClientSettings, "rateFactorKo">>;
    speech: Pick<SpeechSettings, "lang">;
  },
): TtsLine | undefined {
  const lang = options?.lang ?? speech.lang;
  const inKorean = isKoreanLang(lang);
  if (inKorean && korean === undefined) return undefined;
  const teacherLine =
    options?.tts !== undefined ||
    options?.pitch !== undefined ||
    options?.voicePrefer !== undefined;
  if (!teacherLine) return undefined;
  const use: VoiceUse = inKorean ? "teacher_ko" : "teacher_en";
  const teacher = options?.tts?.teacher ?? teacherKey;
  // 한국어 줄의 빠르기는 기기 음성처럼 speech.rate_ko 하나다(넘긴 빠르기는 영어의 것)
  const [rate, factor] = inKorean
    ? [korean?.rate, settings.rateFactorKo]
    : [options?.rate, settings.rateFactor];
  if (teacher === undefined || rate === undefined || factor === undefined)
    return undefined;
  const voice = voices?.[teacher];
  return {
    text,
    use,
    lang,
    teacher,
    ...(voice === undefined ? {} : { voice }),
    rate: ttsRateOf(rate, factor),
    kind: ttsTextKindOf({
      kind: options?.tts?.kind ?? "fixed",
      named: options?.tts?.named ?? false,
    }),
  };
}

export function ttsGate(
  port: SpeechPort,
  options: TtsGateOptions,
): TtsGatedPort {
  const { document: doc, settings } = options;
  const lineContext = {
    teacherKey: options.teacherKey,
    voices: options.voices,
    korean: options.korean,
    settings,
    speech: options.speech,
  };
  const now = () => performance.now();
  doc.beginLesson({
    settings,
    unit: ttsFallbackUnit(
      options.verdict,
      settings.iosFallbackScope,
      settings.keepAi,
    ),
    sessionId: options.sessionId,
    voices: options.voices,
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

  /**
   * 소리 없음(keep 만). 안쪽 접점까지 꼭 부른다: 버리는 듣기 층이 그 읽기를 '들려주지 못함'으로 받아야 차례가 멈추지 않는다.
   */
  function speakNone(
    text: string,
    speakOptions: SpeakOptions | undefined,
    why: TtsFallbackWhy,
    calledAt: number,
  ): Promise<SpeakOutcome> {
    doc.afterLine({ path: "none", why });
    return speakArmed(text, speakOptions, { path: "none", why, calledAt });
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

  /** 그 줄의 길(차례: 멈춘 수업 → 글 길이 → 깨어 있음 — core/tts/path 그대로). */
  function planOf(text: string): TtsLinePlan {
    return ttsLinePlan({
      lesson: doc.lesson(),
      text: normalizeTtsText(text),
      awake: doc.isAwake(),
      keep: settings.keepAi,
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
    const plan = planOf(text);
    // 잠김의 까닭이 '누름이 아직 깨우는 중'뿐이면 깨어나기를 기다린 뒤 길을 다시 정한다(C255 보완 4). 잠김은 판정의 마지막 차례라
    // 멈춘 수업 · 글 길이에 걸린 글은 여기 오지 않는다(기다림과 상관없이 곧바로 기기 음성)
    if (plan.path !== "ai" && plan.why === "locked") {
      // keep 은 깨우는 중이 아니어도 누름 밖에서 한 번 깨워 보고 기다린다(한 읽기에서 한 번만 — 기다린 뒤에도 잠겨 있으면 소리 없음)
      if (settings.keepAi && !doc.isWaking()) doc.output.wake("resume");
      if (settings.keepAi || doc.isWaking())
        return afterWake(text, speakOptions, line, calledAt);
    }
    return route(text, speakOptions, line, calledAt, plan);
  }

  /**
   * 깨어나기를 tts.start_timeout_ms 까지 기다린 뒤 길을 정한다. 기다리는 동안 합성 요청을 내지 않는다(끝내 깨지 않으면 요청 0 으로 잠김).
   * 기다린 줄도 뒤의 시작 상한(재생을 부른 뒤 소리 시작까지)은 그대로 받는다: 기다린 시간을 시작 상한에서 빼지 않는다(두 구간은 따로 —
   * 깨어나기는 소리 출력의 일, 시작 상한은 그 줄의 재생 일이다). 준비 기다림의 상한(읽기를 부른 때 + tts.fetch_timeout_ms)은 지금 규칙
   * 그대로 읽기를 부른 때부터 잰다. keep 은 깨어남을 기다린 끝부터 잰다(잠깐 잠든 출력 때문에 소리를 받을 시간이 줄지 않게).
   */
  function afterWake(
    text: string,
    speakOptions: SpeakOptions | undefined,
    line: TtsLine,
    calledAt: number,
  ): Promise<SpeakOutcome> {
    return new Promise<SpeakOutcome>((resolve) => {
      const controller = new AbortController();
      const wait = {
        cancel() {
          controller.abort();
          resolve({ kind: "cancelled", fetching: true });
        },
      };
      // 기다리는 읽기는 하나뿐이다: 새 읽기는 이 기다림을 끊으므로 같은 문서의 다른 줄이 먼저 길을 정해 차례가 뒤바뀌지 않는다
      waiting = wait;
      void doc
        .whenAwake(settings.startTimeoutMs, controller.signal)
        .then(() => {
          if (waiting !== wait) return;
          waiting = undefined;
          resolve(
            route(
              text,
              speakOptions,
              line,
              calledAt,
              planOf(text),
              settings.keepAi ? now() : calledAt,
            ),
          );
        });
    });
  }

  /** 정한 길로 읽는다(기기 음성 · 소리 없음 · 받아 둔 소리 · 준비 기다림). waitFrom 은 준비 기다림의 상한을 재기 시작하는 때다. */
  function route(
    text: string,
    speakOptions: SpeakOptions | undefined,
    line: TtsLine,
    calledAt: number,
    plan: TtsLinePlan,
    waitFrom = calledAt,
  ): Promise<SpeakOutcome> {
    if (plan.path === "device")
      return speakDevice(text, speakOptions, plan.why, calledAt);
    if (plan.path === "none")
      return speakNone(text, speakOptions, plan.why, calledAt);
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
          deadline:
            waitFrom +
            (settings.keepAi
              ? ttsKeepWaitOf(doc.lesson(), settings)
              : settings.fetchTimeoutMs),
          signal: controller.signal,
          ...(settings.keepAi
            ? { keep: { retryWaitsMs: settings.keepRetryWaitsMs } }
            : {}),
        })
        .then((ready) => {
          if (waiting !== wait) return;
          waiting = undefined;
          if (ready.ok) {
            resolve(speakAi(text, speakOptions, line, calledAt));
          } else if ("none" in ready) {
            resolve(speakNone(text, speakOptions, ready.why, calledAt));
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
