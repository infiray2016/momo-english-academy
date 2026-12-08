// 회화 수업 다듬기 묶음 C(13절 C258 · 보완 2 (4) · plan 접점 사 · AC-29c · AC-29d · AC-29e · AC-29l): 이야기 방식 수업의 마무리 자료(표지
// farewellOnly · 되짚을 말 빈 목록)를 받은 화면이 되짚을 말 · 따라 말하기 없이 카드 끝인사만 보이고(대화 기록 칸은 그대로) 읽은 뒤 마무리 첫 장으로
// 가는지, 버리는 듣기를 켠 기기(speech.discard_mode all — 시험용)에서 층을 끝인사 앞에 닫아 그 뒤로 인식 start 가 하나도 없고 끝인사를 열린
// 인식이 모두 멈춘 뒤에(음성 접점으로 바로) 읽는지 본다. 갈래 넷:
//   A 그만하기가 곧바로 받아들여짐 · B 확인 쪽지에서 '더 이야기할래요'(층을 닫지 않고 대화가 이어지며 다음 선생님 말이 다시 버림 안에서 읽힘) 뒤
//   '그만할래요' · C 참여 완료 뒤 쉬는 중 닫는 줄(close resting · 표지 — 마무리 자료 응답을 늦춰 층이 닫는 줄을 받은 그 자리에서 닫히는지,
//   고침 1 · 검토 M1) · D 기존 방식(표지 없음 — 되짚을 말이 지금처럼 보임, AC-N36) · E 오늘 만난 단어가 하나도 없는 마무리 자료(첫 장에 그 칸 ·
//   듣기 단추가 없음, AC-29g · 검토 M4).
// 사진: 환경 변수 CHAT_FAREWELL_SHOTS(폴더), 주지 않으면 운영체제 임시 폴더의 chat-farewell-shots(저장소 밖).
import { mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  run as advance,
  nowOf,
  openChat,
  phaseOf,
  recordOf,
  untilChild,
} from "../pages/talk-chat/drive.mjs";

export const page = "talk-chat";

/** 쪽의 카드 끝인사(entry.tsx wrapOf — 이름 자리를 채운 글). */
const FAREWELL = "Bye, Momo!";
/** 첫 장의 오늘 만난 단어 칸 머리 글(closing-cards CLOSING_TEXT.metWords — 칸이 없으면 보이지 않아야 한다). */
const MET_WORDS_HEAD = "오늘 만난 단어";
/** 마무리 자료 읽기 응답의 늦춤(ms, 시험 값 — 그 사이 버림 층이 다시 열 수 있는 틈, 고침 1). */
const WRAP_READ_DELAY_MS = 2000;

const HEARD = {
  events: [
    { at: 50, type: "start" },
    { at: 80, type: "audiostart" },
    { at: 300, type: "soundstart" },
    { at: 400, type: "speechstart" },
    {
      at: 900,
      type: "result",
      results: [{ transcript: "I like it", isFinal: true }],
    },
    { at: 950, type: "speechend" },
  ],
};
/** 버림: audiostart 가 판정 문턱 안에 옴 — 죽은 버림(층이 멈춘다, chat-quiet-discard 와 같은 꼴). */
const DISCARD = {
  events: [
    { at: 10, type: "start" },
    { at: 40, type: "audiostart" },
  ],
};

function shotsDir() {
  const dir =
    process.env.CHAT_FAREWELL_SHOTS ?? join(tmpdir(), "chat-farewell-shots");
  mkdirSync(dir, { recursive: true });
  return dir;
}

function callsOf(p) {
  return p.evaluate(() => window.__fakeSpeech.calls.map((c) => ({ ...c })));
}

/**
 * 끝인사 읽기마다 그 앞에 연 인식이 모두 멈췄는가(stop · abort 가 읽기와 같은 때나 앞) — 층이 끝인사 앞에 닫혔다는 뜻이다. 인식 세션 수(live)는
 * 멈춘 인식의 end 가 가짜 시계의 다음 걸음에 와서 같은 때의 읽기에는 아직 1 로 남으므로 판정에 쓰지 않는다.
 */
function closedBefore(calls, reads) {
  return reads.map((read) => {
    const open = calls.filter(
      (c) =>
        c.method === "start" &&
        c.at <= read.at &&
        !calls.some(
          (d) => d.id === c.id && d.method !== "start" && d.at <= read.at,
        ),
    );
    return open.length === 0;
  });
}

function actionsOf(p) {
  return p.evaluate(() =>
    window.__chat.actions.map((a) => ({ at: a.at, name: a.name })),
  );
}

/** 말하기 한 번(말하기 → 인식 확인 → 보내기가 있으면 누름) 뒤 다음 아이 차례까지. */
async function talkOnce(p) {
  await p.getByRole("button", { name: "말하기", exact: true }).click();
  await advance(p, 6500);
  const send = p.getByRole("button", { name: "보내기" });
  if ((await send.count()) > 0) await send.first().click();
}

/**
 * 정리 화면을 시계를 움직이며 본다: 끝인사 장 · 되짚을 말 장 · 정리 안 말하기 단추 · 대화 기록 칸 · 첫 장. 끝인사 장이 처음 보일 때와 첫 장이 보일
 * 때 사진을 찍는다.
 */
async function watchWrap(p, { dir, name, limit = 20_000 }) {
  const seen = {
    farewell: false,
    farewellAt: 0,
    farewellShot: false,
    farewellWithLog: false,
    all: false,
    followButton: false,
    farewellText: false,
    first: false,
    firstAfterFarewell: false,
    shots: [],
  };
  for (let t = 0; t <= limit; t += 200) {
    const s = await p.evaluate(() => ({
      farewell: document.querySelectorAll("[data-wrap-farewell]").length,
      all: document.querySelectorAll("[data-wrap-all]").length,
      log: document.querySelectorAll("[data-wrap-log]").length,
      first: document.querySelectorAll('[data-closing-card="1"]').length,
    }));
    const follow = await p
      .locator("[data-talk-wrap]")
      .getByRole("button", { name: "말하기", exact: true })
      .count();
    if (follow > 0) seen.followButton = true;
    if (s.all > 0) seen.all = true;
    if (s.farewell > 0 && !seen.farewell) {
      seen.farewell = true;
      seen.farewellAt = t;
      seen.farewellWithLog = s.log > 0;
      seen.farewellText = (await p.locator("body").innerText()).includes(
        FAREWELL,
      );
    }
    // 끝인사 글이 다 흐른 뒤(보인 지 1.2초) 한 번 찍는다
    if (s.farewell > 0 && !seen.farewellShot && t - seen.farewellAt >= 1200) {
      seen.farewellShot = true;
      const shot = join(dir, `${name}-farewell.png`);
      await p.screenshot({ path: shot });
      seen.shots.push(shot);
    }
    if (s.first > 0) {
      seen.first = true;
      seen.firstAfterFarewell = seen.farewell;
      const shot = join(dir, `${name}-first-card.png`);
      await p.screenshot({ path: shot });
      seen.shots.push(shot);
      break;
    }
    await advance(p, 200);
  }
  return seen;
}

function wrapChecks(check, label, seen, extra) {
  check(
    `${label} · 끝인사만(되짚을 말 · 따라 말하기 없음, 대화 기록 칸 그대로) 뒤 첫 장`,
    seen.farewell &&
      seen.farewellText &&
      seen.farewellWithLog &&
      !seen.all &&
      !seen.followButton &&
      seen.first &&
      seen.firstAfterFarewell,
    `끝인사 ${seen.farewell}(글 ${seen.farewellText} · 기록 칸 ${seen.farewellWithLog}) · 되짚을 말 장 ${seen.all} · 정리 말하기 단추 ${seen.followButton} · 첫 장 ${seen.first}(끝인사 뒤 ${seen.firstAfterFarewell}) · 사진 ${seen.shots.join(" , ") || "없음"}${extra ? ` · ${extra}` : ""}`,
  );
}

export async function run({ browserType, browserName, url, check }) {
  const dir = shotsDir();
  const browser = await browserType.launch();
  const base = {
    discard: "all",
    readMs: 800,
    recognitions: [HEARD, DISCARD, HEARD, DISCARD],
    signal: { hint: true },
  };

  // A 그만하기가 곧바로 받아들여짐
  {
    const p = await openChat(browser, url, {
      config: {
        ...base,
        replies: [{ kind: "turn", chat: { hint: true } }],
        wrap: { words: ["duck"], farewellOnly: true },
      },
    });
    const opened = await untilChild(p);
    await talkOnce(p);
    const back = await untilChild(p, 20_000);
    const stopAt = await nowOf(p);
    await p.getByRole("button", { name: "그만하기" }).click();
    const seen = await watchWrap(p, { dir, name: `${browserName}-A-stop` });
    const r = await recordOf(p);
    const calls = await callsOf(p);
    const starts = calls.filter((c) => c.method === "start").map((c) => c.at);
    const actions = await actionsOf(p);
    const before = r.reads.filter((x) => x.at < stopAt);
    const bye = r.reads.filter((x) => x.at >= stopAt && x.text === FAREWELL);
    check(
      "A 대화 도중에는 버림 안에서 읽음(층이 살아 있었음)",
      opened && back && before.some((x) => x.live >= 1),
      `열림 ${opened} · 아이 차례로 돌아옴 ${back} · 그만하기 앞 읽기 ${before.map((x) => `${x.text}(세션 ${x.live})`).join(" / ") || "없음"}`,
    );
    check(
      "A 그만하기 뒤 버림 시작 0 · 끝인사 앞에 열린 인식이 모두 멈춤(층 닫힘)",
      starts.filter((t) => t >= stopAt).length === 0 &&
        bye.length >= 1 &&
        closedBefore(calls, bye).every(Boolean),
      `그만하기 뒤 start ${starts.filter((t) => t >= stopAt).length} · 끝인사 읽기 앞 멈춤 ${closedBefore(calls, bye).join(" / ") || "읽기 없음"}`,
    );
    wrapChecks(check, "A", seen);
    const names = actions.map((a) => a.name);
    check(
      "A 끝맺음 상태를 묻지 않음 · 정리 따라 말하기 저장 없음 · 쪽 오류 없음",
      !names.includes("talkClosingStatus") &&
        !names.includes("saveLessonFollowAlong") &&
        r.pageErrors.length === 0,
      `부른 액션 ${[...new Set(names)].join(", ")} · 쪽 오류 ${r.pageErrors.length}`,
    );
    await p.context().close();
  }

  // B 확인 쪽지 → 더 이야기할래요(층 그대로) → 다시 그만하기 → 그만할래요
  {
    const p = await openChat(browser, url, {
      config: {
        ...base,
        replies: [
          { kind: "turn", chat: { hint: true } },
          { kind: "turn", chat: { hint: true } },
        ],
        wrap: { words: ["duck"], farewellOnly: true, confirmFirst: true },
      },
    });
    const opened = await untilChild(p);
    await p.getByRole("button", { name: "그만하기" }).click();
    await advance(p, 500);
    const sheet = await p
      .getByRole("button", { name: "더 이야기할래요" })
      .count();
    await p.getByRole("button", { name: "더 이야기할래요" }).click();
    await advance(p, 500);
    const cancelAt = await nowOf(p);
    const stillChild = (await phaseOf(p)) === "child";
    await talkOnce(p);
    const back = await untilChild(p, 20_000);
    const r1 = await recordOf(p);
    const afterCancel = r1.reads.filter((x) => x.at >= cancelAt);
    check(
      "B 확인 쪽지에서 계속 → 대화가 이어지고 다음 선생님 말을 버림 안에서 읽음(층 닫지 않음)",
      opened &&
        sheet > 0 &&
        stillChild &&
        back &&
        r1.childTurns === 1 &&
        afterCancel.length >= 1 &&
        afterCancel.some((x) => x.live >= 1),
      `열림 ${opened} · 쪽지 ${sheet > 0} · 계속 뒤 아이 차례 ${stillChild} · 말한 차례 ${r1.childTurns} · 계속 뒤 읽기 ${afterCancel.map((x) => `${x.text}(세션 ${x.live})`).join(" / ") || "없음"}`,
    );
    await p.getByRole("button", { name: "그만하기" }).click();
    await advance(p, 300);
    const confirmAt = await nowOf(p);
    await p.getByRole("button", { name: "그만할래요" }).click();
    const seen = await watchWrap(p, { dir, name: `${browserName}-B-confirm` });
    const r = await recordOf(p);
    const calls = await callsOf(p);
    const starts = calls.filter((c) => c.method === "start").map((c) => c.at);
    const bye = r.reads.filter((x) => x.at >= confirmAt && x.text === FAREWELL);
    check(
      "B 그만할래요 뒤 버림 시작 0 · 끝인사 앞에 열린 인식이 모두 멈춤 · 쪽 오류 없음",
      starts.filter((t) => t >= confirmAt).length === 0 &&
        bye.length >= 1 &&
        closedBefore(calls, bye).every(Boolean) &&
        r.pageErrors.length === 0,
      `그만할래요 뒤 start ${starts.filter((t) => t >= confirmAt).length} · 끝인사 읽기 앞 멈춤 ${closedBefore(calls, bye).join(" / ") || "읽기 없음"} · 쪽 오류 ${r.pageErrors.length}`,
    );
    wrapChecks(check, "B", seen);
    await p.context().close();
  }

  // C 참여 완료 뒤 쉬는 중 닫는 줄(표지 · 되짚을 말 빈 목록)
  {
    const p = await openChat(browser, url, {
      config: {
        ...base,
        replies: [{ kind: "close-rest" }],
        wrap: { words: ["duck"], farewellOnly: true },
        wrapReadDelayMs: WRAP_READ_DELAY_MS,
      },
    });
    const opened = await untilChild(p);
    await talkOnce(p);
    const seen = await watchWrap(p, { dir, name: `${browserName}-C-rest` });
    const closeAt = await p.evaluate(() => window.__chat.closeLineAt);
    const r = await recordOf(p);
    const calls = await callsOf(p);
    const starts = calls.filter((c) => c.method === "start").map((c) => c.at);
    const actions = await actionsOf(p);
    const readAt =
      actions.find((a) => a.name === "readTalkLessonWrap")?.at ?? null;
    const bye =
      readAt === null
        ? []
        : r.reads.filter((x) => x.at >= readAt && x.text === FAREWELL);
    check(
      "C 쉬는 중 닫는 줄 → 마무리 자료를 읽은 뒤 버림 시작 0 · 끝인사 앞에 열린 인식이 모두 멈춤",
      opened &&
        readAt !== null &&
        starts.filter((t) => t >= readAt).length === 0 &&
        bye.length >= 1 &&
        closedBefore(calls, bye).every(Boolean) &&
        !actions.some((a) => a.name === "talkClosingStatus") &&
        r.pageErrors.length === 0,
      `열림 ${opened} · 자료 읽음 ${readAt !== null} · 그 뒤 start ${readAt === null ? "-" : starts.filter((t) => t >= readAt).length} · 끝인사 읽기 앞 멈춤 ${closedBefore(calls, bye).join(" / ") || "읽기 없음"} · 쪽 오류 ${r.pageErrors.length}`,
    );
    // 고침 1(검토 M1 · 13절 C258 보완 2 (4) '쉬는 중 닫는 줄을 받은 때'): 닫는 줄을 받은 뒤로 버림 start 가 없고, 그때 열려 있던 인식은 마무리
    // 자료를 읽으러 가는 때(readAt) 앞에 멈춘다 — 응답(readAt + 늦춤)을 기다린 뒤에 닫으면 그 사이 버림이 열린다
    const openAtClose =
      closeAt === null
        ? []
        : calls.filter(
            (c) =>
              c.method === "start" &&
              c.at <= closeAt &&
              !calls.some(
                (d) => d.id === c.id && d.method !== "start" && d.at < closeAt,
              ),
          );
    const stoppedByRead = openAtClose.map((c) =>
      calls.some(
        (d) =>
          d.id === c.id &&
          d.method !== "start" &&
          readAt !== null &&
          d.at <= readAt,
      ),
    );
    check(
      "C 닫는 줄을 받은 뒤 버림 시작 0 · 그때 열린 인식은 마무리 자료를 읽으러 가기 전에 멈춤",
      closeAt !== null &&
        readAt !== null &&
        starts.filter((t) => t > closeAt).length === 0 &&
        stoppedByRead.every(Boolean),
      `닫는 줄 ${closeAt} · 자료 읽기 ${readAt} · 닫는 줄 뒤 start ${closeAt === null ? "-" : starts.filter((t) => t > closeAt).length} · 그때 열린 인식 ${openAtClose.length}(읽기 앞 멈춤 ${stoppedByRead.join(" / ") || "-"})`,
    );
    wrapChecks(check, "C", seen);
    await p.context().close();
  }

  // D 기존 방식(표지 없음): 되짚을 말 장이 지금처럼 보인다
  {
    const p = await openChat(browser, url, {
      query: "mode=old",
      config: { readMs: 800, wrap: { words: ["duck"] } },
    });
    const opened = await untilChild(p);
    await p.getByRole("button", { name: "그만하기" }).click();
    await advance(p, 2000);
    const all = await p.locator("[data-wrap-all]").count();
    const r = await recordOf(p);
    check(
      "D 기존 방식은 되짚을 말 장이 그대로 보임(AC-N36)",
      opened && all > 0 && r.pageErrors.length === 0,
      `열림 ${opened} · 되짚을 말 장 ${all} · 쪽 오류 ${r.pageErrors.length}`,
    );
    await p.context().close();
  }

  // E 오늘 만난 단어가 하나도 없는 마무리 자료(AC-29g · 검토 M4): 첫 장에 그 칸(머리 글 · 낱말) · 듣기 단추가 없다
  {
    const p = await openChat(browser, url, {
      config: {
        ...base,
        replies: [{ kind: "turn", chat: { hint: true } }],
        wrap: { words: [], farewellOnly: true },
      },
    });
    const opened = await untilChild(p);
    await talkOnce(p);
    await untilChild(p, 20_000);
    await p.getByRole("button", { name: "그만하기" }).click();
    const seen = await watchWrap(p, { dir, name: `${browserName}-E-no-words` });
    const first = p.locator('[data-closing-card="1"]');
    const words = await first.locator("[data-closing-word]").count();
    const listen = await first.locator("[data-word-listen]").count();
    const head = (await first.count()) > 0 ? await first.innerText() : "";
    const r = await recordOf(p);
    check(
      "E 오늘 만난 단어가 없으면 첫 장에 그 칸 · 듣기 단추가 없음",
      opened &&
        seen.first &&
        words === 0 &&
        listen === 0 &&
        !head.includes(MET_WORDS_HEAD) &&
        head.includes(FAREWELL) &&
        r.pageErrors.length === 0,
      `열림 ${opened} · 첫 장 ${seen.first} · 낱말 ${words} · 듣기 단추 ${listen} · 머리 글 ${head.includes(MET_WORDS_HEAD)} · 끝인사 글 ${head.includes(FAREWELL)} · 쪽 오류 ${r.pageErrors.length}`,
    );
    wrapChecks(check, "E", seen);
    await p.context().close();
  }
  await browser.close();
}
