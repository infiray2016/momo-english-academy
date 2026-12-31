// 말하기 · 쓰기 세션에 회화의 소리 길을 거는가(13절 C378 (2), tts.session_from_level). 서버와 수업 목록이 함께 쓴다. 목록 묶음에 실리므로 다른 모듈을
// 가져오지 않는다. 순수 함수.

/** 이 영역 · 단계의 세션에 거는가. fromLevel 이 없으면(설정 행이 없음) 걸지 않는다. */
export function ttsSessionOn(
  { area, level }: { area: string; level: number },
  fromLevel: number | undefined,
): boolean {
  return (
    (area === "speaking" || area === "writing") &&
    fromLevel !== undefined &&
    level >= fromLevel
  );
}
