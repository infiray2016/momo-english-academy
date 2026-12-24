// 듣기 기록의 시간 묶음(tm, 13절 C301 보완 1): 실제 수업 틀에서 아이 차례 셋(단추로 끝냄 · 저절로 멈춤 · '잘 모르겠어요')의 묶음이 그다음 턴 요청의 마지막
// 듣기에 그 차례의 시도 id 로 실리는지, 구간의 차례가 맞는지, 옛 체감 대기 값(prevPerceivedWaitMs)이 함께 가는지를 본다. 아이가 먼저
// 누른 차례 · 쪽이 가려진 차례는 단위 시험(listen-log-cells)이 본다. 단계 1 · 4 · 7(처음 · 가운데 · 위 구간)에서 돌린다.
import {
  run as advance,
  openChat,
  recordOf,
  untilChild,
} from "../pages/talk-chat/drive.mjs";

export const page = "talk-chat";

const HEARD = {
  events: [
    { at: 50, type: "start" },
    { at: 80, type: "audiostart" },
    { at: 300, type: "soundstart" },
    {
      at: 900,
      type: "result",
      results: [{ transcript: "blue whale", isFinal: true }],
    },
  ],
  onStop: [{ at: 120, type: "end" }],
};
const TURN = { kind: "turn", chat: { hint: true } };
const PRESS_AT = 1500;
/** 멈춘 뒤 끝 알림까지(ms, 대본 값). 가짜 인식기의 타이머가 한 틀 안에서 밀리는 몫(SLACK)을 둔다. */
const STOP_TO_END = 120;
const SLACK = 5;
const near = (value) => Math.abs(value - STOP_TO_END) <= SLACK;

export async function run({ browserType, url, check, log }) {
  const browser = await browserType.launch();
  for (const level of [1, 4, 7]) {
    const p = await openChat(browser, url, {
      config: {
        level,
        recognitions: [HEARD],
        replies: [TURN, TURN, TURN, TURN, TURN],
      },
    });
    const opened = await untilChild(p);
    const start = () =>
      p.getByRole("button", { name: "말하기", exact: true }).first().click();
    // 1) 단추로 끝냄 → 확인이 저절로 끝남
    await start();
    await advance(p, PRESS_AT);
    await p.getByRole("button", { name: "듣고 있어요" }).click();
    await advance(p, 6000);
    await untilChild(p);
    await advance(p, 6000);
    // 2) 저절로 멈춤 → '보내기'
    await start();
    await advance(p, 4500);
    const send = p.getByRole("button", { name: "보내기" });
    const sendShown = (await send.count()) > 0;
    if (sendShown) await send.first().click();
    await advance(p, 6000);
    await untilChild(p);
    await advance(p, 4000);
    // 3) '잘 모르겠어요' → 듣기가 없는 기록이라 앞 묶음은 그다음까지 간다
    await p.getByRole("button", { name: "잘 모르겠어요" }).click();
    await advance(p, 6000);
    await untilChild(p);
    await advance(p, 4000);
    // 4) 두 번 듣고 보낸다(앞의 묶음 둘이 실림)
    for (let i = 0; i < 2; i++) {
      const again = p.getByRole("button", { name: "다시 말하기" });
      if ((await again.count()) > 0) await again.first().click();
      else await start();
      await advance(p, 1500);
      await p.getByRole("button", { name: "듣고 있어요" }).click();
      await advance(p, 500);
    }
    await advance(p, 6000);
    const r = await recordOf(p);
    const turns = r.requests.filter((b) => b.input !== undefined);
    const tms = turns.map((b) =>
      (b.clientListen?.listens ?? []).flatMap((l) => (l.tm ? [l.tm] : [])),
    );
    log(`단계 ${level} · ${JSON.stringify(tms)}`);
    const [t1, t2, t3] = [tms[1]?.[0], tms[3]?.[0], tms[3]?.[1]];
    const inOrder = (t, keys) => {
      const v = keys.map((k) => t?.[k]);
      return v.every(
        (x, i) => typeof x === "number" && (i === 0 || x >= v[i - 1]),
      );
    };
    check(
      `단계 ${level} · 턴 넷 · 첫 요청에는 묶음이 없음`,
      opened &&
        turns.length === 4 &&
        tms[0]?.length === 0 &&
        r.pageErrors.length === 0,
      `턴 ${turns.length} · 쪽 오류 ${r.pageErrors.length}`,
    );
    check(
      `단계 ${level} · 단추로 끝낸 차례`,
      t1?.id === turns[0]?.clientAttemptId &&
        t1?.by === "button" &&
        near(t1?.e) &&
        inOrder(t1, ["e", "s", "r", "g"]) &&
        t1.g > t1.r &&
        t1.a > t1.r &&
        turns[1]?.prevPerceivedWaitMs > 0,
      `${JSON.stringify(t1)} · 옛 값 ${turns[1]?.prevPerceivedWaitMs}`,
    );
    check(
      `단계 ${level} · 저절로 멈춘 차례(듣기가 없던 기록을 건너 실림)`,
      tms[2]?.length === 0 &&
        t2?.id === turns[1]?.clientAttemptId &&
        t2?.by === "silence" &&
        t2?.lr > 0 &&
        inOrder(t2, ["e", "s", "r", "g"]) &&
        sendShown &&
        t2.ch === "send",
      JSON.stringify(t2),
    );
    check(
      `단계 ${level} · '잘 모르겠어요' 차례`,
      t3?.id === turns[2]?.clientAttemptId &&
        t3?.by === "dont_know" &&
        t3?.e === undefined &&
        t3?.c0 === undefined &&
        inOrder(t3, ["s", "r", "g"]),
      JSON.stringify(t3),
    );
    check(
      `단계 ${level} · 판별 칸`,
      turns[3]?.clientListen.listens.at(-1)?.fn === 4 &&
        turns[0]?.clientListen.listens[0]?.os === 50 &&
        near(turns[0]?.clientListen.listens[0]?.be),
      JSON.stringify(turns[3]?.clientListen.listens.at(-1)),
    );
    await p.context().close();
  }
}
