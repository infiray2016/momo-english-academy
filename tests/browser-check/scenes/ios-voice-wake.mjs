// iPad 범위 안 소리 출력 장면(iPad Google 음성 plan 묶음 아 · spec AC-2 = 정본 AC-31b · 13절 C262 · C263). 실제 브라우저의 진짜 AudioContext 로
// '소리 출력은 첫 누름 처리 안에서 한 번만 만들고, 수업 동안 재우거나 닫지 않으며, 기기 음성을 한 번도 건드리지 않는다(speak · cancel 0)'를 본다.
// 초기 스크립트가 AudioContext 의 만들기와 prototype 의 resume · suspend · close, 재생 시작(AudioBufferSourceNode 의 start),
// speechSynthesis 의 speak · cancel(부른 자리)을 세어 window.__ctx 에 둔다.
// 차례: 쪽 열기(수업 열기 — 만들기 0) → '시작!' 누름(만들기 한 번 · 누름 처리 안 · running · 첫 문장 Web Audio) → 누름의 사용자 활성이 풀리기를
// 기다림 → 숨김 흉내 → 운영 체제 끊김 흉내(장면이 세지 않는 원래 suspend 로 소리 출력을 멈춤 — 데스크톱 브라우저는 쪽을 숨겨도 소리 출력을
// 멈추지 않고, iPad 는 이때 interrupted · suspended 가 된다) → 누름 밖 보임 흉내와 그 차례의 선생님 문장(깨어남을 기다려 Web Audio) →
// resume 한 번(누름 밖) · running. 이 숨김 → 보임을 TURNS 대로 되풀이한다(새 글 둘 · 읽는 중 숨김 · 받아 둔 글 다시 읽기).
// 끝에 만들기 한 번 · suspend 0 · close 0 · speak 0 · 문서의 기기 음성 셈 0 · cancel 0 · 바꿈 없음.
// 쪽 숨김 · 보임은 진짜 탭 숨김이 아니라 쪽이 document.hidden 을 덮고 visibilitychange 를 보내는 합성 사건이다(pages/ios-voice/entry.tsx).
export const page = "ios-voice";

/** iPad Safari 꼴(Playwright iPad 꼴 UA — tests/unit/tts-device-harness.ts IPAD 와 같은 글). */
const IPAD_UA =
  "Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0 Mobile/15E148 Safari/604.1";
const IPAD_TOUCH_POINTS = 5;
/** 읽기 결과 · state 를 기다리는 상한(ms). 쪽 안 가짜 합성은 50ms, 소리는 0.4초(긴 글은 2초)다. */
const WAIT_MS = 10_000;
/**
 * 숨김 · 보임 흉내의 때(마지막 evaluate 뒤 ms). 보임은 사용자 활성(Chromium 의 일시 활성 5초)이 풀린 뒤에 오게 하고, 숨김은 그 사이에 둔다.
 * QUIET_MS 는 보임 뒤 쪽에 처음 묻기까지의 틈이다(그 사이 깨우기 resume 이 이미 불렸다 — 보임 처리기 안에서 곧바로).
 * READ_MS 는 '읽는 중 숨김' 차례에서 긴 문장을 읽기 시작해 숨길 때까지의 틈이다(합성 50ms 와 소리 풀기를 지나 재생이 시작된 뒤 · 2초 소리가
 * 끝나기 전).
 */
const HIDE_MS = 1000;
const SHOW_MS = 7000;
const QUIET_MS = 300;
const READ_MS = 500;
/**
 * 숨김 → 보임 차례들(WebKit 의 '약속은 끝났는데 running 아님' 갈래도 차례마다 재 본다 — 묶음 마 검토 조건 2). show 는 보임 때 읽는 선생님
 * 문장, requests 는 그 문장의 합성 요청 수, reading 은 숨기기 직전에 읽기 시작하는 긴 문장이다(쪽의 가짜 합성이 40자 이상에 2초 소리로 답한다).
 * - 앞 둘: 보임 차례마다 새 글(합성 요청 하나).
 * - 읽는 중 숨김: 긴 문장이 재생되는 도중에 숨긴다(실제 흐름: 선생님이 읽는 중에 홈 단추). 음성 접점의 숨김 처리(cancelSpeaking)가 읽기를
 *   거두되 기기 음성의 cancel 은 부르지 않아야 한다(검토 rev-ipad-a M-2 (나)).
 * - 받아 둔 글: 첫 차례의 글을 다시 읽는다(문서가 받아 둔 소리를 다시 써서 합성 요청 0). 합성 기다림이 없어 읽기가 깨어남보다 먼저 닿으므로,
 *   감싸개가 깨어남을 기다리지 않는 퇴행이면 재생 쪽의 resume 이 둘째 resume 으로 잡힌다(M-2 (가)).
 */
const TURNS = [
  { show: "Nice! Let's talk.", requests: 1 },
  { show: "Good! Is it fun?", requests: 1 },
  {
    show: "Great! I like it.",
    requests: 1,
    reading: "Okay! Let's talk about a good day today, okay?",
  },
  { show: "Nice! Let's talk.", requests: 0 },
];

/** 초기 스크립트(쪽으로 옮겨지는 함수 글 — 밖의 이름을 쓰지 않는다). */
function counters(touchPoints) {
  const rec = {
    made: [],
    resumes: [],
    suspends: 0,
    closes: 0,
    starts: 0,
    speaks: 0,
    cancels: [],
    osSuspends: 0,
  };
  const contexts = [];
  window.__ctx = rec;
  Object.defineProperty(Navigator.prototype, "maxTouchPoints", {
    configurable: true,
    get: () => touchPoints,
  });
  // 지금 누름 처리 안인가: 쪽의 '시작!' 처리기 표시 · 지금 보내는 사건 · 사용자 활성
  const gesture = () => ({
    inStart: window.__inStart === true,
    event: window.event?.type ?? null,
    active: navigator.userActivation?.isActive ?? null,
  });
  const Native = window.AudioContext ?? window.webkitAudioContext;
  if (typeof Native === "function") {
    const proto = Native.prototype;
    // 만들기를 세는 생성자는 클래스로 둔다: 함수 식으로 두면 biome 의 안전 고침(useArrowFunction)이 화살표 함수로 바꿔 new 가 던지고,
    // 앱(web-audio ensure)은 그 오류를 삼켜 '만듦 0'이 된다(2026-12-14 run3 의 14건 실패 원인)
    class Counted extends Native {
      constructor(...args) {
        super(...args);
        contexts.push(this);
        rec.made.push({ ...gesture(), state: this.state });
      }
    }
    window.AudioContext = Counted;
    if (window.webkitAudioContext) window.webkitAudioContext = Counted;
    const resume = proto.resume;
    const suspend = proto.suspend;
    const close = proto.close;
    proto.resume = function (...args) {
      const at = performance.now();
      const entry = {
        ...gesture(),
        before: this.state,
        after: null,
        ok: null,
        ms: null,
      };
      rec.resumes.push(entry);
      const done = resume.apply(this, args);
      done.then(
        () => {
          entry.ok = true;
          entry.after = this.state;
          entry.ms = Math.round(performance.now() - at);
        },
        (error) => {
          entry.ok = false;
          entry.after = this.state;
          entry.ms = Math.round(performance.now() - at);
          entry.error = String(error);
        },
      );
      return done;
    };
    proto.suspend = function (...args) {
      rec.suspends += 1;
      return suspend.apply(this, args);
    };
    proto.close = function (...args) {
      rec.closes += 1;
      return close.apply(this, args);
    };
    // 운영 체제 끊김 흉내: 세지 않는 원래 suspend(앱의 suspend 셈에 들지 않는다)
    window.__os = {
      suspend: async () => {
        rec.osSuspends += 1;
        await Promise.all(contexts.map((c) => suspend.call(c)));
      },
      state: () => contexts[0]?.state ?? null,
    };
  }
  // 재생 시작(Web Audio 로 소리를 내기 시작한 횟수 — '읽는 중 숨김' 차례가 재생 도중에 숨겼는지 본다)
  const Source = window.AudioBufferSourceNode;
  if (typeof Source === "function") {
    const start = Source.prototype.start;
    Source.prototype.start = function (...args) {
      rec.starts += 1;
      return start.apply(this, args);
    };
  }
  const synth = window.speechSynthesis;
  if (synth) {
    const sproto = Object.getPrototypeOf(synth);
    const speak = sproto.speak;
    sproto.speak = function (...args) {
      rec.speaks += 1;
      return speak.apply(this, args);
    };
    // cancel 은 부른 자리(묶은 쪽 함수 이름 — 묶음은 줄이지 않는다)와 함께 센다(묶음 마 검토 I-1)
    const cancel = sproto.cancel;
    sproto.cancel = function (...args) {
      const stack = (new Error().stack ?? "")
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line !== "" && !line.startsWith("Error"))
        .slice(1, 4)
        .map((line) =>
          line.replace(/\s*\(?(file|http)[^)]*\)?$/, "").replace(/@.*$/, ""),
        );
      rec.cancels.push(stack.join(" < "));
      return cancel.apply(this, args);
    };
  }
}

const snap = (p) =>
  p.evaluate(() => ({
    ...JSON.parse(JSON.stringify(window.__ctx)),
    ctxState: window.__os?.state() ?? null,
    ...window.__voice.view(),
  }));

const untilSaid = (p, n) =>
  p.waitForFunction((count) => window.__voice.view().said.length >= count, n, {
    timeout: WAIT_MS,
  });

const untilState = (p, state) =>
  p
    .waitForFunction((s) => window.__os?.state() === s, state, {
      timeout: WAIT_MS,
    })
    .then(
      () => true,
      () => false,
    );

/** 감시 결과까지 '들려줌'으로 끝난 읽기인가(Web Audio 의 시작 · 끝 — 기기 음성으로 바뀐 읽기는 not_played). */
const played = (s) =>
  s?.outcome.kind === "ended" && s.outcome.heard === "played";

const outcomeText = (said) =>
  said.map((s) => `${s.label}:${JSON.stringify(s.outcome)}`).join(" · ");

export async function run({ browserType, browserName, url, check, log }) {
  const browser = await browserType.launch();
  const context = await browser.newContext({
    userAgent: IPAD_UA,
    hasTouch: true,
    viewport: { width: 820, height: 1180 },
  });
  await context.addInitScript(counters, IPAD_TOUCH_POINTS);
  const p = await context.newPage();
  await p.goto(url());
  await p.waitForFunction(() => window.__voice?.ready === true);

  const opened = await snap(p);
  const shape = await p.evaluate(() => ({
    device: window.__voice.device,
    layer: window.__voice.layer,
  }));
  check(
    "iPad 꼴 기기 판정과 버림 층",
    /^iPad/.test(shape.device) && shape.layer,
    `기기 ${shape.device} · 층 ${shape.layer}`,
  );
  check(
    "수업을 열 때 소리 출력 만들기 0",
    opened.made.length === 0 && opened.ctxState === null,
    `만듦 ${opened.made.length}`,
  );

  // '시작!' 누름(실제 입력 — 사용자 활성)
  await p.getByRole("button", { name: "시작!" }).click();
  await untilSaid(p, 1);
  const running = await untilState(p, "running");
  const clicked = await snap(p);
  const made = clicked.made[0];
  check(
    "'시작!' 누름 처리 안에서 소리 출력 한 번",
    clicked.made.length === 1 && made?.inStart === true,
    `만듦 ${clicked.made.length} · ${JSON.stringify(clicked.made)}`,
  );
  check(
    "누른 뒤 소리 출력 running",
    running && clicked.ctxState === "running",
    `state ${clicked.ctxState}`,
  );
  check(
    "첫 선생님 문장을 Web Audio 로 끝까지",
    played(clicked.said[0]) && clicked.requests === 1,
    `${outcomeText(clicked.said)} · 합성 요청 ${clicked.requests}`,
  );
  log(
    `${browserName} 누름: 만들 때 state ${made?.state} · 사건 ${made?.event} · 활성 ${made?.active} · resume ${JSON.stringify(clicked.resumes)}`,
  );

  // 숨김 흉내 → 운영 체제 끊김 흉내 → 누름 밖 보임 흉내와 그 차례의 선생님 문장(감싸개는 깨어남을 기다린 뒤 길을 정한다)을 TURNS 대로.
  // Playwright 의 evaluate 는 사용자 누름으로 친다(두 브라우저 모두 — 첫 돌림에서 evaluate 로 부른 보임의 resume 이 활성 참이었다).
  // 그래서 쪽 안 타이머로 한 번에 걸고, 보임이 지날 때까지 쪽에 아무것도 부르지 않는다(기다림 폴링도 evaluate 다)
  let shown = clicked;
  for (let round = 1; round <= TURNS.length; round++) {
    const before = shown;
    const turn = TURNS[round - 1];
    const reading = turn.reading ?? null;
    const showLabel = `after-show-${round}`;
    const readLabel = `reading-${round}`;
    await p.evaluate(
      ({ hideMs, showMs, readMs, label, text, readingLabel, readingText }) => {
        const phase = {};
        window.__phase = phase;
        if (readingText !== null)
          window.setTimeout(
            () => window.__voice.say(readingLabel, readingText),
            hideMs - readMs,
          );
        window.setTimeout(async () => {
          // 숨기는 그때의 재생 시작 수 · 끝난 읽기 수('읽는 중 숨김' 차례의 전제)
          phase.startsAtHide = window.__ctx.starts;
          phase.saidAtHide = window.__voice.view().said.length;
          window.__voice.hide();
          phase.hidden = window.__os.state();
          await window.__os.suspend();
          phase.os = window.__os.state();
        }, hideMs);
        window.setTimeout(() => {
          phase.activeAtShow = navigator.userActivation?.isActive ?? null;
          window.__voice.show();
          window.__voice.say(label, text);
        }, showMs);
      },
      {
        hideMs: HIDE_MS,
        showMs: SHOW_MS,
        readMs: READ_MS,
        label: showLabel,
        text: turn.show,
        readingLabel: readLabel,
        readingText: reading,
      },
    );
    await p.waitForTimeout(SHOW_MS + QUIET_MS);
    await untilSaid(p, before.said.length + (reading === null ? 1 : 2));
    const phase = await p.evaluate(() => window.__phase);
    const awake = await untilState(p, "running");
    shown = await snap(p);
    const fromShow = shown.resumes.slice(before.resumes.length);
    const wake = fromShow[0];
    const saidOf = (label) => shown.said.find((s) => s.label === label);
    const tag = `${round}/${TURNS.length}`;
    // 전제(검토 rev-ipad-a M-1): 끊김 흉내가 실제로 소리 출력을 멈췄고, 보임의 resume 은 멈춘 소리 출력에서 불렸다. 이 전제가 서지 않으면
    // 아래 판정들은 '아무 일 없음'으로도 통과할 수 있다
    check(
      `전제: 끊김 흉내 뒤 소리 출력 suspended 이고 보임의 resume 이 그 상태에서 불림 ${tag}`,
      phase.os === "suspended" && wake?.before === "suspended",
      `끊김 흉내 뒤 ${phase.os} · resume 앞 ${wake?.before}`,
    );
    check(
      `숨김 → 보임 뒤 resume 한 번(누름 밖 · 보임 알림 처리 안) ${tag}`,
      fromShow.length === 1 &&
        wake.inStart === false &&
        wake.event === "visibilitychange" &&
        wake.active === false,
      `보임 뒤 resume ${fromShow.length} · ${JSON.stringify(fromShow)}`,
    );
    check(
      `보임 뒤 소리 출력 running ${tag}`,
      awake && shown.ctxState === "running" && wake?.ok === true,
      `state ${shown.ctxState} · resume 결과 ${wake?.ok} → ${wake?.after}`,
    );
    check(
      `보임 차례의 선생님 문장이 깨어남을 기다려 Web Audio 로${turn.requests === 0 ? "(받아 둔 글 · 합성 요청 0)" : ""} ${tag}`,
      played(saidOf(showLabel)) &&
        shown.requests ===
          before.requests + turn.requests + (reading === null ? 0 : 1),
      `${outcomeText(shown.said.slice(before.said.length))} · 합성 요청 ${shown.requests - before.requests}`,
    );
    if (reading !== null) {
      check(
        `읽는 중에 숨김(재생이 시작된 뒤 · 끝나기 전) ${tag}`,
        phase.startsAtHide === before.starts + 1 &&
          phase.saidAtHide === before.said.length,
        `숨길 때 재생 시작 ${phase.startsAtHide - before.starts} · 끝난 읽기 ${phase.saidAtHide - before.said.length}`,
      );
      check(
        `숨김이 읽던 문장을 거둠 ${tag}`,
        saidOf(readLabel)?.outcome.kind === "cancelled",
        `${JSON.stringify(saidOf(readLabel)?.outcome ?? null)}`,
      );
    }
    // 묶음 마 검토 M-3: resume 약속은 끝났는데 running 이 아닌 갈래가 실제로 나오는가(판정하지 않고 값만 남긴다)
    log(
      `${browserName} 숨김 ${tag}: 숨긴 뒤 ${phase.hidden} · 끊김 흉내 뒤 ${phase.os} · 보임 때 활성 ${phase.activeAtShow} · resume 끝 ${wake?.ok} 때 state ${wake?.after} · ${wake?.ms}ms${wake?.ok === true && wake.after !== "running" ? " · 약속 끝났는데 running 아님" : ""}`,
    );
  }
  check(
    "수업 동안 소리 출력 만들기 한 번 · suspend 0 · close 0",
    shown.made.length === 1 && shown.suspends === 0 && shown.closes === 0,
    `만듦 ${shown.made.length} · suspend ${shown.suspends} · close ${shown.closes} · 끊김 흉내 ${shown.osSuspends}`,
  );
  check(
    "기기 음성 0(speechSynthesis.speak · 문서의 기기 음성 셈)",
    shown.speaks === 0 && shown.deviceCalls === 0,
    `speak ${shown.speaks} · 기기 음성 셈 ${shown.deviceCalls}`,
  );
  // 범위 안 문서는 cancel 도 0(묶음 마 검토 I-1 — 그 고침이 들어오기 전에는 이 판정이 실패하고 부른 자리를 보인다)
  check(
    "speechSynthesis.cancel 0",
    shown.cancels.length === 0,
    `cancel ${shown.cancels.length}${shown.cancels.length > 0 ? ` · 자리 ${[...new Set(shown.cancels)].join(" | ")}` : ""}`,
  );
  check(
    "바꿈 없음(새로 불러오기 · 표지 0)",
    shown.switched.why === null &&
      shown.reloads.length === 0 &&
      shown.marks === 0,
    `바꿈 ${JSON.stringify(shown.switched)} · 새로 불러오기 ${shown.reloads.length} · 표지 ${shown.marks}`,
  );
  log(
    `${browserName} 값: 만듦 ${shown.made.length} · resume 전체 ${shown.resumes.length}(누름 ${clicked.resumes.length} · 보임 ${TURNS.length}번 뒤 ${shown.resumes.length - clicked.resumes.length}) · suspend ${shown.suspends} · close ${shown.closes} · 재생 시작 ${shown.starts} · speak ${shown.speaks} · cancel ${shown.cancels.length} · 누른 뒤 ${clicked.ctxState} · 보임 뒤 ${shown.ctxState} · 기록 ${shown.traceKinds.join(",")}`,
  );
  await browser.close();
}
