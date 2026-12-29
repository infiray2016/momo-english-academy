// 선생님의 응답을 책상에 옮기는 규칙: 하던 활동을 다시 놓기, 막힌 문제를 그대로 두기, 추가 연습의 활동을 놓기.
import { type AfterStep, isOnMain, isPracticeStory } from "./after";
import type { Held, KeptDesk, LiveStep } from "./chain";
import {
  advanceTable1,
  type Desk1,
  isViewOnly,
  isWriting,
  type Table1,
} from "./desk";
import { isLeftWrong, passNameOf, pressedNameOf } from "./input";
import type { LiveTurn } from "./live-schema";
import { isEnAsk, type Prepared, packNow } from "./pack";
import { materialsTextNow } from "./source";

export const deskKo = ({ id, stage }: Desk1) => `${id} ${stage.kind}`;

/** 보기만 하는 활동은 했는지를 앱이 모르므로 단추를 눌렀는지만 적는다. */
export const deskLine = (
  desk: Desk1,
  steps: readonly LiveStep[],
  now: Parameters<typeof isLeftWrong>[1][number] & Pick<LiveStep, "input">,
) => {
  const { id, stage, isMade, done } = desk;
  // 같은 id 로 다시 놓인 쓰기 종이에는 앞에서 쓴 글이 있을 수 있다
  const hasWritten = steps.some((s) => s.desk.id === id && s.event.did);
  const did = isViewOnly(stage)
    ? done
      ? `'${pressedNameOf(desk, now.input)}' 단추를 눌렀다`
      : `'${passNameOf(desk)}' 단추를 아직 누르지 않았다`
    : isLeftWrong(desk, [...steps, now])
      ? "낸 답이 틀렸고 아직 다시 고르지 않았다"
      : done
        ? "이미 했다"
        : isWriting(desk)
          ? `${hasWritten ? "앞에서 글을 썼고, 다시 놓인 뒤로는 " : ""}적은 글이 없다`
          : "아직 하지 않았다";
  // 첫 '계속해요'는 앱이 받아 글을 들려준다
  const isUnpassed = stage.kind === "story" && !done;
  const what = isUnpassed
    ? `'${passNameOf(desk)}'가 아직 너에게 오지 않았다`
    : `아이가 ${did}`;
  return `${id}(${stage.kind}${isMade ? ", 수업 중에 새로 만든 활동" : ""}). ${what}.`;
};

// ── 책상 옮기기 ──

/**
 * 글로 쓰는 활동에도 책상의 글을 함께 놓는다. 글을 기억하지 못한 것이 이해하지 못한 것으로 보이지 않게 하려는 것이다(요청 22).
 * 어느 글인지는 문장 찾기와 같다(오늘 글, 새 글을 낸 뒤에는 그 글). desk.ts 는 쓰기 종이를 글 없이 놓으므로 여기에서 더한다.
 * 글의 내용을 영어로 묻는 고르기도 같다. desk.ts 는 영어 칸이 찬 고르기를 새 문장 하나로 묻는 것으로 보아 글을 놓지 않는다.
 */
function withWriteStory(table: Table1): Table1 {
  const { desk, lastStory } = table;
  const isAsk = desk.stage.kind === "choose" && isEnAsk(desk.stage);
  return (desk.stage.kind === "write" || isAsk) && desk.story === null
    ? { ...table, desk: { ...desk, story: lastStory } }
    : table;
}

/**
 * 하던 활동을 덮이기 전의 책상 그대로(함께 보이던 글도) 아직 하지 않은 것으로 다시 놓는다.
 * 책상의 글을 보이던 활동이면 뒤에 오는 활동도 그 글을 쓴다. 새 문장 하나를 제 글로 가진 choose 는 처음 놓일 때처럼 책상의 글을 바꾸지 않는다.
 */
export function putBack(table: Table1, { desk }: KeptDesk): Table1 {
  const { stage, story } = desk;
  const isOwnLine = stage.kind === "choose" && stage.story !== null;
  return {
    ...table,
    desk: { ...desk, done: false },
    lastStory: story && !isOwnLine ? story : table.lastStory,
  };
}

type Moved = {
  table: Table1;
  issues: string[];
  isPlaced: boolean;
  strayKo: string | null;
};

const STRAY_KO =
  "네가 올린 활동을 앱이 놓지 않아, 짚은 곳이 다른 글의 문장이 될 수 있다";

/** 아이가 막혔던 활동이 책상에 남거나 돌아왔을 때, 그 종이에서 짚은 곳을 쓸 수 없는 까닭. */
const strayOn = ({ stage }: Desk1): string | null =>
  stage.kind === "find"
    ? "아이가 다시 고를 문장 찾기가 책상에 남아 있어, 짚은 문장이 답으로 보인다"
    : null;

/**
 * 선생님의 응답을 책상에 옮긴다. 아이가 지금 책상의 활동을 마쳤고 응답이 다른 활동을 올리지 않았으면, 앱이 하던 활동을 다시 놓는다.
 * 하던 활동은 앱이 놓든 선생님이 같은 id 로 올리든 덮이기 전에 보이던 그대로 놓인다(그 사이에 선생님이 새 글을 냈어도 같다).
 * 선생님이 마치자고 권한 차례에도 같다. 아이가 계속하기를 고르면 바로 할 수 있는 활동이 책상에 있어야 한다.
 * isOver 는 아이가 지금 책상을 마쳤거나, 쓰기 종이를 적지 않고 넘겼는가다.
 * isMissed 는 아이가 막힌 채 덮인 문제인가다. 맨 앞의 하던 활동이 그러면 선생님이 later 나 let_go 를 적지 않고 다른 것을 올려도 그 문제를 먼저 놓는다(13절 C350).
 * isPlaced 는 선생님이 고른 활동이 놓였는가다. 걸린 것은 issues 에 적기만 한다.
 * strayKo 는 짚은 곳을 쓸 수 없는 까닭이다.
 */
export function moveDesk(
  table: Table1,
  output: LiveTurn,
  waiting: readonly KeptDesk[],
  isOver: boolean,
  isMissed: (desk: Desk1) => boolean,
): Moved {
  const { stage, useMaterial } = output;
  const { decision } = output.kept;
  const next = advanceTable1(table, output);
  const isMoved = next.table !== table;
  const own = stage ? null : waiting.find((k) => k.desk.id === useMaterial);
  if (own)
    return {
      table: putBack(table, own),
      issues: [],
      isPlaced: true,
      strayKo: isMissed(own.desk) ? strayOn(own.desk) : null,
    };

  const back = waiting[decision === "let_go" ? 1 : 0];
  const isOwed = back !== undefined && isMissed(back.desk);
  const isFirst = decision === "return" || (decision === "none" && isOwed);
  if (!isOver || !back || (isMoved && !isFirst))
    return {
      table: withWriteStory(next.table),
      issues: [
        ...next.issues,
        ...(decision === "return" && back && !isOver
          ? [
              "kept 가 return 이지만 아이가 지금 책상의 활동을 아직 하지 않아 하던 활동을 놓지 않았다",
            ]
          : []),
      ],
      isPlaced: isMoved,
      strayKo: null,
    };
  const { id } = back.desk;
  const other = stage ? `새 ${stage.kind}` : useMaterial;
  return {
    table: putBack(table, back),
    issues: isMoved
      ? [
          decision === "return"
            ? `kept 가 return 인데 다른 활동(${other})도 올려서, 그것을 놓지 않고 하던 활동 ${id} 을 놓았다`
            : `아이가 막혔던 문제 ${id} 이 남아 있어, 올린 활동(${other})을 놓지 않고 그 문제를 다시 놓았다`,
        ]
      : [
          ...next.issues,
          ...(decision === "later"
            ? [
                `kept 가 later 인데 먼저 할 활동을 올리지 않아 하던 활동 ${id} 을 놓았다`,
              ]
            : []),
        ],
    isPlaced: false,
    strayKo: !isOwed ? null : isMoved ? STRAY_KO : strayOn(back.desk),
  };
}

const linesOf = ({ story }: Desk1) =>
  JSON.stringify(story?.sentences.map((s) => s.en));

/**
 * 아이가 막힌 활동을 책상에 그대로 둔다(13절 C350). 선생님의 응답을 그대로 옮긴 것(wanted)에서는 올리려던 것의 이름과, 짚은 문장이 어느 글의 것인지만 읽는다.
 */
export function stayOn(
  table: Table1,
  wanted: Moved,
  { stage, useMaterial }: LiveTurn,
): Moved {
  const { desk } = table;
  const other = stage ? `새 ${stage.kind}` : useMaterial;
  const isSame = linesOf(wanted.table.desk) === linesOf(desk);
  return {
    table,
    isPlaced: false,
    issues: !wanted.isPlaced
      ? wanted.issues
      : other === desk.id
        ? []
        : [
            `아이가 막힌 활동 ${desk.id} 을 책상에 그대로 두어, 올린 활동(${other})을 놓지 않았다`,
          ],
    strayKo: strayOn(desk) ?? (isSame ? null : STRAY_KO),
  };
}

/**
 * 막힌 문제에서 아이가 질문했을 때, 선생님의 응답(wanted)이 문제를 치우지 않아도 되는 것인가(13절 C350): 그 종이에 이미 함께 놓인 글이나 같은 문제를 올렸다.
 * let_go 와 함께 글을 올린 것은 문제를 내려놓고 넘어가는 것이다.
 */
export const isOnPaper = (
  { desk }: Table1,
  { table, isPlaced }: Moved,
  { kept }: LiveTurn,
): boolean =>
  isPlaced &&
  (table.desk.id === desk.id ||
    (kept.decision !== "let_go" &&
      table.desk.stage.kind === "story" &&
      linesOf(table.desk) === linesOf(desk)));

// ── 추가 연습에서 책상 옮기기(13절 C333) ──

/** 오늘 글의 활동을 올릴 때, 책상에 마지막으로 놓였던 글이 추가 연습의 새 글이면 오늘 글로 되돌린다. 되돌리지 않으면 오늘 글의 물음에 새 글이 함께 보인다. */
export const onOwnStory = (table: Table1, id: string | null): Table1 =>
  isOnMain(id) && isPracticeStory(table.lastStory.sentences)
    ? { ...table, lastStory: packNow().story }
    : table;

/** 앱이 준비된 활동 하나를 놓는다. */
export const putReady = (table: Table1, id: string): Table1 =>
  withWriteStory(
    advanceTable1(onOwnStory(table, id), {
      stage: null,
      category: "other",
      useMaterial: id,
    }).table,
  );

/** 보관한 입력을 셈에 넣을 꼴로. 아직 응답을 옮기지 않았으므로 output 이 없다. */
export const waitingStepOf = ({
  turn,
  desk,
  event,
  input,
  mark,
}: Held): AfterStep => ({
  turn,
  desk,
  event,
  input,
  mark,
  deskAfter: desk,
});

/**
 * 추가 연습의 재료를 선생님에게 주는 글로, 한 줄에 하나. 새 글의 문항에는 글을 되풀이해 적지 않고 글이 놓인 종이의 id 만 적는다.
 * sent 는 이미 보낸 글이다. 그 안에 있는 줄은 다시 싣지 않는다.
 */
export function setMaterialsTextOf(
  items: readonly Prepared[],
  sent: readonly { content: string }[],
): string {
  const [first] = items;
  const lines = items
    .map((item) => {
      const line = materialsTextNow([item]);
      const hasStory = item.stage.kind !== "write" && item.stage.story !== null;
      return !first || item === first || !hasStory
        ? line
        : JSON.stringify({ ...JSON.parse(line), story: first.id });
    })
    .filter((line) => !sent.some((m) => m.content.includes(line)));
  return lines.length === 0
    ? ""
    : ` 처음 쓰는 재료는 다음과 같다.\n${lines.join("\n")}`;
}
