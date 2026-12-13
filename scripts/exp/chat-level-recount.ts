// 회화 선생님 말 수준과 잘못 들린 말(13절 C261) 묶음 B — 대본 실행의 이야기 방식 선생님 차례 수준을 앱 기록 하나로 세기(spec FR-1 · AC-1).
// 차례 기록에 앱이 낸 수준(chat.level — move.chat.level)이 있으면 그대로 읽고, 그 칸이 생기기 전 옛 실행은 앱과 같은 순수 함수(chat-reply chatReplyOf 의
// 수준 기록 — 같은 입력: 응답 say · CHAT_SENTENCE_MAX · CHAT_QUESTION_MAX · 범위)로 다시 센다. AI 호출 · DB 접근 없음(호출 0).
// 사용(워크트리 뿌리에서): pnpm exec tsx scripts/exp/chat-level-recount.ts <결과 폴더>… [--json <파일>]
// 결과 폴더는 arch-compare 의 --out(runs/*.jsonl · setup.json). 재료 카드 · 자리는 그 폴더 setup.json 의 card · args.where 로 읽는다(없으면 replay).
// 출력: 폴더마다 수준 칸(선생님 차례 전체 · 입구별), 기록 출처(앱 · 다시 셈), 지난 셈과의 차이(나간 글 final 의 문장 수 2 넘음 — spec 표의 값), 예시 낱말
// 몫(실행마다). 선생님 말 글은 내지 않는다(수만).
// 한계(검토 M-4): 다시 세는 글은 차례 기록의 rawSay(modelFirstSpoken — 모델이 처음 쓴 say, 문장 문을 지나기 전. 없으면 나간 글 final)다. 앱은 문장 문을 지난 say(안전 대사로
// 바뀐 문장 포함, chat-reply ChatReplyInput.output)에 수준 검사를 건다. 문장 문이 문장을 바꾼 차례는 앱 기록과 다를 수 있다(옛 실행의 대본 기록에는 문장
// 문 뒤 say 가 따로 없다). 기록이 있는 새 실행은 앱 기록을 그대로 읽으므로 이 한계가 없다.
import {
  existsSync,
  readdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { ChatReplyCheck } from "../../src/core/conversation/chat-reply";
import { chatReplyOf } from "../../src/core/conversation/chat-reply";
import { tokenize } from "../../src/core/seed/text";
import {
  type CardWhere,
  type ChildTurnLog,
  chatCheckOf,
  type LessonLog,
  type SetupCard,
  setupOf,
  type TeacherTurnLog,
} from "./arch-compare";
import {
  type ChatExampleShare,
  type ChatLevelRow,
  type ChatLevelTable,
  chatExampleMarkdownOf,
  chatExampleShareOf,
  chatLevelMarkdownOf,
  chatLevelTableOf,
} from "./chat-level";

/** 이름 자리(모델이 본 가린 이름). 지난 셈(arch-compare levelFitFor)처럼 빼고 센다. */
const NAME_SLOT = "{NAME}";

/**
 * 선생님 말 하나의 수준 기록(앱 chatReplyOf 의 record.level — levelRecordOf 를 그대로 부른다). 수준 기록은 say 와 check 만 보므로 나머지 입력은 빈
 * 값으로 둔다(따라 할 문장 없음 · 막힘 아님 · 마무리 아님).
 */
export function chatLevelRecountOf(
  say: string,
  check: ChatReplyCheck,
): Record<string, number> {
  return chatReplyOf({
    level: 3,
    output: {
      say: say.replaceAll(NAME_SLOT, ""),
      say_ko: "",
      listen_sentence: "",
      wrap_up: false,
    },
    appStuck: false,
    closingSlot: false,
    wrapUpHeldAt: null,
    check,
  }).record.level;
}

export type ChatLevelSourceRow = ChatLevelRow & {
  source: "app" | "recount";
  /** 셈에 쓴 글(앱 기록이면 나간 글 final, 다시 셈이면 응답 say — 예시 낱말 셈의 재료, 출력하지 않는다). */
  text: string;
};

type LessonPart = {
  meta: Pick<LessonLog, "chat">;
  teachers: readonly TeacherTurnLog[];
  children: readonly ChildTurnLog[];
};

const wordsOf = (text: string) =>
  tokenize(text)
    .filter((t) => t.kind === "word")
    .map((t) => t.text.toLowerCase());

/**
 * 수업 하나의 CHAT 선생님 차례마다 수준 값: 앱 기록이 있으면 그대로(app), 없으면 응답 say(없으면 나간 글)를 같은 함수로 다시 센다(recount). 다시 셀 때의
 * 범위는 대본 도구와 같게 그 차례까지 아이가 말한 낱말과 짧은 준비 낱말(다시 묻는 낱말)이다.
 */
export function chatLevelRowsOf(
  lesson: LessonPart,
  checkOf: (
    childWords: readonly string[],
    reaskWords: readonly string[],
  ) => ChatReplyCheck,
): ChatLevelSourceRow[] {
  const reask = lesson.meta.chat?.prepWords ?? [];
  return lesson.teachers
    .filter((t) => t.arm === "CHAT")
    .map((t) => {
      const entry = t.chat?.entry ?? "child";
      if (t.chat?.level)
        return {
          entry,
          level: { ...t.chat.level },
          source: "app" as const,
          text: t.final,
        };
      const say = t.modelFirstSpoken ?? t.final;
      const childWords = [
        ...new Set(
          lesson.children
            .filter((c) => c.childTurn <= t.childTurn && c.heard !== null)
            .flatMap((c) => wordsOf(c.heard ?? "")),
        ),
      ];
      return {
        entry,
        level: chatLevelRecountOf(say, checkOf(childWords, reask)),
        source: "recount" as const,
        text: say,
      };
    });
}

// ── 결과 폴더 읽기 ───────────────────────────────────────────────

type RunLesson = LessonPart & { name: string };

function readRunLessons(dir: string): RunLesson[] {
  const runs = join(dir, "runs");
  return readdirSync(runs)
    .filter((f) => f.endsWith(".jsonl"))
    .sort()
    .flatMap((f) => {
      const lines = readFileSync(join(runs, f), "utf8")
        .split("\n")
        .filter((l) => l.trim() !== "")
        .map((l) => JSON.parse(l) as { type?: string });
      const meta = lines.find((l) => l.type === "lesson") as
        | (LessonLog & { variant?: string })
        | undefined;
      if (meta?.arm !== "CHAT" || meta.variant === "long") return [];
      return [
        {
          name: meta.lesson,
          meta,
          teachers: lines.filter(
            (l) => l.type === "teacher_turn",
          ) as TeacherTurnLog[],
          children: lines.filter(
            (l) => l.type === "child_turn",
          ) as ChildTurnLog[],
        },
      ];
    });
}

type SetupJson = {
  card?: unknown;
  args?: { where?: unknown };
};

function setupFor(dir: string, root: string) {
  const path = join(dir, "setup.json");
  const json: SetupJson = existsSync(path)
    ? (JSON.parse(readFileSync(path, "utf8")) as SetupJson)
    : {};
  const card: SetupCard = json.card === "lesson1" ? "lesson1" : "replay";
  const where = json.args?.where as CardWhere | undefined;
  return setupOf(
    root,
    card === "lesson1" && where ? { card, where } : { card },
  );
}

export type RecountResult = {
  dir: string;
  lessons: number;
  sources: { app: number; recount: number };
  table: ChatLevelTable;
  /** 지난 셈(나간 글 final 의 영어 문장 수 > 2 — spec 표의 103/125 꼴)과 이 셈의 문장 수 넘음이 다른 차례 수. */
  finalOver2: number;
  differs: number;
  examples: { label: string; share: ChatExampleShare }[];
};

/** 결과 폴더 하나 다시 세기(호출 0). */
export function recountDir(dir: string, root: string): RecountResult {
  const setup = setupFor(dir, root);
  const lessons = readRunLessons(dir);
  const sources = { app: 0, recount: 0 };
  const rows: ChatLevelSourceRow[] = [];
  let finalOver2 = 0;
  let differs = 0;
  const examples: RecountResult["examples"] = [];
  for (const lesson of lessons) {
    const mine = chatLevelRowsOf(lesson, (childWords, reaskWords) =>
      chatCheckOf(setup, { childWords, reaskWords }),
    );
    const chats = lesson.teachers.filter((t) => t.arm === "CHAT");
    mine.forEach((r, i) => {
      sources[r.source] += 1;
      const before = (chats[i]?.levelFit.sentences ?? 0) > 2;
      if (before) finalOver2 += 1;
      if (before !== (r.level?.overSentenceMax ?? 0) > 0) differs += 1;
    });
    rows.push(...mine);
    examples.push({
      label: lesson.name,
      share: chatExampleShareOf(chats.map((t) => t.final)),
    });
  }
  return {
    dir,
    lessons: lessons.length,
    sources,
    table: chatLevelTableOf(rows),
    finalOver2,
    differs,
    examples,
  };
}

export function recountMarkdownOf(r: RecountResult): string[] {
  return [
    `## ${r.dir}`,
    "",
    `CHAT 수업 ${r.lessons} · 선생님 차례 ${r.table.all.turns}(앱 기록 ${r.sources.app} · 다시 셈 ${r.sources.recount})`,
    "",
    ...chatLevelMarkdownOf(r.table),
    "",
    `지난 셈(나간 글의 영어 문장 수 2 넘음, levelFit.sentences): ${r.finalOver2}/${r.table.all.turns} · 이 셈과 다른 차례 ${r.differs}`,
    "",
    ...chatExampleMarkdownOf(r.examples),
    "",
  ];
}

export function parseRecountArgs(
  argv: readonly string[],
):
  | { ok: true; dirs: string[]; json: string | null }
  | { ok: false; error: string } {
  const dirs: string[] = [];
  let json: string | null = null;
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i] as string;
    if (a === "--json") {
      const v = argv[i + 1];
      if (v === undefined || v.startsWith("--"))
        return { ok: false, error: "--json 뒤에 파일이 없다" };
      json = v;
      i += 1;
      continue;
    }
    if (a.startsWith("--")) return { ok: false, error: `모르는 인자: ${a}` };
    dirs.push(a);
  }
  if (dirs.length === 0)
    return { ok: false, error: "결과 폴더를 하나 이상 준다" };
  return { ok: true, dirs, json };
}

function main(): number {
  const parsed = parseRecountArgs(process.argv.slice(2));
  if (!parsed.ok) {
    console.error(`chat-level-recount: ${parsed.error}`);
    return 2;
  }
  const root = process.cwd();
  const results = parsed.dirs.map((d) => recountDir(resolve(d), root));
  for (const r of results) console.log(recountMarkdownOf(r).join("\n"));
  if (parsed.json !== null)
    writeFileSync(
      resolve(parsed.json),
      `${JSON.stringify(results, null, 2)}\n`,
    );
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

if (isDirectRun()) process.exitCode = main();
