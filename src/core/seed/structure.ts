// 시드 구조(plan-p04a '영어 값과 칸 키' · '상수' · '시드 파일 배치').
// 영역 · 단계 · 구간 · 종류 · 품사 값, 칸 키와 파일 경로, 12절 키도 level_specs 칸도 아닌 꼴 · 구조 수(C54 (2)),
// 부동소수 비교를 둔다. DB · Next · React · 파일 시스템을 가져오지 않는 순수 모듈이다.
// 이 파일의 상수 밖에 설계 숫자를 두지 않는다(묶음 위험 4). P7 check-ids 가 이 파일을 허용 목록으로 본다.

// ── 영역 · 단계 · 구간 ───────────────────────────────────────────

/** 영역 넷(3.1). 코드 값은 P3a DB 열과 같다(C54 (3)). */
export const AREAS = ["reading", "writing", "speaking", "talk"] as const;
export type Area = (typeof AREAS)[number];

/** 배치 평가가 있는 영역(3.2 '회화는 배치 평가를 따로 보지 않는다'). */
export const PLACEMENT_AREAS = ["reading", "writing", "speaking"] as const;
export type PlacementArea = (typeof PLACEMENT_AREAS)[number];

/** 단계 1~12(3.1). */
export const LEVEL_MIN = 1;
export const LEVEL_MAX = 12;

/** 단계 구간(12절 키의 `<구간>` 꼴). 차례가 12절 기본값 칸의 차례다. */
export const BAND_NAMES = ["1-3", "4-6", "7-9", "10-12"] as const;
export type Band = (typeof BAND_NAMES)[number];
export const CEFRS = ["Pre-A1", "A1", "A2", "B1"] as const;
export type Cefr = (typeof CEFRS)[number];
export type BandInfo = {
  readonly band: Band;
  readonly first: number;
  readonly last: number;
  readonly cefr: Cefr;
};

/** 구간 넷(3.1 표 · 12절). 차례가 12절 기본값 칸의 차례다. */
export const BAND_INFOS: readonly BandInfo[] = [
  { band: "1-3", first: 1, last: 3, cefr: "Pre-A1" },
  { band: "4-6", first: 4, last: 6, cefr: "A1" },
  { band: "7-9", first: 7, last: 9, cefr: "A2" },
  { band: "10-12", first: 10, last: 12, cefr: "B1" },
];

export function isLevel(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= LEVEL_MIN &&
    value <= LEVEL_MAX
  );
}

function bandInfoOfLevel(level: number): BandInfo {
  const info = isLevel(level)
    ? BAND_INFOS.find((b) => level >= b.first && level <= b.last)
    : undefined;
  if (!info)
    throw new RangeError(`단계가 ${LEVEL_MIN}~${LEVEL_MAX} 밖이다: ${level}`);
  return info;
}

/**
 * 단계 → 구간. 꼴은 P2a 의 공용 `src/core/level-band.ts` 와 같게 둔다(컨트롤러 결정,
 * plan-p04a '정할 것' 끝 문단). 합칠 때 이 함수를 그쪽 가져오기 한 줄로 바꾼다.
 */
export function bandOf(level: number): Band {
  return bandInfoOfLevel(level).band;
}

export function bandInfo(band: Band): BandInfo {
  const info = BAND_INFOS.find((b) => b.band === band);
  if (!info) throw new RangeError(`모르는 구간: ${band}`);
  return info;
}

export function isBand(value: unknown): value is Band {
  return BAND_INFOS.some((b) => b.band === value);
}

/** 단계의 CEFR(3.1 표). */
export function cefrOf(level: number): Cefr {
  return bandInfoOfLevel(level).cefr;
}

/** 구간 키(`unit.regular_lessons.1-3` 꼴)를 만든다(12절). */
export function bandKey(prefix: string, band: Band): string {
  return `${prefix}.${band}`;
}

// ── 단원 ─────────────────────────────────────────────────────────

/** 단계마다 단원 5개(3.2 단위 표 · 5절 unit_specs 240행). */
export const UNITS_PER_LEVEL = 5;

/** 알파벳 · 소리 단원: 단원 0, 1단계, 읽기 · 쓰기(5절 · 6.3 · 3.1, C54 (4)). */
export const ALPHABET_UNIT = {
  unit: 0,
  level: 1,
  areas: ["reading", "writing"],
} as const satisfies {
  unit: number;
  level: number;
  areas: readonly Area[];
};

export function isAlphabetUnit(
  area: Area,
  level: number,
  unit: number,
): boolean {
  return (
    unit === ALPHABET_UNIT.unit &&
    level === ALPHABET_UNIT.level &&
    (ALPHABET_UNIT.areas as readonly Area[]).includes(area)
  );
}

/** 그 (영역, 단계)에 있을 수 있는 단원 번호인지(1~5, 알파벳 단원 0). */
export function isUnitOf(area: Area, level: number, unit: number): boolean {
  if (!Number.isInteger(unit)) return false;
  if (unit >= 1 && unit <= UNITS_PER_LEVEL) return true;
  return isAlphabetUnit(area, level, unit);
}

// ── 종류 · 품사 · 판 ─────────────────────────────────────────────

/** 수업 파일에 드는 수업 종류(5절 lessons, P3a `lesson_kind`). */
export const LESSON_KINDS = [
  "assigned",
  "reinforce",
  "remedial",
  "alphabet",
] as const;
export type LessonKind = (typeof LESSON_KINDS)[number];
/** 토리 이야기 행의 종류(5절 lessons '종류가 토리 이야기인 행'). */
export const TORI_STORY_KIND = "tori_story";
/** AI 읽기 수업 행의 종류(13절 C343). 고정 수업의 종류(LESSON_KINDS)에 넣지 않는다: 단원 틀 · 완전성 · 풀이 검사 · 수업 칸의 차례에 들지 않는다. */
export const TUTOR_KIND = "tutor";
/** AI 읽기 수업이 있는 영역. */
export const TUTOR_AREAS = ["reading"] as const satisfies readonly Area[];
export type TutorSeedArea = (typeof TUTOR_AREAS)[number];
/**
 * AI 읽기 수업의 개정. 시작 개정과 관계없이 가장 높은 판을 읽으므로 글을 고치면 정정만 올린다. 개정을 올리면 '시드 전체 최신 개정'이 함께
 * 올라 고정 수업이 넘어야 할 번호가 달라진다.
 */
export const TUTOR_REVISION = 1;

/** 처음 묻는 턴 · 다시 묻는 턴(3.3 말 표, P3a `ask_kind`). */
export const ASK_KINDS = ["first", "re_ask"] as const;
export type AskKind = (typeof ASK_KINDS)[number];

/** 틀 자리 품사 여섯(6.4 회화 평가 카드, 13절 B5-17). */
export const SLOT_POS = [
  "noun",
  "verb",
  "adjective",
  "adverb",
  "number",
  "pronoun",
] as const;
export type SlotPos = (typeof SLOT_POS)[number];
/** 기능어 표시(5절 vocab, C54 (1)). 글로서리 · 범위 밖 비율에서 뺀다. 틀 자리 품사는 아니다. */
export const FUNCTION_POS = "function";
/** vocab 품사 값(5절 · C54 (1)). */
export const VOCAB_POS = [...SLOT_POS, FUNCTION_POS] as const;
export type VocabPos = (typeof VOCAB_POS)[number];

/** effort(6.1). */
export const EFFORTS = ["low", "medium", "high", "xhigh", "max"] as const;
export type Effort = (typeof EFFORTS)[number];

/** 읽기 문항 유형(3.3 읽기 표). '글쓴이 의도 · 태도'는 purpose 하나다. */
export const READING_QUESTION_TYPES = [
  "picture",
  "fact",
  "sequence",
  "main-idea",
  "inference",
  "vocab-in-context",
  "topic",
  "gist",
  "purpose",
  "structure",
] as const;
export type ReadingQuestionType = (typeof READING_QUESTION_TYPES)[number];
export const READING_TEXT_QUESTION_TYPES = READING_QUESTION_TYPES.filter(
  (t): t is Exclude<ReadingQuestionType, "picture"> => t !== "picture",
);

/** 쓰기 1~3단계 문항 유형(3.3 쓰기 표). */
export const WRITING_ITEM_TYPES = [
  "pick-word",
  "copy-tiles",
  "fill-letters",
  "dictation",
  "build-tiles",
  "assemble-phrase",
  "assemble-sentence",
] as const;
export type WritingItemType = (typeof WRITING_ITEM_TYPES)[number];

/** 단계 평가 문항 유형(3.2 문항 점수 · 6.3). */
export const WRITING_TEST_EXTRA_TYPES = [
  "fill-blank",
  "fix-sentence",
  "composition",
] as const;
export const SPEAKING_TEST_TYPES = [
  "repeat",
  "listening",
  "question",
  "presentation",
] as const;
export const TEST_ITEM_TYPES = [
  ...READING_QUESTION_TYPES,
  ...WRITING_ITEM_TYPES,
  ...WRITING_TEST_EXTRA_TYPES,
  ...SPEAKING_TEST_TYPES,
] as const;
export type TestItemType = (typeof TEST_ITEM_TYPES)[number];

/**
 * 회화 토막(3.3 토막 표 — C189 네 토막 + 더 이야기하기)과 힌트 단(3.3 말 표). 토막이 오는 차례다. DB 열거 talk_segment 는 이 값에 옛 흐름 값
 * 둘을 더 둔다(마이그레이션은 더하기만, 회화 plan 정한 것 8 — 옛 흐름 값은 묶음 12 가 코드에서 지웠다).
 */
export const TALK_SEGMENTS = [
  "greeting",
  "prep",
  "talk",
  "more_talk",
  "wrap_up",
] as const;
export const TALK_HINT_TIERS = ["ko", "frame", "sentence"] as const;
/** 새 꼴 회화 단계 규격의 토막(02-2:339 '인사 · 준비 · 대화 · 정리', C189). 시드 파일의 회화 행은 이 꼴이어야 한다. */
export const TALK_SPEC_SEGMENTS = [
  "greeting",
  "prep",
  "talk",
  "wrap_up",
] as const;
/** 회화 단계 규격 cardShape: required(필수 질문 꼴, 모든 단계 — C189. 옛 판 turns · questions 는 묶음 12 가 지웠다). */
export const TALK_CARD_SHAPES = ["required"] as const;
/** 회화 턴 출력의 다음 질문 갈래(회화 plan '이름' 절 15번 칸 next_move). */
export const TALK_NEXT_MOVES = [
  "required",
  "more",
  "follow_up",
  "follow_child",
  "introduce",
  "mission",
  "role_swap",
  "closing",
  "none",
] as const;
/** 선생님이 준 도움(회화 plan '이름' 절 18번 칸 support). */
export const TALK_SUPPORTS = [
  "none",
  "together",
  "easy_question",
  "choices",
  "model_line",
] as const;
/** 1단계 처음 묻는 필수 질문의 첫 꼴(6.3 '첫 꼴(1단계: 그냥 · 선택지 · 꺼내기)'). */
export const TALK_FIRST_FORMS = ["plain", "choices", "introduce"] as const;
export type TalkFirstForm = (typeof TALK_FIRST_FORMS)[number];
/** 카드 항목 종류(회화 plan '이름' 절 16번 칸 card_item.kind). */
export const TALK_CARD_ITEM_KINDS = ["required", "more", "none"] as const;
/** 6.3 회화 카드의 '1~3단계' 구간(인사 질문 · 짧은 준비 늘 · 그림 키 · 소리 줄). 단계 규격 band 로 견준다. */
export const TALK_LOW_BAND = "1-3";
/**
 * 회화 '대화 규칙' 구간(13절 C222 — 따라가기 · 이어 묻기 · 되묻기 같은 대화 규칙을 거는 단계 구간). 소리 줄 꼴 구간(TALK_LOW_BAND — 따라 할 말 ·
 * 선택지 · 신호 말)과 따로 둔다(내용 고침 2 plan 정한 것 5). 구조 상수이고 설정값이 아니다. 지금은 1~3단계뿐이고 묶음 2-나 가 4~6단계를 더한다.
 */
export const TALK_RULE_BANDS: readonly Band[] = [TALK_LOW_BAND];
/** 그 단계 구간이 회화 대화 규칙 구간인가. */
export function isTalkRuleBand(band: Band): boolean {
  return TALK_RULE_BANDS.includes(band);
}
/** 그 단계가 회화 대화 규칙 구간인가(단계 → 구간은 bandOf). */
export function isTalkRuleLevel(level: number): boolean {
  return isTalkRuleBand(bandOf(level));
}
/** 신호 말 자리(02-2:212 · C207): 꺼내기 · 같이 말하기(받침 첫째) · 고르기(선택지). 시드 '신호 말' 목록의 첫 열쇠다. */
export const TALK_CUE_PLACES = ["introduce", "together", "choices"] as const;
export type TalkCuePlace = (typeof TALK_CUE_PLACES)[number];
/** 신호 말 단계 구간(02-2:212 '1단계 · 2~3단계'). 시드 '신호 말' 목록의 둘째 열쇠다. */
export const TALK_CUE_BANDS = ["1", "2-3"] as const;
export type TalkCueBand = (typeof TALK_CUE_BANDS)[number];
/**
 * 상황 줄 자리(02-2:208 · C209): 인사 끝 · 받침 첫째(같이 말하기) · 둘째(쉬운 질문) · 셋째(닫기) · 들리지 않음 · 되묻기(C218 — 선생님이 못
 * 알아들은 말을 한 번 더 말해 달라는 자리, 06:187 (2)).
 */
export const TALK_SITUATION_PLACES = [
  "greeting_end",
  "together",
  "easy",
  "close",
  "nospeech",
  "ask_again",
] as const;
export type TalkSituationPlace = (typeof TALK_SITUATION_PLACES)[number];
/** 되묻기 자리(시드 '상황 줄' 목록의 자리 열쇠이자 상황 금지 구 묶음의 열쇠, C218). */
export const TALK_ASK_AGAIN_PLACE = "ask_again" satisfies TalkSituationPlace;
/**
 * 상황 금지 구 묶음(02-2:208 (다)): 모든 상황 차례 · 들리지 않음에 더함 · 되묻기 자리에 더함(C218 · C222 보완 2 — 되묻기 자리에는 셋을 모두 건다).
 */
export const TALK_SITUATION_FORBIDDEN_SCOPES = [
  "all",
  "nospeech",
  "ask_again",
] as const;
/**
 * 짧은 말 자리(iPad 버리는 듣기 plan 정한 것 6 · C213): again(대화의 다시 말하기 · 말소리 없음 · 결과 없음 · 다시 듣는 오류 · 읽는 중 끊김 ·
 * 버림부터의 누름) · mic(마이크 안 잡힘 뒤 회복). 시드 '짧은 말' 목록의 첫 열쇠다.
 */
export const TALK_SHORT_PLACES = ["again", "mic"] as const;
export type TalkShortPlace = (typeof TALK_SHORT_PLACES)[number];
/** 짧은 말 단계 구간(plan 정한 것 6 '1-3 · 4-6 · 7-9 · 10-12'). 시드 '짧은 말' 목록의 둘째 열쇠다. */
export const TALK_SHORT_BANDS = BAND_NAMES;

// ── 꼴 · 구조 수(C54 (2), 줄마다 정본 절) ─────────────────────────

/** 6.3 읽기 '보기 4개'. */
export const READING_OPTIONS = 4;
/** 3.5 '토리 이야기는 단계 구간마다 20장' · 6.3. */
export const STORIES_PER_BAND = 20;
/** 6.3 토리 이야기 '질문 2개'. */
export const STORY_QUESTIONS = 2;
/** 6.3 토리 이야기 '보기 3개'. */
export const STORY_OPTIONS = 3;
/** 6.3 토리 이야기 '한국어 뜻(1~3 · 4~6 구간)'. */
export const STORY_KO_BANDS: readonly Band[] = ["1-3", "4-6"];
/** 6.3 · 6.4 인사 턴 수 '1 또는 2'. */
export const TALK_GREETING_TURNS = { min: 1, max: 2 } as const;
/** 6.3 '한 턴은 단원 단어를 하나 또는 둘 노린다'. */
export const TALK_TARGETS_PER_TURN = { min: 1, max: 2 } as const;
/** 6.3 · 6.4 '한 카드 안에서 글자가 같은 토리 질문은 두 번까지'. */
export const TALK_SAME_QUESTION_MAX = 2;
/** 6.3 오늘 이야기 목록 '한국어 짧은 말 3~5개'. */
export const TALK_TODAY_TOPICS = { min: 3, max: 5 } as const;
/** plan-p04b 쓰기 guided · 3.3 쓰기 4~5단계 '단어 상자': 틀마다 고를 낱말이 둘 이상. */
export const WORD_BOX_MIN = 2;
/** 문장 틀 수업(쓰기 4~5단계)의 과제 유형: 혼자 문장의 목표 tasks 값이자 같이 해 보기 '틀 문장 한 칸 고르기'의 type(13절 C270). */
export const FRAME_TASK = "fill-blank";
/** 6.3 · 6.4 회화 평가 '허용 답 셋 이상'. */
export const TALK_TEST_ALLOWED_MIN = 3;
/** 6.4 단계 평가 '장마다 3개 이하'(잠정, 표본에서 고친다). */
export const TALK_TEST_SAME_QUESTIONS_MAX = 3;
/** 6.4 단계 평가 '같은 차례로 두 턴 넘게 이어지지 않는다'(잠정). */
export const TALK_TEST_SAME_ORDER_RUN_MAX = 2;
/** 6.3 · 13절 AI 과제 문항 '평가 전체에 2개까지'. */
export const TEST_AI_ITEMS_MAX = 2;
/** 6.4 단계 분포 '규격 폭의 절반'. */
export const DISTRIBUTION_HALF = 0.5;

// ── 가르치는 수업(델타 spec 2026-10-29 가르치고 배우는 수업 설계 6 · 7) ──

/** 설계 6 칩 이름(chips[].role): 읽기 · 말하기 who · do · what · where, 쓰기 thing · is · how · end. 쓰기 4단계부터 am · is · are 는 뒤가 '무엇'이면 be(이에요), '어때요 · 어디'면 그 낱말 그대로다(13절 C273). */
export const TEACH_CHIP_ROLES = [
  "who",
  "do",
  "what",
  "where",
  "thing",
  "is",
  "am",
  "are",
  "be",
  "how",
  "end",
] as const;
export type TeachChipRole = (typeof TEACH_CHIP_ROLES)[number];
/** 설계 6 이름표(읽기 사실 확인 · 듣기 이해 빈칸 문항, C170 (5)). 시드 칸 이름은 askRole. */
export const ASK_ROLES = ["who", "what", "where"] as const;
/** 설계 6 · 7 '왜': whyKo 는 이 단계까지 채점 문항 · 짝에 필수(6단계부터 선택). */
export const WHY_REQUIRED_UNTIL_LEVEL = 5;
/** 설계 7 짝 '말하기 질문 짝은 허용 답 셋 이상'(앱 판정, NFR-2). */
export const SPARE_ACCEPTED_MIN = 3;
/** 설계 6 목표 ID `<영역>-<단계>-<단원>-<n>` 의 영역 머리(평가 spec 2절, 표본 2판). */
export const GOAL_AREA_PREFIX: Readonly<Record<Area, string>> = {
  reading: "read",
  writing: "write",
  speaking: "speak",
  talk: "talk",
};
/** 평가 spec 2절 목표 needs(근거 꼴) 여섯. */
export const GOAL_NEEDS = [
  "word",
  "response",
  "expression",
  "form",
  "comprehension",
  "repeat",
] as const;
export type GoalNeed = (typeof GOAL_NEEDS)[number];
/** 평가 spec 2절 목표 accept(받는 정확도). */
export const GOAL_ACCEPTS = ["correct", "meaning"] as const;
/** 평가 spec 2절 '목표 꼴' 행: 영역마다 맞는 needs(C174 (2)). */
export const GOAL_NEEDS_BY_AREA: Readonly<Record<Area, readonly GoalNeed[]>> = {
  reading: ["comprehension", "word"],
  writing: ["word", "form", "response"],
  speaking: ["repeat", "response", "word", "expression", "comprehension"],
  talk: ["word", "response", "expression", "form"],
};
/** 설계 7 · AC-4c · AC-4d 말하기 이야기 질문 꼴(질문 앞 이야기 · 예 하나 · 이야기 낱말)이 걸리는 단계와 단원 상한(3단계 단원 1~4). */
export const STORY_QUESTION_LEVELS: readonly number[] = [3];
export const STORY_QUESTION_UNITS_MAX = 4;
/** AC-4d '바른 답에서 질문에 없는 낱말(no · yes · they 빼고)'. */
export const STORY_FREE_WORDS: readonly string[] = ["no", "yes", "they"];
/** AC-4b 이름표 꼴(빈칸 하나 · askRole)이 걸리는 단계(3단계 단원 1~4, C170 (5)). */
export const ASK_ROLE_LEVELS: readonly number[] = [3];
/** 설계 7 짝 '1~3단계 말하기 질문 짝은 허용 답 셋 이상'. */
export const SPARE_ACCEPTED_UNTIL_LEVEL = 3;
/** AC-7c 되짚기 연습 줄 closeKoPracticed 에 두지 않는 숙달 단정 꼴('할 수 있' · '찾을 수 있' …). */
export const RECAP_MASTERY_PHRASES: readonly string[] = ["수 있"];
/** 설계 7 문법 용어 목록(빌드에 묶는 목록, 규격 파일 SEED_FILES 밖 — 없으면 teach 가 있는 수업만 막는다). */
export const GRAMMAR_TERMS_FILE = "lists/grammar-terms.json";
/** 6.4 단계 분포 '상한만 있는 지표는 상한의 20% 를 폭으로'. */
export const DISTRIBUTION_UPPER_ONLY_WIDTH = 0.2;
/** 5절 회화 문장 단위 검사 'Mr. · Mrs. · Dr. · a.m. · p.m. 은 문장 끝이 아니다'. */
export const SENTENCE_END_ABBREVIATIONS = [
  "Mr.",
  "Mrs.",
  "Dr.",
  "a.m.",
  "p.m.",
] as const;
/** 6.4 '예 · 아니오로 답할 수 있는 질문'의 첫 낱말(영어 문법 목록). */
export const YES_NO_AUXILIARIES = [
  "do",
  "does",
  "did",
  "is",
  "are",
  "am",
  "was",
  "were",
  "can",
  "could",
  "will",
  "would",
  "shall",
  "should",
  "may",
  "might",
  "must",
  "have",
  "has",
  "had",
] as const;
/** 6.4 '틀 자리는 {NAME} 하나만'. */
export const PLACEHOLDER_NAME = "{NAME}";
/** 6.4 영어 틀의 빈칸(밑줄 셋 이상). 빈칸은 틀 자리로 세지 않는다. */
export const BLANK = /_{3,}/;
// ── 회화 선생님 명단(5절 seed/teachers.json · 6.4 명단 자료 · '선생님 이름' 검사, C130) ──

/**
 * 6.4 '선생님 이름': 명단과 함께 막는 옛 이름(영어 · 한글, C122 · C130).
 * koWordExceptions 는 옛 한글 이름으로 시작하는 보통 낱말이다 — 명단 이름 몫은 명단 칸 nameKoWordExceptions 에 있고(C141 · 장부 N-3), 옛 이름은 명단 밖이라 여기 남는다.
 */
export const OLD_TEACHER_NAMES = {
  en: ["Tori"],
  ko: ["토리"],
  koWordExceptions: ["토리노"],
} as const;
/**
 * 5절 명단 칸 '키(영어 소문자)' — profiles.teacher_key · 처음 스냅숏 teacherKey · 고르기 입력이 모두 이 꼴이다(명단 키 꼴은 여기 한 곳,
 * 검토 묶음 1 M-2). 자산 파일 이름 `teachers/<키>.<8자>.*` 도 이 꼴의 키를 쓴다.
 */
export const TEACHER_KEY = /^[a-z]+$/;
/**
 * 자산 파일 이름 꼴 <TEACHER_ASSET_DIR>/<키>.<SHA-256 앞 8자>.<확장자>의 해시 글자 수(자산 검사, 검토 묶음 1 M-3).
 * /teachers/ 를 오래 캐시하는 것은 이름에 내용 해시가 있다는 전제다.
 */
export const TEACHER_ASSET_HASH_CHARS = 8;
/** 6.4 명단 자료 '꼴은 1-가에 vrm 만 받는다'(emoji 는 뒤에). */
export const TEACHER_KINDS = ["vrm"] as const;
/** 6.4 명단 자료 '성격 세 낱말(셋)'. */
export const TEACHER_TRAITS = 3;
/** 6.4 명단 자료 'AI 성격 글(두 문장 이하)'. */
export const TEACHER_PERSONA_MAX_SENTENCES = 2;
/** 5절 · 델타 spec 명단 칸 '소개 한두 줄'(6.4 '소개(길이)'를 줄 수로 본다). */
export const TEACHER_INTRO_LINES = { min: 1, max: 2 } as const;
/** 6.4 명단 자료 '색(이름표 글자 대비 4.5:1 이상)'. */
export const TEACHER_LABEL_CONTRAST_MIN = 4.5;
/**
 * 이름표 종이색 = `--color-paper`(src/app/globals.css, 디자인 ② 값 — UI · UX 묶음 2-가). 명단 대비 짝은 accent ↔ 이 색이다(plan 선생님
 * '이름표 그리기와 대비 짝', 장부 M-1). 디자인 ② 의 이름표는 흰 종이 · 먹색 글자(spec UI · UX 개선 설계 5.5, 4-가 가 그림)이고, 명단 accent
 * 대비 검사는 spec 대로 그대로 둔다(토큰 한 줄로 되돌릴 수 있게).
 */
export const TEACHER_LABEL_TEXT = "#fffffb";
/** 6.4 명단 자료 '목소리 높이(0~2)'(Web Speech pitch 범위). */
export const TEACHER_PITCH = { min: 0, max: 2 } as const;
/** 명단 voice.aiChoices 의 계열마다 있어야 하는 후보 수(13절 C362). */
export const TEACHER_VOICE_CHOICES = 6;
/** WCAG 2 상대 휘도 · 대비 식의 상수(설계 숫자 아님, 이름표 대비 검사가 쓴다). */
export const WCAG = {
  channelMax: 255,
  linearKnee: 0.03928,
  linearSlope: 12.92,
  gammaOffset: 0.055,
  gamma: 2.4,
  weights: { r: 0.2126, g: 0.7152, b: 0.0722 },
  flare: 0.05,
} as const;
/** 인사가 따르는 문장 길이 상한의 단계(6.4 '인사 … 1단계 문장 길이 상한, 3.6'). */
export const TEACHER_GREETING_LEVEL = LEVEL_MIN;

/** 줄인 VRM · 초상이 놓이는 곳(public/ 기준, 같은 출처 정적 자산 — plan 선생님 미결 3). */
export const TEACHER_ASSET_DIR = "teachers";
/** 6.4 자산 검사 '표정'(VRM 1.0 이름 — 깜빡임 · 칭찬 · 입 모양 셋, C115 시제품이 쓰는 표정). */
export const VRM_REQUIRED_EXPRESSIONS = [
  "blink",
  "happy",
  "aa",
  "oh",
  "ee",
] as const;
/** 6.4 자산 검사 '뼈'(고개 · 몸 움직임이 쓰는 뼈). */
export const VRM_REQUIRED_BONES = ["head", "neck", "spine"] as const;
/** VRM 0.x 표정 프리셋 → VRM 1.0 표정 이름(three-vrm 의 VRM 0.x 이름 바꿈과 같음). 표에 없는 프리셋은 이름 그대로 둔다. */
export const VRM0_PRESET_TO_EXPRESSION: Readonly<Record<string, string>> = {
  blink: "blink",
  joy: "happy",
  a: "aa",
  i: "ih",
  u: "ou",
  e: "ee",
  o: "oh",
};
/** 자산 크기 상한의 MB · KB 바이트 수(10진, P6b IMAGE_MAX_BYTES 와 같은 보수적 셈 — 단위 환산이라 설계 숫자 아님). */
export const BYTES_PER_MB = 1_000_000;
export const BYTES_PER_KB = 1_000;

/** 5절 '그림 파일은 단어마다 하나, 한 장 100KB 이하'(1000 배수로 보수적, P6b). */
export const IMAGE_MAX_BYTES = 100000;
/** 부동소수 비교 오차(설계 숫자 아님). */
export const FLOAT_TOLERANCE = 1e-9;

// ── 부동소수 비교 ────────────────────────────────────────────────

export function approxEq(a: number, b: number): boolean {
  return Math.abs(a - b) <= FLOAT_TOLERANCE;
}
export function approxLe(a: number, b: number): boolean {
  return a <= b + FLOAT_TOLERANCE;
}
export function approxGe(a: number, b: number): boolean {
  return a >= b - FLOAT_TOLERANCE;
}

// ── 글 조각(plan-p04a '글 조각 목록') ─────────────────────────────

export const TEXT_ROLES = [
  "passage",
  "script",
  "story",
  "prompt",
  "option",
  "answer",
  "example",
  "hint",
  "child",
  "pair",
  "tori",
  "expression",
  "scene",
  /** 회화 카드 예상 흐름(아이에게 보이지 않는 AI 지시 글). 영어 학습 요소 검사(길이 · 형태 · 단원 단어 · 통계 · 보강 덮기) 밖, 금지어 · 선생님 이름 검사 안(C132 (3)). */
  "flow",
  "piece",
  "ko",
  /** 글로서리 표기형 · 원형. 영어 범위 · 길이 검사 밖, 금지어 검사 안(검토 M-1, 컨트롤러 19:1x). */
  "gloss",
] as const;
export type TextRole = (typeof TEXT_ROLES)[number];
/** 경로는 넘긴 객체 기준, 점으로 이은 칸 이름과 배열 차례(`content.questions.0.prompt`). */
export type TextFragment = { path: string; role: TextRole; text: string };

/** 경로를 잇는다(앞이 빈 글이면 뒤만). */
export function joinPath(prefix: string, key: string | number): string {
  return prefix === "" ? String(key) : `${prefix}.${key}`;
}

/** 글 조각을 모으는 도구. 값이 없으면(선택 칸) 넣지 않는다. */
export function fragmentSink() {
  const out: TextFragment[] = [];
  return {
    out,
    one(path: string, role: TextRole, text: string | undefined): void {
      if (text !== undefined) out.push({ path, role, text });
    },
    all(
      path: string,
      role: TextRole,
      texts: readonly string[] | undefined,
    ): void {
      texts?.forEach((text, i) => {
        out.push({ path: joinPath(path, i), role, text });
      });
    },
  };
}

// ── 칸 키(5절 '칸', 13절) ────────────────────────────────────────

export type LessonCell = {
  type: "lesson";
  area: Area;
  level: number;
  unit: number;
  kind: LessonKind;
  lessonNo: number;
  variant: number;
};
export type StoryCell = { type: "story"; band: Band; no: number };
/** AI 읽기 수업 하나. 주제 변형이 없다. */
export type TutorCell = {
  type: "tutor";
  area: TutorSeedArea;
  level: number;
  unit: number;
  no: number;
};
export type LevelTestCell = {
  type: "level-test";
  area: Area;
  level: number;
  form: number;
  no: number;
};
export type PlacementCell = {
  type: "placement";
  area: PlacementArea;
  level: number;
  form: number;
  no: number;
  spare: boolean;
};
export type CellRef =
  | LessonCell
  | StoryCell
  | TutorCell
  | LevelTestCell
  | PlacementCell;

const POSITIVE_INT = /^[1-9][0-9]*$/;
const NON_NEGATIVE_INT = /^(?:0|[1-9][0-9]*)$/;
/** 토리 이야기 칸의 비운 단원 자리와 변형(5절 lessons '단원은 비우며', 변형이 없어 1). */
const STORY_UNIT_MARK = "-";
const STORY_VARIANT = 1;
/** AI 읽기 수업 칸의 변형(변형이 없어 1). */
export const TUTOR_VARIANT = 1;

function positive(text: string | undefined): number | undefined {
  return text !== undefined && POSITIVE_INT.test(text)
    ? Number(text)
    : undefined;
}
function nonNegative(text: string | undefined): number | undefined {
  return text !== undefined && NON_NEGATIVE_INT.test(text)
    ? Number(text)
    : undefined;
}
function areaOf(text: string | undefined): Area | undefined {
  return AREAS.find((a) => a === text);
}
function tutorAreaOf(text: string | undefined): TutorSeedArea | undefined {
  return TUTOR_AREAS.find((a) => a === text);
}
function levelOf(text: string | undefined): number | undefined {
  const n = positive(text);
  return n !== undefined && isLevel(n) ? n : undefined;
}

/** 칸 키를 만든다. `lesson:reading:4:2:assigned:3:1` 꼴(plan-p04a 칸 키 표). */
export function cellKey(cell: CellRef): string {
  switch (cell.type) {
    case "lesson":
      return [
        "lesson",
        cell.area,
        cell.level,
        cell.unit,
        cell.kind,
        cell.lessonNo,
        cell.variant,
      ].join(":");
    case "story":
      return [
        "lesson",
        "talk",
        bandInfo(cell.band).first,
        STORY_UNIT_MARK,
        TORI_STORY_KIND,
        cell.no,
        STORY_VARIANT,
      ].join(":");
    case "tutor":
      return [
        "lesson",
        cell.area,
        cell.level,
        cell.unit,
        TUTOR_KIND,
        cell.no,
        TUTOR_VARIANT,
      ].join(":");
    case "level-test":
      return ["level-test", cell.area, cell.level, cell.form, cell.no].join(
        ":",
      );
    case "placement":
      return [
        "placement",
        cell.area,
        cell.level,
        cell.form,
        cell.no,
        cell.spare ? "spare" : "main",
      ].join(":");
  }
}

/** 칸 키를 푼다. 꼴이나 값이 맞지 않으면 null. */
export function parseCellKey(key: string): CellRef | null {
  const parts = key.split(":");
  const [head] = parts;
  if (head === "lesson" && parts.length === 7) {
    const [, areaText, levelText, unitText, kindText, noText, variantText] =
      parts;
    const level = levelOf(levelText);
    const no = positive(noText);
    const variant = positive(variantText);
    if (level === undefined || no === undefined || variant === undefined) {
      return null;
    }
    if (kindText === TORI_STORY_KIND) {
      const band = BAND_INFOS.find((b) => b.first === level);
      if (
        areaText !== "talk" ||
        unitText !== STORY_UNIT_MARK ||
        variant !== STORY_VARIANT ||
        !band
      ) {
        return null;
      }
      return { type: "story", band: band.band, no };
    }
    if (kindText === TUTOR_KIND) {
      const area = tutorAreaOf(areaText);
      const unit = positive(unitText);
      if (
        !area ||
        unit === undefined ||
        !isUnitOf(area, level, unit) ||
        variant !== TUTOR_VARIANT
      )
        return null;
      return { type: "tutor", area, level, unit, no };
    }
    const area = areaOf(areaText);
    const unit = nonNegative(unitText);
    const kind = LESSON_KINDS.find((k) => k === kindText);
    if (!area || unit === undefined || !kind || !isUnitOf(area, level, unit)) {
      return null;
    }
    return { type: "lesson", area, level, unit, kind, lessonNo: no, variant };
  }
  if (head === "level-test" && parts.length === 5) {
    const [, areaText, levelText, formText, noText] = parts;
    const area = areaOf(areaText);
    const level = levelOf(levelText);
    const form = positive(formText);
    const no = positive(noText);
    if (
      !area ||
      level === undefined ||
      form === undefined ||
      no === undefined
    ) {
      return null;
    }
    return { type: "level-test", area, level, form, no };
  }
  if (head === "placement" && parts.length === 6) {
    const [, areaText, levelText, formText, noText, spareText] = parts;
    const area = PLACEMENT_AREAS.find((a) => a === areaText);
    const level = levelOf(levelText);
    const form = positive(formText);
    const no = positive(noText);
    if (
      !area ||
      level === undefined ||
      form === undefined ||
      no === undefined ||
      (spareText !== "main" && spareText !== "spare")
    ) {
      return null;
    }
    return {
      type: "placement",
      area,
      level,
      form,
      no,
      spare: spareText === "spare",
    };
  }
  return null;
}

// ── 시드 파일 배치(plan-p04a '시드 파일 배치', 5절) ───────────────

/** 규격 파일(seed/ 뿌리 기준). */
export const SEED_FILES = {
  settings: "settings.json",
  levelSpecs: "level-specs.json",
  unitSpecs: "unit-specs.json",
  vocab: "vocab.json",
  images: "images.json",
  modelPrices: "model-prices.json",
  homophones: "lists/homophones.json",
  forbidden: "lists/forbidden.json",
  forms: "lists/forms.json",
  metaSentences: "lists/meta-sentences.json",
  /** 회화 앱 맞장구 목록(회화 plan 정한 것 20). 빌드에 묶고 DB 에 넣지 않는다. */
  talkWaitLines: "lists/talk-wait-lines.json",
  /** 회화 선생님 명단(5절, C130). 빌드에 묶고 DB 에 넣지 않는다. */
  teachers: "teachers.json",
  /** 회화 1~3단계 신호 말(C207 · 'AI 몫 넓힘' plan 정한 것 5). 빌드에 묶고 DB 에 넣지 않는다. */
  talkCueLines: "lists/talk-cue-lines.json",
  /** 회화 1~3단계 상황 줄 · 상황 금지 구(C209 · C211). 빌드에 묶고 DB 에 넣지 않는다. */
  talkSituationLines: "lists/talk-situation-lines.json",
  /** 회화 상황 차례의 감탄 · 수업 말 허용 낱말과 느낌 낱말(C209 · C211 (1)). 빌드에 묶고 DB 에 넣지 않는다. */
  talkAllowedWords: "lists/talk-allowed-words.json",
  /** 회화 지어낸 경험 꼴(C211 (1), 6.4 실시간 검사 · 대본 셈). 빌드에 묶고 DB 에 넣지 않는다. */
  talkMadeUpPhrases: "lists/talk-made-up-phrases.json",
  /** 회화 다시 말할 차례의 짧은 말(C213 · iPad 버리는 듣기 plan 정한 것 6). 빌드에 묶고 DB 에 넣지 않는다. */
  talkShortLines: "lists/talk-short-lines.json",
  /** 회화 들은 글 귀띔의 소리가 가까운 낱말(C217 (1)). 빌드에 묶고 DB 에 넣지 않는다. */
  soundAlikes: "lists/sound-alikes.json",
  /** 한국어 도움 대신 줄(수업 안 한국어로 묻기 plan 정한 것 15). 빌드에 묶고 DB 에 넣지 않는다. */
  talkKoHelpLines: "lists/talk-ko-help-lines.json",
} as const;
export type SeedFileName = keyof typeof SEED_FILES;

/** 검증기가 걷지 않는 폴더(생성 브리프 · 시드 기록 · 신고). */
export const SEED_UNWALKED_DIRS = ["prompts", "manifest", "reports"] as const;

export function lessonFilePath(
  area: Area,
  level: number,
  unit: number,
): string {
  return `lessons/${area}/${level}/${unit}.json`;
}
export function levelTestFilePath(area: Area, level: number): string {
  return `level-tests/${area}/${level}.json`;
}
export function placementFilePath(area: PlacementArea): string {
  return `placement/${area}.json`;
}
export function storyFilePath(band: Band): string {
  return `stories/${band}.json`;
}
/** AI 읽기 수업은 파일 하나가 수업 하나다. */
export function tutorFilePath({
  area,
  level,
  unit,
  no,
}: Omit<TutorCell, "type">): string {
  return `tutor/${area}/${level}/${unit}-${no}.json`;
}
/** 풀이 검사 기록은 내용 파일 경로 앞에 `checks/` 를 붙인다. */
export function checksFilePath(contentPath: string): string {
  return `checks/${contentPath}`;
}
export function reviewFilePath(area: Area, level: number): string {
  return `reviews/${area}-${level}.json`;
}

export type SeedContentPath =
  | { kind: "lessons"; area: Area; level: number; unit: number }
  | { kind: "level-tests"; area: Area; level: number }
  | { kind: "placement"; area: PlacementArea }
  | { kind: "stories"; band: Band };
/** AI 읽기 수업 파일. 고정 수업의 내용 파일(SeedContentPath)이 아니라 완전성 · 풀이 검사 · 시드 보기가 보지 않는다. */
export type TutorSeedPath = {
  kind: "tutor";
  area: TutorSeedArea;
  level: number;
  unit: number;
  no: number;
};
export type SeedPath =
  | { kind: "reference"; name: SeedFileName }
  | SeedContentPath
  | TutorSeedPath
  | { kind: "checks"; target: SeedContentPath }
  | { kind: "reviews"; area: Area; level: number };

function parseContentPath(parts: readonly string[]): SeedContentPath | null {
  const [dir, a, b, c] = parts;
  if (dir === "lessons" && parts.length === 4) {
    const area = areaOf(a);
    const level = levelOf(b);
    const unitMatch = c?.endsWith(".json")
      ? c.slice(0, -".json".length)
      : undefined;
    const unit = nonNegative(unitMatch);
    if (!area || level === undefined || unit === undefined) return null;
    if (!isUnitOf(area, level, unit)) return null;
    return { kind: "lessons", area, level, unit };
  }
  if (dir === "level-tests" && parts.length === 3) {
    const area = areaOf(a);
    const level = levelOf(
      b?.endsWith(".json") ? b.slice(0, -".json".length) : undefined,
    );
    if (!area || level === undefined) return null;
    return { kind: "level-tests", area, level };
  }
  if (dir === "placement" && parts.length === 2) {
    const area = PLACEMENT_AREAS.find((x) => `${x}.json` === a);
    return area ? { kind: "placement", area } : null;
  }
  if (dir === "stories" && parts.length === 2) {
    const band = BAND_INFOS.find((x) => `${x.band}.json` === a);
    return band ? { kind: "stories", band: band.band } : null;
  }
  return null;
}

function parseTutorPath(parts: readonly string[]): TutorSeedPath | null {
  const [, areaText, levelText, fileText] = parts;
  const match = /^([0-9]+)-([0-9]+)\.json$/.exec(fileText ?? "");
  const area = tutorAreaOf(areaText);
  const level = levelOf(levelText);
  const unit = positive(match?.[1]);
  const no = positive(match?.[2]);
  if (
    parts.length !== 4 ||
    !area ||
    level === undefined ||
    unit === undefined ||
    no === undefined ||
    !isUnitOf(area, level, unit)
  )
    return null;
  return { kind: "tutor", area, level, unit, no };
}

/** seed/ 뿌리 기준 경로(`/` 로 나눔)를 푼다. 배치에 없는 경로면 null. */
export function parseSeedPath(path: string): SeedPath | null {
  const name = (Object.keys(SEED_FILES) as SeedFileName[]).find(
    (k) => SEED_FILES[k] === path,
  );
  if (name) return { kind: "reference", name };
  const parts = path.split("/");
  if (parts[0] === "checks") {
    const target = parseContentPath(parts.slice(1));
    return target ? { kind: "checks", target } : null;
  }
  if (parts[0] === "tutor") return parseTutorPath(parts);
  if (parts[0] === "reviews" && parts.length === 2) {
    const match = /^([a-z]+)-([1-9][0-9]*)\.json$/.exec(parts[1] ?? "");
    const area = areaOf(match?.[1]);
    const level = levelOf(match?.[2]);
    if (!area || level === undefined) return null;
    return { kind: "reviews", area, level };
  }
  return parseContentPath(parts);
}

/** 내용 파일 경로를 만든다(parseSeedPath 의 반대). */
export function contentFilePath(target: SeedContentPath): string {
  switch (target.kind) {
    case "lessons":
      return lessonFilePath(target.area, target.level, target.unit);
    case "level-tests":
      return levelTestFilePath(target.area, target.level);
    case "placement":
      return placementFilePath(target.area);
    case "stories":
      return storyFilePath(target.band);
  }
}

// ── AI 출력 꼴(6.2 · 3.3, C54 (2)) ────────────────────────────────

/** 6.2 쓰기 확인: 고칠 곳 최대 1개. */
export const WRITING_CHECK_FIX_MAX = 1;
/** 6.2 쓰기 확인: 헷갈리는 보기 1~2개(3.3 '보기 2~3개' = 바른 표현 + 이것). */
export const WRITING_CHECK_DISTRACTORS = { min: 1, max: 2 } as const;
/** 3.3 · 6.2 채점표 세 항목(과제 충족 · 문법 · 어휘). */
export const RUBRIC_ITEMS = ["task", "grammar", "vocabulary"] as const;
/** 6.2 채점표 · 말하기 내용 · 문법 점수 범위(1~4). */
export const AI_SCORE = { min: 1, max: 4 } as const;
/** 6.2 말하기 평가 판정(맞음 · 부분 · 다시). */
export const SPEAKING_JUDGEMENTS = ["correct", "partial", "retry"] as const;
/** 6.2 말하기 4~8단계 문법 지적 최대 1개. */
export const SPEAKING_GRAMMAR_NOTE_MAX = 1;
/** 6.2 · 3.3 생각 꺼내기: 보기 3개 · 쓰기에 쓸 영어 단어 4~6개 · 문장 시작 틀 2개. */
export const THINKOUT_OPTIONS = 3;
export const THINKOUT_WORDS = { min: 4, max: 6 } as const;
export const THINKOUT_STARTERS = 2;
/** 6.1 '1회 다시 요청' · 8절 '재시도 1회' — 논리 호출 하나의 시도 상한. */
export const AI_ATTEMPTS_MAX = 2;
/** 6.1 '기다림은 타임아웃의 두 배를 넘지 않게'. */
export const AI_WAIT_TIMEOUT_MULTIPLE = 2;
