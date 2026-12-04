// 영어 이름 · 닉네임 거부 검사(AI 음성 spec 설계 6 '거부하는 값' · 13절 C237, plan 접점 자). 첫 실행 화면 · 첫 실행 저장 · 닉네임을
// 고치는 서버 액션이 이 함수 하나를 부른다. 거부하는 것은 둘뿐이다: (1) 기술적으로 처리할 수 없는 값(지금 꼴 검사 isEnglishName 그대로),
// (2) 명백히 부적절한 표현(이름 전체나 빈칸 · 붙임표 조각이 금지어 목록의 영어 낱말). 고치는 서버 액션은 고른 선생님의 이름과 같은
// 닉네임도 거부한다(선생님 목록에서 아이 이름과 같은 선생님을 빼는 visibleTeachers 와 같은 뜻 — 조각까지 본다). 수업 낱말과 같다는
// 까닭으로는 거부하지 않는다(Rose · Sunny · Sky, C237 의 5). 순수 모듈이다.
import { englishNamePieces, isEnglishName } from "@/core/profile/start";

/** 거부 까닭: 꼴 · 금지어 · 고른 선생님 이름. */
export type NameRejection = "shape" | "forbidden" | "teacher";

export type NameCheckLists = {
  /** 금지어 목록의 영어 낱말(seed/lists/forbidden.json words.en). */
  forbidden: readonly string[];
  /** 고른 선생님의 영어 이름(고치는 서버 액션만 — 첫 실행에는 아직 고른 선생님이 없다). */
  teacherNames?: readonly string[];
};

/** 이름 하나의 거부 까닭(받으면 undefined). 꼴 → 금지어 → 선생님 이름 차례로 본다. */
export function nameRejectionOf(
  name: string,
  { forbidden, teacherNames = [] }: NameCheckLists,
): NameRejection | undefined {
  if (!isEnglishName(name)) return "shape";
  const pieces = englishNamePieces(name);
  const banned = new Set(forbidden.map((w) => w.toLowerCase()));
  if (pieces.some((p) => banned.has(p))) return "forbidden";
  const teachers = new Set(teacherNames.map((t) => t.toLowerCase()));
  if (pieces.some((p) => teachers.has(p))) return "teacher";
  return undefined;
}

/** 첫 실행 이름 화면의 상태: '다음'이 눌리는가 · 칸마다 거부 문구를 보이는가. */
export type FirstRunNameState = {
  ready: boolean;
  englishRejected: boolean;
  nicknameRejected: boolean;
};

/**
 * 첫 실행 이름 화면(spec 설계 6 문구 표 '거부한 값일 때'): 닉네임 칸은 늘 보이는 선택 칸이라 비우면 거부하지 않는다. 거부된 값이면
 * '다음'이 눌리지 않고, 칸이 비어 있지 않을 때만 그 칸 아래 상태 줄에 문구를 보인다(빈 칸에는 보이지 않는다).
 */
export function firstRunNameStateOf({
  displayName,
  englishName,
  nickname,
  forbidden,
}: {
  displayName: string;
  englishName: string;
  nickname: string;
  forbidden: readonly string[];
}): FirstRunNameState {
  const english = nameRejectionOf(englishName, { forbidden });
  const nick =
    nickname.trim() === ""
      ? undefined
      : nameRejectionOf(nickname, { forbidden });
  return {
    ready:
      displayName.trim() !== "" && english === undefined && nick === undefined,
    englishRejected: englishName.trim() !== "" && english !== undefined,
    nicknameRejected: nick !== undefined,
  };
}
