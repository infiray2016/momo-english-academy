// 요청자가 집을 알아볼 이름(다른 가족 spec 설계 2, 13절 C366 · C367). 링크를 연 부모에게도 보인다. 화면과 서버가 같은 함수로 다듬는다.

/** 집 이름의 가장 긴 길이(칸 꼴 상수). */
export const FAMILY_LABEL_MAX = 20;

const tidy = (text: string) =>
  text.normalize("NFC").replace(/\s+/g, " ").trim();

/** 넣은 글 → 저장할 이름. 앞뒤와 겹친 빈칸을 줄이고 한글을 한 꼴로 모은다. 비었거나 너무 길면 null. */
export function familyLabelOf(typed: unknown): string | null {
  if (typeof typed !== "string") return null;
  const label = tidy(typed);
  return label === "" || label.length > FAMILY_LABEL_MAX ? null : label;
}

/** 지우기 앞에 넣은 이름이 그 집의 이름과 같은가. 빈 글은 어느 이름과도 같지 않다. */
export const isFamilyLabel = (typed: unknown, label: string): boolean =>
  typeof typed === "string" &&
  tidy(typed) !== "" &&
  tidy(typed) === tidy(label);
