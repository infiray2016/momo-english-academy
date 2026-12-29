// CI 의 화면 시험(e2e)을 여러 대에 고르게 나눈다: node --import tsx scripts/e2e-shard.ts <몇째> <몇 대> → 그 대의 playwright 인자.
// Playwright 의 --shard 만 쓰면 건수로만 나눠 오래 걸리는 회화 시험이 한 대에 몰린다(2026-12-29, 가장 이른 대 4분 · 가장 늦은 대 11분 넘게).
// 아주 긴 파일(PARTS)은 시험 단위로 여러 대에 나누고(--fully-parallel 은 나누는 단위만 바꾼다. 한 대 안에서는 workers 1 그대로 하나씩 돈다),
// 나머지 파일은 걸리는 시간으로 고르게 담는다. tests/e2e 의 *.spec.ts 를 모두 읽으므로 새 파일도 빠지지 않는다.
import { readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const E2E_DIR = "tests/e2e";
/** 표에 없는 파일의 어림(초). */
export const DEFAULT_SECONDS = 60;
/** 혼자서도 한 대보다 긴 파일과 나눌 대수. */
export const PARTS: Readonly<Record<string, number>> = {
  "talk-discard.spec.ts": 2,
  "talk-lesson.spec.ts": 3,
  "talk-tts-ios.spec.ts": 2,
};
/** 파일마다 걸린 시간(초, 2026-12-29 CI 의 list 기록에서 잼). 순서를 정하는 데만 쓰므로 정확하지 않아도 된다. */
const SECONDS: Readonly<Record<string, number>> = {
  "access-form.spec.ts": 8,
  "app-trouble.spec.ts": 5,
  "first-run.spec.ts": 48,
  "font-size.spec.ts": 16,
  "home.spec.ts": 31,
  "lesson-list.spec.ts": 17,
  "mic-probe.spec.ts": 73,
  "parent-ai.spec.ts": 5,
  "parent-alerts.spec.ts": 20,
  "parent-door.spec.ts": 44,
  "parent-level.spec.ts": 7,
  "parent-records.spec.ts": 5,
  "parent-tabs.spec.ts": 2,
  "parent-talk.spec.ts": 8,
  "placement.spec.ts": 60,
  "reading.spec.ts": 15,
  "required-recovery.spec.ts": 89,
  "required-utterance.spec.ts": 86,
  "resume.spec.ts": 10,
  "screen-family.spec.ts": 15,
  "seed-viewer-absent.spec.ts": 1,
  "session.spec.ts": 9,
  "smoke.spec.ts": 6,
  "speaking.spec.ts": 227,
  "speech-feedback.spec.ts": 102,
  "speech-probe.spec.ts": 27,
  "talk-chat.spec.ts": 296,
  "talk-ko-ask-discard.spec.ts": 101,
  "talk-ko-ask-resume.spec.ts": 60,
  "talk-ko-ask.spec.ts": 271,
  "talk-lead.spec.ts": 121,
  "talk-log-follow.spec.ts": 21,
  "talk-tts.spec.ts": 54,
  "teach-result.spec.ts": 35,
  "teach.spec.ts": 200,
  "teacher-choice.spec.ts": 24,
  "teacher-window.spec.ts": 145,
  "timeout.spec.ts": 34,
  "tutor-ko.spec.ts": 42,
  "tutor-leave.spec.ts": 65,
  "tutor-list.spec.ts": 10,
  "tutor-walk-fact.spec.ts": 85,
  "tutor-walk-story.spec.ts": 122,
  "tutor-ways.spec.ts": 110,
  "writing.spec.ts": 73,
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

/** 대마다의 playwright 인자. 긴 파일의 몫이 앞이고 나머지 대가 다른 파일을 나눠 갖는다. */
export function shardArgs(files: readonly string[], count: number): string[][] {
  const split = files.filter((file) => file in PARTS);
  const alone = split.flatMap((file) =>
    Array.from({ length: PARTS[file] ?? 1 }, (_, i) => [
      "--fully-parallel",
      `--shard=${i + 1}/${PARTS[file]}`,
      `${E2E_DIR}/${file}`,
    ]),
  );
  const rest = shardFiles(
    files.filter((file) => !(file in PARTS)),
    count - alone.length,
  );
  return [
    ...alone,
    ...rest.map((group) => group.map((file) => `${E2E_DIR}/${file}`)),
  ];
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [nth, count] = process.argv.slice(2).map(Number);
  const args = shardArgs(specFiles(process.cwd()), count ?? 0)[(nth ?? 0) - 1];
  if (!args || args.length === 0) {
    console.error("쓰임: e2e-shard.ts <몇째 1~> <몇 대>. 빈 묶음이면 멈춘다");
    process.exit(2);
  }
  console.log(args.join(" "));
}
