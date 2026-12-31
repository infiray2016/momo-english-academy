// 회화 화면의 목소리 기록을 보낸다(13절 C363, 꼴은 core/tts/voice-note). 같은 일 · 같은 까닭은 한 화면에서 한 번만 보낸다. 새로 불러오기 바로
// 앞에도 보내므로 keepalive 를 쓴다(그래도 쪽이 바뀌며 끊길 수 있어, 새로 불러온 쪽이 여는 기록에 까닭을 함께 싣는다). 실패는 삼킨다: 기록 때문에 수업이 멈추지 않는다. 글은 싣지 않는다.
import { MIC_BROWSER_MAX } from "@/core/profile/start";
import type {
  UnheardNote,
  VoiceNote,
  VoiceNoteEvent,
} from "@/core/tts/voice-note";

export const VOICE_NOTE_PATH = "/api/voice-note";

export type VoiceNoter = { note(event: VoiceNoteEvent): void };

/** 목소리 기록 · 못 들은 듣기 한 줄을 끝점으로 보낸다. */
export function postNote(note: VoiceNote | UnheardNote): Promise<Response> {
  return fetch(VOICE_NOTE_PATH, {
    method: "POST",
    keepalive: true,
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(note),
  });
}

export function createVoiceNoter({
  sessionId,
  browser,
  post = postNote,
}: {
  sessionId: string;
  /** 기기 판정 이름(readDeviceVerdict().name). */
  browser: string;
  post?: (note: VoiceNote) => Promise<unknown>;
}): VoiceNoter {
  const sent = new Set<string>();
  return {
    note({ did, why, ae }) {
      const key = `${did}:${why ?? ""}`;
      if (sent.has(key)) return;
      sent.add(key);
      try {
        post({
          s: sessionId,
          did,
          ...(why === undefined ? {} : { why }),
          ...(ae === undefined ? {} : { ae }),
          br: browser.slice(0, MIC_BROWSER_MAX),
        }).catch(() => {});
      } catch {
        // 보낼 수 없는 브라우저 — 기록 없이 이어 간다
      }
    },
  };
}

/** 지금 화면이 쥔 보내는 함수 하나. */
let held: { sessionId: string; noter: VoiceNoter; holders: number } | undefined;

/**
 * 화면 하나의 보내는 함수를 쥔다. 판이 바뀌어 회화 틀을 그 자리에서 다시 그리면(놓자마자 다시 쥠) 같은 것을 이어 써 '화면을 엶'이 두 번 남지
 * 않고, 화면을 떠났다가 다시 열면 새로 센다.
 */
export function holdVoiceNoter(
  options: Parameters<typeof createVoiceNoter>[0],
): VoiceNoter & { release(): void } {
  if (held?.sessionId !== options.sessionId)
    held = {
      sessionId: options.sessionId,
      noter: createVoiceNoter(options),
      holders: 0,
    };
  const mine = held;
  mine.holders += 1;
  return {
    note: (event) => mine.noter.note(event),
    release() {
      mine.holders -= 1;
      globalThis.setTimeout(() => {
        if (mine.holders === 0 && held === mine) held = undefined;
      }, 0);
    },
  };
}
