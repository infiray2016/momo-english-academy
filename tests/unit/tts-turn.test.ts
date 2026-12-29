// 회화 화면의 AI 음성 판정(읽어 주기 AI 음성 묶음 마 — core/conversation/tts-turn.ts)과 세션 쪽 AI 음성 자료(server/tts/config.ts 의 순수 몫).
// 글의 갈래 · '호칭 든 글' 표지 · 미리 받기 차례 · 필수 목록 · 첫 소리 기다림 · 맞장구 끼우기 · 가져오는 중 누름 기록, 그리고 tts.mode off 의
// null · 세션 쪽 자료에 이름 확인 재료가 없음(13절 C265).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  TTS_CUT_START,
  type TtsCutState,
  ttsCutInAllowedOf,
  ttsCutStepOf,
  ttsFetchPressHitchOf,
  ttsItemMarkOf,
  ttsKindOfWhat,
  ttsMarkOf,
  ttsPrefetchIndicesOf,
  ttsRequiredListOf,
  ttsSoundWaitOnFirstLine,
  ttsThinkingOf,
  ttsWaitCutInOf,
} from "@/core/conversation/tts-turn";
import type { LessonVoice } from "@/core/tts/choice";
import { TTS_SETTING_KEYS } from "@/core/tts/settings";
import { ttsLineFor } from "@/lib/tts/gate";
import { talkTtsViewOf } from "@/server/tts/config";
import { teacherRoster } from "../fixtures/seed/builders";
import { testSettingValues } from "../fixtures/settings";

describe("글의 갈래와 표지(plan 정한 것 14 · 어긋남 12)", () => {
  it("AC-28k 붙인 카드 줄 · 맞장구 · 짧은 준비 · 바닥선 · 짧은 말은 고정 글, 선생님 문장 · 소리 줄 · 정리 줄은 그때 만든 글", () => {
    for (const w of ["card", "wait", "prep", "floor", "short"] as const)
      expect(ttsKindOfWhat(w)).toBe("fixed");
    for (const w of ["tori", "sound", "wrap"] as const)
      expect(ttsKindOfWhat(w)).toBe("made");
  });

  it("AC-28k 채우기 전 글에 {NAME} 이 있으면 '호칭 든 글'이다", () => {
    expect(ttsMarkOf({ rawText: "Hi {NAME}!", kind: "fixed" })).toEqual({
      kind: "fixed",
      named: true,
    });
    expect(ttsMarkOf({ rawText: "Hi Sky!", kind: "fixed" })).toEqual({
      kind: "fixed",
      named: false,
    });
  });

  it("AC-28s 알려 준 표현(ko 표지)은 그때 만든 글이고, 이름 확인에만 쓰던 koHelp 표지는 싣지 않는다(13절 C265)", () => {
    expect(
      ttsItemMarkOf({ text: "I like it.", w: "tori", ko: "taught" }),
    ).toEqual({ kind: "made", named: false });
    expect(ttsItemMarkOf({ text: "Good job, {NAME}.", w: "card" })).toEqual({
      kind: "fixed",
      named: true,
    });
  });

  it("AC-28a '인사 듣기'는 후보의 선생님 키를 싣는다", () => {
    expect(
      ttsMarkOf({ rawText: "Hello!", kind: "fixed", teacher: "rio" }),
    ).toEqual({ kind: "fixed", named: false, teacher: "rio" });
  });
});

describe("미리 받기 차례 · 필수 목록(spec 설계 1)", () => {
  it("AC-28f 그때 만든 글은 넣는 순간 모두, 고정 글은 tts.prefetch_lines 줄 앞까지만", () => {
    const waiting = [
      { kind: "fixed" as const },
      { kind: "made" as const },
      { kind: "fixed" as const },
      { kind: "fixed" as const },
      { kind: "made" as const },
    ];
    expect(ttsPrefetchIndicesOf(waiting, 2)).toEqual([0, 1, 4]);
    expect(ttsPrefetchIndicesOf(waiting, 0)).toEqual([1, 4]);
  });

  it("AC-28f 필수 목록은 지금 말풍선 → 맞장구 → 짧은 준비 → 짧은 말 차례이고 같은 글은 한 번", () => {
    const list = ttsRequiredListOf({
      current: [
        { text: "Hi {NAME}!", w: "tori" },
        { text: "What do you like?", w: "card" },
      ],
      waitLines: ["Hmm, let me think.", "Okay!"],
      prepSays: ["An apple."],
      shortLines: ["Say it again, please.", "Okay!"],
    });
    expect(list.map((l) => l.text)).toEqual([
      "Hi {NAME}!",
      "What do you like?",
      "Hmm, let me think.",
      "Okay!",
      "An apple.",
      "Say it again, please.",
    ]);
    expect(list[0]?.mark).toEqual({ kind: "made", named: true });
    expect(list[2]?.mark).toEqual({ kind: "fixed", named: false });
  });
});

describe("'생각' · 점 셋 · 맞장구(spec 설계 2)", () => {
  it("AC-28e 켠 기기는 첫 글이 와도 보낸 때부터의 첫 소리 기다림이 이어지고, 끔이면 글에서 풀린다", () => {
    expect(ttsSoundWaitOnFirstLine({ ttsOn: true, sentAt: 1200 })).toBe(1200);
    expect(ttsSoundWaitOnFirstLine({ ttsOn: false, sentAt: 1200 })).toBeNull();
  });

  it("AC-28e '생각'은 세 기다림 가운데 하나라도 켜져 있으면 켠다", () => {
    const none = {
      waitingSince: null,
      koWaitingSince: null,
      soundWaitSince: null,
    };
    expect(ttsThinkingOf(none)).toBe(false);
    expect(ttsThinkingOf({ ...none, soundWaitSince: 5 })).toBe(true);
    expect(ttsThinkingOf({ ...none, waitingSince: 5 })).toBe(true);
    expect(ttsThinkingOf({ ...none, koWaitingSince: 5 })).toBe(true);
  });

  it("AC-28e 맞장구는 첫 소리가 아직이고 줄 머리가 소리를 기다릴 때만 앞에 끼운다(반대 사례: 소리 시작 뒤 · 가져오는 중 아님)", () => {
    expect(ttsWaitCutInOf({ soundWaiting: true, fetching: true })).toBe(true);
    expect(ttsWaitCutInOf({ soundWaiting: false, fetching: true })).toBe(false);
    expect(ttsWaitCutInOf({ soundWaiting: true, fetching: false })).toBe(false);
  });
});

describe("가져오는 중 누름(plan 정한 것 11)", () => {
  const fetching = { kind: "cancelled", fetching: true as const };

  it("AC-28e 첫 소리 전 · 소리 줄이 있는 차례의 가져오는 중 끊김은 소리 줄의 들려주지 못함으로 적는다", () => {
    expect(
      ttsFetchPressHitchOf({
        outcome: fetching,
        pressed: true,
        soundStarted: false,
        turnHasSound: true,
      }),
    ).toEqual({ w: "sound", h: "not_played" });
  });

  it("AC-28n 소리가 한 번 난 뒤 · 소리 줄 없는 차례 · 보통 끊김(감싸개 없음)은 적지 않는다(지금 그대로)", () => {
    expect(
      ttsFetchPressHitchOf({
        outcome: fetching,
        pressed: true,
        soundStarted: true,
        turnHasSound: true,
      }),
    ).toBeUndefined();
    expect(
      ttsFetchPressHitchOf({
        outcome: fetching,
        pressed: true,
        soundStarted: false,
        turnHasSound: false,
      }),
    ).toBeUndefined();
    expect(
      ttsFetchPressHitchOf({
        outcome: { kind: "cancelled" },
        pressed: true,
        soundStarted: false,
        turnHasSound: true,
      }),
    ).toBeUndefined();
  });
});

describe("세션 쪽 AI 음성 자료(server/tts/config 순수 몫, 접점 사)", () => {
  const base = testSettingValues();
  const read =
    (over: Record<string, unknown> = {}) =>
    (key: string) =>
      key in over ? over[key] : base[key];
  const voices = {
    chirp3_hd: { en: "en-US-Chirp3-HD-Sulafat", ko: "ko-KR-Chirp3-HD-Sulafat" },
  };
  const roster = [
    { key: "mina", nameEn: "Mina", voice: { ai: voices } },
    { key: "rio", nameEn: "Rio", voice: { ai: voices } },
  ];

  it("AC-28n tts.mode off 이면 자료가 없다(null — 회화 틀이 고치기 전과 같다)", () => {
    expect(
      talkTtsViewOf({
        read: read({ "tts.mode": "off" }),
        roster,
        resting: false,
      }),
    ).toBeNull();
  });

  it("AC-28n 키 하나가 없으면 던진다(조용한 기본값 없음)", () => {
    const missing = TTS_SETTING_KEYS[3] as string;
    expect(() =>
      talkTtsViewOf({
        read: read({ "tts.mode": "non_ios", [missing]: undefined }),
        roster,
        resting: false,
      }),
    ).toThrow(/음성 설정/);
  });

  it("AC-28b non_ios 이고 명단의 모든 선생님에 영어 목소리가 있으면 켬, 하나라도 없으면 끔", () => {
    const on = talkTtsViewOf({
      read: read({ "tts.mode": "non_ios" }),
      roster,
      resting: false,
    });
    expect(on?.on).toBe(true);
    expect(on?.settings.mode).toBe("non_ios");
    const off = talkTtsViewOf({
      read: read({ "tts.mode": "non_ios" }),
      roster: [
        roster[0] as (typeof roster)[number],
        { key: "rio", voice: { ai: {} } },
      ],
      resting: true,
    });
    expect(off?.on).toBe(false);
    expect(off?.resting).toBe(true);
  });

  it("AC-28s 세션 쪽 화면 자료에 이름 확인 재료(아는 낱말 글 · 면제 이름)가 실리지 않는다(13절 C265)", () => {
    for (const mode of ["non_ios", "all"] as const) {
      const view = talkTtsViewOf({
        read: read({ "tts.mode": mode }),
        roster,
        resting: false,
      });
      expect(Object.keys(view ?? {}).sort()).toEqual([
        "on",
        "resting",
        "settings",
      ]);
      // 명단의 선생님 영어 이름 · 글의 등장인물 이름 · 낱말 목록이 자료 어디에도 없다
      const text = JSON.stringify(view);
      for (const word of ["Mina", "Rio", "Tori", "knownWords", "exempt"])
        expect(text).not.toContain(word);
    }
  });
});

describe("수업에 적힌 목소리와 말 빠르기(13절 C362)", () => {
  const values = testSettingValues();
  const viewOf = (voice?: LessonVoice | null) =>
    talkTtsViewOf({
      read: (key) => (key === "tts.mode" ? "all" : values[key]),
      roster: teacherRoster().teachers,
      resting: false,
      voice,
    });
  it("고른 목소리와 배수를 곱한 빠르기를 준다", () => {
    const view = viewOf({ voices: { leo: "fenrir" }, speed: "slow" });
    expect(view?.voices).toEqual({ leo: "fenrir" });
    expect(view?.settings).toEqual({
      ...viewOf()?.settings,
      rateFactor: 0.85,
      rateFactorKo: 0.85,
    });
  });
  it("고르지 않은 수업의 자료는 목소리를 고르는 칸이 생기기 전과 같다", () => {
    const before = viewOf();
    expect(viewOf(null)).toEqual(before);
    expect(viewOf({ voices: {}, speed: "normal" })).toEqual(before);
    expect(before).not.toHaveProperty("voices");
  });
});

describe("그때 만든 한국어 글은 합성에 보내지 않는다(13절 C255 보완 2 — 켜는 판 1 의 회화 화면 쓰임은 선생님 영어 하나)", () => {
  const context = {
    teacherKey: "mina",
    settings: { rateFactor: 1 },
    speech: { lang: "en-US" },
  };

  it("AC-28s 한국어 언어의 읽기는 표지가 있어도 합성 줄이 되지 않는다(지금 길 그대로)", () => {
    expect(
      ttsLineFor(
        "지민이랑 노는구나!",
        { lang: "ko-KR", rate: 1, tts: { kind: "made", named: false } },
        context,
      ),
    ).toBeUndefined();
    // 영어 읽기는 줄이 된다(같은 맥락에서 견줌)
    expect(
      ttsLineFor(
        "You play with me!",
        { rate: 1, tts: { kind: "made", named: false } },
        context,
      )?.use,
    ).toBe("teacher_en");
  });

  it("AC-28s 회화 화면의 읽기 자리(읽기 줄 넣기 · 다시 읽기 · 접점 읽기)는 한국어 글 칸(sayKo · meaningKo · .ko · koKey 밖의 Ko 칸)을 읽지 않는다", () => {
    const files = [
      "src/components/conversation/talk-frame.tsx",
      "src/components/conversation/tori.tsx",
      "src/components/conversation/follow-along.tsx",
      "src/components/conversation/child-turn.tsx",
      "src/components/teacher/teacher-choice.tsx",
    ];
    const korean = /sayKo|meaningKo|introKo|nameKo|\.ko\b|todayTopicsKo/;
    for (const file of files) {
      const source = readFileSync(join(process.cwd(), file), "utf8");
      const calls = [
        ...source.matchAll(/(?:queue\.(?:enqueue|replay)|\.speak)\(/g),
      ];
      expect(calls.length).toBeGreaterThan(0);
      for (const call of calls) {
        // 여는 괄호부터 짝 맞는 닫는 괄호까지(읽기 인자 전부)
        let depth = 0;
        let end = (call.index ?? 0) + call[0].length - 1;
        for (; end < source.length; end += 1) {
          const ch = source[end];
          if (ch === "(") depth += 1;
          else if (ch === ")") {
            depth -= 1;
            if (depth === 0) break;
          }
        }
        const args = source.slice(call.index, end + 1);
        expect(korean.test(args), `${file}: ${args.slice(0, 80)}`).toBe(false);
      }
    }
  });
});

describe("맞장구 끼우기 · 붙잡기 · 버리기의 차례(묶음 마 고침 1 — 검토 rev-ma I-3 · M-1 · M-3, spec:656 (다)(라)(마))", () => {
  /** 읽기 줄이 하는 차례대로 사건을 넣고, 알린 결과 · 건너뜀 · 끊음을 모은다. */
  function play(
    events: Parameters<typeof ttsCutStepOf>[1][],
    start: TtsCutState | null = TTS_CUT_START,
  ) {
    let state = start;
    const log: string[] = [];
    for (const event of events) {
      const step = ttsCutStepOf(state, event);
      state = step.state;
      if (event.type === "spoken" && step.report)
        log.push(`report:${event.role}`);
      if (step.skip)
        log.push(`skip:${event.type === "before" ? event.role : ""}`);
      if (step.cancelSpeaking) log.push("cancel");
    }
    return { state, log };
  }
  const fetchCut = { kind: "cancelled", fetching: true as const };
  const ended = { kind: "ended" };

  it("AC-28e (다) 끼운 뒤 끊긴 첫 문장의 기다림은 알리지 않고, 맞장구 → 첫 문장 차례로 읽혀 둘 다 알린다(끼움은 첫 문장 결과로 끝남)", () => {
    const { state, log } = play([
      { type: "spoken", role: "head", outcome: fetchCut },
      { type: "before", role: "wait" },
      { type: "spoken", role: "wait", outcome: ended },
      { type: "before", role: "head" },
      { type: "head-ready", current: "head", fetching: true },
      { type: "spoken", role: "head", outcome: ended },
    ]);
    expect(log).toEqual(["report:wait", "report:head"]);
    expect(state).toBeNull();
  });

  it("AC-28e (라) 맞장구가 소리를 기다리는 동안 첫 문장 소리가 먼저 준비되면 맞장구 읽기를 끊고 알리지 않는다(소리가 나지 않음)", () => {
    const { state, log } = play([
      { type: "spoken", role: "head", outcome: fetchCut },
      { type: "before", role: "wait" },
      { type: "head-ready", current: "wait", fetching: true },
      { type: "spoken", role: "wait", outcome: fetchCut },
      { type: "before", role: "head" },
      { type: "spoken", role: "head", outcome: ended },
    ]);
    expect(log).toEqual(["cancel", "report:head"]);
    expect(state).toBeNull();
  });

  it("AC-28e (라) 첫 문장 소리가 맞장구 차례 전에 준비되면 맞장구는 읽지 않고 건너뛴다", () => {
    const { log } = play([
      { type: "head-ready", current: "head", fetching: false },
      { type: "spoken", role: "head", outcome: fetchCut },
      { type: "before", role: "wait" },
      { type: "before", role: "head" },
      { type: "spoken", role: "head", outcome: ended },
    ]);
    expect(log).toEqual(["skip:wait", "report:head"]);
  });

  it("AC-28e 반대 사례: 맞장구가 이미 소리를 내는 중이면(가져오는 중 아님) 첫 문장이 준비돼도 맞장구를 끊지 않는다 · 끼우지 않은 줄은 늘 알린다", () => {
    expect(
      play([
        { type: "spoken", role: "head", outcome: fetchCut },
        { type: "head-ready", current: "wait", fetching: false },
        { type: "spoken", role: "wait", outcome: ended },
      ]).log,
    ).toEqual(["report:wait"]);
    expect(
      play([{ type: "spoken", role: "other", outcome: fetchCut }], null).log,
    ).toEqual(["report:other"]);
  });

  it("AC-28e (마) 줄을 비우면(가져오는 중 말하기 누름) 끼움을 버리고, 그 차례 첫 소리 전 · 소리 줄이 있으면 소리 줄의 들려주지 못함으로 적는다", () => {
    expect(play([{ type: "end" }]).state).toBeNull();
    expect(
      ttsFetchPressHitchOf({
        outcome: fetchCut,
        pressed: true,
        soundStarted: false,
        turnHasSound: true,
      }),
    ).toEqual({ w: "sound", h: "not_played" });
  });

  it("AC-28n 반대 사례: 말하기 누름이 아닌 새 읽기(말풍선 다시 듣기 · 쪽 숨김 · 힌트 듣기)로 끊긴 것과 소리가 난 뒤 누름은 적지 않는다(켬 · 끔이 같은 기록)", () => {
    expect(
      ttsFetchPressHitchOf({
        outcome: fetchCut,
        pressed: false,
        soundStarted: false,
        turnHasSound: true,
      }),
    ).toBeUndefined();
    expect(
      ttsFetchPressHitchOf({
        outcome: fetchCut,
        pressed: true,
        soundStarted: true,
        turnHasSound: true,
      }),
    ).toBeUndefined();
  });

  it("AC-28e 끼울 때: 줄 머리가 소리를 기다리는 선생님 문장일 때만(맞장구 앞에 맞장구를 끼우지 않음 · 이미 끼움 · 가져오는 중 아님 · 끔은 아님)", () => {
    const base = {
      ttsOn: true,
      head: { w: "tori" as const },
      running: true,
      cutting: false,
      fetching: true,
    };
    expect(ttsCutInAllowedOf(base)).toBe(true);
    expect(ttsCutInAllowedOf({ ...base, head: { w: "wait" } })).toBe(false);
    expect(ttsCutInAllowedOf({ ...base, cutting: true })).toBe(false);
    expect(ttsCutInAllowedOf({ ...base, fetching: false })).toBe(false);
    expect(ttsCutInAllowedOf({ ...base, ttsOn: false })).toBe(false);
    expect(ttsCutInAllowedOf({ ...base, head: undefined })).toBe(false);
  });
});
