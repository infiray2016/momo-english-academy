import { createContext, useContext } from "react";
import type { LiveView } from "@/core/tutor/reading/contract";

/** 화면에 고정된 글을 이 수업에 맞게 바꾼다. */
export type Wording = (ko: string) => string;

/** 이야기 종이와 고르기 종이의 이름(시안의 표와 같다). */
export const STORY_KO = "이야기 읽기";
export const CHOOSE_KO = "알맞은 말 고르기";

const JOSA: Readonly<Record<string, string>> = {
  를: "을",
  는: "은",
  가: "이",
  예요: "이에요",
};
/** 비문학 글은 '이야기'라고 부르지 않는다. 뒤의 조사도 함께 바꾼다. */
export const asText: Wording = (ko) =>
  ko
    .replace("이야기 확인", "읽기 확인")
    .replace(
      /이야기(를|는|가|예요)?/g,
      (_, josa = "") => `글${JOSA[josa] ?? josa}`,
    );
/** 영어로 묻고 문장이나 구로 답하므로, 고르기 종이의 이름이 시안의 표(빈칸에 말 넣기)와 다르다. */
const asAnswer: Wording = (ko) => (ko === CHOOSE_KO ? "알맞은 답 고르기" : ko);

/** 이 수업에서 글과 활동을 부르는 법. */
export const wordingOf = ({ lesson }: Pick<LiveView, "lesson">): Wording =>
  lesson?.genreKo === "비문학" ? (ko) => asText(asAnswer(ko)) : asAnswer;

/** 화면 전체에 한 번 정해 둔다(app.tsx). '이야기 나누기'처럼 글을 가리키지 않는 말에는 쓰지 않는다. */
export const WordingContext = createContext<Wording>(asAnswer);
export const useWording = () => useContext(WordingContext);
