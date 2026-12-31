// 못 들은 듣기 하나를 서버로 보낸다(13절 C378, 꼴은 core/tts/voice-note 의 UnheardNote, 길은 목소리 기록과 같은 /api/voice-note). 쪽이 바뀌며 보내기가
// 끊기거나 연결이 없을 수 있어, 먼저 기기 저장소에 두고 서버가 받은 것만 지운다. 남은 것은 다음에 수업을 열 때나 다음 것을 보낸 뒤에 다시 보낸다. 받은
// 답이 끊기면 같은 줄이 두 번 남을 수 있다: 같은 듣기는 문서 표지와 시각(l.dt · l.at)이 같다. 글 · 이름 · 소리는 없다. 실패는 모두 삼킨다.
import type { ClientListenEntry } from "@/core/conversation/client-listen";
import { MIC_BROWSER_MAX } from "@/core/profile/start";
import { type UnheardNote, UnheardNoteSchema } from "@/core/tts/voice-note";
import { postNote } from "@/lib/tts/voice-note";

export const UNHEARD_STORE_KEY = "momo.unheard.v1";
/** 남겨 두는 수(기술 값 — 넘으면 오래된 것부터 버린다). */
export const UNHEARD_KEPT_MAX = 50;
/** 남겨 두는 기한(기술 값 — 7일). */
const KEPT_MS = 7 * 86_400_000;
/** 다시 보내도 받지 않을 답(꼴이 다름 · 너무 김). */
const REFUSED: ReadonlySet<number> = new Set([400, 413]);

type Store = Pick<Storage, "getItem" | "setItem">;
type Post = (note: UnheardNote) => Promise<Pick<Response, "ok" | "status">>;
export type UnheardSender = {
  send(entry: ClientListenEntry): void;
  /** 앞서 보내지 못한 것을 다시 보낸다(수업 화면을 열 때). */
  resend(): Promise<void>;
};

/** 듣기 하나를 가리키는 값. 저장소에서 읽은 줄은 칸의 차례가 달라질 수 있어 글 전체로 견주지 않는다. */
const idOf = ({ s, l }: UnheardNote) => JSON.stringify([s, l.dt, l.at, l.fn]);
/** 지금 보내고 있는 것(화면을 옮겨 새로 만든 함수가 같은 것을 또 보내지 않게). */
const sending = new Set<string>();

export function createUnheardSender({
  sessionId,
  browser,
  post = postNote,
  store = typeof window === "undefined" ? undefined : deviceStore(),
  now = Date.now,
}: {
  sessionId: string;
  /** 기기 판정 이름(readDeviceVerdict().name). */
  browser: string;
  post?: Post;
  store?: Store | undefined;
  now?: () => number;
}): UnheardSender {
  function kept(): UnheardNote[] {
    try {
      const value: unknown = JSON.parse(
        store?.getItem(UNHEARD_STORE_KEY) ?? "[]",
      );
      if (!Array.isArray(value)) return [];
      return value.flatMap((raw) => {
        const parsed = UnheardNoteSchema.safeParse(raw);
        return parsed.success && now() - (parsed.data.l.at ?? 0) < KEPT_MS
          ? [parsed.data]
          : [];
      });
    } catch {
      return [];
    }
  }
  function keep(notes: UnheardNote[]) {
    try {
      store?.setItem(
        UNHEARD_STORE_KEY,
        JSON.stringify(notes.slice(-UNHEARD_KEPT_MAX)),
      );
    } catch {
      // 기기 저장소를 못 씀: 보내기만 한다
    }
  }

  /** 하나를 보낸다. 서버까지 닿았으면(받았거나 받지 않기로 했으면) 참이고 저장소에서 지운다. */
  async function deliver(note: UnheardNote): Promise<boolean> {
    const id = idOf(note);
    if (sending.has(id)) return true;
    sending.add(id);
    try {
      const { ok, status } = await post(note);
      if (!ok && !REFUSED.has(status)) return false;
      keep(kept().filter((other) => idOf(other) !== id));
      return true;
    } catch {
      return false;
    } finally {
      sending.delete(id);
    }
  }
  async function resend() {
    for (const note of kept()) if (!(await deliver(note))) return;
  }

  return {
    send({ tm: _turn, ...l }) {
      const note: UnheardNote = {
        s: sessionId,
        did: "unheard",
        br: browser.slice(0, MIC_BROWSER_MAX),
        l,
      };
      keep([...kept(), note]);
      void deliver(note).then((done) => (done ? resend() : undefined));
    },
    resend,
  };
}

function deviceStore(): Store | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}
