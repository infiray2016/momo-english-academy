// '단계 변경' 조각(부모 화면 1차 묶음 라 · spec 설계 6 — AC-12b · AC-12f). 고르고 바꾸는 몸은 level-change-form 이다.
// 배치 평가 전 영역에는 단추를 두지 않는다. 아이 화면에 쓰는 값이 아니라서 DB 문맥은 넘기지 않고 고를 수 있는 값만 넘긴다.
import type { ReactNode } from "react";
import { ParentCard } from "@/components/parent/card";
import {
  placementFirstLines,
  PROGRESS_TEXT as TEXT,
} from "@/core/parent/text/progress";
import type { Area } from "@/core/seed/structure";
import type { ParentContext } from "@/server/parent/context";
import {
  type AreaLevel,
  type LevelChoice,
  readLevelChoices,
} from "@/server/parent/level";
import { LevelChangeForm } from "../progress/level-change-form";

export async function LevelChangePanel(ctx: ParentContext): Promise<ReactNode> {
  return <LevelChangeView {...(await readLevelChoices(ctx))} />;
}

export function LevelChangeView({
  levels,
  areas,
}: {
  levels: Record<Area, readonly LevelChoice[]>;
  areas: readonly AreaLevel[];
}) {
  const placed = areas.flatMap(({ area, at }) =>
    at
      ? [
          {
            area,
            levels: levels[area],
            level: at.level,
            unit: at.unit,
            alphabetOpen: at.alphabetOpen,
            inProgress: at.inProgress,
            unseenFeedback: at.unseenFeedback,
          },
        ]
      : [],
  );
  const waiting = areas.flatMap(({ area, at }) => (at ? [] : [area]));
  return (
    <ParentCard title={TEXT.change}>
      {placed.length > 0 ? <LevelChangeForm areas={placed} /> : null}
      {placementFirstLines(waiting).map((line) => (
        <p key={line} data-placement-first="" className="text-ink-soft">
          {line}
        </p>
      ))}
    </ParentCard>
  );
}
