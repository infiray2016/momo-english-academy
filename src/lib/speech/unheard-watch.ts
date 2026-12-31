// 못 들은 듣기를 끝난 그 자리에서 넘긴다(13절 C378). 듣기 요약은 화면 메모리에 있다가 다음 기록과 함께 가므로, 새로 고침 · '홈' · 다른 수업으로 옮김
// 앞의 못 들은 듣기가 사라졌다. 요약을 꺼내지는 않으므로(takeUnheard) 다음 기록에 실리는 몫은 지금 그대로다. 듣기의 동작에는 닿지 않는다.
import type { ClientListenEntry } from "@/core/conversation/client-listen";
import type { ListenLog } from "./listen-log";
import type { SpeechTraceSink } from "./types";

export type UnheardWatch = {
  /** 음성 접점 · 버리는 듣기 층의 기록 통로(듣기 기록에 그대로 넘긴다). */
  record: SpeechTraceSink;
  /** 아직 넘기지 않은 못 들은 듣기를 곧바로 넘긴다(새로 불러오기 직전 · 화면을 떠날 때). */
  flush(): void;
};

const pageHidden = () => typeof document !== "undefined" && document.hidden;

export function watchUnheard(
  log: Pick<ListenLog, "record" | "takeUnheard">,
  send: (entry: ClientListenEntry) => void,
  hidden: () => boolean = pageHidden,
): UnheardWatch {
  let timer: ReturnType<typeof setTimeout> | undefined;
  function flush() {
    clearTimeout(timer);
    timer = undefined;
    for (const entry of log.takeUnheard()) send(entry);
  }
  return {
    record(entry, opened) {
      log.record(entry, opened);
      if (entry.kind === "page-hidden") flush();
      if (entry.kind !== "listen-done" || entry.outcome.kind === "result")
        return;
      // 쪽이 숨거나 닫히는 중이면 다음 차례가 오지 않을 수 있다. 그 밖에는 셈과 되살림 단계(tv 의 dn · dr)가 붙은 뒤에 넘긴다
      if (hidden()) flush();
      else timer ??= setTimeout(flush, 0);
    },
    flush,
  };
}
