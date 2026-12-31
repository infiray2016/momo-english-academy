// 문장마다 읽는 화면(lib/speech/paced)의 미리 받기(13절 C378 (2)). 읽기와 같은 자리에서 문장을 나눠야 받아 둔 소리를 그대로 쓴다.
import { splitSentences } from "@/core/seed/text";
import type { SpeakOptions, SpeechPort } from "@/lib/speech/types";

type Prefetch = (text: string, options: SpeakOptions | undefined) => void;

/** 글 하나를 문장마다 미리 받는다. */
export function sentencePrefetch(prefetch: Prefetch): Prefetch {
  return (text, options) => {
    for (const sentence of splitSentences(text)) prefetch(sentence, options);
  };
}

/** 여러 문장이면 뒤 문장의 소리를 미리 받는 접점(문장 사이에 소리를 기다리지 않게). 그 밖은 그대로 넘긴다. */
export function restPrefetched(
  port: SpeechPort,
  prefetch: Prefetch,
): SpeechPort {
  return {
    ...port,
    speak(text, options) {
      const reading = port.speak(text, options);
      for (const sentence of splitSentences(text).slice(1))
        prefetch(sentence, options);
      return reading;
    },
  };
}
