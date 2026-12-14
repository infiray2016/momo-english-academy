import "server-only";
// 회화 세션 쪽 AI 음성 자료(읽어 주기 AI 음성 plan 접점 사 · 정한 것 7 · 8 · 어긋남 10, 13절 C223 · C228 · C237 · C255, 묶음 마).
// 세션 쪽 서버 화면이 회화 틀에 넘기는 값 하나다: 켬 여부 · 화면용 설정 · 아는 낱말 글 · 'AI 음성 쉬는 중' · 이름 확인의 면제 이름.
// tts.mode 가 off 이면 없음(null)이라 회화 틀은 고치기 전과 같다(문서 단위 객체 · 감싸개 · 소리 요청이 없다, AC-28n). 키가 하나라도 없으면
// 던진다(조용한 기본값 없음 — plan '적재 순서' 2). 회화 화면 자료(server/conversation/index.ts)는 고치지 않는다(어긋남 10).
// 아는 낱말 글은 vocab 의 낱말 · 활용형과 회화 허용 낱말 · 소리 흉내 말(sounds) · 놀이 · 캐릭터 이름(names)을 빈칸으로 이은 것이다. 소문자로
// 싣되 vocab 에서 대문자인 낱말(요일 · 달 · English · Mr. · I …)과 names 는 시드의 대문자 그대로 싣는다(plan 정한 것 8 — 이름 확인의 대문자
// 면제가 이것으로 선다, names 는 iPad Google 음성 plan '아는 낱말 목록' · 13절 C263). 이 글은 인스턴스마다 한 번 만든다.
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
import { vocab } from "@/db/schema/content";
import { type Db, getDb } from "@/server/db";
import { loadSeedList } from "@/server/seed-lists";
import { rosterOf } from "@/server/teacher";
import { readTtsStatus } from "./status";
import { readTtsSettingRows, type SettingRead } from "./store";

/**
 * 앱 글의 등장인물 이름(13절 C130 — 토리는 읽기 · 쓰기 · 말하기 글의 등장인물이다). 이름 확인의 면제 이름에 명단의 선생님 영어 이름과 함께
 * 넣는다(C255 보완 · 브리프 '마' 행). 사람 이름 글자이고 설계 숫자가 아니다.
 */
export const STORY_CHARACTER_NAMES: readonly string[] = ["Tori"];

/** 이름 확인의 면제 이름 가운데 서버가 아는 몫(호칭은 회화 화면 자료의 englishName 칸이 이미 싣는다). */
export type TalkTtsExempt = Readonly<{
  /** 그 프로필의 영어 이름(호칭이 닉네임이면 호칭과 다르다). */
  englishName: string;
  /** 명단의 선생님 영어 이름과 글의 등장인물 이름. */
  names: readonly string[];
}>;

/** 회화 틀에 넘기는 AI 음성 자료(plan 접점 사). tts.mode off 이면 이 값 대신 null 이다. */
export type TalkTtsView = Readonly<{
  /** tts.mode 가 off 가 아니고 회화 화면의 쓰임(선생님 영어)의 목소리 이름이 명단의 모든 선생님에 있다. 기기 판정은 화면이 한다. */
  on: boolean;
  settings: TtsClientSettings;
  /** 아는 낱말을 빈칸으로 이은 글(on 이 거짓이면 빈 글). */
  knownWords: string;
  /** 'AI 음성 쉬는 중'(tts_status). 참이면 그 수업은 소리를 요청하지 않는다(spec 설계 5 '동안'). */
  resting: boolean;
  exempt: TalkTtsExempt;
}>;

type VocabRow = { word: string; forms: unknown };

/** 첫 글자가 대문자인 낱말(시드의 대문자 그대로 싣는 낱말 — 'Mr.' · 'I' · 'Monday'). */
const startsUpper = (word: string) => /^\p{Lu}/u.test(word);

/** vocab 칸 forms(jsonb)의 글 목록. 배열이 아니면 없음. */
function formsOf(forms: unknown): string[] {
  return Array.isArray(forms)
    ? forms.filter((f): f is string => typeof f === "string")
    : [];
}

/**
 * 아는 낱말 글(순수, plan 정한 것 8): vocab 의 낱말과 활용형, 회화 허용 낱말, 소리 흉내 말(sounds), 놀이 · 캐릭터 이름(names)을 한 번씩 빈칸으로
 * 잇는다. 대문자로 시작하는 vocab 낱말과 names 는 그대로(이름 확인의 대문자 면제 몫), 나머지는 소문자로(첫머리가 아닌 자리의 대문자 꼴은 여전히
 * 걸린다). 같은 낱말이 소문자 꼴과 대문자 꼴로 모두 있으면(may · May) 둘 다 싣는다. 차례는 사전순(같은 시드면 같은 글).
 */
export function knownWordsTextOf({
  vocab: rows,
  allowed,
  sounds = [],
  names = [],
}: {
  vocab: readonly VocabRow[];
  allowed: readonly string[];
  sounds?: readonly string[] | undefined;
  names?: readonly string[] | undefined;
}): string {
  const words = new Set<string>();
  const add = (word: string, keepCase: boolean) => {
    const trimmed = word.trim();
    if (trimmed === "") return;
    words.add(
      keepCase && startsUpper(trimmed) ? trimmed : trimmed.toLowerCase(),
    );
  };
  for (const row of rows) {
    add(row.word, true);
    for (const form of formsOf(row.forms)) add(form, true);
  }
  for (const word of allowed) add(word, false);
  for (const word of sounds) add(word, false);
  for (const word of names) add(word, true);
  return [...words].sort().join(" ");
}

/**
 * 회화 틀의 AI 음성 자료(순수): tts.mode off 이면 null. 아니면 켬 여부(화면 쓰임의 목소리가 다 있는가)와 화면용 설정 · 아는 낱말(켬일 때만) ·
 * 쉬는 중 · 면제 이름. 키가 없거나 꼴이 틀리면 던진다(ttsSettingsFrom).
 */
export function talkTtsViewOf({
  read,
  roster,
  resting,
  knownWords,
  englishName,
}: {
  read: SettingRead;
  roster: readonly (TtsRosterTeacher & { nameEn: string })[];
  resting: boolean;
  /** 켬일 때만 부른다(off · 목소리 없음이면 아는 낱말을 만들지 않는다). */
  knownWords: () => string;
  englishName: string;
}): TalkTtsView | null {
  const settings = ttsSettingsFrom(read);
  if (settings.mode === "off") return null;
  const on = screenVoicesReady(TALK_SCREEN_USES, {
    family: settings.voiceFamily,
    roster,
    materialVoice: settings.materialVoice,
  });
  return {
    on,
    settings: ttsClientSettingsOf(settings),
    knownWords: on ? knownWords() : "",
    resting,
    exempt: {
      englishName,
      names: [...roster.map((t) => t.nameEn), ...STORY_CHARACTER_NAMES],
    },
  };
}

/** 인스턴스마다 한 번 만든 아는 낱말 글(DB 연결마다 — 시험 DB 가 바뀌어도 섞이지 않게). */
const knownWordsCache = new WeakMap<object, string>();

async function knownWordsOf(db: Db): Promise<string> {
  const cached = knownWordsCache.get(db);
  if (cached !== undefined) return cached;
  const rows = await db
    .select({ word: vocab.word, forms: vocab.forms })
    .from(vocab);
  const lists = loadSeedList("talkAllowedWords");
  const text = knownWordsTextOf({
    vocab: rows,
    allowed: lists.allowed,
    sounds: lists.sounds,
    names: lists.names,
  });
  knownWordsCache.set(db, text);
  return text;
}

/**
 * 세션 쪽 서버 화면이 부른다: tts.mode 를 먼저 보고 off 이면 그 밖을 읽지 않고 null(질의는 설정 한 번). 아니면 설정 키 전부 · 명단 ·
 * 'AI 음성 쉬는 중'을 읽고, 켬이면 아는 낱말 글(인스턴스마다 한 번)을 싣는다.
 */
export async function loadTalkTtsView(
  { englishName }: { englishName: string },
  deps: {
    db?: Db;
    roster?: () => readonly (TtsRosterTeacher & { nameEn: string })[];
  } = {},
): Promise<TalkTtsView | null> {
  const db = deps.db ?? getDb();
  const read = await readTtsSettingRows(db);
  if (ttsModeFrom(read) === "off") return null;
  const roster = (deps.roster ?? rosterOf)();
  const status = await readTtsStatus(db);
  const view = talkTtsViewOf({
    read,
    roster,
    resting: status.resting,
    knownWords: () => "",
    englishName,
  });
  if (view === null || !view.on) return view;
  return { ...view, knownWords: await knownWordsOf(db) };
}

/** 시험이 인스턴스 메모리를 비울 때 쓴다. */
export function resetKnownWordsCache(db: Db): void {
  knownWordsCache.delete(db);
}
