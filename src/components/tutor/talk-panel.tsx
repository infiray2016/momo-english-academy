import { useLayoutEffect, useRef } from "react";
import { MAX_TALK } from "./papers";
import { Close } from "./parts/icons";

/** 질문하기. 시안의 '선생님께 말해요' 판에서 마이크와 보기 카드를 뺀 글 칸이다. 책상의 답과 따로 보낸다. */
export function TalkPanel({
  text,
  isLocked,
  onText,
  onSend,
  onClose,
}: {
  /** 쓰던 글은 화면이 들고 있어, 선생님의 새 말이 와도 지워지지 않는다. */
  text: string;
  isLocked: boolean;
  onText: (text: string) => void;
  onSend: (text: string) => void;
  onClose: () => void;
}) {
  const field = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => field.current?.focus({ preventScroll: true }), []);
  // 글이 바뀌거나 칸의 너비가 달라지면(되살린 글이 든 채로 화면이 자리를 잡을 때) 높이를 다시 잰다
  // biome-ignore lint/correctness/useExhaustiveDependencies: 글이 바뀔 때마다 다시 잰다
  useLayoutEffect(() => {
    const node = field.current;
    if (!node) return;
    let width = -1;
    const fitHeight = () => {
      if (node.clientWidth === width) return;
      width = node.clientWidth;
      node.style.height = "auto";
      node.style.height = `${node.scrollHeight + 6}px`;
    };
    fitHeight();
    const watch = new ResizeObserver(fitHeight);
    watch.observe(node);
    return () => watch.disconnect();
  }, [text]);
  const send = () => {
    if (!isLocked && text.trim()) onSend(text.trim());
  };
  return (
    <section className="ask-panel talk-panel" aria-label="질문하기">
      <header>
        <h3>질문하기</h3>
        <button
          type="button"
          className="round"
          aria-label="닫기"
          onClick={onClose}
        >
          <Close />
        </button>
      </header>
      <p className="talk-guide" id="talk-guide">
        <span>궁금한 것을 물어봐요.</span> <span>우리말로 적어도 돼요.</span>
      </p>
      <form
        className="type-row"
        onSubmit={(event) => {
          event.preventDefault();
          send();
        }}
      >
        <textarea
          ref={field}
          value={text}
          rows={1}
          maxLength={MAX_TALK}
          autoComplete="off"
          readOnly={isLocked}
          aria-label="선생님께 물어볼 말"
          aria-describedby="talk-guide"
          onChange={(event) => onText(event.target.value.replace(/\n/g, " "))}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
            event.preventDefault();
            send();
          }}
        />
        <button
          type="submit"
          className="small-ink"
          disabled={isLocked || !text.trim()}
        >
          보내기
        </button>
      </form>
    </section>
  );
}
