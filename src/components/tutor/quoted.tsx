// 말풍선의 한국어에서 따옴표로 시작하는 낱말을 한 덩이로 묶는다. 여는 따옴표가 줄 끝에 홀로 남지 않게 한다(보이지 않는 이음 글자는 사파리에서 듣지 않는다).
// 시안의 말풍선은 그린 글을 그대로 '듣기'로 넘기므로, 읽을 글자는 speech.tsx 가 plainOf 로 꺼낸다.
import { Children, Fragment, isValidElement, type ReactNode } from "react";

export const quotedKo = (ko: string): ReactNode =>
  ko.split(/((?:^|\s)'\S+)/).map((text, i) => {
    if (i % 2 === 0) return text;
    const at = text.indexOf("'");
    return (
      // biome-ignore lint/suspicious/noArrayIndexKey: 한 줄의 글은 바뀌면 줄째 새로 그린다
      <Fragment key={i}>
        {text.slice(0, at)}
        <span className="quoted">{text.slice(at)}</span>
      </Fragment>
    );
  });

/** 그릴 꼴에서 글자만 꺼낸다. */
export const plainOf = (node: ReactNode): string =>
  Children.toArray(node)
    .map((one) =>
      isValidElement<{ children?: ReactNode }>(one)
        ? plainOf(one.props.children)
        : String(one),
    )
    .join("");
