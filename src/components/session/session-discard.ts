// 말하기 · 쓰기 세션에서 버리는 듣기 층을 켜고 끄는 문(13절 C292 보완 2 (1) · (2) · 보완 4). 음성 접점과 층 사이를 골라 준다.
// - 층을 쓰는 때: 말하는 활동이고, speech.discard_session 이 always 이거나 이 문서에서 마이크가 안 잡힌 것으로 본 때(after_silence — 띠 감지에 걸린
//   무음 한 번, 또는 단추로 끝낸 긴 무음이 들린 듣기 없이 두 번 이어짐). 멀쩡한 마이크에서 아이가 한 번 말없이 누른 것으로는 켜지 않는다. 그 밖에는 읽기와
//   듣기를 음성 접점에 곧바로 넘겨 보호를 넣기 전과 같은 길로 간다. off 와 켜지 않은 기기(speech.discard_mode)에서는 층이 아예 없다.
// - 말하지 않는 활동(듣기 이해 …)에 들어가면 열린 버림을 닫고, 그 활동의 읽기는 버림이 다 닫힌 뒤에 나간다: 듣지 않는 동안 마이크를 열어 두지 않는다.
//   층에 leave 만 알리면 다음 읽기가 버림을 다시 열기 때문에 읽기를 층에 넘기지 않는다.
// - 못 들은 듣기에서 층을 켤 때 그 듣기를 층에 알린다(adopt). 알리지 않으면 층은 앞 세션이 없다고 보아 첫 회복을 버림 없이 연다.
// - 잠금 풀기는 늘 층을 거친다(층이 쉬는 동안에도 누름이 있었음을 알아야 켠 뒤 버림을 열 수 있다). 층은 음성 접점의 같은 부름을 그대로 넘긴다.
import { layerSilenceOf, type SilenceKind } from "@/core/speaking/mic-silence";
import type { DiscardSession } from "@/core/speech/discard-settings";
import type { ListenOutcome } from "@/core/speech/listen";
import {
  type DiscardLayer,
  type DiscardLayerOptions,
  discardLayerFor,
} from "@/lib/speech/discard-layer";
import type { SpeakOutcome, SpeechPort } from "@/lib/speech/types";

/** 문서 하나에서 이어지는 사실. 문서를 새로 불러오면 비어 층이 다시 쉰다. */
export type MicPage = {
  /** 마이크가 안 잡힌 것으로 보았는가(after_silence 의 층이 켜짐). */
  silent: boolean;
  /** 층을 켜기 전까지 이어진 못 들은 듣기 수(없으면 0). 안내의 셈과 따로다. */
  quiet?: number;
};
const THIS_PAGE: MicPage = { silent: false };

export type SessionDiscard = {
  /** 활동 조각 쪽으로 이어지는 음성 접점. */
  port: SpeechPort;
  /** 지금 쓰는 층(쉬는 중 · 말하지 않는 활동이면 없음). */
  layer(): DiscardLayer | undefined;
  /** 끝난 듣기 하나와 그 갈래 — after_silence 면 못 들은 듣기의 셈이 차는 때 여기서 층이 켜진다. */
  listened(kind: SilenceKind, outcome: ListenOutcome): void;
  /** 활동이 바뀜(말로 답하는 활동인가). 같은 값이면 아무 일도 없다. */
  enter(spoken: boolean): void;
  leave(): void;
};

/** 층을 둘 수 없는 기기 · off 면 null(음성 접점을 그대로 쓴다). */
export function sessionDiscardFor(
  created: SpeechPort,
  {
    when,
    spoken: first,
    page = THIS_PAGE,
    ...options
  }: DiscardLayerOptions & {
    when: DiscardSession;
    spoken: boolean;
    page?: MicPage | undefined;
  },
): SessionDiscard | null {
  if (when === "off") return null;
  /** 열려 있는(end 가 오지 않은) 버림. */
  const open = new Set<object>();
  /** 버림이 닫히기를 기다리는 말하지 않는 활동의 읽기. */
  let waiting: { start(): void; drop(): void }[] = [];
  let cap: ReturnType<typeof setTimeout> | undefined;

  function flush(act: "start" | "drop") {
    clearTimeout(cap);
    cap = undefined;
    const due = waiting;
    waiting = [];
    for (const read of due) read[act]();
  }

  const inner = watchedDiscards(created, open, () => {
    if (open.size === 0) flush("start");
  });
  const layer = discardLayerFor(inner, options);
  if (!layer) return null;

  let spoken = first;
  const armed = () => when === "always" || page.silent;
  const using = () => (spoken && armed() ? layer : undefined);

  /** 층을 거치지 않는 읽기. 닫는 중인 버림이 있으면 그 끝(늦어도 stop 뒤 end 상한)까지 기다린다. */
  function speakPlain(
    ...[text, options_]: Parameters<SpeechPort["speak"]>
  ): Promise<SpeakOutcome> {
    if (open.size === 0) return created.speak(text, options_);
    return new Promise((resolve, reject) => {
      waiting.push({
        start: () => created.speak(text, options_).then(resolve, reject),
        drop: () => resolve({ kind: "cancelled" }),
      });
      cap ??= setTimeout(() => {
        // end 가 오지 않는 버림은 닫힌 것으로 친다(층의 기계와 같은 상한 — 뒤 읽기마다 다시 기다리지 않게)
        open.clear();
        flush("start");
      }, options.speech.watchdogExtraMs);
    });
  }

  return {
    port: {
      device: () => created.device(),
      unlockFromGesture: () => layer.port.unlockFromGesture(),
      speak: (text, on) =>
        using()?.port.speak(text, on) ?? speakPlain(text, on),
      cancelSpeaking() {
        flush("drop");
        (using()?.port ?? created).cancelSpeaking();
      },
      listen: (rule, on) => (using()?.port ?? created).listen(rule, on),
      checkMicrophone: () => (using()?.port ?? created).checkMicrophone(),
      dispose() {
        flush("drop");
        layer.port.dispose();
      },
    },
    layer: using,
    listened(kind, outcome) {
      const { quiet, arm } = layerSilenceOf(page.quiet ?? 0, kind, outcome);
      page.quiet = quiet;
      if (!arm) return;
      const before = armed();
      page.silent = true;
      if (!before) layer.adopt(outcome);
    },
    enter(next) {
      if (spoken === next) return;
      spoken = next;
      flush("drop");
      if (armed()) layer.leave();
    },
    leave() {
      flush("drop");
      if (armed()) layer.leave();
    },
  };
}

/** 열린 버림을 open 에 담고 끝날 때마다 알리는 접점. 버림을 열 수 없는 접점은 그대로 둔다. */
function watchedDiscards(
  port: SpeechPort,
  open: Set<object>,
  onEnd: () => void,
): SpeechPort {
  const openDiscard = port.openDiscard?.bind(port);
  if (!openDiscard) return port;
  return {
    device: () => port.device(),
    unlockFromGesture: () => port.unlockFromGesture(),
    speak: (text, options) => port.speak(text, options),
    cancelSpeaking: () => port.cancelSpeaking(),
    listen: (rule, on) => port.listen(rule, on),
    checkMicrophone: () => port.checkMicrophone(),
    dispose: () => port.dispose(),
    ...(port.synthState ? { synthState: port.synthState.bind(port) } : {}),
    openDiscard(on) {
      const id = {};
      open.add(id);
      return openDiscard({
        ...on,
        end: () => {
          open.delete(id);
          on.end?.();
          onEnd();
        },
      });
    },
  };
}
