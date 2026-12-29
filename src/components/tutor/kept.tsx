import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { LiveDesk, LiveKept } from "@/core/tutor/reading/contract";
import { Sound, Stop } from "./parts/icons";
import type { Paper } from "./parts/player";
import { isEnglish } from "./passage";
import { readAllKeyOf } from "./voice/read-first";
import { useCanHear, useSpeech } from "./voice/speech";
import { useWording } from "./wording";

/** 이야기 종이이면 그 제목. 답을 내는 활동과 달리 물음이 없어 제목으로 부른다. */
export const storyTitleOf = (desk: LiveDesk | null | undefined) =>
  desk?.stage.kind === "story" ? (desk.story?.title ?? null) : null;

/** 앱이 지키는 '하던 활동'을 알리는 쪽지. 누르는 것이 아니다. 선생님이 적은 까닭(whyKo)은 여기에 쓰지 않는다. */
export const KeptSlip = ({
  askKo,
  storyTitle,
}: LiveKept & { storyTitle: string | null }) => {
  const wording = useWording();
  return (
    <p className="kept-slip">
      <b>{storyTitle ? wording("보던 이야기") : "하던 활동"}</b>{" "}
      <span
        className="kept-ask"
        lang={storyTitle || isEnglish(askKo) ? "en" : undefined}
      >
        {storyTitle ?? askKo}
      </span>{" "}
      <small>이걸 마치면 다시 나와요</small>
    </p>
  );
};

/** 종이 머리의 꼬리표에 함께 적을 말들. 좁으면 말과 말 사이에서 줄을 바꾼다. */
export const Tags = ({ texts }: { texts: string[] }) =>
  texts.map((text, i) => (
    <span key={text}>
      {i > 0 ? " · " : null}
      <span className="tag-text">{text}</span>
    </span>
  ));

/** 이야기 종이의 글 전체를 차례로 듣는 단추. 읽는 중에 다시 누르면 멈춘다. 소리가 꺼져 있거나 낼 수 없거나 이야기 종이가 아니면 없다. */
export function ReadAllButton({
  paper: { key, stage, story },
  onStart,
  onPress = null,
}: {
  paper: Pick<Paper, "key" | "stage" | "story">;
  /** 읽기 시작하기 바로 앞에 부른다. */
  onStart?: () => void;
  /** 긴 글을 뜻까지 읽고 들은 데까지를 세는 길(read-first.ts). 없으면 영어만 읽는다. */
  onPress?: (() => void) | null;
}) {
  const { playing, readAll } = useSpeech();
  const canHear = useCanHear();
  if (!canHear || stage.kind !== "story" || !story) return null;
  const name = readAllKeyOf({ key });
  const isReading = playing === name;
  const press =
    onPress ??
    (() =>
      readAll(
        name,
        story.sentences.map(({ en }) => ({ text: en, lang: "en" })),
      ));
  return (
    <button
      type="button"
      className="read-all"
      onClick={() => {
        if (!isReading) onStart?.();
        press();
      }}
    >
      {isReading ? <Stop /> : <Sound />}
      {isReading ? "그만 듣기" : "글 전체 듣기"}
    </button>
  );
}
/** 시안의 종이 머리에는 단추의 자리가 없어, 그려진 머리에 넣는다. 종이가 바뀌면 새로 만들어야 새 머리를 찾는다(부르는 쪽의 key). */
export function ReadAll({
  paper,
  onStart,
  onPress,
}: {
  paper: Paper;
  onStart: () => void;
  onPress: (() => void) | null;
}) {
  const mark = useRef<HTMLSpanElement>(null);
  const [head, setHead] = useState<Element | null>(null);
  useLayoutEffect(() => {
    setHead(mark.current?.parentElement?.querySelector(".paper-head") ?? null);
  }, []);
  return (
    <>
      <span ref={mark} hidden />
      {head
        ? createPortal(
            <ReadAllButton paper={paper} onStart={onStart} onPress={onPress} />,
            head,
          )
        : null}
    </>
  );
}
