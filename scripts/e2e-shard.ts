// CI 의 화면 시험(e2e)을 여러 대에 고르게 나눈다: node --import tsx scripts/e2e-shard.ts <몇째> <몇 대> → 그 대가 돌 시험 파일들.
// Playwright 의 --shard 는 건수로만 나눠 오래 걸리는 회화 시험이 한 대에 몰렸다(2026-12-29, 가장 이른 대 4분 · 가장 늦은 대 11분 넘게).
// tests/e2e 의 *.spec.ts 를 모두 읽어 나누므로 새 파일도 빠지지 않는다. 표에 없는 파일은 DEFAULT_SECONDS 로 어림한다.
import { readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const E2E_DIR = "tests/e2e";
/** 표에 없는 파일의 어림(초). */
export const DEFAULT_SECONDS = 60;
/** 파일마다 걸리는 시간의 어림(초). 순서를 정하는 데만 쓰므로 정확하지 않아도 된다. CI 기록(list 보고)의 값으로 고친다. */
const SECONDS: Readonly<Record<string, number>> = {
  "access-form.spec.ts": 42,
  "app-trouble.spec.ts": 21,
  "first-run.spec.ts": 91,
  "font-size.spec.ts": 14,
  "home.spec.ts": 70,
  "lesson-list.spec.ts": 70,
  "mic-probe.spec.ts": 21,
  "parent-ai.spec.ts": 28,
  "parent-alerts.spec.ts": 70,
  "parent-door.spec.ts": 42,
  "parent-level.spec.ts": 21,
  "parent-records.spec.ts": 21,
  "parent-tabs.spec.ts": 14,
  "parent-talk.spec.ts": 28,
  "placement.spec.ts": 56,
  "reading.spec.ts": 7,
  "required-recovery.spec.ts": 112,
  "required-utterance.spec.ts": 42,
  "resume.spec.ts": 21,
  "screen-family.spec.ts": 42,
  "seed-viewer-absent.spec.ts": 7,
  "session.spec.ts": 14,
  "smoke.spec.ts": 21,
  "speaking.spec.ts": 70,
  "speech-feedback.spec.ts": 70,
  "speech-probe.spec.ts": 125,
  "talk-chat.spec.ts": 252,
  "talk-discard.spec.ts": 396,
  "talk-ko-ask-discard.spec.ts": 54,
  "talk-ko-ask-resume.spec.ts": 54,
  "talk-ko-ask.spec.ts": 270,
  "talk-lead.spec.ts": 36,
  "talk-lesson.spec.ts": 414,
  "talk-log-follow.spec.ts": 18,
  "talk-tts-ios.spec.ts": 450,
  "talk-tts.spec.ts": 126,
  "teach-result.spec.ts": 28,
  "teach.spec.ts": 49,
  "teacher-choice.spec.ts": 84,
  "teacher-window.spec.ts": 252,
  "timeout.spec.ts": 21,
  "tutor-ko.spec.ts": 42,
  "tutor-leave.spec.ts": 65,
  "tutor-list.spec.ts": 10,
  "tutor-walk-fact.spec.ts": 85,
  "tutor-walk-story.spec.ts": 122,
  "tutor-ways.spec.ts": 110,
  "writing.spec.ts": 63,
};

/** 오래 걸리는 파일부터 지금 가장 덜 찬 묶음에 넣는다. 같은 입력이면 늘 같은 나눔이다. */
export function shardFiles(
  files: readonly string[],
  count: number,
): string[][] {
  const groups = Array.from({ length: count }, () => ({
    sum: 0,
    files: [] as string[],
  }));
  const secondsOf = (file: string) => SECONDS[file] ?? DEFAULT_SECONDS;
  const sorted = [...files].sort(
    (a, b) => secondsOf(b) - secondsOf(a) || (a < b ? -1 : 1),
  );
  for (const file of sorted) {
    const least = groups.reduce((a, b) => (b.sum < a.sum ? b : a));
    least.sum += secondsOf(file);
    least.files.push(file);
  }
  return groups.map((g) => g.files);
}

export function specFiles(root: string): string[] {
  return readdirSync(path.join(root, E2E_DIR))
    .filter((name) => name.endsWith(".spec.ts"))
    .sort();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [nth, count] = process.argv.slice(2).map(Number);
  const files = shardFiles(specFiles(process.cwd()), count ?? 0)[
    (nth ?? 0) - 1
  ];
  if (!files || files.length === 0) {
    console.error("쓰임: e2e-shard.ts <몇째 1~> <몇 대>. 빈 묶음이면 멈춘다");
    process.exit(2);
  }
  console.log(files.map((f) => `${E2E_DIR}/${f}`).join(" "));
}
