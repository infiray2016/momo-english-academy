// 회화 화면의 AI 음성 판정(읽어 주기 AI 음성 묶음 마 — core/conversation/tts-turn.ts)과 세션 쪽 AI 음성 자료(server/tts/config.ts 의 순수 몫).
// 글의 갈래 · '호칭 든 글' 표지 · 미리 받기 차례 · 필수 목록 · 첫 소리 기다림 · 맞장구 끼우기 · 가져오는 중 누름 기록, 그리고 아는 낱말 글의
// 대소문자(plan 정한 것 8) · tts.mode off 의 null · 면제 이름(명단의 선생님 영어 이름과 Tori).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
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
import { TTS_SETTING_KEYS } from "@/core/tts/settings";
import { ttsLineFor } from "@/lib/tts/gate";
import {
  knownWordsTextOf,
  STORY_CHARACTER_NAMES,
  talkTtsViewOf,
} from "@/server/tts/config";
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

  it("AC-28s 알려 준 표현(ko 표지)은 그때 만든 글이고 koHelp 표지를 싣는다", () => {
    expect(
      ttsItemMarkOf({ text: "I like it.", w: "tori", ko: "taught" }),
    ).toEqual({ kind: "made", named: false, koHelp: true });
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
        soundStarted: false,
        turnHasSound: true,
      }),
    ).toEqual({ w: "sound", h: "not_played" });
  });

  it("AC-28n 소리가 한 번 난 뒤 · 소리 줄 없는 차례 · 보통 끊김(감싸개 없음)은 적지 않는다(지금 그대로)", () => {
    expect(
      ttsFetchPressHitchOf({
        outcome: fetching,
        soundStarted: true,
        turnHasSound: true,
      }),
    ).toBeUndefined();
    expect(
      ttsFetchPressHitchOf({
        outcome: fetching,
        soundStarted: false,
        turnHasSound: false,
      }),
    ).toBeUndefined();
    expect(
      ttsFetchPressHitchOf({
        outcome: { kind: "cancelled" },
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
        knownWords: () => {
          throw new Error("off 에서는 아는 낱말을 만들지 않는다");
        },
        englishName: "Sky",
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
        knownWords: () => "",
        englishName: "Sky",
      }),
    ).toThrow(/음성 설정/);
  });

  it("AC-28b non_ios 이고 명단의 모든 선생님에 영어 목소리가 있으면 켬, 하나라도 없으면 끔(아는 낱말도 싣지 않음)", () => {
    const on = talkTtsViewOf({
      read: read({ "tts.mode": "non_ios" }),
      roster,
      resting: false,
      knownWords: () => "apple Monday",
      englishName: "Sky",
    });
    expect(on?.on).toBe(true);
    expect(on?.knownWords).toBe("apple Monday");
    expect(on?.settings.mode).toBe("non_ios");
    const off = talkTtsViewOf({
      read: read({ "tts.mode": "non_ios" }),
      roster: [
        roster[0] as (typeof roster)[number],
        { key: "rio", nameEn: "Rio", voice: { ai: {} } },
      ],
      resting: true,
      knownWords: () => "apple",
      englishName: "Sky",
    });
    expect(off?.on).toBe(false);
    expect(off?.knownWords).toBe("");
    expect(off?.resting).toBe(true);
  });

  it("AC-28s 면제 이름은 명단의 선생님 영어 이름과 글의 등장인물 Tori, 그리고 프로필의 영어 이름", () => {
    const view = talkTtsViewOf({
      read: read({ "tts.mode": "non_ios" }),
      roster,
      resting: false,
      knownWords: () => "",
      englishName: "Sky",
    });
    expect(STORY_CHARACTER_NAMES).toEqual(["Tori"]);
    expect(view?.exempt).toEqual({
      englishName: "Sky",
      names: ["Mina", "Rio", "Tori"],
    });
  });

  it("AC-28s 아는 낱말 글은 소문자로 싣되 vocab 에서 대문자인 낱말은 대문자 그대로(활용형 포함), 허용 낱말은 소문자", () => {
    const text = knownWordsTextOf({
      vocab: [
        { word: "apple", forms: ["apples"] },
        { word: "Monday", forms: ["Mondays"] },
        { word: "Mr.", forms: [] },
        { word: "I", forms: null },
        { word: "may", forms: [] },
        { word: "May", forms: [] },
      ],
      allowed: ["Oops", "great"],
    });
    const words = text.split(" ");
    expect(words).toEqual(
      expect.arrayContaining([
        "apple",
        "apples",
        "Monday",
        "Mondays",
        "Mr.",
        "I",
        "may",
        "May",
        "oops",
        "great",
      ]),
    );
    expect(words).not.toContain("monday");
    expect(words).not.toContain("Oops");
    expect(new Set(words).size).toBe(words.length);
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
