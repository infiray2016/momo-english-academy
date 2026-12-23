// 부모 화면의 글 검사(부모 화면 1차 spec 설계 7 · AC-P8, 13절 C278 · C280). 화면의 글과 주간 평가의 답에 같은 검사를 쓴다.
// 꾸밈말 · 칭찬 · 감탄 · 격려 · 비유, 비교와 등수, 쓰지 않는 용어, 느낌표 · 물결표 · 이모지를 찾는다.

/** 쓰지 않는 말. label 은 걸린 말을 알리는 이름이다. */
const PLAIN_WORD_RULES: readonly { label: string; pattern: RegExp }[] = [
  // '대단원'은 걸지 않는다
  { label: "대단", pattern: /대단(?!원)/ },
  { label: "훌륭", pattern: /훌륭/ },
  { label: "놀라", pattern: /놀라|놀랍|놀랄/ },
  { label: "최고", pattern: /최고/ },
  { label: "완벽", pattern: /완벽/ },
  { label: "멋진", pattern: /멋진|멋지|멋져/ },
  { label: "빛나", pattern: /빛나|빛난|빛을 발/ },
  { label: "눈부신", pattern: /눈부시|눈부신/ },
  { label: "자랑스러운", pattern: /자랑스/ },
  { label: "기특", pattern: /기특/ },
  { label: "축하", pattern: /축하/ },
  { label: "응원", pattern: /응원/ },
  { label: "파이팅", pattern: /파이팅|화이팅/ },
  { label: "성장 여정", pattern: /성장\s*여정|여정/ },
  { label: "한 걸음", pattern: /한\s*걸음|발걸음/ },
  // C278: 뜻이 전해지지 않은 이름
  { label: "해 줄 일", pattern: /해\s*줄\s*일/ },
  // C277: 비교와 등수를 넣지 않는다
  { label: "등수", pattern: /등수|또래|상위\s*\d/ },
  // 용어는 영역 · 단계 · 단원 · 활동이다
  { label: "트랙", pattern: /트랙/ },
  { label: "유닛", pattern: /유닛/ },
  { label: "레벨", pattern: /레벨/ },
  { label: "느낌표", pattern: /[!！]/ },
  { label: "물결표", pattern: /[~～〜∼]/ },
  { label: "이모지", pattern: /\p{Extended_Pictographic}/u },
];

/** 글에서 걸린 말의 이름들(없으면 빈 목록). */
export function plainWordsHits(text: string): string[] {
  return PLAIN_WORD_RULES.filter(({ pattern }) => pattern.test(text)).map(
    ({ label }) => label,
  );
}
