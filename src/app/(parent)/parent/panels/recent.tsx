// '학습 기록' 조각(부모 화면 1차 묶음 바 · spec 설계 2-5 '최근 기록', 목업 판 3). 아이가 쓰고 말한 글이 있는 수업을 새것부터 한 줄씩 보인다.
// 회화는 대화 기록 쪽으로, AI 읽기 수업은 그 수업의 쪽으로, 그 밖은 기록 하나의 전체 보기로 간다. 원문을 지운 수업은 줄만 남고 '보기'가 없다.
import Link from "next/link";
import type { ReactNode } from "react";
import { FOCUS_RING } from "@/components/board/board";
import { ParentCard } from "@/components/parent/card";
import { Dotted } from "@/components/parent/dotted";
import { ParentTable } from "@/components/parent/table";
import { dateText, titleText } from "@/core/parent/text/home";
import { readingResultText } from "@/core/parent/text/reading-record";
import {
  openName,
  openText,
  recordResultText,
  USAGE_LEARNING_TEXT as TEXT,
} from "@/core/parent/text/usage-learning";
import { TUTOR_KIND } from "@/core/seed/structure";
import { cn } from "@/lib/utils";
import type { ParentContext } from "@/server/parent/context";
import { type RecentRecord, readRecent } from "@/server/parent/recent";
import { AreaChip } from "./today";

export async function RecentPanel(ctx: ParentContext): Promise<ReactNode> {
  return <RecentView records={await readRecent(ctx)} />;
}

/** 전체 보기의 주소(plan '접점' — 대화와 AI 읽기 수업은 세션, 그 밖은 시도). 볼 것이 없으면 null. */
function hrefOf({ activity, erased, itemId }: RecentRecord): string | null {
  if (erased) return null;
  if (activity.area === "talk")
    return `/parent/records/talk/${activity.sessionId}`;
  if (activity.kind === TUTOR_KIND)
    return `/parent/records/reading/${activity.sessionId}`;
  return itemId === null ? null : `/parent/records/item/${itemId}`;
}

export function RecentView({ records }: { records: readonly RecentRecord[] }) {
  return (
    <ParentCard title={TEXT.records}>
      {records.length === 0 ? (
        <p>{TEXT.noRecord}</p>
      ) : (
        <ParentTable
          caption={TEXT.records}
          head={[TEXT.date, TEXT.area, TEXT.lesson, TEXT.result, TEXT.open]}
          stack="action"
          rows={records.map((record) => {
            const { activity, firstLine, erased, reading } = record;
            const href = hrefOf(record);
            const line = erased ? TEXT.erased : firstLine;
            return {
              key: activity.sessionId,
              cells: [
                <span key="day" className="whitespace-nowrap">
                  {dateText(activity.day)}
                </span>,
                <AreaChip key="area" area={activity.area} />,
                <span key="lesson" className="flex flex-col md:min-w-40">
                  <span>{titleText(activity)}</span>
                  {line === null ? null : (
                    <span className="line-clamp-2 text-ink-soft">{line}</span>
                  )}
                </span>,
                <span key="result" className="block md:min-w-40">
                  <Dotted
                    text={
                      reading
                        ? readingResultText(activity, reading)
                        : recordResultText(activity)
                    }
                  />
                </span>,
                href === null ? null : (
                  <Link
                    key="open"
                    href={href}
                    aria-label={openName(activity)}
                    className={cn(
                      "inline-flex min-h-11 items-center rounded-md border-2 border-ink bg-paper px-4 whitespace-nowrap",
                      FOCUS_RING,
                    )}
                  >
                    {openText(activity.area)}
                  </Link>
                ),
              ],
            };
          })}
        />
      )}
      <p className="text-ink-soft">{TEXT.noRecording}</p>
    </ParentCard>
  );
}
