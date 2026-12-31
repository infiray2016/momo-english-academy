// 알림 내역 · 기기 칸 · 탭 이름 옆 수의 그림과 글(부모 화면 1차 묶음 사 — AC-5c 부모 몫 · AC-24d · AC-28j 부모 몫 · AC-P9). DB 몫은
// tests/integration/parent-alerts, 실제 화면은 tests/e2e/parent-alerts 다.
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { AlertsView } from "@/app/(parent)/parent/panels/alerts";
import { DevicesView } from "@/app/(parent)/parent/panels/devices";
import { AlertRow } from "@/app/(parent)/parent/records/alert-list";
import {
  MicCheckView,
  recheckMic,
} from "@/app/(parent)/parent/settings/mic-check";
import {
  loadMicCheck,
  MicRow,
  MicRowTrouble,
  scrollToDevices,
} from "@/app/(parent)/parent/settings/mic-row";
import { BadgeCount } from "@/app/(parent)/parent/tab-badge";
import {
  FIRST_RUN_TEXT,
  firstRunDiscardLineOf,
} from "@/app/(setup)/first-run/first-run-flow";
import {
  AI_ALERT_KINDS,
  dueCostAlerts,
  familyAlertKeyOf,
} from "@/core/ai/cost-alert";
import { plainWordsHits } from "@/core/parent/plain-words";
import {
  ALERT_TEXT,
  type AlertRecord,
  type AlertView,
  alertViewOf,
  DEVICE_TEXT,
  MIC_HELP,
  micDiscardLine,
  micStateLines,
  recheckFailedText,
} from "@/core/parent/text/alerts";
import { USAGE_AI_TEXT } from "@/core/parent/text/usage-ai";
import { rangeEndThresholdKey } from "@/core/profile/start";
import type { DeviceVerdict } from "@/core/speech/device";
import * as listen from "@/core/speech/listen";
import {
  MIC_CHECK_ENDED_CODE,
  MIC_CHECK_INTERRUPTED_PREFIX,
  MIC_CHECK_TIMEOUT_CODE,
} from "@/lib/speech/browser";
import type { SpeechPort } from "@/lib/speech/types";
import { DEVICE_ALERT_KINDS } from "@/server/alerts/device";
import type { DeviceStatus } from "@/server/parent/alerts";
import { TEST_SETTINGS } from "../fixtures/settings";

vi.mock("client-only", () => ({}));
vi.mock("next/navigation", () => ({
  unstable_rethrow: () => {},
  useRouter: () => ({ refresh: () => {} }),
}));
vi.mock("@/server/actions/parent-alerts", () => ({
  acknowledgeParentAlert: async () => ({ ok: false, reason: "unavailable" }),
}));
vi.mock("@/server/actions/parent-settings", () => ({
  changeParentAlertLimit: async () => ({ ok: false, reason: "unavailable" }),
}));
vi.mock("@/server/actions/first-run", () => ({ completeFirstRun: () => {} }));

const html = renderToStaticMarkup;
const TZ = TEST_SETTINGS["app.timezone"].value;
const SPEECH = listen.speechSettingsFrom(
  (key) => (TEST_SETTINGS as Record<string, { value: unknown }>)[key]?.value,
);
const AT = new Date("2026-12-22T14:02:00+09:00");

const record = (over: Partial<AlertRecord>): AlertRecord => ({
  id: "a1",
  kind: "mic_unavailable",
  thresholdKey: null,
  value: { code: "not-allowed", browser: "iPad Safari 26.1" },
  createdAt: AT,
  acknowledgedAt: null,
  ...over,
});
const view = (over: Partial<AlertRecord>) => alertViewOf(record(over), TZ);
const textOf = (v: AlertView) => [v.title, ...v.lines].join(" / ");

/** 앱의 '마이크를 쓸 수 없음' 갈래 코드(core/speech/listen 의 목록을 그대로 읽는다 — 내보내지 않는 상수라 소스에서 뽑는다). */
const MIC_UNAVAILABLE_CODES = (
  /const MIC_UNAVAILABLE_CODES[^[]*\[([^\]]*)\]/.exec(
    readFileSync("src/core/speech/listen.ts", "utf8"),
  )?.[1] ?? ""
)
  .split(",")
  .map((item) => item.trim())
  .filter((item) => item !== "")
  .map((item) =>
    item.startsWith('"')
      ? item.slice(1, -1)
      : String((listen as Record<string, unknown>)[item]),
  );

/** 종류마다 만드는 코드가 적는 꼴 그대로의 견본. */
const SAMPLES: { [kind: string]: Partial<AlertRecord>[] } = {
  cost: dueCostAlerts(
    {
      profileCallsToday: 160,
      householdCostTodayMicros: 2_100_000,
      householdCostMonthMicros: 24_000_000,
      learningDay: "2026-12-22",
      monthKey: "2026-12",
    },
    {
      dailyCallAlert: 150,
      dailyCostAlertUsd: 2,
      monthlyCostAlertUsd: 12,
      monthlyAlertMultiples: [1, 2, 4],
    },
  ).map(({ thresholdKey, value }) => ({ thresholdKey, value })),
  // 더 만들지 않는 알림(C343) — 지난 행의 꼴
  console_near_limit: [
    {
      thresholdKey: "ai.console_alert_ratio:2026-12",
      value: { threshold: 40_000_000, actual: 41_000_000 },
    },
  ],
  call_config_check: [
    {
      value: {
        purpose: "writing_feedback",
        model: "claude-opus-5-5",
        errorCode: "same_error:404",
      },
    },
  ],
  ai_rest: [{ value: { reason: "connection", until: null, clearedAt: null } }],
  talk_safety_cap: [{ value: { sessionId: "s1" } }],
  feedback_failed: [{ value: { sessionId: "s1", reason: "failures" } }],
  tts_rest: [{ value: { reason: "outage" } }],
  mic_unavailable: [{}],
  mic_stalled: [{ value: { code: "stalled", browser: "iPad Safari 26.1" } }],
  speech_silent: [{ value: { code: "no-speech", browser: "Windows Chrome" } }],
  seed_range_end_near: [
    {
      thresholdKey: rangeEndThresholdKey("reading", 6),
      value: { level: 5, through: 6 },
    },
  ],
  alphabet_sound: [{ thresholdKey: "writing", value: { area: "writing" } }],
  speaking_placement_listening: [
    { thresholdKey: "speaking", value: { area: "speaking" } },
  ],
};

describe("알림의 글", () => {
  it("만드는 코드의 종류마다 이름이 있고, 쓰지 않는 말과 단계를 바꾸라는 안내가 없다", () => {
    for (const kind of [...AI_ALERT_KINDS, ...DEVICE_ALERT_KINDS])
      expect(Object.keys(SAMPLES), kind).toContain(kind);
    for (const [kind, samples] of Object.entries(SAMPLES)) {
      expect(samples.length, kind).toBeGreaterThan(0);
      for (const sample of samples) {
        const text = textOf(view({ kind, ...sample }));
        expect(text, kind).not.toContain(ALERT_TEXT.other);
        expect(text, kind).not.toMatch(/undefined|null|NaN/);
        expect(text, kind).not.toMatch(/단계.*(바꾸|변경|올리|내리)/);
        expect(plainWordsHits(text), kind).toEqual([]);
      }
    }
  });

  it("비용 알림은 알림 때의 값과 기준을 적고, 수업을 계속할 수 있다고 알린다", () => {
    const texts = (SAMPLES.cost ?? []).map((s) =>
      textOf(view({ kind: "cost", ...s })),
    );
    expect(texts.map((t) => t.split(" / ").slice(0, 2))).toEqual([
      ["하루 AI 호출 160번", "알림 기준 150번"],
      ["하루 AI 비용 2.10달러", "알림 기준 2.00달러"],
      ["12월 AI 비용 24.00달러", "알림 기준 12.00달러"],
      ["12월 AI 비용 24.00달러", "알림 기준 24.00달러"],
    ]);
    for (const text of texts) expect(text).toContain(ALERT_TEXT.lessonsGoOn);
  });

  it("'AI 쉬는 중'은 까닭과 풀리는 시각을, 풀린 뒤에는 풀린 시각을 적는다(C46)", () => {
    const rest = (value: unknown) => textOf(view({ kind: "ai_rest", value }));
    const until = "2026-12-22T19:00:00.000Z";
    expect(rest({ reason: "daily_cap", until, clearedAt: null })).toBe(
      "AI 쉬는 중 · 하루 안전 상한 / 풀리는 시각 12월 23일 04:00",
    );
    expect(rest({ reason: "connection", until: null, clearedAt: null })).toBe(
      "AI 쉬는 중 · 연결 장애",
    );
    expect(rest({ reason: "daily_cap", until, clearedAt: until })).toBe(
      "AI 쉬는 중 · 하루 안전 상한 / 12월 23일 04:00에 풀렸습니다.",
    );
  });

  it("AC-5c 마이크 알림에는 브라우저 이름과 시각 · 까닭 · 해결 방법으로 가는 길이 있고, 멈춤 알림은 정본의 문장을 보인다", () => {
    const off = view({});
    expect(off).toMatchObject({
      title: "마이크 사용 불가",
      at: "12월 22일 14:02",
      link: "mic",
    });
    expect(off.lines).toEqual(["iPad Safari 26.1", "마이크 권한이 꺼져 있음"]);
    expect(view({ kind: "mic_stalled" }).lines).toContain(
      "앱을 닫았다 다시 열어 주세요",
    );
  });

  it("앱이 '마이크를 쓸 수 없음'으로 가르는 코드마다 알림과 기기 줄에 까닭이 있다", () => {
    expect(MIC_UNAVAILABLE_CODES).toContain(listen.DICTATION_DISABLED_CODE);
    for (const code of MIC_UNAVAILABLE_CODES) {
      expect(listen.classifyRecognitionError(code), code).toBe(
        "mic-unavailable",
      );
      const reason = view({ value: { code } }).lines;
      expect(reason, code).toHaveLength(1);
      expect(
        micStateLines({
          verdict: "ok",
          stored: { code, at: AT.toISOString() },
          timeZone: TZ,
        }).slice(1),
        code,
      ).toEqual(reason);
    }
    expect(view({ value: { code: "dictation-disabled" } }).lines).toEqual(
      view({ value: { code: "service-not-allowed" } }).lines,
    );
    // 첫 실행의 마이크 확인이 적는 코드
    for (const code of [MIC_CHECK_TIMEOUT_CODE, MIC_CHECK_ENDED_CODE])
      expect(view({ value: { code } }).lines).toEqual(["소리가 들어오지 않음"]);
  });

  it("마이크 알림 셋에는 해결 방법으로 가는 길이 있다", () => {
    for (const kind of DEVICE_ALERT_KINDS)
      expect(view({ kind }).link, kind).toBe("mic");
  });

  it("부모가 바로 아는 말로 적는다: 콘솔 한도 · 설정 확인 · 긴 회화 · 첨삭 실패", () => {
    const text = (kind: string) =>
      textOf(view({ kind, ...SAMPLES[kind]?.[0] }));
    expect(text("console_near_limit")).toBe(
      "12월 Claude 비용 41.00달러 / Anthropic 콘솔에 정해 둔 한 달 한도에 가까움 · 알림 기준 40.00달러 / 한도에 닿으면 회화와 첨삭이 멈춥니다.",
    );
    expect(text("call_config_check")).toBe(
      "첨삭 AI 설정 확인 필요 / 모델 claude-opus-5-5 · 오류 404",
    );
    expect(text("talk_safety_cap")).toBe(
      "긴 회화를 앱이 마무리함 / 대화가 너무 길어져 앱이 끝맺었습니다.",
    );
    expect(text("feedback_failed")).toBe(
      "글 하나를 첨삭하지 못함 / 그 수업을 다시 고르면 새로 쓸 수 있습니다.",
    );
  });

  it("모르는 종류와 꼴이 다른 값에도 오류가 없고 이름표만 보인다", () => {
    expect(view({ kind: "something_new", value: { a: 1 } })).toMatchObject({
      title: ALERT_TEXT.other,
      lines: [],
      link: null,
    });
    for (const kind of Object.keys(SAMPLES))
      for (const value of [null, undefined, "x", 3, [], { reason: "new" }]) {
        const text = textOf(view({ kind, thresholdKey: null, value }));
        expect(text, kind).not.toMatch(/undefined|null|NaN|Invalid/);
        expect(text.length, kind).toBeGreaterThan(0);
      }
    expect(() =>
      view({
        kind: "ai_rest",
        value: { reason: "daily_cap", until: "x", clearedAt: "y" },
      }),
    ).not.toThrow();
  });
});

describe("앞 버전이 남긴 비용 알림", () => {
  it("기준 값이 들지 않은 표식의 줄도 이름 · 달 · 기준이 그대로 보인다", () => {
    const shown = (thresholdKey: string, threshold: number) =>
      textOf(
        view({
          kind: "cost",
          thresholdKey,
          value: { threshold, actual: threshold },
        }),
      );
    expect(shown("ai.daily_call_alert", 150)).toContain("하루 AI 호출 150번");
    expect(shown("ai.monthly_cost_alert_usd:x2:2026-12", 50_000_000)).toContain(
      "12월 AI 비용 50.00달러",
    );
  });
});

describe("알림 내역 칸", () => {
  const list = (alerts: AlertView[]) =>
    html(createElement(AlertsView, { alerts }));

  it("확인하지 않은 줄에만 '확인'이 있고 단추 이름은 줄마다 다르다", () => {
    const out = list([
      view({ id: "a1" }),
      view({ id: "a2", kind: "speech_silent" }),
      view({ id: "a3", kind: "mic_stalled", acknowledgedAt: AT }),
    ]);
    expect(out.match(/data-alert-ack=""/g)).toHaveLength(2);
    expect(out).toContain('aria-label="12월 22일 14:02 마이크 사용 불가 확인"');
    expect(out).toContain("확인 전 2건");
    expect(out).toContain(ALERT_TEXT.acknowledged);
    // 폭 390 에서 단추가 밀리지 않게 표가 아니라 목록이다
    expect(out).not.toContain("<table");
  });

  it("'해결 방법'은 설정 탭의 기기 칸으로 간다", () => {
    expect(list([view({})])).toContain('href="/parent/settings#devices"');
  });

  it("확인을 저장하지 못하면 누른 줄에 알리고, 그 줄의 단추가 그 글을 가리킨다", () => {
    const row = (failed: string | null) =>
      html(
        createElement(AlertRow, {
          alert: view({ id: "a7" }),
          failed,
          pending: false,
          onAcknowledge: () => {},
        }),
      );
    expect(row(ALERT_TEXT.failed)).toContain(ALERT_TEXT.failed);
    expect(row(ALERT_TEXT.failed)).toMatch(
      /<button[^>]*aria-describedby="alert-failed-a7"/,
    );
    expect(row(ALERT_TEXT.failed)).toContain('id="alert-failed-a7"');
    expect(row(null)).not.toContain(ALERT_TEXT.failed);
    expect(row(null)).not.toContain("aria-describedby");
  });

  it("알림이 없으면 '알림 없음'이고, 모두 확인했으면 수를 적지 않는다", () => {
    expect(list([])).toContain(ALERT_TEXT.none);
    expect(list([view({ acknowledgedAt: AT })])).not.toContain("확인 전");
  });

  it("AC-P9 탭 이름 옆 수는 0 이면 없고, 읽어 주는 말이 붙는다", () => {
    expect(html(createElement(BadgeCount, { count: 0 }))).toBe("");
    const out = html(createElement(BadgeCount, { count: 3 }));
    expect(out).toContain(">3<");
    expect(out).toContain("확인하지 않은 알림 3건");
  });
});

const verdict = (over: Partial<DeviceVerdict> = {}): DeviceVerdict => ({
  verdict: "ok",
  listed: true,
  synthesis: true,
  name: "iPad Safari 26.1",
  ...over,
});

describe("기기 칸의 마이크", () => {
  const mic = (over: Partial<Parameters<typeof MicCheckView>[0]> = {}) =>
    html(
      createElement(MicCheckView, {
        device: {
          name: "iPad Safari 26.1",
          lines: ["사용 불가 기록 없음"],
          usable: true,
        },
        lastAlert: null,
        checking: false,
        result: null,
        ready: true,
        onCheck: () => {},
        ...over,
      }),
    );

  it("AC-5c 막힌 기기에는 까닭과 '마이크 다시 확인', 펼친 해결 방법이 있다", () => {
    const lines = micStateLines({
      verdict: "ok",
      stored: { code: "not-allowed", at: AT.toISOString() },
      timeZone: TZ,
    });
    expect(lines).toEqual([
      "사용 불가 · 12월 22일 14:02",
      "마이크 권한이 꺼져 있음",
    ]);
    const out = mic({
      device: { name: "iPad Safari 26.1", lines, usable: false },
      lastAlert: view({}),
    });
    expect(out).toMatch(/<details[^>]* open=""/);
    expect(out).toContain(`>${DEVICE_TEXT.recheck}<`);
    for (const { name, paths } of MIC_HELP)
      for (const word of [name, ...paths.flat()]) expect(out).toContain(word);
    expect(out).toContain("마이크 사용 불가");
  });

  it("AC-5c 음성 인식이 없는 브라우저에는 쓸 수 있는 브라우저를 알리고, 단추는 그대로 있다", () => {
    for (const kind of ["no-api", "insecure"] as const)
      expect(
        micStateLines({ verdict: kind, stored: null, timeZone: TZ })[0],
      ).toBe(DEVICE_TEXT.unsupported);
    // 저장된 시각이 깨져 있어도 줄이 있다
    expect(
      micStateLines({
        verdict: "ok",
        stored: { code: "x", at: "broken" },
        timeZone: TZ,
      }),
    ).toEqual([DEVICE_TEXT.blocked]);
  });

  it("막힌 기록이 없다는 것을 '정상'으로 적지 않고, 확인한 뒤에만 확인됨을 적는다", () => {
    const idle = micStateLines({ verdict: "ok", stored: null, timeZone: TZ });
    expect(idle).toEqual([DEVICE_TEXT.noTrouble]);
    expect(idle.join()).not.toContain(DEVICE_TEXT.ok);
    expect(mic({ result: { ok: true } })).toContain(DEVICE_TEXT.recheckOk);
    expect(mic({ result: { ok: false, code: null } })).toContain(
      DEVICE_TEXT.recheckFailed,
    );
    expect(mic()).not.toContain(DEVICE_TEXT.recheckOk);
    expect(mic({ checking: true })).toContain(DEVICE_TEXT.speakNow);
  });

  it("AC-5c 다시 확인은 되면 저장된 '쓸 수 없음'을 지우고, 안 되거나 지원하지 않는 브라우저면 실패다. 마이크를 쓸 수 없는 까닭이면 그 까닭을 남긴다", async () => {
    const run = async (
      ok: boolean,
      usable: boolean,
      code = "not-allowed",
    ): Promise<unknown[]> => {
      const calls: string[] = [];
      const speech = {
        unlockFromGesture: () => calls.push("unlock"),
        checkMicrophone: async () => {
          calls.push("check");
          return ok
            ? { ok: true }
            : {
                ok: false,
                code,
                group: listen.classifyRecognitionError(code),
              };
        },
      } as unknown as SpeechPort;
      const result = recheckMic({
        speech,
        clear: () => calls.push("clear"),
        mark: (reason) => calls.push(`mark ${reason}`),
        usable: () => usable,
      });
      // 누름 처리 안에서(기다리기 전에) 확인을 시작한다
      expect(calls).toEqual(["unlock", "check"]);
      return [await result, ...calls.slice(2)];
    };
    expect(await run(true, true)).toEqual([{ ok: true }, "clear"]);
    expect(await run(true, false)).toEqual([
      { ok: false, code: null },
      "clear",
    ]);
    for (const code of MIC_UNAVAILABLE_CODES)
      expect(await run(false, true, code)).toEqual([
        { ok: false, code },
        `mark ${code}`,
      ]);
    for (const code of ["audio-capture", MIC_CHECK_TIMEOUT_CODE, "aborted"])
      expect(await run(false, true, code)).toEqual([{ ok: false, code }]);
  });

  it("다시 확인이 안 된 까닭마다 할 일을 알리고, 해결 방법을 편다. 끊긴 확인은 실패로 보지 않는다", () => {
    const texts: [string, string][] = [
      [
        "not-allowed",
        "마이크 권한이 꺼져 있음 · 해결 방법대로 켠 뒤 다시 확인",
      ],
      ["audio-capture", "마이크를 찾지 못함 · 연결을 확인"],
      ...[
        MIC_CHECK_TIMEOUT_CODE,
        MIC_CHECK_ENDED_CODE,
        listen.NO_SPEECH_CODE,
      ].map((code): [string, string] => [
        code,
        "소리가 들어오지 않음 · 단추를 누르고 한마디 말하기",
      ]),
      ["aborted", DEVICE_TEXT.recheckFailed],
    ];
    for (const [code, text] of texts) {
      expect(recheckFailedText(code)).toBe(text);
      const out = mic({ result: { ok: false, code } });
      expect(out, code).toContain(text);
      expect(out, code).toMatch(/<details[^>]* open=""/);
    }
    const cut = mic({
      result: { ok: false, code: `${MIC_CHECK_INTERRUPTED_PREFIX}hidden` },
    });
    expect(cut).toContain("확인이 끊김 · 다시 누르기");
    expect(cut).not.toMatch(/<details[^>]* open=""/);
    expect(cut).not.toContain('data-status-tone="error"');
    expect(mic()).not.toMatch(/<details[^>]* open=""/);
  });

  it("AC-24d 부모 줄은 첫 실행의 글과 같고, 데스크톱 판정과 off 에는 없다", () => {
    for (const mode of ["ios", "all", "off"] as const)
      for (const name of [
        "iPad Safari 26.1",
        "iPhone Safari 18.0",
        "Windows Chrome 130",
        "macOS Safari 26.1",
      ])
        expect(micDiscardLine(mode, verdict({ name })), `${mode} ${name}`).toBe(
          firstRunDiscardLineOf(mode, verdict({ name })),
        );
    expect(micDiscardLine("ios", verdict())).toContain("아이패드에서는");
    const line = micDiscardLine("ios", verdict());
    expect(
      mic({
        device: { name: "iPad", lines: [], usable: true, discardLine: line },
      }),
    ).toContain(`data-mic-discard="">${line}<`);
    expect(mic()).not.toContain("data-mic-discard");
  });

  it("iPad 의 설정 길은 첫 실행의 것과 같다", () => {
    const paths = MIC_HELP.flatMap((group) => group.paths);
    expect(paths).toContainEqual(FIRST_RUN_TEXT.ipadDictationPath);
    expect(paths).toContainEqual(FIRST_RUN_TEXT.ipadSiriPath);
    const screenTime = paths.find((steps) => steps[1] === "스크린 타임");
    expect(screenTime?.at(-1)).toBe("허용");
    expect(FIRST_RUN_TEXT.ipadScreenTime).toContain(
      `${screenTime?.slice(0, -1).join(" → ")}를 허용해 주세요`,
    );
  });

  it("마이크 행을 불러오는 동안의 자리가 있고, 못 불러오면 그 자리에만 알리고 다시 누를 때마다 새로 불러온다", async () => {
    const loading = html(
      createElement(MicRow, {
        speechSettings: SPEECH,
        discardMode: "ios",
        timeZone: TZ,
        lastAlert: null,
      }),
    );
    expect(loading).toContain(DEVICE_TEXT.loading);
    const failed = html(createElement(MicRowTrouble, { onRetry: () => {} }));
    expect(failed).toContain(DEVICE_TEXT.loadFailed);
    expect(failed).toContain(`>${DEVICE_TEXT.reload}<`);
    const load = vi
      .fn<() => Promise<{ MicCheck: () => null }>>()
      .mockRejectedValueOnce(new Error("ChunkLoadError"))
      .mockResolvedValueOnce({ MicCheck: () => null });
    expect(await loadMicCheck(load)).toBeNull();
    expect(await loadMicCheck(load)).toBeTypeOf("function");
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("주소가 기기 칸을 가리킬 때만 그 칸으로 내린다", () => {
    const scrolled: string[] = [];
    const doc = {
      getElementById: (id: string) =>
        ({ scrollIntoView: () => scrolled.push(id) }) as unknown as HTMLElement,
    };
    for (const hash of ["", "#other"]) scrollToDevices(hash, doc);
    expect(scrolled).toEqual([]);
    scrollToDevices("#devices", doc);
    expect(scrolled).toEqual(["devices"]);
  });
});

describe("기기 칸의 AI 와 선생님 목소리", () => {
  const devices = (over: Partial<DeviceStatus> = {}) =>
    html(
      createElement(DevicesView, {
        status: {
          timeZone: TZ,
          speech: SPEECH,
          discardMode: "ios",
          lastMicAlert: null,
          ai: null,
          aiAnsweredAt: null,
          voice: { state: "ok" },
          ...over,
        },
        limits: { monthlyCost: 25, dailyCalls: 150 },
      }),
    );
  const partOf = (out: string, name: string) =>
    out.slice(out.indexOf(`data-device="${name}"`)).split("</section>")[0];

  it("알림의 '해결 방법'이 가리키는 자리가 있다", () => {
    expect(devices()).toContain('id="devices"');
  });

  it("비용 알림 기준과 일일 호출 알림이 지금 값과 '변경' 단추로 보이고, 수업을 멈추지 않는다고 적는다", () => {
    const out = devices();
    expect(partOf(out, "monthlyCost")).toContain(">월 25달러<");
    expect(partOf(out, "monthlyCost")).toContain(
      'aria-label="비용 알림 기준 변경"',
    );
    expect(partOf(out, "dailyCalls")).toContain(">150회<");
    expect(partOf(out, "dailyCalls")).toContain(
      'aria-label="일일 호출 알림 변경"',
    );
    expect(out).toContain("수업은 멈추지 않습니다.");
    expect(out).not.toContain("<input");
  });

  it("쉬지 않으면 '정상'이고, AI 음성을 쓰지 않으면 기기 음성이라고 적는다", () => {
    const out = devices();
    expect(partOf(out, "ai")).toContain(`>${DEVICE_TEXT.ok}<`);
    // AI 가 답한 적이 있으면 마지막으로 답한 시각을 붙인다
    expect(partOf(devices({ aiAnsweredAt: AT }), "ai")).toContain(
      ">정상 · 12월 22일 14:02 확인<",
    );
    expect(partOf(out, "voice")).toContain(DEVICE_TEXT.ok);
    expect(partOf(devices({ voice: { state: "off" } }), "voice")).toContain(
      DEVICE_TEXT.deviceVoice,
    );
  });

  it("AI 가 쉬면 까닭 · 풀리는 시각 · 다음 확인 시각이 있고 버튼은 없다(T1)", () => {
    const part = partOf(
      devices({
        ai: {
          reason: "console_limit",
          resumesAt: new Date("2027-01-01T09:00:00+09:00"),
          nextCheckAt: AT,
          probeIntervalMinutes: 60,
        },
      }),
      "ai",
    );
    for (const text of ["콘솔 한도", "1월 1일 09:00", "12월 22일 14:02"])
      expect(part).toContain(text);
    expect(part).toContain('href="/parent/usage"');
    expect(part).toContain(USAGE_AI_TEXT.title);
    expect(part).not.toContain("<button");
  });

  it("AC-28j 선생님 목소리가 쉬면 까닭과 다음 확인 시각이 있고 버튼은 없다", () => {
    const rest = (over: object) =>
      partOf(
        devices({
          voice: {
            state: "rest",
            reason: "outage",
            resumesAt: null,
            nextCheckAt: AT,
            ...over,
          },
        }),
        "voice",
      );
    const outage = rest({});
    for (const text of [
      DEVICE_TEXT.voiceRest,
      "연결 장애",
      "다음 확인 시각",
      "12월 22일 14:02",
    ])
      expect(outage).toContain(text);
    expect(outage).not.toContain("<button");
    expect(outage).not.toContain("풀리는 시각");
    // 계정 문제일 때만 어디서 고치는지 적는다
    expect(outage).not.toContain(DEVICE_TEXT.voiceAccount);
    expect(rest({ reason: "account" })).toContain(DEVICE_TEXT.voiceAccount);
    const cap = rest({
      reason: "safety_chars",
      resumesAt: AT,
      nextCheckAt: null,
    });
    expect(cap).toContain("하루 글자 수 안전 상한");
    expect(cap).toContain("풀리는 시각");
    expect(cap).not.toContain("다음 확인 시각");
  });
});

describe("다른 집의 알림(C366)", () => {
  const FAMILY = "11111111-1111-4111-8111-111111111111";
  const record: AlertRecord = {
    id: "alert-1",
    kind: "cost",
    createdAt: new Date("2026-12-28T14:02:00+09:00"),
    acknowledgedAt: null,
    thresholdKey: "ai.daily_cost_alert_usd",
    value: { threshold: 1_500_000, actual: 2_000_000 },
  };
  const other = {
    ...record,
    thresholdKey: familyAlertKeyOf(FAMILY, "ai.daily_cost_alert_usd"),
  };

  it("별명을 제목 앞에 붙이고, 우리 집만 보이는 AI 사용량으로는 잇지 않는다", () => {
    const ours = alertViewOf(record, "Asia/Seoul");
    const view = alertViewOf(
      other,
      "Asia/Seoul",
      new Map([[FAMILY, "시험용 별명"]]),
    );
    expect(ours.link).toBe("usage");
    expect(view).toEqual({
      ...ours,
      title: `시험용 별명 · ${ours.title}`,
      link: null,
    });
  });

  it("집을 지웠으면 '지운 집'으로 보인다", () => {
    expect(alertViewOf(other, "Asia/Seoul").title).toBe(
      `지운 집 · ${alertViewOf(record, "Asia/Seoul").title}`,
    );
  });
});
