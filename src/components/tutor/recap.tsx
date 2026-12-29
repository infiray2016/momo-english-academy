import { type ReactNode, useEffect, useRef, useState } from "react";
import type {
  LiveRecap,
  LiveRecapItem,
  LiveTally,
  LiveTrailItem,
  LiveView,
} from "@/core/tutor/reading/contract";
import { NO_PAPERS, playOf, TAPPED_KO } from "./papers";
import { Ask, Book, Down, Pencil, Retry } from "./parts/icons";
import { TeacherSeat } from "./parts/teacher-seat";
import {
  type Did,
  didItemsOf,
  groupsIn,
  hasNoCheck,
  hasOnlyPeeks,
  isPeekOnly,
  isSaidFirst,
  isTaught,
  leftOf,
  peekedEnOf,
  type RecapGroup,
  type RecapGroups,
  type RecapParts,
  type Rights,
  recapGroupsOf,
  recapPartsOf,
  rightsOf,
  saidPartsOf,
  solvedKo,
  talksBesideAsks,
  tapLinesOf,
  taughtIn,
  unmarkedIn,
  withoutParts,
  writtenKoOf,
} from "./recap-parts";
import {
  NO_REPLY_KO,
  needOf,
  Room,
  type SoundSwitch,
  TopLine,
  useRoomSize,
  voiceLines,
} from "./room";
import { isBaseLesson, useWording } from "./wording";

const OUTCOME_KO = {
  unaided: "이 문제는 스스로 답했어요",
  aided: "이 문제는 도움을 받고 답했어요",
  wrong: "아직 못 풀었어요",
  dontKnow: "아직 못 풀었어요",
} as const satisfies Record<NonNullable<LiveRecapItem["outcome"]>, string>;
const PEEKED_KO = "이 문제는 뜻을 펴 보고 답했어요";
const SAID_FIRST_KO =
  "답이 든 문장의 말이 선생님 말이나 종이에 나온 뒤에 답했어요";
/**
 * 긴 글의 수업에서 선생님께 배운 것만으로 맞힌 문제의 이름. 설명을 들은 것만으로 도움을 받았다고 적지 않는다(13절 C325 ⑤).
 * 34단어 수업은 앞선 도움을 넓게 세어(read1-facts.ts) 배웠다고 말할 수 없으므로 전처럼 적는다.
 */
const TAUGHT_KO = "배우고 나서 맞힌 것";
const ENDED_KO: Record<LiveRecap["endedBy"], string> = {
  // 아이가 먼저 그만하자고 해서 선생님이 마치자고 한 때도 있어, 누구의 뜻인지 말하지 않는다
  teacher: "오늘은 여기까지 했어요.",
  person: "오늘은 여기까지 했어요.",
  tool: "도구가 끝냈어요.",
  halted: "수업이 중간에 멈췄어요. 여기까지 한 것이에요.",
};
/** 선생님이 만든 연습의 답. 채점이 아니라 있었던 일이라 맞고 틀림으로 적지 않는다. */
const MADE_KO = {
  same: "선생님이 적은 답과 같은 답이에요",
  other: "선생님이 적은 답과 다른 답이에요",
} as const satisfies Record<NonNullable<LiveRecapItem["madePick"]>, string>;
/** 끝 화면에서만 붙는 이름. 답이 선생님의 말에 보인 채로 한 활동은 혼자 한 것처럼 적지 않는다. */
const resultOf = (item: LiveRecapItem, isLong: boolean) => {
  const { kind, outcome, answerShown, childText } = item;
  const isMissed = outcome === "wrong" || outcome === "dontKnow";
  // 쓴 글이 맞는지, 선생님의 말을 보고 썼는지는 앱이 모른다. 물음의 답이 말에 나왔다는 사실만 적는다
  if (answerShown && childText !== null && !isMissed)
    return {
      name: "shown",
      ko:
        kind === "write"
          ? "이 물음의 답이 선생님 말에 나왔어요"
          : "선생님 말을 보고 했어요",
    };
  if (isPeekOnly(item)) return { name: "aided", ko: PEEKED_KO };
  if (isLong && isTaught(item))
    return { name: "aided", ko: "선생님께 배우고 나서 답했어요" };
  if (!isLong && isSaidFirst(item)) return { name: "aided", ko: SAID_FIRST_KO };
  return outcome && { name: outcome, ko: OUTCOME_KO[outcome] };
};
/**
 * 결과를 정하지 않는 활동에 낸 답이, 앞에서 도움을 받았거나 틀렸거나 물은 문장에 있는가. 결과가 있는 활동에는 붙이지 않는다.
 * 앞선 것이 뜻을 펴 본 것뿐이면 붙이지 않는다(그 뜻은 바로 아래 '문제를 푸는 동안 펴 본 뜻'에 따로 적힌다).
 */
const hasPriorHelp = (item: LiveRecapItem) =>
  item.outcome === null &&
  item.childText !== null &&
  item.priorHelp === true &&
  !hasOnlyPeeks(item);
const AGAIN_KO = {
  ask: null,
  talk: "내가 보낸 말",
  tap: TAPPED_KO,
  unfinished: "하다가 만 활동",
} as const satisfies Record<RecapParts["again"][number]["kind"], string | null>;
/** 하지 않고 남은 활동에 앱이 아는 사실. 선생님이 적은 까닭(whyKo)은 검증 띠에만 보인다. */
const LEFT_KO = {
  kept: "이어서 할 수 있었던 활동이에요",
  letGo: "다른 것으로 바꾼 활동이에요",
} as const satisfies Record<LiveRecap["unfinished"][number]["state"], string>;
/** 수업의 자리로 가른 활동의 이름(13절 C333). */
const GROUP_KO: Record<RecapGroup<unknown>["kind"], string> = {
  teach: "배우면서 해 본 것",
  check: "이야기 확인",
  practice: "더 풀어 본 것",
  after: "마친 뒤에 해 본 것",
};
const ASKS_KO = "선생님께 한 질문";
/** 질문을 어떻게 적었는가. 직접 쓴 것에는 붙이지 않는다. */
const ASK_FROM_KO = {
  card: "카드를 그대로 보냈어요",
  edited: "카드를 고쳐서 보냈어요",
  own: null,
} as const satisfies Record<
  NonNullable<LiveRecap["asks"]>[number]["from"],
  string | null
>;
/** 사람이 조작한 수업으로 읽히지 않게, 도구가 모는 수업의 화면마다 보인다. */
const TOOL_KO = "도구가 몬 수업이에요(사람이 조작하지 않음)";
const HANGUL = /[가-힣]/;
const langOf = (text: string) => (HANGUL.test(text) ? undefined : "en");

/** 끝 화면. 시안의 마무리 종이와 같은 모양이고, 서버가 기록에서 센 것만 적는다. 처음에는 세 덩이만 보인다. */
export function RecapRoom({
  view,
  sound,
  isStripOpen,
  onAgain,
}: {
  view: LiveView;
  sound: SoundSwitch;
  isStripOpen: boolean;
  onAgain: () => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [isDetailed, setIsDetailed] = useState(false);
  const size = useRoomSize(root);
  const isLand = size.layout === "land";
  const isLong = !isBaseLesson(view);
  // 이미 들은 말이라 처음부터 다시 하지 않고 다 보인다
  const saying = {
    count: view.say.length,
    isDone: true,
    skip: () => undefined,
  };
  const again = (
    <button type="button" className="ink" data-main="" onClick={onAgain}>
      한 번 더 하기
    </button>
  );
  return (
    <Room
      root={root}
      size={size}
      focus="read"
      flipKey="recap"
      isSoundOn={sound.isOn}
    >
      <div className="desk">
        <div className="pile-of-paper">
          <article
            className="paper kind-recap"
            tabIndex={-1}
            aria-label="오늘 해 본 것"
          >
            <i className="tape" aria-hidden="true" />
            <header className="paper-head">
              <h2>오늘 해 본 것</h2>
            </header>
            <div className="paper-main">
              <div className="how-ended">
                {view.recap?.driver === "tool" ? (
                  <p className="tool-note">{TOOL_KO}</p>
                ) : null}
                <p>{view.recap ? ENDED_KO[view.recap.endedBy] : null}</p>
              </div>
              <Scroll>
                {view.recap ? (
                  <>
                    <FirstLook
                      parts={recapPartsOf(view.recap, view.trail)}
                      groups={recapGroupsOf(view.recap, view.trail)}
                      isLong={isLong}
                    />
                    <button
                      type="button"
                      className="unfold"
                      aria-expanded={isDetailed}
                      onClick={() => setIsDetailed(!isDetailed)}
                    >
                      <Down />
                      {isDetailed ? "자세한 기록 접기" : "자세히 보기"}
                    </button>
                    {isDetailed ? (
                      <Recap
                        recap={view.recap}
                        trail={view.trail}
                        isLong={isLong}
                      />
                    ) : null}
                  </>
                ) : null}
              </Scroll>
              {isLand ? <footer className="paper-foot">{again}</footer> : null}
            </div>
          </article>
        </div>
      </div>
      <TeacherSeat
        nameKo={view.teacherNameKo}
        play={playOf({
          papers: NO_PAPERS,
          no: view.turn,
          say: voiceLines(view.say, isStripOpen),
          point: null,
          said: null,
          isThinking: false,
        })}
        state="wait"
        need={needOf(view.say, null, !isLand)}
        saying={saying}
        keep={isLand ? undefined : 2}
        isTaskOnPaper={false}
        isEarlyKept={false}
      />
      {isLand ? null : <div className="bar">{again}</div>}
      <TopLine
        goalKo={view.recap?.goalKo ?? view.goalKo}
        nowKo="수업 끝"
        isOver
        past={[]}
        isFolded={size.layout === "phone"}
        sound={sound}
        onPick={() => undefined}
      />
    </Room>
  );
}

/** 이만큼(px) 넘게 가려 있으면 아래에 더 있다고 알린다(시안의 종이와 같다). */
const MORE_FROM = 20;
export function Scroll({ children }: { children: ReactNode }) {
  const body = useRef<HTMLDivElement>(null);
  const [hasMore, setHasMore] = useState(false);
  useEffect(() => {
    const node = body.current;
    if (!node) return;
    const measure = () =>
      setHasMore(
        node.scrollHeight - node.scrollTop - node.clientHeight > MORE_FROM,
      );
    const watch = new ResizeObserver(measure);
    watch.observe(node);
    for (const child of node.children) watch.observe(child);
    node.addEventListener("scroll", measure, { passive: true });
    return () => {
      watch.disconnect();
      node.removeEventListener("scroll", measure);
    };
  }, []);
  return (
    <div className="paper-scroll">
      <div className="paper-body" ref={body}>
        {children}
      </div>
      {hasMore ? <p className="more">아래에 더 있어요</p> : null}
    </div>
  );
}

/**
 * 아이가 처음 보는 덩이. 셈이나 판단으로 읽힐 말을 적지 않는다.
 * 자리를 적은 기록이면 해 본 것을 갈래로 나누고, 없는 갈래는 그리지 않는다. 지난 기록은 '내가 해 본 것' 하나다.
 */
function FirstLook({
  parts: { storyTitle, did, again },
  groups,
  isLong,
}: {
  parts: RecapParts;
  groups: RecapGroups | null;
  /** 긴 글의 수업인가. */
  isLong: boolean;
}) {
  const wording = useWording();
  const explained = isLong ? withoutParts(did.explained) : did.explained;
  const read = (
    <section className="part part-read">
      <h3>
        <Book />
        {wording("오늘의 이야기")}
      </h3>
      {storyTitle ? (
        <>
          <p>
            <b lang={langOf(storyTitle)}>{storyTitle}</b>
          </p>
          <p>{wording("이야기를 펴 보고 다음으로 넘어갔어요.")}</p>
        </>
      ) : (
        <p>{wording("이번에는 이야기를 보다가 멈췄어요.")}</p>
      )}
      {explained.length > 0 ? (
        <div className="my-lines">
          <h4>선생님이 짚어 준 말</h4>
          <ul className="did-kinds">
            {explained.map((word) => (
              <li key={word} lang={langOf(word)}>
                {word}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
  const later = (
    <section className="part part-again">
      <h3>
        <Retry />
        다음에 다시 볼 것
      </h3>
      {again.length === 0 ? <p>이번에는 다시 볼 것이 없어요.</p> : null}
      {again.map(({ text, kind, isNoReply }) => (
        <p key={`${kind}:${text}`}>
          {AGAIN_KO[kind] ? <small>{AGAIN_KO[kind]}</small> : null} {text}
          {isNoReply ? <span className="from">{NO_REPLY_KO}</span> : null}
        </p>
      ))}
    </section>
  );
  if (!groups)
    return (
      <div className="first-look">
        {read}
        <section className="part part-made">
          <h3>
            <Pencil />
            내가 해 본 것
          </h3>
          {hasAny(did) ? null : <p>이번에는 해 본 것이 없어요.</p>}
          <DidLines did={did} isLong={isLong} />
        </section>
        {later}
      </div>
    );
  const { taught, check, practices, after, asks } = groups;
  return (
    <div className="first-look has-groups">
      <div className="column">
        {read}
        {hasAny(taught) ? (
          <section className="part part-made">
            <h3>
              <Pencil />
              {GROUP_KO.teach}
            </h3>
            <DidLines did={taught} isLong={isLong} />
          </section>
        ) : null}
      </div>
      <div className="column">
        {check ? (
          <section className="part part-check">
            <h3>
              <Book />
              {wording(GROUP_KO.check)}
            </h3>
            <p>{wording(check.solvedKo)}</p>
            <RightLines of={check} isLong={isLong} />
          </section>
        ) : null}
        {practices.length > 0 ? (
          <section className="part part-more">
            <h3>
              <Pencil />
              {GROUP_KO.practice}
            </h3>
            {practices.map((set) => (
              <div className="more-set" key={set.no}>
                <p>
                  <b lang={langOf(set.storyTitle)}>{set.storyTitle}</b>{" "}
                  <span>{set.solvedKo}</span>
                </p>
                <RightLines
                  of={set}
                  isLong={isLong}
                  storyTitle={set.storyTitle}
                />
              </div>
            ))}
          </section>
        ) : null}
        {after ? (
          <section className="part part-more">
            <h3>
              <Pencil />
              {GROUP_KO.after}
            </h3>
            <DidLines did={after} isLong={isLong} />
          </section>
        ) : null}
        {asks.length > 0 ? (
          <section className="part part-asked">
            <h3>
              <Ask />
              {ASKS_KO}
            </h3>
            {asks.map(({ turn, text, noReply }) => (
              <p key={turn}>
                {text}
                {noReply ? <span className="from">{NO_REPLY_KO}</span> : null}
              </p>
            ))}
          </section>
        ) : null}
        {later}
      </div>
    </div>
  );
}
/** 맞힌 물음. 긴 글의 수업에서는 스스로 답한 것과 배운 것만으로 맞힌 것을 갈라 적고, 34단어 수업에서는 앞선 도움이 있던 것만 적는다. */
const RightLines = ({
  of: { alone, helped, taught },
  isLong,
  storyTitle,
}: {
  of: Rights;
  isLong: boolean;
  /** 이 줄들의 머리에 적힌 글의 제목. 서버가 새 글의 물음 뒤에 붙인 같은 제목은 되풀이하지 않는다. */
  storyTitle?: string;
}) => {
  if (!isLong) return <Lines title="도움을 받고 한 것" lines={helped} />;
  const bare = (asks: string[]) =>
    asks.map((ask) => ask.replace(` / ${storyTitle}`, ""));
  return (
    <>
      <Lines title="스스로 답한 것" lines={bare(alone)} />
      <Lines title={TAUGHT_KO} lines={bare(taught)} />
      <Lines
        title="도움을 받고 맞힌 것"
        lines={bare(helped.filter((ask) => !taught.includes(ask)))}
      />
    </>
  );
};
type Talks = { talks?: string[]; tapped?: string[] };
const hasAny = ({
  kinds,
  turned,
  made,
  talks = [],
  tapped = [],
}: Did & Talks) =>
  [kinds, turned, made, talks, tapped].some((l) => l.length > 0);
/** 해 본 것의 줄들. 없는 것은 줄을 두지 않는다. */
const DidLines = ({
  did: { kinds, alone, helped, taught, turned, made, talks = [], tapped = [] },
  isLong,
}: {
  did: Did & Talks;
  isLong: boolean;
}) => (
  <>
    <Counts of={kinds} />
    <RightLines of={{ alone, helped, taught }} isLong={isLong} />
    {turned.length > 0 ? (
      <div className="my-lines">
        <h4>펴 본 것</h4>
        <Counts of={turned} />
      </div>
    ) : null}
    <Lines title="내가 만든 문장" lines={made} />
    <Lines title="선생님께 보낸 말" lines={talks} />
    <Lines title={TAPPED_KO} lines={tapped} />
  </>
);
function Counts({ of }: { of: RecapParts["did"]["kinds"] }) {
  const wording = useWording();
  if (of.length === 0) return null;
  return (
    <ul className="did-kinds">
      {of.map(({ nameKo, count }) => (
        <li key={nameKo}>
          {wording(nameKo)} {count}번
        </li>
      ))}
    </ul>
  );
}
function Lines({ title, lines }: { title: string; lines: string[] }) {
  if (lines.length === 0) return null;
  return (
    <div className="my-lines">
      <h4>{title}</h4>
      {lines.map((text, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: 같은 글을 두 번 냈을 수 있고 차례는 바뀌지 않는다
        <p key={i} lang={langOf(text)}>
          {text}
        </p>
      ))}
    </div>
  );
}

/** 수업 전체에서 뜻을 편 횟수. 0 인 것은 빼고, 남는 것이 없으면 null. */
function peekCountsKo({ peekCounts }: LiveRecap): string | null {
  if (!peekCounts) return null;
  const { direct, before, review, other } = peekCounts;
  const counts = [
    ["문제를 푸는 동안 답이 든 뜻", direct],
    ["문제가 나오기 전에 답이 든 뜻", before],
    ["답한 뒤에 다시 본 뜻", review],
    ["답과 관계없는 뜻", other],
  ] as const;
  const some = counts.filter(([, count]) => count > 0);
  if (some.length === 0) return null;
  return `수업 중에 뜻을 펴 본 횟수: ${some.map(([ko, count]) => `${ko} ${count}번`).join(" · ")}`;
}
type TallyLine = [nameKo: string, countKo: string, moreKo?: string];
/** 셈의 한 묶음. 활동의 수와 누른 횟수는 단위가 달라 줄마다 하나씩 적는다. */
function Tally({
  title,
  lines,
  children,
}: {
  title: string;
  lines: TallyLine[];
  children?: ReactNode;
}) {
  return (
    <div className="tally">
      <h3>{title}</h3>
      {lines.map(([nameKo, countKo, moreKo]) => (
        <p key={nameKo}>
          {nameKo} <b>{countKo}</b>
          {moreKo ? <small> {moreKo}</small> : null}
        </p>
      ))}
      {children}
    </div>
  );
}
/** 선생님이 만든 연습의 줄. 견줄 답이 있던 것과 글로 쓴 것은 있는 때에만 적는다. */
const madeLinesOf = ({
  tried,
  same,
  other,
  noKey,
}: NonNullable<LiveRecap["made"]>): TallyLine[] => [
  ["해 본 연습", `${tried}개`],
  ...(same + other > 0
    ? ([
        ["선생님이 적은 답과 같은 답을 낸 횟수", `${same}번`],
        ["다른 답을 낸 횟수", `${other}번`],
      ] satisfies TallyLine[])
    : []),
  ...(noKey > 0
    ? ([["글로 쓴 연습", `${noKey}개`]] satisfies TallyLine[])
    : []),
];
/**
 * 이야기 확인과 더 푼 묶음의 셈. 활동마다 마지막 결과로 센다. 선생님이 만든 물음처럼 앱이 채점하지 않는 것은 남는 수로 적는다.
 * taught 는 도움을 받고 맞힌 것(aided)에서 갈라 적을, 배운 것만으로 맞힌 문제의 수다. 갈라 적지 않으면 null 이다.
 */
const tallyLinesOf = (tally: LiveTally, taught: number | null): TallyLine[] => {
  const { tried, unaided, aided, missed } = tally;
  const unmarked = unmarkedIn(tally);
  return [
    ["풀어 본 문제", `${tried}개`],
    ["스스로 답한 문제", `${unaided}개`],
    ...(taught === null
      ? []
      : ([["배우고 나서 맞힌 문제", `${taught}개`]] satisfies TallyLine[])),
    ["도움을 받고 맞힌 문제", `${aided - (taught ?? 0)}개`],
    ["아직 못 푼 문제", `${missed}개`],
    ...(unmarked > 0
      ? ([
          ["맞고 틀림을 매기지 않은 문제", `${unmarked}개`],
        ] satisfies TallyLine[])
      : []),
  ];
};
/**
 * 셈. 앱이 맞고 틀림을 본 활동, 선생님이 만든 연습, 수업 전체의 것을 갈라 적는다. 앞의 '틀린 답 0번'이 수업 전체의 말로 읽히지 않게 한다.
 * notDone 은 아래의 '아직 못 푼 활동'과 '하다가 만 활동'을 더한 수다. 지난 기록에 없는 칸은 줄을 두지 않는다.
 */
function Totals({
  recap,
  notDone,
  isLong,
}: {
  recap: LiveRecap;
  notDone: number;
  isLong: boolean;
}) {
  const wording = useWording();
  const { totals, items, made, retried, base, practices = [] } = recap;
  const countsKo = peekCountsKo(recap);
  const rights = rightsOf(items);
  const peekOnly = rights.filter(isPeekOnly).length;
  const saidFirst = rights.filter(isSaidFirst).length;
  const taught = rights.filter(isTaught).length;
  const groups = groupsIn(recap, items) ?? [];
  const taughtOf = (kind: RecapGroup<unknown>["kind"], no?: number) =>
    isLong
      ? taughtIn(
          groups.find((g) => g.kind === kind && g.practice?.no === no)?.items ??
            [],
          items,
        )
      : null;
  const aidedKo = [
    peekOnly > 0 ? `이 가운데 ${peekOnly}개는 뜻을 펴 보고 답했어요.` : "",
    saidFirst > 0 && !isLong
      ? `이 가운데 ${saidFirst}개는 답이 든 문장의 말이 선생님 말이나 종이에 나온 뒤에 답한 것이에요.`
      : "",
  ]
    .filter(Boolean)
    .join(" ");
  // '모르겠어요'는 만든 연습과 쓰기에서 누른 것도 센 수라, 앱이 맞고 틀림을 본 활동에 두지 않는다
  const whole: TallyLine[] = [
    ["끝내지 못한 활동", `${notDone}개`],
    ["'모르겠어요'를 누른 횟수", `${totals.dontKnow}번`],
  ];
  if (retried !== undefined)
    whole.push(["도움 뒤에 다시 해 본 횟수", `${retried}번`]);
  return (
    <section className="part part-totals" aria-label="셈">
      <Tally
        title="앱이 맞고 틀림을 본 활동"
        lines={[
          ["스스로 답한 활동", `${totals.unaided}개`],
          ...(isLong
            ? ([["배우고 나서 맞힌 활동", `${taught}개`]] satisfies TallyLine[])
            : []),
          [
            "도움을 받고 맞힌 활동",
            `${totals.aided - (isLong ? taught : 0)}개`,
            aidedKo,
          ],
          ["틀린 답을 낸 횟수", `${totals.wrong}번`],
        ]}
      >
        <p>
          <small>
            '스스로 답한 활동'은 그 문제에서 도움 없이 답을 냈다는 뜻이에요. 그
            내용을 다 익혔다는 뜻은 아니에요.
            {isLong
              ? " '배우고 나서 맞힌 활동'은 선생님과 글을 배운 뒤에 힌트 없이 맞힌 것이고, '도움을 받고 맞힌 활동'은 푸는 동안 설명을 듣거나 뜻을 보고 맞힌 것이에요."
              : null}
          </small>
        </p>
      </Tally>
      {base && base.check.tried > 0 ? (
        <Tally
          title={wording(GROUP_KO.check)}
          lines={tallyLinesOf(base.check, taughtOf("check"))}
        />
      ) : null}
      {hasNoCheck(recap) ? (
        <Tally title={wording(GROUP_KO.check)} lines={[]}>
          <p>{wording("이야기 확인은 하지 않았어요.")}</p>
        </Tally>
      ) : null}
      {practices.map(({ no, storyTitle, size, tally, isStopped }) => (
        <Tally
          key={no}
          title={practiceKo(storyTitle)}
          lines={
            tally.tried > 0 ? tallyLinesOf(tally, taughtOf("practice", no)) : []
          }
        >
          {isStopped || tally.tried === 0 ? (
            <p>
              <small>{solvedKo(tally.tried, size)}</small>
            </p>
          ) : null}
        </Tally>
      ))}
      {made && made.tried > 0 ? (
        <Tally title="선생님이 만든 연습" lines={madeLinesOf(made)}>
          <p>
            <small>앱이 맞고 틀림을 매기지 않았어요.</small>
          </p>
        </Tally>
      ) : null}
      <Tally title="수업 전체에서" lines={whole}>
        {countsKo ? <p>{countsKo}</p> : null}
        {tapLinesOf(recap).map((ko) => (
          <p key={ko}>
            <small>{ko}</small>
          </p>
        ))}
      </Tally>
    </section>
  );
}

const practiceKo = (storyTitle: string) =>
  `${GROUP_KO.practice}: ${storyTitle}`;
/** 펼치면 보이는 자세한 기록. */
export function Recap({
  recap,
  trail = [],
  isLong = false,
}: {
  recap: LiveRecap;
  /** 펴 본 뜻의 영어 문장을 찾을 지나온 걸음. */
  trail?: readonly LiveTrailItem[];
  /** 긴 글의 수업인가. */
  isLong?: boolean;
}) {
  const wording = useWording();
  const { items, words, left, asks = [] } = recap;
  const { talks, tapped } = saidPartsOf(
    talksBesideAsks(recap.talks, asks),
    trail,
  );
  const unfinished = leftOf(recap);
  // items 는 입력마다 하나라, 한 활동에서 여러 번 냈으면 여럿이다
  const did = didItemsOf(items, trail);
  // 자리를 적은 기록이면 갈래마다 한 덩이, 지난 기록이면 '한 활동' 한 덩이다
  const groups = groupsIn(recap, did)
    ?.filter((g) => g.items.length > 0)
    .map(({ kind, practice, items: all }) => ({
      key: practice ? `${kind}${practice.no}` : kind,
      title: practice
        ? practiceKo(practice.storyTitle)
        : wording(GROUP_KO[kind]),
      items: all,
    })) ?? [{ key: "all", title: "한 활동", items: did }];
  return (
    <div className="recap">
      <Totals
        recap={recap}
        notDone={left.length + unfinished.length}
        isLong={isLong}
      />
      <div className="column">
        {groups.map(({ key, title, items: all }) => (
          <Part
            key={key}
            name="read"
            title={title}
            icon={<Book />}
            count={new Set(all.map((i) => i.deskId)).size}
          >
            {all.map((item) => {
              const result = resultOf(item, isLong);
              const writtenKo = writtenKoOf(item);
              const { turn, peekedBefore } = item;
              const opened = [
                ["문제를 푸는 동안", peekedEnOf(item, trail)],
                [
                  "문제가 나오기 전에",
                  peekedEnOf({ turn, peeked: peekedBefore }, trail),
                ],
              ] as const;
              return (
                <p key={`${item.turn}:${item.deskId}`}>
                  {item.askKo}
                  {item.childText ? (
                    <span className="my-text">
                      <small>내가 낸 것</small>{" "}
                      <b lang={langOf(item.childText)}>{item.childText}</b>
                    </span>
                  ) : null}
                  {writtenKo ? <span className="from">{writtenKo}</span> : null}
                  {result ? (
                    <span className={`from result-${result.name}`}>
                      {result.ko}
                    </span>
                  ) : null}
                  {item.madePick ? (
                    <span className="from">{MADE_KO[item.madePick]}</span>
                  ) : null}
                  {hasPriorHelp(item) ? (
                    <span className="from">앞에서 한 번 다룬 문장이에요</span>
                  ) : null}
                  {item.noReply ? (
                    <span className="from">{NO_REPLY_KO}</span>
                  ) : null}
                  {opened.map(([whenKo, en]) =>
                    en.length > 0 ? (
                      <span key={whenKo}>
                        {whenKo} 펴 본 뜻: <i lang="en">{en.join(" / ")}</i>
                      </span>
                    ) : null,
                  )}
                </p>
              );
            })}
          </Part>
        ))}
      </div>
      <div className="column">
        <Part
          name="made"
          title="새 낱말"
          icon={<Pencil />}
          count={words.length}
        >
          {words.map(({ word, ko, story, activity }) => (
            <p key={word}>
              <b lang="en">{word}</b> {ko}
              <span>
                {wording("이야기에")} {story}번, 내가 한 활동에 {activity}번
                나왔어요
              </span>
            </p>
          ))}
        </Part>
        <Part
          name="asked"
          title="선생님께 보낸 말"
          icon={<Ask />}
          count={talks.length}
        >
          {talks.map((text, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: 같은 말을 두 번 썼을 수 있고 차례는 바뀌지 않는다
            <p key={i}>{text}</p>
          ))}
        </Part>
        {asks.length > 0 ? (
          <Part name="asked" title={ASKS_KO} icon={<Ask />} count={asks.length}>
            {asks.map(({ turn, text, from, noReply }) => (
              <p key={turn}>
                {text}
                {ASK_FROM_KO[from] ? <span>{ASK_FROM_KO[from]}</span> : null}
                {noReply ? <span className="from">{NO_REPLY_KO}</span> : null}
              </p>
            ))}
          </Part>
        ) : null}
        {tapped.length > 0 ? (
          <Part
            name="asked"
            title={TAPPED_KO}
            icon={<Ask />}
            count={tapped.length}
          >
            {tapped.map((text, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: 같은 말을 두 번 눌렀을 수 있고 차례는 바뀌지 않는다
              <p key={i}>{text}</p>
            ))}
          </Part>
        ) : null}
        <Part
          name="again"
          title="아직 못 푼 활동"
          icon={<Retry />}
          count={left.length}
        >
          {left.map((text, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: 같은 물음이 두 번 남았을 수 있고 차례는 바뀌지 않는다
            <p key={i}>{text}</p>
          ))}
        </Part>
        {unfinished.length > 0 ? (
          <Part
            name="unfinished"
            title="하다가 만 활동"
            icon={<Retry />}
            count={unfinished.length}
          >
            {unfinished.map(({ deskId, askKo, state }) => (
              <p key={deskId}>
                {askKo}
                <span>{LEFT_KO[state]}</span>
              </p>
            ))}
          </Part>
        ) : null}
      </div>
    </div>
  );
}

function Part({
  name,
  title,
  icon,
  count,
  children,
}: {
  name: string;
  title: string;
  icon: ReactNode;
  count: number;
  children: ReactNode;
}) {
  return (
    <section className={`part part-${name}`}>
      <h3>
        {icon}
        {title}
        {count > 0 ? <span className="total">모두 {count}개</span> : null}
      </h3>
      {count === 0 ? <p className="is-none">없어요.</p> : children}
    </section>
  );
}
