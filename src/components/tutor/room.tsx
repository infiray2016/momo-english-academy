import {
  type ReactNode,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { LiveSay } from "@/core/tutor/reading/contract";
import { CloseButton, type CloseSwitch } from "./close-slip";
import type { Said, Sheet } from "./papers";
import { useFlip } from "./parts/flip";
import { Down, Papers as PapersIcon, Sound, Stop } from "./parts/icons";
import type { VoiceLine } from "./parts/player";
import type { Focus } from "./parts/scene-types";
import { labelOf } from "./parts/stages/table";
import { aboutOf } from "./parts/text";
import { isEnglish } from "./passage";
import { quotedKo } from "./quoted";

export type Layout = "land" | "port" | "phone";
export type RoomSize = { layout: Layout; isShort: boolean };

// 시안의 classroom.tsx 와 같은 값이다(그 파일은 장면 대본에 묶여 있어 불러 쓰지 못한다)
const PHONE_MAX = 600;
const LAND_MIN = 860;
const SHORT_MAX = { land: 560, port: 900, phone: 540 } as const;
const layoutOf = (width: number, height: number): Layout =>
  width < PHONE_MAX
    ? "phone"
    : width >= LAND_MIN && width > height
      ? "land"
      : "port";
/** 가로로 눕힌 휴대폰의 창. live.css 의 같은 조건이 방에 넉넉한 높이를 주고 화면을 밀어 보게 한다. */
const LYING = "(orientation: landscape) and (max-height: 480px)";
/** 검증 띠가 차지한 높이만큼 세로 화면이 낮아져도 '자판이 올라온 화면'으로 보지 않게, 창이 줄어든 만큼만 뺀다. */
const isShortIn = (layout: Layout, room: number, stripHeight: number) =>
  room + stripHeight < SHORT_MAX[layout];

export function useRoomSize(root: RefObject<HTMLElement | null>): RoomSize {
  const [size, setSize] = useState<RoomSize>({
    layout: "land",
    isShort: false,
  });
  useLayoutEffect(() => {
    const node = root.current;
    if (!node) return;
    const measure = () => {
      const strip = document.querySelector<HTMLElement>(".dev-strip");
      const layout = window.matchMedia(LYING).matches
        ? "land"
        : layoutOf(
            node.offsetWidth,
            Math.max(node.offsetHeight, window.innerHeight),
          );
      const isShort = isShortIn(
        layout,
        node.offsetHeight,
        strip?.offsetHeight ?? 0,
      );
      setSize((now) =>
        now.layout === layout && now.isShort === isShort
          ? now
          : { layout, isShort },
      );
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(node);
    return () => watch.disconnect();
  }, [root]);
  return size;
}

/** 초점이 있던 단추가 사라지면 새 차례의 종이로 옮긴다. 아이가 스스로 다른 곳을 눌러 떠난 것은 데려오지 않는다. */
function useKeptFocus(root: RefObject<HTMLElement | null>) {
  const last = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const node = root.current;
    if (!node) return;
    const onIn = ({ target }: FocusEvent) => {
      last.current = target instanceof HTMLElement ? target : null;
    };
    const onDown = () => {
      last.current = null;
    };
    node.addEventListener("focusin", onIn);
    document.addEventListener("pointerdown", onDown, true);
    return () => {
      node.removeEventListener("focusin", onIn);
      document.removeEventListener("pointerdown", onDown, true);
    };
  }, [root]);
  useEffect(() => {
    const was = last.current;
    const now = document.activeElement;
    const isGone =
      was !== null &&
      (!was.isConnected ||
        was.matches(":disabled") ||
        was.getClientRects().length === 0);
    if (!isGone || (now && now !== document.body && now !== was)) return;
    root.current
      ?.querySelector<HTMLElement>(".paper")
      ?.focus({ preventScroll: true });
  });
}

/** 시안의 교실 틀: 위의 얇은 줄 · 선생님 자리 · 책상 · 아래 줄. 놓이는 자리는 시안의 모양 파일이 정한다. */
export function Room({
  root,
  size: { layout, isShort },
  focus,
  flipKey,
  isSoundOn,
  teaching,
  onQuietTap,
  children,
}: {
  root: RefObject<HTMLDivElement | null>;
  size: RoomSize;
  focus: Focus | "ask";
  /** 바뀌면 덩이들이 새 자리로 옮겨 간다. */
  flipKey: string;
  isSoundOn: boolean;
  /**
   * 앱이 글을 한 문장씩 가르칠 종이가 놓여 있을 때, 아직 시작하지 않았거나(ready) 설명하는 중이거나(on) 멈춘 것(paused). 그런 종이가 없으면 없다.
   * 좁은 화면에서 말풍선의 자리를 고정해, 문장이 바뀔 때마다 글이 움직이지 않게 한다.
   */
  teaching?: "ready" | "on" | "paused" | undefined;
  /** 소리가 꺼져 있는데 들을 수 있는 문장을 눌렀을 때. */
  onQuietTap?: () => void;
  children: ReactNode;
}) {
  useFlip(root, [layout, isShort, focus, flipKey].join(":"));
  useKeptFocus(root);
  return (
    <div
      ref={root}
      className="room"
      data-layout={layout}
      data-short={isShort ? "" : undefined}
      data-focus={focus}
      data-seat={
        layout !== "land" ? "strip" : focus === "ask" ? "beside" : "column"
      }
      data-paper=""
      data-teaching={teaching}
      data-way="moving"
      data-area="reading"
      data-tone="warm"
      data-sound={isSoundOn ? "on" : "off"}
      onKeyDownCapture={(event) => {
        // Safari 는 한글 조합을 끝내는 Enter 를 isComposing 이 거짓이고 keyCode 가 229 인 keydown 으로 알린다.
        // 글 칸이 이것을 글을 내는 Enter 로 읽지 않게 여기서 멈춘다(시안의 쓰기 종이는 고치지 않는다)
        if (event.key === "Enter" && event.keyCode === 229)
          event.stopPropagation();
      }}
      onClickCapture={(event) => {
        if (isSoundOn || !onQuietTap) return;
        const hit = event.target instanceof Element ? event.target : null;
        // 근거 찾기에서 문장을 누르는 것은 답을 고르는 일이라 알리지 않는다
        const isLine =
          hit?.closest(".paper:not(.kind-find) .sentences .hit") ||
          (hit?.closest(".paper:not(.kind-find) .passage-line") &&
            !hit.closest(".word"));
        if (isLine) onQuietTap();
      }}
    >
      <div className="room-in">{children}</div>
    </div>
  );
}

export type SoundSwitch = {
  isOn: boolean;
  toggle: () => void;
  /** 꺼져 있다는 알림을 잠깐 보이는 중인가. */
  isNudged?: boolean;
  nudge?: () => void;
  /** 켜져 있는데 소리가 나지 않는 까닭. 없으면 null. */
  noticeKo?: string | null;
};
/** 응답 없이 닫힌 걸음이 있는 종이와 물음에 붙는 표시. */
export const NO_REPLY_KO = "선생님 대답이 없었어요";

/** 소리를 켜고 끈다. 수업을 시작하면 켜져 있다. */
function SoundButton({ isOn, toggle }: SoundSwitch) {
  return (
    <button
      type="button"
      className="sound-button"
      aria-pressed={isOn}
      onClick={toggle}
    >
      {isOn ? <Stop /> : <Sound />}
      <span>{isOn ? "소리 끄기" : "소리 켜기"}</span>
    </button>
  );
}
/** 소리가 꺼져 있다는 알림. 종이 머리의 꼬리표 자리에 놓여, 목표도 지금 하는 것도 다른 단추도 덮지 않는다. */
export const SoundHint = () => (
  <span className="sound-hint" role="status">
    <span>소리가 꺼져 있어요.</span> <span>켜면 들려요.</span>
  </span>
);
/** 켜져 있는데 소리가 나지 않는다는 알림. 소리 단추 옆에 놓여 끝 화면에서도 보인다. */
const SoundNotice = ({ ko }: { ko: string }) => (
  <span className="sound-hint is-top" role="status">
    {ko}
  </span>
);

/** 위의 얇은 줄: 목표와 지금 하는 것, 소리, 지나온 종이, 그만하기. */
export function TopLine({
  goalKo,
  nowKo,
  isOver = false,
  past,
  isFolded,
  sound,
  close,
  onPick,
}: {
  goalKo: string;
  nowKo: string;
  isOver?: boolean;
  past: Sheet[];
  /** 좁은 화면이라 목표를 이름만 두고 눌러서 펴는가. */
  isFolded: boolean;
  sound: SoundSwitch;
  /** 없으면 '그만할래요'를 두지 않는다(끝 화면, 응답을 받지 못한 차례의 쪽지가 있을 때). */
  close?: CloseSwitch;
  onPick: (key: string) => void;
}) {
  const [isGoalOpen, setIsGoalOpen] = useState(false);
  const [isListOpen, setIsListOpen] = useState(false);
  const row = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (isListOpen) row.current?.scrollTo({ left: row.current.scrollWidth });
  }, [isListOpen]);
  const goal = (
    <span className="goal-text">
      <small>오늘 배울 것</small>
      {goalKo}
      {isFolded ? <Down /> : null}
    </span>
  );
  return (
    <div className="top">
      <span className="area-tag">읽기</span>
      {isFolded ? (
        <button
          type="button"
          className={`goal ${isGoalOpen ? "is-open" : ""}`}
          aria-expanded={isGoalOpen}
          onClick={() => setIsGoalOpen(!isGoalOpen)}
        >
          {goal}
        </button>
      ) : (
        <div className="goal">{goal}</div>
      )}
      <span className="now" key={nowKo} role="status">
        {isOver ? null : <small>지금</small>}
        {nowKo}
      </span>
      {sound.isOn && sound.noticeKo ? (
        <SoundNotice ko={sound.noticeKo} />
      ) : null}
      <SoundButton {...sound} />
      {past.length > 0 ? (
        <button
          type="button"
          className="past-button"
          aria-label="지나온 종이"
          aria-expanded={isListOpen}
          onClick={() => setIsListOpen(!isListOpen)}
        >
          <PapersIcon />
          <span>지나온 종이</span>
        </button>
      ) : null}
      {close ? <CloseButton {...close} /> : null}
      {isListOpen && past.length > 0 ? (
        <div className="past-row" ref={row}>
          {past.map((p) => {
            const about = aboutOf(p.stage, p.story?.title);
            return (
              <button
                key={p.key}
                type="button"
                onClick={() => {
                  setIsListOpen(false);
                  onPick(p.key);
                }}
              >
                <b>{labelOf(p.stage)}</b>
                {about ? (
                  <span
                    lang={
                      about.lang ?? (isEnglish(about.text) ? "en" : undefined)
                    }
                  >
                    {about.text}
                  </span>
                ) : null}
                {p.isNoReply ? <em>{NO_REPLY_KO}</em> : null}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

/**
 * 말풍선의 줄로 바꾼다. 한국어 말과 영어 문장은 꼴이 다르고, 뜻 자리에는 meaningKo 만 들어간다.
 * 시안의 말풍선은 뜻(ko)을 그대로 그리기만 하므로, 선생님이 적은 뜻의 작은 표시는 그 자리에 요소로 넣는다.
 */
export const voiceLines = (
  say: LiveSay[],
  isTagged: boolean,
  isQuoted = false,
): VoiceLine[] =>
  say.map((line) => {
    if (line.type === "talk")
      return {
        ko: (isQuoted ? quotedKo(line.ko) : line.ko) as string,
        en: null,
      };
    const ko =
      isTagged && line.meaningFrom === "teacher" ? (
        <>
          {line.meaningKo}{" "}
          <small className="meaning-from">선생님이 적은 뜻</small>
        </>
      ) : (
        line.meaningKo
      );
    return { ko: ko as string, en: line.en };
  });

const rows = (text: string, perRow: number) => Math.ceil(text.length / perRow);
/** 기둥에서 말이 차지할 높이의 어림(px). 시안의 needOf 와 같은 셈이고, 말이 길면 상반신이 작게 놓인다. */
export function needOf(say: LiveSay[], said: Said | null, isWide: boolean) {
  const [koRow, enRow, subRow] = isWide ? [25, 29, 23] : [14, 15, 12];
  const lines = say.reduce(
    (sum, line) =>
      sum +
      (line.type === "sentence"
        ? rows(line.en, enRow) * 31 + rows(line.meaningKo, subRow) * 28 + 21
        : rows(line.ko, koRow) * 32 + 9),
    say.length > 0 ? 47 : 0,
  );
  const mine = said
    ? 29 + Math.min(2, rows(`${said.nameKo} ${said.text}`, 14)) * 28
    : 0;
  return lines + 58 + mine;
}
