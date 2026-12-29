import {
  type CSSProperties,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import { useSpeech } from "../voice/speech";
import { Sound, Stop } from "./icons";
import { faces, portraits } from "./images";
import { type Play, saidBeside, type VoiceLine } from "./player";
import type { TeacherState } from "./scene-types";
import type { Saying } from "./use-saying";

export type ShownState = TeacherState | "point";

/** 상태마다 쓰는 그림. 그림이 없으면 앱의 초상으로 돌아간다. */
const FACE: Record<ShownState, string> = {
  explain: "mina-explain-a",
  listen: "mina-listen",
  wait: "mina-wait",
  prepare: "mina-prepare",
  glad: "mina-glad",
  reroute: "mina-reroute",
  watch: "mina-watch",
  point: "mina-point",
};
const FACE_NAMES = Object.keys(faces);

/** 이름표에 함께 보일 말. 기다리는 동안에는 아무 말도 적지 않는다(재촉하지 않는다). */
const STATUS: Partial<Record<ShownState, string>> = {
  listen: "듣고 있어요",
  prepare: "보고 있어요",
  watch: "지켜보고 있어요",
};

/** 선생님 덩이: 상반신과 이름표, 그 옆이나 아래의 말. 수업 내내 같은 요소이고 자리와 크기만 바뀐다. */
export function TeacherSeat({
  nameKo,
  play,
  state,
  saying,
  lead,
  keep,
  need,
  isTaskOnPaper,
  isEarlyKept,
  children,
}: {
  /** 선생님의 이름(LiveView.teacherNameKo). 앱은 이름을 화면 소스에 적지 않는다. */
  nameKo: string;
  play: Play & { saidNameKo: string };
  state: ShownState;
  saying: Saying;
  /** 선생님의 말 대신 보일 한마디(물음 판을 막 열었을 때). */
  lead?: string;
  /** 좁은 띠에서 한 번에 보일 덩이의 수. 없으면 나온 말이 모두 남는다. */
  keep?: number;
  /** 이 차례의 말과 답 카드가 차지할 높이의 어림(px). 기둥에서 상반신의 크기를 정한다. */
  need: number;
  /** 할 일이 바로 아래 쪽지에 보이는가(휴대폰). 그러면 말풍선에는 적지 않고 소리로만 읽는다. */
  isTaskOnPaper: boolean;
  /** 말풍선에서 물러난 말이 종이에 적히는가(회화). 그러면 '앞의 말도 보기'를 두지 않는다. */
  isEarlyKept: boolean;
  children?: ReactNode;
}) {
  const { voice, pending } = play;
  // 회화에서는 학습자의 말이 종이에 적히므로 여기에 되풀이하지 않는다
  const said = saidBeside(play);
  const talk = useRef<HTMLDivElement>(null);
  // 새 말과 답 카드가 가려지지 않게 한다
  // biome-ignore lint/correctness/useExhaustiveDependencies: 말이 나올 때마다 맨 아래를 보인다
  useEffect(() => {
    const node = talk.current;
    node?.scrollTo({ top: node.scrollHeight });
  }, [voice.no, saying.count, saying.isDone]);
  const hasBubble =
    pending !== null || lead !== undefined || voice.say.length > 0;
  const isSpeaking = state !== "prepare" && !saying.isDone;
  return (
    <section
      className="seat"
      tabIndex={-1}
      aria-label={`${nameKo} 선생님`}
      style={{ "--need": `${need}px` } as CSSProperties}
    >
      <figure
        className="who"
        data-flip="who"
        data-teacher="mina"
        data-state={state}
      >
        <Bust
          state={state}
          beat={isSpeaking ? saying.count : null}
          no={voice.no}
        />
        <figcaption>
          <b>{`${nameKo} 선생님`}</b>
          <span role="status">
            {state === "listen" ? (
              <i className="mini-waves" aria-hidden="true">
                <i />
                <i />
                <i />
              </i>
            ) : null}
            {STATUS[state]}
          </span>
        </figcaption>
      </figure>
      <div className="talk" ref={talk}>
        {said ? (
          <p className="said" key={said}>
            <span>{play.saidNameKo}</span>
            {said}
          </p>
        ) : null}
        {hasBubble ? (
          <Bubble
            no={voice.no}
            say={voice.say.slice(0, saying.count)}
            isThinking={pending !== null}
            isSpeaking={isSpeaking}
            state={state === "point" ? "explain" : state}
            look={voice.state}
            lead={pending ? undefined : lead}
            keep={keep}
            isTaskOnPaper={isTaskOnPaper}
            isEarlyKept={isEarlyKept}
            onSkip={saying.isDone ? undefined : saying.skip}
          />
        ) : null}
        {children}
      </div>
    </section>
  );
}

function Bust({
  state,
  beat,
  no,
}: {
  state: ShownState;
  /** 말하는 중이면 몇째 덩이인지. */
  beat: number | null;
  no: number;
}) {
  const face = FACE[state];
  if (!faces[face])
    return (
      <div className="bust is-photo">
        <img className="is-on" src={portraits.mina} alt="" />
      </div>
    );
  // 입은 말이 나오는 동안만 움직인다. 덩이가 바뀔 때마다 다시 시작하게 이름을 번갈아 준다
  const mouth =
    state === "explain" && beat !== null ? `mouth-${(no + beat) % 2}` : "";
  return (
    <div className={`bust ${mouth}`}>
      <span className="rings" aria-hidden="true">
        <i />
        <i />
      </span>
      {FACE_NAMES.map((name) => (
        <img
          key={name}
          src={faces[name]}
          alt=""
          data-face={name.replace("mina-", "")}
          className={name === face ? "is-on" : undefined}
        />
      ))}
    </div>
  );
}

function Bubble({
  no,
  say,
  isThinking,
  isSpeaking,
  state,
  look,
  lead,
  keep,
  isTaskOnPaper,
  isEarlyKept,
  onSkip,
}: {
  no: number;
  say: VoiceLine[];
  isThinking: boolean;
  isSpeaking: boolean;
  state: TeacherState;
  look: TeacherState;
  lead?: string;
  keep?: number;
  isTaskOnPaper: boolean;
  isEarlyKept: boolean;
  onSkip?: () => void;
}) {
  const { playing, readAll } = useSpeech();
  const [openNo, setOpenNo] = useState(-1);
  const isAll = keep === undefined || openNo === no;
  const seen = isTaskOnPaper ? say.filter((l) => !l.slipKo) : say;
  const from = isAll ? 0 : Math.max(0, seen.length - keep);
  const key = `say:${no}`;
  const isPlaying = playing === key;
  // 영어 줄은 줄마다 듣는 단추가 있어, 모두 영어면 아래 줄을 두지 않는다
  const hasMore = from > 0 && !isEarlyKept;
  const hasFoot = !isThinking && !lead && (hasMore || say.some((l) => !l.en));
  return (
    <div
      className="bubble"
      data-flip="bubble"
      data-look={isThinking ? "prepare" : lead ? "listen" : look}
      data-speaking={isSpeaking && !isThinking ? "" : undefined}
      data-state={state}
    >
      <div className="bubble-text" data-flip-text="" aria-live="polite">
        {isThinking ? (
          <span
            className="dots"
            role="img"
            aria-label="선생님이 답을 준비하고 있어요"
          >
            <i />
            <i />
            <i />
          </span>
        ) : lead ? (
          <p>{lead}</p>
        ) : (
          seen.slice(from).map((line, i, shown) => (
            <Line
              // biome-ignore lint/suspicious/noArrayIndexKey: 말 덩이는 차례가 바뀌지 않는다
              key={`${no}:${from + i}`}
              id={`${no}:${from + i}`}
              line={line}
              isPast={i < shown.length - 1 && isSpeaking}
            />
          ))
        )}
      </div>
      {hasFoot ? (
        <div className="bubble-foot">
          {onSkip ? (
            <button
              type="button"
              className="bubble-tool"
              onClick={onSkip}
              aria-label="말을 끝까지 보기"
            >
              <span>
                끝까지<i> 보기</i>
              </span>
            </button>
          ) : hasMore || (openNo === no && keep !== undefined) ? (
            <button
              type="button"
              className="bubble-tool"
              onClick={() => setOpenNo(isAll ? -1 : no)}
            >
              {isAll ? (
                "접기"
              ) : (
                <span>
                  앞의 말<i>도 보기</i>
                </span>
              )}
            </button>
          ) : null}
          <button
            type="button"
            className={`bubble-tool ${isPlaying ? "is-playing" : ""}`}
            aria-pressed={isPlaying}
            onClick={() =>
              readAll(
                key,
                say.map((l) =>
                  l.en
                    ? { text: l.en, lang: "en" }
                    : { text: l.ko, lang: "ko" },
                ),
              )
            }
          >
            {isPlaying ? <Stop /> : <Sound />}
            {isPlaying ? "멈춤" : "듣기"}
          </button>
        </div>
      ) : null}
    </div>
  );
}

function Line({
  id,
  line,
  isPast,
}: {
  id: string;
  line: VoiceLine;
  isPast: boolean;
}) {
  const { playing, read } = useSpeech();
  // 종이의 물음 쪽지에서 그대로 가져온 할 일. 쪽지와 같은 색으로 이어져 보인다
  if (line.slipKo)
    return (
      <p className="line-task">
        <small>{line.slipKo}</small>
        {line.ko}
      </p>
    );
  if (!line.en)
    return <p className={`line-ko ${isPast ? "is-past" : ""}`}>{line.ko}</p>;
  const { en } = line;
  const key = `line:${id}`;
  return (
    <button
      type="button"
      className={`line-en ${playing === key ? "is-reading" : ""}`}
      aria-label={`${en} 듣기`}
      onClick={() => read(key, en, "en")}
    >
      <span className="ear">{playing === key ? <Stop /> : <Sound />}</span>
      <span>
        <b lang="en">{en}</b>
        <span className="ko">{line.ko}</span>
      </span>
    </button>
  );
}
