// '읽기 수업' 조각(13절 C287 · C333): 보는 아이의 확인 문제 수와 문제 더 풀기.
import type { ReactNode } from "react";
import { ParentCard } from "@/components/parent/card";
import { SETTINGS_TEXT } from "@/core/parent/text/settings";
import type { ParentContext } from "@/server/parent/context";
import { readReadingSettings } from "@/server/parent/settings";
import { ReadingForm } from "../settings/reading-form";

export async function ReadingPanel(ctx: ParentContext): Promise<ReactNode> {
  return (
    <ParentCard title={SETTINGS_TEXT.reading}>
      <ReadingForm settings={await readReadingSettings(ctx)} />
    </ParentCard>
  );
}
