import type { ReactNode } from "react";
import { Fragment, useLayoutEffect, useRef, useState } from "react";
import {
  type Did,
  FROM_LABEL,
  type From,
  MIC_NOTE,
  type TaskLine,
  tasksOf,
  textsOf,
} from "../did";
import { Ask, Book, Down, Pencil, Retry } from "../icons";
import type { Play } from "../player";
import { scenes } from "../scenes";
import { ListenLine } from "./english";
import type { StageProps } from "./paper-props";

/** 한 묶음에 적어도 보일 줄의 수. 넘으면 나중에 한 것을 보이고, 나머지는 단추를 눌러 펼친다. */
const MIN_LINES = 2;
type Of<K extends Did["kind"]> = Extract<Did, { kind: K }>;
/** 어느 장면에서 한 일인지. 장면마다 가상 학습자가 다르므로 한 사람의 이야기로 이어 읽히지 않게 줄마다 붙인다. */
function At({ at }: { at: string | undefined }) {
  const scene = scenes.find((s) => s.id === at);
  return (
    <small className="at">
      {scene ? `${scene.no}번 ${scene.titleKo}` : "검증용 기록"}
    </small>
  );
}

/** 도움을 받아 낸 문장인가. */
const isAssisted = ({ from }: { from: From[] }) =>
  from.some((f) => f === "helped" || f === "hinted");
/** 접힌 줄 가운데 도움을 받았거나 다시 해 본 것의 수를 글로 적는다. */
const counted = <T,>(list: T[], names: [string, (item: T) => boolean][]) =>
  names.flatMap(([name, isIt]) => {
    const n = list.filter(isIt).length;
    return n > 0 ? [`${name} ${n}`] : [];
  });

/** 수업 마무리. 그 수업의 기록에 있는 것만 그대로 적고, 없는 묶음은 비어 있다고 적는다. */
export function RecapPaper({ paper, play, isRoomy }: StageProps) {
  const root = useRef<HTMLDivElement>(null);
  const [fitting, setFitting] = useState(play.did.length);
  const lines = isRoomy ? Math.max(MIN_LINES, fitting) : MIN_LINES;
  // 자리가 넉넉하면 다 펴 보고, 종이를 넘치면 넘치지 않을 때까지 한 줄씩 접는다
  useLayoutEffect(() => {
    const body = root.current?.closest(".paper-body");
    if (!isRoomy || !body || lines <= MIN_LINES) return;
    if (body.scrollHeight > body.clientHeight + 1) setFitting(lines - 1);
  }, [isRoomy, lines]);
  if (paper.stage.kind !== "recap") return null;
  if (paper.stage.of === "solo") return <SoloLook play={play} />;
  const only = <K extends Did["kind"]>(kind: K) =>
    play.did.filter((d): d is Of<K> => d.kind === kind);
  const texts = textsOf(play.did);
  const lookedFor = play.did.filter(
    (d): d is Of<"found"> | Of<"together"> =>
      d.kind === "found" || d.kind === "together",
  );
  const solo = only("solo").length;
  const unheard = only("unheard");
  const own = play.did.filter(
    (d): d is Of<"made"> | Of<"said"> => d.kind === "made" || d.kind === "said",
  );
  const sentences = own.filter((d) => !isMisheard(d));
  const misheard = own.filter(isMisheard);
  const hasMic = sentences.some(isByMic);
  return (
    <div className="recap" ref={root}>
      <div className="column">
        <Part
          title="글에서 해 본 것"
          name="read"
          icon={<Book />}
          items={lookedFor}
          more={texts.length + (solo > 0 ? 1 : 0)}
          noteOf={(hidden) =>
            counted(hidden, [
              ["다시 해 본 것", (d) => d.kind === "found" && d.isAgain],
              ["선생님과 같이 본 것", (d) => d.kind === "together"],
            ])
          }
          head={
            <>
              {texts.map(({ title, at, facts }) => (
                <p key={`${at}:${title}`}>
                  <b lang="en">{title}</b> <At at={at} />
                  <span>
                    <Facts list={facts} />
                  </span>
                </p>
              ))}
              {solo > 0 ? (
                <p>
                  혼자 해 보기에서 {solo}문제를 냈어요.{" "}
                  <At at={only("solo")[0].at} />
                </p>
              ) : null}
            </>
          }
        >
          {(d) => (
            <p key={`${d.at}:${d.kind}:${d.text}`} className="found">
              {d.text} <At at={d.at} />
              <span lang="en">{d.en}</span>
              {d.kind === "together" ? (
                <small>선생님과 같이 봤어요</small>
              ) : d.isAgain ? (
                <small>다시 읽고 찾았어요</small>
              ) : null}
            </p>
          )}
        </Part>
        <Part
          title="연습하며 해 본 것"
          name="again"
          icon={<Retry />}
          items={tasksOf(play.did)}
          lines={lines}
          noteOf={(hidden) =>
            counted(hidden, [
              ["힌트를 본 것", (t) => t.isHinted],
              ["다시 해 본 것", (t) => t.isAgain],
            ])
          }
        >
          {(task) => <TaskRow key={`${task.at}:${task.key}`} task={task} />}
        </Part>
      </div>
      <div className="column">
        <Part
          title="만들거나 답한 문장"
          name="made"
          icon={<Pencil />}
          items={sentences}
          lines={lines}
          noteOf={(hidden) => counted(hidden, [["도움을 받은 것", isAssisted]])}
          hasFoot={misheard.length > 0 || unheard.length > 0}
          foot={
            <>
              {hasMic ? (
                <p className="mic-note">
                  <small>{MIC_NOTE}</small>
                </p>
              ) : null}
              <MicLog misheard={misheard} unheard={unheard} />
            </>
          }
        >
          {(d) => (
            <Line
              key={`${d.at}:${d.kind}:${d.text}`}
              id={`${d.at}:${d.kind}:${d.text}`}
              at={d.at}
              en={d.text}
              from={d.from}
              isMock={isByMic(d)}
            />
          )}
        </Part>
        <Part
          title="선생님에게 직접 물어본 것"
          name="asked"
          icon={<Ask />}
          items={only("asked")}
        >
          {(d) => (
            <p key={`${d.at}:${d.text}`}>
              {d.text} <At at={d.at} />
            </p>
          )}
        </Part>
      </div>
    </div>
  );
}

/** 마이크가 남긴 것 가운데 문장으로 셀 수 없는 것. 문장 목록과 갈라 적고, 틀리게 받아 적힌 글을 본보기처럼 들려주지 않는다. */
function MicLog({
  misheard,
  unheard,
}: {
  misheard: { text: string; at?: string }[];
  unheard: { at?: string }[];
}) {
  if (misheard.length === 0 && unheard.length === 0) return null;
  return (
    <div className="mic-log">
      {misheard.length > 0 ? (
        <p>
          <b>마이크가 받아 적은 말</b>{" "}
          {misheard.map(({ text, at }) => (
            <Fragment key={`${at}:${text}`}>
              <q lang="en">{text}</q> <At at={at} />{" "}
            </Fragment>
          ))}
          <small>잘 안 들린 곳이 있어요. 그래서 문장으로 세지 않았어요.</small>{" "}
          {MOCK}
        </p>
      ) : null}
      {/* 못 들은 말은 비워 둔다. 무슨 말이었을지 채우지 않는다 */}
      {unheard.length > 0 ? (
        <p>
          마이크에 소리가 안 들어온 때가 {unheard.length}번 있었어요. {MOCK}
          {[...new Set(unheard.map((d) => d.at))].map((at) => (
            <Fragment key={at}>
              {" "}
              <At at={at} />
            </Fragment>
          ))}
        </p>
      ) : null}
    </div>
  );
}

/** 한 일을 하나씩 늘어놓는다. 줄은 한 일과 한 일 사이에서 바뀌고, 저마다 앞에 점이 붙는다(첫 점은 모양 파일이 그린다). */
const Facts = ({ list }: { list: string[] }) =>
  list.map((fact, i) => (
    <Fragment key={fact}>
      {i > 0 ? " " : null}
      <span className="fact">
        {i > 0 ? "· " : null}
        {fact}
      </span>
    </Fragment>
  ));

/** 문제 하나에서 한 일. 힌트를 받은 것과 스스로 다시 한 것을 따로 적는다. */
function TaskRow({ task }: { task: TaskLine }) {
  const { title, at, isEn, tried, facts, isMock } = task;
  return (
    <p>
      <b lang={isEn ? "en" : undefined}>{title}</b> <At at={at} />
      <span>
        {tried ? (
          <>
            {tried.asKo} · <i lang="en">{tried.picks}</i> ·{" "}
          </>
        ) : null}
        <Facts list={facts} /> {isMock ? MOCK : null}
      </span>
    </p>
  );
}

/** 혼자 해 보기를 낸 뒤: 혼자 낸 답과, 선생님과 다시 본 문제를 갈라 보인다. 점수는 적지 않는다. */
function SoloLook({ play }: { play: Play }) {
  const all = Object.entries(play.soloSaid).map(([no, said]) => ({
    no: Number(no),
    ...said,
    isRight: play.soloRight[Number(no)],
  }));
  const isReviewed = ({ no }: { no: number }) => play.reviewed.includes(no);
  const groups = [
    {
      name: "alone",
      title: "혼자 낸 답",
      items: all.filter((s) => !isReviewed(s)),
    },
    {
      name: "with",
      title: "선생님과 다시 본 문제",
      items: all.filter(isReviewed),
    },
  ];
  return (
    <div className="solo-look">
      {groups.map(({ name, title, items }) => (
        <section key={name} className={`look look-${name}`}>
          <h3>{title}</h3>
          {items.length === 0 ? (
            <p className="is-none">
              {name === "with" ? "아직 없어요." : "모두 선생님과 다시 봤어요."}
            </p>
          ) : (
            items.map((s) => (
              <p key={s.no}>
                <span>
                  {s.no}. {s.askKo}
                </span>
                <b lang="en">{s.answer}</b>
                {name === "alone" && !s.isRight ? (
                  <small>같이 다시 보면 좋은 문제예요</small>
                ) : null}
              </p>
            ))
          )}
        </section>
      ))}
    </div>
  );
}

/** 한 묶음. 머리에 전체 수를 적고, 접힌 줄이 있으면 몇 개가 어떤 것인지 적은 단추로 펴고 접는다. */
function Part<T>({
  title,
  name,
  icon,
  items,
  lines = MIN_LINES,
  more = 0,
  noteOf,
  head,
  foot,
  hasFoot = false,
  children,
}: {
  title: string;
  name: string;
  icon: ReactNode;
  items: T[];
  /** 먼저 보일 줄의 수. */
  lines?: number;
  /** 접지 않고 늘 보이는 줄의 수. 전체 수에 더한다. */
  more?: number;
  /** 접힌 것 가운데 도움을 받았거나 다시 해 본 것. */
  noteOf?: (hidden: T[]) => string[];
  head?: ReactNode;
  foot?: ReactNode;
  /** 셀 것은 없어도 아래에 적을 것이 있는가. 그러면 '없어요'라고 적지 않는다. */
  hasFoot?: boolean;
  children: (item: T) => ReactNode;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const total = items.length + more;
  const hidden = items.slice(0, Math.max(0, items.length - lines));
  const notes = noteOf?.(hidden) ?? [];
  return (
    <section className={`part part-${name}`}>
      <h3>
        {icon}
        {title}
        {total > 0 ? <span className="total">모두 {total}개</span> : null}
      </h3>
      {total === 0 && !hasFoot ? <p className="is-none">아직 없어요.</p> : null}
      {head}
      {hidden.length > 0 ? (
        <div className="fold">
          <button
            type="button"
            className="unfold"
            aria-expanded={isOpen}
            onClick={() => setIsOpen(!isOpen)}
          >
            <Down />
            {isOpen ? "접기" : `${hidden.length}개 더 보기`}
          </button>
          {isOpen || notes.length === 0 ? null : (
            <span className="fold-note">
              {notes.map((note, i) => (
                <Fragment key={note}>
                  <span>
                    {note}
                    {i < notes.length - 1 ? " ·" : null}
                  </span>{" "}
                </Fragment>
              ))}
            </span>
          )}
        </div>
      ) : null}
      {(isOpen ? items : items.slice(hidden.length)).map(children)}
      {foot}
    </section>
  );
}

/** 글로 답하지 않고 마이크로 답한 말인가. */
const isByMic = (d: Did) => d.kind === "said" && !d.from.includes("typed");
/** 덜 들린 채 받아 적힌 말인가. 그 글이 학습자가 만든 문장이라고 볼 수 없다. */
const isMisheard = (d: Of<"made"> | Of<"said">) => d.from.includes("unsure");
/** 흉내 마이크의 판에서 고른 말이라는 꼬리표. 실제로 말한 기록으로 읽히지 않게 한다. */
const MOCK = <span className="from-mock">시안: 판에서 고른 말</span>;

/** 영어 한 줄과 그 출처. */
function Line({
  id,
  at,
  en,
  from,
  isMock,
}: {
  id: string;
  at: string | undefined;
  en: string;
  from: From[];
  isMock: boolean;
}) {
  return (
    <ListenLine
      id={id}
      en={en}
      tags={
        <>
          {from.map((f) => (
            <Fragment key={f}>
              <span className={`from from-${f}`}>{FROM_LABEL[f]}</span>{" "}
            </Fragment>
          ))}
          {isMock ? MOCK : null} <At at={at} />
        </>
      }
    />
  );
}
