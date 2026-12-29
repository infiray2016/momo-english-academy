// 고치기 전의 이름(13절 C361). 부모가 이름을 고친 뒤에도 아이는 앞 이름을 말하거나 쓸 수 있어, 앞의 값을 남겨 두고 함께 가린다.

/** 프로필에서 이름이 드는 세 칸. */
export type ProfileNames = {
  displayName: string;
  englishName: string;
  toriNickname: string | null;
};

/**
 * 이름을 고친 뒤의 앞 이름 목록. 값이 바뀐 칸의 앞 값만 뒤에 더하고, 빈 값과 이미 있는 값(대소문자만 다른 것도)은 넣지 않는다. 앞 이름을 다시 쓰게
 * 되어도 목록에서 빼지 않는다(지금 이름과 겹치면 가림 함수가 하나로 본다).
 */
export function formerNamesAfter(
  former: readonly string[],
  before: ProfileNames,
  next: Partial<ProfileNames>,
): string[] {
  const names = [...former];
  const known = new Set(former.map((name) => name.toLowerCase()));
  for (const key of ["displayName", "englishName", "toriNickname"] as const) {
    const name = before[key]?.trim() ?? "";
    if (next[key] === undefined || next[key] === before[key]) continue;
    if (name === "" || known.has(name.toLowerCase())) continue;
    known.add(name.toLowerCase());
    names.push(name);
  }
  return names;
}
