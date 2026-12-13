// 회화 선생님 말 수준과 잘못 들린 말(13절 C261) 묶음 B — 되받음 잡음(spec FR-7 (가) · 설계 '대본 묶음과 셈 도구', 순수 함수).
// 12-06 실제 수업 턴 16 의 꼴(선생님 'Funny, not scary?' 뒤 아이 말이 'Bunny' 로 들림)을 흉내 낸다: 아이 역의 말에 바로 앞 선생님 말의 낱말이 있고 그
// 낱말이 짝 표에 있으면 짝으로 바꾼다. 한 수업 처음 두 기회에만 넣고, 그 차례의 인식기 값은 확신 정도 0.7 · 후보 1(다른 후보 없음 — 지금 문턱으로는
// 알림이 붙지 않는 턴 16 과 같은 꼴)이다. 짝은 모두 앱 되받음 판단(core near-heard nearHeardOf)의 소리 가까움 규칙 하나에 드는 것만 둔다(시험
// exp-arch-echo-near). 지금 잡음(arch-noise — 정해진 차례 · 정해진 짝)과는 따로 돈다.

/** 짝 표(선생님이 한 낱말 → 잘못 들린 낱말). funny · go · drink 는 spec 이 정한 짝이고 나머지는 아이가 고르기로 답하기 쉬운 낱말이다. */
export const ECHO_SWAPS: readonly (readonly [string, string])[] = [
  ["funny", "Bunny"],
  ["go", "Kong"],
  ["drink", "Pink"],
  ["cat", "hat"],
  ["fish", "dish"],
  ["cake", "lake"],
  ["red", "bed"],
  ["run", "fun"],
];

/** 한 수업에 되받음 잡음을 넣는 기회 수(처음 두 기회). */
export const ECHO_MAX_PER_LESSON = 2;
/**
 * 되받음 잡음 차례의 인식기 확신 정도(12-06 턴 16 의 0.71 꼴 — 문턱 talk.chat_unsure_confidence 0.5 보다 높아 알림이 붙지 않는다). 후보는 하나뿐이라
 * 인식기 값에 다른 후보 칸을 싣지 않는다(arch-compare 의 되받음 잡음 차례 recognizer).
 */
export const ECHO_CONFIDENCE = 0.7;

export type EchoNoise = { heard: string; from: string; to: string };

const SWAP = new Map(ECHO_SWAPS.map(([a, b]) => [a, b]));
const WORD = /[A-Za-z]+/g;

const wordSetOf = (text: string) =>
  new Set((text.match(WORD) ?? []).map((w) => w.toLowerCase()));

/** 아이 낱말이 대문자로 시작하면 짝도 대문자로 시작하고, 아니면 짝 표의 꼴 그대로다(인식기가 고유 이름처럼 적는 'Kong' · 'Bunny'). */
function caseLike(original: string, to: string): string {
  const first = original.charAt(0);
  return first !== first.toLowerCase()
    ? to.charAt(0).toUpperCase() + to.slice(1)
    : to;
}

/**
 * 되받음 잡음 하나: 아이 말에서 처음 나오는 '짝 표에 있고 바로 앞 선생님 말에도 든'(온 낱말 · 대소문자 무시) 낱말 하나를 짝으로 바꾼다. 그런 낱말이
 * 없거나 이 수업에서 이미 ECHO_MAX_PER_LESSON 번 넣었으면 null 이다(기회가 아니면 세지 않는다).
 */
export function echoNoiseOf(input: {
  says: string;
  prevTeacherSay: string;
  injectedBefore: number;
}): EchoNoise | null {
  if (input.injectedBefore >= ECHO_MAX_PER_LESSON) return null;
  const teacher = wordSetOf(input.prevTeacherSay);
  const re = new RegExp(WORD.source, "g");
  for (let m = re.exec(input.says); m !== null; m = re.exec(input.says)) {
    const word = m[0];
    const lower = word.toLowerCase();
    const to = SWAP.get(lower);
    if (to === undefined || !teacher.has(lower)) continue;
    const swapped = caseLike(word, to);
    return {
      heard: `${input.says.slice(0, m.index)}${swapped}${input.says.slice(m.index + word.length)}`,
      from: word,
      to: swapped,
    };
  }
  return null;
}
