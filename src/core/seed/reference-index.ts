// 규격 파일 묶음과 정합(plan-p04b '규격 파일 정합'). 규격 파일을 읽기 좋은 꼴로 묶어(index) 칸 검사(P4b · P4c)에 내주고,
// 규격 파일끼리 맞는지를 본다. 정합 위반은 모두 오류다(plan-p04a 정할 것 ㄹ). DB 없는 순수 함수다.
// Zod 규격에서 깨진 규격 파일은 넘기지 않는다(Partial). 빠진 파일을 쓰는 정합 검사는 건너뛰고, P4c 가 '규격 파일 오류로 건너뜀'을 보고한다.

import {
  KO_ASK_REPLY_MAX_CHARS_KEY,
  koAskReplyMaxCharsSchema,
} from "@/core/conversation/ko-ask";
import { checkTalkLists } from "@/core/seed/check-talk-lists";
import {
  checkTeacherNamesInSpecs,
  checkTeacherRoster,
  type TeacherNames,
  teacherNamesOf,
} from "@/core/seed/check-teacher";
import { checkTalkWaitLines } from "@/core/seed/check-wait-lines";
import type { SeedIssue } from "@/core/seed/issue";
import type {
  ForbiddenFile,
  FormEntry,
  GrammarTermsFile,
  HomophonesFile,
  ImageEntry,
  ImagesFile,
  LevelSpec,
  LevelSpecsFile,
  ListFormsFile,
  MetaSentencesFile,
  ModelPricesFile,
  SettingRow,
  SettingsFile,
  SoundAlikesFile,
  TalkAllowedWordsFile,
  TalkCueLinesFile,
  TalkKoHelpLinesFile,
  TalkMadeUpPhrasesFile,
  TalkShortLinesFile,
  TalkSituationLinesFile,
  TalkWaitLinesFile,
  UnitSpec,
  UnitSpecsFile,
  VocabEntry,
  VocabFile,
} from "@/core/seed/schema/reference";
import type { TeachersFile } from "@/core/seed/schema/teachers";
import {
  ALPHABET_UNIT,
  type Area,
  BAND_NAMES,
  bandKey,
  bandOf,
  cefrOf,
  FRAME_TASK,
  GOAL_AREA_PREFIX,
  GOAL_NEEDS_BY_AREA,
  isAlphabetUnit,
  isLevel,
  LEVEL_MAX,
  LEVEL_MIN,
  SEED_FILES,
  type SeedFileName,
  TALK_SPEC_SEGMENTS,
  TEACHER_GREETING_LEVEL,
  UNITS_PER_LEVEL,
} from "@/core/seed/structure";
import { buildLexicon, type Lexicon } from "@/core/seed/text";
import {
  type Allocation,
  allocateUnit,
  checkFrameRelations,
  resolveUnitFrame,
  type UnitFrame,
} from "@/core/vocab/allocate";

/** 검사 결과 하나 — 정의는 잎 모듈 issue.ts(가져오기 순환을 끊으려고 옮김). */
export type { SeedIssue };

/** 규격 파일 열(이름은 `SEED_FILES` 의 열쇠와 같다). */
export type ReferenceFiles = {
  settings: SettingsFile;
  levelSpecs: LevelSpecsFile;
  unitSpecs: UnitSpecsFile;
  vocab: VocabFile;
  images: ImagesFile;
  modelPrices: ModelPricesFile;
  homophones: HomophonesFile;
  forbidden: ForbiddenFile;
  forms: ListFormsFile;
  metaSentences: MetaSentencesFile;
  /** 회화 앱 맞장구 목록(회화 plan 정한 것 20). */
  talkWaitLines: TalkWaitLinesFile;
  teachers: TeachersFile;
  /** 회화 1~3단계 시드 목록 넷('AI 몫 넓힘' plan 정한 것 5). 목록 검사는 check-talk-lists(06:187). */
  talkCueLines: TalkCueLinesFile;
  talkSituationLines: TalkSituationLinesFile;
  talkAllowedWords: TalkAllowedWordsFile;
  talkMadeUpPhrases: TalkMadeUpPhrasesFile;
  /** 회화 다시 말할 차례의 짧은 말(C213 · iPad 버리는 듣기 plan 정한 것 6). 검사는 같은 check-talk-lists. */
  talkShortLines: TalkShortLinesFile;
  /** 회화 들은 글 귀띔의 소리가 가까운 낱말(C217 (1)). 검사는 같은 check-talk-lists. */
  soundAlikes: SoundAlikesFile;
  /** 한국어 도움 대신 줄(수업 안 한국어로 묻기 plan 정한 것 15). 검사는 같은 check-talk-lists. */
  talkKoHelpLines: TalkKoHelpLinesFile;
  /**
   * 문법 용어 목록(델타 spec 2026-10-29 설계 7, `GRAMMAR_TERMS_FILE`). 규격 파일 열(SEED_FILES) 밖의 선택 파일이라
   * 없어도 규격 파일 오류가 아니고, teach 가 있는 수업 칸만 '목록 없음'으로 막는다.
   */
  grammarTerms?: GrammarTermsFile;
};

/** 검증기가 읽는 구간 키 9종(12절, plan-p04a '설정값 시드'). talk.prep_words 는 회화 카드 짧은 준비 낱말 수(C189). */
export const BAND_SETTING_PREFIXES = [
  "unit.vocab_count",
  "unit.new_words_per_lesson",
  "unit.regular_lessons",
  "unit.min_lessons",
  "unit.max_remedial",
  "seed.remedial_per_unit",
  "seed.remedial_coverage",
  "seed.topic_variants",
  "talk.prep_words",
] as const;
/** 검증기가 읽는 하나짜리 키 14(12절). talk.required_max_ratio 는 회화 필수 질문 상한(C189). */
export const SINGLE_SETTING_KEYS = [
  "unit.vocab_mastery",
  "seed.max_offband_ratio",
  "seed.complete_through_level",
  "level.test_items",
  "level.test_items_per_session",
  "level.test_forms",
  "placement.items_per_level",
  "talk.more_talk_turns",
  "talk.said_ratio",
  "talk.known_days",
  "talk.required_max_ratio",
  "writing.rule_check_until_level",
  "writing.light_check_until_level",
  "writing.split_from_level",
] as const;
/** 검증기가 읽는 50 키. */
export const REQUIRED_SETTING_KEYS: readonly string[] = [
  ...BAND_SETTING_PREFIXES.flatMap((prefix) =>
    BAND_NAMES.map((band) => bandKey(prefix, band)),
  ),
  ...SINGLE_SETTING_KEYS,
];

export type WritingShape = "items" | "guided" | "composition";
/** 학습 요소 범위를 고르는 자리: 수업이면 단원 번호, 단계 평가 · 배치면 'test', 토리 이야기면 'story'(정할 것 ㅅ). */
export type FormScope = number | "test" | "story";

export type ReferenceIndex = {
  /**
   * 칸 검사를 돌릴 수 있는가: 설정값 정합(`settings`)이 통과하고 settings · level-specs · unit-specs · vocab 이 있다.
   * 거짓이면 칸 검사는 `reference-not-ready` 한 건만 내고 멈춘다(P4b 검토 M-1).
   */
  ready: boolean;
  /** 설정값 읽기. 키가 없거나 수가 아니면 예외(정합 `settings` 오류가 먼저 잡는다). */
  num(key: string): number;
  /** 설정값 그대로(없으면 undefined). 필수 키 밖의 키(가르치는 수업 lesson.* 등)를 읽는 칸 검사가 쓴다. */
  setting(key: string): SettingRow["value"] | undefined;
  /** 문법 용어 목록(선택 파일, 없으면 undefined). */
  grammarTerms: GrammarTermsFile | undefined;
  /** 단원 목표가 있어야 하는 단계(seed.goals_required_levels). 없거나 수 목록이 아니면 undefined(기본값을 쓰지 않는다). */
  goalsRequiredLevels(): readonly number[] | undefined;
  levelSpec(area: Area, level: number): LevelSpec | undefined;
  unitSpec(area: Area, level: number, unit: number): UnitSpec | undefined;
  /** 그 (영역, 단계)의 단원 규격(단원 번호 차례, 알파벳 단원 0 포함). */
  unitsOf(area: Area, level: number): UnitSpec[];
  lexicon: Lexicon;
  vocab: ReadonlyMap<string, VocabEntry>;
  images: ReadonlyMap<string, ImageEntry>;
  forms: readonly FormEntry[];
  forbidden: ForbiddenFile;
  homophones: HomophonesFile;
  metaSentences: MetaSentencesFile;
  /** '선생님 이름' 검사가 막는 이름(옛 이름 Tori · 토리 + 명단 이름, 6.4 · C130). 명단이 없거나 깨졌으면 옛 이름만. */
  teacherNames: TeacherNames;
  /** 지어낸 경험 꼴(lists/talk-made-up-phrases.json, 06:187 (4) — 1~3단계 카드의 안전한 대사 검사). 파일이 없으면 빈 목록. */
  talkMadeUpPhrases: readonly string[];
  /** 단원 틀(그 단계 규격 · 단원 규격 · 설정값이 있을 때). */
  frame(area: Area, level: number, unit: number): UnitFrame | undefined;
  /** 단원 배정표(단원 틀이 있을 때). */
  allocation(area: Area, level: number, unit: number): Allocation | undefined;
  /** 그 자리에서 쓸 수 있는 형태 id(3.6 · 정할 것 ㅅ · C64 (1)): 앞 단계 전부 + 같은 단계의 앞 단원까지 + 이번 단원. 쓰기는 writing 차례, 나머지는 rst 차례. 차례가 null 인 형태는 늘 범위 밖. */
  allowedForms(area: Area, level: number, scope: FormScope): Set<string>;
  /** 쓰기 단계의 모양(writing.rule_check_until_level · light_check_until_level · split_from_level). */
  writingShape(level: number): WritingShape;
};

const EMPTY_FORBIDDEN: ForbiddenFile = {
  words: { en: [], ko: [] },
  patterns: [],
};

function writingShapeOf(
  level: number,
  num: (key: string) => number,
): WritingShape {
  if (level <= num("writing.rule_check_until_level")) return "items";
  if (level <= num("writing.light_check_until_level")) return "guided";
  return "composition";
}

/**
 * 목표 tasks 가 들 수 있는 그 영역 · 단계 과제 유형(평가 spec 2절 '목표 꼴'): 단계 평가 testMix 유형과 수업 문항 유형
 * (읽기 문항 mix · 쓰기 itemTypes · 문장 틀 · 말하기 따라 말하기 · 듣기 · 질문). 회화와 규격이 없는 자리는 undefined(보지 않음).
 */
function goalTaskTypes(spec: LevelSpec | undefined): string[] | undefined {
  if (!spec || spec.area === "talk") return undefined;
  const out = new Set<string>(Object.keys(spec.testMix ?? {}));
  if (spec.area === "reading")
    for (const [t, n] of Object.entries(
      spec.questions.mix as Record<string, number>,
    ))
      if (n > 0) out.add(t);
  if (spec.area === "writing" && spec.amount.kind === "items")
    for (const t of spec.amount.itemTypes) out.add(t);
  if (spec.area === "writing" && spec.amount.kind === "guided")
    out.add(FRAME_TASK);
  if (spec.area === "speaking") {
    if (spec.repeat.words + spec.repeat.sentences > 0) out.add("repeat");
    if (spec.listening.items > 0) out.add("listening");
    if (spec.questions.count > 0) out.add("question");
  }
  return [...out];
}

/** 규격 파일을 묶고 정합을 본다. 빠진 파일 이름은 `missing` 에 낸다. */
export function buildReferenceIndex(files: Partial<ReferenceFiles>): {
  index: ReferenceIndex;
  issues: SeedIssue[];
  missing: SeedFileName[];
} {
  const missing = (Object.keys(SEED_FILES) as SeedFileName[]).filter(
    (name) => files[name] === undefined,
  );
  const settingRows = files.settings?.settings ?? [];
  const levelSpecs = files.levelSpecs?.levelSpecs ?? [];
  const unitSpecs = files.unitSpecs?.unitSpecs ?? [];
  const vocabList = files.vocab?.vocab ?? [];
  const imageList = files.images?.images ?? [];
  const forms = files.forms?.forms ?? [];

  const settingMap = new Map(settingRows.map((row) => [row.key, row.value]));
  const num = (key: string): number => {
    const value = settingMap.get(key);
    if (typeof value !== "number") {
      throw new Error(`설정값 ${key} 가 없거나 수가 아니다`);
    }
    return value;
  };
  const vocab = new Map(vocabList.map((v) => [v.word, v]));
  const lexicon = buildLexicon(vocabList);
  const images = new Map(imageList.map((i) => [i.key, i]));
  const levelSpecMap = new Map(
    levelSpecs.map((s) => [`${s.area}:${s.level}`, s]),
  );
  const unitSpecMap = new Map(
    unitSpecs.map((u) => [`${u.area}:${u.level}:${u.unit}`, u]),
  );

  const issues: SeedIssue[] = [];
  const issue = (
    rule: string,
    file: string,
    path: string,
    message: string,
  ): void => {
    issues.push({ rule, severity: "error", message, file, path });
  };

  // ── settings ──
  let settingsOk = files.settings !== undefined;
  if (files.settings) {
    for (const key of REQUIRED_SETTING_KEYS) {
      const at = settingRows.findIndex((row) => row.key === key);
      if (at < 0) {
        issue(
          "settings",
          SEED_FILES.settings,
          "settings",
          `설정값 ${key} 가 없다`,
        );
        settingsOk = false;
      } else if (typeof settingRows[at]?.value !== "number") {
        issue(
          "settings",
          SEED_FILES.settings,
          `settings.${at}.value`,
          `설정값 ${key} 가 수가 아니다`,
        );
        settingsOk = false;
      }
    }
    if (settingsOk) {
      const rule = num("writing.rule_check_until_level");
      const light = num("writing.light_check_until_level");
      const split = num("writing.split_from_level");
      if (!(rule < light && light + 1 === split)) {
        issue(
          "settings",
          SEED_FILES.settings,
          "settings",
          `쓰기 모양 경계가 맞지 않는다: rule_check ${rule} < light_check ${light}, light_check + 1 = split ${split} 이어야 한다`,
        );
        settingsOk = false;
      }
      // 완전성 범위의 마지막 단계는 단계 1~12 정수다(P4c 검토 M-2, 12절 seed.complete_through_level).
      const through = num("seed.complete_through_level");
      if (!isLevel(through)) {
        issue(
          "settings",
          SEED_FILES.settings,
          "settings",
          `seed.complete_through_level ${through} 이 단계 ${LEVEL_MIN}~${LEVEL_MAX} 정수가 아니다`,
        );
        settingsOk = false;
      }
    }
  }

  const frameCache = new Map<string, UnitFrame | undefined>();
  const frame = (
    area: Area,
    level: number,
    unit: number,
  ): UnitFrame | undefined => {
    const key = `${area}:${level}:${unit}`;
    if (frameCache.has(key)) return frameCache.get(key);
    const spec = levelSpecMap.get(`${area}:${level}`);
    const unitSpec = unitSpecMap.get(key);
    const value =
      settingsOk && spec && unitSpec
        ? resolveUnitFrame({
            area,
            level,
            unit,
            levelSpec: spec,
            settings: num,
            unitWordCount: unitSpec.words.length,
          })
        : undefined;
    frameCache.set(key, value);
    return value;
  };
  const allocationCache = new Map<string, Allocation | undefined>();
  const allocation = (
    area: Area,
    level: number,
    unit: number,
  ): Allocation | undefined => {
    const key = `${area}:${level}:${unit}`;
    if (allocationCache.has(key)) return allocationCache.get(key);
    const unitFrame = frame(area, level, unit);
    const unitSpec = unitSpecMap.get(key);
    const value =
      unitFrame && unitSpec
        ? allocateUnit({
            words: unitSpec.words,
            k: unitFrame.k,
            regularLessons: unitFrame.regularLessons,
            minLessonsSetting: unitFrame.minLessonsSetting,
          })
        : undefined;
    allocationCache.set(key, value);
    return value;
  };

  // ── frame-*(3.2 관계 표) ──
  if (settingsOk && files.levelSpecs) {
    for (const v of checkFrameRelations({ settings: num, levelSpecs })) {
      const at =
        v.area === undefined
          ? -1
          : levelSpecs.findIndex(
              (s) => s.area === v.area && s.level === v.level,
            );
      if (at < 0) issue(v.rule, SEED_FILES.settings, "settings", v.message);
      else
        issue(
          v.rule,
          SEED_FILES.levelSpecs,
          `levelSpecs.${at}.${v.rule === "frame-talk-required" ? "targetTurns" : "frame"}`,
          v.message,
        );
    }
  }

  // ── reference-image(5절 vocab · images) ──
  if (files.vocab && files.images) {
    vocabList.forEach((entry, i) => {
      if (entry.imageKey === undefined) return;
      const image = images.get(entry.imageKey);
      if (!image) {
        issue(
          "reference-image",
          SEED_FILES.vocab,
          `vocab.${i}.imageKey`,
          `${entry.word} 의 그림 키 ${entry.imageKey} 가 그림 카탈로그에 없다`,
        );
      } else if (image.word !== entry.word) {
        issue(
          "reference-image",
          SEED_FILES.vocab,
          `vocab.${i}.imageKey`,
          `그림 ${entry.imageKey} 의 단어가 ${image.word} 라 ${entry.word} 와 다르다`,
        );
      }
    });
    const seenKeys = new Set<string>();
    imageList.forEach((image, i) => {
      if (seenKeys.has(image.key)) {
        issue(
          "reference-image",
          SEED_FILES.images,
          `images.${i}.key`,
          `그림 키 ${image.key} 가 겹친다`,
        );
      }
      seenKeys.add(image.key);
      if (!vocab.has(image.word)) {
        issue(
          "reference-image",
          SEED_FILES.images,
          `images.${i}.word`,
          `그림 ${image.key} 의 단어 ${image.word} 가 vocab 에 없다`,
        );
      }
    });
  }

  // ── reference-level-spec(3.1 · 3.2 · 3.3 · 5절) ──
  const seenLevelSpecs = new Set<string>();
  levelSpecs.forEach((spec, i) => {
    const at = `levelSpecs.${i}`;
    const key = `${spec.area}:${spec.level}`;
    if (seenLevelSpecs.has(key)) {
      issue(
        "reference-level-spec",
        SEED_FILES.levelSpecs,
        at,
        `${spec.area} ${spec.level}단계 규격이 겹친다`,
      );
    }
    seenLevelSpecs.add(key);
    if (spec.band !== bandOf(spec.level) || spec.cefr !== cefrOf(spec.level)) {
      issue(
        "reference-level-spec",
        SEED_FILES.levelSpecs,
        at,
        `${spec.area} ${spec.level}단계의 구간 · CEFR(${spec.band} · ${spec.cefr})이 ${bandOf(spec.level)} · ${cefrOf(spec.level)} 와 다르다`,
      );
    }
    if (spec.area === "talk") {
      // 시드 파일의 회화 행은 새 꼴 네 토막을 그 차례대로 둔다(C189). 옛 칸(오늘 쓸 말 · 말해 보기 토막 · turns · questions · twoAnswers)과
      // choices · koExplainFromStuck 빠짐은 단계 규격 스키마가 먼저 거부한다(묶음 12 — 필수 칸).
      if (
        spec.segments.length !== TALK_SPEC_SEGMENTS.length ||
        spec.segments.some((s, j) => s !== TALK_SPEC_SEGMENTS[j])
      )
        issue(
          "level-spec-talk-v1",
          SEED_FILES.levelSpecs,
          at,
          `회화 ${spec.level}단계 규격의 토막이 새 꼴 차례가 아니다(segments [${spec.segments.join(", ")}]) — segments [${TALK_SPEC_SEGMENTS.join(", ")}] 로 바꾼다(C189)`,
        );
      return;
    }
    if (spec.area !== "writing" || !settingsOk) return;
    const shape = writingShapeOf(spec.level, num);
    if (spec.amount.kind !== shape) {
      issue(
        "reference-level-spec",
        SEED_FILES.levelSpecs,
        `${at}.amount.kind`,
        `쓰기 ${spec.level}단계 분량 모양이 ${spec.amount.kind} 라 ${shape} 와 다르다`,
      );
    }
    const split = num("writing.split_from_level");
    if (spec.level >= split && !spec.frame) {
      issue(
        "reference-level-spec",
        SEED_FILES.levelSpecs,
        `${at}.frame`,
        `쓰기 ${spec.level}단계 규격에 단원 틀(frame)이 없다`,
      );
    }
    if (spec.level < split && spec.frame) {
      issue(
        "reference-level-spec",
        SEED_FILES.levelSpecs,
        `${at}.frame`,
        `쓰기 ${spec.level}단계는 단원 틀(frame)을 두지 않는다(writing.split_from_level ${split} 부터)`,
      );
    }
  });

  // ── reference-unit-spec · reference-unit-word-dup(3.2 · 3.4 · 5절) ──
  const seenUnits = new Set<string>();
  const unitOfWord = new Map<string, string>();
  unitSpecs.forEach((spec, i) => {
    const at = `unitSpecs.${i}`;
    const label = `${spec.area} ${spec.level}단계 단원 ${spec.unit}`;
    const key = `${spec.area}:${spec.level}:${spec.unit}`;
    if (seenUnits.has(key)) {
      issue(
        "reference-unit-spec",
        SEED_FILES.unitSpecs,
        at,
        `${label} 규격이 겹친다`,
      );
    }
    seenUnits.add(key);
    const alphabet = spec.unit === ALPHABET_UNIT.unit;
    if (alphabet && !isAlphabetUnit(spec.area, spec.level, spec.unit)) {
      issue(
        "reference-unit-spec",
        SEED_FILES.unitSpecs,
        `${at}.unit`,
        `단원 ${ALPHABET_UNIT.unit}(알파벳 · 소리 단원)은 ${ALPHABET_UNIT.areas.join(" · ")} ${ALPHABET_UNIT.level}단계에만 있다: ${label}`,
      );
    }
    if (!alphabet && settingsOk) {
      const expected = num(bandKey("unit.vocab_count", bandOf(spec.level)));
      if (spec.words.length !== expected) {
        issue(
          "reference-unit-spec",
          SEED_FILES.unitSpecs,
          `${at}.words`,
          `${label} 단원 단어가 ${spec.words.length}개라 unit.vocab_count ${expected} 와 다르다`,
        );
      }
    }
    spec.words.forEach((word, j) => {
      const entry = vocab.get(word);
      if (files.vocab && !entry) {
        issue(
          "reference-unit-spec",
          SEED_FILES.unitSpecs,
          `${at}.words.${j}`,
          `${label} 단원 단어 ${word} 가 vocab 에 없다`,
        );
      }
      if (entry) {
        const levelOk = alphabet
          ? entry.level <= ALPHABET_UNIT.level
          : entry.level === spec.level;
        if (!levelOk) {
          issue(
            "reference-unit-spec",
            SEED_FILES.unitSpecs,
            `${at}.words.${j}`,
            `${label} 단원 단어 ${word} 의 단계 어휘 범위가 ${entry.level} 이다(단원 단계 ${spec.level})`,
          );
        }
      }
      const dupKey = `${spec.area}:${word}`;
      const first = unitOfWord.get(dupKey);
      if (first !== undefined && first !== key) {
        issue(
          "reference-unit-word-dup",
          SEED_FILES.unitSpecs,
          `${at}.words.${j}`,
          `${spec.area} 영역에서 ${word} 가 두 단원(${first.split(":").slice(1).join("단계 단원 ")} · ${spec.level}단계 단원 ${spec.unit})의 단원 단어다`,
        );
      } else if (first === undefined) {
        unitOfWord.set(dupKey, key);
      }
    });
  });

  // ── reference-forms(3.6) ──
  forms.forEach((form, i) => {
    for (const order of ["rst", "writing"] as const) {
      const at = form.introducedAt[order];
      if (!at) continue;
      if (
        !isLevel(at.level) ||
        !Number.isInteger(at.unit) ||
        at.unit < 1 ||
        at.unit > UNITS_PER_LEVEL
      ) {
        issue(
          "reference-forms",
          SEED_FILES.forms,
          `forms.${i}.introducedAt.${order}`,
          `형태 ${form.id} 의 ${order} 차례 자리(${at.level}단계 단원 ${at.unit})가 단계 ${LEVEL_MIN}~${LEVEL_MAX} · 단원 1~${UNITS_PER_LEVEL} 밖이다`,
        );
      }
    }
  });

  // ── 회화 선생님 명단(6.4 명단 자료, C130) ──
  if (files.teachers) {
    const greeting = levelSpecMap.get(`talk:${TEACHER_GREETING_LEVEL}`);
    issues.push(
      ...checkTeacherRoster(files.teachers, {
        lexicon,
        forbidden: files.forbidden ?? EMPTY_FORBIDDEN,
        ...(greeting ? { greetingMaxWords: greeting.sentenceMaxWords } : {}),
      }),
    );
  }

  // 회화 단원 규격 주제 · 단계 규격 can-do 의 '선생님 이름'(6.4 · C132 (2)).
  const teacherNames = teacherNamesOf(files.teachers);
  issues.push(...checkTeacherNamesInSpecs(levelSpecs, unitSpecs, teacherNames));

  // 회화 앱 맞장구 목록(회화 plan 정한 것 20): 금지어 · 선생님 이름 · 물음표 · 1단계 문장 길이 상한 · 겹침.
  if (files.talkWaitLines) {
    const lowest = levelSpecMap.get(`talk:${LEVEL_MIN}`);
    issues.push(
      ...checkTalkWaitLines(files.talkWaitLines, {
        forbidden: files.forbidden ?? EMPTY_FORBIDDEN,
        teacherNames,
        ...(lowest ? { maxWords: lowest.sentenceMaxWords } : {}),
      }),
    );
  }

  // 회화 1~3단계 시드 목록 넷(06:187): 꼴 수 · 물음표 · 길이 · 어휘 범위(허용 낱말 포함) · 상황 금지 구 · 지어낸 경험 꼴.
  // 짧은 말(C213)도 같은 검사가 본다(줄 수 · 물음표 · 길이 · 그 구간 첫 단계 어휘 범위 · 지어낸 경험 꼴).
  // 한국어 도움 대신 줄도 같은 검사가 본다(꼴마다 줄 수 · 한국어 · 라틴 글자 · 틀 자리 · 글자 수 상한 talk.ko_ask_reply_max_chars).
  // 꼴은 런타임 규격(talkKoHelpRulesOf)과 같은 koAskReplyMaxCharsSchema 로 본다(코드 검토 묶음 4-가 M-3 — 0 · 음수 · 소수도 여기서 걸린다).
  const koReplyMaxParsed = koAskReplyMaxCharsSchema.safeParse(
    settingMap.get(KO_ASK_REPLY_MAX_CHARS_KEY),
  );
  const koReplyMax = koReplyMaxParsed.success
    ? koReplyMaxParsed.data
    : undefined;
  if (files.talkKoHelpLines && koReplyMax === undefined)
    issue(
      "settings",
      SEED_FILES.settings,
      "settings",
      `설정값 ${KO_ASK_REPLY_MAX_CHARS_KEY} 가 없거나 양의 정수가 아니다(한국어 도움 대신 줄의 글자 수를 볼 수 없다)`,
    );
  issues.push(
    ...checkTalkLists(files, {
      ...(files.vocab ? { lexicon } : {}),
      maxWordsAt: (level) =>
        levelSpecMap.get(`talk:${level}`)?.sentenceMaxWords,
      // 소리가 가까운 낱말 검사: 표제어와 같은 회화 단원의 단원 단어는 가까운 낱말로 두지 않는다(C217 보완)
      talkUnitWords: unitSpecs
        .filter((u) => u.area === "talk")
        .map((u) => u.words),
      ...(koReplyMax === undefined ? {} : { koReplyMaxChars: koReplyMax }),
    }),
  );

  // ── unit-goals(평가 spec 2절 '목표 꼴': id 꼴 · 시드 전체 유일 · 단원 일치 · 영역 needs) ──
  const goalOwners = new Map<string, string>();
  const goalsMax = settingMap.get("seed.unit_goals_max");
  if (
    typeof goalsMax !== "number" &&
    unitSpecs.some((u) => (u.goals?.length ?? 0) > 0)
  )
    issue(
      "settings",
      SEED_FILES.settings,
      "settings",
      "설정값 seed.unit_goals_max 가 없거나 수가 아니다(단원 목표가 있는 단원 규격이 있다)",
    );
  unitSpecs.forEach((spec, i) => {
    if (typeof goalsMax === "number" && (spec.goals?.length ?? 0) > goalsMax)
      issue(
        "unit-goals",
        SEED_FILES.unitSpecs,
        `unitSpecs.${i}.goals`,
        `${spec.area} ${spec.level}단계 단원 ${spec.unit} 의 목표 ${spec.goals?.length}개가 ${goalsMax}개(seed.unit_goals_max)를 넘는다`,
      );
    const taskTypes = goalTaskTypes(
      levelSpecMap.get(`${spec.area}:${spec.level}`),
    );
    const pattern = new RegExp(
      `^${GOAL_AREA_PREFIX[spec.area]}-${spec.level}-${spec.unit}-[1-9][0-9]*$`,
    );
    const where = `${spec.area} ${spec.level}단계 단원 ${spec.unit}`;
    spec.goals?.forEach((goal, j) => {
      const at = `unitSpecs.${i}.goals.${j}`;
      if (!pattern.test(goal.id))
        issue(
          "unit-goals",
          SEED_FILES.unitSpecs,
          `${at}.id`,
          `목표 id ${goal.id} 가 ${where} 의 ${GOAL_AREA_PREFIX[spec.area]}-${spec.level}-${spec.unit}-<n> 꼴이 아니다`,
        );
      const owner = goalOwners.get(goal.id);
      if (owner !== undefined)
        issue(
          "unit-goals",
          SEED_FILES.unitSpecs,
          `${at}.id`,
          `목표 id ${goal.id} 가 ${owner} 와 겹친다(시드 전체에서 하나뿐이어야 한다)`,
        );
      else goalOwners.set(goal.id, at);
      if (taskTypes) {
        const outside = goal.tasks.filter((t) => !taskTypes.includes(t));
        if (outside.length > 0)
          issue(
            "unit-goals",
            SEED_FILES.unitSpecs,
            `${at}.tasks`,
            `목표 ${goal.id} 의 tasks ${outside.join(", ")} 가 ${spec.area} ${spec.level}단계 과제 유형 [${taskTypes.join(", ")}] 밖이다`,
          );
      }
      const allowed = GOAL_NEEDS_BY_AREA[spec.area];
      const wrong = goal.needs.filter(
        (n) => !(allowed as readonly string[]).includes(n),
      );
      if (wrong.length > 0)
        issue(
          "unit-goals",
          SEED_FILES.unitSpecs,
          `${at}.needs`,
          `목표 ${goal.id} 의 needs ${wrong.join(", ")} 는 ${spec.area} 몫이 아니다(${allowed.join(" · ")})`,
        );
    });
  });

  // ── allocation(3.2) ──
  unitSpecs.forEach((spec, i) => {
    const result = allocation(spec.area, spec.level, spec.unit);
    if (result && !result.ok) {
      issue(
        "allocation",
        SEED_FILES.unitSpecs,
        `unitSpecs.${i}`,
        `${spec.area} ${spec.level}단계 단원 ${spec.unit} 의 어휘를 배정할 수 없다(${result.reason})`,
      );
    }
  });

  const index: ReferenceIndex = {
    ready:
      settingsOk &&
      files.levelSpecs !== undefined &&
      files.unitSpecs !== undefined &&
      files.vocab !== undefined,
    num,
    setting: (key) => settingMap.get(key),
    grammarTerms: files.grammarTerms,
    goalsRequiredLevels: () => {
      const value = settingMap.get("seed.goals_required_levels");
      return Array.isArray(value) &&
        value.every((v): v is number => typeof v === "number")
        ? value
        : undefined;
    },
    levelSpec: (area, level) => levelSpecMap.get(`${area}:${level}`),
    unitSpec: (area, level, unit) =>
      unitSpecMap.get(`${area}:${level}:${unit}`),
    unitsOf: (area, level) =>
      unitSpecs
        .filter((u) => u.area === area && u.level === level)
        .sort((a, b) => a.unit - b.unit),
    lexicon,
    vocab,
    images,
    forms,
    forbidden: files.forbidden ?? EMPTY_FORBIDDEN,
    homophones: files.homophones ?? { groups: [] },
    metaSentences: files.metaSentences ?? { phrases: [] },
    teacherNames,
    talkMadeUpPhrases: files.talkMadeUpPhrases?.phrases ?? [],
    frame,
    allocation,
    allowedForms: (area, level, scope) => {
      const order = area === "writing" ? "writing" : "rst";
      return new Set(
        forms
          .filter((form) => {
            const at = form.introducedAt[order];
            if (!at) return false;
            if (scope === "test") return at.level <= level;
            if (scope === "story") return at.level < level;
            // 같은 단계는 앞 단원까지 쓸 수 있다(C64 (1) — P4b 위험 5 가 예견한 한 줄)
            return at.level < level || (at.level === level && at.unit <= scope);
          })
          .map((form) => form.id),
      );
    },
    writingShape: (level) => writingShapeOf(level, num),
  };
  return { index, issues, missing };
}
