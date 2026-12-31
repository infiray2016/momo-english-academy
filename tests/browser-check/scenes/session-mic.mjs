// 말하기 · 쓰기 세션의 마이크 보호가 실제 세션 틀에 이어져 있는가(13절 C292 · 보완 2, 검토 task-rev-mic-report I-1 ~ I-3 · M-1 · M-3 · M-4).
// 순수 규칙과 접점은 단위 시험(session-speech · session-mic-silence)이 보고, 여기서는 틀 · 조각이 그것을 부르는 자리를 본다: 멀쩡한 마이크에서는 보호
// 없는 기기와 같은 차례, 말하지 않는 활동에서는 마이크가 닫혀 있음, 무음은 실패가 아님, 안내 · 기록 · 문서를 새로 여는 '홈', 다시 연 뒤 건너뜀, 쓰기의 건너뜀.
export const page = "session-mic";

const IPAD =
  "Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0 Mobile/15E148 Safari/604.1";
const MAC =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";
/** 4단계 1단원 첫 수업(정규 시드)의 따라 말할 문장 · 듣기 이해의 답. */
const SAY = [
  "The singer sings a song.",
  "The driver stops the school bus.",
  "The dancer dances with my teacher.",
  "The artist paints the big white wall.",
];
const LISTEN_ANSWERS = ["The singer", "a ring", "in a small town"];
/** 멀쩡한 마이크의 audiostart(띠 밖) · 무음 상태의 audiostart(띠 안). */
const LATE = 400;
const FAST = 8;
/** 가짜 인식이 stop 뒤 end 를 내기까지(ms, pages/session-mic 의 onStop). */
const CLOSING = 120;
/** 들리는 인식 · 소리 없는 인식(띠 밖 — 단추로 끝낸 긴 무음이 되는 것) · 소리 없는 빠른 인식(버림, 띠 감지에 걸리는 듣기). */
const hears = (text) => ({ as: LATE, hears: text });
const QUIET = { as: LATE };
const DEAD = { as: FAST };
/** 단추로 끝낸 긴 무음이 두 번 이어진 뒤에는 듣기마다 그 앞에 버림이 하나씩 열린다(C292 보완 4). */
const SILENT_NIGHT = [QUIET, QUIET, DEAD, QUIET, DEAD, QUIET, DEAD, QUIET];
/** speech.deaf_button_min_ms(2초)를 넘겨 기다렸다 누르는 시간. */
const LONG = 2700;

const wait = (ms) => new Promise((done) => setTimeout(done, ms));

async function open({ browser, url }, scene, ua, ready = "[data-activity]") {
  const context = await browser.newContext({
    viewport: { width: 1180, height: 820 },
    userAgent: ua,
  });
  const p = await context.newPage();
  p.setDefaultTimeout(15000);
  await p.addInitScript((s) => {
    window.__scene = s;
    window.__clicks = [];
    addEventListener("click", () => window.__clicks.push(performance.now()), {
      capture: true,
    });
  }, scene);
  await p.goto(url());
  if (scene.google) await p.locator("#start").click();
  await p.locator(ready).waitFor();
  const said = p.locator("[data-repeat-activity]");
  const api = {
    p,
    close: () => context.close(),
    no: async () =>
      Number(
        await p.locator("[data-activity]").getAttribute("data-activity-no"),
      ),
    kind: () => p.locator("[data-activity]").getAttribute("data-activity"),
    failures: () => said.getAttribute("data-failures"),
    has: async (text) => (await p.getByText(text, { exact: true }).count()) > 0,
    guide: async () => (await p.locator("[data-mic-reopen]").count()) > 0,
    /** 말하기 단추를 눌러 듣기를 연다. */
    async press() {
      const button = said.locator("button", { hasText: "말하기" }).last();
      await button.waitFor();
      // 읽는 도중의 누름은 받지 않는다(지금 앱의 동작) — 본보기를 다 읽은 뒤에 누른다
      if (scene.google) await wait(1500);
      else
        await p.waitForFunction(
          () =>
            window.__fakeSpeech.spoken.length > 0 && !speechSynthesis.speaking,
        );
      await wait(200);
      await button.click();
      await p.locator("[data-repeat-activity][data-listening]").waitFor();
    },
    /** 듣는 중에 단추로 끝낸다. */
    async stopAfter(ms) {
      await wait(ms);
      await said.locator("button", { hasText: "듣고 있어요" }).last().click();
      await wait(250);
    },
    /** 듣기를 열고 말없이 있다가 단추로 끝낸다. */
    async silence() {
      await api.press();
      await api.stopAfter(LONG);
    },
    /** Google 길의 회복: 둘째 무음 뒤 누름 없이 저절로 다시 열린 듣기를, 말없이 있다가 단추로 끝낸다. */
    async silenceRecovered() {
      await said
        .getByRole("button", { name: "듣고 있어요", exact: true })
        .waitFor();
      await api.stopAfter(LONG);
    },
    /** 시각 차례의 일(인식 start · 끝냄, 읽은 글). */
    log: () =>
      p.evaluate(() => {
        const f = window.__fakeSpeech;
        return (
          [
            ...f.calls.map((c) => ({ at: c.at, id: c.id, does: c.method })),
            ...f.spoken.map((text, i) => ({
              at: f.spokenAt[i],
              does: "read",
              text,
            })),
          ]
            // 누를 때 소리를 푸는 빈 읽기는 듣기 시작과 같은 때라 앞뒤가 정해지지 않는다
            .filter((e) => e.does !== "read" || e.text.trim() !== "")
            .sort((a, b) => a.at - b.at)
        );
      }),
    /** 인식을 열 때마다 바로 앞 누름에서 걸린 시간(ms, 쪽 안의 시계). */
    async waits() {
      const clicks = await p.evaluate(() => window.__clicks);
      return (await api.log())
        .filter((e) => e.does === "start")
        .map((e) => Math.round(e.at - clicks.findLast((c) => c <= e.at)));
    },
    /** 끝내라고 하지 않은 인식 수(열린 마이크). at 을 주면 그때까지. */
    async open(at = Number.POSITIVE_INFINITY) {
      return openAt(await api.log(), at);
    },
    /** Google 길: 합성 끝점이 받은 줄 · 소리가 난 수 · 기기 음성이 읽은 수. */
    sounds: () =>
      p.evaluate(() => ({
        asked: window.__tts,
        sounded: window.__fakeAudio.sounded,
        device: window.__fakeSpeech.spoken.length,
      })),
    attempts: () =>
      p.evaluate(() =>
        window.__write.calls
          .filter((c) => c.name === "saveAttempts")
          .flatMap((c) => c.input),
      ),
    called: (name) =>
      p.evaluate(
        (n) =>
          window.__write.calls.filter((c) => c.name === n).map((c) => c.input),
        name,
      ),
  };
  // 들어올 때의 본보기 읽기가 끝난 뒤부터
  await wait(700);
  return api;
}

function openAt(log, at) {
  const live = new Set();
  for (const e of log) {
    if (e.at > at) break;
    if (e.does === "start") live.add(e.id);
    else if (e.does !== "read") live.delete(e.id);
  }
  return live.size;
}
const order = (log) =>
  log.map((e) => (e.does === "read" ? `읽기 ${e.text}` : e.does)).join(" | ");

export async function run({ browserType, url, check }) {
  const browser = await browserType.launch();
  const at = { browser, url };
  const speaking = (index, more) => ({
    area: "speaking",
    at: { kind: "repeat-sentence", index },
    ...more,
  });

  // 1. 멀쩡한 마이크: 말하기 둘 → 말하지 않는 듣기 이해. 시드 값(after_silence)의 iPad 가 보호 없는 기기와 같은 차례여야 한다
  const healthy = [];
  for (const [name, ua] of Object.entries({ Mac: MAC, iPad: IPAD })) {
    const s = await open(
      at,
      speaking(2, { runs: [hears(SAY[2]), hears(SAY[3])] }),
      ua,
    );
    const first = await s.no();
    await s.press();
    await s.p.locator(`[data-activity-no="${first + 1}"]`).waitFor();
    await wait(700);
    await s.press();
    await s.p.locator('[data-activity="listening"]').waitFor();
    await wait(4000);
    const log = await s.log();
    healthy.push(order(log));
    check(
      `멀쩡한 말하기 · ${name}: 인식은 누른 수만큼(2) 열리고 남은 마이크가 없음`,
      log.filter((e) => e.does === "start").length === 2 &&
        openAt(log, Number.POSITIVE_INFINITY) === 0,
      order(log),
    );
    const opened = await s.waits();
    check(
      `멀쩡한 말하기 · ${name}: 누르면 곧바로 듣는다`,
      opened.every((ms) => ms < 100),
      `${opened.join(" · ")}ms`,
    );
    await s.close();
  }
  check(
    "멀쩡한 말하기: iPad(after_silence)의 읽기 · 듣기 차례가 보호 없는 기기와 같음",
    healthy[0] === healthy[1],
    healthy[1],
  );

  // 1-나. 멀쩡한 마이크에서 말없이 한 번 누르고 그 뒤 계속 들림(보완 4): 층이 켜지지 않아 보호 없는 기기와 같은 차례여야 한다
  const once = [];
  for (const [name, ua] of Object.entries({ Mac: MAC, iPad: IPAD })) {
    const s = await open(
      at,
      speaking(2, { runs: [QUIET, hears(SAY[2]), hears(SAY[3])] }),
      ua,
    );
    const first = await s.no();
    await s.silence();
    await wait(3000);
    await s.press();
    await s.p.locator(`[data-activity-no="${first + 1}"]`).waitFor();
    await wait(700);
    await s.press();
    await s.p.locator('[data-activity="listening"]').waitFor();
    await wait(4000);
    const log = await s.log();
    once.push(order(log));
    const opened = await s.waits();
    check(
      `말없이 한 번 뒤 들림 · ${name}: 인식은 누른 수만큼(3) 누르자마자 열리고 남은 마이크가 없음`,
      opened.length === 3 &&
        opened.every((ms) => ms < 100) &&
        openAt(log, Number.POSITIVE_INFINITY) === 0,
      `${opened.join(" · ")}ms · ${order(log)}`,
    );
    await s.close();
  }
  check(
    "말없이 한 번 뒤 들림: iPad(after_silence)의 읽기 · 듣기 차례가 보호 없는 기기와 같음",
    once[0] === once[1],
    once[1],
  );

  // 2. 층을 늘 켠 때(always): 말하지 않는 활동에서는 마이크가 닫혀 있고, 다시 말하는 활동의 첫 읽기는 새 버림 안에서
  {
    const s = await open(
      at,
      speaking(3, {
        runs: [hears(SAY[3]), DEAD],
        // 결과를 보는 동안 버림이 열린 뒤에 넘어가게 한다
        settings: {
          "speech.discard_session": "always",
          "ui.auto_next_seconds": 4,
        },
      }),
      IPAD,
    );
    await s.press();
    await s.p.locator('[data-activity="listening"]').waitFor();
    for (const [i, answer] of LISTEN_ANSWERS.entries()) {
      const no = await s.no();
      await wait(i === 0 ? 4000 : 700);
      await s.p.getByRole("button", { name: answer, exact: true }).click();
      await s.p.getByRole("button", { name: "다음", exact: true }).click();
      await s.p.locator(`[data-activity-no="${no + 1}"]`).waitFor();
    }
    const left = await s.p.evaluate(() => performance.now());
    await wait(3000);
    const log = await s.log();
    const script = log.findIndex((e) => e.text === "The artist brings paper.");
    const entered = log.slice(0, script).findLast((e) => e.does === "start");
    const during = log.filter((e) => e.at > entered.at && e.at < left - 300);
    const reads = during.filter((e) => e.does === "read");
    check(
      "always · 듣기 이해: 들어갈 때 열려 있던 버림을 닫은 뒤에 대본을 읽음",
      during[0]?.does === "stop" && during[1]?.at - during[0]?.at >= CLOSING,
      `${order(during)} · ${Math.round(during[1]?.at - during[0]?.at)}ms`,
    );
    check(
      "always · 듣기 이해: 대본을 읽는 때마다 열린 마이크가 없음",
      reads.length >= 3 && reads.every((e) => openAt(log, e.at) === 0),
      order(during),
    );
    check(
      "always · 듣기 이해: 마이크를 새로 열지 않음",
      during.every((e) => e.does !== "start"),
      order(during),
    );
    const after = log.find((e) => e.text === "The driver reads a map.");
    check(
      "always · 다음 말하는 활동: 첫 읽기가 새 버림 안에서 나옴",
      (await s.kind()) === "question" &&
        after !== undefined &&
        openAt(log, after.at) === 1,
      `${await s.kind()} · ${order(log.filter((e) => e.at >= left - 300))}`,
    );
    await s.close();
  }

  // 3. 들린 글 하나 뒤 긴 무음 셋(12-23 밤 활동 6): 실패로 세지 않고, 안내 · 기록 · 마이크 닫힘 · 문서를 새로 여는 '홈'
  {
    const s = await open(
      at,
      speaking(0, { runs: [hears("The singer sings saw"), ...SILENT_NIGHT] }),
      IPAD,
    );
    const no = await s.no();
    await s.press();
    await s.p.locator("[data-heard]").waitFor();
    // 가르치는 수업의 '왜' 뒤 '한 번 더 말하기'로 다시 말할 차례를 연다
    const why = s.p.getByRole("button", { name: "한 번 더 말하기" }).last();
    await why.click();
    await wait(900);
    const failures = await s.failures();
    const next = () =>
      s.p.getByRole("button", { name: "다음", exact: true }).count();
    const before = (await s.log()).length;
    await s.silence();
    await wait(3000);
    const single = (await s.log()).slice(before);
    check(
      "무음 하나: 실패로 세지 않고 '다음'이 남으며, 버림이 열리지 않음",
      (await s.failures()) === failures &&
        (await next()) === 1 &&
        single.filter((e) => e.does === "start").length === 1,
      `실패 ${failures} → ${await s.failures()} · ${order(single)}`,
    );
    const middle = (await s.log()).length;
    await s.silence();
    await wait(3000);
    const revived = (await s.log()).slice(middle);
    const cue = revived.findLast((e) => e.does === "read");
    check(
      "무음 둘: 실패로 세지 않고 '다음'이 남으며, 본보기를 버림 안에서 다시 읽음",
      (await s.failures()) === failures &&
        (await next()) === 1 &&
        !(await s.guide()) &&
        cue !== undefined &&
        openAt(await s.log(), cue.at) === 1,
      `실패 ${failures} → ${await s.failures()} · ${order(revived)}`,
    );
    await s.silence();
    await s.p.locator("[data-mic-reopen]").waitFor();
    await wait(4000);
    check(
      "무음 셋: 안내가 뜨고 열린 마이크가 없음",
      (await s.guide()) && (await s.open()) === 0,
      `열린 마이크 ${await s.open()}`,
    );
    const [saved] = (await s.attempts()).filter(
      (a) => a.input.clientListen !== undefined,
    );
    check(
      "안내: 듣기 요약이 그 활동의 진행 시도로 남고 말한 글이 없음",
      saved?.activityNo === no &&
        saved.input.step === "progress" &&
        saved.input.clientListen.listens.at(-1).tv?.dr === "guide" &&
        !JSON.stringify(saved.input).includes("singer"),
      JSON.stringify(saved?.input ?? null).slice(0, 400),
    );
    // 홈 쪽은 이 점검에 없다 — 빈 쪽으로 받는다
    await s.p.route(
      (u) => u.pathname === "/",
      (r) => r.fulfill({ contentType: "text/html", body: "<p>홈</p>" }),
    );
    const moved = s.p
      .waitForRequest((r) => r.isNavigationRequest(), { timeout: 5000 })
      .then(
        (r) => r.url(),
        () => "옮기지 않음",
      );
    await s.p.getByRole("button", { name: "홈", exact: true }).last().click();
    const to = await moved;
    check(
      "안내의 '홈'은 문서를 새로 불러온다",
      to.startsWith("file:") && new URL(to).pathname === "/",
      to,
    );
    await s.close();
  }

  // 4. 다시 연 뒤 같은 활동에서 또 무음 셋: 안내 없이 그 활동만 기술 사유로 건너뛴다
  {
    const s = await open(
      at,
      speaking(1, { runs: SILENT_NIGHT, guided: true }),
      IPAD,
    );
    const no = await s.no();
    await s.silence();
    await wait(1500);
    await s.silence();
    await wait(1500);
    await s.silence();
    const noticed = await s.has("이건 다음에 다시 해요");
    await s.p.locator(`[data-activity-no="${no + 1}"]`).waitFor();
    const last = (await s.attempts()).find((a) => a.activityNo === no);
    check(
      "다시 연 뒤 같은 활동: 한 줄 안내 뒤 그 활동만 no_mic 으로 넘어감(실패 0, 안내 화면 없음)",
      noticed &&
        !(await s.guide()) &&
        last?.input.step === "final" &&
        last.input.skipped === "no_mic" &&
        last.input.failures === 0,
      JSON.stringify(last?.input ?? null).slice(0, 300),
    );
    // 다음 활동은 셈을 처음부터: 무음 하나로 안내가 뜨지 않는다
    await wait(1500);
    await s.silence();
    check("건너뛴 뒤 활동: 무음 하나로 안내에 닿지 않음", !(await s.guide()));
    await s.close();
  }

  // 5. 띠 감지에 걸린 짧은 누름: 마이크가 저절로 다시 열리지 않고 지금의 '다시 한 번 말해 볼까요'
  {
    const s = await open(at, speaking(1, { runs: [DEAD] }), IPAD);
    await s.press();
    await s.stopAfter(300);
    await wait(3000);
    const log = await s.log();
    check(
      "짧은 누름: 마이크가 저절로 다시 열리지 않음",
      log.filter((e) => e.does === "start").length === 1 &&
        (await s.has("다시 한 번 말해 볼까요")),
      order(log),
    );
    await s.close();
  }

  // 6. 활동 도중 '홈': 그때까지의 듣기 요약이 진행 시도로 남고, 길은 지금 그대로(앱 안 이동)
  {
    const s = await open(at, speaking(1, { runs: SILENT_NIGHT }), IPAD);
    const no = await s.no();
    await s.silence();
    await s.p.getByRole("button", { name: "홈", exact: true }).first().click();
    await s.p.waitForFunction(() =>
      window.__write.calls.some((c) => c.name === "leaveSession"),
    );
    const saved = (await s.attempts()).filter((a) => a.activityNo === no);
    check(
      "도중의 '홈': 듣기 요약이 진행 시도 하나로 남음",
      saved.length === 1 &&
        saved[0].input.step === "progress" &&
        saved[0].input.clientListen?.listens.length === 1,
      JSON.stringify(saved[0]?.input ?? null).slice(0, 300),
    );
    await s.close();
  }

  // 7. 쓰기 '내 문장 듣고 따라 말하기': 무음 셋이면 그 활동만 건너뛰고 세션은 막지 않는다
  {
    const s = await open(
      at,
      {
        area: "writing",
        at: { kind: "writing-own-repeat" },
        runs: SILENT_NIGHT,
      },
      IPAD,
    );
    const no = await s.no();
    await s.silence();
    await wait(1500);
    await s.silence();
    await wait(1500);
    await s.silence();
    await s.p.waitForFunction(() =>
      window.__write.calls.some((c) => c.name === "finishSession"),
    );
    const last = (await s.attempts()).find((a) => a.activityNo === no);
    check(
      "쓰기: 무음 셋이면 no_mic 끝 시도와 듣기 셋이 남고 안내 화면은 없음",
      !(await s.guide()) &&
        last?.input.step === "final" &&
        last.input.skipped === "no_mic" &&
        last.input.clientListen?.listens.length === 3,
      JSON.stringify(last?.input ?? null).slice(0, 400),
    );
    await s.close();
  }

  // 8. Google 소리 길(13절 C378 (2)): 수업 카드의 누름으로 첫 줄부터 소리가 나고, 마이크가 곧바로 열린 뒤 늦게 말해도 듣기가 끊기지 않는다
  const GOOGLE = { google: true, settings: { "tts.mode": "all" } };
  {
    const s = await open(
      at,
      speaking(2, {
        ...GOOGLE,
        runs: [
          { as: FAST, hears: SAY[2], after: 4000 },
          { as: FAST, hears: SAY[3], after: 4000 },
        ],
      }),
      IPAD,
    );
    const first = await s.no();
    await wait(800);
    const opened = await s.sounds();
    check(
      "Google 길: 첫 본보기부터 Google 소리로 나고 기기 음성은 부르지 않음",
      opened.sounded >= 1 &&
        opened.asked.some((b) => b.text === SAY[2]) &&
        opened.device === 0,
      JSON.stringify(opened),
    );
    await s.press();
    await s.p.locator(`[data-activity-no="${first + 1}"]`).waitFor();
    await s.press();
    await s.p.locator('[data-activity="listening"]').waitFor();
    await wait(2500);
    const log = await s.log();
    const after = await s.sounds();
    check(
      "Google 길: 빠른 audiostart 뒤 늦게 말한 듣기 둘이 끊기지 않고 누른 수만큼(2)만 열림",
      log.filter((e) => e.does === "start").length === 2 &&
        openAt(log, Number.POSITIVE_INFINITY) === 0,
      order(log),
    );
    check(
      "Google 길: 듣기 이해로 넘어간 뒤에도 기기 음성이 섞이지 않음",
      after.device === 0 && after.asked.length > opened.asked.length,
      JSON.stringify(after),
    );
    await s.close();
  }

  // 9. Google 길의 무음: 셋째에 쪽을 한 번 새로 불러오고, 새로 불러온 쪽에서 또 셋이면 안내에 닿는다
  {
    const s = await open(
      at,
      speaking(1, { ...GOOGLE, runs: SILENT_NIGHT }),
      IPAD,
    );
    const no = await s.no();
    await s.silence();
    await wait(1500);
    await s.silence();
    const moves = [];
    s.p.on("framenavigated", (f) => moves.push(new URL(f.url()).search));
    await s.silenceRecovered();
    await wait(3000);
    check(
      "Google 길 · 무음 셋: 안내 없이 쪽을 한 번 새로 불러옴",
      moves.join() === "?voice=mic" && !(await s.guide()),
      `옮김 [${moves.join(" · ")}] · ${order(await s.log())}`,
    );
    await s.silence();
    await wait(1500);
    await s.silence();
    await s.silenceRecovered();
    await s.p.locator("[data-mic-reopen]").waitFor();
    const [saved] = (await s.attempts()).filter(
      (a) => a.input.clientListen !== undefined,
    );
    check(
      "Google 길 · 새로 불러온 쪽의 무음 셋: 안내와 기록이 남고 기기 음성은 부르지 않음",
      saved?.activityNo === no &&
        saved.input.clientListen.listens.at(-1).tv?.dr === "guide" &&
        (await s.sounds()).device === 0,
      JSON.stringify(saved?.input ?? null).slice(0, 400),
    );
    await s.close();
  }

  // 10. Google 길의 끝: 결과 화면의 되짚기도 같은 소리로 나고, '다음 수업'까지 쪽을 한 번도 새로 불러오지 않아 다음 수업의 첫 줄도 소리가 난다
  {
    const s = await open(
      at,
      speaking(3, {
        ...GOOGLE,
        flow: true,
        runs: [{ as: FAST, hears: SAY[3], after: 1000 }],
      }),
      IPAD,
    );
    let loads = 0;
    s.p.on("framenavigated", () => {
      loads += 1;
    });
    await s.press();
    // 듣는 동안에는 읽지 않으므로 여기까지가 세션의 소리다
    const reached = await s.sounds();
    await s.p.locator("[data-result]").waitFor();
    await wait(6000);
    const recap = await s.sounds();
    check(
      "Google 길 · 결과: 되짚기(마무리 · 단어 · 문장 틀)가 고른 목소리로 나고 기기 음성은 부르지 않음",
      recap.asked.length - reached.asked.length >= 3 &&
        recap.sounded - reached.sounded >= 3 &&
        recap.asked.slice(reached.asked.length).at(0)?.use === "teacher_ko" &&
        recap.device === 0,
      JSON.stringify(recap).slice(0, 600),
    );
    await s.p.locator('[data-result-next="lesson"]').click();
    await s.p.locator("[data-activity]").waitFor();
    await wait(2500);
    const next = await s.sounds();
    check(
      "Google 길 · 결과에서 다음 수업: 새로 불러오지 않고(0) 첫 줄부터 소리가 나며 기기 음성은 부르지 않음",
      loads === 0 && next.sounded > recap.sounded && next.device === 0,
      `새로 불러옴 ${loads} · ${JSON.stringify(next).slice(-300)}`,
    );
    await s.close();
  }

  // 11. Google 길의 '선생님을 골라요': 인사는 누른 후보의 목소리로 나간다
  {
    const s = await open(
      at,
      {
        area: "speaking",
        at: { kind: "today" },
        ...GOOGLE,
        choose: true,
        runs: [DEAD],
      },
      IPAD,
      "[data-teacher-choice]",
    );
    await s.p
      .locator('[data-teacher-card="leo"]')
      .getByRole("button", { name: /인사 듣기/ })
      .click();
    await wait(3000);
    const { asked, sounded, device } = await s.sounds();
    const wrong = asked.filter(
      (b) =>
        b.teacher !==
        (/Mina|meet you|together|Hello/.test(b.text) ? "mina" : "leo"),
    );
    check(
      "Google 길 · 선생님 고르기: 후보마다 자기 목소리로 받고 누른 인사가 소리로 남",
      asked.some((b) => b.teacher === "leo") &&
        asked.some((b) => b.teacher === "mina") &&
        wrong.length === 0 &&
        sounded >= 1 &&
        device === 0,
      JSON.stringify(asked),
    );
    await s.close();
  }

  // 12. 초고를 쓰던 중 목소리가 쉬게 되어 쪽을 새로 불러옴: 자동 저장 전의 글이 서버로 가고, 새 쪽에 그 글이 있으며, 주소의 표지는 지워진다
  {
    const s = await open(
      at,
      {
        area: "writing",
        at: { kind: "draft" },
        ...GOOGLE,
        draft: true,
        runs: [DEAD],
      },
      IPAD,
    );
    const moves = [];
    s.p.on("framenavigated", (f) => moves.push(new URL(f.url()).search));
    await s.p.locator('[data-draft-word="park"]').click();
    const written = "I went to the park with my friend";
    await s.p.locator("[data-draft-text]").fill(written);
    for (let i = 0; i < 20 && moves.length === 0; i += 1) await wait(200);
    await s.p.locator("[data-draft-text]").waitFor();
    await wait(500);
    const kept = await s.p.evaluate(() => sessionStorage.getItem("saved"));
    const shown = await s.p.locator("[data-draft-text]").inputValue();
    const left = new URL(s.p.url()).search;
    check(
      "Google 길 · 초고를 쓰던 중 새로 불러옴: 쓰던 글이 서버로 가고 새 쪽에도 있음",
      moves[0] === "?voice=resting" &&
        kept?.includes(written) === true &&
        shown === written,
      `옮김 [${moves.join(" · ")}] · 보냄 ${kept} · 보임 ${shown}`,
    );
    check(
      "쉬는 중으로 새로 불러온 쪽: 주소의 표지가 남지 않음",
      left === "",
      left,
    );
    await s.close();
  }
  await browser.close();
}
