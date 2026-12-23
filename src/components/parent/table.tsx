// 부모 화면 공용 표(부모 화면 1차 묶음 0). 좁은 화면에서는 표만 옆으로 밀리고 화면은 넘치지 않는다.
import type { ReactNode } from "react";

export type ParentTableRow = { key: string; cells: readonly ReactNode[] };

export function ParentTable({
  caption,
  head,
  rows,
}: {
  /** 보조 기술이 읽는 표 이름. */
  caption: string;
  head: readonly string[];
  /** 줄마다 첫 칸은 줄 이름이다. */
  rows: readonly ParentTableRow[];
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-left text-base tabular-nums">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b-2 border-ink">
            {head.map((name) => (
              <th key={name} scope="col" className="px-2 py-2 text-ink-soft">
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key} className="border-b border-ink-off-edge">
              {row.cells.map((cell, at) =>
                at === 0 ? (
                  <th
                    key={head[at]}
                    scope="row"
                    className="px-2 py-2 font-bold"
                  >
                    {cell}
                  </th>
                ) : (
                  <td key={head[at]} className="px-2 py-2">
                    {cell}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
