// 수업(세션)마다 이 기기에 남기는 값. 서버로는 보내지 않는다. 세션은 아이마다 다르므로 같은 기기를 두 아이가 써도 섞이지 않는다.
// 저장소를 쓸 수 없으면 조용히 건너뛴다. 저장소는 밖에서 받으므로 시험에서는 가짜를 넣는다.

export type DeviceStorage = Pick<
  Storage,
  "getItem" | "setItem" | "removeItem"
> | null;
export type SessionStore<T> = {
  /** 저장한 것이 없거나 꼴이 어긋났으면 null. */
  read: () => T | null;
  /** 앞에 쓴 것과 같으면 다시 쓰지 않는다(다른 탭이 쓴 것을 덮지 않게). null 이면 이 수업의 것을 지운다. */
  write: (value: T | null) => void;
};
/** 한 이름 아래에 남기는 수업의 수. 끝맺지 않고 떠난 수업의 것이 쌓이지 않게 오래전에 쓴 것부터 뺀다. */
const KEEP = 8;

/** 막힌 저장소(사생활 보호 창 등)에서는 아무 일도 하지 않는다. */
function quietly<T>(work: () => T): T | null {
  try {
    return work();
  } catch {
    return null;
  }
}
/** [세션 id, 값]. 가장 나중에 쓴 것이 맨 앞이다. */
type Item = [id: string, value: unknown];
const isItem = (value: unknown): value is Item =>
  Array.isArray(value) && value.length === 2 && typeof value[0] === "string";

export function sessionStoreOf<T>(
  open: () => DeviceStorage,
  name: string,
  sessionId: string,
  isValid: (value: unknown) => value is T,
): SessionStore<T> {
  let last: string | null | undefined;
  const itemsIn = (storage: NonNullable<DeviceStorage>): Item[] => {
    const all = quietly(() => JSON.parse(storage.getItem(name) ?? "[]"));
    return Array.isArray(all) ? all.filter(isItem) : [];
  };
  return {
    read: () =>
      quietly(() => {
        const storage = open();
        const mine =
          storage && itemsIn(storage).find(([id]) => id === sessionId);
        const value = mine?.[1] ?? null;
        last = value && JSON.stringify(value);
        return isValid(value) ? value : null;
      }),
    write: (value) => {
      const text = value && JSON.stringify(value);
      if (text === last) return;
      quietly(() => {
        const storage = open();
        if (!storage) return;
        const others = itemsIn(storage).filter(([id]) => id !== sessionId);
        const next: Item[] = value ? [[sessionId, value], ...others] : others;
        if (next.length === 0) storage.removeItem(name);
        else storage.setItem(name, JSON.stringify(next.slice(0, KEEP)));
        last = text;
      });
    },
  };
}
