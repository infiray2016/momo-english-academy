// '회화 선생님' 조각(부모 화면 1차 묶음 마 · 정본 03 '선생님을 골라요' · '선생님 목소리' 행): 선생님 바꾸기, 부르는 이름, 선생님 목소리 안내문(C228).
import type { ReactNode } from "react";
import { ParentCard } from "@/components/parent/card";
import { TALK_TEXT } from "@/core/parent/text/talk";
import { TEACHER_TEXT } from "@/core/teacher/name";
import type { ParentContext } from "@/server/parent/context";
import {
  readTeacherSettings,
  type TeacherSettings,
} from "@/server/parent/teacher";
import { CallNameForm } from "../settings/call-name-form";
import { TeacherForm } from "../settings/teacher-form";

export async function TeacherPanel(ctx: ParentContext): Promise<ReactNode> {
  return <TeacherSettingsView settings={await readTeacherSettings(ctx)} />;
}

export function TeacherSettingsView({
  settings,
}: {
  settings: TeacherSettings;
}) {
  const { teachers, currentKey, englishName, nickname, voiceNotice } = settings;
  return (
    <ParentCard title={TALK_TEXT.teachers}>
      {currentKey === null ? (
        <p>{TALK_TEXT.notChosen}</p>
      ) : (
        <TeacherForm teachers={teachers} currentKey={currentKey} />
      )}
      <CallNameForm englishName={englishName} nickname={nickname} />
      {voiceNotice ? (
        <p className="text-ink-soft">{TEACHER_TEXT.voiceNotice}</p>
      ) : null}
    </ParentCard>
  );
}
