// '영역별 진도' 조각(부모 화면 1차 묶음 나 · spec 설계 2-1). 단어 숙달과 최근 성적 막대는 학습 평가 체계(P12) 뒤에 그린다.
import Link from "next/link";
import type { ReactNode } from "react";
import { AREA_TONE } from "@/components/activities/common";
import { FOCUS_RING } from "@/components/board/board";
import { ParentCard } from "@/components/parent/card";
import { lessonCondition, type UnitLessons } from "@/core/parent/conditions";
import {
  levelText,
  HOME_TEXT as TEXT,
  unitPlace,
  unitText,
} from "@/core/parent/text/home";
import { conditionLine } from "@/core/parent/text/progress";
import type { Area } from "@/core/seed/structure";
import { cn } from "@/lib/utils";
import type { ParentContext } from "@/server/parent/context";
import {
  type AreaProgress,
  readProgressCells,
} from "@/server/parent/progress-cells";
import { AreaChip } from "./today";

/** '진도·단계' 탭(tabs.tsx PARENT_TABS 의 주소 — 그 파일이 이 조각을 가져오므로 되가져오지 않는다). */
const PROGRESS_PATH = "/parent/progress";

export async function ProgressCellsPanel(
  ctx: ParentContext,
): Promise<ReactNode> {
  return <ProgressCellsView areas={await readProgressCells(ctx)} />;
}

export function ProgressCellsView({
  areas,
}: {
  areas: readonly AreaProgress[];
}) {
  return (
    <ParentCard
      title={TEXT.progress}
      right={
        <Link
          href={PROGRESS_PATH}
          className={cn(
            "flex min-h-11 items-center rounded-md border-2 border-ink bg-paper px-4",
            FOCUS_RING,
          )}
        >
          {TEXT.manage}
        </Link>
      }
    >
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {areas.map(({ area, at }) => (
          <li
            key={area}
            data-progress-area={area}
            className="flex flex-col gap-3 rounded-card border border-ink-off-edge p-4"
          >
            <div className="flex items-center justify-between gap-2">
              <AreaChip area={area} />
              {at === null ? (
                <span className="text-ink-soft">{TEXT.notStarted}</span>
              ) : (
                <span className="font-heading text-2xl leading-tight">
                  {levelText(at.level)}
                </span>
              )}
            </div>
            {at === null ? null : (
              <>
                <p>{unitText(at.unit, at.topic)}</p>
                <div
                  role="img"
                  aria-label={unitPlace(at.unit, at.cells.length)}
                  className="flex gap-1.5"
                >
                  {at.cells.map((cell, i) => (
                    <span
                      // biome-ignore lint/suspicious/noArrayIndexKey: 칸의 자리가 곧 단원 번호다
                      key={i}
                      data-unit-cell={cell}
                      className={cn(
                        "h-3 flex-1 rounded-full border",
                        // 수업 목록 위 띠와 같은 표시: 통과한 단원은 먹색, 지금 단원은 영역 색
                        cell === "passed" && "border-ink bg-ink",
                        cell === "current" &&
                          cn("border-ink", AREA_TONE[area].className),
                        cell === "upcoming" && "border-ink-off-edge",
                      )}
                    />
                  ))}
                </div>
                <LessonLine area={area} lessons={at.lessons} />
              </>
            )}
          </li>
        ))}
      </ul>
    </ParentCard>
  );
}

/** 이 단원에서 끝낸 수업 수. AI 읽기 수업만 있는 단계에는 줄이 없다. */
function LessonLine({ area, lessons }: { area: Area; lessons: UnitLessons }) {
  const line = conditionLine(lessonCondition(area, lessons));
  return line === null ? null : (
    <p className="text-ink-soft tabular-nums">{line}</p>
  );
}
