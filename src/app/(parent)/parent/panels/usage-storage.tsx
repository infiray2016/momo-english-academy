// '저장 공간' 조각(부모 화면 1차 묶음 바 · spec 설계 5 '저장 공간' · '보관 중인 대화 수', AC-P11). 크기는 화면을 열 때 잰 값이다.
import type { ReactNode } from "react";
import { ParentCard } from "@/components/parent/card";
import { pieces } from "@/core/parent/text/home";
import {
  limitText,
  megabytes,
  USAGE_LEARNING_TEXT as TEXT,
} from "@/core/parent/text/usage-learning";
import type { ParentContext } from "@/server/parent/context";
import { readStorage, type StorageUsage } from "@/server/parent/storage";
import { Total, Totals } from "./today";

export async function UsageStoragePanel(
  ctx: ParentContext,
): Promise<ReactNode> {
  return <UsageStorageView data={await readStorage(ctx)} />;
}

export function UsageStorageView({ data }: { data: StorageUsage }) {
  return (
    <ParentCard title={TEXT.storage}>
      <Totals>
        <Total name={limitText(data.usedMb, data.limitMb)}>
          <span data-storage-used="">{megabytes(data.usedMb)}</span>
        </Total>
        <Total name={TEXT.talks}>{pieces(data.talks)}</Total>
      </Totals>
      <p className="text-ink-soft">{TEXT.eraseAt}</p>
    </ParentCard>
  );
}
