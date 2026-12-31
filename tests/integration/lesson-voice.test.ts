// 부모가 고른 목소리와 말 빠르기가 수업에 닿는 길(13절 C362). 고른 아이의 다음 수업부터 가짜 Google 이 받는 이름과 빠르기가 바뀌고, 다른 아이와 이미 연
// 수업은 그대로인지 본다. 수업은 앱의 시작 함수로 열고, 소리는 합성 끝점의 함수로 청한다. 이름은 지어낸 값이다.
import { and, eq, isNull, like } from "drizzle-orm";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import {
  ttsRequestOf,
  type VoiceLesson,
} from "@/components/tutor/voice/voice-page";
import { HOME_FAMILY_ID } from "@/core/family/home";
import type { LessonVoice } from "@/core/tts/choice";
import { ttsRateOf } from "@/core/tts/rate";
import { sessions } from "@/db/schema/learning";
import { settings } from "@/db/schema/operations";
import type { TtsRequestBody } from "@/lib/tts/request";
import { readTalkSessionArea } from "@/server/conversation";
import type { Db } from "@/server/db";
import { changeVoiceSettings } from "@/server/parent/voice";
import { startLessonSession } from "@/server/session";
import { loadTalkTtsView } from "@/server/tts/config";
import { resetTtsTokenCache } from "@/server/tts/credentials";
import { resetTtsStatusCache } from "@/server/tts/status";
import { resetTtsConfigCache } from "@/server/tts/store";
import type { TutorKit } from "@/server/tutor/source";
import { TEST_SETTINGS } from "../fixtures/settings";
import { createFakeGoogle } from "../fixtures/tts/fake-google";
import { speakAs } from "../fixtures/tts/speak-as";
import {
  addChild,
  emptyHousehold,
  lessonOf,
  newDevice,
  pick,
  setupChildrenDb,
  TODAY,
} from "./children-fixture";
import { NOW, setHouseholdSetting, type TalkDb } from "./talk-fixture";
import { benchOf, fakeKit, insertLesson, sessionOf } from "./tutor-fixture";

const stage = vi.hoisted(() => ({ kit: undefined as unknown as TutorKit }));
vi.mock("next/headers", async () => (await import("./cookie-jar")).fakeHeaders);
// 읽기 수업의 재료와 엔진은 가짜다. 목소리는 엔진을 그대로 지나간다
vi.mock("@/server/tutor/source", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/tutor/source")>()),
  tutorKit: {
    get engine() {
      return stage.kit.engine;
    },
    get prompts() {
      return stage.kit.prompts;
    },
  },
}));

const TALK_TEXT = "What did you eat today?";
const TALK_RATE = TEST_SETTINGS["speech.rate.1-3"].value;
const SULAFAT = "en-US-Chirp3-HD-Sulafat";
const SULAFAT_KO = "ko-KR-Chirp3-HD-Sulafat";
const PUCK = "en-US-Chirp3-HD-Puck";

let talk: TalkDb;
let db: Db;
let picked: string;
let other: string;
let readingLesson: string;
let errors: ReturnType<typeof vi.spyOn>;
const fake = createFakeGoogle();

/** 합성 끝점에 청하고, 가짜 Google 이 받은 이름과 빠르기를 준다. */
async function heard(body: TtsRequestBody) {
  const before = fake.synthCalls.length;
  const response = await speakAs(
    new Request("https://academy.example/api/tts/speak", {
      method: "POST",
      headers: { origin: "https://academy.example", host: "academy.example" },
      body: JSON.stringify(body),
    }),
    {
      familyId: HOME_FAMILY_ID,
      db,
      fetch: fake.fetch,
      env: { GOOGLE_TTS_KEY: fake.credentialsJson },
      now: () => NOW,
      schedule: () => undefined,
    },
  );
  expect(response.status).toBe(200);
  expect(fake.synthCalls).toHaveLength(before + 1);
  const sent = fake.synthCalls.at(-1)?.body as {
    voice: { name: string };
    audioConfig: { speakingRate: number };
  };
  return [sent.voice.name, sent.audioConfig.speakingRate];
}
async function open(childId: string, lessonId: string): Promise<string> {
  pick(childId);
  const out = await startLessonSession(
    { lessonId, confirmAbort: true },
    { db, now: () => NOW },
  );
  if (!out.ok) throw new Error(`시작 거절(${out.reason})`);
  return out.sessionId;
}
const openTalk = async (childId: string) =>
  open(childId, (await lessonOf(db, "talk")).id);
const openReading = (childId: string) => open(childId, readingLesson);
const close = (sessionId: string) =>
  db
    .update(sessions)
    .set({ status: "aborted", learningDay: TODAY })
    .where(eq(sessions.id, sessionId));

/** 회화 화면이 받는 자료와, 그 자료로 미나와 리오의 영어 한 줄을 청한 결과. */
async function talkSound(childId: string, sessionId: string) {
  pick(childId);
  const area = await readTalkSessionArea({ sessionId }, { db });
  if (area?.area !== "talk") throw new Error("회화가 아니다");
  const view = await loadTalkTtsView({ db, voice: area.voice });
  if (!view) throw new Error("AI 음성 자료가 없다");
  const lines = [];
  for (const teacher of ["mina", "leo"]) {
    const voice = view.voices?.[teacher];
    lines.push(
      await heard({
        text: TALK_TEXT,
        use: "teacher_en",
        lang: "en-US",
        teacher,
        ...(voice === undefined ? {} : { voice }),
        rate: ttsRateOf(TALK_RATE, view.settings.rateFactor),
        kind: "made",
        sessionId,
      }),
    );
  }
  return lines;
}
/** 읽기 수업 화면이 받는 자료와, 화면이 그 자료로 영어와 한국어를 청한 결과. */
async function readingSound(childId: string, sessionId: string) {
  pick(childId);
  const response = await benchOf(db).open(sessionId);
  const text = await response.text();
  expect(response.status, text.slice(0, 200)).toBe(200);
  const { voice } = (JSON.parse(text) as { view: { voice: VoiceLesson } }).view;
  const lesson = { ...voice, lessonId: sessionId };
  return {
    voice,
    lines: [
      await heard(ttsRequestOf({ text: "He runs.", lang: "en" }, lesson)),
      await heard(ttsRequestOf({ text: "달려요.", lang: "ko" }, lesson)),
    ],
  };
}
const change = async (profileId: string, input: unknown) =>
  expect(
    await changeVoiceSettings(
      {
        db,
        familyId: HOME_FAMILY_ID,
        profileId,
        children: [],
        now: NOW,
        today: TODAY,
      },
      input,
    ),
  ).toEqual({ ok: true });
const voiceOf = async (sessionId: string) =>
  (await sessionOf(db, sessionId))?.voice as LessonVoice | null;

beforeAll(async () => {
  stage.kit = fakeKit;
  talk = await setupChildrenDb();
  db = talk.db;
  readingLesson = await insertLesson(db);
  await setHouseholdSetting(db, "lesson.tutor_mode", "on");
  await setHouseholdSetting(db, "tts.mode", "all");
});
afterAll(async () => {
  await talk?.testDb.drop();
});
beforeEach(async () => {
  await newDevice();
  await emptyHousehold(db);
  resetTtsConfigCache(db);
  resetTtsStatusCache(db);
  resetTtsTokenCache();
  const child = (displayName: string, englishName: string, order: number) =>
    addChild(db, {
      displayName,
      englishName,
      startLevels: { reading: 1, talk: 1 },
      order,
    });
  picked = await child("하나", "Hana", 0);
  other = await child("두리", "Duri", 1);
  errors = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

const PLAIN_TALK = [
  [SULAFAT, TALK_RATE],
  [PUCK, TALK_RATE],
];
const PLAIN_READING = [
  [SULAFAT, TALK_RATE],
  [SULAFAT_KO, 1],
];

describe("수업에 닿는 목소리와 말 빠르기", () => {
  it("고른 아이가 다음에 여는 회화와 읽기 수업이 고른 이름과 빠르기로 합성되고, 다른 아이는 그대로다", async () => {
    await change(picked, {
      voices: { mina: "leda", leo: "fenrir" },
      speed: "slow",
    });
    const slow = ttsRateOf(TALK_RATE, 0.85);
    expect(await talkSound(picked, await openTalk(picked))).toEqual([
      ["en-US-Chirp3-HD-Leda", slow],
      ["en-US-Chirp3-HD-Fenrir", slow],
    ]);
    const reading = await readingSound(picked, await openReading(picked));
    expect(reading.lines).toEqual([
      ["en-US-Chirp3-HD-Leda", slow],
      ["ko-KR-Chirp3-HD-Leda", 0.85],
    ]);
    expect(reading.voice).toMatchObject({
      voices: { mina: "leda", leo: "fenrir" },
      speedFactor: 0.85,
    });

    expect(await talkSound(other, await openTalk(other))).toEqual(PLAIN_TALK);
    const plain = await readingSound(other, await openReading(other));
    expect(plain.lines).toEqual(PLAIN_READING);
    // 고르지 않은 수업의 화면 자료에는 새 칸이 없다
    expect(Object.keys(plain.voice).sort()).toEqual([
      "isReady",
      "mode",
      "rates",
    ]);
  });

  it("이미 연 수업은 열 때의 값으로 끝까지 읽고, 다음에 여는 수업이 새 값을 쓴다", async () => {
    await change(picked, { voices: { mina: "aoede" } });
    const talkId = await openTalk(picked);
    const readingId = await openReading(picked);
    expect(await voiceOf(talkId)).toEqual({
      voices: { mina: "aoede" },
      speed: "normal",
    });
    const before = [
      await talkSound(picked, talkId),
      (await readingSound(picked, readingId)).lines,
    ];
    await change(picked, { voices: { mina: "zephyr" }, speed: "fast" });
    expect([
      await talkSound(picked, talkId),
      (await readingSound(picked, readingId)).lines,
    ]).toEqual(before);
    // 나갔다 이어서 하는 것도 같은 수업이다
    expect(await openTalk(picked)).toBe(talkId);

    await close(talkId);
    await close(readingId);
    const fast = ttsRateOf(TALK_RATE, 1.15);
    expect(await talkSound(picked, await openTalk(picked))).toEqual([
      ["en-US-Chirp3-HD-Zephyr", fast],
      [PUCK, fast],
    ]);
    const next = await readingSound(picked, await openReading(picked));
    expect(next.lines).toEqual([
      ["en-US-Chirp3-HD-Zephyr", fast],
      ["ko-KR-Chirp3-HD-Zephyr", 1.15],
    ]);
  });

  it("칸이 빈 지난 수업은 고른 값이 있어도 지금 목소리와 '보통'으로 읽는다", async () => {
    await change(picked, { voices: { mina: "leda" }, speed: "slow" });
    const talkId = await openTalk(picked);
    const readingId = await openReading(picked);
    await db.update(sessions).set({ voice: null });
    expect(await talkSound(picked, talkId)).toEqual(PLAIN_TALK);
    expect((await readingSound(picked, readingId)).lines).toEqual(
      PLAIN_READING,
    );
  });

  it("voice.* 설정이 DB 에 없어도 회화와 읽기 수업이 열린다", async () => {
    const mine = and(like(settings.key, "voice.%"), isNull(settings.profileId));
    const rows = await db.select().from(settings).where(mine);
    expect(rows).toHaveLength(3);
    await db.delete(settings).where(mine);
    try {
      const talkId = await openTalk(picked);
      const readingId = await openReading(picked);
      expect(await voiceOf(talkId)).toBeNull();
      expect(await voiceOf(readingId)).toBeNull();
      expect(errors).toHaveBeenCalledTimes(2);
      expect(await talkSound(picked, talkId)).toEqual(PLAIN_TALK);
      expect((await readingSound(picked, readingId)).lines).toEqual(
        PLAIN_READING,
      );
    } finally {
      await db.insert(settings).values(rows);
    }
  });
});
