// 연결 하나에 질의를 이어 보내지 않게 하는 문. postgres.js 는 연결이 모두 바쁘면 바쁜 연결에 다음 질의를 이어 보내는데, 트랜잭션 통로(6543)는
// 앞 질의가 끝나면 그 연결의 자리를 놓으므로 이어 보낸 질의의 답이 오지 않고 화면이 멈춘다(2026-12-29 정식 앱의 홈이 300초 멈춤).
// 그래서 한 번에 나가는 질의와 거래를 연결 수까지로 둔다. 거래 안의 질의는 자리를 쥐고 있어 이어 보내도 되므로 세지 않는다.
import type { Sql, TransactionSql } from "postgres";

/** 한 번에 max 개까지만 일을 시작하고 나머지는 온 차례대로 기다리게 한다. */
export function limiterOf(max: number) {
  let free = max;
  const waiting: (() => void)[] = [];
  return async <T>(run: () => PromiseLike<T>): Promise<T> => {
    if (free > 0) free -= 1;
    else await new Promise<void>((go) => waiting.push(go));
    try {
      return await run();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else free += 1;
    }
  };
}

type Unsafe = Sql["unsafe"];
type Work = (tx: TransactionSql) => unknown;

/**
 * 질의(unsafe)와 거래(begin)가 문을 지나는 연결. Drizzle 은 이 둘만 부른다. idleInTxMs 를 주면 거래를 연 채 그만큼 쉰 연결을 DB 가 닫는다
 * (서버리스 함수가 거래 가운데에서 멈추면 그 행의 잠금이 풀리지 않는다).
 */
export function gateClient(
  client: Sql,
  { max, idleInTxMs }: { max: number; idleInTxMs?: number },
): Sql {
  const limit = limiterOf(max);
  const unsafe = (...args: Parameters<Unsafe>) => {
    const ask = <T>(run: () => PromiseLike<T>) => {
      let asked: Promise<T> | undefined;
      const once = () => {
        asked ??= limit(run);
        return asked;
      };
      return {
        // biome-ignore lint/suspicious/noThenProperty: postgres.js 의 질의처럼 기다릴 때 보낸다
        then: (...on: Parameters<Promise<T>["then"]>) => once().then(...on),
        catch: (...on: Parameters<Promise<T>["catch"]>) => once().catch(...on),
        finally: (...on: Parameters<Promise<T>["finally"]>) =>
          once().finally(...on),
      };
    };
    return {
      ...ask(() => client.unsafe(...args)),
      values: () => ask(() => client.unsafe(...args).values()),
    };
  };
  const begin = (first: string | Work, second?: Work) => {
    const options = typeof first === "string" ? first : "";
    const work = typeof first === "string" ? second : first;
    if (!work) throw new Error("거래에서 할 일이 없다");
    return limit(() =>
      client.begin(options, async (tx) => {
        if (idleInTxMs !== undefined)
          await tx.unsafe(
            `set local idle_in_transaction_session_timeout = ${Math.trunc(idleInTxMs)}`,
          );
        return work(tx);
      }),
    );
  };
  return new Proxy(client, {
    get: (target, key) =>
      key === "unsafe"
        ? unsafe
        : key === "begin"
          ? begin
          : Reflect.get(target, key),
  });
}
