// 되살림 직전의 듣기 요약을 이 브라우저의 기기 저장소에 잠깐 두는 길(13절 C292 되살림 기록). 듣기 요약은 화면 메모리에 있다가 다음 턴과 함께 가는데,
// 기기 음성으로 바꾸며 쪽을 새로 불러오거나 '이 탭을 닫고 새로 열기' 안내로 탭을 닫으면 사라진다. 그 두 때에만 두었다가 같은 세션의 다음 기록에
// 붙인다. 붙은 뒤에도 앞 화면의 것인지 dt · at 으로 알 수 있다(13절 C378 — 못 들은 듣기는 이와 따로 그 자리에서도 보낸다, unheard-send). 기기 알림(server/alerts/device)은 종류마다 학습일에 한 번만 남아 둘째 보고가 버려지므로 쓰지 않는다.
// 열쇠는 하나(세션 하나 몫)이고 처음 둔 때 · 듣기의 길이 · 종류 · 셈 · 단계 · 언어 · 무음을 가르는 칸(13절 C301 보완 1 · C378)만 담는다. 글 · 소리는 담지 않는다. 하루가 지난 값은 버린다. 저장소 접근이
// 던지면 삼킨다(기록만 잃고 수업은 이어진다).
import { z } from "zod";
import {
  CLIENT_LISTENS_MAX,
  type ClientListenEntry,
  ClientListenEntrySchema,
  IosVoiceNoteSchema,
} from "@/core/conversation/client-listen";

export const LISTEN_STASH_KEY = "momo.listens.v1";
/** 둔 값을 읽는 기한(기술 값 — 하루). */
const STASH_TTL_MS = 86_400_000;

export type ListenStashStore = Pick<
  Storage,
  "getItem" | "setItem" | "removeItem"
>;
type Deps = { store?: ListenStashStore | undefined; now?: number };

/**
 * 두는 칸: 결과 종류 · 끝난 까닭 · 길이 · audiostart 까지 · 소리 여부, 못 들은 듣기의 수업 길 · 셈 · 단계 · 소리 출력, 언어 · 앞 버림 · 선생님 말 끝과의
 * 간격, 그리고 무음이 난 자리와 그때의 인식기 상태 · 문서와 시각을 가르는 칸. 이 길로 가는 것은 무음이 이어진 듣기라 그 칸이 가장 필요하다.
 */
const MARK_CELLS = [
  "tc",
  "dc",
  "lg",
  "fn",
  "sn",
  "sc",
  "hm",
  "os",
  "ov",
  "be",
  "dt",
  "at",
] as const;
const VOICE_CELLS = ["ac", "ck", "dn", "dr", "ae"] as const;
const StashedEntrySchema = z.strictObject({
  ...ClientListenEntrySchema.pick({
    o: true,
    by: true,
    d: true,
    as: true,
    snd: true,
    tc: true,
    dc: true,
    lg: true,
    fn: true,
    sn: true,
    sc: true,
    hm: true,
    os: true,
    ov: true,
    be: true,
    dt: true,
    at: true,
  }).shape,
  tv: z
    .strictObject(
      IosVoiceNoteSchema.pick({
        p: true,
        ac: true,
        ck: true,
        dn: true,
        dr: true,
        ae: true,
      }).shape,
    )
    .optional(),
});
type StashedEntry = z.infer<typeof StashedEntrySchema>;
const StashSchema = z.strictObject({
  s: z.string().min(1),
  at: z.iso.datetime(),
  l: z.array(StashedEntrySchema).max(CLIENT_LISTENS_MAX),
});
type Stash = z.infer<typeof StashSchema>;

function deviceStore(): ListenStashStore | undefined {
  return typeof window === "undefined" ? undefined : window.localStorage;
}

/** 값이 있는 칸만 옮긴다. */
function cellsOf<T extends object, K extends keyof T>(
  from: T,
  keys: readonly K[],
): Partial<Pick<T, K>> {
  return Object.fromEntries(
    keys.flatMap((k) => (from[k] === undefined ? [] : [[k, from[k]]])),
  ) as Partial<Pick<T, K>>;
}

/** 요약에서 두는 칸만 옮긴다(섞여 온 다른 칸은 버린다). */
function stashedOf(e: ClientListenEntry): StashedEntry {
  return {
    o: e.o,
    ...(e.by === undefined ? {} : { by: e.by }),
    d: e.d,
    ...(e.as === undefined ? {} : { as: e.as }),
    snd: e.snd,
    ...cellsOf(e, MARK_CELLS),
    ...(e.tv === undefined
      ? {}
      : {
          tv: {
            p: e.tv.p,
            ...cellsOf(e.tv, VOICE_CELLS),
          },
        }),
  };
}

/** 저장소 글을 읽는다: 깨졌거나 꼴이 다르거나 하루가 지났으면 없음. */
function readStash(text: string | null, now: number): Stash | undefined {
  if (text === null) return undefined;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return undefined;
  }
  const parsed = StashSchema.safeParse(value);
  if (!parsed.success) return undefined;
  return now - Date.parse(parsed.data.at) < STASH_TTL_MS
    ? parsed.data
    : undefined;
}

/** 아직 보내지 못한 듣기 요약을 둔다. 같은 세션에 둔 것이 있으면 뒤에 붙이고(기한은 처음 둔 때부터), 다른 세션의 것은 덮는다. */
export function stashListens(
  sessionId: string,
  listens: readonly ClientListenEntry[],
  deps: Deps = {},
): void {
  if (listens.length === 0) return;
  try {
    const store = deps.store ?? deviceStore();
    if (store === undefined) return;
    const now = deps.now ?? Date.now();
    const found = readStash(store.getItem(LISTEN_STASH_KEY), now);
    const before = found?.s === sessionId ? found : undefined;
    const next: Stash = {
      s: sessionId,
      at: before?.at ?? new Date(now).toISOString(),
      l: [...(before?.l ?? []), ...listens.map(stashedOf)].slice(
        -CLIENT_LISTENS_MAX,
      ),
    };
    store.setItem(LISTEN_STASH_KEY, JSON.stringify(next));
  } catch {
    // 기기 저장소를 못 씀 — 기록만 잃는다
  }
}

/**
 * 그 세션에 둔 듣기 요약을 꺼내고 지운다(다음 기록을 보낼 때 부른다). 못 쓰는 값(깨짐 · 하루 지남)도 지우고, 다른 세션의 것은 남겨 둔다. 지우지
 * 못하면 돌려주지 않는다(같은 요약이 턴마다 되풀이되지 않게).
 */
export function takeStashedListens(
  sessionId: string,
  deps: Deps = {},
): ClientListenEntry[] {
  try {
    const store = deps.store ?? deviceStore();
    const text = store?.getItem(LISTEN_STASH_KEY) ?? null;
    if (store === undefined || text === null) return [];
    const found = readStash(text, deps.now ?? Date.now());
    if (found !== undefined && found.s !== sessionId) return [];
    store.removeItem(LISTEN_STASH_KEY);
    return found?.l ?? [];
  } catch {
    return [];
  }
}
