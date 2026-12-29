// 시제품의 화면이 직접 들여오던 34단어 수업의 재료(read1-material · live1-material)의 자리.
// 재료에는 문항의 답이 있어 화면에 들이지 않는다. 34단어 갈래(isBaseLesson)를 뺄 때 이 파일도 함께 없앤다.
import type { Stage1 } from "@/core/tutor/reading/contract";

export const STORY = { title: "" };
export const WHO_KO = ["내가 마셔요", "형이 마셔요"] as const;
export const MATERIALS: readonly { id: string; stage: Stage1 }[] = [];
