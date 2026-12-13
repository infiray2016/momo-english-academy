// 회화 선생님 말 수준과 잘못 들린 말(13절 C261) 묶음 B — 되받음 잡음의 짝 표가 앱 되받음 판단(core near-heard)의 규칙에 모두 드는지 대조한다(spec 설계
// '대본 묶음과 셈 도구' — 짝은 모두 되받음 판단 4 의 규칙 하나에 드는 것만 둔다, AC-7). 규칙 밖 짝을 두면 대본이 앱 알림을 재지 못한다.
import { describe, expect, it } from "vitest";
import { ECHO_SWAPS, echoNoiseOf } from "../../scripts/exp/arch-echo-noise";
import {
  nearHeardOf,
  soundsNear,
} from "../../src/core/conversation/near-heard";

describe("되받음 잡음 짝 표 ↔ 앱 되받음 판단(AC-7)", () => {
  it.each(ECHO_SWAPS.map(([from, to]) => ({ from, to })))(
    "AC-7 $from → $to 는 소리 가까움 규칙(soundsNear)에 든다",
    ({ from, to }) => {
      expect(soundsNear(to.toLowerCase(), from)).toBe(true);
    },
  );

  it.each(ECHO_SWAPS.map(([from, to]) => ({ from, to })))(
    "AC-7 $from → $to: 선생님이 '$from' 을 말한 바로 뒤 잡음이 넣은 들린 글에 앱이 되받음을 세우고 짝 낱말을 $from 으로 찾는다",
    ({ from }) => {
      const prevTeacherSay = `${from.charAt(0).toUpperCase()}${from.slice(1)}?`;
      const says = `${from.charAt(0).toUpperCase()}${from.slice(1)}.`;
      const noise = echoNoiseOf({ says, prevTeacherSay, injectedBefore: 0 });
      expect(noise).not.toBeNull();
      const near = nearHeardOf({
        heard: noise?.heard ?? "",
        prevTeacherSay,
        earlierTexts: [],
        maxWords: 3,
      });
      expect(near?.target).toBe(from);
      expect(near?.alt.toLowerCase()).toBe(says.toLowerCase());
    },
  );
});
