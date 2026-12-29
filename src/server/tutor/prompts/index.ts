// 읽기 수업의 안내문. 끝점은 엔진에 그대로 넘긴다(TutorSetup.prompts). 열쇠의 이름은 엔진(source.ts)이 읽는다.
import type { TutorPrompts } from "@/core/tutor/reading/shape";
import * as slots from "./slots";
import { stageSpec } from "./stage-spec";
import { system } from "./system";
import { start, turn } from "./turn";

export const tutorPrompts: TutorPrompts = {
  ...slots,
  system,
  stageSpec,
  start,
  turn,
};
