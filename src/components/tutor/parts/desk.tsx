import { type ReactNode, useEffect, useRef, useState } from "react";
import { hasQuestion, QuestionBox } from "../question";
import { slipOf } from "../slip";
import { WordSlips } from "../story";
import { Back } from "./icons";
import { isTaskOpen, type Paper } from "./player";
import { ListenLine } from "./stages/english";
import type { StageProps } from "./stages/paper-props";
import { labelOf, STAGES } from "./stages/table";
import type { SayLine } from "./types";

/** 책상과 그 위의 종이 한 장. 앞 종이들은 뒤에 가장자리만 보인다. */
export function Desk({
  behind,
  note,
  isOld,
  base,
  onBase,
  foot,
  ...props
}: StageProps & {
  /** 뒤에 물러나 있는 종이의 수. */
  behind: number;
  /** 종이 머리의 꼬리표(잠깐 보는 종이, 방법을 바꿨어요, 하던 것 …). */
  note: string | null;
  isOld: boolean;
  /** 물음의 곁길에 있을 때, 아래에 그대로 남아 있는 하던 종이. */
  base?: Paper;
  onBase: () => void;
  foot?: ReactNode;
}) {
  const { paper, isLocked } = props;
  const { stage, solo } = paper;
  const { Body } = STAGES[stage.kind];
  const isQuestion = hasQuestion(paper);
  const slip = slipOf(stage);
  const isRecap = stage.kind === "recap" && !stage.of;
  const isSample = isRecap && props.play.sampleKo;
  // 준비된 예시 기록은 종이의 머리에서 밝힌다. 종이를 밀어도 그대로 보인다
  const label = isSample
    ? "준비된 예시 기록이에요. 실제로 한 것이 아니에요."
    : labelOf(stage);
  const isOpen = isTaskOpen(props.play, paper);
  const labelKo = isOpen ? slip?.labelKo : "지나온 할 일";
  return (
    <div className="desk" data-flip="desk" data-flip-size="keep">
      {base ? (
        <button type="button" className="base-tab" onClick={onBase}>
          <Back />
          <span>
            하던 것 <b>{labelOf(base.stage)}</b>
          </span>
        </button>
      ) : null}
      <div className="pile-of-paper">
        {behind > 1 ? <i className="under under-2" aria-hidden="true" /> : null}
        {behind > 0 || base ? (
          <i className="under under-1" aria-hidden="true" />
        ) : null}
        <article
          key={`${paper.key}:${isOld}`}
          className={[
            `paper kind-${stage.kind}`,
            isOld && "is-old",
            solo && "is-solo",
            paper.isSameText && "is-quiet",
            isQuestion && "has-question",
            isSample && "is-sample",
          ]
            .filter(Boolean)
            .join(" ")}
          data-paper={paper.id}
          tabIndex={-1}
          aria-label={label}
        >
          <i className="tape" aria-hidden="true" />
          <header className="paper-head">
            <h2>{solo ? "혼자 해 보기" : label}</h2>
            {solo ? (
              <span className="count">
                <span className="steps" aria-hidden="true">
                  {Array.from({ length: solo.total }, (_, i) => (
                    <i
                      // biome-ignore lint/suspicious/noArrayIndexKey: 문항의 차례는 바뀌지 않는다
                      key={i}
                      className={
                        i + 1 < solo.index
                          ? "is-done"
                          : i + 1 === solo.index
                            ? "is-now"
                            : undefined
                      }
                    />
                  ))}
                </span>
                {solo.total}문제 가운데 {solo.index}번째
              </span>
            ) : null}
            {note ? <span className="tag">{note}</span> : null}
          </header>
          <div className="paper-main">
            {isRecap ? <TrialNote isSample={Boolean(isSample)} /> : null}
            {slip ? (
              <p
                className={[
                  "question-slip",
                  isOpen ? slip.labelKo && "is-goal" : "is-past",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                {labelKo ? <small>{labelKo}</small> : null}
                {slip.text}
              </p>
            ) : null}
            <Scroll>
              <Body {...props} />
              {paper.together ? (
                <Together id={paper.key} line={paper.together} />
              ) : null}
            </Scroll>
            {paper.story ? (
              <div className="margin-words">
                <WordSlips
                  paper={paper}
                  onAskWord={props.onAskWord}
                  isLocked={isLocked}
                />
              </div>
            ) : null}
            {isQuestion ? <QuestionBox {...props} /> : null}
            {foot ? <footer className="paper-foot">{foot}</footer> : null}
          </div>
        </article>
      </div>
    </div>
  );
}

/** 마무리의 종이가 무엇을 모은 것인지. 종이를 밀어도 그대로 보이고, 한 사람의 수업 기록으로 읽히지 않게 한다. */
const TrialNote = ({ isSample }: { isSample: boolean }) => (
  <p className="trial-note">
    <b>시안 체험 기록</b>{" "}
    <span>
      {isSample
        ? "정해 둔 답으로 여러 장면을 지나왔어요."
        : "여러 장면에서 눌러 본 것을 모았어요."}{" "}
      한 사람의 수업 기록이 아니에요.
    </span>
  </p>
);

/** 맞게 하지 못해 선생님이 보여 준 바른 문장. 학습자가 낸 글과 다른 쪽지에 적는다. */
function Together({ id, line }: { id: string; line: SayLine }) {
  const card = useRef<HTMLElement>(null);
  // 종이가 짧으면 이 쪽지가 보이는 데까지 종이 안에서만 내린다
  useEffect(() => {
    const body = card.current?.closest(".paper-body");
    if (!body) return;
    // 선생님의 말이 길어지며 종이가 낮아져도 다시 맞춘다
    const watch = new ResizeObserver(() =>
      body.scrollTo({ top: body.scrollHeight }),
    );
    watch.observe(body);
    return () => watch.disconnect();
  }, []);
  return (
    <section className="together" ref={card}>
      <h3>선생님과 같이 본 문장</h3>
      <ListenLine id={`together:${id}`} en={line.en ?? ""} ko={line.ko} />
    </section>
  );
}

/** 이만큼(px) 넘게 가려 있으면 아래에 더 있다고 알린다. */
const MORE_FROM = 20;
/** '아래에 더 있어요'가 덮는 높이(px). */
const MORE_HEIGHT = 64;
/** 화면이 스스로 민 자리(민 뒤)와 그 전의 자리. */
type Pushed = { from: number; to: number };
/**
 * 판정 도장이 그 안내에 덮이면 도장이 보이는 데까지 종이 안에서만 민다.
 * 선생님의 말이 길어져 종이가 낮아진 때에 민 것은, 종이가 다시 커지면 되돌려 잰다(그대로 두면 카드의 윗부분이 쪽지 아래로 들어간 채 남는다).
 */
function showStamp(body: HTMLElement, pushed: { current: Pushed | null }) {
  const was = pushed.current;
  if (was && Math.abs(body.scrollTop - was.to) <= 1) body.scrollTop = was.from;
  pushed.current = null;
  const stamp = body.querySelector(".stamp")?.getBoundingClientRect();
  if (!stamp?.height) return;
  const left = body.scrollHeight - body.scrollTop - body.clientHeight;
  const over =
    stamp.bottom - (body.getBoundingClientRect().bottom - MORE_HEIGHT);
  if (left <= 1 || over <= 0) return;
  const from = body.scrollTop;
  body.scrollTop += over;
  pushed.current = { from, to: body.scrollTop };
}

/** 종이의 내용. 다 보이지 않으면 아래에 더 있다는 것을 글자로 알린다. */
function Scroll({ children }: { children: ReactNode }) {
  const body = useRef<HTMLDivElement>(null);
  const [hasMore, setHasMore] = useState(false);
  const stamp = useRef<Element | null>(null);
  const pushed = useRef<Pushed | null>(null);
  // 도장이 새로 찍힌 때에만 본다. 그 뒤에 학습자가 민 자리는 건드리지 않는다
  useEffect(() => {
    const now = body.current?.querySelector(".stamp") ?? null;
    if (body.current && now && now !== stamp.current)
      showStamp(body.current, pushed);
    stamp.current = now;
  });
  useEffect(() => {
    const node = body.current;
    if (!node) return;
    const measure = () =>
      setHasMore(
        node.scrollHeight - node.scrollTop - node.clientHeight > MORE_FROM,
      );
    const watch = new ResizeObserver(() => {
      showStamp(node, pushed);
      measure();
    });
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
