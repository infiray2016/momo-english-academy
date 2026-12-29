// 선생님이 만든 활동의 과제를 물음 한 곳에만 둔다. 물음과 지시문을 따로 적어 둘이 어긋난 일이 있었다.
// 맞는지 검사하지 않는다. 물음이 있으면 지시문(taskKo)을 종이에서 빼고, 뺀 글은 기록에 남기게 돌려준다. 준비된 활동에는 쓰지 않는다.
import { isEnAsk, packNow } from "./pack";
import type { Stage1 } from "./turn-schema";

/** 찾기의 물음이 묻기만 할 때(물음표로 끝나고 누르라는 말이 없을 때) 앱이 뒤에 잇는 글. */
const FIND_KO = "알맞은 문장을 찾아 눌러요.";

/** "…문장을 찾아요."처럼 할 일을 말하는 물음에는 잇지 않는다. 그 뒤에 이으면 '답'이 가리킬 것이 없어 물음과 어긋난다. */
const isOnlyAsking = (text: string) =>
  /[?？]\s*$/.test(text) && !/눌러|누르|누를/.test(text);

const has = (text: string | null | undefined) => Boolean(text?.trim());

/** 물음 칸에 글이 있는 활동인가. build · note · story 에는 물음 칸이 없다. */
function isAsked(stage: Stage1): boolean {
  switch (stage.kind) {
    case "find":
      return has(stage.find?.questionKo);
    case "choose":
      return has(stage.choose?.stemKo) || isEnAsk(stage);
    case "write":
      return has(stage.write.promptKo);
    case "compare":
      return has(stage.compare?.askKo);
    default:
      return false;
  }
}

export function oneTaskOf(stage: Stage1): {
  stage: Stage1;
  /** 종이에서 뺀 지시문. 뺀 것이 없으면 null. */
  unusedTaskKo: string | null;
} {
  if (!isAsked(stage)) return { stage, unusedTaskKo: null };
  const unusedTaskKo = stage.taskKo?.trim() || null;
  const asked = { ...stage, taskKo: null };
  if (asked.kind !== "find" || !asked.find)
    return { stage: asked, unusedTaskKo };
  const { questionKo } = asked.find;
  // 영어로 물은 물음에는 우리말을 잇지 않는다
  const isEn = packNow().asksInEn && !/[가-힣]/.test(questionKo);
  const whole =
    isOnlyAsking(questionKo) && !isEn
      ? `${questionKo.trim()} ${FIND_KO}`
      : questionKo;
  return {
    stage: { ...asked, find: { ...asked.find, questionKo: whole } },
    unusedTaskKo,
  };
}
