// 선생님의 말을 화면이 스스로 소리로 읽는다(13절 C324). 교실(classroom.tsx)이 차례마다 한 번 부른다.
import { useEffect, useRef } from "react";
import type {
  LiveSay,
  LiveSound,
  LiveView,
} from "@/core/tutor/reading/contract";
import { useIsSoundOn } from "./speech";
import { canSound, isPageHidden, player, setTapLesson } from "./voice-page";
import { type Part, splitParts } from "./voice-parts";
import type { Heard, Reading, VoicePlayer } from "./voice-player";
import { takeStart } from "./wake";

export type TeacherVoiceAt = {
  view: LiveView;
  /** 이 말이 속한 차례(선생님의 차례 동안에는 view.turn + 1). 수업을 열 때의 첫 말은 0. */
  no: number;
  /** 지금까지 온 말(차례 순). 선생님의 차례 동안에는 줄이 닫히는 대로 늘어난다. */
  say: readonly LiveSay[];
  /** 앞에서 이미 다 한 말로 돌아온 것인가(응답 없는 차례 뒤, 되살린 수업). 참이면 스스로 다시 읽지 않는다. */
  isOld: boolean;
};

/** 차례 no 의 말을 읽는 이름. 시안의 말풍선이 쓰는 이름과 같아, 그 '듣기'가 '멈춤'으로 보인다. */
export const sayKeyOf = (no: number) => `say:${no}`;
/** 읽을 토막. 영어 문장의 뜻은 읽지 않는다. */
export const partOf = (line: LiveSay): Part =>
  line.type === "talk"
    ? { text: line.ko, lang: "ko" }
    : { text: line.en, lang: "en" };
/** 이 차례의 몇 번째 부름인가. 응답이 끝났으면 그 차례의 마지막 부름이다. */
const roundOf = ({ pending }: LiveView, no: number) =>
  no === 0 ? 0 : pending?.turn === no ? pending.round : 1;

type Now = {
  no: number;
  /** 아이가 누른 때. 소리의 때를 여기서부터 잰다. */
  from: number;
  /** muted: 소리가 꺼져 있거나 낼 수 없음 · hidden: 말이 왔을 때 쪽이 숨어 있었음 */
  how: "waiting" | "reading" | "muted" | "hidden";
  /** 읽기에 넘긴 줄의 수. */
  count: number;
  /** 아이가 이 말을 말풍선의 '듣기'로 들었는가(Said). */
  isAgain: boolean;
};
/** 다 온 말 하나에 대해 아이가 들은 것. */
type Said = {
  /** 화면이 스스로 읽은 것이 지금까지 어디까지 났는가. 이 쪽이 맡지 않은 말(새로 고치기 전의 말)이면 null. */
  heard: (() => Heard) | null;
  /** 말풍선의 '듣기'로 이 말의 소리가 한 번이라도 났는가. */
  isAgain: boolean;
  /** 스스로 읽었든 '듣기'로 들었든, 소리가 이 말을 끝까지 읽은 적이 있는가. */
  isRead: boolean;
};

/** 교실 하나(수업 하나)의 말을 차례로 읽는다. 그려질 때마다 update 를 부른다. */
export function teacherReaderOf({
  voice,
  tell,
  clock,
  takeStart,
  isHidden,
}: {
  voice: Pick<VoicePlayer, "begin" | "stop" | "state" | "subscribe">;
  /** 소리의 때를 알린다. 화면은 쓰지 않고(서버로도 보내지 않는다) 시험이 받는다. */
  tell?: (sound: LiveSound) => void;
  clock: () => number;
  /** 수업을 여는 누름의 때(wake.ts). 이 쪽에서 누르지 않았으면 null. */
  takeStart: () => number | null;
  /** 쪽이 지금 숨어 있는가. */
  isHidden: () => boolean;
}) {
  let isFirst = true;
  /** 말이 다 온 마지막 차례. 그 차례까지의 말은 다시 읽지 않는다. */
  let doneNo = -1;
  let now: Now | null = null;
  let reading: Reading | null = null;
  /** 다 온 마지막 말. */
  let last: Said = { heard: null, isAgain: false, isRead: false };
  /** 지금 말풍선에 있는 말의 이름. 받다 만 말이 빠지면 앞의 말이 다시 보인다. */
  let shownKey: string | null = null;
  let playingKey: string | null = null;

  /** 말풍선에 있는 말의 소리가 났는지, 끝까지 났는지 적는다. 스스로 읽는 것과 '듣기'는 이름이 같아, 스스로 읽는 것이 끝난 뒤에 난 소리만 '듣기'로 본다. */
  function look() {
    const { playing, now: sounding, lastResult } = voice.state();
    const isOwn = reading?.heard().state === "playing";
    if (sounding && sounding.key === shownKey && !isOwn)
      (now ?? last).isAgain = true;
    const isOver = playing === null && playingKey !== null;
    // 아직 오는 중인 말은 끝까지 읽었다고 하지 않는다
    if (isOver && playingKey === shownKey && lastResult === "ended" && !now)
      last.isRead = true;
    playingKey = playing;
  }

  function update({
    view,
    no,
    say,
    isOld,
    isOn,
  }: TeacherVoiceAt & { isOn: boolean }) {
    const { lessonId, phase } = view;
    if (lessonId === null) return;
    const startAt = isFirst ? takeStart() : null;
    // 새로 고쳤거나 다른 탭에서 연 수업으로 옮겨 온 것이면, 지금 보이는 말은 지난 말이다
    const isOpening = no === 0 && startAt !== null;
    if (isFirst && !isOpening && phase !== "teacher" && say.length > 0)
      doneNo = no;
    isFirst = false;
    shownKey = say.length > 0 ? sayKeyOf(no) : null;
    if (isOld) {
      // 받다 만 말은 화면에서 빠졌다
      if (now) reading?.stop();
      now = null;
      return;
    }
    if (say.length === 0) {
      if (now?.no === no && now.how === "waiting") return;
      // 아이가 방금 냈다. 읽던 것을 멈추고 이때부터 잰다
      voice.stop();
      now = { no, from: clock(), how: "waiting", count: 0, isAgain: false };
      return;
    }
    if (no <= doneNo) {
      now = null;
      return;
    }
    if (now?.no !== no)
      now = {
        no,
        from: startAt ?? clock(),
        how: "waiting",
        count: 0,
        isAgain: false,
      };
    const parts = say.map(partOf);
    const place = { lessonId, kind: "say", turn: no } as const;
    const round = roundOf(view, no);
    if (now.how === "waiting") {
      // 숨은 쪽에서는 읽기 시작하지 않는다. 다시 보여도 이 말은 지난 말이라 뒤늦게 읽지 않는다
      now.how =
        !isOn || !canSound(view) ? "muted" : isHidden() ? "hidden" : "reading";
      if (now.how === "reading")
        reading = voice.begin(sayKeyOf(no), parts, now.from, (report) =>
          tell?.({ ...report, ...place, round }),
        );
    } else if (now.how === "reading" && parts.length > now.count)
      reading?.add(parts.slice(now.count));
    now.count = parts.length;
    if (phase === "teacher") return;
    doneNo = no;
    const unread = unreadOf(parts, now.how === "hidden" ? "stopped" : "muted");
    last = {
      heard:
        now.how === "reading" && reading
          ? reading.heard
          : () => ({
              parts: unread.parts,
              played: 0,
              soundMs: null,
              state: "silent",
            }),
      isAgain: now.isAgain,
      isRead: false,
    };
    if (now.how === "reading") reading?.close();
    // 소리를 낼 수 없는 서버이면 알릴 것도 없다
    else if (canSound(view)) tell?.({ ...unread, ...place, round });
    now = null;
  }
  return {
    update,
    /** 재생기를 지켜보기 시작한다. 돌려준 함수로 그만둔다. */
    watch: () => voice.subscribe(look),
    /**
     * 아이가 누른 때에 선생님의 지난 말이 소리로 어디까지 났는가(LiveAct.heard, 13절 C325). 읽기가 멈추기 전, 누른 그 처리 안에서 부른다.
     * 화면이 스스로 읽은 것만 재고, 아이가 눌러 들은 소리는 섞지 않는다. 다만 스스로 읽은 것이 끝까지 나지 않았고
     * 그 뒤에 같은 말을 '듣기'로 들었으면 넣지 않는다. 글로만 보였다고 전하면 사실이 아니기 때문이다.
     */
    heard: () => {
      const own = last.heard?.();
      return own?.state === "silent" && last.isAgain ? undefined : own;
    },
    /** 소리가 다 온 마지막 말을 끝까지 읽은 적이 있는가. */
    isRead: () => last.isRead,
    /** 교실이 닫혔다(수업이 끝났다). */
    leave: () => voice.stop(),
  };
}
/** 한 토막도 읽지 않은 말의 기록. 쪽이 숨어 읽지 않은 것은 읽다가 숨은 것과 같은 이름(stopped)으로 적는다. */
const unreadOf = (parts: Part[], result: "muted" | "stopped") => {
  const all = splitParts(parts);
  return {
    parts: all.length,
    chars: all.reduce((sum, { text }) => sum + text.length, 0),
    requestMs: null,
    loadedMs: null,
    firstSoundMs: null,
    endMs: null,
    played: 0,
    retakes: 0,
    pausedParts: 0,
    result,
  };
};

/** 돌려주는 두 함수는 부른 때의 것을 준다(teacherReaderOf 의 heard · isRead). */
export function useTeacherVoice(
  at: TeacherVoiceAt,
): Pick<ReturnType<typeof teacherReaderOf>, "heard" | "isRead"> {
  const isOn = useIsSoundOn();
  const kept = useRef<ReturnType<typeof teacherReaderOf> | null>(null);
  kept.current ??= teacherReaderOf({
    voice: player,
    clock: () => performance.now(),
    takeStart,
    isHidden: isPageHidden,
  });
  const reader = kept.current;
  // 읽기를 시작하기 전에 지켜본다
  useEffect(() => reader.watch(), [reader]);
  useEffect(() => {
    // 수업을 연 그때의 첫 말도 이 수업의 빠르기로 청하게, 읽기 전에 정한다(이 부품의 일은 감싼 부품의 것보다 먼저 돈다)
    setTapLesson(at.view);
    reader.update({ ...at, isOn });
  });
  useEffect(() => () => reader.leave(), [reader]);
  return reader;
}
