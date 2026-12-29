import "server-only";
// 회화 세션 쪽 AI 음성 자료(읽어 주기 AI 음성 plan 접점 사 · 정한 것 7 · 어긋남 10, 13절 C223 · C228 · C255, 묶음 마).
// 세션 쪽 서버 화면이 회화 틀에 넘기는 값 하나다: 켬 여부 · 화면용 설정 · 'AI 음성 쉬는 중'. 보내기 전 이름 확인의 재료(아는 낱말 글 · 면제
// 이름)는 13절 C265 로 걷어 싣지 않는다. tts.mode 가 off 이면 없음(null)이라 회화 틀은 고치기 전과 같다(문서 단위 객체 · 감싸개 · 소리 요청이
// 없다, AC-28n). 키가 하나라도 없으면 던진다(조용한 기본값 없음 — plan '적재 순서' 2). 회화 화면 자료(server/conversation/index.ts)는 고치지
// 않는다(어긋남 10).
import type { LessonVoice } from "@/core/tts/choice";
import {
  type TtsClientSettings,
  ttsClientSettingsOf,
  ttsModeFrom,
  ttsSettingsFrom,
} from "@/core/tts/settings";
import {
  screenVoicesReady,
  TALK_SCREEN_USES,
  type TtsRosterTeacher,
} from "@/core/tts/voice";
import { type Db, getDb } from "@/server/db";
import { rosterOf } from "@/server/teacher";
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
}: {
  read: SettingRead;
  roster: readonly TtsRosterTeacher[];
  resting: boolean;
  voice?: LessonVoice | null | undefined;
}): TalkTtsView | null {
  const settings = ttsSettingsFrom(read);
  if (settings.mode === "off") return null;
  const on = screenVoicesReady(TALK_SCREEN_USES, {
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
