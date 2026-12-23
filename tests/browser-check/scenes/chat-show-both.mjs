// 영어와 한국어 뜻을 늘 함께(13절 C272): 3단계 이야기 방식에서 (가) '잘 모르겠어요' 뒤 고르기 물음이 소리 줄로 와도 말풍선에 영어 글로 보이고 그 아래에
// 이미 받은 전체 뜻과 듣기 단추 하나가 있으며, (나) 힌트 문장 단의 영어 아래에 뜻이 함께 있고, (다) 그 차례가 지난 말로 올라가도 영어 물음과 뜻이
// 남는다. (가) · (나) 에서 단추가 화면 안이고 쪽이 넘치지 않는다. 세로 820×1180 · 가로 1180×820 · 낮은 가로 1180×746. 사진은 SHOW_BOTH_SHOTS 폴더.
import { mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  run as advance,
  LANDSCAPE,
  openChat,
  PORTRAIT,
  recordOf,
  untilChild,
} from "../pages/talk-chat/drive.mjs";

export const page = "talk-chat";

const SHOTS =
  process.env.SHOW_BOTH_SHOTS || join(tmpdir(), "browser-check-show-both");
const VIEWS = [
  ["portrait", PORTRAIT],
  ["landscape", LANDSCAPE],
  ["low", { width: 1180, height: 746 }],
];
const CHOICE = {
  say: "That's okay!",
  ask: "Do you like cats or dogs?",
  ko: "괜찮아! 고양이가 좋아, 강아지가 좋아?",
};
const HINT = {
  hint_ko: "나는 고양이를 좋아해.",
  hint_en: "I like cats.",
  explain_ko: "",
};

/** 글자가 화면에 실제로 보이는가(그 자리 맨 위 조각이 그것 자신)와 단추 · 쪽 넘침. */
function lookOf(p) {
  return p.evaluate(() => {
    const seen = (el) => {
      if (!el) return false;
      const b = el.getBoundingClientRect();
      const top = document.elementFromPoint(b.left + 4, b.top + b.height / 2);
      return top !== null && (el.contains(top) || top.contains(el));
    };
    const lines = [...document.querySelectorAll("[data-tori-line]")];
    const ko = document.querySelector("[data-tori-ko]");
    const tier = document.querySelector('[data-hint-tier="sentence"]');
    const inView = ["말하기", "잘 모르겠어요"].every((name) => {
      const b = [...document.querySelectorAll("button")].find(
        (x) => x.textContent?.trim() === name,
      );
      const box = b?.getBoundingClientRect();
      return (
        box !== undefined && box.top >= 0 && box.bottom <= window.innerHeight
      );
    });
    return {
      // 흐르는 글 조각은 자리 잡기용 사본을 함께 그려 화면 낭독용 글로 읽는다
      lines: lines.map(
        (l) => (l.querySelector(".sr-only") ?? l).textContent?.trim() ?? "",
      ),
      linesSeen: lines.every(seen),
      ko: ko?.textContent ?? null,
      koSeen: seen(ko),
      listen: document.querySelectorAll("[data-sound-listen]").length,
      hintEn: tier?.querySelector('[lang="en"]')?.textContent ?? null,
      hintKo: tier?.querySelector("[data-hint-meaning]")?.textContent ?? null,
      hintSeen: seen(tier?.querySelector("[data-hint-meaning]")),
      inView,
      scrollY: window.scrollY,
      // 쪽 높이가 보는 창보다 큰 몫(빈 알림 줄 자리 · 아래 여백 — chat-ko-ask pageOf): 첫 차례보다 늘지 않아야 한다
      over: document.documentElement.scrollHeight - window.innerHeight,
      past: document.querySelector('[role="log"]')?.textContent ?? "",
    };
  });
}

export async function run({ browserType, url, check }) {
  mkdirSync(SHOTS, { recursive: true });
  const browser = await browserType.launch();
  for (const [name, viewport] of VIEWS) {
    const p = await openChat(browser, url, {
      viewport,
      config: {
        level: 3,
        choice: CHOICE,
        hintOutput: HINT,
        unitWords: ["cats"],
        hintDelayMs: 300,
        signal: { quietSeconds: 60, hint: true, alternatives: 2 },
      },
    });
    const opened = await untilChild(p);
    const start = await lookOf(p);
    const steady = (look) => look.scrollY <= 1 && look.over <= start.over + 1;
    await p.getByRole("button", { name: "잘 모르겠어요" }).click();
    await advance(p, 6000);
    const back = await untilChild(p, 20_000);
    await advance(p, 1000);
    const asked = await lookOf(p);
    await p.screenshot({ path: join(SHOTS, `${name}-1-choice.png`) });
    const want = (l) =>
      l.length === 2 && l[0].includes(CHOICE.say) && l[1].includes(CHOICE.ask);
    check(
      `${name} · '잘 모르겠어요' 뒤: 고르기 물음이 글 · 뜻 · 듣기 단추로 함께`,
      opened &&
        back &&
        want(asked.lines) &&
        asked.linesSeen &&
        asked.ko === CHOICE.ko &&
        asked.koSeen &&
        asked.listen === 1 &&
        asked.inView &&
        steady(asked),
      JSON.stringify({ ...asked, past: undefined, startOver: start.over }),
    );
    for (let n = 0; n < 3; n++) {
      const button = p.locator("[data-hint-button]");
      if ((await button.count()) === 0 || !(await button.isEnabled())) break;
      await button.click();
      await advance(p, 1000);
    }
    await advance(p, 1500);
    const hinted = await lookOf(p);
    await p.screenshot({ path: join(SHOTS, `${name}-2-hint.png`) });
    check(
      `${name} · 힌트 문장 단: 영어와 뜻이 함께 보이고 단추가 화면 안`,
      hinted.hintEn === HINT.hint_en &&
        hinted.hintKo === HINT.hint_ko &&
        hinted.hintSeen &&
        hinted.koSeen &&
        hinted.inView &&
        steady(hinted),
      JSON.stringify({ ...hinted, past: undefined, startOver: start.over }),
    );
    await p.getByRole("button", { name: "잘 모르겠어요" }).click();
    await advance(p, 6000);
    await untilChild(p, 20_000);
    const later = await lookOf(p);
    const errors = (await recordOf(p)).pageErrors;
    check(
      `${name} · 지난 말: 고르기 물음과 뜻이 남음 · 쪽 오류 없음`,
      later.past.includes(`${CHOICE.say} ${CHOICE.ask}`) &&
        later.past.includes(CHOICE.ko) &&
        errors.length === 0,
      `지난 말 "${later.past.slice(-140)}" · 쪽 오류 ${errors.length}`,
    );
    await p.context().close();
  }
}
