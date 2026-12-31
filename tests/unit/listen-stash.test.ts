// 되살림 직전의 듣기 요약을 기기 저장소에 잠깐 두는 길(13절 C292 되살림 기록 — 컨트롤러 판단 2026-12-23): 글 없음 · 같은 세션의 다음 기록에 한 번 ·
// 하루가 지나면 버림 · 저장소가 던져도 수업이 이어짐.
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CLIENT_LISTENS_MAX,
  type ClientListenEntry,
  ClientListenSchema,
} from "@/core/conversation/client-listen";
import {
  LISTEN_STASH_KEY,
  type ListenStashStore,
  stashListens,
  takeStashedListens,
} from "@/lib/speech/listen-stash";

const NOW = Date.parse("2026-12-24T13:00:00.000Z");
const HOUR_MS = 3_600_000;
const SECRET = "my name is";

function memory(initial?: string) {
  const items = new Map<string, string>();
  if (initial !== undefined) items.set(LISTEN_STASH_KEY, initial);
  const store: ListenStashStore = {
    getItem: (k) => items.get(k) ?? null,
    setItem: (k, v) => {
      items.set(k, v);
    },
    removeItem: (k) => {
      items.delete(k);
    },
  };
  return { items, store };
}
const entry = (
  dn: number,
  dr?: "recover" | "switch" | "guide",
): ClientListenEntry => ({
  o: "error:no-speech",
  by: "button",
  d: 4298,
  as: 12,
  snd: false,
  tv: { p: "ai", dn, ...(dr === undefined ? {} : { dr }) },
});

afterEach(() => vi.unstubAllGlobals());

describe("되살림 직전의 듣기 요약(listen-stash)", () => {
  it("같은 세션이 한 번 꺼내 가고 지워지며, 꺼낸 값은 턴 요청 꼴을 통과한다", () => {
    const { items, store } = memory();
    const saved = [entry(1), entry(2, "recover"), entry(3, "switch")];
    stashListens("s-1", saved, { store, now: NOW });
    expect([...items.keys()]).toEqual([LISTEN_STASH_KEY]);
    const out = takeStashedListens("s-1", { store, now: NOW + HOUR_MS });
    expect(out).toEqual(saved);
    expect(items.size).toBe(0);
    expect(takeStashedListens("s-1", { store, now: NOW })).toEqual([]);
    expect(
      ClientListenSchema.safeParse({
        br: "iPad Safari 27.0",
        r3d: false,
        listens: out,
        mf: 0,
      }).success,
    ).toBe(true);
  });

  it("못 들은 듣기를 가르는 칸만 담는다(언어 · 앞 버림 · 말 끝과의 간격 · 소리 출력 · 문서와 시각 포함 — C378): 그 밖 칸과 섞여 온 글은 저장소에 닿지 않는다", () => {
    const { items, store } = memory();
    const cells: ClientListenEntry = {
      ...entry(2, "recover"),
      tc: 20,
      dc: { g: "rest", d: 100, n: 0 },
      lg: "ko-KR",
      dt: "0a1b2c3d",
      at: NOW,
      tv: { p: "ai", ac: "running", ck: true, dn: 2, dr: "recover" },
    };
    const leaky = {
      ...cells,
      cf: 0.5,
      text: SECRET,
      tv: { ...cells.tv, text: SECRET },
    } as unknown as ClientListenEntry;
    stashListens("s-1", [leaky], { store, now: NOW });
    const raw = items.get(LISTEN_STASH_KEY) ?? "";
    expect(raw).not.toContain(SECRET);
    const value = JSON.parse(raw);
    expect(Object.keys(value)).toEqual(["s", "at", "l"]);
    expect(value.l).toEqual([cells]);
  });

  it("바꿈과 안내가 잇달으면 앞에 둔 것 뒤에 붙이고 최근 것만 상한까지 남긴다. 빈 목록은 쓰지 않는다", () => {
    const { items, store } = memory();
    stashListens("s-1", [], { store, now: NOW });
    expect(items.size).toBe(0);
    stashListens("s-1", [entry(3, "switch")], { store, now: NOW });
    stashListens("s-1", [entry(3, "guide")], { store, now: NOW + 1000 });
    expect(
      takeStashedListens("s-1", { store, now: NOW + 2000 }).map(
        (e) => e.tv?.dr,
      ),
    ).toEqual(["switch", "guide"]);
    const many = Array.from({ length: CLIENT_LISTENS_MAX + 5 }, (_, i) =>
      entry(i + 1),
    );
    stashListens("s-1", many, { store, now: NOW });
    const kept = takeStashedListens("s-1", { store, now: NOW });
    expect(kept).toHaveLength(CLIENT_LISTENS_MAX);
    expect(kept.at(-1)?.tv?.dn).toBe(CLIENT_LISTENS_MAX + 5);
  });

  it("하루가 지난 값은 읽지 않고 버리며, 덧붙여도 처음 둔 때부터 잰다", () => {
    const { items, store } = memory();
    stashListens("s-1", [entry(3, "switch")], { store, now: NOW });
    stashListens("s-1", [entry(3, "guide")], {
      store,
      now: NOW + 20 * HOUR_MS,
    });
    expect(
      takeStashedListens("s-1", { store, now: NOW + 25 * HOUR_MS }),
    ).toEqual([]);
    expect(items.size).toBe(0);
  });

  it("다른 세션은 받지 않고(남겨 둠), 다른 세션이 새로 두면 앞의 것은 덮인다", () => {
    const { store } = memory();
    stashListens("s-1", [entry(3, "guide")], { store, now: NOW });
    expect(takeStashedListens("s-2", { store, now: NOW })).toEqual([]);
    expect(takeStashedListens("s-1", { store, now: NOW })).toHaveLength(1);
    stashListens("s-1", [entry(3, "guide")], { store, now: NOW });
    stashListens("s-2", [entry(1)], { store, now: NOW });
    expect(takeStashedListens("s-1", { store, now: NOW })).toEqual([]);
    expect(takeStashedListens("s-2", { store, now: NOW })).toHaveLength(1);
  });

  it("깨진 값 · 꼴이 다른 값은 버린다(턴 요청이 거절되지 않게)", () => {
    const at = new Date(NOW).toISOString();
    for (const bad of [
      "{",
      "null",
      JSON.stringify({ s: "s-1", at, l: [{ ...entry(1), text: SECRET }] }),
      JSON.stringify({ s: "s-1", at: "어제", l: [entry(1)] }),
      JSON.stringify({ s: "s-1", at, l: [{ ...entry(1), o: SECRET }] }),
    ]) {
      const { items, store } = memory(bad);
      expect(takeStashedListens("s-1", { store, now: NOW }), bad).toEqual([]);
      expect(items.size).toBe(0);
    }
  });

  it("저장소가 던지거나 없어도 던지지 않는다. 지우지 못하면 꺼내지 않는다(같은 요약을 되풀이해 보내지 않게)", () => {
    const boom = () => {
      throw new Error("저장소 막힘");
    };
    const broken = { getItem: boom, setItem: boom, removeItem: boom };
    expect(() =>
      stashListens("s-1", [entry(1)], { store: broken, now: NOW }),
    ).not.toThrow();
    expect(takeStashedListens("s-1", { store: broken, now: NOW })).toEqual([]);
    const { store } = memory();
    stashListens("s-1", [entry(1)], { store, now: NOW });
    expect(
      takeStashedListens("s-1", {
        store: { ...store, removeItem: boom },
        now: NOW,
      }),
    ).toEqual([]);
    vi.stubGlobal("window", {
      get localStorage() {
        return boom();
      },
    });
    expect(() => stashListens("s-1", [entry(1)])).not.toThrow();
    expect(takeStashedListens("s-1")).toEqual([]);
  });
});
