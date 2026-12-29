import type { Sql } from "postgres";
import { describe, expect, it } from "vitest";
import { gateClient, limiterOf } from "@/db/gate";

const tick = () => new Promise<void>((go) => setTimeout(go, 1));

/** 동시에 나간 수를 세는 가짜 연결. 거래 안의 질의는 세지 않는다. */
function fakeClient() {
  const seen = { now: 0, most: 0, sent: [] as string[], inTx: [] as string[] };
  const run = async <T>(value: T): Promise<T> => {
    seen.now += 1;
    seen.most = Math.max(seen.most, seen.now);
    await tick();
    seen.now -= 1;
    return value;
  };
  const client = Object.assign(() => "그대로", {
    options: { max: 3 },
    unsafe: (text: string) => {
      const ask = (value: unknown) => ({
        // biome-ignore lint/suspicious/noThenProperty: 기다릴 때 보내는 질의의 흉내
        then: (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) => {
          seen.sent.push(text);
          return (
            text === "틀림"
              ? run(0).then(() => Promise.reject(text))
              : run(value)
          ).then(ok, no);
        },
      });
      return { ...ask(text), values: () => ask([text]) };
    },
    begin: (options: string, work: (tx: unknown) => Promise<unknown>) =>
      run(options).then(() =>
        work({ unsafe: async (text: string) => seen.inTx.push(text) }),
      ),
  });
  return { client: client as unknown as Sql, seen };
}

describe("한 번에 나가는 질의의 문", () => {
  it("한 번에 정한 수까지만 시작하고 온 차례대로 이어 간다", async () => {
    const limit = limiterOf(2);
    const started: number[] = [];
    let now = 0;
    let most = 0;
    await Promise.all(
      [1, 2, 3, 4, 5].map((n) =>
        limit(async () => {
          started.push(n);
          now += 1;
          most = Math.max(most, now);
          await tick();
          now -= 1;
        }),
      ),
    );
    expect(started).toEqual([1, 2, 3, 4, 5]);
    expect(most).toBe(2);
  });

  it("질의와 거래를 함께 세어 연결 수를 넘기지 않고, 답과 배열 꼴을 그대로 준다", async () => {
    const { client, seen } = fakeClient();
    const gated = gateClient(client, { max: 3 });
    const got = await Promise.all([
      ...Array.from({ length: 10 }, (_, i) => gated.unsafe(`q${i}`)),
      gated.unsafe("v").values(),
      gated.begin(async () => "거래"),
      gated.begin("read only", async () => "읽기"),
    ]);
    expect(got).toEqual([
      ...Array.from({ length: 10 }, (_, i) => `q${i}`),
      ["v"],
      "거래",
      "읽기",
    ]);
    expect(seen.most).toBe(3);
    expect(gated.options.max).toBe(3);
  });

  it("실패한 질의도 자리를 놓고, 같은 질의를 두 번 기다려도 한 번만 보낸다", async () => {
    const { client, seen } = fakeClient();
    const gated = gateClient(client, { max: 1 });
    await expect(gated.unsafe("틀림")).rejects.toBe("틀림");
    const query = gated.unsafe("다음");
    expect(await Promise.all([query, query])).toEqual(["다음", "다음"]);
    expect(seen.sent).toEqual(["틀림", "다음"]);
  });

  it("거래를 연 채 쉬는 시간의 상한은 정했을 때만 거래의 첫 질의로 둔다", async () => {
    const { client, seen } = fakeClient();
    await gateClient(client, { max: 1 }).begin(async () => 1);
    expect(seen.inTx).toEqual([]);
    await gateClient(client, { max: 1, idleInTxMs: 15_000 }).begin(
      async () => 1,
    );
    expect(seen.inTx).toEqual([
      "set local idle_in_transaction_session_timeout = 15000",
    ]);
  });
});
