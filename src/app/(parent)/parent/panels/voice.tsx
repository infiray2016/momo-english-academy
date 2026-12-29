// '목소리' 조각(13절 C287 · C362): 보는 아이의 선생님 목소리와 말 빠르기.
import type { ReactNode } from "react";
import { ParentCard } from "@/components/parent/card";
import { VOICE_TEXT } from "@/core/parent/text/voice";
import type { ParentContext } from "@/server/parent/context";
import { readVoiceSettings } from "@/server/parent/voice";
import { VoiceForm } from "../settings/voice-form";

export async function VoicePanel(ctx: ParentContext): Promise<ReactNode> {
  return (
    <ParentCard title={VOICE_TEXT.title}>
      <VoiceForm settings={await readVoiceSettings(ctx)} />
    </ParentCard>
  );
}
