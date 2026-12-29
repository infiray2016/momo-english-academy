// 읽을 글을 소리 한 번에 하나씩 청할 토막으로 나누고, 받은 소리를 브라우저 메모리에 잠깐 둔다. 화면과 브라우저에 기대지 않는다.

export type Lang = "en" | "ko";
export type Part = { text: string; lang: Lang };

/**
 * 한국어 문장의 끝: 한글 바로 뒤의 마침표 · 물음표 · 느낌표이고, 그 뒤가 빈칸인 곳.
 * 한글 뒤만 보므로 Mr. 나 a.m. 의 점, 줄 가운데에 든 영어 문장의 끝에서는 나누지 않는다.
 */
const KO_SENTENCE = /[\s\S]*?(?:[가-힣][.?!…]+(?=\s)|$)/g;
export const sentencesOf = (ko: string): string[] =>
  (ko.match(KO_SENTENCE) ?? []).map((s) => s.trim()).filter(Boolean);

/** 한국어 줄은 첫 소리가 빨리 나게 문장마다 나누고, 영어는 그대로 둔다. */
export const splitParts = (parts: readonly Part[]): Part[] =>
  parts.flatMap(({ text, lang }) =>
    (lang === "ko" ? sentencesOf(text) : [text.trim()].filter(Boolean)).map(
      (one) => ({ text: one, lang }),
    ),
  );

export type Sound = {
  bytes: ArrayBuffer;
  /** 쉼이 낀 소리라 다시 받은 횟수(voice-even.ts). */
  retakes: number;
  /** 다시 받고도 쉼이 낀 소리인가. */
  isPaused: boolean;
};
/** 소리 하나를 받는다. 받지 못했거나 cut 으로 끊겼으면 null 이고, 던지지 않는다. */
export type FetchSound = (
  part: Part,
  cut: AbortController,
) => Promise<Sound | null>;
export type Taken = {
  sound: Promise<Sound | null>;
  /** 이번에 새로 청했는가. 거짓이면 이미 받았거나 받는 중인 소리다. */
  isNew: boolean;
};

/** 받은 소리의 표. 받는 중인 것도 넣어 같은 소리를 두 번 청하지 않는다. 합쳐 maxBytes 를 넘으면 오래 쓰지 않은 것부터 뺀다. */
export function soundShelfOf(fetchSound: FetchSound, maxBytes: number) {
  const shelf = new Map<
    string,
    { sound: Promise<Sound | null>; size: number }
  >();
  /** 아직 받는 중인 소리의 끊는 길. */
  const waiting = new Map<string, AbortController>();
  const trim = () => {
    let sum = [...shelf.values()].reduce((all, { size }) => all + size, 0);
    for (const [key, { size }] of shelf) {
      if (sum <= maxBytes) return;
      if (size === 0) continue;
      shelf.delete(key);
      sum -= size;
    }
  };
  return {
    take(part: Part): Taken {
      const key = `${part.lang}:${part.text}`;
      const had = shelf.get(key);
      if (had) {
        shelf.delete(key);
        shelf.set(key, had);
        return { sound: had.sound, isNew: false };
      }
      const cut = new AbortController();
      const sound = fetchSound(part, cut).catch(() => null);
      const item = { sound, size: 0 };
      shelf.set(key, item);
      waiting.set(key, cut);
      sound.then((got) => {
        // 끊긴 것은 이미 표에서 빠졌고, 그 뒤에 같은 글을 새로 청했을 수 있다
        if (waiting.get(key) !== cut) return;
        waiting.delete(key);
        // 받지 못한 것은 두지 않는다. 다음에 다시 청한다
        if (got === null) shelf.delete(key);
        else {
          item.size = got.bytes.byteLength;
          trim();
        }
      });
      return { sound, isNew: true };
    },
    /** 아직 받는 중인 것을 모두 끊고 표에서 뺀다. 받아 둔 것은 그대로 둔다. */
    cutWaiting() {
      for (const [key, cut] of waiting) {
        shelf.delete(key);
        cut.abort();
      }
      waiting.clear();
    },
    /** 받아 둔 것을 버린다. 받는 중인 것은 그대로 둔다. */
    dropReceived() {
      for (const key of [...shelf.keys()])
        if (!waiting.has(key)) shelf.delete(key);
    },
  };
}
