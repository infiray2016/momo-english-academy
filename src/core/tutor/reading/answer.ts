// 낸 답과 준비된 답의 견줌. 대소문자 · 띄어쓰기 · 문장 부호를 고르게 한 뒤에 본다.

import { normalizeQuotes } from "@/core/seed/text";
import type { Stage, Story } from "./stage-schema";

// ── 글자 견줌 ──

/** 대소문자 · 끝 구두점 · 겹친 빈칸을 고르게 한 글. */
export const plainOf = (text: string): string =>
  normalizeQuotes(text)
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[\s.!?,;:]+$/, "");

export const sameText = (a: string, b: string) => plainOf(a) === plainOf(b);

// ── 책상 ──

export type Desk = {
  /** 준비물의 id(m1 …) 또는 새로 만든 활동의 id(t1 …). */
  id: string;
  stage: Stage;
  /** 그 활동이 쓰는 글(find 가 글 없이 오면 책상에 마지막으로 놓였던 글). */
  story: Story | null;
  /** 수업 중에 새로 만든 활동인가. */
  isMade: boolean;
  done: boolean;
};

// ── 정답과 판정 ──

export type Verdict = "right" | "wrong";

/** 정답이 있는 활동의 맞는 답들(없으면 null). */
export function answersOf(stage: Stage): string[] | null {
  if (stage.kind === "find" && stage.find) return [stage.find.answerId];
  if (stage.kind === "choose" && stage.choose) return [stage.choose.answer];
  if (stage.kind === "build" && stage.build)
    return [stage.build.answerEn, ...stage.build.alsoOk];
  if (stage.kind === "compare" && stage.compare?.answerWord)
    return [stage.compare.answerWord];
  return null;
}

/** 답이 정답 칸과 같은가. 정답이 없는 활동은 null. */
export function judge(stage: Stage, answer: string): Verdict | null {
  const answers = answersOf(stage);
  if (answers === null) return null;
  return answers.some((a) => sameText(a, answer)) ? "right" : "wrong";
}

// ── 아이 대본 ──

/** 아이가 한 일 하나(화면 데모가 그대로 읽는다). */
export type ChildAct =
  | {
      type: "answer";
      kind: "find" | "choose" | "build" | "compare";
      answer: string;
      /** 누른 문장이나 만든 문장의 글. */
      text: string;
      verdict: Verdict;
      seconds: number;
    }
  | {
      type: "read";
      kind: Stage["kind"];
      glossary: { en: string; ko: string }[];
      seconds: number;
    }
  | { type: "spoke"; heard: string; confidence: "low" | "high" }
  | { type: "said"; text: string; skippedTask: boolean }
  | { type: "asked"; text: string };
