// 이음 부품: 묶을 때 시안의 slip.ts 자리에 들어간다(build.mjs). 영어 물음을 영어 글꼴로 보이고, 우리말 할 일은 그 뒤에 작게 잇는다.
import type { SceneStage } from "./parts/scene-types";
import { slipOf as demoSlipOf, type Slip } from "./parts/slip";
import type { Ask } from "./passage";

export type { Slip };

export function slipOf(stage: SceneStage): Slip | null {
  const slip = demoSlipOf(stage);
  const { ask } = stage as { ask?: Ask };
  if (!slip || !ask) return slip;
  const text = (
    <>
      <span className="ask-en" lang="en">
        {ask.en}
      </span>
      {ask.ko ? (
        <>
          {" "}
          <span className="ask-task">{ask.ko}</span>
        </>
      ) : null}
    </>
  );
  // 시안의 책상은 쪽지의 글을 그대로 그리기만 한다. 그래서 요소로 넣는다
  return { ...slip, text: text as unknown as string };
}
