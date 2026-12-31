// 말하기 · 쓰기 수업 카드의 누름에서 소리 출력을 깨우는 자리(13절 C378 (2)). iPad 의 Google 음성은 누름을 처리하는 안에서 만든 소리 출력으로만 소리가
// 나고, 기기 음성을 부른 문서에서는 마이크가 깨끗하지 않아 세션이 쪽을 새로 불러온다(C262). 그래서 Google 길로 열릴 수업의 카드는 소리 없는 기기
// 발화를 하지 않고 소리 출력을 깨운다. 그러지 않으면 '오늘 배울 것'의 첫 줄이 소리 없이 지나간다. 그 밖의 수업은 지금 그대로다(lib/speech/unlock).
// 문서 단위 객체(document)는 무거워 목록 묶음에 싣지 않고 그 수업이 있는 화면에서만 받는다.

import type { Area } from "@/core/seed/structure";
import { describeDevice } from "@/core/speech/device";
import { ttsSessionOn } from "@/core/tts/session";
import { deviceFacts } from "@/lib/speech/device-facts";
import {
  deviceVoiceCalled,
  docLeaving,
  markNextOnGoogle,
  scopeSettingsOf,
  sessionFromLevelOf,
} from "./doc-marks";
import { peekTtsWakeable } from "./peek";

/** 이 영역 · 단계의 세션이 이 기기에서 Google 길로 열리는가(iPad 의 범위 설정이고 문턱 단계 이상). */
export function sessionOnGoogle(
  area: Area | undefined,
  level: number | undefined,
): boolean {
  return (
    scopeSettingsOf() === true &&
    area !== undefined &&
    level !== undefined &&
    ttsSessionOn({ area, level }, sessionFromLevelOf())
  );
}

/**
 * 화면이 열릴 때 부른다: 문서 단위 객체를 미리 만들어 둔다(소리 출력은 누름에서야 만들어진다). renew 이고 이 문서가 기기 음성을 부른 적이 있으면(앞에
 * 읽기 수업을 함) 쪽을 한 번 새로 불러온다. 세션을 연 뒤에 새로 불러오면 누름이 사라져 첫 줄의 소리가 나지 않기 때문이다.
 */
export async function prepareSessionWake(
  { renew }: { renew: boolean },
  reload: () => void = () => window.location.reload(),
): Promise<void> {
  if (docLeaving()) return;
  if (deviceVoiceCalled()) {
    if (renew) reload();
    return;
  }
  const { ttsDocumentFor } = await import("./document");
  ttsDocumentFor("all", describeDevice(deviceFacts()), { iosScope: true });
}

/** 누름을 처리하는 안에서, 첫 await 보다 앞에 부른다. 객체를 아직 받지 못했으면 깨우지 못한다. */
export function wakeSessionVoice(): void {
  markNextOnGoogle();
  try {
    peekTtsWakeable()?.wake();
  } catch {
    // 수업 시작을 막지 않는다
  }
}

/** 하던 수업의 카드처럼 서버를 거치지 않고 그 세션으로 가는 누름에서 부른다. Google 길로 열릴 단계가 아니면 아무 일도 하지 않는다. */
export function wakeForSession(area: Area, level: number): void {
  if (sessionOnGoogle(area, level)) wakeSessionVoice();
}
