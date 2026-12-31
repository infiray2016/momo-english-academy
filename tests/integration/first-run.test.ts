// 첫 실행 저장 · 읽기(plan-p10a 파일별 값 8, 4절 첫 실행 행 · 10절 PIN · C61 (2) · C72) — 시험 DB 에 시험용 시드 나무를 넣고 본다.
// 설계 숫자는 시험 DB 의 설정(loadableSettings) · TEST_SETTINGS 에서 읽는다. PIN 은 실행 때 만든다.
// AI 음성 plan 묶음 바-1(AC-28q): 수업 낱말과 같은 영어 이름 · 닉네임을 받고, 꼴 · 금지어만 거부한다. 관찰 쪽 호칭 칸(닉네임을 고치는 서버
// 액션)은 쿠키 없이 401, 운영 배포에서 거부, 고른 선생님 이름 · 금지어 거부, 빈 글이면 비운다. 이름은 지어낸 값이다.
import { randomInt } from "node:crypto";
import { verify } from "@node-rs/argon2";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

// next/headers 의 cookies() 와 next/navigation 의 unauthorized() 를 시험에서 바꾼다(요청 문맥이 없다 — teacher.test.ts 와 같은 꼴)
const device = vi.hoisted(() => ({ signedIn: true }));
vi.mock("next/headers", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/headers")>()),
  // 우리 집의 접근 쿠키가 있는 기기다. 쿠키 없는 기기를 볼 때만 device.signedIn 을 끈다
  cookies: async () =>
    device.signedIn
      ? (await import("./home-device")).homeCookies()
      : { get: () => undefined },
}));
class UnauthorizedSignal extends Error {}
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  unauthorized: () => {
    throw new UnauthorizedSignal("unauthorized");
  },
}));

import {
  AVATARS,
  type FirstRunInput,
  PIN_LENGTH,
  TOPIC_BUNDLES,
  unitSnapshotOf,
} from "@/core/profile/start";
import { AREAS } from "@/core/seed/structure";
import { TTS_MODE_KEY } from "@/core/tts/settings";
import { images } from "@/db/schema/content";
import { profiles, profileTracks, unitProgress } from "@/db/schema/learning";
import {
  parentAlerts,
  parentAuth,
  progressEvents,
  settings,
} from "@/db/schema/operations";
import type { Db } from "@/server/db";
import { saveNicknameForPreviewFor } from "@/server/preview";
import {
  nameForbiddenWords,
  readFirstRunView,
  readHouseholdProfile,
  saveFirstRun,
} from "@/server/profile";
import { loadSeed } from "@/server/seed/load";
import { currentSeedRevision } from "@/server/seed/read";
import {
  DEV_SEED_AREAS,
  DEV_SEED_THROUGH,
  devSeedTree,
} from "../fixtures/seed/dev-tree";
import { filesOf, loadableSettings } from "../fixtures/seed/loadable";
import { openLevels } from "./open-lessons";
import { createTestDatabase, type TestDatabase } from "./test-db";

const NOW = new Date("2026-10-17T10:00:00+09:00");
const THROUGH_KEY = "seed.complete_through_level";
const loadable = Object.fromEntries(
  loadableSettings().settings.map((r) => [r.key, r.value]),
) as Record<string, unknown>;
const CAP = loadable["talk.placement_cap"] as number;
/** 회화 5단계를 고를 수 있게 올리는 완전성 끝 단계(12절 기본값 6, 4절 '1~6단계만'). */
const WIDE_THROUGH = 6;

let testDb: TestDatabase;
let db: Db;

function randomPin(): string {
  return Array.from({ length: PIN_LENGTH }, () => randomInt(10)).join("");
}

function input(overrides: Partial<FirstRunInput> = {}): FirstRunInput {
  return {
    pin: randomPin(),
    displayName: "모모",
    englishName: "Momo",
    avatar: AVATARS[1].id,
    topicBundle: TOPIC_BUNDLES[1].id,
    alphabetUnknown: false,
    startLevels: {},
    mic: { result: "ok" },
    ...overrides,
  };
}

const save = (raw: unknown) => saveFirstRun(raw, { db, now: () => NOW });

async function setThrough(value: number): Promise<void> {
  await setHouseholdValue(THROUGH_KEY, value);
}

/** 집 전체 설정 행 하나의 값을 바꾼다. */
async function setHouseholdValue(key: string, value: unknown): Promise<void> {
  await db
    .update(settings)
    .set({ value })
    .where(and(eq(settings.key, key), isNull(settings.profileId)));
}

async function vocabWord(): Promise<string> {
  const row = await db.query.vocab.findFirst();
  if (!row) throw new Error("시험 시드에 낱말이 없다");
  return row.word;
}

beforeAll(async () => {
  testDb = await createTestDatabase();
  db = testDb.db;
  const report = await loadSeed(db, {
    files: filesOf(devSeedTree()),
    completeThrough: DEV_SEED_THROUGH,
    areas: [...DEV_SEED_AREAS],
    now: NOW,
  });
  if (report.outcome !== "loaded") throw new Error("시험 시드 적재 실패");
  for (const area of AREAS) await openLevels(db, area, [2, 3, 4, 5, 6]);
});
afterAll(async () => {
  await testDb.drop();
});
beforeEach(async () => {
  await db.delete(profiles);
  await db.delete(parentAuth);
  await db.delete(parentAlerts);
  await setThrough(DEV_SEED_THROUGH);
});

describe("첫 실행 저장", () => {
  it("AC-1a 첫 실행 저장은 PIN 이 6자리 숫자가 아니면 거부되고 PIN 은 argon2id 해시로 parent_auth 한 행에 남는다", async () => {
    for (const pin of [
      randomPin().slice(1),
      `${randomPin()}1`,
      `${randomPin().slice(1)}x`,
      "",
    ]) {
      expect(await save(input({ pin }))).toEqual({
        ok: false,
        reason: "invalid",
      });
    }
    expect(await db.$count(parentAuth)).toBe(0);
    expect(await db.$count(profiles)).toBe(0);

    const pin = randomPin();
    expect(await save(input({ pin }))).toEqual({ ok: true });
    const rows = await db.select().from(parentAuth);
    expect(rows).toHaveLength(1);
    const [row] = rows;
    expect(row?.kind).toBe("pin");
    expect(row?.failedCount).toBe(0);
    expect(row?.updatedAt).toEqual(NOW);
    expect(row?.pinHash?.startsWith("$argon2id$")).toBe(true);
    expect(row?.pinHash).not.toContain(pin);
    expect(await verify(row?.pinHash ?? "", pin)).toBe(true);
  });

  it("AC-1c 회화를 5단계로 고르면 회화 트랙은 5단계 단원 1이고 talk.placement_cap 을 쓰지 않는다", async () => {
    await setThrough(WIDE_THROUGH);
    const talkLevel = CAP + 1;
    expect(await save(input({ startLevels: { talk: talkLevel } }))).toEqual({
      ok: true,
    });
    const [talk] = await db
      .select()
      .from(profileTracks)
      .where(eq(profileTracks.area, "talk"));
    expect(talk).toMatchObject({
      level: talkLevel,
      unit: 1,
      chosenStartLevel: talkLevel,
    });
    const [progress] = await db
      .select()
      .from(unitProgress)
      .where(eq(unitProgress.area, "talk"));
    expect(progress).toMatchObject({ level: talkLevel, unit: 1, round: 1 });
  });

  it("AC-11b 부모가 말하기만 시작 단계를 고르면 회화는 고른 단계와 talk.placement_cap 가운데 낮은 값에서 시작한다", async () => {
    await setThrough(WIDE_THROUGH);
    expect(
      await save(input({ startLevels: { speaking: WIDE_THROUGH } })),
    ).toEqual({ ok: true });
    const tracks = await db.select().from(profileTracks);
    const byArea = Object.fromEntries(tracks.map((t) => [t.area, t]));
    expect(byArea.speaking).toMatchObject({ level: WIDE_THROUGH, unit: 1 });
    expect(byArea.talk).toMatchObject({
      level: Math.min(WIDE_THROUGH, CAP),
      unit: 1,
      chosenStartLevel: null,
    });
    expect(byArea.reading).toMatchObject({ level: null, unit: null });
    const events = await db.select().from(progressEvents);
    expect(
      events.find((e) => (e.target as { area: string }).area === "talk"),
    ).toMatchObject({
      kind: "auto_judgement",
      actor: "app",
      target: { area: "talk", source: "speaking_start" },
    });
  });

  it("첫 실행 저장은 시작 단계가 seed.complete_through_level 을 넘으면 거부한다", async () => {
    expect(
      await save(input({ startLevels: { reading: DEV_SEED_THROUGH + 1 } })),
    ).toEqual({ ok: false, reason: "invalid" });
  });

  it("첫 실행 저장은 두 번째 저장을 already_done 으로 거부하고 두 기기가 함께 끝내도 프로필 · PIN 은 하나다", async () => {
    const results = await Promise.all([save(input()), save(input())]);
    expect(results).toContainEqual({ ok: true });
    expect(results).toContainEqual({ ok: false, reason: "already_done" });
    expect(await save(input())).toEqual({
      ok: false,
      reason: "already_done",
    });
    expect(await db.$count(profiles)).toBe(1);
    expect(await db.$count(parentAuth)).toBe(1);
    expect(await db.$count(profileTracks)).toBe(AREAS.length);
  });

  it("AC-28q 첫 실행 저장은 수업 낱말(vocab)과 같은 영어 이름을 닉네임 없이 받는다", async () => {
    const word = await vocabWord();
    const name = word.charAt(0).toUpperCase() + word.slice(1);
    expect(await save(input({ englishName: name }))).toEqual({ ok: true });
    expect(await readHouseholdProfile({ db })).toMatchObject({
      englishName: name,
      toriNickname: null,
    });
  });

  it("AC-28q 첫 실행 저장은 수업 낱말과 같은 닉네임도 받고 별명 칸(tori_nickname)에 넣으며 영어 이름 칸은 그대로 둔다", async () => {
    const word = await vocabWord();
    const name = word.charAt(0).toUpperCase() + word.slice(1);
    expect(
      await save(input({ englishName: "Momo", toriNickname: name })),
    ).toEqual({ ok: true });
    expect(await readHouseholdProfile({ db })).toMatchObject({
      englishName: "Momo",
      toriNickname: name,
    });
  });

  it("AC-28q 첫 실행 저장은 금지어 목록의 낱말이 든 영어 이름 · 닉네임과 꼴이 틀린 닉네임을 거부하고 아무것도 넣지 않는다", async () => {
    const [bad] = nameForbiddenWords().filter((w) => /^[a-z]+$/.test(w));
    if (!bad) throw new Error("금지어 목록에 한 낱말 영어 낱말이 없다");
    const cap = bad.charAt(0).toUpperCase() + bad.slice(1);
    expect(await save(input({ englishName: cap }))).toEqual({
      ok: false,
      reason: "name_rejected",
    });
    expect(await save(input({ englishName: `Momo-${cap}` }))).toEqual({
      ok: false,
      reason: "name_rejected",
    });
    expect(await save(input({ toriNickname: `${cap} Tori` }))).toEqual({
      ok: false,
      reason: "name_rejected",
    });
    expect(await save(input({ toriNickname: "Tori2" }))).toEqual({
      ok: false,
      reason: "invalid",
    });
    expect(await db.$count(profiles)).toBe(0);
    expect(await db.$count(parentAuth)).toBe(0);
  });

  it("첫 실행 저장의 행: 트랙 넷 · 고른 영역 설정 행 · unit_progress(시작 개정 · 설정 판 · 복사본) · 사건 · 마이크와 범위 끝 알림", async () => {
    const revision = await currentSeedRevision({ db });
    const versions = await db.select({ v: settings.version }).from(settings);
    const maxVersion = Math.max(...versions.map((r) => r.v));
    expect(
      await save(
        input({
          displayName: "남궁모모",
          englishName: "Momo",
          startLevels: { reading: 1 },
          mic: {
            result: "failed",
            code: "not-allowed",
            browser: "macOS Chrome 143",
          },
        }),
      ),
    ).toEqual({ ok: true });
    const profile = await readHouseholdProfile({ db });
    expect(profile).toMatchObject({
      displayName: "남궁모모",
      englishName: "Momo",
      toriNickname: null,
      avatar: AVATARS[1].id,
      topicBundle: TOPIC_BUNDLES[1].id,
      alphabetStart: false,
    });
    const startRow = await db
      .select()
      .from(settings)
      .where(eq(settings.key, "profile.start_level.reading"));
    expect(startRow).toEqual([
      expect.objectContaining({
        scope: "profile",
        profileId: profile?.id,
        value: 1,
        version: maxVersion + 1,
      }),
    ]);
    const progress = await db.select().from(unitProgress);
    expect(progress).toHaveLength(1);
    expect(progress[0]).toMatchObject({
      area: "reading",
      level: 1,
      unit: 1,
      round: 1,
      startedAt: NOW,
      startRevision: revision,
      settingsVersion: maxVersion + 1,
    });
    expect(progress[0]?.settingsSnapshot).toEqual(
      unitSnapshotOf((k) => loadable[k], "reading", 1),
    );
    const alerts = await db.select().from(parentAlerts);
    expect(alerts.map((a) => [a.kind, a.thresholdKey, a.value]).sort()).toEqual(
      [
        [
          "mic_unavailable",
          null,
          { browser: "macOS Chrome 143", code: "not-allowed" },
        ],
        [
          "seed_range_end_near",
          `seed.range_end_alert_margin:reading:${DEV_SEED_THROUGH}`,
          { level: 1, through: DEV_SEED_THROUGH },
        ],
      ].sort(),
    );
    for (const a of alerts) expect(a.profileId).toBe(profile?.id);
  });

  it("마이크 확인을 하지 않았거나 잘 됐으면 마이크 알림이 없다", async () => {
    expect(await save(input({ mic: { result: "not_checked" } }))).toEqual({
      ok: true,
    });
    expect(
      await db
        .select()
        .from(parentAlerts)
        .where(eq(parentAlerts.kind, "mic_unavailable")),
    ).toEqual([]);
  });
});

describe("첫 실행 화면 읽기", () => {
  it("첫 실행 화면 값: 단계 1~seed.complete_through_level 의 예시 줄 · 묶음 둘 · 넘겨주기 분 · 음성 설정", async () => {
    await setThrough(WIDE_THROUGH);
    const view = await readFirstRunView({ db });
    expect(view.through).toBe(WIDE_THROUGH);
    expect(view.targetMinutes).toBe(loadable["placement.target_minutes"]);
    for (const area of AREAS) {
      expect(view.levels[area].map((l) => l.level)).toEqual(
        Array.from({ length: WIDE_THROUGH }, (_, i) => i + 1),
      );
      for (const l of view.levels[area]) {
        expect(typeof l.example).toBe("string");
      }
    }
    expect(view.bundles.map((b) => b.id)).toEqual(
      TOPIC_BUNDLES.map((b) => b.id),
    );
    expect(view.bundles[0]?.pictures.map((p) => p.label)).toEqual(
      TOPIC_BUNDLES[0].pictures.map((p) => p.label),
    );
    expect(view.speech.lang).toBe(loadable["speech.lang"]);
    // 이름 화면의 거부 검사가 저장과 같은 금지어 목록을 쓴다(AC-28q)
    expect(view.nameForbidden).toEqual(nameForbiddenWords());
    expect(view.nameForbidden.length).toBeGreaterThan(0);
    expect(await readHouseholdProfile({ db })).toBeUndefined();
  });

  it("AC-28q 첫 실행 화면 값: tts.mode off(시드 처음 값)면 선생님 목소리 칸을 싣지 않아 화면 자료가 고치기 전과 같고, off 가 아니면 그 값을 싣는다", async () => {
    expect(loadable[TTS_MODE_KEY]).toBe("off");
    const off = await readFirstRunView({ db });
    expect(Object.keys(off).sort()).toEqual(
      [
        "bundles",
        "discardMode",
        "levels",
        "nameForbidden",
        "speech",
        "targetMinutes",
        "through",
      ].sort(),
    );
    expect("ttsMode" in off).toBe(false);
    for (const mode of ["non_ios", "all"] as const) {
      await setHouseholdValue(TTS_MODE_KEY, mode);
      try {
        expect((await readFirstRunView({ db })).ttsMode).toBe(mode);
      } finally {
        await setHouseholdValue(TTS_MODE_KEY, "off");
      }
    }
  });

  it("첫 실행 화면 값: 묶음 대표 낱말 그림은 그림 카탈로그(images.word)에서 찾고 없는 낱말은 경로 없이 이름표만 둔다", async () => {
    const [first, second] = TOPIC_BUNDLES;
    const withPicture = [first.pictures[0].word, second.pictures[0].word];
    await db.insert(images).values(
      withPicture.map((word) => ({
        key: `p10-${word}`,
        path: `images/vocab/${word}.svg`,
        source: "test",
        license: "cc0" as const,
        word,
      })),
    );
    try {
      const view = await readFirstRunView({ db });
      expect(view.bundles[0]?.pictures[0]).toEqual({
        label: first.pictures[0].label,
        src: `/images/vocab/${first.pictures[0].word}.svg`,
      });
      expect(view.bundles[1]?.pictures[0]?.src).toBe(
        `/images/vocab/${second.pictures[0].word}.svg`,
      );
      expect(view.bundles[0]?.pictures[1]).toEqual({
        label: first.pictures[1].label,
      });
    } finally {
      await db.delete(images).where(inArray(images.word, withPicture));
    }
  });
});

describe("DB 오류 때 이름 · PIN 해시를 내지 않음", () => {
  /** 오류 글 · console.error 글에 아이 이름 · 영어 이름 · argon2 해시가 없는지(검토 review-p10-2-code I-1). */
  const leaks = (text: string, names: readonly string[]) =>
    [...names, "$argon2id$"].filter((n) => text.includes(n));

  async function failInsertsOn(table: "profiles" | "parent_auth") {
    await db.execute(
      sql.raw(`create or replace function p10_fail() returns trigger language plpgsql as $$
        begin raise exception 'p10 test failure'; end $$`),
    );
    await db.execute(
      sql.raw(
        `create trigger p10_fail before insert on ${table} for each row execute function p10_fail()`,
      ),
    );
    return async () => {
      await db.execute(sql.raw(`drop trigger if exists p10_fail on ${table}`));
      await db.execute(sql.raw("drop function if exists p10_fail()"));
    };
  }

  for (const table of ["profiles", "parent_auth"] as const) {
    it(`첫 실행 저장 중 ${table} 넣기가 DB 오류로 실패하면 unavailable 이고 오류 · 로그 글에 이름 · PIN 해시가 없다`, async () => {
      const cleanup = await failInsertsOn(table);
      const logged = vi.spyOn(console, "error").mockImplementation(() => {});
      try {
        let outcome: unknown;
        let thrown = "";
        try {
          outcome = await save(
            input({ displayName: "토리", englishName: "Tori" }),
          );
        } catch (error) {
          thrown = String(error instanceof Error ? error.message : error);
        }
        expect(outcome).toEqual({ ok: false, reason: "unavailable" });
        const lines = logged.mock.calls.flat().map(String).join("\n");
        expect(lines).not.toBe("");
        expect(leaks(`${thrown}\n${lines}`, ["토리", "Tori"])).toEqual([]);
        expect(await db.$count(profiles)).toBe(0);
      } finally {
        logged.mockRestore();
        await cleanup();
      }
    });
  }

  it("첫 실행 저장에 쓰는 설정이 없으면 unavailable 이고 로그 글에 그 설정 키 이름은 남고 이름 · PIN 해시는 없다", async () => {
    const key = "talk.placement_cap";
    const [row] = await db
      .select()
      .from(settings)
      .where(and(eq(settings.key, key), isNull(settings.profileId)));
    if (!row) throw new Error("설정 행 없음");
    await db.delete(settings).where(eq(settings.id, row.id));
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(
        await save(input({ displayName: "토리", englishName: "Tori" })),
      ).toEqual({ ok: false, reason: "unavailable" });
      const lines = logged.mock.calls.flat().map(String).join("\n");
      expect(lines).toContain(key);
      expect(leaks(lines, ["토리", "Tori"])).toEqual([]);
    } finally {
      logged.mockRestore();
      await db.insert(settings).values(row);
    }
  });
});

describe("관찰 쪽 호칭 칸(닉네임을 고치는 서버 액션 — AC-28q)", () => {
  const PREVIEW = { VERCEL_ENV: "preview" };
  const PRODUCTION = { VERCEL_ENV: "production" };
  const saveNick = (input: unknown, env: Record<string, string> = PREVIEW) =>
    saveNicknameForPreviewFor(input, { db, env });
  async function nickname(): Promise<string | null | undefined> {
    return (await readHouseholdProfile({ db }))?.toriNickname;
  }

  beforeEach(async () => {
    expect(await save(input({ englishName: "Momo" }))).toEqual({ ok: true });
  });

  it("AC-28q 호칭 칸: 접근 쿠키가 없으면 401 이고 닉네임은 그대로다", async () => {
    device.signedIn = false;
    try {
      const { saveNicknameForPreview } = await import(
        "@/server/actions/teacher-preview"
      );
      await expect(
        saveNicknameForPreview({ nickname: "Sky" }),
      ).rejects.toBeInstanceOf(UnauthorizedSignal);
    } finally {
      device.signedIn = true;
    }
    expect(await nickname()).toBeNull();
  });

  it("AC-28q 호칭 칸: 운영 배포(VERCEL_ENV=production)에서는 거부하고 쓰지 않는다", async () => {
    expect(await saveNick({ nickname: "Sky" }, PRODUCTION)).toEqual({
      ok: false,
      reason: "refused",
    });
    expect(await nickname()).toBeNull();
  });

  it("AC-28q 호칭 칸: 수업 낱말과 같은 닉네임을 받아 별명 칸에 넣고(영어 이름 칸은 그대로), 고치고, 빈 글이면 비운다", async () => {
    const word = await vocabWord();
    const name = word.charAt(0).toUpperCase() + word.slice(1);
    expect(await saveNick({ nickname: ` ${name} ` })).toEqual({
      ok: true,
      nickname: name,
    });
    expect(await readHouseholdProfile({ db })).toMatchObject({
      englishName: "Momo",
      toriNickname: name,
    });
    expect(await saveNick({ nickname: "Sky" })).toEqual({
      ok: true,
      nickname: "Sky",
    });
    expect(await nickname()).toBe("Sky");
    expect(await saveNick({ nickname: "  " })).toEqual({
      ok: true,
      nickname: null,
    });
    expect(await nickname()).toBeNull();
  });

  it("AC-28q 호칭 칸: 꼴이 틀린 값 · 금지어 · 고른 선생님의 이름은 rejected 이고, 입력 꼴이 틀리면 invalid 이며 닉네임을 바꾸지 않는다", async () => {
    expect(await saveNick({ nickname: "Sky" })).toMatchObject({ ok: true });
    await db.update(profiles).set({ teacherKey: "mina" });
    const [bad] = nameForbiddenWords().filter((w) => /^[a-z]+$/.test(w));
    if (!bad) throw new Error("금지어 목록에 한 낱말 영어 낱말이 없다");
    for (const value of ["Sky2", "스카이", bad, `Sky-${bad}`, "Mina", "mina"]) {
      expect(await saveNick({ nickname: value }), value).toEqual({
        ok: false,
        reason: "rejected",
      });
    }
    // 고르지 않은 선생님(리오)의 이름은 거부하지 않는다
    expect(await saveNick({ nickname: "Leo" })).toEqual({
      ok: true,
      nickname: "Leo",
    });
    for (const raw of [{ nickname: 1 }, { nick: "Sky" }, "Sky", null]) {
      expect(await saveNick(raw)).toEqual({ ok: false, reason: "invalid" });
    }
    expect(await nickname()).toBe("Leo");
  });

  it("AC-28q 호칭 칸: 닉네임 저장이 DB 오류로 실패하면 unavailable 이고 로그 글에 닉네임이 없으며 닉네임은 그대로다", async () => {
    await db.execute(
      sql.raw(`create or replace function nick_fail() returns trigger language plpgsql as $$
        begin raise exception 'nick test failure'; end $$`),
    );
    await db.execute(
      sql.raw(
        "create trigger nick_fail before update on profiles for each row execute function nick_fail()",
      ),
    );
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(await saveNick({ nickname: "Skyla" })).toEqual({
        ok: false,
        reason: "unavailable",
      });
      const lines = logged.mock.calls.flat().map(String).join("\n");
      expect(lines).toContain("호칭 칸 저장");
      expect(lines.toLowerCase()).not.toContain("skyla");
    } finally {
      logged.mockRestore();
      await db.execute(sql.raw("drop trigger if exists nick_fail on profiles"));
      await db.execute(sql.raw("drop function if exists nick_fail()"));
    }
    expect(await nickname()).toBeNull();
  });

  it("AC-28q 호칭 칸: 프로필이 없으면 no_profile 이다", async () => {
    await db.delete(profiles);
    expect(await saveNick({ nickname: "Sky" })).toEqual({
      ok: false,
      reason: "no_profile",
    });
  });
});
