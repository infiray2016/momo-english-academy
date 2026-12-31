// 말하기 · 쓰기 세션에 넘기는 AI 음성 자료(server/tts/config loadSessionTtsView, 13절 C378 (2)). DB 읽기 셋은 대역이다.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LessonVoice } from "@/core/tts/choice";
import { testSettingValues } from "../fixtures/settings";

const db = vi.hoisted(() => ({
  rows: {} as Record<string, unknown>,
  resting: false,
  voice: null as unknown,
  reads: [] as string[],
}));
vi.mock("server-only", () => ({}));
vi.mock("@/server/tts/store", async (original) => ({
  ...(await original<typeof import("@/server/tts/store")>()),
  readTtsSettingRows: async () => {
    db.reads.push("rows");
    return (key: string) => db.rows[key];
  },
}));
vi.mock("@/server/tts/status", async (original) => ({
  ...(await original<typeof import("@/server/tts/status")>()),
  readTtsStatus: async () => {
    db.reads.push("status");
    return { resting: db.resting };
  },
}));
vi.mock("@/server/tts/choice", () => ({
  readLessonVoice: async ({ profileId }: { profileId: string }) => {
    db.reads.push(`voice ${profileId}`);
    return db.voice;
  },
}));

vi.mock("@/server/teacher", async (original) => ({
  ...(await original<typeof import("@/server/teacher")>()),
  householdTeacher: async () => ({ key: "leo" }),
}));
vi.mock("@/server/settings", async (original) => ({
  ...(await original<typeof import("@/server/settings")>()),
  getSettings: async (schemas: Record<string, unknown>) => {
    db.reads.push("settings");
    return Object.fromEntries(
      Object.keys(schemas).map((key) => [key, db.rows[key]]),
    );
  },
}));

import { loadResultTts } from "@/server/session/result";
import { loadSessionTtsView } from "@/server/tts/config";

const ROSTER = ["mina", "leo"].map((key) => ({
  key,
  voice: {
    ai: {
      chirp3_hd: { en: "en-US-Chirp3-HD-A", ko: "ko-KR-Chirp3-HD-A" },
    },
  },
}));

const load = (
  area: "reading" | "writing" | "speaking" | "talk",
  level: number,
  teacher: { key: string } | null = { key: "leo" },
) =>
  loadSessionTtsView(
    { area, level, profileId: "p-1" },
    {
      db: {} as never,
      roster: () => ROSTER,
      teacher: async () => teacher,
    },
  );

let errors: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  db.rows = { ...testSettingValues(), "tts.mode": "all" };
  db.resting = false;
  db.voice = null;
  db.reads = [];
  errors = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("세션의 AI 음성 자료", () => {
  it("4단계부터의 말하기 · 쓰기에 고른 선생님과 그 아이가 고른 목소리 · 빠르기를 준다", async () => {
    db.voice = {
      voices: { leo: "fenrir" },
      speed: "slow",
    } satisfies LessonVoice;
    for (const area of ["speaking", "writing"] as const) {
      const view = await load(area, 4);
      expect(view).toMatchObject({
        on: true,
        resting: false,
        teacherKey: "leo",
        voices: { leo: "fenrir" },
        settings: { mode: "all", rateFactor: 0.85, rateFactorKo: 0.85 },
      });
    }
    expect(db.reads).toContain("voice p-1");
  });

  it("선생님을 고르기 전이면 명단의 첫 선생님이다", async () => {
    expect((await load("speaking", 4, null))?.teacherKey).toBe("mina");
  });

  it("읽기 · 회화는 질의도 하지 않고, 1~3단계 · 끈 값 · 행이 없음 · tts.mode off 는 설정만 읽고 없음이다", async () => {
    expect(await load("reading", 6)).toBeNull();
    expect(await load("talk", 6)).toBeNull();
    expect(db.reads).toEqual([]);
    expect(await load("speaking", 3)).toBeNull();
    for (const over of [
      { "tts.session_from_level": 13 },
      { "tts.session_from_level": undefined },
      { "tts.mode": "off" },
    ]) {
      db.rows = { ...testSettingValues(), "tts.mode": "all", ...over };
      expect(await load("speaking", 12)).toBeNull();
    }
    expect(new Set(db.reads)).toEqual(new Set(["rows"]));
    expect(errors).not.toHaveBeenCalled();
  });

  it("쉬는 중이면 자료에 그대로 싣고(기기 음성으로 여는 것은 화면의 일), 설정이 깨졌으면 던지지 않고 없음이다", async () => {
    db.resting = true;
    expect((await load("speaking", 4))?.resting).toBe(true);
    db.rows = { ...db.rows, "tts.voice_family": undefined };
    expect(await load("speaking", 4)).toBeNull();
    expect(errors).toHaveBeenCalledTimes(1);
  });
});

describe("결과 화면의 AI 음성 자료", () => {
  const result = (area: "reading" | "speaking", level: number) =>
    loadResultTts({ area, level, profileId: "p-1" }, { db: {} as never });

  it("세션에 거는 수업이면 세션과 같은 자료와 기기를 가리는 설정을 주고, 걸지 않는 수업이면 더 읽지 않고 없음이다", async () => {
    expect(await result("speaking", 4)).toMatchObject({
      tts: { on: true, teacherKey: "leo" },
      discard: { mode: testSettingValues()["speech.discard_mode"] },
    });
    db.reads = [];
    expect(await result("reading", 6)).toBeNull();
    expect(db.reads).toEqual([]);
    expect(await result("speaking", 3)).toBeNull();
    expect(db.reads).toEqual(["rows"]);
  });

  it("설정을 읽지 못해도 던지지 않는다(결과 화면은 기기 음성으로 연다)", async () => {
    db.rows = { ...db.rows, "speech.discard_mode": undefined };
    expect(await result("speaking", 4)).toBeNull();
    expect(errors).toHaveBeenCalledTimes(1);
  });
});
