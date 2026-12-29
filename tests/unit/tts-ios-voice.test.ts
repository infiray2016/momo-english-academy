// iPad 회화 Google 음성의 순수 판정 · 표지 꼴 · 문서 메모리 표지(iPad AI 음성 켜기 plan 묶음 다 · 접점 표, spec 설계 1 · 3 · 7 · 9,
// 증명 표 AC-1 · AC-3 · AC-8 · AC-9). 범위 판정 표(다섯 조건 · 범위 설정 · 수업 표지), 못 들음 셈의 표본 차례, 바꿈의 때, 표지 꼴의
// 읽기 · 쓰기(깨진 글 · 다른 세션 id 는 없음), 문서 표지(가져오는 모듈 없음 · 기기 저장소 쓰지 않음)를 본다.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, expectTypeOf, it, vi } from "vitest";
import type { z } from "zod";
import { IosVoiceNoteSchema } from "@/core/conversation/client-listen";
import type { DiscardMode } from "@/core/speech/discard-settings";
import type { ListenOutcome } from "@/core/speech/listen";
import {
  IOS_AUDIO_STATES,
  IOS_SWITCH_WHYS,
  IOS_VOICE_PARAM,
  IOS_VOICE_STORE_KEY,
  type IosHeard,
  type IosSwitchWhy,
  type IosVoiceNote,
  iosHeardOf,
  iosKeepStep,
  iosListenStep,
  iosScopeSettingsOf,
  iosSwitchedHeardOf,
  iosSwitchedStep,
  iosSwitchWhen,
  iosUnheardOf,
  iosVoiceMarkOf,
  iosVoiceMarkText,
  iosVoiceParamOf,
  iosVoicePathOf,
  iosVoiceSearchOf,
  withIosUnheard,
} from "@/core/tts/ios-voice";
import type { TtsFallbackWhy } from "@/core/tts/path";
import type { TtsMode } from "@/core/tts/settings";
import { testSettingValues } from "../fixtures/settings";

const IPAD = { name: "iPad Safari 27.0" };
const IPHONE = { name: "iPhone Safari 27.0" };
const MAC = { name: "Mac Safari 19.0" };
const CHROME = { name: "Windows Chrome 140" };

describe("대신 음성 까닭 · 소리 출력 상태 목록(접점 표)", () => {
  it("IOS_SWITCH_WHYS 는 path.ts 의 대신 음성 까닭 일곱 + plain · mic · ctx 다", () => {
    expect([...IOS_SWITCH_WHYS]).toEqual([
      "length",
      "timeout",
      "error",
      "resting",
      "decode",
      "start",
      "locked",
      "plain",
      "mic",
      "ctx",
    ]);
    // 일곱 까닭은 path.ts 의 TtsFallbackWhy 에서 streak · ios_lesson 을 뺀 값과 같다(양방향 — 한쪽에만 이름이 늘거나 바뀌면 tsc 가 잡는다)
    expectTypeOf<
      Exclude<IosSwitchWhy, "plain" | "mic" | "ctx">
    >().toEqualTypeOf<Exclude<TtsFallbackWhy, "streak" | "ios_lesson">>();
  });

  it("AC-28s 대신 음성의 까닭 · iPad 바꿈의 까닭 · 읽기 사건 기록의 까닭에 이름 확인(name)이 없다(13절 C265)", () => {
    // 대신 음성의 까닭(감싸개 · 음성 접점 · 읽기 사건 기록 speak 의 why 가 같은 형)
    type FallbackHasName = "name" extends TtsFallbackWhy ? true : false;
    expectTypeOf<FallbackHasName>().toEqualTypeOf<false>();
    // iPad 바꿈의 까닭(표지 · 주소 검색 칸 · 진짜 듣기 요약의 tv sw)
    expect(IOS_SWITCH_WHYS).not.toContain("name");
    type SwitchHasName = "name" extends IosSwitchWhy ? true : false;
    expectTypeOf<SwitchHasName>().toEqualTypeOf<false>();
    // 서버가 받는 기록 꼴도 sw name 을 받지 않는다(옛 값은 꼴이 틀린 기록)
    expect(
      IosVoiceNoteSchema.safeParse({ p: "device", sw: "length" }).success,
    ).toBe(true);
    expect(
      IosVoiceNoteSchema.safeParse({ p: "device", sw: "name" }).success,
    ).toBe(false);
    // 옛 기기 저장소 표지(w name)는 표지가 없는 것과 같다
    expect(
      iosVoiceMarkOf(
        JSON.stringify({ s: "s-1", w: "name", at: "2026-12-14T03:04:05.678Z" }),
        "s-1",
      ),
    ).toBeNull();
  });

  it("IOS_AUDIO_STATES 는 running · suspended · interrupted · closed 다", () => {
    expect([...IOS_AUDIO_STATES]).toEqual([
      "running",
      "suspended",
      "interrupted",
      "closed",
    ]);
  });

  it("IosVoiceNote 는 기록 칸 꼴(IosVoiceNoteSchema)과 같은 칸이다 — 한쪽에만 칸이 늘면 tsc 가 잡는다", () => {
    expectTypeOf<IosVoiceNote>().toEqualTypeOf<
      z.infer<typeof IosVoiceNoteSchema>
    >();
  });
});

describe("범위 설정 iosScopeSettingsOf(설계 1 · 6 (나))", () => {
  const cases: [string, { name: string }, TtsMode, DiscardMode, boolean][] = [
    ["iPad · all · 버리는 듣기 ios", IPAD, "all", "ios", true],
    ["iPhone · all · 버리는 듣기 ios", IPHONE, "all", "ios", true],
    ["iPad · all · 버리는 듣기 all", IPAD, "all", "all", true],
    ["iPad · non_ios", IPAD, "non_ios", "ios", false],
    ["iPad · off", IPAD, "off", "ios", false],
    ["iPad · all · 버리는 듣기 끔", IPAD, "all", "off", false],
    ["Mac · all · 버리는 듣기 all", MAC, "all", "all", false],
    ["Chrome · all · 버리는 듣기 all", CHROME, "all", "all", false],
  ];
  for (const [label, verdict, ttsMode, discardMode, want] of cases)
    it(`${label} → ${want}`, () => {
      expect(iosScopeSettingsOf({ verdict, ttsMode, discardMode })).toBe(want);
    });
});

describe("수업 길 iosVoicePathOf(설계 1 다섯 조건 · 7-4 표지, AC-1)", () => {
  const inScope = {
    scopeSettings: true,
    ttsUsable: true,
    layerPlaced: true,
    deviceVoiceCalled: false,
    flag: null,
  } as const;

  it("다섯 조건을 모두 채우면 ai(범위 안)", () => {
    expect(iosVoicePathOf(inScope)).toBe("ai");
  });

  it("조건이 하나라도 빠지면 null(지금 iPad 동작) — 범위 설정이고 표지가 있으면 device(바뀐 수업)", () => {
    expect(iosVoicePathOf({ ...inScope, ttsUsable: false })).toBeNull();
    expect(iosVoicePathOf({ ...inScope, layerPlaced: false })).toBeNull();
    expect(iosVoicePathOf({ ...inScope, deviceVoiceCalled: true })).toBeNull();
    expect(iosVoicePathOf({ ...inScope, scopeSettings: false })).toBeNull();
    for (const flag of ["mic", "length", "ctx"] as const)
      expect(iosVoicePathOf({ ...inScope, flag })).toBe("device");
  });

  it("표지가 있는 바뀐 수업은 다른 조건과 상관없이 device, 범위 설정이 아니면 표지가 있어도 null", () => {
    const flagged = { ...inScope, flag: "plain" } as const;
    expect(iosVoicePathOf({ ...flagged, ttsUsable: false })).toBe("device");
    expect(iosVoicePathOf({ ...flagged, layerPlaced: false })).toBe("device");
    expect(iosVoicePathOf({ ...flagged, deviceVoiceCalled: true })).toBe(
      "device",
    );
    expect(iosVoicePathOf({ ...flagged, scopeSettings: false })).toBeNull();
  });

  it("범위 설정 판정과 이어 쓰면: non_ios · off · 버리는 듣기 끔 · 짧은 말 목록 빈(층 없음) iPad 는 null(AC-1 범위 밖 넷)", () => {
    const pathOf = (
      ttsMode: TtsMode,
      discardMode: DiscardMode,
      layerPlaced: boolean,
    ) =>
      iosVoicePathOf({
        ...inScope,
        scopeSettings: iosScopeSettingsOf({
          verdict: IPAD,
          ttsMode,
          discardMode,
        }),
        layerPlaced,
      });
    expect(pathOf("all", "ios", true)).toBe("ai");
    expect(pathOf("non_ios", "ios", true)).toBeNull();
    expect(pathOf("off", "ios", true)).toBeNull();
    expect(pathOf("all", "off", false)).toBeNull();
    expect(pathOf("all", "ios", false)).toBeNull();
  });
});

const said: ListenOutcome = {
  kind: "result",
  text: "apple",
  pieces: ["apple"],
  endedBy: "silence",
  restarts: 0,
  watchdogRestarts: 0,
};
const noResult: ListenOutcome = { kind: "no-result" };
const noSpeech: ListenOutcome = {
  kind: "error",
  code: "no-speech",
  group: "retry",
  partialText: "",
};
const nothing: IosHeard = { sound: false, text: false, button: false };
/** speech.deaf_button_min_ms · speech.deaf_skip_after(시험용 설정). */
const BUTTON_MIN = testSettingValues()["speech.deaf_button_min_ms"] as number;
const SKIP_AFTER = testSettingValues()["speech.deaf_skip_after"] as number;

describe("들음 판정 iosHeardOf(설계 3 규칙 3)", () => {
  it("결과 없음 · 모은 글 없는 말소리 없음 오류이고 소리 · 결과가 없으면 silent", () => {
    expect(iosHeardOf(noResult, nothing, BUTTON_MIN)).toBe("silent");
    expect(iosHeardOf(noSpeech, nothing, BUTTON_MIN)).toBe("silent");
  });

  it("speechstart(소리) · 결과가 하나라도 있으면 heard — 끝이 결과 없음 · 말소리 없음 · 단추여도", () => {
    expect(iosHeardOf(said, nothing, BUTTON_MIN)).toBe("heard");
    expect(iosHeardOf(noResult, { ...nothing, sound: true }, BUTTON_MIN)).toBe(
      "heard",
    );
    expect(iosHeardOf(noSpeech, { ...nothing, text: true }, BUTTON_MIN)).toBe(
      "heard",
    );
    expect(
      iosHeardOf(
        noResult,
        { sound: true, text: false, button: true },
        BUTTON_MIN,
      ),
    ).toBe("heard");
    expect(
      iosHeardOf({ ...noSpeech, partialText: "app" }, nothing, BUTTON_MIN),
    ).toBe("heard");
  });

  it("AC-31c 멈춤 · 끊김 · 오류도 모은 글이 있으면 heard(결과가 하나라도 있었음) — 단추로 끝냈어도", () => {
    const withText: ListenOutcome[] = [
      { kind: "stalled", partialText: "app" },
      { kind: "interrupted", reason: "hidden", partialText: "app" },
      { kind: "interrupted", reason: "leave", partialText: "app" },
      { kind: "interrupted", reason: "speak", partialText: "app" },
      {
        kind: "error",
        code: "audio-capture",
        group: "retry",
        partialText: "app",
      },
    ];
    for (const outcome of withText) {
      expect(
        iosHeardOf(outcome, nothing, BUTTON_MIN),
        JSON.stringify(outcome),
      ).toBe("heard");
      expect(
        iosHeardOf(outcome, { ...nothing, button: true }, BUTTON_MIN),
        JSON.stringify(outcome),
      ).toBe("heard");
    }
  });

  it("단추 끝 · 끊김 · 멈춤 · 마이크를 쓸 수 없음 · 그 밖 오류는 other(셈 그대로)", () => {
    const others: [ListenOutcome, IosHeard][] = [
      [noResult, { ...nothing, button: true }],
      [noSpeech, { ...nothing, button: true }],
      [{ kind: "interrupted", reason: "hidden", partialText: "" }, nothing],
      [{ kind: "interrupted", reason: "leave", partialText: "" }, nothing],
      [{ kind: "stalled", partialText: "" }, nothing],
      [
        {
          kind: "error",
          code: "not-allowed",
          group: "mic-unavailable",
          partialText: "",
        },
        nothing,
      ],
      [
        { kind: "error", code: "network", group: "network", partialText: "" },
        nothing,
      ],
      [
        {
          kind: "error",
          code: "audio-capture",
          group: "retry",
          partialText: "",
        },
        nothing,
      ],
    ];
    for (const [outcome, heard] of others)
      expect(
        iosHeardOf(outcome, heard, BUTTON_MIN),
        JSON.stringify(outcome),
      ).toBe("other");
  });
});

describe("단추로 끝낸 듣기(13절 C292 (1))", () => {
  const pressed = (openMs?: number): IosHeard => ({
    ...nothing,
    button: true,
    openMs,
  });

  it("audiostart 뒤 speech.deaf_button_min_ms 넘게 열려 있었고 소리 · 결과가 없으면 silent, 그보다 짧거나 같으면 other", () => {
    for (const outcome of [noResult, noSpeech]) {
      expect(iosHeardOf(outcome, pressed(BUTTON_MIN + 1), BUTTON_MIN)).toBe(
        "silent",
      );
      expect(iosHeardOf(outcome, pressed(BUTTON_MIN), BUTTON_MIN)).toBe(
        "other",
      );
      expect(iosHeardOf(outcome, pressed(200), BUTTON_MIN)).toBe("other");
    }
    // 문턱은 인자로 받는다(설정값)
    expect(iosHeardOf(noResult, pressed(200), 100)).toBe("silent");
  });

  it("audiostart 가 오지 않은 단추 끝은 길어도 other, 들은 것이 있으면 길어도 heard, 끊김 · 그 밖 오류는 길어도 other", () => {
    const long = pressed(BUTTON_MIN * 3);
    expect(iosHeardOf(noSpeech, pressed(undefined), BUTTON_MIN)).toBe("other");
    expect(iosHeardOf(noSpeech, { ...long, sound: true }, BUTTON_MIN)).toBe(
      "heard",
    );
    expect(iosHeardOf(said, long, BUTTON_MIN)).toBe("heard");
    expect(
      iosHeardOf(
        { kind: "interrupted", reason: "hidden", partialText: "" },
        long,
        BUTTON_MIN,
      ),
    ).toBe("other");
    expect(
      iosHeardOf(
        { kind: "error", code: "network", group: "network", partialText: "" },
        long,
        BUTTON_MIN,
      ),
    ).toBe("other");
  });

  it("바뀐 수업: 띠 감지가 끝낸 deaf 와 단추로 끝낸 긴 무음만 silent 이고, 저절로 끝난 말소리 없음 · 결과 없음과 짧은 누름은 other", () => {
    const deaf: ListenOutcome = { kind: "deaf", audiostartMs: 12, retries: 0 };
    const kindOf = (o: ListenOutcome, h: IosHeard) =>
      iosSwitchedHeardOf(o, h, BUTTON_MIN);
    expect(kindOf(deaf, nothing)).toBe("silent");
    expect(kindOf(noSpeech, pressed(BUTTON_MIN + 1))).toBe("silent");
    expect(kindOf(deaf, pressed(300))).toBe("other");
    expect(kindOf(noSpeech, nothing)).toBe("other");
    expect(kindOf(noResult, nothing)).toBe("other");
    expect(kindOf(said, nothing)).toBe("heard");
  });

  it("바뀐 수업의 셈: speech.deaf_skip_after 번째에 guide, 그 전은 회복이고 들은 듣기에서 0 이 된다", () => {
    const steps: ReturnType<typeof iosSwitchedStep>[] = [];
    let n = 0;
    for (let i = 0; i < SKIP_AFTER; i += 1) {
      const s = iosSwitchedStep(n, "silent", SKIP_AFTER);
      steps.push(s);
      n = s.n;
    }
    expect(steps.map((s) => s.guide)).toEqual([
      ...Array(SKIP_AFTER - 1).fill(false),
      true,
    ]);
    expect(steps.every((s) => s.deaf)).toBe(true);
    expect(iosSwitchedStep(2, "other", SKIP_AFTER)).toEqual({
      n: 2,
      deaf: false,
      guide: false,
    });
    expect(iosSwitchedStep(2, "heard", SKIP_AFTER).n).toBe(0);
  });

  it("못 들은 듣기 표지는 결과의 다른 칸을 바꾸지 않고, 표지가 없는 결과에서는 없음이다", () => {
    const marked = withIosUnheard(noSpeech, { n: 1 });
    expect(marked).toMatchObject(noSpeech);
    expect(iosUnheardOf(marked)).toEqual({ n: 1 });
    expect(iosUnheardOf(noSpeech)).toBeUndefined();
    expect(iosUnheardOf(said)).toBeUndefined();
  });
});

describe("못 들음 셈 iosListenStep(설계 3 표 · AC-3 표본 차례)", () => {
  const at = { deafAfter: 2, switchAfter: 3 };

  it("표본 차례: audiostart 12ms · speechstart 2,300ms 뒤 결과 → 0, 못 들은 진짜 첫째 그대로 · 둘째 deaf · 셋째 deaf + 바꿈", () => {
    let n = 0;
    const heardFirst = iosListenStep(
      n,
      iosHeardOf(said, { sound: true, text: true, button: false }, BUTTON_MIN),
      at,
    );
    expect(heardFirst).toEqual({ n: 0, deaf: false, switchNow: false });
    n = heardFirst.n;
    const first = iosListenStep(
      n,
      iosHeardOf(noSpeech, nothing, BUTTON_MIN),
      at,
    );
    expect(first).toEqual({ n: 1, deaf: false, switchNow: false });
    const second = iosListenStep(
      first.n,
      iosHeardOf(noResult, nothing, BUTTON_MIN),
      at,
    );
    expect(second).toEqual({ n: 2, deaf: true, switchNow: false });
    const third = iosListenStep(
      second.n,
      iosHeardOf(noSpeech, nothing, BUTTON_MIN),
      at,
    );
    expect(third).toEqual({ n: 3, deaf: true, switchNow: true });
  });

  it("들은 진짜에서 0 이 되고, 단추 끝 · 끊김 · 오류는 셈을 바꾸지 않는다", () => {
    const one = iosListenStep(0, "silent", at);
    expect(one.n).toBe(1);
    expect(iosListenStep(one.n, "other", at)).toEqual({
      n: 1,
      deaf: false,
      switchNow: false,
    });
    expect(iosListenStep(1, "other", at).n).toBe(1);
    const two = iosListenStep(1, "silent", at);
    expect(two).toEqual({ n: 2, deaf: true, switchNow: false });
    // 셈 2 에서 단추로 끝내도 deaf 가 아니고 셈은 2 그대로
    expect(iosListenStep(two.n, "other", at)).toEqual({
      n: 2,
      deaf: false,
      switchNow: false,
    });
    expect(iosListenStep(two.n, "heard", at)).toEqual({
      n: 0,
      deaf: false,
      switchNow: false,
    });
  });

  it("문턱은 인자로 받는다(설정값 — 코드에 박지 않음)", () => {
    const wide = { deafAfter: 3, switchAfter: 5 };
    const steps: ReturnType<typeof iosListenStep>[] = [];
    let n = 0;
    for (let i = 0; i < 5; i++) {
      const s = iosListenStep(n, "silent", wide);
      steps.push(s);
      n = s.n;
    }
    expect(steps.map((s) => [s.n, s.deaf, s.switchNow])).toEqual([
      [1, false, false],
      [2, false, false],
      [3, true, false],
      [4, true, false],
      [5, true, true],
    ]);
  });
});

describe("끝까지 AI 음성의 셈 iosKeepStep(13절 C363)", () => {
  const at = {
    deafAfter: 2,
    switchAfter: 3,
    opened: true,
    reloaded: false,
  };

  it("AC-31n 못 들은 듣기가 이어지면 셈만 → 회복 → 새로 불러오기이고, 새로 불러온 쪽에서는 셋째에 안내다", () => {
    expect(iosKeepStep(0, "silent", at)).toEqual({ n: 1 });
    expect(iosKeepStep(1, "silent", at)).toEqual({ n: 2, stage: "recover" });
    expect(iosKeepStep(2, "silent", at)).toEqual({ n: 3, stage: "switch" });
    expect(iosKeepStep(2, "silent", { ...at, reloaded: true })).toEqual({
      n: 3,
      stage: "guide",
    });
    // 안내 뒤에도 못 들은 듣기면 안내가 이어진다(새로 불러오지 않는다)
    expect(iosKeepStep(3, "silent", { ...at, reloaded: true })).toEqual({
      n: 4,
      stage: "guide",
    });
  });

  it("AC-31m 소리 출력이 깨지 않아 열지 못한 듣기는 함께 세고 press 다. 셋째는 새로 불러오기나 안내다", () => {
    const shut = { ...at, opened: false };
    expect(iosKeepStep(0, "silent", shut)).toEqual({ n: 1, stage: "press" });
    expect(iosKeepStep(1, "silent", shut)).toEqual({ n: 2, stage: "press" });
    expect(iosKeepStep(2, "silent", shut)).toEqual({ n: 3, stage: "switch" });
    expect(iosKeepStep(2, "silent", { ...shut, reloaded: true })).toEqual({
      n: 3,
      stage: "guide",
    });
  });

  it("들은 듣기에서 0 이 되고 그 밖은 그대로다", () => {
    expect(iosKeepStep(2, "heard", at)).toEqual({ n: 0 });
    expect(iosKeepStep(2, "other", at)).toEqual({ n: 2 });
  });
});

describe("바꿈의 때 iosSwitchWhen(설계 7-3 · 7-7, AC-8)", () => {
  it("마무리 카드 단계면 closing(새로 불러오지 않음), 서버 차례를 기다리면 after-end, 아니면 now", () => {
    expect(iosSwitchWhen({ closing: false, serverWaiting: false })).toBe("now");
    expect(iosSwitchWhen({ closing: false, serverWaiting: true })).toBe(
      "after-end",
    );
    expect(iosSwitchWhen({ closing: true, serverWaiting: false })).toBe(
      "closing",
    );
    expect(iosSwitchWhen({ closing: true, serverWaiting: true })).toBe(
      "closing",
    );
  });
});

describe("수업 표지 꼴(설계 7-4 · 접점 표 '표지 꼴', AC-8)", () => {
  const SESSION = "4f1c2a9e-1b2c-4d3e-8f90-123456789abc";

  it("검색 칸 이름은 voice, 기기 저장소 열쇠는 momo.talkvoice.v1", () => {
    expect(IOS_VOICE_PARAM).toBe("voice");
    expect(IOS_VOICE_STORE_KEY).toBe("momo.talkvoice.v1");
  });

  it("검색 칸 쓰기 · 읽기: 까닭 하나를 왕복하고, 모르는 값 · 없는 칸은 없음", () => {
    for (const why of IOS_SWITCH_WHYS) {
      const search = iosVoiceSearchOf(why);
      expect(search).toBe(`?voice=${why}`);
      expect(iosVoiceParamOf(search)).toBe(why);
    }
    expect(iosVoiceParamOf("voice=mic")).toBe("mic");
    expect(iosVoiceParamOf("?a=1&voice=ctx")).toBe("ctx");
    expect(iosVoiceParamOf("")).toBeNull();
    expect(iosVoiceParamOf("?voice=")).toBeNull();
    expect(iosVoiceParamOf("?voice=streak")).toBeNull();
    // 이름 확인은 13절 C265 로 걷었다: 옛 까닭 name 이 든 주소는 표지가 없는 것과 같다
    expect(iosVoiceParamOf("?voice=name")).toBeNull();
    expect(iosVoiceParamOf("?voice=MIC")).toBeNull();
    expect(iosVoiceParamOf("?voices=mic")).toBeNull();
  });

  it("기기 저장소 글 쓰기 · 읽기: 세션 id · 까닭 · 시각 세 칸만 왕복한다", () => {
    const mark = {
      s: SESSION,
      w: "length",
      at: "2026-12-14T03:04:05.678Z",
    } as const;
    const text = iosVoiceMarkText(mark);
    expect(JSON.parse(text)).toEqual(mark);
    expect(iosVoiceMarkOf(text, SESSION)).toEqual(mark);
    // 섞여 온 다른 칸은 쓰지 않는다(소리 · 글을 두지 않음)
    const leaky = { ...mark, text: "Nabi" } as unknown as typeof mark;
    expect(iosVoiceMarkText(leaky)).not.toContain("Nabi");
  });

  it("깨진 글 · 다른 세션 id · 모르는 까닭 · 칸이 빠지거나 더한 꼴 · 없음은 없음(null)", () => {
    const good = { s: SESSION, w: "mic", at: "2026-12-14T03:04:05.678Z" };
    expect(iosVoiceMarkOf(null, SESSION)).toBeNull();
    expect(iosVoiceMarkOf(undefined, SESSION)).toBeNull();
    expect(iosVoiceMarkOf("", SESSION)).toBeNull();
    expect(iosVoiceMarkOf("{not json", SESSION)).toBeNull();
    expect(iosVoiceMarkOf("null", SESSION)).toBeNull();
    expect(iosVoiceMarkOf("[1,2]", SESSION)).toBeNull();
    expect(iosVoiceMarkOf(JSON.stringify(good), "other-session")).toBeNull();
    expect(
      iosVoiceMarkOf(JSON.stringify({ ...good, w: "streak" }), SESSION),
    ).toBeNull();
    expect(
      iosVoiceMarkOf(JSON.stringify({ ...good, at: "어제" }), SESSION),
    ).toBeNull();
    expect(
      iosVoiceMarkOf(JSON.stringify({ s: SESSION, w: "mic" }), SESSION),
    ).toBeNull();
    expect(
      iosVoiceMarkOf(JSON.stringify({ ...good, text: "Nabi" }), SESSION),
    ).toBeNull();
    expect(iosVoiceMarkOf(JSON.stringify(good), SESSION)).toEqual(good);
  });
});

describe("문서 메모리 표지(lib/tts/doc-marks — 설계 6 (나), 접점 표 '문서 표지')", () => {
  const FILE = join(process.cwd(), "src/lib/tts/doc-marks.ts");

  it("새 문서에서는 표지가 없고, 세운 표지는 그 문서(모듈) 동안 남는다", async () => {
    vi.resetModules();
    const marks = await import("@/lib/tts/doc-marks");
    expect(marks.deviceVoiceCalled()).toBe(false);
    expect(marks.scopeTalkOpened()).toBe(false);
    expect(marks.scopeSettingsOf()).toBeUndefined();
    marks.markDeviceVoice();
    marks.markDeviceVoice();
    marks.markScopeTalk();
    marks.registerScopeSettings(true);
    expect(marks.deviceVoiceCalled()).toBe(true);
    expect(marks.scopeTalkOpened()).toBe(true);
    expect(marks.scopeSettingsOf()).toBe(true);
    marks.registerScopeSettings(false);
    expect(marks.scopeSettingsOf()).toBe(false);
    // 새로 불러오면(새 모듈) 표지가 모두 없어진다
    vi.resetModules();
    const fresh = await import("@/lib/tts/doc-marks");
    expect(fresh.deviceVoiceCalled()).toBe(false);
    expect(fresh.scopeTalkOpened()).toBe(false);
    expect(fresh.scopeSettingsOf()).toBeUndefined();
  });

  it("가져오는 모듈이 없고 기기 저장소 · 쿠키 · IndexedDB · Cache Storage 를 쓰지 않는다(정적 검사)", () => {
    const text = readFileSync(FILE, "utf8");
    expect(text).not.toMatch(/^\s*import\b/m);
    expect(text).not.toMatch(/\brequire\(/);
    expect(text).not.toMatch(/\bimport\(/);
    for (const word of [
      "localStorage",
      "sessionStorage",
      "document.cookie",
      "indexedDB",
      "caches",
    ])
      expect(text, word).not.toContain(word);
  });
});
