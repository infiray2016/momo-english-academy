import { Check, Dot, Pencil } from "../icons";
import type { Paper } from "../player";
import type { Verdict } from "../types";

/** 이 종이에서 보일 판정. 혼자 해 보기에서는 낸 뒤에도 맞고 틀림을 보이지 않는다. */
export const verdictOf = (paper: Paper) => (paper.solo ? null : paper.verdict);

/** 잘한 자리의 도장과 다시 볼 자리의 연필 쪽지. 답한 그 자리에 붙는다. */
export function Stamp({ paper }: { paper: Paper }) {
  const verdict = verdictOf(paper);
  if (verdict === "right" || (paper.isPraised && verdict === null))
    return (
      <span className="stamp is-right" role="status">
        <Check />
        {verdict === "right" ? "맞아요" : "좋아요"}
      </span>
    );
  if (verdict === "wrong")
    return (
      <span className="stamp is-wrong" role="status">
        <Pencil />
        다시 봐요
      </span>
    );
  return null;
}

/** 고른 것에 붙는 이름표. 색과 테두리를 가려내지 못해도 글과 아이콘으로 알 수 있다. */
export function Mark({
  verdict = null,
  label = "고른 답",
}: {
  verdict?: Verdict | null;
  label?: string;
}) {
  if (verdict === "right")
    return (
      <span className="mark is-right">
        <Check />
        맞아요
      </span>
    );
  if (verdict === "wrong")
    return (
      <span className="mark is-wrong">
        <Pencil />
        다시 봐요
      </span>
    );
  // 고른 상태는 단추의 aria-pressed 가 읽어 주므로 글은 눈으로만 보인다
  return (
    <span className="mark" aria-hidden="true">
      <Dot />
      {label}
    </span>
  );
}
