// 아이가 선생님의 말과 글을 소리로 어디까지 들었는가(LiveAct.heard · readAll)와 그것을 선생님에게 알리는 글.
import type { LiveStep } from "./chain";
import type { LiveAct, LiveSay, LiveView } from "./contract";
import type { Desk1 } from "./desk";
import { isNewPaper, readTextOf, SKIP_NAME_KO } from "./input";
import { packNow } from "./pack";
import { isMainStory } from "./spots";
import type { Story } from "./stage-schema";
import { lineCountAfter } from "./steps";

/** 지난 선생님의 말이 몇 줄(lines)이었고, 아이가 누를 때까지 소리로 어디까지 났는가. 화면이 알리지 않은 입력이면 null. */
function heardKo(
  { heard }: Pick<LiveAct, "heard">,
  lines: number,
): string | null {
  if (!heard) return null;
  const { parts, played, soundMs, state } = heard;
  const about = soundMs === null ? "" : `약 ${toSeconds(soundMs)}초`;
  const long = about && `소리로 ${about}`;
  const cut =
    played === 0
      ? "소리는 첫 토막이 나다가 끊겼다"
      : `소리는 ${parts}토막 가운데 ${played}토막까지만 나고 끊겼다`;
  const how = {
    ended: `${long && `, ${long}`}. 아이는 소리가 끝까지 난 뒤에 눌렀다.`,
    playing:
      soundMs === null
        ? ". 아이는 소리가 나기 전에 눌렀다."
        : `. 아이는 소리가 다 나기 전에 눌렀다(${parts}토막 가운데 ${played}토막까지 다 남, 누를 때까지 ${long}).`,
    silent:
      played === 0 && soundMs === null
        ? ". 소리가 나지 않아 화면에 글로만 보였다."
        : `. ${cut}${about && `(${about})`}. 나머지는 화면에 글로만 보였다.`,
  }[state];
  return `${lines}줄${how}`;
}

const toSeconds = (ms: number) => Math.round(ms / 1000);

/** 사실에 더하는 줄. 앱이 본 소리의 때만 적는다. 화면이 알리지 않은 입력이면 빈 글이다. */
export function heardTextOf(
  steps: readonly Pick<LiveStep, "noReply" | "live" | "output">[],
  now: Pick<LiveAct, "heard">,
  opening: readonly LiveSay[],
): string {
  const text = heardKo(now, lineCountAfter(steps, opening));
  return text === null ? "" : `\n- 네 지난 말: ${text}`;
}

// ── 글 전체 듣기(13절 C350) ──

const sameStory = (a: Story, b: Story) =>
  JSON.stringify(a.sentences.map((s) => s.en)) ===
  JSON.stringify(b.sentences.map((s) => s.en));

type HeardAll = NonNullable<LiveAct["readAll"]> & { story: Story };

/** 글에서 낸 '계속해요'나 '문제 풀래요'가 응답 없이 닫혔는가. 선생님이 받지 못해 책상도 말도 그대로이므로, 글을 넘긴 것으로 보지 않는다. */
export const isPassLost = ({
  desk,
  input,
  noReply,
}: Pick<LiveStep, "desk"> & {
  input: { kind: LiveAct["kind"] };
  noReply?: LiveStep["noReply"];
}): boolean =>
  Boolean(noReply) && input.kind === "seen" && desk.stage.kind === "story";

/** 이 입력이 알린 글 전체 듣기와, 그것이 어느 글의 것인가. 새 글의 종이에도 오늘 글의 값을 싣던 기록이 있어, 문장 수가 다르면 오늘 글의 것으로 본다. */
function heardAllOf(
  step: Pick<LiveStep, "desk" | "input"> & Partial<Pick<LiveStep, "noReply">>,
): HeardAll | null {
  const { readAll } = step.input;
  if (!readAll) return null;
  const own = readTextOf(step.desk);
  const isOwn = own.sentences.length === readAll.parts;
  const { isSkipped, ...reach } = readAll;
  return {
    ...reach,
    ...(isSkipped && !isPassLost(step) && { isSkipped }),
    story: isOwn ? own : packNow().story,
  };
}

/** 여러 입력이 알린 값을 하나로 모은 것. 화면을 새로 고친 뒤 다시 들으면 뒤의 값이 더 작을 수 있어 가장 멀리 간 값을 쓴다. 뜻까지 들은 값이 영어만 들은 값보다 앞선다. */
function farthestOf(all: readonly HeardAll[]): HeardAll | null {
  const own = all.some((h) => h.withKo) ? all.filter((h) => h.withKo) : all;
  const [first] = own;
  if (!first) return null;
  const taught = own.flatMap((h) => h.taught ?? []);
  return {
    ...first,
    played: Math.max(...own.map((h) => h.played)),
    ...(taught.length > 0 && { taught: Math.max(...taught) }),
    ...(own.some((h) => h.isSkipped) && { isSkipped: true as const }),
  };
}

const isSameReach = (a: HeardAll, b: HeardAll): boolean =>
  a.withKo === b.withKo &&
  a.played === b.played &&
  a.taught === b.taught &&
  a.isSkipped === b.isSkipped;

/** 설명까지 끝까지 들려준 줄의 말. 시험용 대본도 이 글에서 읽는다. */
export const HEARD_ALL_KO =
  "앱이 오늘 글을 처음부터 끝까지, 문장마다 영어와 뜻과 설명으로";

/** 듣다가 멈춘 아이가 남은 문장을 듣지 않고 넘어간 줄의 말. */
export const SKIPPED_KO = `아이가 남은 문장을 듣지 않고 '${SKIP_NAME_KO}'를 눌렀다`;

function heardAllKo(heard: HeardAll): string {
  const { story, parts, played, withKo, taught, isSkipped } = heard;
  const paper = packNow().newStories.find(
    ({ paper: { stage } }) =>
      stage.kind !== "write" && stage.story && sameStory(stage.story, story),
  )?.paper.id;
  const text = isMainStory(story)
    ? "오늘 글"
    : `새 글${paper === undefined ? "" : `(${paper})`}`;
  const skipped = isSkipped ? ` ${SKIPPED_KO}.` : "";
  /** 영어와 뜻만, 또는 설명까지 어디까지 들려주었는가. */
  const toldKo = (count: number, what: string, next: string) =>
    count === parts
      ? `앱이 ${text}을 처음부터 끝까지${withKo ? `, 문장마다 ${what}` : ""} 들려주었다(${parts}문장).`
      : count === 0
        ? `앱이 ${text}을 처음부터 이어서 들려주려 했지만 한 문장도 끝까지 나지 않았다.${next}`
        : `앱이 ${text}을 ${withKo ? `문장마다 ${what}` : "처음부터 이어서"} 들려주다가 ${parts}문장 가운데 ${count}문장까지 나고 멈췄다.${next}`;
  const nextKo = (count: number, what: string) =>
    withKo
      ? ` ${what} 아직 듣지 않은 첫 문장은 ${story.sentences[count]?.id} 이다.`
      : "";
  const plain = toldKo(played, "영어와 뜻으로", nextKo(played, "뜻을"));
  const full = " 알아들었는지는 앱이 모른다.";
  if (taught === undefined) return `${plain}${played === parts ? full : ""}`;
  // 설명 없이 영어와 뜻만 이어서 듣는 것은 종이 머리의 '글 전체 듣기'다
  if (taught === 0 && played > 0)
    return `${plain} 설명은 아직 하지 않았다.${skipped}`;
  const main = toldKo(taught, "영어와 뜻과 설명으로", nextKo(taught, "설명을"));
  const more =
    played > taught
      ? ` 영어와 뜻만은 ${played === parts ? "끝까지" : `${played}문장까지`} 들었다.`
      : "";
  return `${main}${taught === parts ? full : more}${skipped}`;
}

/** 글마다 한 줄. now 까지의 입력이 알린 값 가운데 선생님이 아직 받지 못한 것이 없으면 빈 목록이다. 응답 없이 닫힌 차례의 사실은 선생님이 받지 못했다. */
function readAllKo(
  steps: readonly Pick<LiveStep, "desk" | "input" | "noReply">[],
  now: Pick<LiveStep, "desk" | "input">,
): string[] {
  const toldTo = steps.findLastIndex((s) => s.noReply === null) + 1;
  const heardIn = (all: readonly Pick<LiveStep, "desk" | "input">[]) =>
    all.flatMap((s) => heardAllOf(s) ?? []);
  const told = heardIn(steps.slice(0, toldTo));
  return farthestByStory(heardIn([...steps, now])).flatMap((best) => {
    const known = farthestOf(
      told.filter((h) => sameStory(h.story, best.story)),
    );
    return known && isSameReach(best, known) ? [] : [heardAllKo(best)];
  });
}

/** 글마다 가장 멀리 들은 값(처음 들은 차례대로). */
const farthestByStory = (all: readonly HeardAll[]): HeardAll[] =>
  all
    .filter((h, i) => all.findIndex((o) => sameStory(o.story, h.story)) === i)
    .flatMap(
      ({ story }) =>
        farthestOf(all.filter((h) => sameStory(h.story, story))) ?? [],
    );

/** 사실에 더하는 줄. 알릴 것이 없으면 빈 글이다. */
export const readAllTextOf = (
  steps: readonly Pick<LiveStep, "desk" | "input" | "noReply">[],
  now: Pick<LiveStep, "desk" | "input">,
): string =>
  readAllKo(steps, now)
    .map((text) => `\n- 글 전체 듣기: ${text}`)
    .join("");

/** 걸음마다, 그 입력이 알린 듣기에서 앱이 뜻까지 새로 들려준 문장. 앞 입력에서 이미 센 문장은 들지 않는다. */
export function newlyReadIn(
  steps: readonly Pick<LiveStep, "desk" | "input">[],
): Story["sentences"][] {
  const before: HeardAll[] = [];
  return steps.map((step) => {
    const heard = heardAllOf(step);
    if (!heard?.withKo) return [];
    const { story, played } = heard;
    const known = farthestOf(before.filter((h) => sameStory(h.story, story)));
    before.push(heard);
    return story.sentences.slice(known?.played ?? 0, played);
  });
}

/** 새 글을 읽어 주다가 소리를 내지 못한 뒤에 보이는 말. 선생님은 새 글의 문장을 미리 읽어 주지 않는다. */
const CUT_NEW_KO =
  "이제 '계속해요'를 누르면 문제를 낼게요. 다시 듣고 싶으면 글 위의 '글 전체 듣기'를 눌러요.";

/** 오늘 글을 읽어 주다가 소리를 내지 못한 뒤에 보이는 말. 선생님은 듣지 않은 문장부터 이어서 읽어 준다. */
const CUT_KO =
  "이제 '계속해요'를 누르면 못 들은 곳부터 같이 볼게요. 다시 듣고 싶으면 글 위의 '글 전체 듣기'를 눌러요.";

/**
 * 화면이 글 전체를 읽어 주고 나서 '계속해요'를 보낼 책상인가(LiveView.readFirst). 글마다 따로 본다. steps 에는 응답을 기다리는 입력도 넣는다.
 * 응답 없이 닫힌 차례의 '계속해요'와 '문제 풀래요'는 넘긴 것으로 세지 않는다. 책상과 앞의 말이 그대로라, 듣던 곳부터 이어 들을 수 있어야 한다.
 */
export function readFirstOf(
  desk: Desk1,
  steps: readonly (Pick<LiveStep, "desk" | "input"> &
    Partial<Pick<LiveStep, "noReply">>)[],
): LiveView["readFirst"] {
  const { json } = packNow();
  const isNew = isNewPaper(desk.id);
  if (!isNew && !isReading(desk)) return undefined;
  const text = readTextOf(desk);
  const isStarted = steps.some((s) => {
    const heard = heardAllOf(s);
    return (
      (s.input.kind === "seen" &&
        !isPassLost(s) &&
        s.desk.stage.kind === "story" &&
        sameStory(readTextOf(s.desk), text)) ||
      (heard !== null &&
        (heard.taught ?? heard.played) === heard.parts &&
        sameStory(heard.story, text))
    );
  });
  if (isStarted) return undefined;
  return { afterKo: json.afterReadKo, cutKo: isNew ? CUT_NEW_KO : CUT_KO };
}

/** 오늘 글을 읽는 책상인가. 쪽지 · 견주기와 선생님이 낸 새 글은 아니다(끼워 넣은 설명이 되풀이해 돌아오지 않게 한다). */
export const isReading = ({ stage, story }: Desk1) =>
  stage.kind === "story" && isMainStory(story);
