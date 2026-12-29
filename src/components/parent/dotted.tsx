// 가운뎃점으로 나뉜 짧은 글(부모 화면). 줄은 토막 사이에서만 바뀌고 '말한 문장 7개' 같은 토막은 끊기지 않는다.
// 토막이 화면보다 길어질 수 있는 글(까닭 · 안내 문장)에는 쓰지 않는다.
import { Fragment } from "react";

const SEPARATOR = " · ";

export function Dotted({ text }: { text: string }) {
  const parts = text.split(SEPARATOR);
  return (
    <span>
      {parts.map((part, at) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: 토막의 차례가 곧 이름이다
        <Fragment key={at}>
          {at === 0 ? null : " "}
          <span className="whitespace-nowrap">
            {at === parts.length - 1 ? part : `${part}${SEPARATOR.trimEnd()}`}
          </span>
        </Fragment>
      ))}
    </span>
  );
}
