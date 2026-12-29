// AI 읽기 수업의 끝점과 주고받는 자리. 무엇을 언제 보내는지는 lesson-store.ts 가 정하고, 여기서는 보내고 받은 것을 풀기만 한다.
import type {
  LivePeeks,
  TutorLine,
  TutorMoveBody,
  TutorMoved,
  TutorOpen,
  TutorPulse,
  TutorRefused,
  TutorTurnBody,
} from "@/core/tutor/reading/contract";

/** 답(차례이면 답의 머리와, 그 뒤의 첫 줄)을 기다리는 가장 긴 시간(ms). */
const LIMIT_MS = 8000;

export type Fetcher = (path: string, init: RequestInit) => Promise<Response>;
/** refused 가 null 이면 서버에 닿지 않은 것이다. */
export type Failure = { ok: false; refused: Refused | null };
type Reply<T> = { ok: true; data: T } | Failure;
/** 약속한 거절이 아닌 답(서버 안의 오류 · 접근 거부)이면 code 가 null 이다. */
type Refused =
  | Pick<TutorRefused, "code" | "view">
  | { code: null; view?: undefined };

const UNREACHED: Failure = { ok: false, refused: null };
async function refusedOf(res: Response): Promise<Failure> {
  const body: Partial<TutorRefused> = await res.json().catch(() => ({}));
  return {
    ok: false,
    refused: body.code ? { code: body.code, view: body.view } : { code: null },
  };
}
const postOf = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

/**
 * NDJSON 을 한 줄씩 준다. 받다가 끊기면 던지고, 다 읽기 전에 그만두면 연결을 놓는다.
 * 머리만 오고 첫 줄이 오지 않으면 한 줄도 없이 끝난다. 서버는 첫 줄을 바로 쓰므로 끊긴 연결로 본다. 첫 줄 뒤에는 시간을 재지 않는다.
 */
export async function* linesOf(
  body: ReadableStream<Uint8Array>,
): AsyncGenerator<TutorLine> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let rest = "";
  const giveUp = setTimeout(
    () => reader.cancel().catch(() => undefined),
    LIMIT_MS,
  );
  try {
    for (;;) {
      const { done, value } = await reader.read();
      rest += done ? decoder.decode() : decoder.decode(value, { stream: true });
      const lines = rest.split("\n");
      // 끊긴 응답의 마지막 토막은 온전한 한 줄이 아닐 수 있어 읽지 않는다. 서버는 줄마다 줄바꿈을 붙인다
      rest = lines.pop() ?? "";
      for (const line of lines) {
        if (!line.trim()) continue;
        clearTimeout(giveUp);
        yield JSON.parse(line);
      }
      if (done) return;
    }
  } finally {
    clearTimeout(giveUp);
    reader.cancel().catch(() => undefined);
  }
}

export function tutorHttpOf(sessionId: string, fetcher: Fetcher) {
  const base = `/api/tutor/${encodeURIComponent(sessionId)}`;
  async function ask<T>(path: string, init: RequestInit): Promise<Reply<T>> {
    try {
      const res = await fetcher(`${base}${path}`, {
        ...init,
        cache: "no-store",
        signal: AbortSignal.timeout(LIMIT_MS),
      });
      return res.ok
        ? { ok: true, data: await res.json() }
        : await refusedOf(res);
    } catch {
      return UNREACHED;
    }
  }
  return {
    /** isEntering: 수업 화면이 처음 붙을 때인가. 기본 수업을 맺은 뒤라면 서버가 그때에만 수업을 닫는다. */
    open: (isEntering: boolean) =>
      ask<TutorOpen>(isEntering ? "?enter=1" : "", {}),
    pulse: () => ask<TutorPulse>("?pulse=1", {}),
    move: (body: TutorMoveBody) => ask<TutorMoved>("/move", postOf(body)),
    /** 여기서는 답의 머리까지 시간을 재고, 첫 줄까지는 linesOf 가 잰다. 그 뒤에는 선생님의 응답이 끝날 때까지 열려 있다. */
    turn: async (
      body: TutorTurnBody,
    ): Promise<Reply<AsyncGenerator<TutorLine>>> => {
      const giveUp = new AbortController();
      const timer = setTimeout(() => giveUp.abort(), LIMIT_MS);
      try {
        const res = await fetcher(`${base}/turn`, {
          ...postOf(body),
          cache: "no-store",
          signal: giveUp.signal,
        });
        if (!res.ok) return await refusedOf(res);
        return res.body ? { ok: true, data: linesOf(res.body) } : UNREACHED;
      } catch {
        return UNREACHED;
      } finally {
        clearTimeout(timer);
      }
    },
    /** 편 뜻을 알린다. 편 바로 뒤에 새로 고치거나 닫아도 보낸다. 받지 못한 것은 아이에게 알리지 않는다. */
    peek: async (body: LivePeeks): Promise<boolean> => {
      try {
        const res = await fetcher(`${base}/peek`, {
          ...postOf(body),
          keepalive: true,
          signal: AbortSignal.timeout(LIMIT_MS),
        });
        return res.ok;
      } catch {
        return false;
      }
    },
  };
}
