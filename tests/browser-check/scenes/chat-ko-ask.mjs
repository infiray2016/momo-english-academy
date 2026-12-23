// 수업 안 한국어로 묻기 장면(묶음 5-다, 13절 C226 (1) · (4)): 실제 수업 틀 · 아이 차례(child-turn) · 곁 말풍선(ko-help-bubble)을 가짜 음성 · 가짜
// 서버 응답으로 돌린다. (가) 3단계: '한국어로 물어보기'가 '말하기' 아래 같은 너비에 점선 테 · '가' 표지로 갈리고, 누르면 '한국어로 물어보세요' 줄과
// 함께 다른 단추가 꺼지며(큰 단추는 그 듣기를 끝내는 단추로 남음), 인식 확인 뒤 '한국어 도움' 딱지의 말풍선이 영어 글 · 한국어 뜻(C266)과
// '알려 준 말 듣기'로 뜬다. (나) 뜻 답에는 '알려 준 말 듣기'가 없다. (다) 응답이 꺼짐이면 단추가 사라지고 합친 안내가 보인다. (라) 4단계는 가르친
// 표현 글을 눌러 다시 듣고 그 아래 한국어 뜻이 있다.
// (마) 세로 820×1180 · 가로 1180×820 · 낮은 가로 1180×746(브라우저 도구 막대가 있는 iPad 어림), 기록 칸 줄이 적을 때 · 많을 때 네 단추와 한국어
// 안내 줄이 화면 안에 있다. (바) 답을 받은 뒤에도 선생님의 지금 영어 질문이 칸 맨 위에 붙어 새 답과 함께 다 읽힌다(C266 고침 2 — 짧은 답 · 긴 답 ·
// 한 차례에 두 번 물음). 칸을 위로 올리면 붙은 질문이 지난 말을 덮지 않는다. 사진은 KO_ASK_SHOTS 폴더(없으면 임시 폴더)에 남긴다.
import { mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  run as advance,
  LANDSCAPE,
  openChat,
  PORTRAIT,
  phaseOf,
  recordOf,
  untilChild,
} from "../pages/talk-chat/drive.mjs";

export const page = "talk-chat";

const SHOTS =
  process.env.KO_ASK_SHOTS || join(tmpdir(), "browser-check-ko-ask");
const QUESTION = "오리 좋아한다는 말은 영어로 뭐라고 해요";
const TAUGHT = "I like ducks.";
const TAUGHT_KO = "나는 오리를 좋아해.";
/** 낮은 가로(가로 iPad 에서 브라우저 도구 막대가 있을 때의 어림). */
const LOW_LANDSCAPE = { width: 1180, height: 746 };
const KO_LISTENING = "한국어로 물어보세요";
// 합친 안내(ko-ask.ts KO_ASK_NOTICE · KO_ASK_RETRY 글자 그대로 — b5-fix5, 13절 C226 보완 2 (5)): 그 턴에 '힌트'가 있고 열 단이 남았으면 hint 꼴
const NOTICE_HINT = "지금은 한국어로 물어볼 수 없어요. '힌트'를 눌러 봐요";
const NOTICE_RETRY = "지금은 대답을 못 했어요. 한 번 더 물어봐요";

/** 한국어 듣기 한 번(가짜 인식): 말한 뒤 끝 조용함(speech.end_silence_seconds.ko_ask)이 지나면 화면이 멈춘다. */
const KO_RECOGNITION = {
  events: [
    { at: 50, type: "start" },
    { at: 80, type: "audiostart" },
    { at: 300, type: "soundstart" },
    { at: 400, type: "speechstart" },
    {
      at: 1200,
      type: "result",
      results: [{ transcript: QUESTION, isFinal: true }],
    },
    { at: 1300, type: "speechend" },
  ],
};
const EN_RECOGNITION = {
  events: [
    { at: 50, type: "start" },
    { at: 80, type: "audiostart" },
    { at: 300, type: "soundstart" },
    { at: 400, type: "speechstart" },
    {
      at: 900,
      type: "result",
      results: [{ transcript: "I like ducks", isFinal: true }],
    },
    { at: 950, type: "speechend" },
  ],
};
const MEANING = {
  reply: {
    t: "ok",
    help: {
      kind: "meaning",
      teachEn: undefined,
      teachKo: undefined,
      replay: "teacher_line",
      textShown: false,
      sayKo: "선생님은 호수에 가 봤다고 말했어요.",
    },
  },
};
/** 한국어 답이 두 줄인 도움(글자 수 상한에 가까운 답). */
const LONG = {
  question:
    "지난 주말에 할머니랑 같이 호수에 가서 오리를 봤다고 말하고 싶은데 영어로 뭐라고 해요",
  help: {
    teachEn: "I went to the lake with grandma.",
    teachKo: "나는 할머니와 함께 호수에 갔어.",
    sayKo:
      "'할머니랑 호수에 갔어요'는 이렇게 말해요. 지난 일을 말할 때는 go 대신 went 를 써요. 잘 듣고 천천히 따라 말해 봐요!",
  },
};
const OFF = { reply: { t: "off" } };
const ERROR = { reply: { t: "error" } };

const SEL = {
  speak: "[data-speak-stack] [data-speak]",
  ko: "[data-ko-ask]",
  hint: "[data-hint-button]",
  dontKnow: "[data-dont-know]",
  line: "[data-ko-line]",
};

async function boxOf(p, selector) {
  const l = p.locator(selector).first();
  if ((await l.count()) === 0) return null;
  return l.boundingBox();
}

/** 상자가 보는 창 안에 다 드는가(1px 여유). */
function inside(box, view) {
  return (
    box !== null &&
    box.y >= -1 &&
    box.x >= -1 &&
    box.y + box.height <= view.height + 1 &&
    box.x + box.width <= view.width + 1
  );
}

function fmt(box) {
  return box
    ? `${Math.round(box.y)}~${Math.round(box.y + box.height)}(x ${Math.round(box.x)}~${Math.round(box.x + box.width)})`
    : "없음";
}

/** 네 단추(있는 것만 — 꺼짐 뒤엔 한국어 단추가 없음)와 한국어 안내 줄이 화면 안인가. */
async function fitOf(p, view, { needKo = true, needLine = false } = {}) {
  const boxes = {};
  for (const [k, s] of Object.entries(SEL)) boxes[k] = await boxOf(p, s);
  const need = ["speak", "hint", "dontKnow"];
  if (needKo) need.push("ko");
  if (needLine) need.push("line");
  const out = need.filter((k) => !inside(boxes[k], view));
  const scrollY = await p.evaluate(() => window.scrollY);
  return {
    ok: out.length === 0,
    detail: `${Object.entries(boxes)
      .map(([k, b]) => `${k} ${fmt(b)}`)
      .join(
        " · ",
      )} · 쪽 넘김 ${Math.round(scrollY)}${out.length ? ` · 밖: ${out.join(", ")}` : ""}`,
  };
}

/**
 * 쪽 넘침 · 위 띠(b5-fix1, 13절 C226 (4)): 쪽 높이가 보는 창을 넘는 몫(1px 여유)과 쪽 넘김, 위 띠('그만하기' · '홈'이 있는 수업 제목 띠)가 보는 창
 * 안인가. 가로로 연 수업의 쪽 넘김 0 · 위 띠 보임(talk-lesson-land)과 같은 잣대다.
 */
async function pageOf(p, view) {
  const m = await p.evaluate(() => {
    const band = document.querySelector("[data-paper-band]");
    const r = band?.getBoundingClientRect();
    return {
      over: document.scrollingElement.scrollHeight - window.innerHeight,
      scrollY: window.scrollY,
      band: r ? { x: r.x, y: r.y, width: r.width, height: r.height } : null,
    };
  });
  const bandIn = inside(m.band, view);
  return {
    // 쪽 넘침 = 쪽이 넘겨져 있음(쪽 넘김, talk-lesson-land 와 같은 잣대). 쪽 높이가 보는 창보다 큰 몫(빈 알림 줄 자리 · 아래 여백)은 참고로만 적는다 —
    // 한국어 단추를 끈 수업도 세로에서 그 몫이 있다
    ok: m.scrollY <= 1 && bandIn,
    detail: `쪽 넘김 ${Math.round(m.scrollY)} · 위 띠 ${fmt(m.band)}${bandIn ? "" : "(밖)"} · (참고) 쪽 높이 − 보는 창 ${Math.round(m.over)}`,
  };
}

/**
 * 안내 줄의 문장 줄(M-4): 문장 조각([data-ko-sentence])마다 글이 차지한 줄 수. 한 문장이 두 줄로 갈리면 split 거짓. 조각이 없으면(한 문장 안내) 참.
 * 조각은 inline-block 이라 getClientRects 는 안에서 글이 접혀도 상자 하나만 돌려준다(늘 1 — 재검토 rev-b5a-3 N-1). 그래서 글의 줄 상자를
 * Range 로 받아 위아래로 겹치지 않는 묶음을 센다. whole 은 안내 줄 전체의 줄 수다 — 가로에서는 두 줄이어야 해서, 이 셈이 1 보다 큰 값을
 * 낼 수 있음을 함께 보인다.
 */
async function lineRowsOf(p) {
  return p.evaluate((s) => {
    const rowsOf = (el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      const rects = [...range.getClientRects()]
        .filter((r) => r.width > 0 && r.height > 0)
        .sort((a, b) => a.top - b.top);
      let rows = 0;
      let bottom = Number.NEGATIVE_INFINITY;
      for (const r of rects) {
        if (r.top >= bottom - 1) {
          rows += 1;
          bottom = r.bottom;
        } else bottom = Math.max(bottom, r.bottom);
      }
      return rows;
    };
    const line = document.querySelector(s);
    if (!line) return { split: false, whole: 0, detail: "줄 없음" };
    const parts = [...line.querySelectorAll("[data-ko-sentence]")];
    const rows = parts.map(rowsOf);
    const whole = rowsOf(line);
    return {
      split: parts.length > 0 && rows.every((n) => n === 1),
      whole,
      detail: `문장 ${parts.length} · 문장마다 줄 ${rows.join("/")} · 안내 전체 줄 ${whole} · 줄 높이 ${Math.round(line.getBoundingClientRect().height)}`,
    };
  }, SEL.line);
}

/**
 * 줄 셈의 잣대 확인(재검토 rev-b5a-3 N-1): 안내 줄을 잠깐 좁혀 문장이 안에서 접히게 한 때의 줄 셈. 이때는 split 이 거짓이어야 한다 — '문장마다 한
 * 줄' 판정이 늘 참이 아니라 문장 안의 줄 바꿈을 실제로 잡는다는 것을 보인다. 본 뒤 너비를 되돌린다(장면의 끝에서만 부른다).
 */
async function narrowRowsOf(p) {
  const narrow = (width) =>
    p.evaluate(
      ([s, w]) => {
        const line = document.querySelector(s);
        if (!line) return;
        line.style.display = w ? "inline-block" : "";
        line.style.maxWidth = w;
      },
      [SEL.line, width],
    );
  await narrow("96px");
  const rows = await lineRowsOf(p);
  await narrow("");
  return rows;
}

/**
 * 지금 질문과 가장 새 답이 읽히는가(C266 고침 2): 글 · 단추마다 상자가 기록 칸 안에 온전히 들고, 가운데 줄의 왼쪽 · 가운데 · 오른쪽 점의 맨 위
 * 조각이 그것 자신이다(다른 글에 덮이지 않음). 질문의 글 줄은 하나씩 보고, unread 는 읽히지 않는 것의 이름이다.
 */
async function readableOf(p) {
  return p.evaluate(() => {
    const now = document.querySelector("[data-talk-log-now]");
    const log = now?.closest("[data-talk-log]");
    if (!log) return { ok: false, unread: ["기록 칸 없음"] };
    const box = log.getBoundingClientRect();
    const clear = (el) => {
      // 글자의 줄 상자(화면 낭독용 sr-only 글은 빼고), 단추는 단추 상자
      const rects = [];
      if (el.matches("button")) rects.push(el.getBoundingClientRect());
      else {
        const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        while (walk.nextNode()) {
          if (walk.currentNode.parentElement.closest(".sr-only")) continue;
          const range = document.createRange();
          range.selectNodeContents(walk.currentNode);
          rects.push(...[...range.getClientRects()].filter((q) => q.width > 2));
        }
      }
      return (
        rects.length > 0 &&
        rects.every((q) => {
          if (q.top < box.top - 0.5 || q.bottom > box.bottom + 0.5)
            return false;
          return [q.left + 1, (q.left + q.right) / 2, q.right - 1].every(
            (x) => {
              const top = document.elementFromPoint(x, (q.top + q.bottom) / 2);
              return top !== null && (el.contains(top) || top.contains(el));
            },
          );
        })
      );
    };
    const help = [...now.querySelectorAll("[data-ko-help]")].at(-1);
    const parts = [
      ...[...now.querySelectorAll("[data-tori-line]")].map((el, i) => [
        `질문 ${i + 1}`,
        el,
      ]),
      ...[
        ["답", "[data-ko-say]"],
        ["영어", "[data-ko-taught]"],
        ["뜻", "[data-ko-taught-ko]"],
        ["듣기 단추", "[data-ko-replay]"],
      ].flatMap(([k, q]) => {
        const el = help?.querySelector(q);
        return el ? [[k, el]] : [];
      }),
    ];
    const unread = parts.filter(([, el]) => !clear(el)).map(([k]) => k);
    // 질문의 뜻(C272 — 재검토 N-1): 질문 · 뜻 · 새 답이 함께 들면 다 읽히고, 안 들면 뜻만 통째로 띠 뒤에 숨는다(반쯤 잘리지 않음)
    const koBand = now.querySelector("[data-tori-pin-ko]");
    let meaning = "없음";
    if (koBand) {
      const pinBox = now
        .querySelector("[data-tori-pin]")
        .getBoundingClientRect();
      const newest = [
        ...now.querySelectorAll("[data-ko-help], [data-ko-pending]"),
      ].at(-1);
      const need =
        pinBox.height +
        koBand.getBoundingClientRect().height +
        now.getBoundingClientRect().bottom -
        (newest?.getBoundingClientRect().top ?? 0);
      const room =
        log.clientHeight -
        Number.parseFloat(getComputedStyle(log).paddingBottom);
      const fits = need <= room;
      const read = clear(koBand.querySelector("[data-tori-ko]"));
      const hidden = koBand.getBoundingClientRect().bottom <= pinBox.bottom + 1;
      meaning = `${read ? "읽힘" : hidden ? "숨음" : "잘림"}(드는 칸 ${fits} · 모자람 ${Math.round(need - room)}px)`;
      if (fits ? !read : !hidden) unread.push("질문 뜻");
    }
    // 띠 아래 경계(재검토 N-2): 띠가 제자리에서 밀려 뒤로 글이 지나갈 때만 점선이 하나 보인다
    const bands = [
      ...now.querySelectorAll("[data-tori-pin], [data-tori-pin-ko]"),
    ];
    const edges = bands.filter(
      (el) => getComputedStyle(el, "::after").display !== "none",
    ).length;
    const place =
      now.getBoundingClientRect().top +
      Number.parseFloat(bands[0] ? getComputedStyle(bands[0]).marginTop : "0");
    const moved = bands[0]
      ? bands[0].getBoundingClientRect().top - place > 1
      : false;
    if (edges !== (moved ? 1 : 0)) unread.push("띠 경계");
    const pin = now.querySelector("[data-tori-pin]")?.getBoundingClientRect();
    // 붙은 띠 위(칸의 안쪽 여백)로 뒤의 글이 비치지 않는가: 띠가 제자리면 띠 위는 지난 말이고, 붙었으면 칸의 위 끝에 닿는다
    // (붙었는지는 제자리에서 밀렸는지로 가른다 — 제자리가 우연히 위 끝 가까이일 수 있다)
    if (moved && pin.top > box.top + 0.5) unread.push("띠 위 틈");
    return {
      ok: help !== undefined && parts.length > 1 && unread.length === 0,
      seen: parts.map(([k]) => k).join(" · "),
      meaning,
      edge: `점선 ${edges} · 밀림 ${moved}`,
      unread,
      pin: pin
        ? `${Math.round(pin.top)}~${Math.round(pin.bottom)}`
        : "붙은 질문 없음",
      log: `${Math.round(box.top)}~${Math.round(box.bottom)}`,
    };
  });
}

/**
 * 칸을 위로 올려 지난 말을 읽을 때(C266 고침 2): 맨 위까지 올리면 붙은 질문이 제자리(지난 말 아래)로 돌아가 지난 말을 덮지 않고, 앞 도움까지만 올리면
 * 그 도움이 붙은 질문 아래에 온전히 보인다. 본 뒤 맨 아래로 되돌린다.
 */
async function scrollBackOf(p) {
  const out = await p.evaluate(() => {
    const now = document.querySelector("[data-talk-log-now]");
    const log = now.closest("[data-talk-log]");
    const pin = now.querySelector("[data-tori-pin]");
    const help = now.querySelector("[data-ko-help]");
    const last = log.querySelector('[role="log"]').lastElementChild;
    const at = (el) => el.getBoundingClientRect();
    log.scrollTop += at(help).top - at(pin).bottom;
    const first = {
      under: Math.round(at(help).top - at(pin).bottom),
      inside: at(help).bottom <= at(log).bottom,
    };
    log.scrollTop = 0;
    const past = Math.round(at(pin).top - at(last).bottom);
    // 재검토 M-3: 첫 아이 질문과 바로 위 줄 사이
    const exchange = now.querySelector("[data-ko-exchange]");
    const above = [
      ...now.querySelectorAll(
        "[data-tori-pin], [data-tori-pin-ko], [data-tori-under]",
      ),
    ].map((el) => at(el).bottom);
    const gap = Math.round(at(exchange).top - Math.max(...above));
    log.scrollTop = log.scrollHeight;
    return { first, past, gap };
  });
  await advance(p, 300);
  return {
    ok:
      out.first.under >= 0 &&
      out.first.inside &&
      out.past >= 0 &&
      out.gap >= 12,
    detail: `앞 도움의 위 끝 − 붙은 질문 ${out.first.under}px · 칸 안 ${out.first.inside} · 맨 위로 올렸을 때 질문 − 마지막 지난 말 ${out.past}px · 첫 질문 − 위 말풍선 ${out.gap}px`,
  };
}

async function shot(p, browserName, name) {
  const path = join(SHOTS, `${browserName}-${name}.png`);
  await p.screenshot({ path });
  return path;
}

async function until(p, test, limit = 8000, step = 100) {
  for (let t = 0; t < limit; t += step) {
    if (await test()) return true;
    await advance(p, step);
  }
  return test();
}

const disabledOf = (p, s) =>
  p
    .locator(s)
    .first()
    .evaluate((el) => el.disabled === true)
    .catch(() => null);

/** 한국어 단추를 누르고 듣는 중 · 인식 확인까지 간다. 사진 이름 머리를 주면 둘을 찍는다. */
async function askKo(p, browserName, tag, view) {
  await p.locator(SEL.ko).click();
  await advance(p, 700);
  const listening = {
    line: await p
      .locator(SEL.line)
      .first()
      .innerText()
      .catch(() => null),
    speakOff: await disabledOf(p, SEL.speak),
    hintOff: await disabledOf(p, SEL.hint),
    dontKnowOff: await disabledOf(p, SEL.dontKnow),
    koOff: await disabledOf(p, SEL.ko),
    lang: await p.evaluate(() => window.__fakeSpeech?.langs.at(-1) ?? null),
    // M-2(C226 보완 2 (4)): 꺼진 한국어 단추의 글 · 테 색이 꺼진 '잘 모르겠어요'와 같고 '가' 표지 바탕이 보라가 아니다
    look: await p.evaluate(
      ({ k, d }) => {
        const a = document.querySelector(k);
        const b = document.querySelector(d);
        const mark = a?.querySelector("[aria-hidden]");
        if (!a || !b || !mark) return null;
        const sa = getComputedStyle(a);
        const sb = getComputedStyle(b);
        const sm = getComputedStyle(mark);
        return {
          koColor: sa.color,
          offColor: sb.color,
          koEdge: sa.borderTopColor,
          offEdge: sb.borderTopColor,
          markBg: sm.backgroundColor,
          markColor: sm.color,
        };
      },
      { k: SEL.ko, d: SEL.dontKnow },
    ),
  };
  listening.fit = view ? await fitOf(p, view, { needLine: true }) : null;
  listening.page = view ? await pageOf(p, view) : null;
  if (tag) listening.shot = await shot(p, browserName, `${tag}-2-ko-listening`);
  const confirmed = await until(
    p,
    async () => (await p.locator("[data-ko-confirm]").count()) > 0,
  );
  const confirm = {
    shown: confirmed,
    text: confirmed
      ? await p.locator("[data-ko-confirm] [data-child-bubble]").innerText()
      : null,
    again: await p.locator("[data-ko-again]").count(),
    send: await p.locator("[data-ko-send]").count(),
  };
  confirm.page = view ? await pageOf(p, view) : null;
  if (tag) confirm.shot = await shot(p, browserName, `${tag}-3-ko-confirm`);
  return { listening, confirm };
}

/** '보내기'를 누르고 답이 그려져 아이 차례가 다시 열릴 때까지(1~3단계 표현은 쉼 뒤 소리 시작까지). */
async function sendKo(p) {
  await p.locator("[data-ko-send]").click();
  await advance(p, 300);
  const pending = await p.locator("[data-ko-pending]").count();
  const phaseWait = await phaseOf(p);
  const opened = await until(p, async () => (await phaseOf(p)) === "child");
  await advance(p, 300);
  return { pending, phaseWait, opened };
}

async function helpOf(p) {
  // 없는 조각은 기다리지 않고 null 이다
  const textOf = (selector) =>
    p.evaluate((q) => document.querySelector(q)?.innerText ?? null, selector);
  const help = p.locator("[data-ko-help]").last();
  const has = (await help.count()) > 0;
  const exchange = p.locator("[data-ko-exchange]").last();
  return {
    has,
    badge: has
      ? await p
          .locator("[data-ko-badge]")
          .last()
          .innerText()
          .catch(() => null)
      : null,
    say: has
      ? await p
          .locator("[data-ko-say]")
          .last()
          .innerText()
          .catch(() => null)
      : null,
    exchangeText: has ? await exchange.innerText() : "",
    taught: await p.locator("[data-ko-taught]").count(),
    taughtText: await textOf("[data-ko-taught]"),
    // I-2(C226 보완 2 (2)): 딱지 글 크기 · 딱지가 말풍선 위 테에 걸침(딱지 위 끝 < 말풍선 위 끝 < 딱지 아래 끝) · 딱지 아래와 답 글 사이
    badgeLook: has
      ? await p.evaluate(() => {
          const badge = [...document.querySelectorAll("[data-ko-badge]")].at(
            -1,
          );
          const say = [...document.querySelectorAll("[data-ko-say]")].at(-1);
          const bubble = say?.parentElement;
          if (!badge || !bubble || !say) return null;
          const b = badge.getBoundingClientRect();
          const u = bubble.getBoundingClientRect();
          const t = say.getBoundingClientRect();
          return {
            px: Number.parseFloat(getComputedStyle(badge).fontSize),
            straddles: b.top < u.top && u.top < b.bottom,
            clear: Math.round(t.top - b.bottom),
          };
        })
      : null,
    // 4단계부터의 누르는 영어 글 · 뜻 묶음(1~3단계에는 없어 기다리지 않고 바로 본다)
    taughtHeight: await p.evaluate(
      () =>
        document
          .querySelector("[data-ko-taught-replay]")
          ?.getBoundingClientRect().height ?? null,
    ),
    replay: await p.locator("[data-ko-replay]").count(),
    replayText: await textOf("[data-ko-replay]"),
    // C266: 한국어 뜻이 영어 글 바로 아래(겹치지 않고 24px 안)에 있는가
    meaningText: await textOf("[data-ko-taught-ko]"),
    taughtLook: await p.evaluate(() => {
      const en = document.querySelector("[data-ko-taught]");
      const ko = document.querySelector("[data-ko-taught-ko]");
      if (!en || !ko) return null;
      const a = en.getBoundingClientRect();
      const b = ko.getBoundingClientRect();
      return {
        enPx: Number.parseFloat(getComputedStyle(en).fontSize),
        below: Math.round(b.top - a.bottom),
      };
    }),
    spoken: await p.evaluate(() => [...(window.__fakeSpeech?.spoken ?? [])]),
  };
}

/** (가) · (마): 3단계 꼴 한 바퀴(처음 → 듣는 중 → 확인 → 도움 → 꺼짐 안내) — 판정과 화면 안 측정. */
async function lowFlow(browser, url, browserName, check, { view, pairs, tag }) {
  const p = await openChat(browser, url, {
    viewport: view,
    config: {
      pairs,
      recognitions: [KO_RECOGNITION, KO_RECOGNITION],
      koHelps: [{}, OFF],
    },
  });
  const opened = await untilChild(p);
  const where = `${tag} · ${view.width}×${view.height} · 기록 칸 쌍 ${pairs}`;
  const startFit = await fitOf(p, view);
  check(
    `${where} · 처음: 네 단추가 화면 안`,
    opened && startFit.ok,
    startFit.detail,
  );
  // C226 (1): '말하기' 아래 · 같은 너비 · 점선 테와 '가' 표지로 가름
  const speak = await boxOf(p, SEL.speak);
  const ko = await boxOf(p, SEL.ko);
  const stack = await boxOf(p, "[data-speak-stack]");
  const look = await p.evaluate(
    ({ s, k }) => {
      const a = document.querySelector(s);
      const b = document.querySelector(k);
      if (!a || !b) return null;
      const sa = getComputedStyle(a);
      const sb = getComputedStyle(b);
      return {
        speakBorder: sa.borderTopStyle,
        koBorder: sb.borderTopStyle,
        speakBg: sa.backgroundColor,
        koBg: sb.backgroundColor,
        koText: b.innerText.replace(/\s+/g, " ").trim(),
        mark: b.querySelector("[aria-hidden]")?.textContent ?? null,
      };
    },
    { s: SEL.speak, k: SEL.ko },
  );
  const gap = speak && ko ? ko.y - (speak.y + speak.height) : null;
  // M-1(C226 보완 2 (3)): 한국어 단추 오른쪽 끝 ↔ '잘 모르겠어요' 왼쪽 끝 28px · 묶음 양옆 고리 자리 12px 씩
  const dontKnowBox = await boxOf(p, SEL.dontKnow);
  const side = ko && dontKnowBox ? dontKnowBox.x - (ko.x + ko.width) : null;
  check(
    `${where} · '한국어로 물어보기'가 '말하기' 아래에 있고 꼴로 갈림`,
    speak !== null &&
      ko !== null &&
      stack !== null &&
      gap !== null &&
      gap >= 16 &&
      Math.abs(stack.width - ko.width - 24) <= 2 &&
      side !== null &&
      Math.abs(side - 28) <= 1 &&
      look?.koBorder === "dashed" &&
      look?.speakBorder !== "dashed" &&
      look?.mark === "가" &&
      look?.koText.includes("한국어로 물어보기"),
    `말하기 ${fmt(speak)} · 한국어 ${fmt(ko)} · 묶음 너비 ${Math.round(stack?.width ?? 0)} · 사이 ${gap === null ? "-" : Math.round(gap)} · '잘 모르겠어요'와 옆 사이 ${side === null ? "-" : Math.round(side)} · 테 ${look?.speakBorder}/${look?.koBorder} · 바탕 ${look?.speakBg}/${look?.koBg} · 표지 ${look?.mark} · 글 '${look?.koText}'`,
  );
  const startPage = await pageOf(p, view);
  check(
    `${where} · 처음: 쪽 넘침 0 · 위 띠가 화면 안`,
    startPage.ok,
    startPage.detail,
  );
  const startShot = await shot(p, browserName, `${tag}-1-start`);

  const { listening, confirm } = await askKo(p, browserName, tag, view);
  const listenFit = listening.fit;
  check(
    `${where} · 누르면 '${KO_LISTENING}' 줄이 뜨고 힌트 · 잘 모르겠어요 · 한국어 단추가 꺼짐`,
    listening.line === KO_LISTENING &&
      listening.hintOff === true &&
      listening.dontKnowOff === true &&
      listening.koOff === true &&
      listening.lang === "ko-KR",
    `줄 '${listening.line}' · 말하기 꺼짐 ${listening.speakOff}(듣기를 끝내는 단추) · 힌트 꺼짐 ${listening.hintOff} · 잘 모르겠어요 꺼짐 ${listening.dontKnowOff} · 한국어 꺼짐 ${listening.koOff} · 인식 언어 ${listening.lang}`,
  );
  const lk = listening.look;
  check(
    `${where} · 한국어 듣는 중: 꺼진 '한국어로 물어보기'가 꺼진 '잘 모르겠어요'와 같은 옅은 글 · 테이고 '가' 표지도 옅음(M-2)`,
    lk !== null &&
      lk.koColor === lk.offColor &&
      lk.koEdge === lk.offEdge &&
      lk.markColor === lk.offColor &&
      !/200, 185, 242/.test(lk.markBg),
    JSON.stringify(lk),
  );
  check(
    `${where} · 한국어 듣는 중: 네 단추와 안내 줄이 화면 안`,
    listenFit.ok,
    listenFit.detail,
  );
  check(
    `${where} · 한국어 듣는 중: 쪽 넘침 0 · 위 띠가 화면 안`,
    listening.page.ok,
    listening.page.detail,
  );
  check(
    `${where} · 인식 확인: 쪽 넘침 0 · 위 띠가 화면 안`,
    confirm.page.ok,
    confirm.page.detail,
  );
  check(
    `${where} · 인식 확인: 한국어 글 · '다시 말하기' · '보내기'`,
    confirm.shown &&
      confirm.text === QUESTION &&
      confirm.again === 1 &&
      confirm.send === 1,
    `보임 ${confirm.shown} · 글 '${confirm.text}' · 다시 ${confirm.again} · 보내기 ${confirm.send}`,
  );

  const sent = await sendKo(p);
  const help = await helpOf(p);
  const helpShot = await shot(p, browserName, `${tag}-4-ko-help`);
  const record = await recordOf(p);
  const koCalls = await p.evaluate(() =>
    window.__chat.koCalls.map((c) => c.body),
  );
  check(
    `${where} · 답: '한국어 도움' 딱지 말풍선 · 영어 글 24px 이상과 바로 아래 한국어 뜻(C266) · '알려 준 말 듣기' 있음`,
    sent.opened &&
      koCalls.length === 1 &&
      koCalls[0].question === QUESTION &&
      help.has &&
      help.badge === "한국어 도움" &&
      help.taught === 1 &&
      help.taughtText?.trim() === TAUGHT &&
      help.meaningText?.trim() === TAUGHT_KO &&
      (help.taughtLook?.enPx ?? 0) >= 24 &&
      Math.abs((help.taughtLook?.below ?? 99) - 12) <= 12 &&
      help.replay >= 1 &&
      help.replayText?.includes("알려 준 말 듣기") &&
      help.spoken.includes(TAUGHT),
    `기다림 점 셋 ${sent.pending} · 차례 ${sent.phaseWait} → 열림 ${sent.opened} · 질문 요청 ${koCalls.length}('${koCalls[0]?.question}') · 딱지 '${help.badge}' · 답 '${help.say}' · 표현 글 ${help.taught}('${help.taughtText}' · 뜻 '${help.meaningText}' · ${JSON.stringify(help.taughtLook)}) · 곁 말풍선 글 '${help.exchangeText.replace(/\s+/g, " ")}' · 듣기 단추 ${help.replay}('${help.replayText}') · 읽은 것에 표현 ${help.spoken.includes(TAUGHT)} · 쪽 오류 ${record.pageErrors.length}`,
  );
  const bl = help.badgeLook;
  check(
    `${where} · 답: '한국어 도움' 딱지 글 20px 이상 · 말풍선 위 테에 걸침 · 답 글과 겹치지 않음(I-2)`,
    bl !== null && bl.px >= 20 && bl.straddles && bl.clear >= 0,
    JSON.stringify(bl),
  );
  const read = await readableOf(p);
  check(
    `${where} · 답 뒤: 선생님의 지금 영어 질문과 새 답이 다 읽힘(C266 고침 2)`,
    read.ok,
    JSON.stringify(read),
  );
  const helpFit = await fitOf(p, view);
  check(`${where} · 답 뒤: 네 단추가 화면 안`, helpFit.ok, helpFit.detail);
  const helpPage = await pageOf(p, view);
  check(
    `${where} · 도움 말풍선: 쪽 넘침 0 · 위 띠가 화면 안`,
    helpPage.ok,
    helpPage.detail,
  );

  // (다) 둘째 질문은 꺼짐 — 단추가 사라지고 합친 안내
  const second = await askKo(p, browserName, null, view);
  check(
    `${where} · 둘째 한국어 듣는 중: 쪽 넘침 0 · 위 띠가 화면 안`,
    second.listening.page.ok,
    second.listening.page.detail,
  );
  check(
    `${where} · 둘째 인식 확인: 쪽 넘침 0 · 위 띠가 화면 안`,
    second.confirm.page.ok,
    second.confirm.page.detail,
  );
  let offOk = false;
  let offDetail = `둘째 확인 ${second.confirm.shown}`;
  let offShot = null;
  if (second.confirm.shown) {
    await sendKo(p);
    const koLeft = await p.locator(SEL.ko).count();
    // 글은 textContent 로(문장 조각 사이에서 줄이 바뀌면 innerText 가 사이 빈칸을 빼므로 — 화면 시험 toHaveText 와 같은 잣대)
    const line = await p
      .locator(SEL.line)
      .first()
      .textContent()
      .catch(() => null);
    const fit = await fitOf(p, view, { needKo: false, needLine: true });
    const page = await pageOf(p, view);
    const lines = await lineRowsOf(p);
    offShot = await shot(p, browserName, `${tag}-5-off-notice`);
    // 3단계 첫 차례: '힌트'가 있고 연 단이 없다 — hint 꼴(M-3). 두 문장은 문장 사이에서만 줄이 바뀐다(M-4)
    offOk =
      koLeft === 0 && line === NOTICE_HINT && fit.ok && page.ok && lines.split;
    offDetail = `한국어 단추 ${koLeft} · 줄 '${line}' · 문장 줄 ${lines.detail} · ${fit.detail} · ${page.detail}`;
  }
  check(
    `${where} · 꺼짐: 단추가 사라지고 합친 안내(힌트 꼴)가 화면 안 · 쪽 넘침 0 · 위 띠가 화면 안`,
    offOk,
    offDetail,
  );
  const errors = (await recordOf(p)).pageErrors;
  check(`${where} · 쪽 오류 없음`, errors.length === 0, errors.join(" | "));
  await p.context().close();
  return [startShot, listening.shot, confirm.shot, helpShot, offShot].filter(
    Boolean,
  );
}

/** (바): 긴 질문 · 두 줄 답을 한 번 받은 뒤의 화면. 네 단추 · 쪽 넘김 · 지금 질문과 새 답이 다 읽힘을 본다. */
async function longAnswer(browser, url, browserName, check, { view, tag }) {
  const p = await openChat(browser, url, {
    viewport: view,
    config: {
      level: 3,
      recognitions: [
        {
          events: KO_RECOGNITION.events.map((e) =>
            e.type === "result"
              ? {
                  ...e,
                  results: [{ transcript: LONG.question, isFinal: true }],
                }
              : e,
          ),
        },
      ],
      koHelps: [{ reply: { t: "ok", help: LONG.help } }],
    },
  });
  await untilChild(p);
  const { confirm } = await askKo(p, null, null, view);
  const sent = confirm.shown ? await sendKo(p) : { opened: false };
  await advance(p, 1500);
  const read = await readableOf(p);
  const fit = await fitOf(p, view);
  const page = await pageOf(p, view);
  const button = await boxOf(p, "[data-ko-replay]");
  const path = await shot(p, browserName, `${tag}-long-answer`);
  check(
    `${tag} · 긴 답: 네 단추가 화면 안 · 쪽 넘침 0 · 듣기 단추 56px 이상 · 선생님의 지금 영어 질문과 새 답이 다 읽힘(C266 고침 2)`,
    sent.opened && fit.ok && page.ok && (button?.height ?? 0) >= 56 && read.ok,
    `${JSON.stringify(read)} · 듣기 단추 ${fmt(button)} · ${fit.detail} · ${page.detail}`,
  );
  // 선생님 말이 네 줄로 길어져 둘이 다 들지 않을 때: 새 답은 가리지 않고 질문은 마지막 줄부터 남는다(글 줄을 베껴 늘려 본다)
  await p.evaluate(() => {
    const line = document.querySelector("[data-talk-log-now] [data-tori-line]");
    for (let i = 0; i < 3; i++) line.after(line.cloneNode(true));
  });
  await advance(p, 300);
  // 사진을 먼저 찍어 그림 한 장을 지나게 한다(칸의 크기 알림이 닿은 뒤에 잰다)
  await shot(p, browserName, `${tag}-long-answer-tall-question`);
  const tall = await readableOf(p);
  check(
    `${tag} · 긴 답 · 네 줄 질문: 새 답이 다 읽히고 질문의 마지막 줄이 남음(C266 고침 2)`,
    tall.unread.every((k) => /^질문 [1-3]$/.test(k)),
    JSON.stringify(tall),
  );
  await p.context().close();
  return path;
}

/** (나) 뜻 답 · (라) 4단계: 한 번 묻고 답을 본다. */
async function oneAsk(
  browser,
  url,
  browserName,
  { level, koHelps, tag, view },
) {
  const p = await openChat(browser, url, {
    viewport: view,
    config: { level, recognitions: [KO_RECOGNITION, EN_RECOGNITION], koHelps },
  });
  const opened = await untilChild(p);
  const { confirm } = await askKo(p, browserName, null);
  const sent = confirm.shown ? await sendKo(p) : { opened: false };
  const help = await helpOf(p);
  const fit = await fitOf(p, view);
  const path = await shot(p, browserName, `${tag}-ko-help`);
  // 다음 영어 턴 요청에 도움 칸이 실리는지(참고 — 서버 묶음 4-다가 받음)
  let koHelpPart = null;
  if (sent.opened) {
    await p.locator(SEL.speak).click();
    await until(
      p,
      async () =>
        (await recordOf(p)).requests.some((b) => b.input !== undefined),
      6000,
    );
    const req = (await recordOf(p)).requests.find((b) => b.input !== undefined);
    koHelpPart = req ? JSON.stringify(req.koHelp ?? null) : "요청 없음";
  }
  const errors = (await recordOf(p)).pageErrors;
  await p.context().close();
  return { opened, confirm, sent, help, fit, path, koHelpPart, errors };
}

/** 한국어 질문을 보내고(기다림에 들어간 뒤) 돌아온다 — 기다리는 동안의 누름을 보는 장면들이 쓴다. */
async function askAndSend(p) {
  const { confirm } = await askKo(p, null, null);
  if (!confirm.shown) return false;
  await p.locator("[data-ko-send]").click();
  await advance(p, 300);
  return true;
}

const enabledOf = async (p, s) => (await disabledOf(p, s)) === false;

/** I-4: 답을 기다리는 동안 '그만하기'를 누르면 정리로 가고, 늦게 온 답은 그리지도 읽지도 않는다. */
async function stopWhileWaiting(browser, url, check) {
  const p = await openChat(browser, url, {
    viewport: PORTRAIT,
    config: {
      wrap: { words: [] },
      recognitions: [KO_RECOGNITION],
      koHelps: [{ delayMs: 4000 }],
    },
  });
  await untilChild(p);
  const sent = await askAndSend(p);
  const waiting = await phaseOf(p);
  await p.locator("[data-paper-band] [data-talk-stop]").click();
  await advance(p, 6000);
  const help = await helpOf(p);
  const errors = (await recordOf(p)).pageErrors;
  const koCalls = await p.evaluate(() => window.__chat.koCalls.length);
  const wrapped = await p.evaluate(
    () =>
      document.querySelector("[data-talk-panel]") === null ||
      document.querySelector("[data-wrap-log], [data-talk-wrap]") !== null,
  );
  check(
    "기다리는 동안 '그만하기' → 늦게 온 답이 그려지지도 읽히지도 않음(I-4)",
    sent &&
      waiting === "ko_help" &&
      koCalls === 1 &&
      !help.has &&
      !help.spoken.includes(TAUGHT) &&
      errors.length === 0,
    `보냄 ${sent} · 기다림 차례 ${waiting} · 질문 요청 ${koCalls} · 정리로 감 ${wrapped} · 곁 말풍선 ${help.has} · 읽은 것에 표현 ${help.spoken.includes(TAUGHT)} · 쪽 오류 ${errors.join(" | ")}`,
  );
  await p.context().close();
}

/** I-3: 응답이 stale 이면 아이 차례로 돌아오고(단추가 꺼진 채 남지 않음) 화면 자료를 새로 읽는다. */
async function staleReply(browser, url, check) {
  const p = await openChat(browser, url, {
    viewport: PORTRAIT,
    config: {
      recognitions: [KO_RECOGNITION],
      koHelps: [{ reply: { t: "stale" } }],
    },
  });
  await untilChild(p);
  const sent = await askAndSend(p);
  const back = await until(p, async () => (await phaseOf(p)) === "child");
  await advance(p, 300);
  const speakOn = await enabledOf(p, SEL.speak);
  const koOn = await enabledOf(p, SEL.ko);
  const dontKnowOn = await enabledOf(p, SEL.dontKnow);
  const refresh = await p.evaluate(() => window.__chat.router.refresh);
  check(
    "응답 stale → 아이 차례로 돌아오고 '말하기' · '한국어로 물어보기' · '잘 모르겠어요'가 켜짐 · 새로 읽음(I-3)",
    sent && back && speakOn && koOn && dontKnowOn && refresh >= 1,
    `보냄 ${sent} · 돌아옴 ${back} · 말하기 ${speakOn} · 한국어 ${koOn} · 잘 모르겠어요 ${dontKnowOn} · 새로 읽음 ${refresh}`,
  );
  await p.context().close();
}

/** I-6: 한 차례에 두 번 물으면 두 곁 말풍선의 '알려 준 말 듣기'가 저마다 제 표현을 읽고, 다음 턴 본문에 두 도움의 다시 들은 수가 실린다. */
async function twoAsks(browser, url, check, { view, name, tag, browserName }) {
  const FISH = "I like fish.";
  const FISH_KO = "나는 물고기를 좋아해.";
  const p = await openChat(browser, url, {
    viewport: view,
    config: {
      recognitions: [KO_RECOGNITION, KO_RECOGNITION, EN_RECOGNITION],
      koHelps: [
        {},
        { reply: { t: "ok", help: { teachEn: FISH, teachKo: FISH_KO } } },
      ],
    },
  });
  await untilChild(p);
  // 두 번 묻는 동안의 쪽 넘김 · 위 띠(I-1 — 확인 칸이 열린 때 · 답 뒤 · 둘째 확인 칸이 닫힌 뒤)
  const pages = [];
  for (let i = 0; i < 2; i++) {
    const { confirm } = await askKo(p, null, null, view);
    pages.push([`${i + 1}째 확인`, confirm.page]);
    if (confirm.shown) {
      await p.locator("[data-ko-send]").click();
      await advance(p, 300);
    }
    await until(p, async () => (await phaseOf(p)) === "child");
    await advance(p, 1500);
    pages.push([`${i + 1}째 답 뒤`, await pageOf(p, view)]);
    // 지금 질문이 칸 위로 넘어간 꼴을 눈으로 보는 사진(화면 재검토 des-ko-screen-2 N-1)
    if (browserName)
      await shot(p, browserName, `${tag}-two-asks-${i + 1}-after`);
  }
  check(
    `${name} · 한 차례에 두 번 물음: 확인 · 답 뒤마다 쪽 넘침 0 · 위 띠가 화면 안(I-1)`,
    pages.length === 4 && pages.every(([, m]) => m.ok),
    pages.map(([k, m]) => `${k}: ${m.detail}`).join(" / "),
  );
  const read = await readableOf(p);
  check(
    `${name} · 한 차례에 두 번 물음: 선생님의 지금 영어 질문과 새 답이 다 읽힘(C266 고침 2)`,
    read.ok,
    JSON.stringify(read),
  );
  const back = await scrollBackOf(p);
  check(
    `${name} · 한 차례에 두 번 물음: 칸을 위로 올리면 앞 도움 · 지난 말이 붙은 질문에 가리지 않음(C266 고침 2)`,
    back.ok,
    back.detail,
  );
  const spokenAt = async () =>
    p.evaluate(() => [...(window.__fakeSpeech?.spoken ?? [])]);
  // 두 말풍선이 저마다 제 영어 글과 한국어 뜻을 짝으로 보인다(화면 검토 M-4)
  const pairs = await p.evaluate(() =>
    [...document.querySelectorAll("[data-ko-exchange]")].map((x) =>
      ["[data-ko-taught]", "[data-ko-taught-ko]"].map(
        (s) => x.querySelector(s)?.textContent ?? null,
      ),
    ),
  );
  check(
    `${name} · 한 차례에 두 번 물음: 두 말풍선의 영어 글과 한국어 뜻이 저마다 제 짝`,
    JSON.stringify(pairs) ===
      JSON.stringify([
        [TAUGHT, TAUGHT_KO],
        [FISH, FISH_KO],
      ]),
    JSON.stringify(pairs),
  );
  const replays = p.locator("[data-ko-replay]");
  const count = await replays.count();
  const heard = [];
  for (let i = 0; i < Math.min(count, 2); i++) {
    const before = (await spokenAt()).length;
    await replays.nth(i).click();
    await advance(p, 1500);
    heard.push((await spokenAt()).slice(before).join(" / "));
  }
  await p.locator(SEL.speak).click();
  await until(
    p,
    async () => (await recordOf(p)).requests.some((b) => b.input !== undefined),
    6000,
  );
  const req = (await recordOf(p)).requests.find((b) => b.input !== undefined);
  const koHelp = req?.koHelp ?? [];
  check(
    `${name} · 한 차례에 두 번 물음 → 두 '알려 준 말 듣기'가 저마다 제 표현을 읽고 다음 턴에 두 도움의 다시 들은 수(I-6)`,
    count === 2 &&
      heard[0]?.includes(TAUGHT) &&
      !heard[0]?.includes(FISH) &&
      heard[1]?.includes(FISH) &&
      koHelp.length === 2 &&
      koHelp.every((h) => h.replays === 1),
    `듣기 단추 ${count} · 첫째 누름에 읽음 '${heard[0]}' · 둘째 '${heard[1]}' · 다음 턴 koHelp ${JSON.stringify(koHelp)}`,
  );
  await p.context().close();
}

/** M-3 · C226 보완 2 (5): 요청이 오류로 끝나면(다시 보냄까지 모두 error) 단추가 남고 안내는 '한 번 더 물어봐요' 꼴이다(가로 — 두 줄 안내 자리). */
async function errorReply(browser, url, browserName, check) {
  const p = await openChat(browser, url, {
    viewport: LANDSCAPE,
    config: {
      recognitions: [KO_RECOGNITION],
      koHelps: [ERROR, ERROR, ERROR, ERROR, ERROR],
    },
  });
  await untilChild(p);
  const sent = await askAndSend(p);
  const back = await until(
    p,
    async () => (await phaseOf(p)) === "child",
    20000,
  );
  await advance(p, 300);
  const koLeft = await p.locator(SEL.ko).count();
  const koOn = await enabledOf(p, SEL.ko);
  const line = await p
    .locator(SEL.line)
    .first()
    .textContent()
    .catch(() => null);
  const lines = await lineRowsOf(p);
  const fit = await fitOf(p, LANDSCAPE, { needLine: true });
  const page = await pageOf(p, LANDSCAPE);
  await shot(p, browserName, "l3-landscape-error-notice");
  check(
    "가로 · 오류로 끝난 질문: 한국어 단추가 남고 안내 '한 번 더 물어봐요' · 문장 사이에서만 줄 바뀜 · 화면 안 · 쪽 넘침 0",
    sent &&
      back &&
      koLeft === 1 &&
      koOn &&
      line === NOTICE_RETRY &&
      lines.split &&
      fit.ok &&
      page.ok,
    `보냄 ${sent} · 돌아옴 ${back} · 한국어 단추 ${koLeft}(켜짐 ${koOn}) · 줄 '${line}' · ${lines.detail} · ${fit.detail} · ${page.detail}`,
  );
  // 잣대 확인: 안내 줄을 좁히면 문장이 안에서 접혀 '문장마다 한 줄'이 거짓이 된다(판정이 늘 참이 아님 — 재검토 rev-b5a-3 N-1)
  const narrow = await narrowRowsOf(p);
  const again = await lineRowsOf(p);
  check(
    "줄 셈의 잣대: 안내 줄을 좁히면 문장 안에서 줄이 바뀐 것으로 세고, 되돌리면 다시 문장마다 한 줄",
    lines.split && !narrow.split && again.split,
    `좁혔을 때 ${narrow.detail} / 되돌린 뒤 ${again.detail}`,
  );
  await p.context().close();
}

export async function run({ browserType, browserName, url, check, log }) {
  mkdirSync(SHOTS, { recursive: true });
  const browser = await browserType.launch();
  const shots = [];
  try {
    // (가) · (다) · (마): 세로 · 가로 × 기록 칸 줄 적음 · 많음
    for (const [view, name] of [
      [PORTRAIT, "portrait"],
      [LANDSCAPE, "landscape"],
    ]) {
      for (const pairs of [3, 12]) {
        shots.push(
          ...(await lowFlow(browser, url, browserName, check, {
            view,
            pairs,
            tag: `l3-${name}-log${pairs}`,
          })),
        );
      }
    }
    shots.push(
      ...(await lowFlow(browser, url, browserName, check, {
        view: LOW_LANDSCAPE,
        pairs: 3,
        tag: "l3-low-landscape-log3",
      })),
    );
    // (바) 긴 답(두 줄 질문 · 두 줄 답)
    for (const spec of [
      { view: PORTRAIT, tag: "l3-portrait" },
      { view: LANDSCAPE, tag: "l3-landscape" },
      { view: LOW_LANDSCAPE, tag: "l3-low-landscape" },
    ])
      shots.push(await longAnswer(browser, url, browserName, check, spec));
    // (나) 뜻 답: '알려 준 말 듣기' 없음
    {
      const r = await oneAsk(browser, url, browserName, {
        level: 3,
        koHelps: [MEANING],
        tag: "l3-portrait-meaning",
        view: PORTRAIT,
      });
      shots.push(r.path);
      check(
        "3단계 뜻 답 · 딱지 말풍선은 있고 '알려 준 말 듣기'는 없음",
        r.opened &&
          r.sent.opened &&
          r.help.has &&
          r.help.badge === "한국어 도움" &&
          r.help.replay === 0 &&
          r.help.taught === 0 &&
          r.errors.length === 0,
        `열림 ${r.opened} · 답 뒤 열림 ${r.sent.opened} · 딱지 '${r.help.badge}' · 답 '${r.help.say}' · 듣기 단추 ${r.help.replay} · 표현 글 ${r.help.taught} · 쪽 오류 ${r.errors.length}`,
      );
      log(`뜻 답 뒤 영어 턴 요청의 koHelp: ${r.koHelpPart}`);
    }
    // (라) 4단계: 가르친 표현이 글로 보임(세로 · 가로)
    for (const [view, name] of [
      [PORTRAIT, "portrait"],
      [LANDSCAPE, "landscape"],
      [LOW_LANDSCAPE, "low-landscape"],
    ]) {
      const r = await oneAsk(browser, url, browserName, {
        level: 4,
        koHelps: [{}],
        tag: `l4-${name}`,
        view,
      });
      shots.push(r.path);
      check(
        `4단계 ${view.width}×${view.height} · 가르친 표현이 글로 보이고(누르는 곳 56px 이상 — M-5) 딱지 글 20px 이상 · 네 단추가 화면 안`,
        r.opened &&
          r.sent.opened &&
          r.help.has &&
          r.help.badge === "한국어 도움" &&
          r.help.taught === 1 &&
          r.help.taughtText?.trim() === TAUGHT &&
          r.help.meaningText?.trim() === TAUGHT_KO &&
          (r.help.taughtHeight ?? 0) >= 56 &&
          (r.help.badgeLook?.px ?? 0) >= 20 &&
          r.help.replay === 0 &&
          r.help.spoken.includes(TAUGHT) &&
          r.fit.ok &&
          r.errors.length === 0,
        `답 뒤 열림 ${r.sent.opened} · 딱지 '${r.help.badge}' · 표현 글 ${r.help.taught}('${r.help.taughtText}' · 누르는 곳 높이 ${r.help.taughtHeight} · 뜻 '${r.help.meaningText}') · 딱지 ${JSON.stringify(r.help.badgeLook)} · 듣기 알약 ${r.help.replay} · 읽은 것에 표현 ${r.help.spoken.includes(TAUGHT)} · ${r.fit.detail} · 쪽 오류 ${r.errors.length}`,
      );
      log(`4단계 ${name} 답 뒤 영어 턴 요청의 koHelp: ${r.koHelpPart}`);
    }
    // 기다리는 동안 · 응답 갈래 · 두 번 물음(b5-fix1 — 코드 검토 rev-b5a I-3 · I-4 · I-6)
    await stopWhileWaiting(browser, url, check);
    await staleReply(browser, url, check);
    await twoAsks(browser, url, check, {
      view: PORTRAIT,
      name: "세로",
      tag: "l3-portrait",
      browserName,
    });
    await twoAsks(browser, url, check, {
      view: LANDSCAPE,
      name: "가로",
      tag: "l3-landscape",
      browserName,
    });
    await twoAsks(browser, url, check, {
      view: LOW_LANDSCAPE,
      name: "낮은 가로",
      tag: "l3-low-landscape",
      browserName,
    });
    await errorReply(browser, url, browserName, check);
    // (참고) 한국어 단추가 있는 수업과 끈 수업(talk.ko_ask_mode off)의 처음 쪽 넘김 · 위 띠('그만하기') 자리 — 판정 아님, 화면 검토 자료
    for (const [view, name] of [
      [PORTRAIT, "portrait"],
      [LANDSCAPE, "landscape"],
    ]) {
      const seen = [];
      for (const mode of ["on", "off"]) {
        const p = await openChat(browser, url, {
          viewport: view,
          config: { settings: { "talk.ko_ask_mode": mode } },
        });
        await untilChild(p);
        const scrollY = await p.evaluate(() => Math.round(window.scrollY));
        const over = await p.evaluate(() =>
          Math.round(
            document.scrollingElement.scrollHeight - window.innerHeight,
          ),
        );
        const stop = await p
          .getByRole("button", { name: "그만하기" })
          .boundingBox()
          .catch(() => null);
        const ko = await p.locator(SEL.ko).count();
        if (mode === "off")
          shots.push(await shot(p, browserName, `ko-off-${name}-start`));
        seen.push(
          `${mode}: 한국어 단추 ${ko} · 쪽 넘김 ${scrollY} · 쪽 높이 − 보는 창 ${over} · 그만하기 ${fmt(stop)}`,
        );
        await p.context().close();
      }
      log(`처음 쪽 넘김 견줌 ${name}: ${seen.join(" / ")}`);
    }
  } finally {
    await browser.close();
  }
  for (const s of shots) log(`사진: ${s}`);
}
