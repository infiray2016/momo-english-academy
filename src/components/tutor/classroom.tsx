import {
  type MouseEvent,
  type SyntheticEvent,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { LiveView } from "@/core/tutor/reading/contract";
import {
  AFTER_KO,
  type AfterChoice,
  type AfterKind,
  AskPaper,
  afterKindOf,
  MorePaper,
} from "./after-paper";
import {
  type CloseChoice,
  CloseSlip,
  canGoOn,
  closeChoiceOf,
  closeStateOf,
  isJustSwapped,
} from "./close-slip";
import { KeptSlip, ReadAll, storyTitleOf, Tags } from "./kept";
import { type Given, isGivingOf } from "./lesson-state";
import { Offers, offersOn, useOffersInView } from "./offers";
import { usePaperFit } from "./paper-fit";
import {
  answerOn,
  askedWord,
  backOpenOf,
  foldedOf,
  hasNewAnswer,
  isUnwritten,
  papersOf,
  passKoOf,
  peeksOf,
  playOf,
  quietDeskOf,
  readPointOf,
  saidOf,
  topPaper,
} from "./papers";
import { Desk } from "./parts/desk";
import { Ask } from "./parts/icons";
import { type Draft, focusOf, type Paper } from "./parts/player";
import { missingOn } from "./parts/point";
import { labelOf, STAGES } from "./parts/stages/table";
import { type ShownState, TeacherSeat } from "./parts/teacher-seat";
import {
  canDropOn,
  isPassage,
  openWordsOn,
  pickGuideOf,
  touchedBy,
} from "./passage";
import {
  NO_REPLY_KO,
  needOf,
  Room,
  SoundHint,
  type SoundSwitch,
  TopLine,
  useRoomSize,
  voiceLines,
} from "./room";
import { useTalkEdges } from "./talk-edges";
import { TalkPanel } from "./talk-panel";
import {
  FoldContext,
  isBlankAt,
  isQuickTap,
  isTapSound,
  PaintContext,
  touchOf,
  useDeskFold,
} from "./unpick";
import type { Lesson } from "./use-lesson";
import {
  seatLinesOf,
  seatSayOf,
  type Told,
  toldSayOf,
  useFollowReading,
  useReadingLine,
} from "./voice/follow-reading";
import { afterNoOf, lineNoOf, useReadFirst } from "./voice/read-first";
import { useNowReading, useSpeech } from "./voice/speech";
import { useTeacherVoice } from "./voice/teacher-voice";
import { useLiveSaying } from "./voice/use-live-saying";
import { canSound } from "./voice/voice-page";
import { StalledNote, WaitingLine } from "./waiting";
import { useWording } from "./wording";

/** 좁은 띠에서 한 번에 보일 말 덩이의 수(시안과 같다). */
const KEEP = { phone: 1, port: 2, land: undefined } as const;

/** 틀린 답이 그대로 골라져 있는 동안의 큰 단추. 누르면 그 답을 풀어 다시 고르게 한다. */
const AGAIN_KO = "다시 골라 봐요";
/** 글 전체를 듣다가 끊긴 동안의 큰 단추. 누르면 끊긴 문장부터 이어 읽는다. */
const RESUME_KO = "이어서 들을래요";
/** 듣다가 멈춘 동안의 옆 단추. 남은 문장을 듣지 않고 문제로 간다. */
const SKIP_KO = "문제 풀래요";

/** 지금 넣은 것으로 낼 입력. 덜 했으면 null. */
function givenOf(paper: Paper, seconds: number): Given | null {
  const answer = answerOn(paper);
  if (answer === null) return null;
  if (paper.stage.kind === "write")
    return { kind: "write", text: answer, seconds };
  const line =
    paper.stage.kind === "find"
      ? paper.story?.sentences.find((s) => s.id === answer)?.en
      : undefined;
  return { kind: "answer", answer, text: line ?? answer, seconds };
}

/** 수업 화면. 시안의 교실과 같은 모습이고, 대본 대신 서버가 준 것만 그린다. */
export function Classroom({
  view,
  lesson,
  sound,
}: {
  view: LiveView;
  lesson: Lesson;
  sound: SoundSwitch;
}) {
  const { state, dispatch, peek, hold, end, seconds } = lesson;
  const { edit, aside, sent, isSending, talkText, talkCard } = state;
  const wording = useWording();
  const { desk, deskPutAt, phase, pending, after = null } = view;
  // 추가 연습 묶음이 도는 동안에는 서버가 새 묶음을 받지 않는다. 그때는 '하던 것 이어서 할래요'가 남은 문항으로 데려간다
  const isInSet = Boolean(after?.practice);
  const more = isInSet ? null : (after?.more ?? null);
  const papers = useMemo(
    () => papersOf(view, edit, aside),
    [view, edit, aside],
  );
  const root = useRef<HTMLDivElement>(null);
  const size = useRoomSize(root);
  const { layout, isShort } = size;
  const [oldKey, setOldKey] = useState<string | null>(null);
  /** 펴 보는 앞 종이에서 눌러 편 뜻. 그 종이를 덮으면 잊는다(지나온 종이에는 서버의 기록만 남는다). */
  const [peeked, setPeeked] = useState<Partial<Draft>>({});
  const openOld = (key: string | null) => {
    setPeeked({});
    setOldKey(key);
  };
  /** 방금 누른 문장. 같은 낱말이 여러 문장에 있을 때 어느 문장에서 폈는지를 안다. 길게 누르면 click 없이 펴지므로 누르기 시작한 때에도 적는다. */
  const touched = useRef<string | null>(null);
  const onTouch = ({ target }: SyntheticEvent) => {
    const line =
      target instanceof Element ? target.closest("[data-sentence]") : null;
    touched.current = line?.getAttribute("data-sentence") ?? null;
  };
  const [closeChoice, setCloseChoice] = useState<CloseChoice | null>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const [afterChoice, setAfterChoice] = useState<AfterChoice | null>(null);

  const isGiving = isGivingOf(state);
  const isTeacher = phase === "teacher" || isGiving;
  // '다시 물어보기'를 누르면 고르는 쪽지가 바로 기다리는 줄로 바뀐다
  const isStalled = phase === "stalled" && !isGiving;
  const isWaiting = isTeacher && (isGiving || view.say.length === 0);
  const isLocked = phase !== "child" || isSending;
  // 선생님의 차례 동안 오는 말은 다음 차례의 말이다
  const no = isTeacher ? view.turn + 1 : view.turn;
  const say = isWaiting ? [] : view.say;
  // 응답을 받지 못했거나 그대로 넘어간 뒤의 말은 앞에서 이미 다 한 말이다
  const isOldSay =
    isStalled || (!isTeacher && (view.trail.at(-1)?.noReply ?? null) !== null);
  const top = topPaper(papers);
  const oldPaper = papers.list.find((p) => p.key === oldKey);
  const listening = useReadFirst(view, {
    top,
    old: oldPaper,
    no,
    // 지금 책상의 글에서 들은 뜻은 입력에 실린다(readAll). 문제를 푸는 동안 앞 종이에서 본 뜻은 답에 닿을 수 있어 그때 알린다
    onMeaning: (sentenceId) => {
      if (oldPaper) peek([{ deskId: oldPaper.id, sentenceId }]);
    },
  });
  // 글 전체를 들은 뒤에는 앞의 말 대신 '이제 이렇게 해요'라는 말을 새 말로 보인다. 소리로 읽은 말(voice)은 앞의 말 그대로다
  const afterKo = isTeacher ? null : listening.afterKo;
  // 글을 읽어 주는 동안에는 지금 읽는 문장과 그 설명이 선생님의 말이다
  const lineNow = isTeacher ? null : listening.line;
  /** 설명을 듣다가 멈춘 동안인가. */
  const isPaused = lineNow !== null && lineNow.key === null;
  const [told, setTold] = useState<Told>({ no: -1, lines: 1 });
  const seatNo = lineNow
    ? lineNoOf(no, lineNow.at)
    : afterKo === null
      ? no
      : afterNoOf(no);
  const seatSay = useMemo<typeof say>(() => {
    if (lineNow)
      return isPaused ? toldSayOf(lineNow.say, told, seatNo) : lineNow.say;
    return afterKo === null ? say : [{ type: "talk", ko: afterKo }];
  }, [afterKo, say, lineNow, isPaused, told, seatNo]);
  // 멈춘 문장의 말과, 설명을 듣다가 되돌아온 앞의 말은 이미 한 말이다
  const isBack = !isTeacher && afterKo === null && listening.isBegun;
  const saying = useLiveSaying(
    seatNo,
    seatSay.length,
    isTeacher,
    isOldSay || isPaused || (isBack && !lineNow),
  );
  const voice = useTeacherVoice({ view, no, say, isOld: isOldSay });
  // 보내면 읽던 말이 멈춘다. 그 전에, 누른 이 처리 안에서 어디까지 들었는지를 잰다
  const act = (given: Given, isSkipped = false) => {
    const readAll = listening.readAll();
    lesson.act(
      given,
      voice.heard(),
      readAll && isSkipped ? { ...readAll, isSkipped } : readAll,
    );
  };
  const reading = useNowReading();
  const { playing, stop } = useSpeech();
  // 방금 낸 것이 있으면 앞에 쓴 말 대신 그것을 보인다
  const mine = saidOf(isGiving && sent ? { trail: [], pending: sent } : view);

  const closeState = isGiving
    ? null
    : closeStateOf(view, closeChoice, saying.isDone);
  // 고르는 쪽지가 펴질 차례이면 열려 있던 쓰기 칸을 접어 둔다. 쓰던 글은 그대로 있다
  // 보내는 동안에도 접는다. 전화에서는 이 칸이 기다리는 줄을 덮는다. 서버가 받지 않으면 쓴 글이 든 채로 다시 열린다
  const isTalkOpen = state.isTalkOpen && closeState === null && !isGiving;
  const setClose = (isOpen: boolean) =>
    setCloseChoice(closeChoiceOf(view, isOpen));
  /** 글을 읽어 주는 중에 다른 것을 열면 읽기를 멈춘다. '계속해요'를 누르면 멈춘 문장부터 잇는다. */
  const pauseReading = () => {
    if (listening.isReading) stop();
  };
  const openTalk = (text = talkText) => {
    pauseReading();
    setClose(false);
    dispatch({ type: "talk", isOpen: true, text });
  };
  const goOn = () => {
    setClose(false);
    dispatch({ type: "talk", isOpen: false });
    closeButton.current?.focus({ preventScroll: true });
  };

  // 앞 종이는 전에 펴 둔 뜻을 접은 채로 편다
  const oldBase = oldPaper && foldedOf(oldPaper);
  /** 펴 보던 앞 종이를 마지막으로 접은 차례. */
  const foldedNo = useRef(no);
  // 차례가 바뀌면 펴 보던 앞 종이를 접는다. 기다리던 응답이 온 때에는 차례가 같아 펴 둔 채로 있으므로,
  // 그 응답으로 책상이 새로 놓였으면 펴 놓은 뜻을 새 활동을 하는 동안 보인 것으로 한 번 더 알린다.
  // 다른 활동을 지키는 동안 돌아온 종이에 전에 펴 둔 채로 놓인 뜻도 그렇게 알린다
  // biome-ignore lint/correctness/useExhaustiveDependencies: 차례가 바뀌거나 책상이 새로 놓일 때만 한다
  useEffect(() => {
    if (foldedNo.current !== no) {
      foldedNo.current = no;
      if (oldPaper) pauseReading();
      setOldKey(null);
      setPeeked({});
    } else if (desk) {
      if (oldBase) peek(peeksOf(oldBase, peeked, null));
      peek(backOpenOf(view, top));
    }
  }, [no, desk?.id, deskPutAt]);
  const old = oldBase && {
    ...oldBase,
    draft: { ...oldBase.draft, ...peeked },
  };
  const shown = old ?? top;
  // 앞 종이를 펴 보는 동안에는 '지금 종이로 돌아가요'가 있어야 해서 쪽지를 보이지 않는다
  const isChoosing =
    !old && (closeState === "asked" || closeState === "offered");
  /** 마친 뒤에 아이가 연 종이. 이 종이가 놓인 동안에는 쪽지도 활동도 보이지 않는다. */
  const afterKind = afterKindOf(
    { ...view, after: after && { ...after, more } },
    afterChoice,
    isChoosing,
  );
  /** 쪽지를 편 채로 기다리던 응답이 왔거나, 쪽지와 마친 뒤의 종이가 서로 바뀐 때. 단추가 바뀐 직후의 누름을 받지 않는 데 쓴다. */
  const swappedAt = useRef<number | null>(null);
  const wasTeacher = useRef(phase === "teacher");
  useLayoutEffect(() => {
    if (wasTeacher.current && phase !== "teacher" && isChoosing)
      swappedAt.current = performance.now();
    wasTeacher.current = phase === "teacher";
  }, [phase, isChoosing]);
  // 읽기 시작하거나 끝나면 큰 단추의 하는 일이 바뀐다. 두 번 빠르게 누른 것이 바로 멈추거나 보내지 않게 한다
  const wasReading = useRef(false);
  useLayoutEffect(() => {
    if (wasReading.current !== listening.isReading)
      swappedAt.current = performance.now();
    wasReading.current = listening.isReading;
  }, [listening.isReading]);
  const unlessSwapped = (run: () => void) => () => {
    if (!isJustSwapped(swappedAt.current, performance.now())) run();
  };
  const openAfter = (kind: AfterKind | null) => {
    swappedAt.current = performance.now();
    setAfterChoice(kind && { turn: view.turn, kind });
  };
  /** '선생님께 쓰기' 칸과 질문 종이는 같은 글을 같은 길로 보낸다. 카드로 채운 글이면 그 카드도 알린다. */
  const sendTalk = (text: string) =>
    act({ kind: "talk", text, ...(talkCard !== null && { cardKo: talkCard }) });
  const point =
    phase === "child" && !old && view.point && !missingOn(top, view.point)
      ? view.point
      : null;
  // 소리가 읽는 동안에는 읽는 문장이 선생님의 짚기보다 앞선다. 찾기가 놓인 동안에는 짚은 문장이 답으로 보이므로 짚지 않는다.
  // 화면에만 보이는 표시이고 서버에 알리지 않는다
  const readPoint =
    shown && desk?.stage.kind !== "find" && !listening.isReading
      ? readPointOf(shown, reading)
      : null;
  // 멈춘 문장의 칠을 남겨 '이어서 들을래요'가 어디부터인지 보인다. 아이가 누른 것이 있으면 선생님의 짚기처럼 비켜난다(isPointOn)
  const pausePoint =
    lineNow && isPaused ? { sentenceId: lineNow.id, word: null } : null;
  const play = playOf({
    papers,
    no: seatNo,
    say: voiceLines(seatSay, true),
    point,
    said: mine,
    isThinking: isWaiting,
  });
  const focus = isTalkOpen ? "ask" : old || afterKind ? "read" : focusOf(play);
  const { line, isWhole, showWhole } = useReadingLine(
    seatNo,
    seatSay,
    layout !== "land" || lineNow !== null,
    lineNow?.key,
  );
  // 멈추면 말풍선에 나온 데까지만 남기게, 가르치는 동안 어디까지 나왔는지 적어 둔다
  if (lineNow?.key && line !== null) {
    const lines = line + 1;
    if (told.no !== seatNo || told.lines !== lines)
      setTold({ no: seatNo, lines });
  }
  // 줄이는 것은 말풍선에 보이는 글뿐이다. '끝까지 보기'를 누르면 그 읽기 동안에는 말을 모두 보인다
  const seatLines = isWhole
    ? seatSay.length
    : seatLinesOf(seatSay.length, {
        layout,
        focus,
        line,
        isTeaching: lineNow !== null,
      });
  const seatPlay = {
    ...play,
    voice: { ...play.voice, say: seatSayOf(play.voice.say, seatLines) },
  };
  const isCut = seatLines < seatSay.length;
  // 말을 줄인 동안에는 말풍선에 '끝까지 보기'가 남고 말하는 모습이 이어진다. 아이가 누를 수 있는 때는 saying 이 정한다
  const isSeatDone = saying.isDone && !isCut;
  /** 말이 화면에 한 번 다 나온 차례. '듣기'를 다시 눌러 말풍선이 줄어도 그 차례의 내어 준 말은 그대로 둔다. */
  const [saidNo, setSaidNo] = useState<number | null>(null);
  if (isSeatDone && !isTeacher && saidNo !== no) setSaidNo(no);
  // 쓰기 칸이 열려 있으면 굴리는 자리에 쓰는 칸도 있다
  useFollowReading(root, {
    line,
    count: Math.min(saying.count, seatLines),
    isOn: !isTalkOpen,
  });
  useTalkEdges(root, {
    no,
    isOn: layout === "land" && !isTalkOpen && !lineNow?.key,
  });
  const teacherState: ShownState = isWaiting
    ? "prepare"
    : isTalkOpen
      ? "wait" // 마이크를 쓰지 않으므로 '듣고 있어요'(listen)를 보이지 않는다
      : listening.isReading
        ? "point" // 글을 읽어 주는 동안에는 말하는 입이 아니라 글을 가리키는 모습이다
        : isSeatDone
          ? "wait"
          : point
            ? "point"
            : "explain";

  const isBlank = top !== undefined && isUnwritten(top);
  const passKo =
    desk && passKoOf(desk, { isBlank, isLong: isPassage(top?.story) });
  /** 답 없이 넘길 수 있는, 이미 한 활동의 종이인가. */
  const isDid = passKo !== null && !desk?.isViewOnly && !isBlank;
  /** 아직 내지 않은 쓰기 종이에 글이 있는가. 한 번에 그 글을 버리게 되는 단추('넘어갈래요' · 내어 준 말)를 감춘다. */
  const isWriting = isBlank && top.draft.text !== "";
  /**
   * 큰 단추가 답을 내는 것인가. 이미 한 활동에서는 답을 바꾼 때에만 그렇고, 그 밖에는 '계속해요'다.
   * 아직 내지 않은 쓰기 종이에서는 칸에 한 글자라도 있으면 그렇다.
   */
  const isAnswering =
    top !== undefined && (passKo === null || hasNewAnswer(top) || isWriting);
  const submit = (paper: Paper) => {
    if (isLocked || old || !isAnswering || paper.verdict === "wrong") return;
    const given = givenOf(paper, seconds());
    if (given) act(given);
  };
  /** 긴 글을 듣기 시작할 때 앱이 접은 낱말. 아이가 취소한 것이 아니므로 다음 '계속해요'에 함께 싣는다. */
  const [putBy, setPutBy] = useState({ at: "", words: [] as string[] });
  const putByAt = `${no}:${top?.key}`;
  const putByWords = putBy.at === putByAt ? putBy.words : [];
  const putWordsBy = () => {
    if (old || !top || !isPassage(top.story)) return;
    const words = [...new Set([...putByWords, ...openWordsOn(top)])];
    foldText();
    setPutBy({ at: putByAt, words });
  };
  /** isSkipped: 듣다가 멈춘 글의 남은 문장을 듣지 않고 문제로 간다. */
  const pass = (isSkipped = false) => {
    if (isLocked || old) return;
    // 긴 글에서는 누른 때에 펴져 있는 것만 싣는다. 폈다가 접은 것은 취소한 것이다
    const words =
      top && isPassage(top.story)
        ? [...new Set([...putByWords, ...openWordsOn(top)])]
        : edit.looked;
    act({ kind: "seen", words, seconds: seconds() }, isSkipped);
  };
  const isWrong = isAnswering && top.verdict === "wrong";
  const isReady = !isAnswering || (!isWrong && answerOn(top) !== null);
  /** 글 전체를 먼저 듣는 차례이면 큰 단추가 '계속해요'와 '그만 듣기'를 오간다. 방금 누른 것의 되풀이는 받지 않는다. */
  const passMain = view.readFirst
    ? unlessSwapped(() => {
        swappedAt.current = performance.now();
        if (listening.main === "send") {
          foldText();
          pass();
        } else {
          putWordsBy();
          setPressed({
            at: pressedAt,
            ids: pressedIds,
            toldFrom: pressedIds.length,
          });
          listening.press();
        }
      })
    : () => {
        foldText();
        pass();
      };

  const actionButton = old ? (
    <button
      type="button"
      className="ink"
      data-main=""
      onClick={() => {
        pauseReading();
        openOld(null);
      }}
    >
      지금 종이로 돌아가요
    </button>
  ) : top && !isLocked ? (
    <button
      type="button"
      className="ink"
      data-main=""
      disabled={!isReady && !isWrong}
      onClick={() => {
        if (isWrong) drop();
        else if (isAnswering) submit(top);
        else passMain();
      }}
    >
      {isWrong
        ? AGAIN_KO
        : isAnswering
          ? (STAGES[top.stage.kind].done ?? "다 했어요")
          : listening.main === "stop"
            ? "그만 듣기"
            : listening.isCut
              ? RESUME_KO
              : passKo}
    </button>
  ) : null;
  const waiting = isTeacher ? (
    <WaitingLine
      pending={pending}
      isTalking={!isWaiting}
      isLocked={isSending}
      onStop={() => hold("cancel")}
    />
  ) : pending ? (
    <StalledNote
      key={`${pending.turn}:${pending.round}`}
      pending={pending}
      restingName={state.isResting ? view.teacherNameKo : null}
      isLocked={isSending}
      onRetry={() => hold("retry")}
      onSkip={() => hold("skip")}
      onEnd={end}
    />
  ) : null;
  const stuckButton =
    desk &&
    (passKo === null || isBlank) &&
    !isLocked &&
    !old &&
    !isTalkOpen &&
    !isChoosing ? (
      <button
        type="button"
        className="plain-button skip"
        onClick={() => act({ kind: "stuck" })}
      >
        모르겠어요
      </button>
    ) : listening.isCut && !isLocked && !old && !isTalkOpen && !isChoosing ? (
      // 듣다가 멈춘 동안: 큰 단추로 이어 듣거나, 남은 문장을 듣지 않고 문제로 간다
      <button
        type="button"
        className="plain-button skip"
        onClick={unlessSwapped(() => {
          foldText();
          pass(true);
        })}
      >
        {SKIP_KO}
      </button>
    ) : null;

  /** 긴 글의 종이에서 이 차례에 아이가 눌러 본 문장. 접은 뒤에 선생님이 짚은 칠이 돌아오지 않게 적어 둔다. */
  const [pressed, setPressed] = useState({
    at: "",
    ids: [] as string[],
    /** 설명을 듣기 시작할 때까지 눌러 본 수. 멈춘 문장의 칠은 그 뒤에 누른 것에만 비켜난다. */
    toldFrom: 0,
  });
  const pressedAt = `${no}:${shown?.key}`;
  const pressedIds = pressed.at === pressedAt ? pressed.ids : [];
  const patch = (next: Partial<Draft>) => {
    if (!shown) return;
    peek(peeksOf(shown, next, touched.current));
    const ids = isPassage(shown.story) ? touchedBy(shown.draft, next) : [];
    if (ids.length > 0)
      setPressed({ ...pressed, at: pressedAt, ids: [...pressedIds, ...ids] });
    // 다시 폈다가 접은 낱말은 취소한 것이다
    const { words } = next;
    const closed = words && shown.draft.words.filter((w) => !words.includes(w));
    if (!old && closed?.some((w) => putByWords.includes(w)))
      setPutBy({
        at: putByAt,
        words: putByWords.filter((w) => !closed.includes(w)),
      });
    if (old) setPeeked({ ...peeked, ...next });
    else dispatch({ type: "draft", patch: next });
  };
  const hush = () => {
    if (isTapSound(playing, shown?.story ?? null)) stop();
  };
  const fold = () => {
    hush();
    if (shown && shown.draft.opened.length + shown.draft.words.length > 0)
      patch({ opened: [], words: [] });
  };
  /** 글을 이어 듣거나 다음으로 넘어가면 긴 글에 펴 둔 뜻을 접는다. 지금 읽는 문장의 뜻으로 보이지 않게 한다. */
  const foldText = () => {
    if (isPassage(shown?.story ?? null)) fold();
  };
  /** 누르기 시작한 때와 자리. 밀거나 길게 누른 것을 빈 곳을 누른 것과 가른다. */
  const touchFrom = useDeskFold(root, afterKind ? null : foldText);
  const canDrop = shown && !old && !isLocked && canDropOn(shown);
  const drop = () => {
    hush();
    // 문장 찾기에서는 그 문장에 펴 둔 낱말의 뜻도 함께 접는다
    patch(canDrop ? { picked: null, opened: [], words: [] } : { picked: null });
  };
  /** 긴 글의 종이에서 빈 곳을 눌렀다. 펴 둔 뜻을 접고, 문장 찾기에서는 고른 문장도 푼다. 종이 밖을 누르다 스친 것이면 고른 문장은 그대로 둔다. */
  const onBlank = (event: MouseEvent) => {
    const to = touchOf(event.currentTarget, event);
    if (!isQuickTap(touchFrom.current, to) || !isBlankAt(event.target, to))
      return;
    if (canDrop && !touchFrom.current?.isOnDesk) drop();
    else fold();
  };

  const guideKo = shown && stuckButton ? pickGuideOf(shown) : null;
  const pickGuide = guideKo ? (
    <p className="pick-guide">
      <span>{guideKo}</span>
      {canDrop && !isWrong ? (
        <button type="button" className="pick-drop" onClick={drop}>
          선택 취소
        </button>
      ) : null}
    </p>
  ) : null;

  const isLand = layout === "land";
  // 쓰는 종이에서는 내는 단추를 쓰는 칸에 붙여 둔다(세로 · 휴대폰). 자판이 올라와도 함께 보인다
  // 쓰는 칸의 옆은 좁으므로, 선생님을 기다리는 줄은 다른 종이처럼 아래 줄에 둔다
  const isUnderField =
    !isLand &&
    !old &&
    !isStalled &&
    !isTeacher &&
    !isChoosing &&
    shown?.stage.kind === "write";
  // '선생님께 쓰기' 칸이 열려 있는 동안에는 보내기 하나만 남긴다. 책상에 넣던 것은 그대로 있다
  const main = afterKind ? null : isChoosing ? (
    <CloseSlip
      isOffered={closeState === "offered"}
      isTeacherTurn={phase === "teacher"}
      isAfter={after !== null}
      hasMore={isInSet || canGoOn(view)}
      isLocked={isSending}
      onMore={more ? unlessSwapped(() => openAfter("more")) : null}
      onAsk={unlessSwapped(() => (after ? openAfter("ask") : openTalk()))}
      onGoOn={unlessSwapped(goOn)}
      onEnd={unlessSwapped(end)}
    />
  ) : isTalkOpen && phase === "child" ? null : (
    (actionButton ?? waiting)
  );
  const offers = offersOn({
    view,
    isSaid: isSeatDone || saidNo === no,
    isSending,
    isTalkOpen,
    isClosing: closeState !== null,
    isWriting,
  });
  usePaperFit(root, {
    // 마친 뒤의 종이가 펴져 있는 동안에는 활동의 종이가 없다
    paperKey:
      shown && !afterKind ? `${shown.key}:${shown === old}:${layout}` : null,
    // 긴 글은 종이가 스스로 읽는 문장과 고른 문장이 보이게 민다(story.tsx)
    seenId: isPassage(shown?.story)
      ? null
      : ((readPoint ?? point)?.sentenceId ??
        (shown?.stage.kind === "find" ? shown.draft.picked : null)),
  });
  useOffersInView(root, {
    isShown: offers.length > 0,
    line,
    isRead: () => voice.isRead(),
  });
  const offered =
    offers.length > 0 ? (
      <Offers
        offers={offers}
        onPick={(text) => act({ kind: "talk", text, isOffer: true })}
      />
    ) : null;
  const past = papers.list.filter((p) => p.key !== papers.topKey);
  const isHinted = !sound.isOn && sound.isNudged;
  const notes = [
    old ? (old.isKept ? "이따가 다시 나와요" : "앞 종이") : null,
    // 방금 낸 답의 응답을 기다리는 동안에는 붙이지 않는다
    !old && isDid && phase === "child" ? "아까 한 거예요" : null,
    !old && view.deskIsBack && !isDid
      ? storyTitleOf(desk)
        ? wording("아까 보던 이야기예요")
        : "아까 하던 거예요"
      : null,
    // 틀린 채 남은 문제는 답을 낸 것(done)이어도 다시 풀 것이다
    !old && desk?.answerShown && (!desk.done || passKo === null)
      ? "선생님 말을 다시 읽고 해 봐요"
      : null,
    shown?.isNoReply ? NO_REPLY_KO : null,
  ].filter((text) => text !== null);
  // 앞 종이를 펴 보는 동안에는 '이걸 마치면'이 그 종이를 가리키게 되므로 보이지 않는다
  const kept = old ? undefined : view.kept[0];
  const keptDesk = view.trail.findLast((s) => s.desk.id === kept?.deskId)?.desk;

  const note = isHinted ? (
    <SoundHint />
  ) : notes.length > 0 ? (
    <Tags texts={notes} />
  ) : null;

  const back = unlessSwapped(() => openAfter(null));
  const afterPaper =
    afterKind === "more" && more && view.lesson ? (
      <MorePaper
        more={more}
        storyTitle={
          papers.list.find((p) => p.stage.kind === "story")?.story?.title
        }
        namesKo={view.lesson.practiceKo}
        isLocked={isLocked}
        onPick={(from) =>
          unlessSwapped(() => act({ kind: "practice", from }))()
        }
        onBack={back}
      />
    ) : afterKind === "ask" && after ? (
      <AskPaper
        cards={after.askCards}
        text={talkText}
        isLocked={isLocked}
        onCard={(card) => dispatch({ type: "talk", text: card, card })}
        onText={(text) => dispatch({ type: "talk", text })}
        onSend={(text) => unlessSwapped(() => sendTalk(text))()}
        onBack={back}
      />
    ) : null;

  return (
    <Room
      root={root}
      size={size}
      focus={focus}
      flipKey={shown ? "paper" : "none"}
      isSoundOn={sound.isOn}
      teaching={
        !listening.isAtHand
          ? undefined
          : lineNow?.key
            ? "on"
            : isPaused
              ? "paused"
              : "ready"
      }
      onQuietTap={sound.nudge}
    >
      {afterPaper}
      {shown && !afterPaper ? (
        // 자판으로는 Esc 와 띠의 '뜻 닫기' · '선택 취소'를 누른다. iPad 사파리는 onClick 을 직접 둔 요소에서만 누를 수 없는 자리의 누름을 준다
        // biome-ignore lint/a11y/noStaticElementInteractions: 위와 같다
        // biome-ignore lint/a11y/useKeyWithClickEvents: 위와 같다
        <div
          className="desk-spot"
          onPointerDownCapture={onTouch}
          onClickCapture={onTouch}
          onClick={isPassage(shown.story) ? onBlank : undefined}
        >
          {kept ? (
            <KeptSlip {...kept} storyTitle={storyTitleOf(keptDesk)} />
          ) : null}
          <FoldContext value={fold}>
            <PaintContext
              value={{
                readingId: listening.readingId,
                isCaptioned: listening.isCaptioned,
                touched:
                  pausePoint && !old
                    ? pressedIds.slice(pressed.toldFrom)
                    : pressedIds,
              }}
            >
              <Desk
                {...(canSound(view)
                  ? { paper: shown, play }
                  : quietDeskOf(play, shown))}
                behind={past.length}
                isOld={shown === old}
                // 시안의 꼬리표는 받은 것을 그대로 그리기만 한다. 그래서 요소로 넣는다
                note={note as string | null}
                onBase={() => undefined}
                point={readPoint ?? (old ? null : pausePoint) ?? point}
                isLocked={isLocked || shown === old}
                patch={patch}
                onStudy={({ word }) => {
                  if (word && !old) dispatch({ type: "looked", word });
                }}
                onAskWord={(word) =>
                  openTalk(
                    askedWord(
                      talkText,
                      word,
                      isPassage(shown.story) ? shown.draft.words : undefined,
                    ),
                  )
                }
                early={[]}
                pad={null}
                choices={null}
                onSubmit={() => submit(shown)}
                submit={isUnderField ? main : null}
                isRoomy={layout === "port" && !isShort}
                foot={
                  isLand ? (
                    <>
                      {pickGuide}
                      {main}
                      {stuckButton}
                    </>
                  ) : // 휴대폰의 단추 줄에는 글이 놓일 자리가 없어 물음의 바로 아래에 둔다
                  layout === "phone" ? (
                    pickGuide
                  ) : undefined
                }
              />
            </PaintContext>
          </FoldContext>
          <ReadAll
            key={`${shown.key}:${shown === old}`}
            paper={shown}
            onStart={old ? foldText : putWordsBy}
            onPress={
              listening.pressHead ? unlessSwapped(listening.pressHead) : null
            }
          />
        </div>
      ) : null}
      <TeacherSeat
        nameKo={view.teacherNameKo}
        play={seatPlay}
        state={teacherState}
        need={Math.max(
          // 문장이 바뀔 때마다 선생님의 크기가 달라지지 않게, 가장 긴 문장의 말에 맞춘다
          ...[seatSay, ...(lineNow ? listening.allSay : [])].map((own) =>
            needOf(own, mine, !isLand || focus === "ask"),
          ),
        )}
        saying={{
          ...saying,
          isDone: isSeatDone,
          skip: () => {
            saying.skip();
            showWhole();
          },
        }}
        keep={focus === "ask" ? undefined : KEEP[layout]}
        isTaskOnPaper={isCut}
        isEarlyKept={false}
      >
        {isTalkOpen ? (
          <TalkPanel
            text={talkText}
            isLocked={isLocked}
            onText={(text) => dispatch({ type: "talk", text })}
            onSend={sendTalk}
            onClose={() => dispatch({ type: "talk", isOpen: false })}
          />
        ) : null}
        {isLand ? offered : null}
      </TeacherSeat>
      {isLand ? null : offered}
      <div className="bar">
        {isLand || isUnderField ? null : main}
        {/* 고르는 쪽지가 있는 동안에는 고를 것만 남긴다 */}
        {isStalled || isChoosing ? null : (
          <button
            type="button"
            className="ask-button"
            aria-expanded={isTalkOpen}
            disabled={isLocked}
            onClick={() =>
              isTalkOpen
                ? dispatch({ type: "talk", isOpen: false })
                : openTalk()
            }
          >
            <Ask />
            {isTalkOpen ? "닫기" : "질문하기"}
          </button>
        )}
        {isLand ? null : stuckButton}
        {layout === "port" ? pickGuide : null}
      </div>
      <TopLine
        goalKo={view.goalKo}
        nowKo={
          afterKind
            ? AFTER_KO[afterKind]
            : shown
              ? labelOf(shown.stage)
              : "이야기 나누기"
        }
        past={past}
        isFolded={layout === "phone"}
        sound={sound}
        close={
          isStalled
            ? undefined
            : {
                isOpen: isChoosing && !afterKind,
                // 끝내기는 선생님의 응답을 기다리지 않는다
                isLocked: isSending,
                toggle: () => {
                  // 마친 뒤의 종이에서 누르면 끝내기가 있는 쪽지로 돌아간다
                  if (afterKind) return openAfter(null);
                  if (isChoosing) return goOn();
                  pauseReading();
                  openOld(null);
                  setClose(true);
                },
                ref: closeButton,
              }
        }
        onPick={(key) => {
          pauseReading();
          dispatch({ type: "talk", isOpen: false });
          openOld(key);
        }}
      />
    </Room>
  );
}
