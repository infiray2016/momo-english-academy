// 화면 시험(e2e)에서 읽기 수업을 걸을 때의 가짜 선생님. 가짜 AI 서버(tests/e2e/fake-ai-server.ts)의 프로세스에서 돈다.
// 응답은 fake-teacher.ts 의 대본 그대로이고, checks 를 넘기면 그 차례로 확인 문제를 내고 틀린 뒤에는 실제 선생님처럼 오늘 글을 다시 올리려 한다(13절 C350).
// 앱은 그때 막힌 문제를 그대로 두어야 한다. 시제품의 걷기 도구(walk-six.mjs 의 serveFive)를 옮긴 것이다.
import { readFileSync } from "node:fs";
import type { PackJson } from "@/core/tutor/reading/material";
import { inPack } from "@/core/tutor/reading/pack";
import type { LiveSource } from "@/core/tutor/reading/source";
import { afterReplyOf, fakeTextOf, liveWireOf } from "./fake-teacher";
import { sourceFor } from "./seed-lesson";

/** 규칙의 args. JSON 으로 온다. */
export type WalkTeacherArgs = {
  /** 저장소 뿌리에서 본 수업 파일의 길. */
  file: string;
  /** 확인 문제의 차례. 없으면 대본이 셋을 고른다. */
  checks?: readonly string[];
  /** 확인 문제가 나오기 전에 이야기 종이에서 받는 입력의 수(checks 를 넘길 때만). */
  teach?: number;
  /** 마치자는 말에 덧붙일 영어 문장과 뜻. 말풍선에서 누르면 들리는 줄이 된다. */
  endLine?: { en: string; ko: string };
  /** 이 말들만 하고 책상은 그대로 둔다. 글을 그대로 내므로 {NAME} 을 넣을 수 있다. */
  sayKo?: readonly string[];
};

const DID = "[앱] 방금 아이가 한 것: ";
const TALK_PLACE =
  /입력의 자리: (?:'질문하기' 칸|선생님이 내어 준 말|'모르겠어요' 단추)/;
const isDid = (text: string) =>
  !TALK_PLACE.test(text.split(DID).at(-1) as string);
const isWrong = (text: string) => /앱의 판정: 틀림/.test(text);
const isStuck = (text: string) =>
  (text.split(DID).at(-1) as string).startsWith(
    "[입력의 자리: '모르겠어요' 단추",
  );
const talkOf = (talkKo: string) => ({ talkKo, en: "", meaningKo: "" });
const talk = (ko: string) => talkOf(`(가짜 선생님) ${ko}`);

const sources = new Map<string, LiveSource>();
function sourceOf(file: string): LiveSource {
  const known =
    sources.get(file) ??
    sourceFor(JSON.parse(readFileSync(file, "utf8")) as PackJson);
  sources.set(file, known);
  return known;
}

/** 대본에 맡길 차례이면 null. */
function orderedOf(
  asked: readonly string[],
  {
    checks,
    teach = 1,
    endLine,
  }: Pick<WalkTeacherArgs, "teach" | "endLine"> & { checks: readonly string[] },
  askCardsKo: readonly string[],
) {
  const reread = liveWireOf({
    lines: [talk("다시 볼까요? 오늘 글을 한 번 더 읽어 봐요.")],
    help: "reread",
    useMaterial: "m1",
  });
  const end = liveWireOf({
    lines: [
      talk("끝까지 잘 들었어요. 오늘은 여기까지 할까요?"),
      ...(endLine
        ? [{ talkKo: "", en: endLine.en, meaningKo: endLine.ko }]
        : []),
    ],
    done: true,
    askExamples: askCardsKo.slice(0, 4),
  });
  const last = asked.at(-1) ?? "";
  if (isStuck(last)) return reread;
  if (afterReplyOf(last)) return isWrong(last) ? reread : null;
  // 틀린 뒤에 물으면 실제 선생님처럼 글을 다시 보자고 한다
  if (!isDid(last)) return isWrong(asked.findLast(isDid) ?? "") ? reread : null;
  /** 다음에 낼 확인 문제의 차례. 틀렸으면 지금 문제다. */
  const next = asked.filter((t) => isDid(t) && !isWrong(t)).length - teach;
  if (isWrong(last)) return next === checks.length - 1 ? end : reread;
  if (next < 0) return null;
  const item = checks[next];
  return item === undefined
    ? end
    : liveWireOf({
        lines: [talk("글을 떠올리며 하나 풀어 볼까요?")],
        useMaterial: item,
        isCheck: true,
      });
}

/** 받은 요청에 낼 응답의 JSON. */
export function tutorAnswerOf(body: unknown, args: unknown): unknown {
  const { file, checks, teach, sayKo, endLine } = args as WalkTeacherArgs;
  if (sayKo) return liveWireOf({ lines: sayKo.map(talkOf) });
  const { lesson } = sourceOf(file);
  const { messages } = body as {
    messages: { role: string; content: string }[];
  };
  const asked = messages.flatMap((m) => (m.role === "user" ? m.content : []));
  // 맺은 뒤의 대본은 지금 수업의 재료를 읽으므로, 그 수업 안에서 고른다
  const own = checks
    ? inPack(lesson, () =>
        orderedOf(asked, { checks, teach, endLine }, lesson.askCardsKo),
      )
    : null;
  return own ?? JSON.parse(fakeTextOf(lesson, messages));
}
