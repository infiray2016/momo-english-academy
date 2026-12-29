// 기본 수업을 마친 뒤에 책상에 놓이는 종이 둘(13절 C333): 더 풀 이야기를 고르는 종이와, 선생님께 질문하는 종이.
// 열고 닫는 것은 화면의 상태라 서버를 부르지 않는다. 고르거나 보낸 때에만 부른다.
import {
  type ReactNode,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type {
  LiveAfter,
  LivePracticeFrom,
  LiveView,
} from "@/core/tutor/reading/contract";
import { MAX_TALK } from "./papers";
import { STORY } from "./past-lesson";
import { Scroll } from "./recap";
import { asText, useWording, type Wording } from "./wording";

export type AfterKind = "more" | "ask";
export const AFTER_KO: Record<AfterKind, string> = {
  more: "문제 더 풀기",
  ask: "선생님께 질문하기",
};
/** 아이가 연 종이. 차례가 바뀌면 지난 것이 된다. */
export type AfterChoice = { turn: number; kind: AfterKind };
/** 지금 책상에 놓일 종이. 고르는 쪽지가 펴질 자리에만 있고, 선생님의 응답을 기다리는 동안과 차례가 바뀐 뒤에는 없다. */
export function afterKindOf(
  { phase, turn, after }: Pick<LiveView, "phase" | "turn" | "after">,
  choice: AfterChoice | null,
  /** 끝내기를 고르는 쪽지가 펴질 때인가. */
  isChoosing: boolean,
): AfterKind | null {
  if (!isChoosing || phase !== "child" || !after || choice?.turn !== turn)
    return null;
  return choice.kind === "more" && !after.more ? null : choice.kind;
}

/** 두 종이의 틀. 시안의 종이와 같은 모양이다. */
function AfterPaper({
  kind,
  slip,
  guide,
  foot,
  children,
}: {
  kind: AfterKind;
  slip: ReactNode;
  /** 물음 아래의 안내. 밀리는 자리 밖에 있어, 아래의 것을 밀어도 잘리지 않는다. */
  guide?: ReactNode;
  foot: ReactNode;
  children: ReactNode;
}) {
  const paper = useRef<HTMLElement>(null);
  // 글 칸이 아니라 종이에 초점을 둔다. 글 칸에 두면 자판이 올라와 예시 카드를 가린다
  useLayoutEffect(() => paper.current?.focus({ preventScroll: true }), []);
  return (
    <div className="desk" data-flip="desk" data-flip-size="keep">
      <div className="pile-of-paper">
        <i className="under under-1" aria-hidden="true" />
        <article
          ref={paper}
          className={`paper after-paper after-${kind}`}
          tabIndex={-1}
          aria-label={AFTER_KO[kind]}
        >
          <i className="tape" aria-hidden="true" />
          <header className="paper-head">
            <h2>{AFTER_KO[kind]}</h2>
          </header>
          <div className="paper-main">
            <p className="question-slip">{slip}</p>
            {guide}
            <Scroll>{children}</Scroll>
            <footer className="paper-foot">{foot}</footer>
          </div>
        </article>
      </div>
    </div>
  );
}
const BackButton = ({ onBack }: { onBack: () => void }) => (
  <button type="button" className="plain-button after-back" onClick={onBack}>
    돌아가기
  </button>
);

const SIDES = [
  { from: "same", ko: "지금 읽은 이야기로 더 연습하기" },
  { from: "new", ko: "새로운 짧은 이야기로 도전하기" },
] as const satisfies { from: LivePracticeFrom; ko: string }[];
/** 어느 이야기인지 알리는 한 줄. 새 이야기를 고를 수 없으면 읽을 것이 남은 것처럼 보이므로 적지 않는다. */
const storyLineOf = (
  from: LivePracticeFrom,
  isBlocked: boolean,
  title: string,
  newKo: string,
) => {
  if (from === "same")
    return (
      <span className="more-story" lang="en">
        {title}
      </span>
    );
  return isBlocked ? null : <span className="more-story">{newKo}</span>;
};
/** 더 풀 이야기를 고르는 종이. 한쪽을 권하지만 두 쪽의 크기와 무게는 같다. */
export function MorePaper({
  more,
  storyTitle = STORY.title,
  namesKo,
  isLocked,
  onPick,
  onBack,
}: {
  more: NonNullable<LiveAfter["more"]>;
  /** 이 수업에서 배운 글의 제목. */
  storyTitle?: string;
  /** 두 쪽의 이름(LiveLessonInfo.practiceKo). 34단어 수업에는 주지 않고, 그때는 지금의 이름 그대로다. */
  namesKo?: Record<LivePracticeFrom, string>;
  isLocked: boolean;
  onPick: (from: LivePracticeFrom) => void;
  onBack: () => void;
}) {
  // 6단계 수업의 새 글에는 이야기와 비문학이 섞여 있어, 이야기 수업에서도 '글'이라고 한다
  const wording: Wording = namesKo ? asText : (ko) => ko;
  return (
    <AfterPaper
      kind="more"
      slip={wording("어떤 이야기로 해 볼까요?")}
      foot={<BackButton onBack={onBack} />}
    >
      <div className="more-sides">
        {SIDES.map(({ from, ko }) => {
          const { count, blockedKo } = more[from];
          const isBlocked = blockedKo !== null || count === 0;
          const isBest = !isBlocked && more.recommend === from;
          return (
            <button
              key={from}
              type="button"
              className="more-side"
              disabled={isLocked || isBlocked}
              onClick={() => onPick(from)}
            >
              <b>{namesKo?.[from] ?? ko}</b>{" "}
              {storyLineOf(
                from,
                isBlocked,
                storyTitle,
                wording("처음 보는 짧은 이야기예요."),
              )}{" "}
              {isBlocked ? (
                <span>{blockedKo}</span>
              ) : (
                <span className="more-count">{count}문제</span>
              )}{" "}
              {isBest ? (
                <span className="more-best">
                  <em>추천</em> {more.whyKo}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    </AfterPaper>
  );
}

/** 글 칸을 떠난 뒤 예시 카드를 다시 펴기까지 두는 시간(ms). 바로 펴면 누르려던 '보내기'가 움직인다(app.tsx 의 BLUR_MS 와 같다). */
const BLUR_MS = 300;
/** 선생님께 질문하는 종이. 카드는 칸을 채우기만 하고, 보내는 것은 '보내기'뿐이다. */
export function AskPaper({
  cards,
  text,
  isLocked,
  onCard,
  onText,
  onSend,
  onBack,
}: {
  cards: readonly string[];
  /** '선생님께 쓰기' 칸과 같은 글이다. 화면이 들고 있어 종이를 닫아도 남는다. */
  text: string;
  isLocked: boolean;
  onCard: (card: string) => void;
  onText: (text: string) => void;
  onSend: (text: string) => void;
  onBack: () => void;
}) {
  const wording = useWording();
  const [isTyping, setIsTyping] = useState(false);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const guide = useId();
  const send = () => {
    if (!isLocked && text.trim()) onSend(text.trim());
  };
  return (
    <AfterPaper
      kind="ask"
      slip={wording("이야기에서 궁금한 것을 물어봐요.")}
      guide={
        <p id={guide} className="ask-guide">
          {cards.length > 0
            ? "카드를 누르면 아래 칸에 적혀요. 고쳐서 보내도 돼요."
            : "아래 칸에 우리말로 적어도 돼요."}
        </p>
      }
      foot={
        <>
          <form
            className="type-row"
            onSubmit={(event) => {
              event.preventDefault();
              send();
            }}
          >
            <textarea
              value={text}
              rows={2}
              maxLength={MAX_TALK}
              autoComplete="off"
              readOnly={isLocked}
              placeholder="여기에 적어요"
              aria-label="선생님께 물어볼 말"
              onFocus={() => {
                window.clearTimeout(timer.current);
                setIsTyping(true);
              }}
              onBlur={() => {
                timer.current = window.setTimeout(
                  () => setIsTyping(false),
                  BLUR_MS,
                );
              }}
              onChange={(event) =>
                onText(event.target.value.replace(/\n/g, " "))
              }
              onKeyDown={(event) => {
                if (event.key !== "Enter" || event.nativeEvent.isComposing)
                  return;
                event.preventDefault();
                send();
              }}
            />
            <button
              type="submit"
              className="ink"
              disabled={isLocked || !text.trim()}
            >
              보내기
            </button>
          </form>
          <BackButton onBack={onBack} />
        </>
      }
    >
      <div className="ask-examples" data-typing={isTyping ? "" : undefined}>
        {cards.length > 0 ? (
          <ul aria-labelledby={guide}>
            {cards.map((card) => (
              <li key={card}>
                <button
                  type="button"
                  className="ask-example"
                  aria-pressed={card === text}
                  disabled={isLocked}
                  onClick={() => onCard(card)}
                >
                  {card}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </AfterPaper>
  );
}
