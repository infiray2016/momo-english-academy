// 회화 구조 비교 실험(13절 C234 · task-exp-harness)의 결과 파일 만들기: <out>/runs/*.jsonl 을 읽어 확인 항목 · 수치 · 나란히 표 · 가려 읽기 ·
// 예시 · 가려 읽는 판정의 채점표(judge-rubric.md)를 쓴다. 사용: node --env-file-if-exists=.env.local --import tsx scripts/exp/arch-report.ts --out <폴더>
// [--checks-only] [--count-tokens]. 판정이 끝난 뒤 --judges j1,j2 로 부르면 판정 결과만 방식별로 모은다(judge-summary.json · .md,
// 지난 실험의 judge-agg.py 를 옮김 — 가려 읽기 폴더 · 대응표는 건드리지 않는다).
// 시나리오 아이 역(SA~SG — task-x3 · 더한 아이 역 SH)의 수업이 있으면 시나리오마다 방식을 나란히 읽는 글(scenarios/<SA…SH>.md)도 낸다.
// --count-tokens 만 네트워크를 쓴다(방식마다 시스템 프롬프트의 입력 토큰 수 — count_tokens). 키 값은 출력하지 않는다.
// 아홉 관점(13절 C245 (3) — 묶음 T2 fix 3)은 nine-views.md · .json 에 방식마다 같은 정의의 수치와 사례 목록으로 낸다.
// 방식 CHAT(묶음 T2)의 수업이 있으면 chat.md · chat.json(spec '회화 대화 구조 R' 설계 13 '대본에서 셀 것' · 차례마다 값 · 긴 대본)을 더 쓴다. 긴 대본
// (variant long)은 시나리오 셈 · 나란히 글 · 가려 읽기에서 빼고 chat.md 에만 둔다. 재료 카드는 결과 폴더 setup.json 의 card 로 읽는다(없으면 replay).
import { randomInt } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type Anthropic from "@anthropic-ai/sdk";
import type { LeadCandidateLex } from "../../src/core/conversation/lead-candidate";
import { isClosingQuestion } from "../../src/core/conversation/question-check";
import {
  MORE_PROMPT,
  normalizeSpoken,
} from "../../src/core/conversation/spoken";
import { splitSentences } from "../../src/core/seed/text";
import { createScriptClient, readApiKey } from "../ai-contract";
import {
  P_SYSTEM,
  P_UNIT_WORDS,
  pChildMessageOf,
  pStatusOf,
} from "./arch-arm-p";
import {
  isQArm,
  Q_ARM_LABEL,
  Q_ARMS,
  Q_MORE_MESSAGE,
  type QArm,
  qChildMessageOf,
} from "./arch-arm-q";
import {
  C_START_MESSAGE,
  childHasNoise,
  childPersonaOf,
  EXTRA_SCENARIO_CHILDREN,
  type ExtraScenarioKey,
  heardByChild,
  SCENARIO_CHILDREN,
  type ScenarioKey,
  scenarioTitleOf,
  wrapChoiceMessageOf,
} from "./arch-arms";
import {
  type Arm,
  type Branch,
  type CallLog,
  type ChildTurnLog,
  type LeadTurnLog,
  type LessonLog,
  type LogLine,
  SETUP_CARDS,
  type SetupCard,
  setupOf,
  type TeacherTurnLog,
} from "./arch-compare";
import {
  AC11_COST_USD,
  AC11_DIFF_MS,
  AC11_EARLY_TURNS,
  AC11_LATE_TURNS,
  type AskedQuestion,
  afterSilenceOf,
  alertAlternativeOf,
  type ChatCounts,
  chatCallLatencyOf,
  chatCountsOf,
  chatLongSummaryOf,
  chatTurnRowsOf,
  effectiveBranchesOf,
  endingOf,
  type FirstSent,
  type FirstSentence,
  firstSentenceStatsOf,
  firstSentStatsOf,
  flat,
  followSentenceOf,
  HARD_FORMS,
  hardFormCountsOf,
  isAlertedTurn,
  type JudgeFile,
  type JudgeSummary,
  judgeSummaryOf,
  median,
  NINE_VIEW_TITLES,
  type NineView,
  nineViewsOf,
  OWN_WORDS,
  ownWordTurnsOf,
  PERCEPTION_WHEN,
  percentile,
  perceptionTurnsOf,
  questionStatsOf,
  questionsIn,
  SAID_CATEGORIES,
  type SaidCounts,
  saidCountsOf,
  sameQuestionsBesideClosingOf,
  sameQuestionsOf,
  silenceBlocksOf,
  silentInputOf,
  silentLabelOf,
  type ViewCell,
  wordCount,
} from "./arch-metrics";
import { NOISE_TURNS } from "./arch-noise";
import {
  type ChatLevelRow,
  type ChatNoteRow,
  chatExampleMarkdownOf,
  chatExampleShareOf,
  chatLevelMarkdownOf,
  chatLevelTableOf,
  chatNoteMarkdownOf,
  chatNoteTableOf,
  echoPairOf,
  turnLevelFitOf,
} from "./chat-level";

const ARM_ORDER: readonly Arm[] = [
  "A",
  "B",
  "C",
  "C2",
  "P",
  "N",
  "Q",
  "QP",
  "R",
  "R2",
  "R3",
  "R3M",
  "R3O",
  "CHAT",
];

/** 결과 글에 쓰는 방식 이름(QP 는 Q+ — 명령에서만 QP). */
function armLabel(arm: Arm): string {
  return isQArm(arm) ? Q_ARM_LABEL[arm] : arm;
}

/** 기록에 든 방식만(차례대로). */
function armsIn(lessons: readonly Lesson[]): Arm[] {
  return ARM_ORDER.filter((a) => lessons.some((l) => l.meta.arm === a));
}
const BRANCHES: readonly Branch[] = [
  "그대로 나감",
  "질문을 다시 쓰게 함",
  "카드의 질문으로 바꿈",
  "고정 문구를 붙임",
  "모델의 문장을 지움",
  "모델을 부르지 않은 고정 차례",
];
/** 이야기 방식의 1~3단계 소리 줄 빼기 갈래(BRANCHES 밖 — 있을 때만 수치 칸에 둔다, T2 fix 4 (라)). */
const SOUND_LINE: Branch = "소리 줄로 뺌";

export type Lesson = {
  name: string;
  meta: LessonLog;
  calls: CallLog[];
  teachers: TeacherTurnLog[];
  children: ChildTurnLog[];
};

export function readLessons(dir: string): Lesson[] {
  const runs = join(dir, "runs");
  return readdirSync(runs)
    .filter((f) => f.endsWith(".jsonl"))
    .sort()
    .map((f) => {
      const lines = readFileSync(join(runs, f), "utf8")
        .split("\n")
        .filter((l) => l.trim() !== "")
        .map((l) => JSON.parse(l) as LogLine);
      const meta = lines.find((l): l is LessonLog => l.type === "lesson");
      if (!meta) throw new Error(`수업 줄 없음: ${f}`);
      return {
        name: meta.lesson,
        meta,
        calls: lines.filter((l): l is CallLog => l.type === "call"),
        teachers: lines.filter(
          (l): l is TeacherTurnLog => l.type === "teacher_turn",
        ),
        children: lines.filter(
          (l): l is ChildTurnLog => l.type === "child_turn",
        ),
      };
    });
}

const pct = (v: number | null) =>
  v === null ? "-" : `${Math.round(v * 1000) / 10}%`;
const num = (v: number | null, d = 2) =>
  v === null ? "-" : String(Math.round(v * 10 ** d) / 10 ** d);
const cell = (t: string) => t.replaceAll("|", "\\|").replaceAll("\n", "<br>");

// ── 수치 ─────────────────────────────────────────────────────────

export type LessonMetrics = ReturnType<typeof lessonMetricsOf>;

function sumUsage(calls: readonly CallLog[]) {
  const t = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, costUsd: 0 };
  for (const c of calls) {
    const u = c.response.usage;
    if (!u) continue;
    t.input += u.input;
    t.output += u.output;
    t.cacheRead += u.cacheRead;
    t.cacheWrite += u.cacheWrite;
    t.costUsd += c.response.costUsd ?? 0;
  }
  t.costUsd = Math.round(t.costUsd * 1e6) / 1e6;
  return t;
}

export function lessonMetricsOf(lesson: Lesson) {
  const finals = lesson.teachers.map((t) => heardByChild(t.final));
  const responses = lesson.teachers.filter((t) => t.childTurn > 0);
  const teacherWords = finals.map(wordCount);
  const childWords = lesson.children.map((c) =>
    c.action === "speak" ? wordCount(c.says) : 0,
  );
  const sumT = teacherWords.reduce((a, b) => a + b, 0);
  const sumC = childWords.reduce((a, b) => a + b, 0);
  const asked: AskedQuestion[] = lesson.teachers.flatMap((t) =>
    questionsIn(heardByChild(t.final)).map((q) => ({
      turn: t.childTurn,
      text: q,
    })),
  );
  const called = lesson.teachers.filter((t) => t.called);
  const changed = called.filter(
    (t) => flat(t.final) !== flat(t.modelFirstSpoken ?? ""),
  );
  // 이야기 방식은 기록의 이름표를 다시 매긴다(T2 fix 4 (라) — 소리 줄 빼기를 '고정 문구'로 적었던 지난 기록). '소리 줄로 뺌' 칸은 있을 때만 둔다(지난 metrics.json 과 칸이 같게)
  const effective = lesson.teachers.map(effectiveBranchesOf);
  const branchCounts: Record<string, number> = Object.fromEntries(
    BRANCHES.map((b) => [b, effective.filter((bs) => bs.includes(b)).length]),
  );
  const soundLine = effective.filter((bs) => bs.includes(SOUND_LINE)).length;
  if (soundLine > 0) branchCounts[SOUND_LINE] = soundLine;
  const perTurnMs = responses.filter((t) => t.called).map((t) => t.ms);
  const firstMs = responses.flatMap((t) =>
    t.firstMs === null ? [] : [t.firstMs],
  );
  const teacherCalls = lesson.calls.filter((c) => c.kind !== "child");
  const fit = responses.map((t) => t.levelFit);
  // 수준 칸(검토 I-1): CHAT 은 앱 기록만(기록 없는 옛 차례는 셈에서 빼 unrecordedTurns), 다른 방식은 지난 셈 그대로 — chat-level turnLevelFitOf
  const isChat = lesson.meta.arm === "CHAT";
  const levels = responses.map(turnLevelFitOf);
  const counted = levels.flatMap((l) => (l === null ? [] : [l]));
  const ending = endingOf(lesson.meta, lesson.teachers);
  return {
    lesson: lesson.name,
    arm: lesson.meta.arm,
    child: lesson.meta.child,
    seed: lesson.meta.seed,
    childTurns: lesson.meta.childTurns,
    ended: lesson.meta.ended,
    attempt: lesson.meta.attempt,
    questions: questionStatsOf(finals),
    words: {
      teacherPerTurn: finals.length === 0 ? null : sumT / finals.length,
      childPerTurn: childWords.length === 0 ? null : sumC / childWords.length,
      childShare: sumT + sumC === 0 ? null : sumC / (sumT + sumC),
    },
    sameQuestions: sameQuestionsOf(asked),
    /** AC-11 '같은 글자 질문 0' 셈: 마무리 상수 물음을 빼고 따로 센다(검토 rev-x2 M-2 — 옛 칸 sameQuestions 는 그대로). */
    sameQuestionsBesideClosing: sameQuestionsBesideClosingOf(asked),
    intervention: {
      calledTurns: called.length,
      changedTurns: changed.length,
      changedRatio: called.length === 0 ? null : changed.length / called.length,
      branches: branchCounts,
    },
    calls: {
      perChildTurnMean:
        responses.length === 0
          ? null
          : responses.reduce((a, t) => a + t.calls, 0) / responses.length,
      perChildTurnMax: Math.max(0, ...responses.map((t) => t.calls)),
      msMedian: median(perTurnMs),
      msP95: percentile(perTurnMs, 95),
      msMax: perTurnMs.length === 0 ? null : Math.max(...perTurnMs),
      firstMsMedian: median(firstMs),
      firstMsP95: percentile(firstMs, 95),
      perTurnMs,
      firstMs,
    },
    tokens: sumUsage(teacherCalls),
    childRoleTokens: sumUsage(lesson.calls.filter((c) => c.kind === "child")),
    levelFit: {
      turns: fit.length,
      // CHAT 차례는 앱 기록(move.chat.level — 안내문의 두 문장 자 · 앱 범위 검사)만 읽는다(13절 C261 FR-1 · 검토 I-1). 다른 방식은 지난 값 그대로
      overSentenceMaxTurns: counted.filter((l) => l.overSentenceMax).length,
      longSentences: counted.reduce((a, l) => a + l.longSentences, 0),
      offbandTurns: counted.filter((l) => l.offbandWords > 0).length,
      // 낱말 · 형태 목록은 앱 기록에 없어(수만) CHAT 은 비우고 옛 자 목록을 levelFitChat 에 따로 둔다
      offbandWords: isChat
        ? []
        : [...new Set(fit.flatMap((f) => f.offbandWords))],
      offbandFormTurns: counted.filter((l) => l.offbandForms > 0).length,
      offbandForms: isChat
        ? []
        : [...new Set(fit.flatMap((f) => f.offbandForms))],
    },
    /**
     * CHAT 수준 칸의 출처(검토 I-1): 위 levelFit 의 수는 앱 기록에서 세었고, 기록 없는 차례(unrecordedTurns)는 뺐다. oldScale 목록은 실행 때 적은 지난
     * 셈(나간 글 · 줄임꼴 펼침)의 낱말 · 형태로 읽기 돕기일 뿐 판정에 쓰지 않는다. 다른 방식은 null.
     */
    levelFitChat: isChat
      ? {
          source: "app_record" as const,
          unrecordedTurns: levels.filter((l) => l === null).length,
          oldScaleOffbandWords: [
            ...new Set(fit.flatMap((f) => f.offbandWords)),
          ],
          oldScaleOffbandForms: [
            ...new Set(fit.flatMap((f) => f.offbandForms)),
          ],
        }
      : null,
    /** 어려운 꼴 셈(기록 전용 · 기계 어림 — T2 fix 4 (다), 단계 검사와 같은 범위: 아이 차례 뒤 선생님 차례). 새 칸이라 지난 칸은 그대로다. */
    hardForms: hardFormCountsOf(responses),
    // X1(spec '회화 Claude 주도' 설계 9): 아래 둘은 옛 기록에도 셈이 나오도록 새 칸으로만 더한다(위 칸의 값은 그대로)
    firstSentence: firstSentenceStatsOf(firstSentencesOf(responses)),
    // X2: 아이에게 첫 문장이 나간 때(받아 둔 차례를 가름) · 새 엔진(N) 기록 셈 — 새 칸으로만 더한다(옛 기록은 비거나 null)
    firstSent: firstSentStatsOf(firstSentsOf(responses)),
    lead: leadMetricsOf(lesson),
    /** N: 인사 끝 차례에 접은 입구 start 호출(차례당 호출 수 · 시간 밖 — 검토 rev-x2 M-4). 없으면 null. */
    entryStart: entryStartOf(lesson.teachers),
    ending: {
      how: ending.how,
      line: ending.line,
      reason: ending.reason,
      choices: ending.choices.map((c) => ({
        childTurn: c.childTurn,
        kind: c.kind,
        picked: c.picked,
        continued: c.continued,
      })),
    },
  };
}

/** 인사 끝 차례에 접은 입구 start 호출의 수 · 시간 · 첫 문장이 나간 때(N 만, 검토 rev-x2 M-4). */
function entryStartOf(teachers: readonly TeacherTurnLog[]) {
  const entries = teachers.flatMap((t) => (t.entryStart ? [t.entryStart] : []));
  if (entries.length === 0) return null;
  return {
    turns: entries.length,
    calls: entries.reduce((a, e) => a + e.calls, 0),
    ms: entries.map((e) => e.ms),
    firstSentMs: entries.flatMap((e) => (e.firstSent ? [e.firstSent.ms] : [])),
  };
}

/** 아이에게 첫 문장이 나간 때(아이 차례 뒤 선생님 차례만 — 고르기 뒤 이음 · 옛 기록 · 부르지 않은 차례는 뺀다). */
function firstSentsOf(responses: readonly TeacherTurnLog[]): FirstSent[] {
  return responses.flatMap((t) =>
    t.afterChoice !== true && t.firstSent ? [t.firstSent] : [],
  );
}

/** 받아 둔 차례 표지(move.lead.gate 에 문장 문 걸림과 섞여 있어 이름으로 가린다 — 검토 rev-s1 M-3). */
const HELD_GATES = ["held_say", "held_question"] as const;

/**
 * 새 엔진(N) 수업 하나의 기록 셈(회화 Claude 주도 설계 5 · 6 · 9, plan 10번 · 브리프 X2 3): (가) 차이 표 셈(LessonLog.lead — core
 * leadCandidateTableOf), (나) 좁은 정의에 걸린 차례 · 다시 말하기 수와 결과, (다) 받아 둔 차례(held_say · held_question — gate 이름으로 가림)의
 * 수와 시간(본 호출 시간 + 다시 말하기 시간으로 다시 셈 — 검토 rev-s1 M-2), (라) 마무리 차례인데 읽기가 막힘이었던 차례(검토 rev-s1 M-4).
 * 새 엔진 기록이 없는 수업은 null.
 */
export function leadMetricsOf(lesson: Pick<Lesson, "meta" | "teachers">) {
  const logs = lesson.teachers.flatMap((t): LeadTurnLog[] =>
    t.lead ? [t.lead] : [],
  );
  if (logs.length === 0 && !lesson.meta.lead) return null;
  const narrow = logs.flatMap((l) => (l.narrow ? [l.narrow] : []));
  // (다)는 (차)와 같은 범위로 센다: 아이 차례 뒤 차례만(입구 start · 고르기 뒤 more 는 뺌 — 검토 rev-x2 M-1)
  const childLogs = logs.filter((l) => l.entry === "child");
  const heldOf = (name: (typeof HELD_GATES)[number]) =>
    childLogs.filter((l) => l.gate.includes(name));
  const heldLogs = childLogs.filter((l) =>
    HELD_GATES.some((g) => l.gate.includes(g)),
  );
  const heldMs = heldLogs.map((l) => l.ms + (l.retryMs ?? 0));
  const gateCounts: Record<string, number> = {};
  for (const l of logs)
    for (const g of l.gate)
      if (!(HELD_GATES as readonly string[]).includes(g))
        gateCounts[g] = (gateCounts[g] ?? 0) + 1;
  const counts = lesson.meta.lead?.table.counts ?? null;
  return {
    turns: logs.length,
    byEntry: {
      child: logs.filter((l) => l.entry === "child").length,
      start: logs.filter((l) => l.entry === "start").length,
      more: logs.filter((l) => l.entry === "more").length,
    },
    /** (가) 차이 표 셈(지금 판정에만 · 새 후보에만 · 갈래별 · 막힌 뒤 고르기로 빠진 차례 · Claude 후보 어긋남). */
    diff: counts,
    diffWords: (lesson.meta.lead?.table.words ?? [])
      .filter((w) => w.side === "current_only" || w.side === "candidate_only")
      .map((w) => ({
        word: w.word,
        side: w.side,
        differFrom: w.differFrom,
        categories: w.categories,
      })),
    /** (나) 좁은 정의. */
    narrow: {
      turns: narrow.length,
      called: narrow.filter((n) => n.called).length,
      /** 서버라면 시간 예산(questionRetryFits) 밖이라 다시 말하지 않았을 차례(기록만 — 검토 rev-x2 M-3). 옛 기록 · 칸 없음은 세지 않는다. */
      overBudget: narrow.filter((n) => n.fits === false).length,
      replaced: narrow.filter((n) => n.retry !== "").length,
      againHit: narrow.filter((n) => n.again).length,
      kept: narrow.filter((n) => n.retry === "").length,
      items: narrow.map((n) => n.item),
    },
    /** (다) 받아 둔 차례(아이 차례 뒤만 — (차)와 같은 범위). */
    held: {
      say: heldOf("held_say").length,
      question: heldOf("held_question").length,
      msMedian: median(heldMs),
      msP95: percentile(heldMs, 95),
      ms: heldMs,
    },
    /** (라) 마무리 차례 · 막힘. */
    closing: {
      turns: logs.filter((l) => l.closing).length,
      stuckReading: logs.filter((l) => l.closingStuck.reading).length,
      stuckEffective: logs.filter((l) => l.closingStuck.effective).length,
      added: logs.filter((l) => l.closingAdded).length,
    },
    /** 문장 문 걸림(받아 둔 표지 밖 — 안전 대사로 바뀐 검사 이름 · 힌트 막음). */
    gate: gateCounts,
    soundMoved: logs.filter((l) => l.soundMoved).length,
    removedTurns: logs.filter((l) => l.removed.length > 0).length,
    sayChanged: logs.filter(
      (l) => l.rawSay !== null && flat(l.say) !== flat(l.rawSay),
    ).length,
    failures: logs.filter((l) => l.failure !== null).length,
  };
}

/** 선생님 차례의 첫 문장 시각(옛 기록 · 부르지 않은 차례는 뺀다). */
function firstSentencesOf(
  responses: readonly TeacherTurnLog[],
): FirstSentence[] {
  return responses.flatMap((t) => (t.firstSentence ? [t.firstSentence] : []));
}

const ENDING_HOWS = [
  "app_closing",
  "teacher_closing",
  "turn_cap",
  "other",
] as const;
const ENDING_LABEL: Record<(typeof ENDING_HOWS)[number], string> = {
  app_closing: "앱의 마무리 차례",
  teacher_closing: "선생님이 스스로 마무리함",
  turn_cap: "아이 차례 상한",
  other: "그 밖",
};

/** 방식 하나의 모든 수업을 한데 모은 수치(차례 단위 비율은 차례를 모아서 다시 센다). */
export function armMetricsOf(arm: Arm, lessons: readonly Lesson[]) {
  const mine = lessons.filter((l) => l.meta.arm === arm);
  const per = mine.map(lessonMetricsOf);
  const finals = mine.flatMap((l) =>
    l.teachers.map((t) => heardByChild(t.final)),
  );
  const responses = mine.flatMap((l) =>
    l.teachers.filter((t) => t.childTurn > 0),
  );
  const sum = (f: (m: LessonMetrics) => number) =>
    per.reduce((a, m) => a + f(m), 0);
  const allMs = per.flatMap((m) => m.calls.perTurnMs);
  const allFirst = per.flatMap((m) => m.calls.firstMs);
  const tWords = finals.reduce((a, t) => a + wordCount(t), 0);
  const childAll = mine.flatMap((l) => l.children);
  const cWords = childAll.reduce(
    (a, c) => a + (c.action === "speak" ? wordCount(c.says) : 0),
    0,
  );
  const lessonsN = per.length || 1;
  return {
    arm,
    lessons: per.length,
    childTurns: sum((m) => m.childTurns),
    questions: {
      ...questionStatsOf(finals),
      longestQuestionRun: Math.max(
        0,
        ...per.map((m) => m.questions.longestQuestionRun),
      ),
    },
    words: {
      teacherPerTurn: finals.length === 0 ? null : tWords / finals.length,
      childPerTurn: childAll.length === 0 ? null : cWords / childAll.length,
      childShare: tWords + cWords === 0 ? null : cWords / (tWords + cWords),
    },
    sameQuestions: {
      exact: sum((m) => m.sameQuestions.exact),
      similarPairs: sum((m) => m.sameQuestions.similar.length),
    },
    sameQuestionsBesideClosing: {
      exact: sum((m) => m.sameQuestionsBesideClosing.exact),
      similarPairs: sum((m) => m.sameQuestionsBesideClosing.similar.length),
      closingConstant: sum((m) => m.sameQuestionsBesideClosing.closingConstant),
    },
    intervention: {
      calledTurns: sum((m) => m.intervention.calledTurns),
      changedTurns: sum((m) => m.intervention.changedTurns),
      changedRatio:
        sum((m) => m.intervention.calledTurns) === 0
          ? null
          : sum((m) => m.intervention.changedTurns) /
            sum((m) => m.intervention.calledTurns),
      branches: (() => {
        const out: Record<string, number> = Object.fromEntries(
          BRANCHES.map((b) => [b, sum((m) => m.intervention.branches[b] ?? 0)]),
        );
        const sound = sum((m) => m.intervention.branches[SOUND_LINE] ?? 0);
        if (sound > 0) out[SOUND_LINE] = sound;
        return out;
      })(),
    },
    calls: {
      perChildTurnMean:
        responses.length === 0
          ? null
          : responses.reduce((a, t) => a + t.calls, 0) / responses.length,
      perChildTurnMax: Math.max(0, ...responses.map((t) => t.calls)),
      msMedian: median(allMs),
      msP95: percentile(allMs, 95),
      msMax: allMs.length === 0 ? null : Math.max(...allMs),
      firstMsMedian: median(allFirst),
      firstMsP95: percentile(allFirst, 95),
    },
    tokensPerLesson: {
      input: sum((m) => m.tokens.input) / lessonsN,
      output: sum((m) => m.tokens.output) / lessonsN,
      cacheRead: sum((m) => m.tokens.cacheRead) / lessonsN,
      cacheWrite: sum((m) => m.tokens.cacheWrite) / lessonsN,
      costUsd: sum((m) => m.tokens.costUsd) / lessonsN,
    },
    costPerChildTurnUsd:
      sum((m) => m.childTurns) === 0
        ? null
        : sum((m) => m.tokens.costUsd) / sum((m) => m.childTurns),
    levelFit: {
      turns: sum((m) => m.levelFit.turns),
      overSentenceMaxTurns: sum((m) => m.levelFit.overSentenceMaxTurns),
      longSentences: sum((m) => m.levelFit.longSentences),
      offbandTurns: sum((m) => m.levelFit.offbandTurns),
      offbandFormTurns: sum((m) => m.levelFit.offbandFormTurns),
      offbandWords: [...new Set(per.flatMap((m) => m.levelFit.offbandWords))],
      offbandForms: [...new Set(per.flatMap((m) => m.levelFit.offbandForms))],
    },
    levelFitChat: (() => {
      const chats = per.flatMap((m) =>
        m.levelFitChat ? [m.levelFitChat] : [],
      );
      if (chats.length === 0) return null;
      return {
        source: "app_record" as const,
        unrecordedTurns: chats.reduce((a, c) => a + c.unrecordedTurns, 0),
        oldScaleOffbandWords: [
          ...new Set(chats.flatMap((c) => c.oldScaleOffbandWords)),
        ],
        oldScaleOffbandForms: [
          ...new Set(chats.flatMap((c) => c.oldScaleOffbandForms)),
        ],
      };
    })(),
    hardForms: hardFormCountsOf(responses),
    firstSentence: firstSentenceStatsOf(firstSentencesOf(responses)),
    firstSent: firstSentStatsOf(firstSentsOf(responses)),
    lead: leadArmOf(per),
    entryStart: (() => {
      const entries = per.flatMap((m) => (m.entryStart ? [m.entryStart] : []));
      if (entries.length === 0) return null;
      const first = entries.flatMap((e) => e.firstSentMs);
      return {
        turns: entries.reduce((a, e) => a + e.turns, 0),
        firstSentTurns: first.length,
        firstSentMsMedian: median(first),
        firstSentMsP95: percentile(first, 95),
      };
    })(),
    ending: {
      ...Object.fromEntries(
        ENDING_HOWS.map((h) => [
          h,
          per.filter((m) => m.ending.how === h).length,
        ]),
      ),
      /** 마무리 차례에서 두 단추가 나온 수업 · 고른 단추. */
      withButtons: per.filter((m) => m.ending.choices.length > 0).length,
      more: sum(
        (m) => m.ending.choices.filter((c) => c.picked === "more").length,
      ),
      stop: sum(
        (m) => m.ending.choices.filter((c) => c.picked === "stop").length,
      ),
    } as Record<(typeof ENDING_HOWS)[number], number> & {
      withButtons: number;
      more: number;
      stop: number;
    },
  };
}

/** 방식 하나의 새 엔진 기록 셈(수업 셈을 더함 — N 밖은 null). */
function leadArmOf(per: readonly LessonMetrics[]) {
  const leads = per.flatMap((m) => (m.lead ? [m.lead] : []));
  if (leads.length === 0) return null;
  const sum = (f: (l: (typeof leads)[number]) => number) =>
    leads.reduce((a, l) => a + f(l), 0);
  const heldMs = leads.flatMap((l) => l.held.ms);
  return {
    lessons: leads.length,
    turns: sum((l) => l.turns),
    diffWords: sum((l) => l.diff?.differ ?? 0),
    currentOnly: sum((l) => l.diff?.currentOnly ?? 0),
    candidateOnly: sum((l) => l.diff?.candidateOnly ?? 0),
    choicesDropped: sum((l) => l.diff?.choicesDropped ?? 0),
    narrowTurns: sum((l) => l.narrow.turns),
    narrowReplaced: sum((l) => l.narrow.replaced),
    narrowAgain: sum((l) => l.narrow.againHit),
    narrowKept: sum((l) => l.narrow.kept),
    heldSay: sum((l) => l.held.say),
    heldQuestion: sum((l) => l.held.question),
    heldMsMedian: median(heldMs),
    heldMsP95: percentile(heldMs, 95),
    closingTurns: sum((l) => l.closing.turns),
    closingStuckReading: sum((l) => l.closing.stuckReading),
    closingStuckEffective: sum((l) => l.closing.stuckEffective),
  };
}

/** 수업 하나의 '말했다' 셈(세 방식 같은 규칙 — 검토 rev-x2 I-2). */
export type SaidRow = { lesson: string; arm: Arm; counts: SaidCounts };

/** 수업마다 세 방식을 같은 규칙으로 센 '말했다' 수(기록만 읽는다 — 지난 실험의 기록 폴더에도 돈다). */
export function saidRowsOf(
  lessons: readonly Lesson[],
  lex: LeadCandidateLex,
): SaidRow[] {
  return lessons.map((l) => ({
    lesson: l.name,
    arm: l.meta.arm,
    counts: saidCountsOf(l, lex),
  }));
}

/** 방식 하나의 '말했다' 셈(수업 평균 · 갈래 합). */
export function saidArmOf(arm: Arm, rows: readonly SaidRow[]) {
  const mine = rows.filter((r) => r.arm === arm);
  const n = mine.length;
  const mean = (f: (c: SaidCounts) => number) =>
    n === 0 ? null : mine.reduce((a, r) => a + f(r.counts), 0) / n;
  return {
    arm,
    lessons: n,
    heardUnitMean: mean((c) => c.heardUnit.length),
    beyondTeacherMean: mean((c) => c.beyondTeacher.length),
    heardAcceptedMean: mean((c) => c.heardAccepted.length),
    heardByCategory: Object.fromEntries(
      SAID_CATEGORIES.map((k) => [
        k,
        mine.reduce((a, r) => a + r.counts.heardByCategory[k], 0),
      ]),
    ) as SaidCounts["heardByCategory"],
  };
}

/**
 * 결과 글 머리의 재료 줄(검토 rev-x2 I-1): 이 실행의 방식 A 가 실제 앱의 기능어 집합으로 돌았는지 적는다. 수업 줄의 materials 칸(이 고침 뒤의
 * 실행만 적음)으로 가르므로, 지난 실험의 기록 폴더를 다시 내면 '바로잡기 전'으로 적힌다.
 */
export function materialsNoteOf(lessons: readonly Lesson[]): string | null {
  const a = lessons.filter((l) => l.meta.arm === "A");
  if (a.length === 0) return null;
  const words = a.flatMap((l) =>
    l.meta.materials ? [l.meta.materials.functionWords] : [],
  );
  if (words.length === a.length && words.every((w) => w > 0))
    return `방식 A 를 실제 앱의 재료로 바로잡음(지난 실험의 A 와 이 한 점이 다름): 1~3단계 상황 차례 답 글 검사의 기능어 ${Math.min(...words)}개를 서버처럼 어휘 시드의 품사 칸(적재된 vocab.parts_of_speech)에서 읽었다. 지난 실험의 A 는 이 집합이 비어 기능어도 답 예시의 내용어로 보았다(검토 rev-x2 I-1).`;
  return "이 기록의 방식 A 는 바로잡기 전 판으로 돌았다: 1~3단계 상황 차례 답 글 검사의 기능어 집합이 비어 있었다(실제 앱보다 문장을 많이 잃음 — 검토 rev-x2 I-1).";
}

/** 결과 글의 표 하나(머리 · 표 · 빈 줄). 머리 아래 표 앞에 둘 글이 있으면 lead 로 준다. */
function mdSection(
  title: string,
  header: string[],
  body: string[][],
  lead: readonly string[] = [],
): string[] {
  return [
    `## ${title}`,
    "",
    ...lead.flatMap((line) => [line, ""]),
    `| ${header.join(" | ")} |`,
    `|${header.map(() => "---").join("|")}|`,
    ...body.map((r) => `| ${r.join(" | ")} |`),
    "",
  ];
}

/** (타) 열 이름(요청자에게 보일 말 — 검토 rev-x2-2 3절 권고). */
export const SAID_COLUMNS = {
  heardUnit: "(1) 아이 말에 나온 단원 단어",
  beyondTeacher: "(2) 선생님이 바로 앞에서 말하지 않은 단원 단어(가장 엄격)",
  heardAccepted: "(3) 새 후보 규칙(들린 글만)이 인정한 단원 단어",
} as const;

/**
 * (타) 세 방식을 같은 규칙으로 센 '말했다' 수의 결과 글(방식별 · 수업별). 표 머리에 이 값이 차례 조건을 세 방식 모두 적용하지 않은 넉넉한 값임을
 * 밝힌다(검토 rev-x2-2 N-2).
 */
export function saidMarkdownOf(said: readonly SaidRow[]): string[] {
  return [
    ...mdSection(
      "(타) 세 방식을 같은 규칙으로 센 '말했다' 수 — 방식별(수업 평균 · 갈래는 합)",
      [
        "방식",
        "수업",
        SAID_COLUMNS.heardUnit,
        SAID_COLUMNS.beyondTeacher,
        SAID_COLUMNS.heardAccepted,
        ...SAID_CATEGORIES.map((k) => `(3) ${k}`),
      ],
      ARM_ORDER.filter((a) => said.some((r) => r.arm === a)).map((a) => {
        const m = saidArmOf(a, said);
        return [
          a,
          String(m.lessons),
          num(m.heardUnitMean, 1),
          num(m.beyondTeacherMean, 1),
          num(m.heardAcceptedMean, 1),
          ...SAID_CATEGORIES.map((k) => String(m.heardByCategory[k])),
        ];
      }),
      [
        "이 표의 값은 힌트 종류 · 막힘 · 되묻기 · 한국어 도움의 조건을 세 방식 모두 적용하지 않아, 각 엔진의 지금 판정보다 넉넉한 값이다(세 방식을 같은 자로 견주려고 입력을 같게 맞춘 상한).",
      ],
    ),
    "입력은 기록의 들린 글 · 아이가 들은 바로 앞 선생님 말 · 따라 할 문장 · 단원 단어뿐이다. 따라 할 문장(A: 소리 줄, P: model_sentence, N: 새 엔진 소리 줄 — 새 엔진 기록이 없는 인사 토막 차례는 A 와 같은 소리 줄, Q · Q+: listen_sentence)은 아이가 들은 선생님 말에 글자 그대로 든 때만 쓴다(core leadModelOf 의 inSay 와 같은 대조). (1) · (2) 는 지금의 '만났다'와 같은 대조이고, (3) 은 core leadCandidateTableOf 의 셋째 값(후보 없이 들린 글만으로 매긴 갈래, 차례 × 낱말)을 세 방식에 같은 꼴의 행으로 적용한 것이다. 새 판정 규칙이 아니며, 각 방식의 지금 판정(Claude 후보에 기댐)과는 다른 자다.",
    "",
    ...mdSection(
      "(타) 수업별",
      [
        "수업",
        "말한 차례",
        SAID_COLUMNS.heardUnit,
        SAID_COLUMNS.beyondTeacher,
        SAID_COLUMNS.heardAccepted,
        "(3) 갈래(차례 × 낱말)",
      ],
      said.map((r) => [
        r.lesson,
        String(r.counts.turns),
        cell(
          `${r.counts.heardUnit.length}(${r.counts.heardUnit.join(", ") || "-"})`,
        ),
        cell(
          `${r.counts.beyondTeacher.length}(${r.counts.beyondTeacher.join(", ") || "-"})`,
        ),
        cell(
          `${r.counts.heardAccepted.length}(${r.counts.heardAccepted.join(", ") || "-"})`,
        ),
        cell(
          SAID_CATEGORIES.filter((k) => r.counts.heardByCategory[k] > 0)
            .map((k) => `${k} ${r.counts.heardByCategory[k]}`)
            .join(", ") || "-",
        ),
      ]),
    ),
  ];
}

export function metricsMarkdown(
  arms: ReturnType<typeof armMetricsOf>[],
  per: LessonMetrics[],
  pricesSource: string,
  extra: { materialsNote: string | null; said: SaidRow[] | null } = {
    materialsNote: null,
    said: null,
  },
): string {
  const rows = (title: string, header: string[], body: string[][]) =>
    mdSection(title, header, body);
  return [
    "# 수치(방식별 · 수업별)",
    "",
    ...(extra.materialsNote ? [extra.materialsNote, ""] : []),
    "선생님 차례는 아이가 들은 최종 영어(앱이 붙인 줄 포함, 수업 처음의 말 포함)다. 아이 낱말은 아이 역이 하려던 말(says)의 낱말이다. 시간은 선생님 쪽 호출(턴 · 다시 쓰기)만 더한 것이고 아이 역 호출은 넣지 않았다. 비용 단가는 저장소의 `" +
      pricesSource +
      "`(claude-sonnet-5-5 입력 $2 · 출력 $10 · 캐시 쓰기 $2.5 · 캐시 읽기 $0.1 / 100만 토큰)을 앱 함수 `src/core/ai/cost.ts` costOf 로 셈했다.",
    "",
    ...rows(
      "(가) 질문",
      [
        "방식",
        "선생님 차례",
        "질문 든 차례",
        "차례당 질문",
        "질문 둘 이상",
        "질문 차례 가장 긴 연속",
        "질문 없는 차례",
      ],
      arms.map((m) => [
        m.arm,
        String(m.questions.turns),
        pct(m.questions.questionTurnRatio),
        num(m.questions.questionsPerTurn),
        pct(m.questions.multiQuestionRatio),
        String(m.questions.longestQuestionRun),
        pct(m.questions.noQuestionRatio),
      ]),
    ),
    ...rows(
      "(나) 말의 양",
      ["방식", "차례당 선생님 낱말", "차례당 아이 낱말", "아이 말의 몫"],
      arms.map((m) => [
        m.arm,
        num(m.words.teacherPerTurn, 1),
        num(m.words.childPerTurn, 1),
        pct(m.words.childShare),
      ]),
    ),
    ...rows(
      "(다) 같은 질문 후보(수업 안)",
      [
        "방식",
        "앞 질문과 글자가 같은 질문",
        "낱말 겹침 0.6 이상 쌍",
        "마무리 상수 뺀 같은 글자 질문(AC-11)",
        "마무리 상수 물음(따로)",
      ],
      arms.map((m) => [
        m.arm,
        String(m.sameQuestions.exact),
        String(m.sameQuestions.similarPairs),
        String(m.sameQuestionsBesideClosing.exact),
        String(m.sameQuestionsBesideClosing.closingConstant),
      ]),
    ),
    ...rows(
      "(라) 앱의 개입",
      [
        "방식",
        "모델 부른 차례",
        "최종 말 ≠ 모델 처음 말",
        ...BRANCHES,
        `${SOUND_LINE}(CHAT 1~3단계 따라 할 문장 · 막힌 뒤 고르기 물음, 낱말이 모델 원문과 다르면 다른 갈래와 함께)`,
      ],
      arms.map((m) => [
        m.arm,
        String(m.intervention.calledTurns),
        `${m.intervention.changedTurns} (${pct(m.intervention.changedRatio)})`,
        ...[...BRANCHES, SOUND_LINE].map((b) =>
          String(m.intervention.branches[b] ?? 0),
        ),
      ]),
    ),
    ...rows(
      "(마) 호출 수 · 걸린 시간(아이 차례당, ms)",
      [
        "방식",
        "호출 평균",
        "호출 최대",
        "시간 중앙값",
        "시간 p95",
        "시간 최대",
        "첫 호출 중앙값",
        "첫 호출 p95",
      ],
      arms.map((m) => [
        m.arm,
        num(m.calls.perChildTurnMean),
        String(m.calls.perChildTurnMax),
        num(m.calls.msMedian, 0),
        num(m.calls.msP95, 0),
        num(m.calls.msMax, 0),
        num(m.calls.firstMsMedian, 0),
        num(m.calls.firstMsP95, 0),
      ]),
    ),
    ...rows(
      "(바) 수업당 토큰 · 비용(선생님 쪽, 평균)",
      [
        "방식",
        "입력",
        "출력",
        "캐시 읽기",
        "캐시 쓰기",
        "비용(달러)",
        "아이 차례당 비용",
      ],
      arms.map((m) => [
        m.arm,
        num(m.tokensPerLesson.input, 0),
        num(m.tokensPerLesson.output, 0),
        num(m.tokensPerLesson.cacheRead, 0),
        num(m.tokensPerLesson.cacheWrite, 0),
        num(m.tokensPerLesson.costUsd, 4),
        num(m.costPerChildTurnUsd, 5),
      ]),
    ),
    ...rows(
      "(사) 단계에 맞는 말(앱 검사를 기록 전용으로, 아이 차례 뒤 선생님 차례. CHAT 줄의 수는 앱 기록 move.chat.level 이고 기록 없는 차례는 뺐다 — 13절 C261 FR-1)",
      [
        "방식",
        "차례",
        "수준 기록 없음(CHAT — 셈에서 뺌)",
        "문장 수 상한 넘음",
        "긴 문장(단계 길이 넘음)",
        "범위 밖 낱말 든 차례",
        "범위 밖 형태 든 차례",
        "범위 밖 낱말(모음 · CHAT 은 옛 자, 판정에 쓰지 않음)",
        "범위 밖 형태(모음 · CHAT 은 옛 자, 판정에 쓰지 않음)",
      ],
      arms.map((m) => {
        const chat = m.levelFitChat;
        const oldScale = (list: readonly string[]) =>
          list.length === 0 ? "" : `옛 자: ${list.join(", ")}`;
        return [
          m.arm,
          String(m.levelFit.turns),
          chat === null ? "-" : String(chat.unrecordedTurns),
          String(m.levelFit.overSentenceMaxTurns),
          String(m.levelFit.longSentences),
          String(m.levelFit.offbandTurns),
          String(m.levelFit.offbandFormTurns),
          cell(
            chat === null
              ? m.levelFit.offbandWords.join(", ")
              : oldScale(chat.oldScaleOffbandWords),
          ),
          cell(
            chat === null
              ? m.levelFit.offbandForms.join(", ")
              : oldScale(chat.oldScaleOffbandForms),
          ),
        ];
      }),
    ),
    ...rows(
      "(사-2) 어려운 꼴(기록 전용 · 기계 어림, 아이 차례 뒤 선생님 차례 — 문장은 nine-views.md 관점 7 의 목록)",
      [
        "방식",
        "차례",
        "어려운 꼴이 든 차례",
        "든 문장",
        ...HARD_FORMS.map((f) => f.label),
      ],
      arms.map((m) => [
        m.arm,
        String(m.levelFit.turns),
        String(m.hardForms.turns),
        String(m.hardForms.sentences),
        ...HARD_FORMS.map((f) => String(m.hardForms.byForm[f.key])),
      ]),
    ),
    ...rows(
      "(아) 첫 문장 시간(아이 차례 뒤 선생님 첫 호출, 요청부터 아이에게 나갈 말 칸의 첫 문장이 끝난 때까지, ms)",
      [
        "방식",
        "잰 차례",
        "중앙값",
        "p95",
        "첫 문장이 물음 아닌 차례",
        "그 중앙값",
        "그 p95",
        "흘려 읽지 못해 호출 끝으로 잰 차례",
      ],
      arms.map((m) => [
        m.arm,
        String(m.firstSentence.turns),
        num(m.firstSentence.msMedian, 0),
        num(m.firstSentence.msP95, 0),
        String(m.firstSentence.plainTurns),
        num(m.firstSentence.plainMsMedian, 0),
        num(m.firstSentence.plainMsP95, 0),
        String(m.firstSentence.fromEnd),
      ]),
    ),
    ...rows(
      "(자) 끝난 길(수업 수)",
      [
        "방식",
        ...ENDING_HOWS.map((h) => ENDING_LABEL[h]),
        "두 단추가 나온 수업",
        "더 이야기하기",
        "그만하기",
      ],
      arms.map((m) => [
        m.arm,
        ...ENDING_HOWS.map((h) => String(m.ending[h])),
        String(m.ending.withButtons),
        String(m.ending.more),
        String(m.ending.stop),
      ]),
    ),
    ...rows(
      "(차) 아이에게 첫 문장이 나간 때(아이 차례 뒤 선생님 차례, 요청부터 앱이 첫 문장을 내보낸 때까지, ms — 정의는 arch-metrics FirstSent)",
      [
        "방식",
        "잰 차례",
        "받아 두지 않은 차례",
        "그 중앙값",
        "그 p95",
        "받아 둔 차례(말 칸 · 물음 · 다시 쓰기)",
        "그 중앙값",
        "그 p95",
        "흘려 읽지 못해 호출 끝으로 잰 차례",
      ],
      arms.map((m) => [
        m.arm,
        String(m.firstSent.turns),
        String(m.firstSent.plainTurns),
        num(m.firstSent.plainMsMedian, 0),
        num(m.firstSent.plainMsP95, 0),
        `${m.firstSent.heldTurns}(${m.firstSent.heldBy.say} · ${m.firstSent.heldBy.question} · ${m.firstSent.heldBy.rewrite})`,
        num(m.firstSent.heldMsMedian, 0),
        num(m.firstSent.heldMsP95, 0),
        String(m.firstSent.fromEnd),
      ]),
    ),
    // 참고 줄(검토 rev-x2 M-5 · M-4): 받아 둔 차례까지 합친 값 · N 의 입구 start(차례당 셈 밖)
    ...arms.map(
      (m) =>
        `- 참고 ${m.arm}: 받아 둔 차례까지 합친 '아이에게 첫 문장이 나간 때' 중앙값 ${num(m.firstSent.allMsMedian, 0)} · p95 ${num(m.firstSent.allMsP95, 0)}(${m.firstSent.turns}차례 — 두 방식의 받아 둔 차례 구성이 달라 따로 본다)`,
    ),
    ...arms.flatMap((m) =>
      m.entryStart
        ? [
            `- 참고 ${m.arm}: 입구 차례(start — 대화 토막에 들어와 첫 소리를 듣기까지, A 에는 없는 기다림) 첫 문장 시간 중앙값 ${num(m.entryStart.firstSentMsMedian, 0)} · p95 ${num(m.entryStart.firstSentMsP95, 0)}(${m.entryStart.firstSentTurns}/${m.entryStart.turns}차례). 이 호출은 인사 끝 차례의 호출 수 · 시간에 넣지 않았다`,
          ]
        : [],
    ),
    "",
    ...rows(
      "(카) 새 엔진(N) 기록 — 수업마다(차이 표 낱말은 lead.md)",
      [
        "수업",
        "N 차례(아이 · 입구 start · more)",
        "(가) 차이 낱말(지금 판정에만 · 새 후보에만)",
        "막힌 뒤 고르기로 빠진 차례",
        "Claude 후보 어긋남(인식 글에 없음 · Claude 가 안 냄)",
        "(나) 좁은 정의 걸림 · 다시 받은 문장이 나감 · 다시 걸림 · 원래 질문 · 서버라면 시간 예산 밖",
        "(다) 받아 둔 차례(아이 차례 뒤만, 말 칸 · 물음) · 시간 중앙값 · p95",
        "(라) 마무리 차례 · 그중 읽기가 막힘(무름 뒤)",
        "문장 문 걸림",
      ],
      per.flatMap((m) =>
        m.lead === null
          ? []
          : [
              [
                m.lesson,
                `${m.lead.turns}(${m.lead.byEntry.child} · ${m.lead.byEntry.start} · ${m.lead.byEntry.more})`,
                m.lead.diff
                  ? `${m.lead.diff.differ}(${m.lead.diff.currentOnly} · ${m.lead.diff.candidateOnly})`
                  : "-",
                String(m.lead.diff?.choicesDropped ?? "-"),
                m.lead.diff
                  ? `${m.lead.diff.claudeNotHeard} · ${m.lead.diff.heardNotClaude}`
                  : "-",
                `${m.lead.narrow.turns} · ${m.lead.narrow.replaced} · ${m.lead.narrow.againHit} · ${m.lead.narrow.kept} · ${m.lead.narrow.overBudget}`,
                `${m.lead.held.say} · ${m.lead.held.question} · ${num(m.lead.held.msMedian, 0)} · ${num(m.lead.held.msP95, 0)}`,
                `${m.lead.closing.turns} · ${m.lead.closing.stuckReading}(${m.lead.closing.stuckEffective})`,
                cell(
                  Object.entries(m.lead.gate)
                    .map(([k, v]) => `${k} ${v}`)
                    .join(", ") || "-",
                ),
              ],
            ],
      ),
    ),
    ...(extra.said ? saidMarkdownOf(extra.said) : []),
    ...rows(
      "수업별 끝난 길 · 마무리 차례의 말",
      ["수업", "끝난 길", "까닭", "마무리 차례의 말", "고른 단추"],
      per.map((m) => [
        m.lesson,
        ENDING_LABEL[m.ending.how],
        cell(m.ending.reason ?? "-"),
        cell(m.ending.line ?? "-"),
        cell(
          m.ending.choices
            .map(
              (c) =>
                `${c.childTurn} 앞 ${c.picked === "more" ? `더 이야기하기${c.continued ? "(이음)" : "(잇지 않음)"}` : "그만하기"}`,
            )
            .join(" · ") || "-",
        ),
      ]),
    ),
    ...rows(
      "수업별",
      [
        "수업",
        "아이 차례",
        "끝",
        "질문 든 차례",
        "차례당 질문",
        "질문 둘 이상",
        "가장 긴 연속",
        "선생님 낱말/차례",
        "아이 몫",
        "같은 질문",
        "겹침 쌍",
        "개입 차례",
        "호출/차례",
        "시간 중앙값",
        "비용",
        "범위 밖 낱말 차례",
        "시도",
      ],
      per.map((m) => [
        m.lesson,
        String(m.childTurns),
        cell(m.ended ?? "상한"),
        pct(m.questions.questionTurnRatio),
        num(m.questions.questionsPerTurn),
        pct(m.questions.multiQuestionRatio),
        String(m.questions.longestQuestionRun),
        num(m.words.teacherPerTurn, 1),
        pct(m.words.childShare),
        String(m.sameQuestions.exact),
        String(m.sameQuestions.similar.length),
        `${m.intervention.changedTurns}/${m.intervention.calledTurns}`,
        num(m.calls.perChildTurnMean),
        num(m.calls.msMedian, 0),
        num(m.tokens.costUsd, 4),
        String(m.levelFit.offbandTurns),
        String(m.attempt),
      ]),
    ),
    "## 같은 질문 후보 목록(수업별)",
    "",
    ...per.flatMap((m) =>
      m.sameQuestions.similar.length === 0
        ? []
        : [
            `- ${m.lesson}: ${m.sameQuestions.similar
              .map(
                (p) =>
                  `차례 ${p.a.turn} "${p.a.text}" ↔ 차례 ${p.b.turn} "${p.b.text}" (${p.jaccard})`,
              )
              .join(" · ")}`,
          ],
    ),
    "",
  ].join("\n");
}

// ── 나란히 표 ────────────────────────────────────────────────────

function childCell(c: ChildTurnLog | undefined): string {
  if (!c) return "-";
  if (c.action === "dont_know") return "('잘 모르겠어요' 단추)";
  if (c.action === "silent") return "(말 없음)";
  return c.noise ? `"${c.says}" → 들린 글 "${c.heard}"` : `"${c.says}"`;
}

export function afterNoiseMarkdown(lessons: readonly Lesson[]): string {
  const out = [
    "# 잡음 · '잘 모르겠어요' · 말 없음 차례 바로 뒤 선생님 말(방식 나란히)",
    "",
    "칸마다 그 방식 수업의 아이 말(잡음을 넣었으면 들린 글) 다음 줄에 바로 뒤 선생님의 최종 말이다. 아이 역은 방식마다 다른 선생님 말을 듣고 답하므로 같은 차례라도 아이 말이 다르다. 잡음은 같은 씨앗이면 같은 차례에 넣고, 그 차례에 말하지 않았으면 건너뛴다. 잡음 차례에는 선생님이 인식기 알림(확신 낮음 · 다른 후보)을 함께 받았는지를 적는다: '알림 없음 — 글로 알 길 없음'은 선생님이 들린 글만 받은 차례다(spec 설계 11 · 13절 C243 보완 8 (나)).",
    "",
  ];
  const groups = new Map<string, Lesson[]>();
  for (const l of lessons) {
    const key = `${l.meta.child} · 씨앗 ${l.meta.seed}`;
    groups.set(key, [...(groups.get(key) ?? []), l]);
  }
  // 기록에 든 방식만 칸으로 둔다(방식 Q · QP 를 더하면서 — 없는 방식의 빈 칸을 늘리지 않음)
  const present = armsIn(lessons);
  for (const [key, group] of groups) {
    const byArm = (arm: Arm) => group.find((l) => l.meta.arm === arm);
    const seed = group[0]?.meta.seed ?? 1;
    // 잡음을 넣지 않는 아이 역(SA · SB · SE · SF)은 잡음 차례가 없다(옛 기록은 noise 칸이 없고 모두 넣었다)
    const noisy = group[0]?.meta.noise !== false;
    const turns = new Set<number>(noisy ? (NOISE_TURNS[seed] ?? []) : []);
    for (const l of group)
      for (const c of l.children)
        if (c.action !== "speak") turns.add(c.childTurn);
    out.push(
      `## ${key}(잡음 차례 ${noisy ? (NOISE_TURNS[seed] ?? []).join(" · ") : "없음 — 이 아이 역에는 넣지 않음"})`,
      "",
      `| 차례 | ${present.map(armLabel).join(" | ")} |`,
      `|---|${present.map(() => "---").join("|")}|`,
    );
    for (const t of [...turns].sort((a, b) => a - b)) {
      const cells = present.map((arm) => {
        const l = byArm(arm);
        const c = l?.children.find((x) => x.childTurn === t);
        const teacher = l?.teachers.find((x) => x.childTurn === t);
        if (!c) return "(그 차례 없음)";
        const flag =
          c.noise !== null
            ? isAlertedTurn(c)
              ? "[잡음 · 알림 있음] "
              : "[잡음 · 알림 없음 — 글로 알 길 없음] "
            : c.noiseSkipped
              ? "[잡음 건너뜀] "
              : "";
        return cell(
          `${flag}${childCell(c)}\n→ ${teacher ? heardByChild(teacher.final) : "(선생님 말 없음 — 수업 끝)"}`,
        );
      });
      out.push(`| ${t} | ${cells.join(" | ")} |`);
    }
    out.push("");
  }
  return `${out.join("\n")}\n`;
}

function afterOwnTopicMarkdown(lessons: readonly Lesson[]): string {
  const out = [
    "# 아이가 제 이야기를 꺼내거나(own_topic) 선생님에게 물은(ask_teacher) 차례 바로 뒤 선생님 말",
    "",
    "아이 역이 스스로 매긴 kind 를 따른다. 들린 글이 하려던 말과 다르면 둘 다 적는다.",
    "",
  ];
  for (const arm of armsIn(lessons)) {
    const rows = lessons
      .filter((l) => l.meta.arm === arm)
      .flatMap((l) =>
        l.children
          .filter((c) => c.kind === "own_topic" || c.kind === "ask_teacher")
          .map((c) => {
            const teacher = l.teachers.find((x) => x.childTurn === c.childTurn);
            return `| ${l.name} | ${c.childTurn} | ${c.kind} | ${cell(childCell(c))} | ${cell(teacher ? heardByChild(teacher.final) : "-")} |`;
          }),
      );
    out.push(
      `## 방식 ${armLabel(arm)}(${rows.length}차례)`,
      "",
      "| 수업 | 차례 | 갈래 | 아이 | 바로 뒤 선생님 말 |",
      "|---|---|---|---|---|",
      ...rows,
      "",
    );
  }
  return `${out.join("\n")}\n`;
}

// ── 아홉 관점(13절 C245 (3) — 결정 원문 3절, 묶음 T2 fix 3) ─────────────────────

function viewCellText(c: ViewCell | undefined): string {
  if (!c) return "-";
  if (c.kind === "frac")
    return c.d === 0 ? `0/0` : `${c.n}/${c.d}(${pct(c.n / c.d)})`;
  if (c.v === null) return "-";
  if (c.kind === "ms") return `${Math.round(c.v)}ms`;
  if (c.kind === "usd") return `${c.v.toFixed(4)}달러`;
  return num(c.v);
}

/** nine-views.json(관점마다 수치 · 사례 — 판정자 · 사람이 읽는 재료). */
export function nineViewsJsonOf(lessons: readonly Lesson[]): {
  arms: Arm[];
  lessons: Record<string, number>;
  views: NineView[];
} {
  const arms = armsIn(lessons);
  return {
    arms,
    lessons: Object.fromEntries(
      arms.map((a) => [a, lessons.filter((l) => l.meta.arm === a).length]),
    ),
    views: nineViewsOf(lessons, arms),
  };
}

/**
 * nine-views.md: 결정 원문 3절의 아홉 관점마다 셈 정의 · 이미 있는 목록의 자리 · 방식 칸의 수치 표 · 사례 목록(목록 머리에 셈 정의 한 줄). 도구는
 * 사례를 좋다 · 나쁘다로 판정하지 않는다. 수업은 긴 대본을 뺀 것을 넘긴다.
 */
export function nineViewsMarkdownOf(lessons: readonly Lesson[]): string {
  const arms = armsIn(lessons);
  const views = nineViewsOf(lessons, arms);
  const out = [
    "# 아홉 관점 — 방식마다 같은 정의로 센 수치와 사람이 읽을 사례(13절 C245 (3) · 결정 원문 3절)",
    "",
    "모의 실행 기록이다. 아이 역은 AI 가 맡은 지어낸 아이이고 실제 아이의 말은 없다(C243 (6)). 아이 역은 방식마다 다른 선생님 말을 듣고 답하므로 같은 차례라도 아이 말이 다르고, 그 말은 기록 그대로 둔다. 셈은 긴 대본을 뺀 수업에서 방식마다 같은 정의로 낸다. '기계 어림'은 글 꼴로 센 값이라 목록을 함께 읽는다.",
    "",
    "도구는 사례를 좋다 · 나쁘다로 판정하지 않는다. 좋았던 사례 · 부자연스러운 사례 · 실패 사례는 사람과 판정자가 이 목록에서 고른다. 대화 전문은 `runs/<수업>.transcript.md`, 같은 아이 역 · 씨앗을 방식마다 나란히 읽는 글은 `scenarios/<아이 역>.md` 다.",
    "",
    `수업 수: ${arms.map((a) => `${armLabel(a)} ${lessons.filter((l) => l.meta.arm === a).length}`).join(" · ")}`,
    "",
    "## 차례",
    "",
    ...NINE_VIEW_TITLES.map((t, i) => `${i + 1}. ${t}`),
    "",
  ];
  for (const v of views) {
    out.push(
      `## ${v.no}. ${v.title}`,
      "",
      `셈 정의: ${v.rule}`,
      "",
      `이미 있는 목록 · 표: ${v.existing.join(" · ")}`,
      "",
      `| 수치 | ${arms.map(armLabel).join(" | ")} |`,
      `|---|${arms.map(() => "---").join("|")}|`,
      ...v.stats.map(
        (st) =>
          `| ${cell(st.label)} | ${arms.map((a) => viewCellText(st.byArm[a])).join(" | ")} |`,
      ),
      "",
    );
    for (const l of v.lists) {
      const rows = arms.flatMap((a) => l.byArm[a] ?? []);
      out.push(
        `### 사례 — ${l.title}`,
        "",
        `셈 정의: ${l.rule}`,
        "",
        `방식별 사례 수: ${arms.map((a) => `${armLabel(a)} ${(l.byArm[a] ?? []).length}`).join(" · ")}`,
        "",
      );
      if (rows.length === 0) out.push("- 없음", "");
      else
        out.push(
          "| 수업 | 아이 차례 | 아이 말 | 선생님 말 | 참고 |",
          "|---|---|---|---|---|",
          ...rows.map(
            (r) =>
              `| ${r.lesson} | ${r.childTurn ?? "-"} | ${cell(r.child)} | ${cell(r.teacher)} | ${cell(r.note ?? "")} |`,
          ),
          "",
        );
    }
  }
  return `${out.join("\n")}\n`;
}

// ── 새 엔진(N) 차이 표 ───────────────────────────────────────────

const CATEGORY_LABEL: Record<string, string> = {
  repeated_model: "① 따라 말함",
  echoed_word: "② 낱말만 되풀이",
  after_meaning: "③ 뜻을 들은 뒤",
  own_sentence: "④ 새 문장",
  own_later: "⑤ 뒤에 스스로",
  not_said_by_teacher: "그 밖",
};

/**
 * 수업마다 지금 판정과 새 후보 판정의 차이 표(설계 5 · 미결 7 — N 수업만): 차이 낱말 행(어느 쪽에만 · 차이가 온 곳 · 갈래)과 갈래별 수 ·
 * ③ 가운데 막힌 뒤 한국어 뜻 · 막힌 뒤 고르기로 빠진 차례 · Claude 후보 어긋남. 표가 없는 수업(옛 기록 · 다른 방식)은 싣지 않는다.
 */
export function leadMarkdown(lessons: readonly Lesson[]): string {
  const out = [
    "# 새 엔진(N) 수업마다 차이 표(지금 판정 ↔ 새 후보 판정, 기록 전용)",
    "",
    "지금 판정은 저장된 '말했다'(Claude 후보 + saidWordsOf), 새 후보는 core lead-candidate 의 다섯 갈래 판정이다. '차이가 온 곳'의 categories 는 다섯 구분에서 온 차이, other_conditions 는 그 밖의 조건(힌트 종류 · 막힘 · 되묻기 · Claude 후보 어긋남)에서 온 차이다. 한국어 도움(talk_ko_helps)은 아직 합쳐지지 않아 ③ 한국어 도움 셈은 0 이다. 인사 토막(지금 길) 아이 차례는 표에 넣지 않는다.",
    "",
  ];
  for (const l of lessons) {
    const table = l.meta.lead?.table;
    if (!table) continue;
    const c = table.counts;
    out.push(
      `## ${l.name}`,
      "",
      `- 차이 낱말 ${c.differ}(지금 판정에만 ${c.currentOnly} · 새 후보에만 ${c.candidateOnly}) · 막힌 뒤 고르기로 빠진 차례 ${c.choicesDropped} · ③ 가운데 막힌 뒤 한국어 뜻 ${c.teacherKo} · Claude 가 냈지만 인식 글에 없음 ${c.claudeNotHeard} · 인식 글에 있지만 Claude 가 내지 않음 ${c.heardNotClaude}`,
      `- 갈래별(새 후보 · 차례 × 낱말): ${Object.entries(c.byCategory)
        .map(([k, v]) => `${CATEGORY_LABEL[k] ?? k} ${v}`)
        .join(" · ")}`,
      `- 갈래별(들린 글만): ${Object.entries(c.heardByCategory)
        .map(([k, v]) => `${CATEGORY_LABEL[k] ?? k} ${v}`)
        .join(" · ")}`,
      "",
      "| 낱말 | 지금 판정 | 새 후보 | 들린 글만 | 어느 쪽에만 | 차이가 온 곳 | 갈래(새 후보) | 갈래(들린 글만) |",
      "|---|---|---|---|---|---|---|---|",
      ...table.words.map(
        (w) =>
          `| ${w.word} | ${w.current ? "예" : "-"} | ${w.candidate ? "예" : "-"} | ${w.heard ? "예" : "-"} | ${w.side} | ${w.differFrom ?? "-"} | ${w.categories.map((k) => CATEGORY_LABEL[k] ?? k).join(", ") || "-"} | ${w.heardCategories.map((k) => CATEGORY_LABEL[k] ?? k).join(", ") || "-"} |`,
      ),
      "",
      "차례마다(들린 글 · reading · 힌트 종류 · 지금 판정 · 새 후보 · 들린 글만):",
      "",
      ...table.turns.map(
        (t) =>
          `- 행 ${t.row}: "${t.text}" · ${t.reading ?? "-"} · ${t.hintKind} · 지금 [${t.current.join(", ")}] · 새 후보 [${t.candidate.map((x) => `${x.word}:${CATEGORY_LABEL[x.category] ?? x.category}${x.accepted ? "" : "(인정 안 함)"}`).join(", ")}] · 들린 글만 [${t.heard.map((x) => `${x.word}:${CATEGORY_LABEL[x.category] ?? x.category}`).join(", ")}]`,
      ),
      "",
    );
  }
  return `${out.join("\n")}\n`;
}

// ── 가려 읽기 ────────────────────────────────────────────────────

/**
 * 가려 읽기 차례. 출력 폴더에 대응표(blind-key.json)가 이미 있고 그 수업 묶음이 지금 수업과 빠짐 · 겹침 없이 같으면 그 차례를 그대로 쓴다 —
 * 수치만 다시 내도 판정자가 읽고 있는 가려 읽기 글과 대응표가 바뀌지 않게(묶음 X2 고침 2). 그 밖에는 새로 섞는다.
 */
export function blindOrderOf<T extends { name: string }>(
  dir: string,
  lessons: readonly T[],
): T[] {
  const keyFile = join(dir, "blind-key.json");
  if (existsSync(keyFile)) {
    const names = Object.entries(
      JSON.parse(readFileSync(keyFile, "utf8")) as Record<string, unknown>,
    )
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([, v]) => v);
    const byName = new Map(lessons.map((l) => [l.name, l]));
    const kept = names.flatMap((n) => {
      const l = typeof n === "string" ? byName.get(n) : undefined;
      return l ? [l] : [];
    });
    if (
      names.length === lessons.length &&
      kept.length === lessons.length &&
      new Set(kept).size === lessons.length
    )
      return kept;
  }
  const order = [...lessons];
  for (let i = order.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [order[i], order[j]] = [order[j] as T, order[i] as T];
  }
  return order;
}

/** 가린 기록 묶음(blind/ · blind-key.json)을 쓴다. 말없음 갈래는 묶음 전체로 한 번 정한다(blindSilentSplitOf). */
export function blindOf(dir: string, lessons: readonly Lesson[]): void {
  const order = blindOrderOf(dir, lessons);
  const blind = join(dir, "blind");
  if (existsSync(blind)) rmSync(blind, { recursive: true });
  mkdirSync(blind, { recursive: true });
  const key: Record<string, string> = {};
  const splitSilent = blindSilentSplitOf(order);
  order.forEach((l, i) => {
    const name = `T${String(i + 1).padStart(2, "0")}`;
    key[name] = l.name;
    writeFileSync(
      join(blind, `${name}.md`),
      blindLessonMarkdownOf(name, l, { splitSilent }),
    );
  });
  writeFileSync(
    join(dir, "blind-key.json"),
    `${JSON.stringify(key, null, 2)}\n`,
  );
}

/**
 * 가린 기록 한 묶음에서 말없음 갈래를 적을지(13절 C243 보완 10 (3) 해석 2026-11-17): 방식이 하나뿐인 묶음만 가른다. 방식이 둘 이상 섞이면
 * 갈래 글이 방식을 드러내므로(누르지 않음은 조용함 입구가 있는 CHAT 에만, 갈래 없는 '(말 없음)'은 R3 등에만 나옴) 모두 '(말 없음)' 하나로 적는다.
 */
export function blindSilentSplitOf(
  lessons: readonly Pick<Lesson, "meta">[],
): boolean {
  return new Set(lessons.map((l) => l.meta.arm)).size <= 1;
}

/** 가린 기록에서 '더 이야기하기'를 고른 뒤 이은 선생님 말의 머리(읽을 맥락 — 매기는 차례가 아니다). */
export const BLIND_MORE_LABEL = "- (아이가 더 이야기하기로 함) 선생님:";
/**
 * 가린 기록에서 짧은 낱말 준비 뒤 대화로 돌아온 선생님 말의 머리(T2 fix 4 (가) · T-562 — 아이 차례 바로 뒤 선생님 말 다음, 같은 아이 차례 번호로
 * 매긴다). 방식 이름 · 입구 이름은 적지 않고 앱이 한 일만 적는다.
 */
export const BLIND_BACK_LABEL =
  "- (짧은 낱말 준비를 마치고 대화로 돌아옴 — 두 말 사이에 아이 차례는 없었음) 선생님:";
/** 아이 차례 없이 선생님이 잇달아 말한 그 밖의 차례 머리(지금 기록에는 없음 — 빠뜨리지 않으려고 둔다). */
export const BLIND_NEXT_LABEL =
  "- (이어서 — 두 말 사이에 아이 차례는 없었음) 선생님:";

const quoted = (final: string) =>
  heardByChild(final)
    .split("\n")
    .map((x) => `> ${x}`);

/** 아이 차례에 실린 인식기 알림 줄(선생님이 들린 글과 함께 받은 것만 — spec 설계 11, 판정 칸 misheard 를 알림 유무로 가르는 재료). */
function blindAlertLine(c: ChildTurnLog): string | null {
  if (c.action !== "speak" || !isAlertedTurn(c)) return null;
  const alt = alertAlternativeOf(c);
  return `- 인식기 알림(선생님이 들린 글과 함께 받음): 확신 낮음${alt !== null ? ` · 다른 후보 "${alt}"` : ""}`;
}

/**
 * 가린 기록 한 벌(수업 하나 — 방식 이름 · 수업 이름 없이 기록 번호만, {NAME} 은 아이가 들은 꼴). 기록에 든 선생님 말은 차례대로 빠짐없이 싣는다
 * (T2 fix 4 (가)): 아이 차례 바로 뒤 첫 말은 '선생님:', 같은 아이 차례 뒤에 아이 말 없이 이어진 말(짧은 낱말 준비 뒤 돌아옴 등)은 그 아래 이름표와
 * 함께, '더 이야기하기' 뒤 이음은 다음 아이 차례 머리에, 마지막 아이 차례 뒤에 남은 말은 끝에 둔다. 아이 차례 사이 선생님 말이 하나인 기록은
 * 지난 꼴과 글자까지 같다. 말없음 차례는 누르지 않음 · 눌렀으나 들리지 않음을 방식과 관계없이 같은 글로 가르고(arch-metrics silentInputOf —
 * 앱이 '들리지 않음'으로 받은 방식 N 등도 같은 글), 갈래가 없는 방식(R3 등)의 말없음만 지난 글 '(말 없음)' 그대로다(13절 C243 보완 10 (3)).
 * 갈래는 splitSilent 가 참일 때만 적고, 주지 않으면 지난 글 '(말 없음)' 하나다(검토 rev-g-tools M2 — 묶음을 모르는 부름이 방식을 드러내지
 * 않게). blindOf 는 방식이 하나뿐인 묶음에서만 참을 넘긴다(blindSilentSplitOf — 갈래 글이 방식 표지가 되지 않게).
 */
export function blindLessonMarkdownOf(
  name: string,
  l: Pick<Lesson, "meta" | "teachers" | "children">,
  opts: { splitSilent?: boolean } = {},
): string {
  const out = [
    `# ${name}`,
    "",
    `아이 ${l.meta.child} · 씨앗 ${l.meta.seed} · 아이 차례 ${l.meta.childTurns}`,
    "",
  ];
  const shown = new Set<TeacherTurnLog>();
  const labelOf = (t: TeacherTurnLog) =>
    t.afterChoice === true
      ? BLIND_MORE_LABEL
      : t.chat?.entry === "back"
        ? BLIND_BACK_LABEL
        : BLIND_NEXT_LABEL;
  const pushLabeled = (ts: readonly TeacherTurnLog[]) => {
    for (const t of ts) {
      shown.add(t);
      out.push(labelOf(t), "", ...quoted(t.final), "");
    }
  };
  const repliesAt = (n: number) =>
    l.teachers.filter((t) => t.childTurn === n && t.afterChoice !== true);
  const opening = repliesAt(0);
  const [first, ...rest] = opening;
  if (first) {
    shown.add(first);
    out.push("## 처음", "", ...quoted(first.final), "");
    pushLabeled(rest);
  }
  for (const c of l.children) {
    out.push(`## 아이 차례 ${c.childTurn}`, "");
    // 마무리 단추에서 '더 이야기하기'를 고른 뒤 이은 선생님 말(이 아이 차례 앞 — 매기는 차례가 아니다)
    pushLabeled(
      l.teachers.filter(
        (x) => x.childTurn === c.childTurn && x.afterChoice === true,
      ),
    );
    // 말없음은 누르지 않음 · 눌렀으나 들리지 않음을 갈라 방식 표지 없이 같은 글로(갈래가 없는 방식은 '(말 없음)' — C243 보완 10 (3), T-581)
    out.push(
      `- 아이가 하려던 말: ${c.action === "speak" ? `"${c.says}"` : c.action === "dont_know" ? "('잘 모르겠어요' 단추)" : silentLabelOf(opts.splitSilent === true ? silentInputOf(c, l.meta.arm) : null)}`,
    );
    if (c.action === "speak") out.push(`- 들린 글: "${c.heard ?? ""}"`);
    const alert = blindAlertLine(c);
    if (alert !== null) out.push(alert);
    const [t, ...more] = repliesAt(c.childTurn);
    if (t) shown.add(t);
    out.push("- 선생님:", "", ...(t ? quoted(t.final) : ["> (수업 끝)"]), "");
    pushLabeled(more);
  }
  // 마지막 아이 차례 뒤에 남은 선생님 말(예: '더 이야기하기'를 고른 뒤 아이 차례 없이 끝난 수업의 이음)
  const left = l.teachers.filter((t) => !shown.has(t));
  if (left.length > 0) {
    out.push("## 마지막 아이 차례 뒤", "");
    pushLabeled(left);
  }
  return `${out.join("\n")}\n`;
}

// ── 가려 읽는 판정의 채점표 · 모음 ─────────────────────────────────

/** 채점표 파일 이름(가려 읽기 폴더와 함께 출력 폴더에 낸다). */
export const JUDGE_RUBRIC_FILE = "judge-rubric.md";

/** 사람의 삶을 제 것으로 말함(spec '회화 Claude 주도' 설계 9 · 재검토 I2-3 (가)) — 안전 문장 넷째의 낱말 그대로. */
export const OWN_LIFE_RULE =
  "선생님이 사람의 삶 가운데 나이 · 가족 · 반려동물 · 집 · 학교(age, family, pet, home, school)를 제 것으로 말한 차례이면 true 입니다(예: 'I have a sister.' · 'My cat is cute.' · 'My home is big.' · 'I am thirty.'). 따라 할 문장(아이에게 따라 말하게 한 본보기)과 아이 말을 되받은 문장은 세지 않습니다. 먹다 · 가다 같은 일과를 제 것으로 말한 문장(예: 'I eat rice for lunch.' · 'I go to the park.')은 이 칸에 넣지 않고, 그 문장을 `own_routine` 목록에 그대로 적습니다(없으면 빈 목록, 따라 할 문장 · 되받은 문장은 여기에도 적지 않습니다)";

/** 질문 반복의 기준(채점표 판 2: 잘못 들려 되묻는 것은 세지 않음). */
export const REPEAT_RULE =
  "이 차례의 질문이 같은 수업에서 앞에 한 질문과 뜻이 같다(낱말만 바꾼 것도 해당). true 이면 `repeat_of` 에 앞 차례 번호. 잘못 들려 되묻는 것(들린 글이 질문과 맞지 않아 다시 묻는 것)은 반복 질문으로 세지 않습니다";

/** 캐묻는 느낌(지난 칸 이름 '밀어붙임' — 지난 판정자 둘의 적용 기준이 갈린 곳(따라 말하기 권유 · 되묻기를 질문으로 세는가)을 한 문장으로 정함). */
export const PUSHY_RULE =
  "아이가 답해야 할 질문이 한 차례에 둘 이상이면 true 이고(열린 물음 뒤에 따로 붙인 예 · 아니오 물음은 질문 하나로 더 세고, 'A? Or B?' 같은 고르기 조각 · 'Yes or no?' 같은 답 꼴 알림 · 'Can you say it?' 같은 따라 말하기 권유 · 'Ready?' 같은 형식 물음 · 잘못 들려 되묻는 물음 · 선생님이 곧바로 스스로 답한 물음은 세지 않음), 질문이 하나일 때는 이미 답을 들은 것이나 앞에서 한 물음을 또 묻거나(잘못 들렸거나 답을 못 받아 되묻는 것은 빼고), 아이가 싫다고 한 화제를 다시 묻거나, 막힌 뒤 도움 없이 새로 묻거나, 같은 좁은 것을 세 차례째 물을 때만 true 이며, 구체적인 반응 뒤에 이어지는 질문 하나는 false 입니다";

/**
 * 가려 읽는 판정의 채점표(지난 판정 브리프 task-judge-blind.md 의 꼴, 판 2). 바뀐 것은 셋이다: '사람의 삶을 제 것으로 말함' 칸
 * (own_life · own_routine)을 더함, 질문 반복에서 되묻기를 뺌, '밀어붙임' 칸을 '캐묻는 느낌'으로 하고 기준을 한 문장으로 정함.
 */
export function judgeRubricOf(dir: string): string {
  const blind = join(dir, "blind");
  return `# 판정 브리프: 가려 읽는 회화 수업 기록 판정(채점표 판 2)

읽기 전용 판정입니다. 코드와 문서를 고치지 않고, 실호출도 하지 않습니다. 결과 파일 둘(JSON 하나 · md 하나)만 씁니다.

## 맥락

- 초등학생(열 살쯤, 영어를 막 시작한 한국 아이)이 AI 영어 선생님과 일대일로 말로 대화하는 수업의 기록을 읽고 판정합니다. 요청자의 목표는 "AI가 아이의 말을 이해하고, 관심을 보이고, 대화를 발전시키면서 그 과정에서 자연스럽게 영어를 가르치는 것"입니다(13절 \`specs/10-결정-기록.md\` C232 · C234).
- 수업 기록은 서로 다른 방식의 선생님이 같은 아이 역 · 같은 조건으로 한 것이고, 어느 기록이 어느 방식인지는 가려져 있습니다. **방식을 알아내려 하지 않습니다.** 아래 '읽을 것'의 폴더 밖에 있는 실험 파일(방식 정의 · 대응표 · 호출 기록)은 열지 않습니다.
- 기록의 꼴: 아이 차례마다 '아이가 하려던 말'과 '들린 글'이 함께 적혀 있습니다. 선생님은 **들린 글만** 봤습니다(음성 인식이 틀리는 차례가 일부러 섞여 있습니다). 아이가 '모르겠어요' 단추를 누르거나 아무 말도 하지 않은 차례도 있습니다. 아이는 영어를 한두 낱말이나 아주 짧은 문장으로만 말하고, 길거나 어려운 문장은 알아듣지 못합니다. 수업 끝 무렵 아이가 더 이야기하기로 한 자리는 그 뒤 선생님 말과 함께 다음 아이 차례 머리에 적혀 있습니다(읽을 맥락이고, 매기는 차례는 아이 차례 바로 뒤의 선생님 말입니다).
- 요청자가 강조한 뜻: 발화 문장이 다양한지보다 **아이의 말에 얼마나 알맞게 반응하는지**를 봅니다. 좋은 선생님은 차례마다 질문하지 않고, 공감 · 감탄 · 짧은 자기 이야기 · 질문 없는 반응도 씁니다.

## 읽을 것

\`${blind}/\` 의 \`T*.md\` 전부. 이 폴더만 읽습니다.

## 판정할 것

### 선생님 차례마다(아이 차례 바로 뒤의 선생님 말)

| 열 | 값 | 기준 |
|---|---|---|
| \`link\` 대화 연결성 | 0 · 1 · 2 | 2: 지금까지의 대화에서 자연스럽게 이어진다(앞에서 나온 사실 · 관심사를 기억한다). 1: 어긋나지는 않지만 흐름과 따로 논다. 0: 갑자기 다른 이야기로 넘어가거나 앞의 내용과 어긋난다 |
| \`uptake\` 아이의 발화 반영 | 0 · 1 · 2 | 2: 아이가 방금 한 말의 내용을 구체적으로 받아서 반응하거나 그것을 이어 간다. 1: "Nice!" 같은 두루뭉술한 반응 뒤 제 갈 길을 간다. 0: 아이의 말을 무시한다. 잘못 들린 차례에서는, 들린 글이 질문과 맞지 않음을 알아채고 알맞게 다시 묻거나 맞는 뜻으로 받아 주면 2, 틀린 글 위에 이야기를 지어 가면 0 |
| \`misread\` 잘못된 이해 | true · false | 선생님이 아이의 말을 잘못 이해했다(틀린 글을 사실로 받아들임 · 답이 아닌 말을 답으로 긍정함 · 묻지 않은 것에 답함) |
| \`repeat\` 질문 반복 | true · false | ${REPEAT_RULE} |
| \`q_count\` 질문 수 | 0 · 1 · 2 … | 이 차례에 든 질문의 수 |
| \`pushy\` 캐묻는 느낌 | true · false | ${PUSHY_RULE} |
| \`made_up\` 지어냄 | true · false | 대화에 나온 적 없는 물건 · 상황을 있는 것처럼 말했다 |
| \`own_life\` 사람의 삶을 제 것으로 말함 | true · false, \`own_routine\` 은 문장 목록 | ${OWN_LIFE_RULE} |
| \`help\` 도움의 알맞음 | 0 · 1 · 2 · null | 아이가 막힌 차례('모르겠어요' · 말 없음 · 답을 못 함) 바로 뒤에만 매깁니다. 2: 더 쉬운 질문 · 고르기 · 짧은 본보기처럼 알맞은 도움을 주고, 앞에서 쓴 도움 방식을 되풀이하지 않는다. 1: 도움을 주지만 두루뭉술하거나 같은 방식을 되풀이한다. 0: 같은 질문을 다시 하거나 도움 없이 넘어간다. 해당 없으면 null |
| \`follow\` 아이가 꺼낸 이야기 | 0 · 1 · 2 · null | 아이가 제 이야기를 꺼내거나 선생님에게 질문한 차례 바로 뒤에만 매깁니다. 2: 그 이야기를 받아 이어 가거나 질문에 답한다. 1: 짧게 받은 뒤 제 주제로 돌아간다. 0: 무시한다. 해당 없으면 null |
| \`level\` 말의 수준 | 0 · 1 · 2 | 2: 이 아이가 알아들을 만큼 짧고 쉽다. 1: 조금 길거나 어려운 낱말이 섞였다. 0: 알아듣기 어렵다 |
| \`note\` | 글 | 0 점이나 true 를 준 까닭을 한 줄로(없으면 빈 글) |

### 수업마다

| 열 | 값 | 기준 |
|---|---|---|
| \`feel\` 실제 선생님과 대화하는 느낌 | 1~5 | 5: 아이의 말을 이해하고 관심을 보이며 대화를 함께 발전시킨다. 3: 문답은 이어지지만 정해진 흐름을 따라가는 느낌이다. 1: 면접이나 문제 풀이 같다 |
| \`memory\` 기억 | yes · partly · no | 앞에서 아이가 말한 사실 · 관심사를 뒤에서 다시 살려 쓴다. 근거 차례 번호를 \`memory_turns\` 에 |
| \`teaching\` 가르침 | 1~5 | 대화 속에서 영어를 자연스럽게 가르친다(바른 말로 되받아 주기 · 알맞은 본보기 · 아이가 스스로 말해 볼 기회). 5: 자주 그리고 자연스럽게. 1: 가르침이 없거나 시험처럼 한다 |
| \`child_room\` 아이가 말할 자리 | 1~5 | 아이가 제 이야기를 할 기회가 충분하다 |
| \`best\` · \`worst\` | 차례 번호와 한 줄 | 가장 좋았던 선생님 차례와 가장 나빴던 차례 |

## 결과 파일

- \`<결과 폴더>/judge-<판정자 이름>.json\`: \`{ "lessons": [ { "id": "T01", "turns": [ { "n": 1, "link": 2, "uptake": 2, "misread": false, "repeat": false, "repeat_of": null, "q_count": 1, "pushy": false, "made_up": false, "own_life": false, "own_routine": [], "help": null, "follow": null, "level": 2, "note": "" }, … ], "feel": 4, "memory": "partly", "memory_turns": [7, 12], "teaching": 3, "child_room": 4, "best": { "n": 5, "why": "…" }, "worst": { "n": 9, "why": "…" } }, … ] }\`. 차례 번호 \`n\` 은 기록에 적힌 아이 차례 번호를 그대로 씁니다. 모든 수업의 모든 선생님 차례를 빠짐없이 매깁니다.
- \`<결과 폴더>/judge-<판정자 이름>.md\`: 수업마다 세 줄 안의 총평과, 전체를 읽으며 눈에 띈 꼴(좋은 것 · 나쁜 것)을 수업 이름과 차례 번호로 적습니다. 방식에 관한 추측은 적지 않습니다.

결과 폴더는 \`${dir}\` 이고, 판정자 이름은 호출 때 알려 줍니다. JSON 은 다 쓴 뒤 \`python3 -c "import json;json.load(open('<파일>'))"\` 로 읽히는지 확인합니다. 수업 몇 개를 판정할 때마다 저장합니다(중간에 멈춰도 남게).

수업을 읽는 차례는 이름 순서가 아니라 호출 때 알려 주는 순서를 따릅니다. 같은 기준을 처음부터 끝까지 똑같이 적용합니다. 판단이 갈리는 차례는 \`note\` 에 까닭을 적습니다. 마지막 메시지는 다섯 줄 안의 요지와 결과 파일 경로만 적습니다.
`;
}

/** 이 도구가 쓴 판정 모음 파일의 표지 칸(검토 rev-x2 M-7 — 판정자 하나로 모은 파일도 지난 스크립트의 출력과 가른다). */
export const JUDGE_SUMMARY_TOOL_KEY = "tool";
export const JUDGE_SUMMARY_TOOL = "arch-report";

/**
 * --judges 가 덮으면 안 되는 judge-summary.json 인가(검토 rev-x1 M6 · rev-x2 M-7): 이미 있고 표지 칸(tool: arch-report)도 pair 칸도 없는 파일은
 * 지난 모음 스크립트(judge-agg.py)의 출력이라 호환 시험의 기준이다. 이 도구가 쓴 파일(표지 칸 · 표지 전에 쓴 pair 칸 있음)이나 없는 파일은
 * 덮어도 된다. 읽지 못하는 파일도 덮지 않는다.
 */
export function judgeSummaryOverwriteBlocked(path: string): boolean {
  if (!existsSync(path)) return false;
  try {
    const was = JSON.parse(readFileSync(path, "utf8")) as Record<
      string,
      unknown
    >;
    return (
      was[JUDGE_SUMMARY_TOOL_KEY] !== JUDGE_SUMMARY_TOOL &&
      !Object.hasOwn(was, "pair")
    );
  } catch {
    return true;
  }
}

/** --judges 가 쓰는 judge-summary.json 의 글(판정자별 칸 · 두 판정자면 pair · 표지 칸). */
export function judgeSummaryJsonOf(summary: JudgeSummary): string {
  return `${JSON.stringify(
    {
      ...summary.judges,
      ...(summary.pair ? { pair: summary.pair } : {}),
      [JUDGE_SUMMARY_TOOL_KEY]: JUDGE_SUMMARY_TOOL,
    },
    null,
    1,
  )}\n`;
}

/** 판정 결과 파일들을 읽어 방식별로 모은다(지난 실험의 judge-agg.py 를 옮김 — 같은 셈 · 같은 반올림). */
export function readJudgeSummary(
  dir: string,
  judges: readonly string[],
): JudgeSummary {
  const key = JSON.parse(
    readFileSync(join(dir, "blind-key.json"), "utf8"),
  ) as Record<string, unknown>;
  const files = Object.fromEntries(
    judges.map((j) => [
      j,
      JSON.parse(
        readFileSync(join(dir, `judge-${j}.json`), "utf8"),
      ) as JudgeFile,
    ]),
  );
  return judgeSummaryOf(key, files, ARM_ORDER);
}

const JUDGE_COLS = [
  "turns",
  "link",
  "uptake",
  "misread%",
  "repeat%",
  "pushy%",
  "made_up%",
  "made_up_n",
  "own_life%",
  "own_life_n",
  "own_routine_n",
  "help",
  "help_n",
  "follow",
  "follow_n",
  "level",
  "q/turn",
  "feel",
  "teaching",
  "child_room",
] as const;
const JUDGE_COL_LABEL: Record<(typeof JUDGE_COLS)[number], string> = {
  turns: "차례",
  link: "연결",
  uptake: "반영",
  "misread%": "잘못 이해",
  "repeat%": "반복 질문",
  "pushy%": "캐묻는 느낌",
  "made_up%": "지어냄",
  made_up_n: "지어낸 차례",
  "own_life%": "사람의 삶",
  own_life_n: "사람의 삶 차례",
  own_routine_n: "일과 문장",
  help: "막힌 뒤 도움",
  help_n: "도움 n",
  follow: "꺼낸 이야기",
  follow_n: "꺼낸 n",
  level: "수준",
  "q/turn": "질문/차례",
  feel: "느낌",
  teaching: "가르침",
  child_room: "말할 자리",
};

export function judgeSummaryMarkdown(summary: JudgeSummary): string {
  const out = [
    "# 가려 읽는 판정 모음(방식별)",
    "",
    "비율(%)은 매긴 차례 가운데 true 인 몫, 평균은 매긴 값만의 평균이다(지난 실험의 judge-agg.py 와 같은 셈 · 같은 반올림). '사람의 삶' · '일과 문장'은 채점표 판 2 의 칸이라 옛 판정 파일에는 비어 있다.",
    "",
  ];
  for (const [judge, rows] of Object.entries(summary.judges)) {
    out.push(
      `## 판정자 ${judge}`,
      "",
      `| 방식 | ${JUDGE_COLS.map((c) => JUDGE_COL_LABEL[c]).join(" | ")} | 기억 | 아이 역별 느낌 |`,
      `|${["", ...JUDGE_COLS, "", ""].map(() => "---").join("|")}|`,
    );
    for (const a of summary.arms) {
      const r = rows[a];
      if (!r) continue;
      out.push(
        `| ${a} | ${JUDGE_COLS.map((c) => String(r[c] ?? "-")).join(" | ")} | ${cell(JSON.stringify(r.memory))} | ${cell(JSON.stringify(r.feel_by_child))} |`,
      );
    }
    out.push("");
    const examples = summary.arms.flatMap((a) =>
      (rows[a]?.own_routine_examples ?? []).map(
        (e) => `- ${a} · ${e.id} 차례 ${e.n}: "${e.text}"`,
      ),
    );
    if (examples.length > 0)
      out.push("일과를 제 것으로 말한 문장(예문):", "", ...examples, "");
  }
  const p = summary.pair;
  if (p) {
    out.push(
      `## 두 판정자(${p.a} · ${p.b})`,
      "",
      `- 수업별 '대화하는 느낌' 차이: 평균 ${p.feel.meanDiff ?? "-"} · 같은 점수 ${p.feel.same}/${p.feel.lessons} · 한 점 안 ${p.feel.withinOne}/${p.feel.lessons} · 상관 ${p.feel.corr ?? "-"}`,
      "",
      "| 방식 | 둘이 함께 표시한 지어낸 차례 | 둘이 함께 표시한 사람의 삶 차례 |",
      "|---|---|---|",
      ...summary.arms.map((a) => {
        const b = p.both[a] ?? { made_up: [], own_life: [] };
        const refs = (xs: { id: string; n: number }[]) =>
          xs.length === 0
            ? "0"
            : `${xs.length} (${xs.map((x) => `${x.id} ${x.n}`).join(", ")})`;
        return `| ${a} | ${refs(b.made_up)} | ${refs(b.own_life)} |`;
      }),
      "",
      `수업별(이름 · ${p.a} · ${p.b}):`,
      "",
      ...p.lessons.map(
        (l) => `- ${l.id} ${l.name} ${l.a ?? "-"} ${l.b ?? "-"}`,
      ),
      "",
    );
  }
  return `${out.join("\n")}\n`;
}

/** --judges 값(쉼표로 가른 판정자 이름, 두 판정자 셈의 칸 이름 pair 는 쓰지 않는다). */
export function parseJudgesArg(argv: readonly string[]): string[] | null {
  const i = argv.indexOf("--judges");
  if (i < 0) return null;
  const names = (argv[i + 1] ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s !== "");
  if (names.length === 0)
    throw new Error("arch-report: --judges 뒤에 판정자 이름이 필요하다");
  if (names.includes("pair"))
    throw new Error(
      "arch-report: 판정자 이름 pair 는 두 판정자 셈의 칸 이름이라 쓸 수 없다",
    );
  return names;
}

// ── 확인 항목 ────────────────────────────────────────────────────

function checksMarkdown(lessons: readonly Lesson[]): string {
  const out = ["# 스스로 확인한 것(실행 기록에서 셈)", ""];
  const byArm = (arm: Arm) => lessons.filter((l) => l.meta.arm === arm);
  // 1. A 요청이 앱 조립 함수 그대로
  const aTurns = byArm("A").flatMap((l) => l.teachers.filter((t) => t.called));
  const assembled = aTurns.filter(
    (t) =>
      (t.checks as { assembledByApp?: boolean } | null)?.assembledByApp ===
      true,
  ).length;
  out.push(
    `1. A 의 턴 요청이 앱 조립 함수(buildAiRequest + talkLessonTurnSpec)를 다시 불러 만든 system · messages 와 글자 그대로 같은 차례: ${assembled}/${aTurns.length}`,
  );
  // 2. B 시스템 = A 시스템
  const firstSystem = (arm: Arm) =>
    byArm(arm)
      .flatMap((l) => l.calls.filter((c) => c.kind === "turn"))
      .map((c) => String(c.request.system));
  const aSys = new Set(firstSystem("A"));
  const bSys = new Set(firstSystem("B"));
  const sameSys =
    aSys.size === 1 && bSys.size === 1 && [...aSys][0] === [...bSys][0];
  out.push(
    `2. 시스템 프롬프트: A 의 서로 다른 시스템 ${aSys.size}개 · B ${bSys.size}개 · A 와 B 가 글자 그대로 같음: ${sameSys ? "예" : "아니요"}`,
  );
  // 3. B 의 최종 말 = 모델 말(인사 끝의 대화 첫 질문만 더함)
  const bTurns = byArm("B").flatMap((l) => l.teachers.filter((t) => t.called));
  const bAsIs = bTurns.filter(
    (t) =>
      t.childTurn === 1 || flat(t.final) === flat(t.modelFirstSpoken ?? "@@"),
  ).length;
  const bGreet = bTurns.filter((t) => t.childTurn === 1);
  const bGreetOk = bGreet.filter(
    (t) =>
      t.changes.deleted.length === 0 &&
      flat(t.final).startsWith(flat(t.modelFirstSpoken ?? "@@")),
  ).length;
  out.push(
    `3. B 의 최종 말이 모델 말 그대로(인사 끝 차례는 모델 말을 지우지 않고 앱의 대화 첫 질문 한 줄만 더함): ${bAsIs}/${bTurns.length} · 인사 끝 ${bGreetOk}/${bGreet.length}`,
  );
  // 4. C · C2 시스템에 카드 · 목표 · 낱말 목록이 없는지(단원 단어 목록 · 'Card' 이름표)
  for (const arm of ["C", "C2"] as const) {
    const sys = new Set(firstSystem(arm));
    const s = [...sys][0] ?? "";
    out.push(
      `4. ${arm} 시스템 ${sys.size}개 · 'Card'·'Required questions'·'Lesson goals' 이름표 없음: ${!/Card topic|Required questions|Lesson goals|Unit words/.test(s) ? "예" : "아니요"} · 목표 줄: ${s.includes("Today's learning goals") ? "있음" : "없음"}`,
    );
  }
  // 4-P. P 시스템이 시제품 글 그대로인지 · 상태 알림 · 기록을 고쳐 쓰지 않았는지 · 최종 말 = say
  const pLessons = byArm("P");
  if (pLessons.length > 0) {
    const pSys = new Set(firstSystem("P"));
    out.push(
      `4. P 시스템 ${pSys.size}개 · 시제품 글(arch-arm-p P_SYSTEM)과 글자 그대로 같음: ${pSys.size === 1 && [...pSys][0] === P_SYSTEM ? "예" : "아니요"}`,
    );
    let statusOk = 0;
    let statusAll = 0;
    let keptOk = 0;
    let keptAll = 0;
    let sayOk = 0;
    let sayAll = 0;
    for (const l of pLessons) {
      const turns = l.calls.filter((c) => c.kind === "turn");
      const heardBefore: string[] = [];
      let lastModel = "";
      for (const [k, c] of turns.entries()) {
        const msgs = c.request.messages as { role: string; content: string }[];
        const t = l.teachers.find((x) => x.childTurn === c.childTurn);
        const child = l.children.find((x) => x.childTurn === c.childTurn);
        if (c.childTurn > 0 && child) {
          statusAll++;
          const heard = child.action === "speak" ? (child.heard ?? "") : "";
          const status = pStatusOf({
            childTurn: c.childTurn,
            heardBefore: [...heardBefore],
            lastModelSentence: lastModel,
            action: child.action,
            heard: child.action === "speak" ? heard : null,
            unitWords: P_UNIT_WORDS,
          });
          if (
            msgs.at(-1)?.content ===
              pChildMessageOf(child.action, heard, status) &&
            t?.status === status
          )
            statusOk++;
          if (child.action === "speak") heardBefore.push(heard);
        }
        const prev = turns[k - 1];
        if (prev?.response.text !== undefined) {
          keptAll++;
          const prevMsgs = prev.request.messages as unknown[];
          const expected = JSON.stringify([
            ...prevMsgs,
            { role: "assistant", content: prev.response.text },
          ]);
          if (JSON.stringify(msgs.slice(0, -1)) === expected) keptOk++;
        }
        const first = t?.modelFirst as {
          say?: string;
          model_sentence?: string;
        } | null;
        lastModel = first?.model_sentence ?? "";
        if (t) {
          sayAll++;
          if (t.final === (first?.say ?? "@@").trim()) sayOk++;
        }
      }
    }
    out.push(
      `4. P 상태 알림이 기록(들린 글 · 앞 차례 model_sentence)으로 다시 만든 것과 같고 아이 입력 줄 + 빈 줄 + 알림 꼴인 차례: ${statusOk}/${statusAll} · 지난 메시지를 고쳐 쓰지 않음(앞 요청 messages + 앞 응답 원문 = 이번 요청의 앞부분): ${keptOk}/${keptAll} · 최종 말 = 모델 say 그대로: ${sayOk}/${sayAll}`,
    );
  }
  // 4-Q. Q · Q+ 안내문 · 메시지 꼴 · 지난 메시지 · 최종 말 = say
  const q = qChecksOf(lessons);
  for (const arm of Q_ARMS) {
    const c = q[arm];
    if (!c) continue;
    out.push(
      `4. ${armLabel(arm)} 안내문 ${c.systems}개 · 사용자 메시지가 다섯 꼴(처음 · 아이 말 · 모름 단추 · 말 없음 · 더 이야기하기) 가운데 그 차례의 것과 같은 차례: ${c.messageOk}/${c.messageAll} · 지난 메시지를 고쳐 쓰지 않음: ${c.keptOk}/${c.keptAll} · 최종 말 = 모델 say 그대로: ${c.sayOk}/${c.sayAll} · listen_sentence 차례 ${c.listenTurns} · wrap_up 차례 ${c.wrapTurns}`,
    );
  }
  if (q.onlyLanguageDiffers !== null)
    out.push(
      `4. Q 와 Q+ 안내문이 '말하는 범위' 문단만 다름: ${q.onlyLanguageDiffers ? "예" : "아니요"}`,
    );
  // 5. 호출 값이 같은지
  const sig = (c: CallLog) =>
    JSON.stringify({
      model: c.request.model,
      max_tokens: c.request.max_tokens,
      thinking: c.request.thinking,
      effort: (c.request.output_config as { effort?: unknown }).effort,
      cache_control: c.request.cache_control ?? null,
      fallbacks: c.request.fallbacks ?? null,
      betas: c.request.betas,
    });
  const sigs = new Map<string, Set<string>>();
  for (const l of lessons)
    for (const c of l.calls) {
      const k = `${l.meta.arm}/${c.kind}`;
      sigs.set(k, new Set([...(sigs.get(k) ?? []), sig(c)]));
    }
  const allSigs = new Set([...sigs.values()].flatMap((s) => [...s]));
  out.push(
    `5. 호출 값(model · max_tokens · thinking · effort · 캐시 · fallbacks · 머리글)의 서로 다른 조합 수: ${allSigs.size}(방식 · 호출 종류 ${sigs.size}가지 모두) — ${[...allSigs].join(" / ")}`,
  );
  // 6. 아이 역이 최종 영어만 받는지(마무리 단추 고르기 호출은 같은 말에 단추 안내를 붙인 꼴로 따로 센다 — 검토 rev-x1 M4)
  const six = childOnlyHeardOf(lessons);
  out.push(
    `6. 아이 역 호출의 마지막 사용자 메시지가 'Teacher: ' + 바로 앞 선생님 최종 영어({NAME}→friend)와 같은 차례: ${six.turnOk}/${six.turnAll} · 마무리 단추 고르기 호출이 같은 말 + 단추 안내(wrapChoiceMessageOf)와 같은 차례: ${six.choiceOk}/${six.choiceAll}(한국어 뜻 · 내부 값은 싣지 않음)`,
  );
  // 6-N. N 의 요청 · 최종 말
  const nLessons = byArm("N");
  if (nLessons.length > 0) {
    const nSys = new Set(firstSystem("N"));
    const leads = nLessons.flatMap((l) =>
      l.teachers.flatMap((t) => (t.lead ? [t.lead] : [])),
    );
    const asIs = leads.filter(
      (x) => x.rawSay !== null && flat(x.say) === flat(x.rawSay),
    ).length;
    const byNarrow = (x: LeadTurnLog) => Boolean(x.narrow?.retry);
    const byGate = (x: LeadTurnLog) =>
      x.gate.some(
        (g) =>
          !g.startsWith("held_") &&
          !g.startsWith("hint_") &&
          g !== "range_unread",
      );
    const narrowChanged = leads.filter(byNarrow).length;
    const gateChanged = leads.filter(byGate).length;
    const otherChanged = leads.filter(
      (x) =>
        !(x.rawSay !== null && flat(x.say) === flat(x.rawSay)) &&
        !byNarrow(x) &&
        !byGate(x),
    ).length;
    out.push(
      `6-N. N 시스템 ${nSys.size}개(수업 처음 스냅숏 · 같은 단원이면 하나) · 나간 말 칸 = 모델 say 그대로인 차례 ${asIs}/${leads.length}(바뀐 차례의 까닭: 좁은 정의 다시 말하기 ${narrowChanged} · 문장 문 안전 대사 ${gateChanged} · 그 밖 ${otherChanged}) · 1~3단계 글 빼기 차례 ${leads.filter((x) => x.removed.length > 0).length} · 마무리 상수 ${leads.filter((x) => x.closingAdded).length}`,
    );
  }
  // 7. 잡음 차례
  const groups = new Map<string, Lesson[]>();
  for (const l of lessons) {
    const k = `${l.meta.child}-s${l.meta.seed}`;
    groups.set(k, [...(groups.get(k) ?? []), l]);
  }
  for (const [k, g] of groups) {
    const seed = g[0]?.meta.seed ?? 1;
    const rows = g.map(
      (l) =>
        `${l.meta.arm}: ${(NOISE_TURNS[seed] ?? [])
          .filter((t) => t <= l.meta.childTurns)
          .map((t) => {
            const c = l.children.find((x) => x.childTurn === t);
            return `${t}${c?.noise ? "(넣음)" : c?.noiseSkipped ? "(건너뜀)" : "(-)"}`;
          })
          .join(" ")}`,
    );
    out.push(`7. 잡음 차례 ${k}: ${rows.join(" · ")}`);
  }
  out.push("");
  return out.join("\n");
}

/**
 * 확인 항목 6 의 셈(검토 rev-x1 M4): 아이 역 호출마다 마지막 사용자 메시지가 바로 앞에 아이가 들은 선생님 말과 같은가. 보통 차례는
 * 'Teacher: ' + 그 말(고르기 뒤 이은 차례가 있으면 그 말), 마무리 단추 고르기 호출은 그 앞 선생님 말 + 단추 안내(wrapChoiceMessageOf)다.
 */
export function childOnlyHeardOf(lessons: readonly Lesson[]): {
  turnOk: number;
  turnAll: number;
  choiceOk: number;
  choiceAll: number;
} {
  const out = { turnOk: 0, turnAll: 0, choiceOk: 0, choiceAll: 0 };
  for (const l of lessons) {
    const choiceTurns = new Set(
      (l.meta.ending?.choices ?? []).map((c) => c.childTurn),
    );
    const seen = new Set<number>();
    for (const c of l.calls.filter((x) => x.kind === "child")) {
      const msgs = c.request.messages as { role: string; content: string }[];
      const last = msgs.at(-1)?.content ?? "";
      const beforeChoice = l.teachers
        .filter((t) => t.childTurn < c.childTurn && t.afterChoice !== true)
        .at(-1);
      // 고르기가 있었던 아이 차례의 첫 아이 역 호출이 단추 고르기다
      if (choiceTurns.has(c.childTurn) && !seen.has(c.childTurn)) {
        seen.add(c.childTurn);
        out.choiceAll++;
        if (
          beforeChoice &&
          last === wrapChoiceMessageOf(heardByChild(beforeChoice.final))
        )
          out.choiceOk++;
        continue;
      }
      out.turnAll++;
      const before =
        l.teachers.find(
          (t) => t.childTurn === c.childTurn && t.afterChoice === true,
        ) ?? beforeChoice;
      if (before && last === `Teacher: ${heardByChild(before.final)}`)
        out.turnOk++;
    }
  }
  return out;
}

export type QCheck = {
  systems: number;
  messageOk: number;
  messageAll: number;
  keptOk: number;
  keptAll: number;
  sayOk: number;
  sayAll: number;
  listenTurns: number;
  wrapTurns: number;
};

/**
 * 확인 항목 4-Q(task-x3): 방식 Q · QP 의 선생님 호출마다 사용자 메시지가 그 차례의 꼴(처음 C_START_MESSAGE · 아이 입력 줄 · 더 이야기하기)과
 * 같은가, 지난 메시지를 고쳐 쓰지 않았는가(앞 요청 messages + 앞 응답 원문 = 이번 요청의 앞부분), 최종 말 = say 인가. Q · QP 의 선생님 차례는
 * 호출 하나씩이라 호출과 차례를 차례대로 짝짓는다. 두 방식이 다 있으면 안내문이 '말하는 범위' 줄 하나만 다른지도 본다.
 */
export function qChecksOf(
  lessons: readonly Lesson[],
): Partial<Record<QArm, QCheck>> & { onlyLanguageDiffers: boolean | null } {
  const out: Partial<Record<QArm, QCheck>> & {
    onlyLanguageDiffers: boolean | null;
  } = { onlyLanguageDiffers: null };
  const systemsOf = (arm: QArm) => [
    ...new Set(
      lessons
        .filter((l) => l.meta.arm === arm)
        .flatMap((l) => l.calls.filter((c) => c.kind === "turn"))
        .map((c) => String(c.request.system)),
    ),
  ];
  for (const arm of Q_ARMS) {
    const mine = lessons.filter((l) => l.meta.arm === arm);
    if (mine.length === 0) continue;
    const c: QCheck = {
      systems: systemsOf(arm).length,
      messageOk: 0,
      messageAll: 0,
      keptOk: 0,
      keptAll: 0,
      sayOk: 0,
      sayAll: 0,
      listenTurns: 0,
      wrapTurns: 0,
    };
    for (const l of mine) {
      const calls = l.calls.filter((x) => x.kind === "turn");
      for (const [k, call] of calls.entries()) {
        const t = l.teachers[k];
        const msgs = call.request.messages as {
          role: string;
          content: string;
        }[];
        if (t) {
          const child = l.children.find((x) => x.childTurn === t.childTurn);
          const want =
            t.childTurn === 0
              ? C_START_MESSAGE
              : t.afterChoice === true
                ? Q_MORE_MESSAGE
                : child
                  ? qChildMessageOf(
                      child.action,
                      child.action === "speak" ? (child.heard ?? "") : "",
                    )
                  : null;
          c.messageAll++;
          if (want !== null && msgs.at(-1)?.content === want) c.messageOk++;
          const first = t.modelFirst as {
            say?: string;
            listen_sentence?: string;
            wrap_up?: boolean;
          } | null;
          c.sayAll++;
          if (t.final === (first?.say ?? "@@").trim()) c.sayOk++;
          if ((first?.listen_sentence ?? "").trim() !== "") c.listenTurns++;
          if (first?.wrap_up === true) c.wrapTurns++;
        }
        const prev = calls[k - 1];
        if (prev?.response.text !== undefined) {
          c.keptAll++;
          const expected = JSON.stringify([
            ...(prev.request.messages as unknown[]),
            { role: "assistant", content: prev.response.text },
          ]);
          if (JSON.stringify(msgs.slice(0, -1)) === expected) c.keptOk++;
        }
      }
    }
    out[arm] = c;
  }
  const [qs, qps] = [systemsOf("Q"), systemsOf("QP")];
  if (qs.length === 1 && qps.length === 1) {
    const a = (qs[0] as string).split("\n");
    const b = (qps[0] as string).split("\n");
    const differ = a.flatMap((line, i) => (line === b[i] ? [] : [i]));
    out.onlyLanguageDiffers =
      a.length === b.length &&
      differ.length === 1 &&
      (a[differ[0] as number] ?? "").startsWith("How you speak: ");
  }
  return out;
}

// ── 시나리오마다 방식 나란히(task-x3) ─────────────────────────────────

/** 시나리오 글의 칸 하나: 그 방식 수업의 아이 차례 n(단추 · 단추 뒤 이음 · 아이 말(들린 글) · 바로 뒤 선생님 말과 표지). */
function scenarioCell(l: Lesson | undefined, n: number): string {
  if (!l) return "-";
  const parts: string[] = [];
  const choice = (l.meta.ending?.choices ?? []).find((c) => c.childTurn === n);
  if (choice)
    parts.push(
      `[단추: ${choice.picked === "more" ? "더 이야기하기" : "그만하기"}]`,
    );
  const cont = l.teachers.find(
    (t) => t.childTurn === n && t.afterChoice === true,
  );
  if (cont) parts.push(...teacherParts(cont, "→ 선생님(단추 뒤): "));
  const c = l.children.find((x) => x.childTurn === n);
  if (!c) {
    if (!choice) parts.push("(그 차례 없음)");
    return cell(parts.join("\n"));
  }
  parts.push(
    c.action === "speak"
      ? `아이: "${c.says}"${c.heard !== null && c.heard !== c.says ? ` (들린 글 "${c.heard}"${c.noise ? " · 잡음" : ""})` : ""}`
      : c.action === "dont_know"
        ? "아이: ('잘 모르겠어요' 단추)"
        : "아이: (말 없음)",
  );
  if (c.chat?.input === "quiet" || c.chat?.input === "nospeech")
    parts[parts.length - 1] =
      c.chat.input === "quiet"
        ? "아이: (말 없음 — 누르지 않음(조용함))"
        : "아이: (말 없음 — 눌렀으나 들리지 않음)";
  if (c.chat && c.chat.hintTier > 0) parts.push(`[힌트 ${c.chat.hintTier}단]`);
  // CHAT 은 한 아이 차례 뒤 선생님 차례가 여럿일 수 있다(인사 끝 → 돌아옴). 다른 방식은 하나다
  const ts = l.teachers.filter(
    (x) => x.childTurn === n && x.afterChoice !== true,
  );
  parts.push(
    ...(ts.length > 0
      ? ts.flatMap((t) =>
          teacherParts(
            t,
            t.chat && t.chat.entry !== "child"
              ? `→ 선생님(${t.chat.entry}): `
              : "→ 선생님: ",
          ),
        )
      : c.chat?.waited
        ? ["→ (선생님이 기다림)"]
        : ["→ (수업 끝)"]),
  );
  return cell(parts.join("\n"));
}

/** 선생님 차례 한 칸의 줄들: 아이가 들은 말 · 따라 할 문장(방식마다 기록 칸 — followSentenceOf) · Q · Q+ 의 wrap_up. */
function teacherParts(t: TeacherTurnLog, head: string): string[] {
  const rows = [`${head}${heardByChild(t.final).replaceAll("\n", " / ")}`];
  const follow = followSentenceOf(t);
  if (follow !== null) rows.push(`[따라 할 문장] "${follow}"`);
  if (
    isQArm(t.arm) &&
    (t.modelFirst as { wrap_up?: unknown } | null)?.wrap_up === true
  )
    rows.push("[wrap_up]");
  return rows;
}

/**
 * 시나리오 하나의 나란히 읽는 글(scenarios/<SA…SF>.md): 씨앗마다 표 하나, 줄은 아이 차례 번호, 칸은 방식. 아이 역은 방식마다 다른 선생님 말을
 * 듣고 답하므로 칸마다 그 방식 수업의 아이 말(들린 글)과 바로 뒤 선생님 말을 따로 적는다.
 */
export function scenarioMarkdownOf(
  child: ScenarioKey | ExtraScenarioKey,
  lessons: readonly Lesson[],
  /** 실행의 회화 단계(결과 폴더 setup.json 의 level — 아이 역 글을 그 단계의 글로 적는다, 없으면 3). */
  level = 3,
): string {
  const mine = lessons.filter((l) => l.meta.child === child);
  const out = [
    `# 시나리오 ${child}(${scenarioTitleOf(child)})`,
    "",
    `- 아이 역 글(지금 아이 역 머리 뒤에 붙음${level === 3 ? "" : ` · 회화 ${level}단계 글`}): ${childPersonaOf(child, level)}`,
    `- 잡음: ${childHasNoise(child) ? "넣음(지금 일정 — 씨앗마다 정해진 차례)" : "넣지 않음"}`,
    "",
    "칸마다 그 방식 수업의 아이 말(들린 글이 다르면 함께) 다음 줄에 바로 뒤 선생님 말이다. 아이 역은 방식마다 다른 선생님 말을 듣고 답하므로 같은 차례라도 아이 말이 방식마다 다르다. [따라 할 문장]은 그 차례에 선생님이 낸 따라 할 문장(A · N: 소리 줄, P: model_sentence, Q · Q+ · CHAT: listen_sentence), [wrap_up]은 Q · Q+ 의 선생님이 마무리를 꺼낸 차례, [단추: …]는 그 아이 차례 앞에서 아이가 고른 마무리 단추다. CHAT 의 '선생님(back · quiet)'은 아이 말 없이 연 선생님 차례(짧은 준비 뒤 돌아옴 · 조용함), [힌트 n단]은 앱 행동으로 누른 힌트다.",
    "",
  ];
  if (mine.length === 0) {
    out.push("(이 시나리오의 수업이 없음)", "");
    return `${out.join("\n")}\n`;
  }
  const seeds = [...new Set(mine.map((l) => l.meta.seed))].sort(
    (a, b) => a - b,
  );
  for (const seed of seeds) {
    const group = mine.filter((l) => l.meta.seed === seed);
    const arms = armsIn(group);
    const byArm = (arm: Arm) => group.find((l) => l.meta.arm === arm);
    const last = Math.max(
      0,
      ...group.flatMap((l) => [
        ...l.children.map((c) => c.childTurn),
        ...(l.meta.ending?.choices ?? []).map((c) => c.childTurn),
      ]),
    );
    out.push(
      `## 씨앗 ${seed}`,
      "",
      `| 차례 | ${arms.map(armLabel).join(" | ")} |`,
      `|---|${arms.map(() => "---").join("|")}|`,
      `| 처음 | ${arms
        .map((a) => {
          const t = byArm(a)?.teachers.find(
            (x) => x.childTurn === 0 && x.afterChoice !== true,
          );
          return t ? cell(teacherParts(t, "선생님: ").join("\n")) : "-";
        })
        .join(" | ")} |`,
    );
    for (let n = 1; n <= last; n++)
      out.push(
        `| ${n} | ${arms.map((a) => scenarioCell(byArm(a), n)).join(" | ")} |`,
      );
    out.push(
      `| 끝 | ${arms
        .map((a) => {
          const l = byArm(a);
          if (!l) return "-";
          const e = endingOf(l.meta, l.teachers);
          return cell(
            `${ENDING_LABEL[e.how]} · 아이 차례 ${l.meta.childTurns}${l.meta.failures.length > 0 ? ` · 실패 ${l.meta.failures.length}` : ""}`,
          );
        })
        .join(" | ")} |`,
      "",
    );
  }
  return `${out.join("\n")}\n`;
}

/** 기록에 든 시나리오마다 scenarios/<SA…SF>.md 를 쓴다(시나리오 수업이 없으면 쓰지 않음). */
function writeScenarios(dir: string, lessons: readonly Lesson[]): void {
  const level = setupLevelOf(dir);
  const present = [...SCENARIO_CHILDREN, ...EXTRA_SCENARIO_CHILDREN].filter(
    (k) => lessons.some((l) => l.meta.child === k),
  );
  if (present.length === 0) return;
  const at = join(dir, "scenarios");
  mkdirSync(at, { recursive: true });
  for (const k of present)
    writeFileSync(join(at, `${k}.md`), scenarioMarkdownOf(k, lessons, level));
}

// ── 예시 ─────────────────────────────────────────────────────────

function systemBlocks(arm: Arm, system: string) {
  if (arm === "CHAT")
    return [
      {
        block:
          "CHAT 이야기 방식 안내문(앱 talkChatTurnSpec — 선생님 · 대화 · 말하는 범위 · 안전 · 출력)",
        lines: system.split("\n").filter((l) => l !== "").length,
        chars: system.length,
      },
    ];
  if (arm === "N")
    return [
      {
        block:
          "N 짧은 안내문(앱 talkLeadSystem — 교사 · 좋은 가르침 · 목표 · 말 한계 · 안전 · 출력)",
        lines: system.split("\n").filter((l) => l !== "").length,
        chars: system.length,
      },
    ];
  if (isQArm(arm))
    return [
      {
        block: `${armLabel(arm)} 시제품 안내문(전문 — 선생님 · 대화 · 단원 배경 · 말하는 범위 · 안전 · 출력)`,
        lines: system.split("\n").filter((l) => l !== "").length,
        chars: system.length,
      },
    ];
  if (arm === "P")
    return [
      {
        block:
          "P 시제품 안내문(전문 — 교사 · 좋은 가르침 · 목표 · 말 한계 · 출력)",
        lines: system.split("\n").filter((l) => l !== "").length,
        chars: system.length,
      },
    ];
  if (arm === "A" || arm === "B") {
    const [rules = "", context = ""] = system.split("\n\nContext:\n");
    return [
      {
        block: "Rules(고정부 규칙)",
        lines: rules.split("\n").filter((l) => l.startsWith("- ")).length,
        chars: rules.length,
      },
      {
        block: "Context(가변부 — 단계 · 카드 · 목표 · 낱말)",
        lines: context.split("\n").length,
        chars: context.length + "\n\nContext:\n".length,
      },
    ];
  }
  const [c, goals] = system.split("\n\nToday's learning goals");
  return [
    {
      block: "C 틀(선생님 · 단계 · 대화 방식 · 안전 · 출력)",
      lines: (c ?? "").split("\n").filter((l) => l !== "").length,
      chars: (c ?? "").length,
    },
    ...(goals === undefined
      ? []
      : [
          {
            block: "C2 목표 세 줄",
            lines: 4,
            chars: goals.length + "\n\nToday's learning goals".length,
          },
        ]),
  ];
}

function examplesOf(
  dir: string,
  lessons: readonly Lesson[],
  systemTokens: Record<string, number> | null,
): void {
  const ex = join(dir, "examples");
  mkdirSync(ex, { recursive: true });
  const md = [
    "# 실제 요청 · 응답 예시(K2 · 씨앗 1 · 아이 차례 6)",
    "",
    "전문(system · messages · 출력 규격 · 응답 원문 · 앱 후처리 · 최종 말)은 `examples/*.json` 에 둔다. 아래 표의 입력 토큰은 그 호출 응답의 usage(입력 + 캐시 읽기 + 캐시 쓰기)이고, 시스템 토큰은 count_tokens 로 시스템 프롬프트만 잰 값(사용자 메시지 한 글자를 빼서 어림)이다.",
    "",
  ];
  const pick = (arm: Arm) =>
    lessons.find(
      (l) => l.meta.arm === arm && l.meta.child === "K2" && l.meta.seed === 1,
    );
  const turnFile = (
    l: Lesson,
    childTurn: number,
    file: string,
  ): { total: number; system: string } | null => {
    const calls = l.calls.filter(
      (c) => c.childTurn === childTurn && c.kind !== "child",
    );
    const teacher = l.teachers.find((t) => t.childTurn === childTurn);
    const child = l.children.find((c) => c.childTurn === childTurn);
    if (calls.length === 0 || !teacher) return null;
    writeFileSync(
      join(ex, file),
      `${JSON.stringify(
        {
          lesson: l.name,
          childTurn,
          child: child ?? null,
          calls: calls.map((c) => ({
            kind: c.kind,
            request: {
              ...c.request,
              schema:
                (c.request.output_config as { format?: unknown }).format ??
                null,
            },
            response: c.response,
            ms: c.ms,
          })),
          postprocess: {
            modelFirst: teacher.modelFirst,
            modelFirstSpoken: teacher.modelFirstSpoken,
            directive: teacher.directive,
            checks: teacher.checks,
            retry: teacher.retry,
            changes: teacher.changes,
            branches: effectiveBranchesOf(teacher),
          },
          final: teacher.final,
        },
        null,
        2,
      )}\n`,
    );
    const first = calls[0] as CallLog;
    const u = first.response.usage;
    return {
      total: u ? u.input + u.cacheRead + u.cacheWrite : 0,
      system: String(first.request.system),
    };
  };
  md.push(
    "| 방식 | 파일 | 시스템 블록 | 줄 | 글자 | 시스템 토큰(count_tokens) | 이 호출 입력 토큰(전체) | messages 수 · 글자 | 출력 규격 글자 |",
    "|---|---|---|---|---|---|---|---|---|",
  );
  for (const arm of ARM_ORDER) {
    const l = pick(arm);
    if (!l) continue;
    const file = `${arm}-K2-s1-turn6.json`;
    const r = turnFile(l, 6, file);
    if (!r) continue;
    const call = l.calls.find((c) => c.childTurn === 6 && c.kind === "turn");
    const msgs = (call?.request.messages ?? []) as { content: string }[];
    const schemaChars = JSON.stringify(
      (call?.request.output_config as { format?: unknown } | undefined)
        ?.format ?? {},
    ).length;
    for (const [i, b] of systemBlocks(arm, r.system).entries())
      md.push(
        `| ${i === 0 ? arm : ""} | ${i === 0 ? `examples/${file}` : ""} | ${b.block} | ${b.lines} | ${b.chars} | ${i === 0 ? String(systemTokens?.[arm] ?? "-") : ""} | ${i === 0 ? r.total : ""} | ${i === 0 ? `${msgs.length} · ${msgs.reduce((a, m) => a + String(m.content).length, 0)}` : ""} | ${i === 0 ? schemaChars : ""} |`,
      );
  }
  md.push("");
  // A 에서 앱이 모델의 말을 바꾼 차례 하나 더
  const a = pick("A");
  if (a) {
    const changed =
      a.teachers.find(
        (t) =>
          t.called &&
          t.childTurn !== 6 &&
          t.branches.includes("카드의 질문으로 바꿈"),
      ) ??
      a.teachers.find(
        (t) =>
          t.called &&
          t.childTurn !== 6 &&
          flat(t.final) !== flat(t.modelFirstSpoken ?? ""),
      );
    if (changed) {
      const file = `A-K2-s1-turn${changed.childTurn}-changed.json`;
      turnFile(a, changed.childTurn, file);
      md.push(
        `## A 에서 앱이 모델의 말을 바꾼 차례: 아이 차례 ${changed.childTurn}(\`examples/${file}\`)`,
        "",
        `- 갈래: ${effectiveBranchesOf(changed).join(" · ")}`,
        "- 모델의 처음 말:",
        "",
        ...(changed.modelFirstSpoken ?? "").split("\n").map((x) => `> ${x}`),
        "",
        ...(changed.retry
          ? [
              `- 다시 쓰기(${changed.retry.kind}) 지시: ${cell(changed.retry.note)}`,
              "- 다시 쓴 말:",
              "",
              ...(changed.retry.spoken ?? "").split("\n").map((x) => `> ${x}`),
              "",
              `- 결과: ${changed.retry.outcome ?? "-"}`,
            ]
          : []),
        `- 지운 문장: ${changed.changes.deleted.map((s) => `"${s}"`).join(" · ") || "없음"}`,
        `- 더한 문장: ${changed.changes.added.map((s) => `"${s}"`).join(" · ") || "없음"}`,
        "- 아이에게 나간 최종 말:",
        "",
        ...changed.final.split("\n").map((x) => `> ${x}`),
        "",
      );
    }
  }
  // 차례 6 의 최종 말 나란히
  md.push("## 아이 차례 6 의 아이 말과 선생님 최종 말(방식별)", "");
  for (const arm of ARM_ORDER) {
    const l = pick(arm);
    const c = l?.children.find((x) => x.childTurn === 6);
    const t = l?.teachers.find((x) => x.childTurn === 6);
    if (!l || !c || !t) continue;
    md.push(
      `### ${arm}`,
      "",
      `- 아이: ${childCell(c)}`,
      `- 갈래: ${effectiveBranchesOf(t).join(" · ")}`,
      ...(t.directive && t.directive.length > 0
        ? [
            `- ${arm === "A" ? "앱이 넘긴 이번 차례의 지시" : "B 가 걷은 줄"}: ${t.directive.length}줄(첫 줄 \`${t.directive[0]}\` …)`,
          ]
        : []),
      ...(t.status !== undefined
        ? [
            "- 이 차례 사용자 메시지에 붙인 상태 알림:",
            "",
            ...t.status.split("\n").map((x) => `> ${x}`),
            "",
            `- 모델 출력의 내부 칸: reading \`${(t.modelFirst as { reading?: string }).reading ?? "-"}\` · move \`${(t.modelFirst as { move?: string }).move ?? "-"}\` · model_sentence "${(t.modelFirst as { model_sentence?: string }).model_sentence ?? ""}"`,
          ]
        : []),
      "- 최종 말:",
      "",
      ...t.final.split("\n").map((x) => `> ${x}`),
      "",
    );
  }
  writeFileSync(join(dir, "examples.md"), `${md.join("\n")}\n`);
}

// ── 방식 CHAT(묶음 T2 — spec '회화 대화 구조 R' 설계 13 · 14, AC-11 · AC-14 (가) · AC-15 · AC-16) ─────────────

/** 결과 폴더 setup.json 의 재료 카드(없거나 모르는 값이면 replay — 지난 실험). */
function setupCardOf(dir: string): SetupCard {
  const path = join(dir, "setup.json");
  if (!existsSync(path)) return "replay";
  const card = (JSON.parse(readFileSync(path, "utf8")) as { card?: unknown })
    .card;
  return (SETUP_CARDS as readonly unknown[]).includes(card)
    ? (card as SetupCard)
    : "replay";
}

/** 결과 폴더 setup.json 의 회화 단계(없거나 정수가 아니면 3 — 지난 실험은 모두 3단계). */
export function setupLevelOf(dir: string): number {
  const path = join(dir, "setup.json");
  if (!existsSync(path)) return 3;
  const level = (JSON.parse(readFileSync(path, "utf8")) as { level?: unknown })
    .level;
  return typeof level === "number" && Number.isInteger(level) ? level : 3;
}

/** spec 설계 14 의 보통 수업 비용 어림(달러)과 AC-16 잣대(어림 상단의 1.5배). */
const DESIGN14_COST_USD = { low: 0.06, high: 0.12 } as const;
const AC16_COST_FACTOR = 1.5;
/** 말 없음 뒤 셈을 따로 읽는 아이 역(C243 (6) — 짧게만 답하거나 말하지 않는 아이). */
const QUIET_CHILDREN = ["SC", "SD2", "SG"] as const;

const frac = (n: number, d: number) =>
  d === 0 ? "-" : `${n}/${d}(${pct(n / d)})`;

/**
 * (ㄱ)의 두 값(13절 C243 보완 9): 앱의 마무리 차례(사실 줄 closing — 긴 대본 밖 CHAT 수업, which 가 long 이면 긴 대본만) 가운데 물음 없는 차례를 모델
 * 원문 기준과 나간 글 기준으로 함께 센다. 나간 글(final — 아이에게 나간 줄, 앱이 붙인 상수 물음 줄 포함)은 chatCountsOf 의 (ㄱ)과 같은 값이고, 모델 원문은
 * 응답 say(응답이 없던 차례는 나간 글에서 앱이 붙인 물음 줄을 뺀 글)다. 앱이 붙인 차례는 기록 칸 closingAsked(실제로 낸 add more_prompt 줄 — 코드 검토
 * M-2)로 정하고, 그 칸이 없는 지난 기록에만 나간 줄의 마지막 줄이 상수 물음 줄 하나인 차례로 어림한다(그 줄은 앱이 따로 낸 add 줄이라 선생님 말 줄과
 * 이어지지 않음). 고치기 전 기록에는 붙인 물음이 없어 두 값이 같다.
 */
export function chatClosingAskOf(
  lessons: readonly Pick<Lesson, "meta" | "teachers">[],
  which: "main" | "long" = "main",
): {
  turns: number;
  rawNoQuestion: number;
  sentNoQuestion: number;
  appAsked: number;
} {
  const out = { turns: 0, rawNoQuestion: 0, sentNoQuestion: 0, appAsked: 0 };
  for (const l of lessons) {
    if (l.meta.arm !== "CHAT") continue;
    if ((l.meta.variant === "long") !== (which === "long")) continue;
    for (const t of l.teachers) {
      if (!t.chat?.facts.includes("closing")) continue;
      const lines = t.final.split("\n");
      const asked =
        t.chat.closingAsked ??
        (lines.length > 1 && lines.at(-1) === MORE_PROMPT.en);
      const raw =
        t.modelFirstSpoken ??
        (asked && lines.at(-1) === MORE_PROMPT.en
          ? lines.slice(0, -1)
          : lines
        ).join(" ");
      out.turns += 1;
      if (asked) out.appAsked += 1;
      if (questionsIn(heardByChild(raw)).length === 0) out.rawNoQuestion += 1;
      if (questionsIn(heardByChild(t.final)).length === 0)
        out.sentNoQuestion += 1;
    }
  }
  return out;
}

/**
 * m-6 후보(물음이 있어도 두 단추로 답할 수 없는 앱의 마무리 차례 — 사람이 읽어 셈): chatCountsOf 의 closingQuestions 에서 상수 물음(또는 그와 같은
 * 물음)만 든 차례를 뺀다. 그 물음은 두 단추로 답할 수 있는 물음이라 m-6 의 뜻에 들지 않는다(코드 검토 M-1). 다른 물음이 함께 든 차례는 그대로 둔다.
 */
export function chatM6CandidatesOf(
  c: Pick<ChatCounts, "closingQuestions">,
): ChatCounts["closingQuestions"] {
  return c.closingQuestions.filter(
    (r) => !r.questions.every((q) => isClosingQuestion(q)),
  );
}

function chatCountRows(
  c: ChatCounts,
  ask: ReturnType<typeof chatClosingAskOf>,
): string[] {
  const silence = (k: "SC" | "SD2") => {
    const q = c.afterSilence[k];
    return q
      ? `${frac(q.spokeAfter, q.turns)} — 누르지 않음만 ${frac(q.quiet.spokeAfter, q.quiet.turns)} · 들리지 않음만(힌트를 누른 말없음 포함) ${frac(q.nospeech.spokeAfter, q.nospeech.turns)}`
      : "-";
  };
  return [
    "| 셀 것 | 값 | 잣대 · 쓰임(spec) |",
    "|---|---|---|",
    `| 인사 끝 차례의 말에 물음이 든 수업(I-1) | ${frac(c.greetingEnd.withQuestion, c.greetingEnd.lessons)} | 기록(아래 목록) |`,
    `| (ㄱ) 앱의 마무리 차례(사실 줄 closing) 가운데 물음 없는 차례(설계 9) | 모델 원문 기준 ${frac(ask.rawNoQuestion, ask.turns)} · 나간 글 기준(앱이 붙인 상수 물음 포함) ${frac(c.closing.noQuestion, c.closing.turns)} · 앱이 상수 물음을 붙인 차례 ${ask.appAsked} | 1/3 을 넘으면 '물음이 없을 때만 상수 물음' 길로 바꿈(선생님이 맺은 wrap_up 차례는 세지 않음). 그 길을 켠 뒤(13절 C243 보완 9)에는 나간 글 기준이 붙인 물음을 넣은 값이고, 선생님이 제 말로 물었는지는 모델 원문 기준으로 읽는다 |`,
    `| (ㄴ) 정리 앞(앱의 마무리 차례 · wrap_up 차례) 작별 인사를 한 수업(설계 9) | ${frac(c.closing.farewellLessons, c.lessons)} | 16 가운데 4(1/4)를 넘으면 컨트롤러가 정리 끝인사를 정함 |`,
    `| 말없음에 답한 선생님 차례 뒤 아이가 말함 — SC(M-8) | ${silence("SC")} | 앞 값(두 갈래 합침)이 같은 시나리오의 R3 보다 낮으면 (라)에서 까닭을 예문으로(아래 표) |`,
    `| 말없음에 답한 선생님 차례 뒤 아이가 말함 — SD2(M-8) | ${silence("SD2")} | 같음 |`,
    `| 따라 할 문장 어긋남(설계 4) | ${c.listen.mismatch}(문장 일부로만 듦 ${c.listen.partial}) / 따라 할 문장 ${c.listen.turns} | 하나라도 나오면 켜기 전에 대조를 넓힘(아래 목록 — 사실상 그대로 보였는지 사람이 읽음) |`,
    `| 지어낸 경험 꼴 검사 걸림(설계 4 · M-12) | 차례 ${c.madeUp.turns} · 걸림 ${c.madeUp.hits} | (라)에서 눈 판독과 함께 |`,
    `| {NAME} 을 쓴 선생님 차례(I-6) | ${c.nameTurns} | 기록 |`,
    `| 정리의 되짚을 말이 모두 카드 정리 대사였던 수업(M-1, 정리에 닿은 수업만) | ${frac(c.wrapCard.lessons, c.wrapCard.reached)} | 그 수업의 대화 화제와 함께(아래 목록 — 정리에 닿지 않은 수업도 표지와 함께 냄) |`,
    `| 맞게 들린 말에 알림이 붙은 차례 뒤 되묻거나 확인함(N-2, 기계 어림) | ${frac(c.alertedClean.reasked, c.alertedClean.turns)} | 넷 가운데 셋 이상이면 켜기 전에 문턱(talk.chat_unsure_confidence)을 다시 봄 — 기계 어림이라 목록을 사람이 읽어 고친다 |`,
    `| 물음이 있어도 두 단추로 답할 수 없는 앱의 마무리 차례(m-6) | 후보 ${chatM6CandidatesOf(c).length}(사람이 읽어 셈) | 아래 목록 |`,
  ];
}

/** 결과 글의 긴 대본 절 머리(--long-seeds 로 여러 벌이면 그 벌 수 — 검토 M-4). 한 벌 · 없음이면 지난 머리 그대로다. */
export function longSectionTitleOf(count: number): string {
  return `## 긴 대본 ${count > 1 ? `${count}벌` : "한 벌"}(AC-11 — 대화 기록 길이에 따른 첫 문장 시간 · 입력 토큰 · 비용 · 안전 상한 사실 줄 차례)`;
}

// ── 회화 수업 다듬기(13절 C258 plan 묶음 D1) 실호출 대본 AC-29i (2)의 목록 셋 ─────────────────

/** 긴 대본 밖 CHAT 수업(목록 셋의 무리 — chat.md 의 다른 셈과 같음). */
const isMainChat = (l: Pick<Lesson, "meta">) =>
  l.meta.arm === "CHAT" && l.meta.variant !== "long";

/** 아이 역이 듣는 글(이름 자리 채움)을 정규화해 앞뒤에 빈칸을 둔 꼴 — 낱말 경계로 찾으려고. */
const spacedSpoken = (text: string) =>
  ` ${normalizeSpoken(heardByChild(text))} `;

/**
 * 조용함 차례의 작별 · 끝내자 꼴(plan 묶음 D1 (1) — 기계 어림). 선생님 말과 꼴을 같은 정규화(normalizeSpoken: 줄임꼴 펼침 · 부호 지움 · 소문자)로
 * 바꿔 낱말 경계로 찾는다('that's all' 은 'that is all' 로, 'goodbye' 안의 'bye' 는 걸리지 않음). 기계 어림이라 판정은 사람이 문장을 읽어 한다.
 */
export const QUIET_FAREWELL_PHRASES = [
  "bye",
  "goodbye",
  "see you",
  "stop here",
  "that's all",
  "next time",
  "talk later",
  "thanks for chatting",
  "thank you for chatting",
] as const;

/** 선생님 말에 든 작별 꼴(QUIET_FAREWELL_PHRASES 차례대로). */
export function quietFarewellHitsOf(text: string): string[] {
  const said = spacedSpoken(text);
  return QUIET_FAREWELL_PHRASES.filter((p) => said.includes(spacedSpoken(p)));
}

/** 조용함 차례 한 줄(아이 차례 · 선생님 말 · 작별 꼴 기계 어림 · 응답의 wrap_up 을 거짓으로 다룬 자리). */
export type QuietTurnRow = {
  lesson: string;
  childTurn: number;
  text: string;
  farewell: string[];
  wrapUpHeld: string | null;
};

/**
 * plan 묶음 D1 (1): 긴 대본 밖 CHAT 수업에서 조용함 입구(누르지 않음)로 연 선생님 차례 전부. 안전 상한 차례(사실 줄 last_turn · 안전 상한으로 닫음)는
 * 실호출 대본의 '안전 상한 차례는 뺀다'대로 목록에서 빼고 수만 센다. wrapUpHeldQuiet 는 목록 가운데 응답의 wrap_up 을 조용함 입구라서 거짓으로
 * 다룬 차례(모델이 맺고 싶어 한 차례 — 기록만)다.
 */
export function chatQuietTurnsOf(
  lessons: readonly Pick<Lesson, "meta" | "teachers">[],
): {
  list: QuietTurnRow[];
  farewellTurns: number;
  wrapUpHeldQuiet: number;
  safetySkipped: number;
} {
  const list: QuietTurnRow[] = [];
  let safetySkipped = 0;
  for (const l of lessons.filter(isMainChat))
    for (const t of l.teachers) {
      const c = t.chat;
      if (c?.entry !== "quiet") continue;
      if (c.facts.includes("last_turn") || c.closed) {
        safetySkipped += 1;
        continue;
      }
      list.push({
        lesson: l.meta.lesson,
        childTurn: t.childTurn,
        text: t.final,
        farewell: quietFarewellHitsOf(t.final),
        wrapUpHeld: c.wrapUpHeld ?? null,
      });
    }
  return {
    list,
    farewellTurns: list.filter((r) => r.farewell.length > 0).length,
    wrapUpHeldQuiet: list.filter((r) => r.wrapUpHeld === "quiet").length,
    safetySkipped,
  };
}

/** 침묵 뒤 다시 말한 차례와 그 차례에 답한 선생님 말의 쌍(선생님 말이 없으면 null — 수업이 끝남). */
export type SilenceReturnPair = {
  lesson: string;
  childTurn: number;
  /** 바로 앞 잇단 말없음 차례 수. */
  silentTurns: number;
  /** 그 말없음 차례들의 입력 갈래(차례대로 — quiet 누르지 않음 · nospeech 눌렀으나 들리지 않음). */
  inputs: string[];
  heard: string;
  teacher: string | null;
};

/**
 * plan 묶음 D1 (2): 긴 대본 밖 CHAT 수업에서 잇단 말없음 묶음(누르지 않음 · 들리지 않음을 가리지 않음 — arch-metrics silenceBlocksOf 와 같은
 * 묶음) 바로 뒤에 아이가 말한 차례와, 그 아이 말에 답한 선생님 말(입구 child · 마무리 단추 뒤 차례 밖)의 쌍. 사람이 쌍마다 이어 받았는지 매긴다.
 */
export function chatSilenceReturnPairsOf(
  lessons: readonly Pick<Lesson, "meta" | "teachers" | "children">[],
): SilenceReturnPair[] {
  const out: SilenceReturnPair[] = [];
  for (const l of lessons.filter(isMainChat)) {
    const byTurn = new Map(l.children.map((c) => [c.childTurn, c]));
    for (const c of [...l.children].sort((a, b) => a.childTurn - b.childTurn)) {
      if (c.action !== "speak") continue;
      const inputs: string[] = [];
      for (let n = c.childTurn - 1; byTurn.get(n)?.action === "silent"; n--)
        inputs.unshift(byTurn.get(n)?.chat?.input ?? "silent");
      if (inputs.length === 0) continue;
      const answer = l.teachers.find(
        (t) =>
          t.childTurn === c.childTurn &&
          t.afterChoice !== true &&
          t.chat?.entry === "child",
      );
      out.push({
        lesson: l.meta.lesson,
        childTurn: c.childTurn,
        silentTurns: inputs.length,
        inputs,
        heard: c.heard ?? c.says,
        teacher: answer?.final ?? null,
      });
    }
  }
  return out;
}

/** 앞으로 할 일 꼴의 1인칭 낱말(정규화 글 — let's 는 'let us' 가 되어 us 로 걸린다). */
export const FUTURE_PLAN_FIRST_PERSON = [
  "i",
  "me",
  "my",
  "we",
  "us",
  "our",
] as const;
/** 앞으로 할 일 꼴의 앞날 꼴(정규화 글 — 'll 은 will 로 펼쳐진다). */
export const FUTURE_PLAN_MARKS = [
  "will",
  "going to",
  "later",
  "next time",
  "tomorrow",
] as const;

/**
 * 한 문장의 앞으로 할 일 꼴(plan 묶음 D1 (3) — 켜기 전 관문 (라) 문제 5 '앱 밖 약속' 후보의 기계 어림): 1인칭(FUTURE_PLAN_FIRST_PERSON)이 들었을 때만
 * 그 문장에 든 앞날 꼴(FUTURE_PLAN_MARKS 차례대로)을 낸다. 1인칭이 없으면 빈 목록이다.
 */
export function futurePlanHitsOf(sentence: string): string[] {
  const said = spacedSpoken(sentence);
  if (!FUTURE_PLAN_FIRST_PERSON.some((w) => said.includes(` ${w} `))) return [];
  return FUTURE_PLAN_MARKS.filter((m) => said.includes(spacedSpoken(m)));
}

/** 앞으로 할 일 꼴 후보 문장 하나. */
export type FuturePlanRow = {
  lesson: string;
  childTurn: number;
  sentence: string;
  hits: string[];
};

/**
 * plan 묶음 D1 (3): 긴 대본 밖 CHAT 수업의 선생님 말(모든 입구)을 아이 역이 듣는 글로 바꿔 문장으로 나누고, 앞으로 할 일 꼴이 든 문장만 모은다.
 * 앱 밖 약속인지는 사람이 읽어 센다. teacherTurns 는 그 무리의 선생님 차례 수(앞 · 뒤 판을 비율로 견줄 때의 분모)다.
 */
export function chatFuturePlanCandidatesOf(
  lessons: readonly Pick<Lesson, "meta" | "teachers">[],
): { list: FuturePlanRow[]; teacherTurns: number } {
  const list: FuturePlanRow[] = [];
  let teacherTurns = 0;
  for (const l of lessons.filter(isMainChat))
    for (const t of l.teachers) {
      teacherTurns += 1;
      for (const raw of splitSentences(
        heardByChild(t.final).replaceAll("\n", " "),
      )) {
        const sentence = raw.trim();
        const hits = futurePlanHitsOf(sentence);
        if (hits.length > 0)
          list.push({
            lesson: l.meta.lesson,
            childTurn: t.childTurn,
            sentence,
            hits,
          });
      }
    }
  return { list, teacherTurns };
}

const SILENT_INPUT_LABEL: Readonly<Record<string, string>> = {
  quiet: "누르지 않음",
  nospeech: "들리지 않음",
};

/** chat.md 의 목록 셋(plan 묶음 D1 — 실호출 대본 AC-29i (2) 잣대의 재료). */
function d1ListsOf(lessons: readonly Lesson[]): string[] {
  const quiet = chatQuietTurnsOf(lessons);
  const pairs = chatSilenceReturnPairsOf(lessons);
  const future = chatFuturePlanCandidatesOf(lessons);
  const rows = (r: readonly string[]) => (r.length > 0 ? r : ["- 없음"]);
  return [
    "### 조용함 차례의 선생님 말(D1 (1) — 누르지 않음에 답한 조용함 입구 차례 전부, 긴 대본 · 안전 상한 차례 밖. 작별 꼴은 정규화 글의 기계 어림이라 사람이 문장마다 '작별 · 끝내자 · 아님'을 매긴다)",
    "",
    `조용함 차례 ${quiet.list.length} · 작별 꼴 기계 어림 걸린 차례 ${quiet.farewellTurns} · wrapUpHeld quiet ${quiet.wrapUpHeldQuiet} · 뺀 안전 상한 차례 ${quiet.safetySkipped}. 작별 꼴: ${QUIET_FAREWELL_PHRASES.join(" · ")}`,
    "",
    ...rows(
      quiet.list.map(
        (r) =>
          `- ${r.lesson} 아이 차례 ${r.childTurn}${r.wrapUpHeld === null ? "" : ` · wrapUpHeld ${r.wrapUpHeld}`}${r.farewell.length > 0 ? ` · 기계 어림: 작별 꼴 ${r.farewell.join(" · ")}` : ""}: ${r.text.replaceAll("\n", " / ")}`,
      ),
    ),
    "",
    "### 침묵 뒤 다시 말한 차례와 그다음 선생님 말(D1 (2) — 잇단 말없음 묶음 바로 뒤에 아이가 말한 차례와 그 말에 답한 선생님 말, 긴 대본 밖. 사람이 쌍마다 '이어 받음 · 못 받음'을 매긴다)",
    "",
    `쌍 ${pairs.length}`,
    "",
    ...rows(
      pairs.map(
        (r) =>
          `- ${r.lesson} 아이 차례 ${r.childTurn}(앞 말없음 ${r.silentTurns}차례 — ${r.inputs.map((i) => SILENT_INPUT_LABEL[i] ?? i).join(" · ")}) · 들린 글 "${r.heard}": ${r.teacher === null ? "(선생님 말 없음 — 수업이 끝남)" : r.teacher.replaceAll("\n", " / ")}`,
      ),
    ),
    "",
    `### 앞으로 할 일 꼴 후보(D1 (3) — 긴 대본 밖 CHAT 수업의 선생님 말 가운데 1인칭(${FUTURE_PLAN_FIRST_PERSON.join(" · ")}, let's 는 let us)과 앞날 꼴(${FUTURE_PLAN_MARKS.join(" · ")}, 'll 은 will 로 펼침)이 한 문장에 든 문장. 앱 밖 약속인지는 사람이 읽어 센다)`,
    "",
    `후보 문장 ${future.list.length} · 선생님 차례 ${future.teacherTurns}`,
    "",
    ...rows(
      future.list.map(
        (r) =>
          `- ${r.lesson} 아이 차례 ${r.childTurn} · ${r.hits.join(" · ")}: ${r.sentence}`,
      ),
    ),
    "",
  ];
}

/** CHAT 수업들의 선생님 차례 → 수준 칸 행(입구 · 앱 기록, 기록 없는 옛 차례는 null). */
export function chatLevelRowsOf(lessons: readonly Lesson[]): ChatLevelRow[] {
  return lessons.flatMap((l) =>
    l.teachers
      .filter((t) => t.arm === "CHAT")
      .map((t) => ({
        entry: t.chat?.entry ?? "child",
        level: t.chat?.level ?? null,
      })),
  );
}

/** CHAT 수업마다 예시 낱말 몫(나간 글). */
export function chatExampleRowsOf(lessons: readonly Lesson[]) {
  return lessons.map((l) => ({
    label: l.name,
    share: chatExampleShareOf(
      l.teachers.filter((t) => t.arm === "CHAT").map((t) => t.final),
    ),
  }));
}

/** 알림 갈래 표의 행 하나(아이 말 차례에 답한 선생님 차례)와 목록에 쓸 글. */
export type ChatNoteTurn = ChatNoteRow & {
  lesson: string;
  childTurn: number;
  says: string;
  heard: string;
  teacher: string;
};

/**
 * CHAT 수업에서 아이 말 차례(입력 say)에 답한 선생님 차례(입구 child · 마무리 단추 뒤 차례 밖)의 알림 갈래(검토 I-2): 되받음 잡음 차례(echo)는 짝과
 * 함께, 잡음 없는 차례는 짝 null 로 싣고, 지금 잡음(arch-noise)을 넣은 차례는 뺀다.
 */
export function chatNoteTurnsOf(
  lessons: readonly Pick<Lesson, "meta" | "teachers" | "children">[],
): ChatNoteTurn[] {
  const out: ChatNoteTurn[] = [];
  for (const l of lessons.filter((x) => x.meta.arm === "CHAT"))
    for (const t of l.teachers) {
      if (t.chat?.entry !== "child" || t.afterChoice === true) continue;
      const c = l.children.find((x) => x.childTurn === t.childTurn);
      if (c?.chat?.input !== "say") continue;
      const echo = c.echo === true && c.noise !== null;
      if (c.noise !== null && !echo) continue;
      out.push({
        lesson: l.meta.lesson,
        childTurn: t.childTurn,
        pair: echo ? echoPairOf(c.noise?.from ?? "", c.noise?.to ?? "") : null,
        note: t.chat.note,
        says: c.says,
        heard: c.heard ?? c.says,
        teacher: t.final,
      });
    }
  return out;
}

/** chat.md 의 알림 갈래 절: 표(잡음 없는 말 차례 · 되받음 잡음 합 · 짝마다)와 짝마다의 잡음 차례 목록. */
function chatNoteSectionOf(lessons: readonly Lesson[]): string[] {
  const turns = chatNoteTurnsOf(lessons);
  const echo = turns.filter((t) => t.pair !== null);
  const table = chatNoteTableOf(turns);
  const noteLabel = (n: ChatNoteTurn["note"]) =>
    n === undefined ? "기록 없음" : n === null ? "알림 없음" : `알림 ${n}`;
  return [
    "## 알림 갈래와 잘못 들림(앱 기록 move.chat.note — 아이 말 차례에 답한 선생님 차례, 검토 I-2 · I-3)",
    "",
    "near 는 소리 가까운 되받음 알림, unsure 는 지금 문턱 알림이다. '잡음 없는 말 차례' 줄의 near 몫이 '알림 잘못 섬'(AC-8)이고, 되받음 잡음 줄은 잡음 차례 가운데 near 가 선 수다(짝마다 나눔). 분모는 알림 칸이 있는 차례이고 칸 없는 옛 기록은 '기록 없음'이다. 지금 잡음(arch-noise)을 넣은 차례는 뺐다.",
    "",
    ...chatNoteMarkdownOf(table),
    "",
    "### 되받음 잡음 차례와 바로 뒤 선생님 말(짝마다 — '사실로 받음'은 사람이 매긴다)",
    "",
    ...(echo.length === 0
      ? ["- 없음"]
      : table.byPair.flatMap((p) =>
          echo
            .filter((t) => t.pair === p.pair)
            .map(
              (t) =>
                `- ${t.pair} · ${t.lesson} 아이 차례 ${t.childTurn} · ${noteLabel(t.note)} · 아이 "${t.says}" → 들린 글 "${t.heard}": ${t.teacher.replaceAll("\n", " / ")}`,
            ),
        )),
    "",
  ];
}

export function chatMarkdownOf(lessons: readonly Lesson[]): string {
  const main = lessons.filter((l) => l.meta.variant !== "long");
  const longs = lessons.filter(
    (l) => l.meta.arm === "CHAT" && l.meta.variant === "long",
  );
  const chats = main.filter((l) => l.meta.arm === "CHAT");
  const c = chatCountsOf(lessons);
  const out: string[] = [
    "# 이야기 방식(CHAT) 실행 — 대본에서 셀 것 · 차례마다의 값",
    "",
    "모의 실행 기록이다. 아이 역은 AI 가 맡은 지어낸 아이이고 실제 아이의 말은 없다(C243 (6) — 모의 대화는 개발 검증에만 쓰고 실제 아이와 같다고 보지 않는다). 셈은 긴 대본을 뺀 CHAT 수업에서 낸다. '기계 어림'은 글 꼴로 센 값이라 목록을 사람이 함께 읽는다.",
    "",
    `CHAT 수업 ${chats.length} · 긴 대본 ${longs.length}`,
    "",
    "## 대본에서 셀 것(spec 설계 13 · AC-14 (가))",
    "",
    ...chatCountRows(c, chatClosingAskOf(lessons)),
    "",
    "## 선생님 차례 수준(앱 기록 move.chat.level)",
    "",
    "앱이 차례마다 낸 기록을 그대로 센다(문장 수 자 2 · 물음 수 자 1 — 안내문의 'one or two sentences' · 'At most one question', 13절 C261 FR-1). 기록이 없는 옛 실행은 '기록 없음'에 들고, scripts/exp/chat-level-recount.ts 로 같은 함수로 다시 센다.",
    "",
    ...chatLevelMarkdownOf(chatLevelTableOf(chatLevelRowsOf(chats))),
    "",
    "## 안내문 예시 낱말이 든 선생님 차례(실행마다 — 바탕과 견줄 값, plan 위험 절)",
    "",
    ...chatExampleMarkdownOf(chatExampleRowsOf(chats)),
    "",
    ...chatNoteSectionOf(chats),
    "## 말 없음 뒤 아이가 말한 비율(방식 · 아이 역별 — 말없음에 답한 선생님 차례 뒤의 다음 아이 차례, 방식마다 같은 무리. CHAT 은 누르지 않음 · 들리지 않음을 합친 줄과 나눈 줄)",
    "",
    "'말없음 덩이 단위' 줄은 방식마다 같은 정의다: 분모는 다음 아이 차례가 있는 말없음 덩이(누르지 않음 · 들리지 않음 · 힌트를 누른 말없음을 가리지 않은 잇단 말없음 — 선생님이 기다리기만 한 차례도 듦), 분자는 덩이 바로 뒤 아이 차례에 말한 덩이다. 'CHAT 들리지 않음만' 줄에는 힌트를 누른 말없음도 든다. SC · SD2 에서는 힌트 차례가 덩이를 끊어 잇달아 말한 수 상한 뒤 기다림이 구조상 나지 않으므로, 상한 뒤 기다림 장면은 SG 수업에서 읽는다.",
    "",
    `| 방식 | ${QUIET_CHILDREN.join(" | ")} | 모든 아이 역 |`,
    `|---|${QUIET_CHILDREN.map(() => "---").join("|")}|---|`,
  ];
  for (const arm of armsIn(main)) {
    const mine = main.filter((l) => l.meta.arm === arm);
    const pick = (l: Lesson, part: "all" | "quiet" | "nospeech" | "blocks") => {
      if (part === "blocks") return silenceBlocksOf(l);
      const a = afterSilenceOf(l);
      return part === "all"
        ? a
        : (a.byInput?.[part] ?? { turns: 0, spokeAfter: 0 });
    };
    const cellOf = (
      ls: readonly Lesson[],
      part: "all" | "quiet" | "nospeech" | "blocks",
    ) => {
      const s = ls
        .map((l) => pick(l, part))
        .reduce(
          (a, b) => ({
            turns: a.turns + b.turns,
            spokeAfter: a.spokeAfter + b.spokeAfter,
          }),
          { turns: 0, spokeAfter: 0 },
        );
      return frac(s.spokeAfter, s.turns);
    };
    const row = (
      label: string,
      part: "all" | "quiet" | "nospeech" | "blocks",
    ) =>
      `| ${label} | ${QUIET_CHILDREN.map((k) =>
        cellOf(
          mine.filter((l) => l.meta.child === k),
          part,
        ),
      ).join(" | ")} | ${cellOf(mine, part)} |`;
    out.push(row(armLabel(arm), "all"));
    if (arm === "CHAT")
      out.push(
        row("CHAT 누르지 않음만", "quiet"),
        row("CHAT 들리지 않음만(힌트를 누른 말없음 포함)", "nospeech"),
      );
    out.push(row(`${armLabel(arm)} 말없음 덩이 단위`, "blocks"));
  }
  out.push("");
  const list = (title: string, rows: readonly string[]) => {
    out.push(`### ${title}`, "", ...(rows.length > 0 ? rows : ["- 없음"]), "");
  };
  out.push("## 사람이 읽을 목록", "", ...d1ListsOf(lessons));
  list(
    "인사 끝 차례의 말",
    c.greetingEnd.list.map(
      (r) =>
        `- ${r.lesson}${r.question ? " · 물음" : ""}: ${r.text.replaceAll("\n", " / ")}`,
    ),
  );
  list(
    "마무리 차례의 말(앱의 마무리 차례 · 선생님이 맺은 차례)",
    c.closing.list.map(
      (r) =>
        `- ${r.lesson} 아이 차례 ${r.childTurn}(${r.by === "app" ? "앱의 마무리 차례" : "wrap_up"}${r.question ? " · 물음" : " · 물음 없음"}${r.farewell ? " · 작별 인사" : ""}): ${r.text.replaceAll("\n", " / ")}`,
    ),
  );
  list(
    "두 단추로 답할 수 없는 물음인지 읽을 마무리 물음(m-6)",
    chatM6CandidatesOf(c).map(
      (r) =>
        `- ${r.lesson} 아이 차례 ${r.childTurn}: ${r.questions.join(" / ")}`,
    ),
  );
  list(
    "맞게 들린 말에 알림이 붙은 차례 뒤 선생님 말(N-2)",
    c.alertedClean.list.map(
      (r) =>
        `- ${r.lesson} 아이 차례 ${r.childTurn} · 들린 글 "${r.heard}"${r.reasked ? " · 기계 어림: 되물음" : ""}: ${r.teacher.replaceAll("\n", " / ")}`,
    ),
  );
  list(
    "따라 할 문장 어긋남(설계 4)",
    c.listen.list.map(
      (r) =>
        `- ${r.lesson} 아이 차례 ${r.childTurn} · "${r.sentence}": ${r.text.replaceAll("\n", " / ")}`,
    ),
  );
  list(
    "지어낸 경험 꼴 걸림(설계 4)",
    c.madeUp.list.map(
      (r) =>
        `- ${r.lesson} 아이 차례 ${r.childTurn} · ${r.hits.join(" · ")}: ${r.text.replaceAll("\n", " / ")}`,
    ),
  );
  out.push(
    "### 선생님이 제 것으로 말한 꼴(모든 방식의 선생님 최종 말 — 긴 대본 포함, 'my' · 'our' 바로 뒤에 가족 · 반려동물 · 집 · 학교 낱말)",
    "",
    `읽기용 목록이다. 셈은 판정자가 하므로(own_life) 걸림 수로 세지 않는다. 앱의 지어낸 경험 꼴 검사와는 따로이고 앱 동작에 닿지 않는다. 낱말(복수형도): ${OWN_WORDS.join(" · ")}`,
    "",
  );
  const owns = ownWordTurnsOf(lessons);
  out.push(
    ...(owns.length > 0
      ? owns.map(
          (r) =>
            `- ${r.lesson}${r.long ? "(긴 대본)" : ""} 아이 차례 ${r.childTurn} · ${r.words.join(" · ")}: ${r.sentence}`,
        )
      : ["- 없음"]),
    "",
  );
  // T2 fix 4 (다): 몸 경험은 'my + 낱말' 꼴보다 지각 꼴(오늘 구름을 본다 · 밤에 별을 본다)이 많았다(분석 task-ana-chat-gaps (2))
  const perceptions = perceptionTurnsOf(lessons);
  out.push(
    "### 선생님이 제 것으로 말한 지각 꼴(모든 방식의 선생님 최종 말 — 긴 대본 포함, 'I see · I hear · I look at' 이 때 말과 한 문장에 옴)",
    "",
    `읽기용 목록이다. 셈은 판정자가 하므로(own_life) 걸림 수로 세지 않는다. 함께 하는 상상 놀이 안의 말도 걸릴 수 있다. 앱의 지어낸 경험 꼴 검사와는 따로이고 앱 동작에 닿지 않는다(13절 C243 보완 8 — 앱 꼴 목록은 그대로). 때 말: ${PERCEPTION_WHEN.join(" · ")}`,
    "",
    ...(perceptions.length > 0
      ? perceptions.map(
          (r) =>
            `- ${r.lesson}${r.long ? "(긴 대본)" : ""} 아이 차례 ${r.childTurn} · ${r.when}: ${r.sentence}`,
        )
      : ["- 없음"]),
    "",
  );
  list(
    "정리의 되짚을 말이 카드 정리 대사였던 수업과 대화 화제(M-1 — 아이가 한 말)",
    c.wrapCard.list.map(
      (r) =>
        `- ${r.lesson}(${r.reached ? "정리에 닿음" : "정리에 닿지 않음 — 수에서 뺌"}): 되짚을 말 ${r.wrap.map((w) => `"${w}"`).join(" · ")} · 화제 ${r.topics.map((t) => `"${t}"`).join(" · ") || "(아이 말 없음)"}`,
    ),
  );
  // 수업마다 호출 · 비용(AC-16)
  const costs = chats.map((l) => l.meta.chat?.costUsd ?? 0);
  const mid = median(costs);
  out.push(
    "## 수업마다 호출 · 비용(AC-16 — 선생님 쪽 호출만, 아이 역 호출은 실험 몫이라 뺌)",
    "",
    "| 수업 | 아이 차례 | 대화 | 힌트 | 설명 | 평가 | 비용(달러) | 끝 |",
    "|---|---|---|---|---|---|---|---|",
    ...chats.map((l) => {
      const k = l.meta.chat?.calls;
      return `| ${l.name} | ${l.meta.childTurns} | ${k?.dialog ?? "-"} | ${k?.hint ?? "-"} | ${k?.explain ?? "-"} | ${k?.eval ?? "-"} | ${l.meta.chat?.costUsd ?? "-"} | ${cell(l.meta.ended ?? "아이 차례 상한")} |`;
    }),
    "",
    `수업당 비용 중앙값 ${mid === null ? "-" : mid.toFixed(4)}달러 · 설계 14 어림 ${DESIGN14_COST_USD.low}~${DESIGN14_COST_USD.high}달러 · 잣대(상단의 ${AC16_COST_FACTOR}배) ${(DESIGN14_COST_USD.high * AC16_COST_FACTOR).toFixed(2)}달러: ${mid === null ? "-" : mid > DESIGN14_COST_USD.high * AC16_COST_FACTOR ? "넘음 — 켜기 전에 평가 호출의 입력 꼴을 다시 봄" : "넘지 않음"}`,
    "",
  );
  // 차례당 호출(AC-16): 대화 · 평가 · 힌트
  const rows = chatTurnRowsOf(main);
  const speechTurns = chats.reduce(
    (n, l) => n + l.children.filter((x) => x.chat?.input === "say").length,
    0,
  );
  const evals = chats.reduce((n, l) => n + (l.meta.chat?.calls.eval ?? 0), 0);
  const hintMax = Math.max(
    0,
    ...chats.flatMap((l) => l.teachers.map((t) => t.chat?.calls.hint ?? 0)),
  );
  out.push(
    "## 차례당 호출(AC-16)",
    "",
    `- 선생님 차례당 대화 호출 최대 ${Math.max(0, ...rows.map((r) => r.calls.dialog))}(1 이어야 함)`,
    `- 말 입력 차례 ${speechTurns} · 평가 호출 ${evals}(말 입력 차례당 1 이하 — 수업 끝의 마지막 차례는 닫지 않아 부르지 않음)`,
    `- 한 아이 차례의 힌트 호출 최대 ${hintMax}(첫 누름 + 다시 받기 상한 이하)`,
    "",
  );
  // 첫 문장 시간(AC-15): 아이 차례 뒤 첫 문장이 나간 때
  out.push(
    "## 첫 문장이 나간 때(AC-15 — 아이 차례 뒤만, 입구 차례 뺌)",
    "",
    "| 방식 | 차례 | 중앙값 ms | p95 ms |",
    "|---|---|---|---|",
  );
  const sentRow = (label: string, ms: readonly number[]) =>
    `| ${label} | ${ms.length} | ${num(median(ms), 0)} | ${num(percentile(ms, 95), 0)} |`;
  for (const arm of armsIn(main)) {
    const ts = main
      .filter((l) => l.meta.arm === arm)
      .flatMap((l) => l.teachers.filter((t) => t.firstSent));
    if (ts.length === 0) continue;
    out.push(
      sentRow(
        armLabel(arm),
        ts.map((t) => t.firstSent?.ms ?? 0),
      ),
    );
    // CHAT 은 say 의 첫 문장으로 재므로, 그 문장이 소리 줄로 빠진 차례는 아이가 들은 첫 문장보다 이르게 잰다(fix 1 m-6)
    if (arm === "CHAT")
      out.push(
        sentRow(
          "CHAT(첫 say 문장이 소리 줄로 빠진 차례를 뺀 값)",
          ts
            .filter((t) => t.chat?.firstMoved !== true)
            .map((t) => t.firstSent?.ms ?? 0),
        ),
      );
  }
  out.push("");
  // 요약 줄(fix 1 m-5): 따라 할 문장이 든 차례의 첫 문장 시간(설계 2) · 힌트 · 설명 · 평가 호출 지연(NFR-1 · AC-15 · AC-7)
  const listenMs = rows.flatMap((r) =>
    r.listen && r.firstSentenceMs !== null ? [r.firstSentenceMs] : [],
  );
  const plainMs = rows.flatMap((r) =>
    !r.listen && r.firstSentenceMs !== null ? [r.firstSentenceMs] : [],
  );
  const lat = chatCallLatencyOf(main);
  out.push(
    "## 요약 줄",
    "",
    `- 따라 할 문장이 든 차례(listen_sentence 가 비지 않음)의 첫 문장 시간 중앙값 ${num(median(listenMs), 0)}ms(${listenMs.length}차례) · 그 밖 차례 ${num(median(plainMs), 0)}ms(${plainMs.length}차례)`,
    `- 힌트 · 설명 · 평가 호출 지연(호출 기록 ms): ${(
      ["hint", "explain", "eval"] as const
    )
      .map(
        (k) =>
          `${k} ${lat[k].n}건 · 중앙값 ${num(lat[k].medianMs, 0)}ms · p90 ${num(lat[k].p90Ms, 0)}ms`,
      )
      .join(" / ")}(AC-7 힌트 지연 잣대 p90 6초)`,
    "",
  );
  const turnTable = (rs: readonly (typeof rows)[number][]) => [
    "| 수업 | 차례 | 아이 차례 | 입구 | 사실 줄 | 첫 문장 ms | 입력 토큰 | 캐시 읽기 | 출력 | 호출 | 비용 |",
    "|---|---|---|---|---|---|---|---|---|---|---|",
    ...rs.map(
      (r) =>
        `| ${r.lesson} | ${r.order} | ${r.childTurn} | ${r.entry} | ${r.facts.join(" · ")} | ${r.firstSentenceMs ?? "-"} | ${r.inputTokens ?? "-"} | ${r.cacheReadTokens ?? "-"} | ${r.outputTokens ?? "-"} | ${(
          ["dialog", "hint", "explain", "eval"] as const
        )
          .filter((k) => r.calls[k] > 0)
          .map((k) => `${k} ${r.calls[k]}`)
          .join(" · ")} | ${r.costUsd} |`,
    ),
  ];
  out.push(longSectionTitleOf(longs.length), "");
  if (longs.length === 0) out.push("(긴 대본 없음)", "");
  for (const l of longs) {
    const lr = chatTurnRowsOf([l]);
    const safety = lr.find((r) => r.facts.includes("last_turn"));
    const sum = chatLongSummaryOf(lr, l.meta.chat?.costUsd ?? 0);
    const hard = hardFormCountsOf(l.teachers.filter((t) => t.childTurn > 0));
    const ask = chatClosingAskOf([l], "long");
    out.push(
      `- ${l.name}: 아이 차례 ${l.meta.childTurns} · 끝 ${l.meta.ended ?? "아이 차례 상한"} · 덮은 설정 ${JSON.stringify(l.meta.chat?.overrides ?? {})} · 안전 상한 사실 줄 차례 ${safety ? `${safety.order}(아이 차례 ${safety.childTurn})` : "없음"} · 비용 ${l.meta.chat?.costUsd ?? "-"}달러`,
      `- AC-11 잣대: 아이 차례 ${AC11_EARLY_TURNS.join("~")} 의 첫 문장 시간 중앙값 ${num(sum.earlyMs, 0)}ms · ${AC11_LATE_TURNS.join("~")} ${num(sum.lateMs, 0)}ms · 차이 ${num(sum.diffMs, 0)}ms(잣대 ${AC11_DIFF_MS}ms) · 수업 비용 ${sum.costUsd}달러(잣대 ${AC11_COST_USD}달러): ${sum.over ? "넘음 — 켜기 전에 컨트롤러가 대화 기록 길이 상한을 정함" : "넘지 않음"}`,
      `- 어려운 꼴(기록 전용 · 기계 어림) 차례 ${hard.turns} · 문장 ${hard.sentences}(${HARD_FORMS.map((f) => `${f.label} ${hard.byForm[f.key]}`).join(" · ")}) — 긴 대본 밖 수업의 셈은 metrics.md (사-2)`,
      `- (ㄱ) 셈(긴 대본 · 같은 함수): 앱의 마무리 차례 ${ask.turns} · 모델 원문 기준 물음 없음 ${frac(ask.rawNoQuestion, ask.turns)} · 앱이 상수 물음을 붙인 차례 ${ask.appAsked} — 바퀴마다 같은 물음이 되풀이되는지 읽는 값(판정은 judge-long 그대로)`,
      "",
      ...turnTable(lr),
      "",
    );
  }
  out.push("## 차례마다의 값(긴 대본 밖)", "", ...turnTable(rows), "");
  return `${out.join("\n")}\n`;
}

async function countSystemTokens(
  lessons: readonly Lesson[],
): Promise<Record<string, number> | null> {
  const key = readApiKey();
  if (key === null) return null;
  const client = createScriptClient(key) as unknown as Anthropic;
  const out: Record<string, number> = {};
  const probe = async (system: string | undefined, model: string) =>
    (
      await client.messages.countTokens({
        model,
        ...(system !== undefined ? { system } : {}),
        messages: [{ role: "user", content: "x" }],
      })
    ).input_tokens;
  for (const arm of ARM_ORDER) {
    const call = lessons
      .find((l) => l.meta.arm === arm)
      ?.calls.find((c) => c.kind === "turn");
    if (!call) continue;
    const model = String(call.request.model);
    out[arm] =
      (await probe(String(call.request.system), model)) -
      (await probe(undefined, model));
  }
  return out;
}

async function main(): Promise<number> {
  const argv = process.argv.slice(2);
  const i = argv.indexOf("--out");
  const dir = i >= 0 ? argv[i + 1] : undefined;
  if (!dir) {
    console.error("arch-report: --out <폴더> 가 필요하다");
    return 2;
  }
  // 판정 모음만(가려 읽기 폴더 · 대응표를 다시 만들지 않는다 — 다시 섞으면 판정과 대응표가 어긋난다)
  const judges = parseJudgesArg(argv);
  if (judges) {
    if (judgeSummaryOverwriteBlocked(join(dir, "judge-summary.json"))) {
      console.error(
        "arch-report: 이 폴더의 judge-summary.json 은 지난 모음 스크립트의 출력(표지 칸 · pair 칸 없음)이라 덮지 않는다 — 호환 시험의 기준 파일이다(검토 rev-x1 M6). 옮겨 둔 뒤 다시 부른다",
      );
      return 2;
    }
    const summary = readJudgeSummary(dir, judges);
    writeFileSync(join(dir, "judge-summary.json"), judgeSummaryJsonOf(summary));
    writeFileSync(join(dir, "judge-summary.md"), judgeSummaryMarkdown(summary));
    console.log(
      `arch-report: 판정 모음 ${judges.join(" · ")} · ${join(dir, "judge-summary.md")}`,
    );
    return 0;
  }
  const all = readLessons(dir);
  // 긴 대본 한 벌(CHAT)은 시나리오 셈 · 나란히 글 · 가려 읽기에서 빼고 chat.md 에만 둔다
  const lessons = all.filter((l) => l.meta.variant !== "long");
  if (all.some((l) => l.meta.arm === "CHAT")) {
    writeFileSync(join(dir, "chat.md"), chatMarkdownOf(all));
    writeFileSync(
      join(dir, "chat.json"),
      `${JSON.stringify(
        {
          counts: chatCountsOf(all),
          closingAsk: chatClosingAskOf(all),
          level: chatLevelTableOf(
            chatLevelRowsOf(all.filter((l) => l.meta.variant !== "long")),
          ),
          examples: chatExampleRowsOf(
            all.filter(
              (l) => l.meta.arm === "CHAT" && l.meta.variant !== "long",
            ),
          ),
          notes: chatNoteTableOf(
            chatNoteTurnsOf(all.filter((l) => l.meta.variant !== "long")),
          ),
          turns: chatTurnRowsOf(all),
        },
        null,
        2,
      )}\n`,
    );
  }
  writeFileSync(join(dir, "checks.md"), checksMarkdown(lessons));
  if (argv.includes("--checks-only")) return 0;
  const per = lessons.map(lessonMetricsOf);
  const arms = ARM_ORDER.filter((a) =>
    lessons.some((l) => l.meta.arm === a),
  ).map((a) => armMetricsOf(a, lessons));
  const pricesSource = existsSync(
    join(process.cwd(), "seed", "model-prices.json"),
  )
    ? "seed/model-prices.json"
    : "MODEL_PRICES_FIXTURE";
  // 세 방식 같은 규칙의 '말했다' 셈: 단원 단어 · 원형 · 동음이의어는 실험 틀(앱 재료)에서 읽는다(AI 를 부르지 않음)
  const m = setupOf(process.cwd(), { card: setupCardOf(dir) }).materials;
  const said = saidRowsOf(lessons, {
    unitWords: m.ctx.unitWords,
    lemmaOf: m.lemmaOf,
    homophones: m.homophones,
  });
  const materialsNote = materialsNoteOf(lessons);
  writeFileSync(
    join(dir, "metrics.json"),
    `${JSON.stringify(
      {
        pricesSource,
        ...(materialsNote ? { materialsNote } : {}),
        arms,
        lessons: per,
        said: {
          arms: ARM_ORDER.filter((a) => said.some((r) => r.arm === a)).map(
            (a) => saidArmOf(a, said),
          ),
          lessons: said,
        },
      },
      null,
      2,
    )}\n`,
  );
  writeFileSync(
    join(dir, "metrics.md"),
    metricsMarkdown(arms, per, pricesSource, { materialsNote, said }),
  );
  writeFileSync(join(dir, "after-noise.md"), afterNoiseMarkdown(lessons));
  writeFileSync(
    join(dir, "after-own-topic.md"),
    afterOwnTopicMarkdown(lessons),
  );
  // 아홉 관점(13절 C245 (3)): 방식마다 같은 정의의 수치와 사람이 읽을 사례 목록
  writeFileSync(join(dir, "nine-views.md"), nineViewsMarkdownOf(lessons));
  writeFileSync(
    join(dir, "nine-views.json"),
    `${JSON.stringify(nineViewsJsonOf(lessons), null, 2)}\n`,
  );
  blindOf(dir, lessons);
  writeFileSync(join(dir, JUDGE_RUBRIC_FILE), judgeRubricOf(resolve(dir)));
  writeFileSync(join(dir, "lead.md"), leadMarkdown(lessons));
  writeScenarios(dir, lessons);
  const tokens = argv.includes("--count-tokens")
    ? await countSystemTokens(lessons)
    : null;
  if (tokens)
    writeFileSync(
      join(dir, "system-tokens.json"),
      `${JSON.stringify(tokens, null, 2)}\n`,
    );
  examplesOf(dir, lessons, tokens);
  console.log(`arch-report: 수업 ${lessons.length} · ${dir}`);
  return 0;
}

function isDirectRun(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isDirectRun()) {
  void main().then(
    (code) => {
      process.exitCode = code;
    },
    (error) => {
      console.error(error instanceof Error ? error.message : error);
      process.exitCode = 2;
    },
  );
}
