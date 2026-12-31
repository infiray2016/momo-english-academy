// 학습 기록 테이블 16(정본 5절, plan-p03a 파일별 값 2 · 3).
// server-only 를 가져오지 않는다. 시각 열에 기본값을 두지 않는다(한 시계, 11절 (4-1)).
// 프로필 쪽 행은 프로필을 따라 지우고(5.1), 시드 행을 가리키는 키는 지우기를 막는다(5절).
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  customType,
  date,
  doublePrecision,
  index,
  integer,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { HOME_FAMILY_ID } from "../../core/family/home";
import {
  areaEnum,
  askKindEnum,
  attemptStatusEnum,
  heardHelpEnum,
  hintKindEnum,
  inputModeEnum,
  koHelpFallbackEnum,
  koHelpKindEnum,
  lessons,
  levelTestKindEnum,
  sessionKindEnum,
  sessionStatusEnum,
  speakerEnum,
  starReasonEnum,
  talkSegmentEnum,
  vocab,
  vocabStateEnum,
  writingPartEnum,
} from "./content";
import { families } from "./family";
import { jsonb } from "./jsonb";

const tstz = (name: string) =>
  timestamp(name, { withTimezone: true, mode: "date" });
const day = (name: string) => date(name, { mode: "string" });
/** 열쇠의 차례까지 쓴 그대로 보관하는 json 칸. jsonb 는 그 차례를 지키지 않는다. 받은 값을 다시 풀지 않는 까닭은 jsonb.ts 와 같다. */
const json = customType<{ data: unknown; driverData: unknown }>({
  dataType() {
    return "json";
  },
  toDriver(value) {
    return JSON.stringify(value);
  },
  fromDriver(value) {
    return value;
  },
});

export const profiles = pgTable("profiles", {
  id: uuid("id").primaryKey().defaultRandom(),
  displayName: text("display_name").notNull(),
  englishName: text("english_name").notNull(),
  // 영어 이름이 vocab 단어와 같을 때의 별명(FR-1)
  toriNickname: text("tori_nickname"),
  avatar: text("avatar").notNull(),
  topicBundle: text("topic_bundle").notNull(),
  alphabetStart: boolean("alphabet_start").notNull(),
  // 안내 종류 → 보인 시각
  noticesSeen: jsonb("notices_seen").notNull().default({}),
  // 고른 회화 선생님(seed/teachers.json 키). 비었으면 아직 고르지 않음 — 5절 · C130, 선생님 화면 plan 값 7
  teacherKey: text("teacher_key"),
  // 어느 가족의 아이인가. 기본값(우리 집)은 옛 앱이 도는 동안만 두고 마이그레이션 B 에서 없앤다(다른 가족 spec 설계 6).
  // 아이가 남은 가족은 지울 수 없다. 가족을 지울 때는 아이를 먼저 지운다
  familyId: uuid("family_id")
    .notNull()
    .default(HOME_FAMILY_ID)
    .references(() => families.id, { onDelete: "restrict" }),
}).enableRLS();

const profileRef = () =>
  uuid("profile_id")
    .notNull()
    .references(() => profiles.id, { onDelete: "cascade" });

export const profileTracks = pgTable(
  "profile_tracks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    profileId: profileRef(),
    area: areaEnum("area").notNull(),
    // 배치 전 비움
    level: smallint("level"),
    unit: smallint("unit"),
    placementLevel: smallint("placement_level"),
    chosenStartLevel: smallint("chosen_start_level"),
    graduated: boolean("graduated").notNull().default(false),
    nextLevelPending: boolean("next_level_pending").notNull().default(false),
    // 회화 행
    friendship: smallint("friendship"),
    toriStoriesOpened: smallint("tori_stories_opened"),
    // 구간 → 그 구간에서 연 토리 이야기 수(C98 — 열 하나면 구간이 바뀔 때 앞 구간 기록을 잃는다)
    toriStoriesByBand: jsonb("tori_stories_by_band"),
  },
  (t) => [
    unique("profile_tracks_profile_area_unique").on(t.profileId, t.area),
    check("profile_tracks_level_check", sql`${t.level} >= 1`),
    check("profile_tracks_unit_check", sql`${t.unit} >= 0`),
  ],
).enableRLS();

export const levelTests = pgTable(
  "level_tests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    profileId: profileRef(),
    kind: levelTestKindEnum("kind").notNull(),
    area: areaEnum("area").notNull(),
    level: smallint("level"),
    round: smallint("round").notNull(),
    // 벌
    form: smallint("form").notNull(),
    startRevision: integer("start_revision").notNull(),
    settingsSnapshot: jsonb("settings_snapshot").notNull(),
    itemIds: jsonb("item_ids").notNull(),
    answers: jsonb("answers"),
    itemScores: jsonb("item_scores"),
    totalScore: doublePrecision("total_score"),
    passed: boolean("passed"),
    placementStartLevel: smallint("placement_start_level"),
    startedAt: tstz("started_at").notNull(),
    completedAt: tstz("completed_at"),
  },
  (t) => [
    check("level_tests_level_check", sql`${t.level} >= 1`),
    check("level_tests_start_revision_check", sql`${t.startRevision} >= 0`),
  ],
).enableRLS();

export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    profileId: profileRef(),
    area: areaEnum("area").notNull(),
    level: smallint("level"),
    unit: smallint("unit"),
    lessonId: uuid("lesson_id").references(() => lessons.id, {
      onDelete: "restrict",
    }),
    levelTestId: uuid("level_test_id").references(() => levelTests.id, {
      onDelete: "cascade",
    }),
    kind: sessionKindEnum("kind").notNull(),
    writingPart: writingPartEnum("writing_part"),
    talkSegment: talkSegmentEnum("talk_segment"),
    status: sessionStatusEnum("status").notNull(),
    score: doublePrecision("score"),
    // 영어로 말한 문장 수(C12 · C41)
    englishSentences: integer("english_sentences").notNull().default(0),
    startedAt: tstz("started_at").notNull(),
    completedAt: tstz("completed_at"),
    // 끝낸 학습일 — 완료 · 중단 때 채우고 진행 중은 비운다(C56 (1))
    learningDay: day("learning_day"),
    seedRevision: integer("seed_revision"),
    seedCorrection: integer("seed_correction"),
    // 수업을 열 때 고른 선생님 목소리와 말 빠르기(13절 C362, core/tts/choice 의 LessonVoice). 회화와 AI 읽기 수업만 적는다. 비면 후보 1번 · 보통
    voice: jsonb("voice"),
  },
  (t) => [
    // 프로필 × 영역마다 진행 중 세션은 하나다(5절)
    uniqueIndex("sessions_one_in_progress_unique")
      .on(t.profileId, t.area)
      .where(sql`${t.status} = 'in_progress'`),
    check("sessions_level_check", sql`${t.level} >= 1`),
    check("sessions_unit_check", sql`${t.unit} >= 0`),
  ],
).enableRLS();

const sessionRef = () =>
  uuid("session_id")
    .notNull()
    .references(() => sessions.id, { onDelete: "cascade" });

export const attempts = pgTable(
  "attempts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sessionId: sessionRef(),
    // 기기가 만든 시도 id
    clientAttemptId: text("client_attempt_id").notNull(),
    activityNo: smallint("activity_no").notNull(),
    input: jsonb("input"),
    attemptedAt: tstz("attempted_at").notNull(),
    aiFeedback: jsonb("ai_feedback"),
    score: doublePrecision("score"),
    // 단어별 정오
    wordResults: jsonb("word_results"),
    wordCount: integer("word_count"),
    status: attemptStatusEnum("status").notNull(),
  },
  (t) => [unique("attempts_client_attempt_id_unique").on(t.clientAttemptId)],
).enableRLS();

export const talkTurns = pgTable(
  "talk_turns",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sessionId: sessionRef(),
    turnNo: smallint("turn_no").notNull(),
    segment: talkSegmentEnum("segment").notNull(),
    clientAttemptId: text("client_attempt_id"),
    speaker: speakerEnum("speaker").notNull(),
    text: text("text"),
    inputMode: inputModeEnum("input_mode"),
    hintKind: hintKindEnum("hint_kind"),
    hintLevel: smallint("hint_level"),
    heardHelp: heardHelpEnum("heard_help"),
    targetWords: text("target_words").array(),
    askKind: askKindEnum("ask_kind"),
    selfUsedWords: text("self_used_words").array(),
    // 막힘으로 볼 말(C36)
    stuckPhrase: text("stuck_phrase"),
    // 되물음 표지(C218 — 1~6단계에서 선생님이 못 알아들어 되물은 아이 차례면 참이고 그 행의 stuck_phrase 는 비운다. 옛 행 · 그 밖은 비움)
    askAgain: boolean("ask_again"),
    // 회화 턴이 가리킨 카드 질문 번호(C19)
    cardQuestionNo: smallint("card_question_no"),
    saidWords: text("said_words").array(),
    // 1~3단계 토리 반응의 한국어 뜻(이어 하기 · 다시 흘림, C103)
    toriKo: text("tori_ko"),
    // 토리가 되풀이한 바른 문장
    recast: text("recast"),
    explanation: text("explanation"),
    newWords: text("new_words").array(),
    missionChecks: jsonb("mission_checks"),
    withinTarget: boolean("within_target"),
    overLength: boolean("over_length"),
    wordCount: integer("word_count"),
    sentUserMessage: text("sent_user_message"),
    // 다시 쓸 토리 차례
    toriRewrite: text("tori_rewrite"),
    // 토리 행이 붙인 1~3단계 AI 질문(영어 · 뜻 · 답 예시 · 힌트 단, C101)
    aiQuestion: jsonb("ai_question"),
    perceivedWaitMs: integer("perceived_wait_ms"),
    listenEndSeconds: doublePrecision("listen_end_seconds"),
    // C23
    confirmSkipped: boolean("confirm_skipped"),
    // 아이 행의 듣기 사건 요약(C149 — '모름'의 출처 · 기기 · 3D · 듣기마다 결과 · 끝난 까닭 · 길이 · 소리 · 읽기 관계, 글 · 소리 없음)
    clientListen: jsonb("client_listen"),
    // 선생님 행의 차례 정보 칸(C189 — 종류 · 갈래 · 카드 항목 · 노린 것 · 받침 · 도움 · AI 제안 · 소리 줄 글, 꼴은 core/conversation/move)
    move: jsonb("move"),
    // 아이 행의 이야기 방식 판정 기록(이야기 방식 spec 설계 8-4 — 앱 판정 · 기존 꼴 판정 · 차이 표지, 이야기 방식에서만 채우고 그 밖은 null. 학습 근거 · 흐름의 입력이 아니다)
    chatJudge: jsonb("chat_judge"),
    recordedAt: tstz("recorded_at").notNull(),
  },
  (t) => [
    uniqueIndex("talk_turns_client_attempt_id_unique")
      .on(t.clientAttemptId)
      .where(sql`${t.clientAttemptId} IS NOT NULL`),
  ],
).enableRLS();

/**
 * 회화 수업 안 한국어 문답(수업 안 한국어로 묻기 spec 판 3 설계 5 · plan 정한 것 7 · 13절 C225 (1)). talk_turns 에 넣지 않고 따로 둔다 — 그 표를
 * 읽는 셈(흐름 · '말했다' · 수행 근거 · 이월 · 통계)에 처음부터 보이지 않게 하려는 것이다. 턴 번호는 그때 열려 있던 아이 차례의 턴 번호(그 앞
 * 선생님 행의 턴 번호와 같다)이고 순번은 그 차례 안의 차례다. 답이 오기 전에는 갈래 · 답 칸이 비어 있다. question · say_ko · teach_en ·
 * teach_ko · shown_en 은 원문과 같이 지우는 칸이다(5.1, 원문 지우기는 1-나).
 */
export const talkKoHelps = pgTable(
  "talk_ko_helps",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sessionId: sessionRef(),
    turnNo: smallint("turn_no").notNull(),
    seq: smallint("seq").notNull(),
    // 기기가 만든 시도 id(같은 id 는 한 번만 저장한다)
    clientAttemptId: text("client_attempt_id").notNull(),
    // 가린 한국어 질문(이름 · 전화번호 · 주소를 가린 인식 글)
    question: text("question").notNull(),
    // 앱이 칸의 사실로 고친 갈래
    kind: koHelpKindEnum("kind"),
    // 화면에 보인 한국어 답
    sayKo: text("say_ko"),
    // 가르친 표현(글로 보이고 소리로 읽는다. 1~3단계의 옛 행은 소리로만 준 글 — text_shown 거짓)
    teachEn: text("teach_en"),
    // 새로 보인 영어 글(정한 것 7 — 다음 영어 턴의 힌트 종류 · 한 줄 · '말했다' 거름이 이 칸만 읽는다)
    shownEn: text("shown_en").array(),
    // 가르친 표현을 글로 보였는가
    textShown: boolean("text_shown"),
    // 소리를 한 번이라도 들려줬는가(다음 요청이 싣기 전에는 비어 있고, 비면 들은 것으로 본다)
    heard: boolean("heard"),
    // '알려 준 말 듣기' 누른 수
    replays: smallint("replays"),
    // 가르친 표현의 범위 밖 낱말 수
    outOfRange: smallint("out_of_range"),
    fallback: koHelpFallbackEnum("fallback"),
    // 그 질문까지의 듣기 요약(client_listen 과 같은 꼴, 언어 칸 포함, 글 없음)
    clientListen: jsonb("client_listen"),
    // 서버가 요청을 받은 때와 답을 돌려준 때
    askedAt: tstz("asked_at").notNull(),
    answeredAt: tstz("answered_at"),
    // 가르친 표현의 한국어 뜻(13절 C266 — 뜻이 없거나 이 칸이 생기기 전의 행은 비어 있다)
    teachKo: text("teach_ko"),
  },
  (t) => [
    unique("talk_ko_helps_turn_seq_unique").on(t.sessionId, t.turnNo, t.seq),
    unique("talk_ko_helps_client_attempt_id_unique").on(t.clientAttemptId),
  ],
).enableRLS();

/**
 * AI 읽기 수업의 지금 상태(읽기 수업을 앱으로 spec 'DB 에 더하는 것' 1번). 세션 하나에 한 행이고, 요청마다 이 행을 잠그고 읽어 다음 상태를 적는다.
 * 갈래 칸은 글이고 값은 서버의 규격이 지킨다(core/tutor/reading/shape). 닫히면 state 와 round_token 을 비운다.
 */
export const tutorLessons = pgTable("tutor_lessons", {
  sessionId: uuid("session_id")
    .primaryKey()
    .references(() => sessions.id, { onDelete: "cascade" }),
  profileId: profileRef(),
  // 하던 수업은 이 행의 글을 끝까지 쓴다
  lessonId: uuid("lesson_id")
    .notNull()
    .references(() => lessons.id, { onDelete: "restrict" }),
  // child · teacher · stalled · closed
  phase: text("phase").notNull(),
  turnNo: smallint("turn_no").notNull(),
  // 지금 차례의 몇 번째 부름인가
  roundNo: smallint("round_no").notNull(),
  // 도는 부름의 표. 둘째 거래는 이 값이 같을 때에만 응답을 적용한다
  roundToken: uuid("round_token"),
  roundStartedAt: tstz("round_started_at"),
  // 마지막으로 받은 시도 id(같은 요청이 다시 오면 한 번만 받는다)
  lastAttemptId: text("last_attempt_id"),
  // 수업을 열 때의 부모 설정(읽기 확인의 기준 수 · 더 풀기 허용)
  checkBase: smallint("check_base").notNull(),
  allowMore: boolean("allow_more").notNull(),
  // 부르는 속도(fast · standard). 빠른 출력이 거절되면 바로 standard 로 적는다
  speed: text("speed").notNull(),
  // 다르면 하던 수업을 잇지 않는다
  promptKey: text("prompt_key").notNull(),
  engineVersion: text("engine_version").notNull(),
  // 엔진의 상태 전체
  state: json("state"),
  // 아이가 편 뜻(받은 순서)
  peeks: jsonb("peeks").notNull().default([]),
  // 닫을 때 만드는 끝 종이의 자료
  recap: jsonb("recap"),
  // 선생님이 기본 수업을 처음 맺은 때
  baseDoneAt: tstz("base_done_at"),
  closedAt: tstz("closed_at"),
  updatedAt: tstz("updated_at").notNull(),
}).enableRLS();

/** AI 읽기 수업의 차례(spec 'DB 에 더하는 것' 2번). 공식 점수 · 숙달 · 단원 통과는 이 표를 읽지 않는다. */
export const tutorTurns = pgTable(
  "tutor_turns",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sessionId: sessionRef(),
    profileId: profileRef(),
    turnNo: smallint("turn_no").notNull(),
    // 기기가 만든 시도 id
    clientAttemptId: text("client_attempt_id").notNull(),
    // teach · check · extra_same · extra_new · ask
    segment: text("segment").notNull(),
    inputKind: text("input_kind").notNull(),
    deskKind: text("desk_kind").notNull(),
    materialId: text("material_id"),
    sentenceId: text("sentence_id"),
    // 추가 연습의 몇 번째 묶음인가
    batchNo: smallint("batch_no"),
    // 아이의 글은 이름 · 전화번호 · 주소를 가린 뒤의 것이다
    input: jsonb("input"),
    output: jsonb("output"),
    // 선생님의 응답 없이 닫혔으면 그 까닭
    noReply: text("no_reply"),
    // 문항의 갈래(info · content · relation)와 앱이 센 결과
    checkKind: text("check_kind"),
    result: text("result"),
    helped: boolean("helped"),
    // 첫 글자가 올 때까지와 다 올 때까지의 밀리초
    timing: jsonb("timing"),
    createdAt: tstz("created_at").notNull(),
  },
  (t) => [
    uniqueIndex("tutor_turns_session_turn_unique").on(t.sessionId, t.turnNo),
    uniqueIndex("tutor_turns_client_attempt_id_unique").on(t.clientAttemptId),
    index("tutor_turns_profile_created_idx").on(t.profileId, t.createdAt),
  ],
).enableRLS();

export const talkSummaries = pgTable("talk_summaries", {
  id: uuid("id").primaryKey().defaultRandom(),
  profileId: profileRef(),
  sessionId: sessionRef(),
  learningDay: day("learning_day").notNull(),
  summary: text("summary").notNull(),
  recordedAt: tstz("recorded_at").notNull(),
}).enableRLS();

export const vocabProgress = pgTable(
  "vocab_progress",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    profileId: profileRef(),
    vocabId: uuid("vocab_id")
      .notNull()
      .references(() => vocab.id, { onDelete: "restrict" }),
    state: vocabStateEnum("state").notNull(),
    streak: smallint("streak").notNull().default(0),
    nextReviewDay: day("next_review_day"),
    known: boolean("known").notNull().default(false),
    firstArea: areaEnum("first_area").notNull(),
    metAreas: areaEnum("met_areas").array().notNull(),
    firstMetDay: day("first_met_day").notNull(),
    // '말함' 행만
    saidDays: day("said_days").array(),
  },
  (t) => [
    unique("vocab_progress_profile_vocab_state_unique").on(
      t.profileId,
      t.vocabId,
      t.state,
    ),
  ],
).enableRLS();

export const unitProgress = pgTable(
  "unit_progress",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    profileId: profileRef(),
    area: areaEnum("area").notNull(),
    level: smallint("level").notNull(),
    unit: smallint("unit").notNull(),
    // 회차
    round: smallint("round").notNull(),
    startedAt: tstz("started_at").notNull(),
    startRevision: integer("start_revision").notNull(),
    settingsVersion: bigint("settings_version", { mode: "number" }).notNull(),
    settingsSnapshot: jsonb("settings_snapshot").notNull(),
    remedialCount: smallint("remedial_count").notNull().default(0),
    // 부모 확인 상태. 값은 P12 가 정한다(C56 (4))
    parentCheck: text("parent_check"),
    lastJudgement: jsonb("last_judgement"),
    lastJudgedAt: tstz("last_judged_at"),
    passedAt: tstz("passed_at"),
  },
  (t) => [
    unique("unit_progress_round_unique").on(
      t.profileId,
      t.area,
      t.level,
      t.unit,
      t.round,
    ),
    check("unit_progress_level_check", sql`${t.level} >= 1`),
    check("unit_progress_unit_check", sql`${t.unit} >= 0`),
    check("unit_progress_start_revision_check", sql`${t.startRevision} >= 0`),
  ],
).enableRLS();

export const starLedger = pgTable("star_ledger", {
  id: uuid("id").primaryKey().defaultRandom(),
  profileId: profileRef(),
  learningDay: day("learning_day").notNull(),
  area: areaEnum("area").notNull(),
  sessionId: uuid("session_id").references(() => sessions.id, {
    onDelete: "set null",
  }),
  reason: starReasonEnum("reason").notNull(),
  count: smallint("count").notNull(),
}).enableRLS();

export const badges = pgTable(
  "badges",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    profileId: profileRef(),
    area: areaEnum("area").notNull(),
    level: smallint("level").notNull(),
    unit: smallint("unit").notNull(),
    earnedAt: tstz("earned_at").notNull(),
  },
  (t) => [
    check("badges_level_check", sql`${t.level} >= 1`),
    check("badges_unit_check", sql`${t.unit} >= 0`),
  ],
).enableRLS();

export const rewards = pgTable("rewards", {
  id: uuid("id").primaryKey().defaultRandom(),
  profileId: profileRef(),
  name: text("name").notNull(),
  starsRequired: integer("stars_required").notNull(),
  unlockedAt: tstz("unlocked_at"),
  givenAt: tstz("given_at"),
}).enableRLS();

export const dailySentences = pgTable("daily_sentences", {
  id: uuid("id").primaryKey().defaultRandom(),
  profileId: profileRef(),
  learningDay: day("learning_day").notNull(),
  area: areaEnum("area").notNull(),
  sentence: text("sentence").notNull(),
  attemptId: uuid("attempt_id").references(() => attempts.id, {
    onDelete: "set null",
  }),
}).enableRLS();
