// 부모 화면 공용 표(부모 화면 1차 묶음 0). 좁은 화면에서는 표만 옆으로 밀리고 화면은 넘치지 않는다.
// 글이 긴 칸이 있는 표는 stack 을 켠다. 휴대폰 폭에서 한 줄을 한 묶음으로 쌓아 밀지 않고도 다 보이게 한다.
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type ParentTableRow = { key: string; cells: readonly ReactNode[] };

export function ParentTable({
  caption,
  head,
  rows,
  stack,
}: {
  /** 보조 기술이 읽는 표 이름. */
  caption: string;
  head: readonly string[];
  /** 줄마다 첫 칸은 줄 이름이다. */
  rows: readonly ParentTableRow[];
  /** 휴대폰 폭에서 쌓는다. "action" 은 마지막 칸이 단추인 표라, 쌓을 때 단추를 첫 칸 옆에 둔다. */
  stack?: "plain" | "action";
}) {
  const isAction = (at: number) => stack === "action" && at === head.length - 1;
  return (
    <div className="overflow-x-auto">
      <table
        className={cn(
          "w-full border-collapse text-left text-base tabular-nums",
          stack && "max-md:block",
        )}
      >
        <caption className="sr-only">{caption}</caption>
        <thead className={cn(stack && "max-md:hidden")}>
          <tr className="border-b-2 border-ink">
            {head.map((name) => (
              <th key={name} scope="col" className="px-2 py-2 text-ink-soft">
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className={cn(stack && "max-md:block")}>
          {rows.map((row) => (
            <tr
              key={row.key}
              className={cn(
                "border-b border-ink-off-edge",
                stack &&
                  "max-md:grid max-md:grid-cols-[1fr_auto] max-md:items-center max-md:gap-x-3 max-md:gap-y-1 max-md:py-3",
              )}
            >
              {row.cells.map((cell, at) =>
                at === 0 ? (
                  <th
                    key={head[at]}
                    scope="row"
                    className={cn(
                      "px-2 py-2 font-bold",
                      stack && "max-md:p-0",
                      stack === "plain" && "max-md:col-span-2",
                    )}
                  >
                    {cell}
                  </th>
                ) : (
                  <td
                    key={head[at]}
                    className={cn(
                      "px-2 py-2",
                      stack && "max-md:p-0",
                      stack &&
                        (isAction(at)
                          ? "max-md:col-start-2 max-md:row-start-1"
                          : "max-md:col-span-2 max-md:flex max-md:gap-3"),
                    )}
                  >
                    {stack && !isAction(at) ? (
                      <span className="shrink-0 text-ink-soft md:hidden">
                        {head[at]}
                      </span>
                    ) : null}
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
