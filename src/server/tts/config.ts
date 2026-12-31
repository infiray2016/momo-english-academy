import "server-only";
// 회화 세션 쪽 AI 음성 자료(읽어 주기 AI 음성 plan 접점 사 · 정한 것 7 · 어긋남 10, 13절 C223 · C228 · C255, 묶음 마).
// 세션 쪽 서버 화면이 회화 틀에 넘기는 값 하나다: 켬 여부 · 화면용 설정 · 'AI 음성 쉬는 중'. 보내기 전 이름 확인의 재료(아는 낱말 글 · 면제
// 이름)는 13절 C265 로 걷어 싣지 않는다. tts.mode 가 off 이면 없음(null)이라 회화 틀은 고치기 전과 같다(문서 단위 객체 · 감싸개 · 소리 요청이
// 없다, AC-28n). 키가 하나라도 없으면 던진다(조용한 기본값 없음 — plan '적재 순서' 2). 회화 화면 자료(server/conversation/index.ts)는 고치지
// 않는다(어긋남 10).
import type { Area } from "@/core/seed/structure";
import type { VoiceUse } from "@/core/teacher/voice";
import type { LessonVoice } from "@/core/tts/choice";
import { ttsSessionOn } from "@/core/tts/session";
import {
  TTS_SESSION_FROM_LEVEL_KEY,
  type TtsClientSettings,
  ttsClientSettingsOf,
  ttsModeFrom,
  ttsSessionFromLevelOf,
  ttsSettingsFrom,
} from "@/core/tts/settings";
import {
  SESSION_SCREEN_USES,
  screenVoicesReady,
  TALK_SCREEN_USES,
  type TtsRosterTeacher,
} from "@/core/tts/voice";
import { type Db, getDb } from "@/server/db";
import { householdTeacher, rosterOf } from "@/server/teacher";
import { readLessonVoice } from "./choice";
import { readTtsStatus } from "./status";
import { readTtsSettingRows, type SettingRead } from "./store";

/** 회화 틀에 넘기는 AI 음성 자료(plan 접점 사). tts.mode off 이면 이 값 대신 null 이다. */
export type TalkTtsView = Readonly<{
  /** tts.mode 가 off 가 아니고 회화 화면의 쓰임(선생님 영어)의 목소리 이름이 명단의 모든 선생님에 있다. 기기 판정은 화면이 한다. */
  on: boolean;
  settings: TtsClientSettings;
  /** 'AI 음성 쉬는 중'(tts_status). 참이면 그 수업은 소리를 요청하지 않는다(spec 설계 5 '동안'). */
  resting: boolean;
  /** 부모가 고른 목소리(선생님 키 → 후보의 key, 13절 C362). 고른 것이 없으면 이 칸이 없다. */
  voices?: Readonly<Record<string, string>>;
}>;

/**
 * 회화 틀의 AI 음성 자료(순수): tts.mode off 이면 null. 아니면 켬 여부(화면 쓰임의 목소리가 다 있는가)와 화면용 설정 · 쉬는 중. 키가 없거나
 * 꼴이 틀리면 던진다(ttsSettingsFrom).
 */
export function talkTtsViewOf({
  read,
  roster,
  resting,
  voice = null,
  uses = TALK_SCREEN_USES,
}: {
  read: SettingRead;
  roster: readonly TtsRosterTeacher[];
  resting: boolean;
  voice?: LessonVoice | null | undefined;
  /** 화면이 쓰는 쓰임(없으면 회화의 것). */
  uses?: readonly VoiceUse[];
}): TalkTtsView | null {
  const settings = ttsSettingsFrom(read);
  if (settings.mode === "off") return null;
  const on = screenVoicesReady(uses, {
    family: settings.voiceFamily,
    roster,
    materialVoice: settings.materialVoice,
  });
  const { voices = {}, speed } = voice ?? {};
  return {
    on,
    settings: ttsClientSettingsOf(settings, speed),
    resting,
    ...(Object.keys(voices).length === 0 ? {} : { voices }),
  };
}

/**
 * 세션 쪽 서버 화면이 부른다: tts.mode 를 먼저 보고 off 이면 그 밖을 읽지 않고 null(질의는 설정 한 번). 아니면 설정 키 전부 · 명단 ·
 * 'AI 음성 쉬는 중'을 읽는다. voice 는 그 수업에 적힌 목소리와 말 빠르기다.
 */
export async function loadTalkTtsView(
  deps: {
    db?: Db;
    roster?: () => readonly TtsRosterTeacher[];
    voice?: LessonVoice | null;
  } = {},
): Promise<TalkTtsView | null> {
  const db = deps.db ?? getDb();
  const read = await readTtsSettingRows(db);
  if (ttsModeFrom(read) === "off") return null;
  const roster = (deps.roster ?? rosterOf)();
  const status = await readTtsStatus(db);
  return talkTtsViewOf({
    read,
    roster,
    resting: status.resting,
    voice: deps.voice,
  });
}

/** 말하기 · 쓰기 세션에 넘기는 AI 음성 자료(13절 C378 (2)). teacherKey 는 고른 선생님이고, 고르기 전이면 명단의 첫 선생님이다(회화와 같음). */
export type SessionTtsView = TalkTtsView & Readonly<{ teacherKey: string }>;

/**
 * 말하기 · 쓰기 세션의 AI 음성 자료. 걸지 않는 때(그 밖 영역 · tts.session_from_level 아래 단계 · 행이 없음 · tts.mode off)에는 null 이고 세션은 기기
 * 음성으로 읽는다. 읽기 세션은 질의도 하지 않는다. 읽지 못해도 던지지 않고 null 이다: 목소리 때문에 수업이 열리지 않는 일이 없게 한다. on 은 회화와
 * 달리 한국어 목소리까지 본다. 목소리와 말 빠르기는 지금 고른 값(readLessonVoice)이다.
 */
export async function loadSessionTtsView(
  { area, level, profileId }: { area: Area; level: number; profileId: string },
  deps: {
    db?: Db;
    roster?: () => readonly TtsRosterTeacher[];
    /** 고른 선생님(없으면 고르기 전). 거는 수업에서만 읽는다. */
    teacher?: () => Promise<{ key: string } | null>;
  } = {},
): Promise<SessionTtsView | null> {
  if (area !== "speaking" && area !== "writing") return null;
  try {
    const db = deps.db ?? getDb();
    const read = await readTtsSettingRows(db);
    const from = ttsSessionFromLevelOf(read(TTS_SESSION_FROM_LEVEL_KEY));
    if (!ttsSessionOn({ area, level }, from) || ttsModeFrom(read) === "off")
      return null;
    const roster = (deps.roster ?? rosterOf)();
    const [status, voice, teacher] = await Promise.all([
      readTtsStatus(db),
      readLessonVoice({ db, profileId }),
      (deps.teacher ?? householdTeacher)(),
    ]);
    const teacherKey = teacher?.key ?? roster[0]?.key;
    if (teacherKey === undefined) return null;
    const view = talkTtsViewOf({
      read,
      roster,
      resting: status.resting,
      voice,
      uses: SESSION_SCREEN_USES,
    });
    return view && { ...view, teacherKey };
  } catch (error) {
    console.error(
      `세션 AI 음성 자료 읽기 실패(${error instanceof Error ? error.name : "Error"})`,
    );
    return null;
  }
}
