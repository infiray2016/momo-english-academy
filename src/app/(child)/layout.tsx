// 아이 화면 틀(4절 밝은 책상, plan-p10a 바뀌는 파일 · UI · UX 묶음 2-가). 책상 바탕 · 본문 글꼴 · 낱말 단위 줄바꿈은
// 루트(layout.tsx · globals.css)와 보드(ChildScreen)가 맡고, 이 틀은 아이 화면 묶음을 표시한다(lang="ko" 는 <html>).
// 집 선생님(선생님 화면 plan 값 9)을 서버에서 읽어 아이 화면 조각에 나눈다 — 문구 표의 [이름] 자리. 읽기 실패 · 고르기 전은 null('선생님').
// iPad Google 음성(spec 설계 6 (4) · plan 묶음 바 · 어긋남 7 · 위험 8, 13절 C263 (3)): tts.mode · speech.discard_mode 를 질의 한 번으로 읽어
// 표지 조각(ScopeSettingsMark)에 넘긴다 — 조각이 기기 판정과 함께 '범위 설정'을 문서 메모리에 둔다(회화 고르기 누름의 잠금 풀기가 읽음).
// 요청마다 질의를 잇달아 하나 더 기다리지 않게 집 선생님 읽기와 나란히 읽는다(Promise.all). 읽지 못하면(키 없음 · 꼴이 틀림 · DB 오류) null —
// 범위 설정 아님(지금 동작)이고 오류 이름만 남긴다.
// 이 기기에 지금 아이가 적혀 있지 않으면 ChildWatch 에 알려 한 번 적게 한다(여러 자녀 고침 1 — 수업 · 배치 · 결과 쪽이 모두 이 틀 아래다).
// 화면이 그려진 아이(child)는 ChildWatch 가 낡은 창을 알아보고, 아이 id 가 없는 요청이 함께 보내는 데 쓴다(ScreenChildProvider).
import { connection } from "next/server";
import { z } from "zod";
import { ScreenChildProvider } from "@/components/child/screen-child";
import {
  type ScopeSettingsInput,
  ScopeSettingsMark,
} from "@/components/doc-boundary";
import { TeacherProvider } from "@/components/teacher/teacher-provider";
import {
  DISCARD_MODE_KEY,
  discardModeFrom,
} from "@/core/speech/discard-settings";
import {
  TTS_MODE_KEY,
  TTS_SESSION_FROM_LEVEL_KEY,
  ttsModeFrom,
  ttsSessionFromLevelOf,
} from "@/core/tts/settings";
import { requireAccess } from "@/server/access/guard";
import { readChildFrame } from "@/server/profile";
import { getSettings } from "@/server/settings";
import { householdTeacher } from "@/server/teacher";
import { ChildWatch } from "./child-watch";

/** 범위 설정의 재료 두 값과 말하기 · 쓰기에 거는 첫 단계(질의 한 번, 13절 C378 (2)). 읽지 못하면 null. */
async function scopeSettingsInput(): Promise<ScopeSettingsInput> {
  try {
    const values: Record<string, unknown> = await getSettings({
      [TTS_MODE_KEY]: z.unknown(),
      [DISCARD_MODE_KEY]: z.unknown(),
      [TTS_SESSION_FROM_LEVEL_KEY]: z.unknown().optional(),
    });
    const read = (key: string) => values[key];
    return {
      ttsMode: ttsModeFrom(read),
      discardMode: discardModeFrom(read),
      sessionFromLevel: ttsSessionFromLevelOf(read(TTS_SESSION_FROM_LEVEL_KEY)),
    };
  } catch (error) {
    console.error(
      `음성 범위 설정 읽기 실패(${error instanceof Error ? error.name : "unknown"})`,
    );
    return null;
  }
}

export default async function ChildLayout({ children }: LayoutProps<"/">) {
  // 관문(proxy)에만 기대지 않고 DB 를 읽기 전에 접근 쿠키를 확인한다(13절 C247 보완 1)
  await requireAccess();
  // DB 를 읽는 틀이라 요청 때 그린다(빌드 때 미리 그리지 않는다)
  await connection();
  const [teacher, scopeSettings, { remember, child }] = await Promise.all([
    householdTeacher(),
    scopeSettingsInput(),
    readChildFrame(),
  ]);
  return (
    <div data-child-area="" className="min-h-dvh bg-desk font-sans text-ink">
      <ScopeSettingsMark settings={scopeSettings} />
      <ChildWatch remember={remember} child={child} />
      <ScreenChildProvider value={child}>
        <TeacherProvider value={teacher}>{children}</TeacherProvider>
      </ScreenChildProvider>
    </div>
  );
}
