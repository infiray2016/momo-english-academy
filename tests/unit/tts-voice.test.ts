// AI 목소리 고르기 · 화면 켬 판정(읽어 주기 AI 음성 plan 묶음 나 · 접점 나, spec 설계 7 · 13절 C227 · C229 (1) · (8)). 쓰임 × 선생님 × 계열 ×
// 언어 표본에서 명단의 이름이 나오고, 계열 키만 바꾸면 모든 쓰임의 이름이 바뀌며, 화면이 쓰는 쓰임의 이름이 다 있을 때만 켠다.
// 목소리 이름은 Google 이름 꼴로 지어낸 것이다(명단 값의 대조는 묶음 가의 명단 검사 몫).
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  screenVoicesReady,
  TALK_SCREEN_USES,
  type TtsRosterTeacher,
  voiceChoiceKeysOf,
  voiceNameOf,
} from "@/core/tts/voice";

const ROSTER: readonly TtsRosterTeacher[] = [
  {
    key: "mina",
    voice: {
      ai: {
        fam_a: { en: "en-US-FamA-Alto", ko: "ko-KR-FamA-Alto" },
        fam_b: { en: "en-US-FamB-Breeze", ko: "ko-KR-FamB-Breeze" },
      },
    },
  },
  {
    key: "leo",
    voice: {
      ai: {
        fam_a: { en: "en-US-FamA-Bass", ko: "ko-KR-FamA-Bass" },
        fam_b: { en: "en-US-FamB-Cliff", ko: "ko-KR-FamB-Cliff" },
      },
    },
  },
];
const base = { roster: ROSTER, materialVoice: "" };

describe("AI 목소리 고르기", () => {
  it.each([
    ["teacher_en", "mina", "en-US", "fam_a", "en-US-FamA-Alto"],
    ["teacher_ko", "mina", "ko-KR", "fam_a", "ko-KR-FamA-Alto"],
    ["teacher_en", "leo", "en-US", "fam_a", "en-US-FamA-Bass"],
    ["teacher_ko", "leo", "ko-KR", "fam_a", "ko-KR-FamA-Bass"],
    ["teacher_en", "mina", "en-US", "fam_b", "en-US-FamB-Breeze"],
    ["teacher_en", "leo", "en-US", "fam_b", "en-US-FamB-Cliff"],
  ] as const)("%s · %s · %s · %s → %s", (use, teacher, lang, family, want) => {
    expect(voiceNameOf({ ...base, use, teacher, lang, family })).toBe(want);
  });

  it("미나와 리오의 목소리 이름이 다르다", () => {
    const of = (teacher: string) =>
      voiceNameOf({
        ...base,
        use: "teacher_en",
        teacher,
        lang: "en-US",
        family: "fam_a",
      });
    expect(of("mina")).not.toBe(of("leo"));
  });

  it("고른 후보의 이름을 쓰고, 고르지 않았거나 명단에 없는 후보이면 지금 목소리다(13절 C362)", () => {
    const [mina, leo] = ROSTER;
    if (!mina || !leo) throw new Error("명단 없음");
    const roster: TtsRosterTeacher[] = [
      {
        ...mina,
        voice: {
          ...mina.voice,
          aiChoices: {
            fam_a: [
              { key: "alto", en: "en-US-FamA-Alto", ko: "ko-KR-FamA-Alto" },
              { key: "dawn", en: "en-US-FamA-Dawn", ko: "ko-KR-FamA-Dawn" },
            ],
          },
        },
      },
      leo,
    ];
    const nameOf = (
      voice: string | undefined,
      over: Partial<Parameters<typeof voiceNameOf>[0]> = {},
    ) =>
      voiceNameOf({
        roster,
        materialVoice: "en-US-FamA-Book",
        use: "teacher_en",
        teacher: "mina",
        lang: "en-US",
        family: "fam_a",
        voice,
        ...over,
      });
    expect(nameOf("dawn")).toBe("en-US-FamA-Dawn");
    expect(nameOf("dawn", { use: "teacher_ko", lang: "ko-KR" })).toBe(
      "ko-KR-FamA-Dawn",
    );
    for (const voice of [undefined, "", "alto", "gone"])
      expect(nameOf(voice)).toBe("en-US-FamA-Alto");
    // 다른 선생님 · 후보가 없는 계열 · 글 자료에는 닿지 않는다
    expect(nameOf("dawn", { teacher: "leo" })).toBe("en-US-FamA-Bass");
    expect(nameOf("dawn", { family: "fam_b" })).toBe("en-US-FamB-Breeze");
    expect(nameOf("dawn", { use: "material" })).toBe("en-US-FamA-Book");
    expect(voiceChoiceKeysOf(roster[0] ?? leo, "fam_a")).toEqual([
      "alto",
      "dawn",
    ]);
    expect(voiceChoiceKeysOf(leo, "fam_a")).toEqual([]);
  });

  it("계열 키만 바꾸면 모든 선생님 쓰임의 이름이 바뀐다", () => {
    for (const teacher of ["mina", "leo"]) {
      for (const [use, lang] of [
        ["teacher_en", "en-US"],
        ["teacher_ko", "ko-KR"],
      ] as const) {
        const a = voiceNameOf({ ...base, use, teacher, lang, family: "fam_a" });
        const b = voiceNameOf({ ...base, use, teacher, lang, family: "fam_b" });
        expect(a).toBeDefined();
        expect(b).toBeDefined();
        expect(a).not.toBe(b);
      }
    }
  });

  it("글 자료는 tts.material_voice 값이고 비어 있으면 없음이다", () => {
    expect(
      voiceNameOf({
        ...base,
        use: "material",
        lang: "en-US",
        family: "fam_a",
        materialVoice: "en-US-FamA-Story",
      }),
    ).toBe("en-US-FamA-Story");
    expect(
      voiceNameOf({ ...base, use: "material", lang: "en-US", family: "fam_a" }),
    ).toBeUndefined();
  });

  it("선생님 키가 없거나 명단에 없거나 계열이 없으면 없음이다", () => {
    const at = { ...base, use: "teacher_en" as const, lang: "en-US" };
    expect(voiceNameOf({ ...at, family: "fam_a" })).toBeUndefined();
    expect(
      voiceNameOf({ ...at, teacher: "nobody", family: "fam_a" }),
    ).toBeUndefined();
    expect(
      voiceNameOf({ ...at, teacher: "mina", family: "fam_z" }),
    ).toBeUndefined();
  });

  it("요청 언어가 목소리 이름의 언어와 다르면 없음이다(대소문자 · '_' 는 맞춘다)", () => {
    const at = { ...base, teacher: "mina", family: "fam_a" };
    expect(
      voiceNameOf({ ...at, use: "teacher_en", lang: "ko-KR" }),
    ).toBeUndefined();
    expect(
      voiceNameOf({ ...at, use: "teacher_ko", lang: "en-US" }),
    ).toBeUndefined();
    expect(voiceNameOf({ ...at, use: "teacher_en", lang: "en_us" })).toBe(
      "en-US-FamA-Alto",
    );
  });
});

describe("화면 켬 판정", () => {
  it("회화 화면의 쓰임은 선생님 영어 하나다", () => {
    expect(TALK_SCREEN_USES).toEqual(["teacher_en"]);
  });

  it("글 자료 목소리가 비어 있어도 회화 화면은 켜지고, 글 자료를 쓰는 화면은 켜지지 않는다", () => {
    const at = { family: "fam_a", roster: ROSTER, materialVoice: "" };
    expect(screenVoicesReady(TALK_SCREEN_USES, at)).toBe(true);
    expect(
      screenVoicesReady(["teacher_en", "teacher_ko", "material"], at),
    ).toBe(false);
    expect(
      screenVoicesReady(["teacher_en", "teacher_ko", "material"], {
        ...at,
        materialVoice: "en-US-FamA-Story",
      }),
    ).toBe(true);
  });

  it("명단의 한 선생님이라도 그 계열 이름이 비면 켜지 않는다", () => {
    const missing: TtsRosterTeacher[] = [
      ROSTER[0] as TtsRosterTeacher,
      {
        key: "leo",
        voice: { ai: { fam_a: { en: "", ko: "ko-KR-FamA-Bass" } } },
      },
    ];
    const at = { family: "fam_a", roster: missing, materialVoice: "" };
    expect(screenVoicesReady(TALK_SCREEN_USES, at)).toBe(false);
    expect(screenVoicesReady(["teacher_ko"], at)).toBe(true);
    const noAi: TtsRosterTeacher[] = [{ key: "mina", voice: {} }];
    expect(screenVoicesReady(TALK_SCREEN_USES, { ...at, roster: noAi })).toBe(
      false,
    );
  });

  it("명단에 없는 계열이거나 명단이 비면 켜지 않는다", () => {
    expect(
      screenVoicesReady(TALK_SCREEN_USES, {
        family: "fam_z",
        roster: ROSTER,
        materialVoice: "",
      }),
    ).toBe(false);
    expect(
      screenVoicesReady(TALK_SCREEN_USES, {
        family: "fam_a",
        roster: [],
        materialVoice: "",
      }),
    ).toBe(false);
  });
});

describe("AI 음성 순수 모듈의 글자", () => {
  /** 계열 · 목소리 이름 글자(명단 값 C227 과 Google 계열 이름). 설정 키 이름을 만드는 첫 판 계열 키 한 줄(settings.ts)만 예외다. */
  const FORBIDDEN = /Chirp|Sulafat|Puck|HD-/;

  it("src/core/tts 에 계열 · 목소리 이름 글자(대소문자를 가려 Chirp · Sulafat · Puck · HD-)가 없다", () => {
    const dir = join(process.cwd(), "src", "core", "tts");
    const files = readdirSync(dir).filter(
      (f) => f.endsWith(".ts") && statSync(join(dir, f)).isFile(),
    );
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const text = readFileSync(join(dir, file), "utf8");
      expect(FORBIDDEN.test(text), file).toBe(false);
    }
  });
});
