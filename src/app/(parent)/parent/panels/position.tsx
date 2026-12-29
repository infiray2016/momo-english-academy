// '지금 단계와 단원' 조각(부모 화면 1차 묶음 라 · spec 설계 2-3 · 정본 03 '영역별 단계 바꾸기' 행 — AC-12f · AC-21a). 영역마다 단계 · 단원 · 그 단계가 된
// 날과 까닭을 보이고, 같은 칸에 통과 조건 줄을 둔다. 참고 범위와 학년 줄은 승인된 값이 없어 두지 않는다(AC-21b · AC-21c).
import type { ReactNode } from "react";
import { ParentCard } from "@/components/parent/card";
import {
  ownLevelText,
  sinceText,
  PROGRESS_TEXT as TEXT,
  unitName,
} from "@/core/parent/text/progress";
import type { ParentContext } from "@/server/parent/context";
import { type AreaLevel, readLevels } from "@/server/parent/level";
import { LevelChangeButton } from "../progress/level-change-form";
import { AreaConditions } from "./conditions";
import { AreaChip } from "./today";

export async function PositionPanel(ctx: ParentContext): Promise<ReactNode> {
  return <PositionView areas={await readLevels(ctx)} today={ctx.today} />;
}

export function PositionView({
  areas,
  today,
}: {
  areas: readonly AreaLevel[];
  today: string;
}) {
  return (
    <ParentCard title={TEXT.progress}>
      <ul className="flex flex-col gap-4">
        {areas.map(({ area, at }) => (
          <li
            key={area}
            data-position-area={area}
            className="flex flex-col gap-3 rounded-card border border-ink-off-edge p-4"
          >
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <AreaChip area={area} />
              {at === null ? (
                <span className="text-ink-soft">{TEXT.notPlaced}</span>
              ) : (
                <>
                  <span className="font-heading text-xl leading-tight">
                    {`${ownLevelText(at.level)} · ${unitName(at.unit)}`}
                  </span>
                  <LevelChangeButton area={area} />
                </>
              )}
            </div>
            {at === null ? null : (
              <>
                {at.since ? (
                  <p className="text-ink-soft">
                    {sinceText(at.since, at.level, today)}
                  </p>
                ) : null}
                <AreaConditions area={area} conditions={at.conditions} />
              </>
            )}
          </li>
        ))}
      </ul>
    </ParentCard>
  );
}
