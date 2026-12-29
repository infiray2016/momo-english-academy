// 읽기 시제품(live1)의 준비된 활동. 지난 실험의 재료(read1-material)는 시안의 글과 지난 기록에 글자 단위로 묶여 있어 고치지 않고, 시제품에서 달라야 하는 글만 여기에서 바꾼다.
// 화면 묶음도 이 파일을 들여오므로 node 의 모듈을 들여오지 않는다.
import type { Story } from "@/core/tutor/reading/contract";
import { MATERIALS as PAST, type Prepared, STORY } from "./past-material";

// 시제품에는 마이크가 없어 아이가 소리 내어 답할 수 없다. 말해 보라는 물음을 적어 보라는 물음으로 바꾼다(요청자 지적 2026-12-26).
// m15 의 "방금 본 문장"은 놓인 때에 기대는 글이라, 덮였다가 돌아오면 무엇을 묻는지 알 수 없었다(판정 R1). 문장을 물음 안에 적는다.
// 읽기 수업이라 넷 모두 우리말로 답하는 물음으로 적는다. '우리말로 해도 돼요'는 영어로 쓰는 것이 기본이라는 말로 읽혔다(13절 C324).
const WRITE_ASK_KO: Readonly<Record<string, string>> = {
  m7: "형의 아침은 어떤 이야기였어요? 우리말로 한두 마디 적어 줘요.",
  m13: "형이 아침에 한 일 하나는 무엇이에요? 우리말로 적어 줘요.",
  m14: "오늘 글에서 누가 무엇을 했어요? 하나만 우리말로 적어 줘요.",
  m15: "'He takes the bus to school.'은 어떤 이야기예요? 우리말로 적어 줘요.",
};
/** 쓰이는 때를 더하거나 바꾼 것. */
const WHEN_KO: Readonly<Record<string, string>> = {
  // 읽기 확인(13절 C332)에 쓸 수 있는 활동에는 어느 갈래인지를 적는다. 활동의 내용은 지난 재료 그대로다.
  m2: "읽기 확인의 내용 이해로 쓸 수 있다. m4 와 답이 같으므로 읽기 확인에는 둘 가운데 하나만 쓴다.",
  m3: "읽기 확인의 내용 이해로 쓸 수 있다.",
  m4: "읽기 확인의 정보 찾기로 쓸 수 있다. m2 의 답을 글에서 찾게 하는 활동이라 답이 m2 와 같으므로, 읽기 확인에 둘을 함께 쓰지 않는다.",
  // m8 · m9 는 추가 연습(13절 C333)에 쓴다. 활동의 내용은 지난 재료 그대로다.
  m8: "기본 수업을 마친 뒤의 더 풀기에 쓰려고 남겨 둔 것이다. 글에 없는 새 문장 하나를 놓고 묻는다.",
  m9: "기본 수업을 마친 뒤의 더 풀기에 쓰려고 남겨 둔 것이다. 글에 없는 새 문장 하나를 놓고 묻는다.",
  m14: "m7 이나 m15 에 아이가 낱말만 적어 누구의 무슨 일인지 알 수 없었고, 고르기나 찾기로는 알아볼 수 없을 때에만 쓴다. 아이에게 문장으로 다시 써 보라는 뜻이 아니다.",
  m15: "아이가 m4 에서 이 문장을 찾은 뒤에 쓴다. 그 전에 놓으면 물음이 m4 의 답을 알려 준다. 이 물음의 답은 이 문장의 뜻이므로, 네 말에 그 뜻이 없는 차례에 놓는다.",
};

/**
 * 쪽지의 줄을 바꾼 것. m10 은 He 가 누구든 '형'이라는 뜻으로 읽히지 않게, 무엇을 가리키는 말인지를 함께 적는다(판정 P5).
 * m17 은 규칙의 한쪽만 말하던 줄을 예문의 설명으로 바꾸고, '한 사람'으로만 줄이지 않는다(I 도 한 사람이다).
 */
const NOTE_LINES_KO: Readonly<Record<string, readonly string[]>> = {
  m10: [
    "He 는 앞에서 말한 남자 한 사람을 다시 가리키는 말이에요. 이 글에서는 형이에요.",
    "takes the bus 는 '버스를 탄다'예요.",
  ],
  m17: [
    "엄마와 개는 나도 너도 아닌 다른 한 사람, 한 마리예요. 그래서 sings, runs 처럼 s 가 붙어요.",
  ],
};

function changedStage({ id, stage }: Prepared): Prepared["stage"] {
  const promptKo = WRITE_ASK_KO[id];
  if (stage.kind === "write")
    return promptKo === undefined
      ? stage
      : { ...stage, write: { ...stage.write, promptKo } };
  const linesKo = NOTE_LINES_KO[id];
  return linesKo === undefined || !stage.note
    ? stage
    : { ...stage, note: { ...stage.note, linesKo: [...linesKo] } };
}
function changed(item: Prepared): Prepared {
  const whenKo = WHEN_KO[item.id];
  return {
    ...item,
    ...(whenKo === undefined ? {} : { whenKo }),
    stage: changedStage(item),
  };
}

/** 오늘 글의 두 문장에 없는 때(너 · 여럿 · he · she …)를 모은 쪽지의 id. */
const MORE_NOTE = "m19";
type Note = NonNullable<Exclude<Prepared["stage"], { kind: "write" }>["note"]>;
const noteOf = (note: Note): Prepared["stage"] => ({
  kind: "note",
  taskKo: null,
  story: null,
  find: null,
  choose: null,
  build: null,
  compare: null,
  speak: null,
  note,
});
/**
 * 확인을 거친 규칙. 이 사실은 안내문(system.md 의 '문법 사실')과 쪽지가 함께 지니고, 설명하는 말은 선생님이 고른다(13절 C324).
 * 한 번에 많은 내용을 보이지 않도록(요청 20) 오늘 글의 두 문장만 견주는 쪽지와 다른 때를 모은 쪽지로 나눈다.
 * 안내문(system.md · stage-spec.md)도 이 id 로 부른다. m18 의 예문은 오늘 글의 문장만 쓴다. m19 의 괄호의 보기는 준비된 새 문장(My cat drinks milk.)과 겹치지 않게 고른다.
 */
const RULES: readonly Prepared[] = [
  {
    id: "m18",
    nameKo: "잠깐 보는 종이",
    category: "grammar",
    whenKo:
      "아이가 낱말 꼴의 까닭을 물었고, 말로 답하는 것보다 두 문장을 견주어 보이는 편이 낫겠을 때. 오늘 글의 두 문장만 견준다",
    stage: noteOf({
      linesKo: [
        "내가 마실 때는 drink 그대로예요.",
        "형은 나도 너도 아닌 다른 한 사람이라, 형이 마실 때는 s 가 붙어서 drinks 예요.",
      ],
      examples: STORY.sentences
        .filter(({ id }) => id === "s2" || id === "s3")
        .map(({ en, ko }) => ({ en, ko })),
    }),
  },
  {
    id: MORE_NOTE,
    nameKo: "다른 때도 보는 종이",
    category: "grammar",
    whenKo:
      "아이가 다른 때(you, we, they, he, she 같은 것)를 물었을 때, 또는 아이가 스스로 말한 규칙에 다른 때가 빠져 있을 때. 그대로인 때와 s 가 붙는 때가 모두 적혀 있다",
    stage: noteOf({
      linesKo: [
        "나(I), 너(you), 여럿(we, they)이 마실 때는 drink 그대로예요.",
        "나와 너 말고 다른 한 사람(he, she, my brother)이나 동물 한 마리(my dog)가 마실 때는 s 가 붙어서 drinks 예요.",
      ],
      examples: [],
    }),
  },
];

const BLANK = {
  taskKo: null,
  story: null,
  find: null,
  choose: null,
  build: null,
  compare: null,
  speak: null,
  note: null,
} as const;
/** 문장 찾기. story 를 비워 두면 책상의 글(오늘 글)이 함께 놓인다. */
export const findOf = (
  questionKo: string,
  answerId: string,
  story: Story | null = null,
): Prepared["stage"] => ({
  ...BLANK,
  kind: "find",
  story,
  find: { questionKo, answerId },
});
/** 글의 내용을 우리말로 묻는 고르기. story 를 비워 두면 책상의 글(오늘 글)이 함께 놓인다. */
export const askOf = (
  stemKo: string,
  options: string[],
  answer: string,
  story: Story | null = null,
): Prepared["stage"] => ({
  ...BLANK,
  kind: "choose",
  story,
  choose: { stemEn: null, stemKo, options, answer },
});
/**
 * 읽기 확인(13절 C332)에 쓰는 준비된 활동. 글을 다 본 뒤 아이가 이해했는지 짧게 알아보는 물음이고, 준비된 것이라 앱이 맞고 틀림을 정한다.
 * 지난 재료에는 내용 이해(m2 · m3)와, m2 와 답이 같은 정보 찾기(m4)만 있어서, 답이 겹치지 않는 정보 찾기 둘과 관계와 추론 넷(가리키는 말 둘 · 일의 차례 · 미루어 알기)을 더한다.
 * 부모님이 7문제를 골라도(13절 C333) 답이 서로 다른 물음 일곱이 있다. 어느 물음이 어느 답을 묻고 알려 주는지는 live1-practice-material.ts 의 LINKS 에 있다.
 * 물음과 보기는 우리말이고 새 영어 문장은 없다. 다른 확인 물음의 답(버스 · 우유)을 물음과 보기에 적지 않는다.
 * 고르기의 답이 늘 같은 자리에 오지 않게 한다. 답은 한 글자로 두지 않는다. 선생님의 말에 답이 들어 있는지를 글자로 보기 때문에, 답이 '형'이면 형이라는 말만 해도 답이 보인 것으로 세어진다(task144 I1).
 */
const CHECKS: readonly Prepared[] = [
  {
    id: "m20",
    nameKo: "정보 찾기",
    category: "comprehension",
    whenKo: "읽기 확인의 정보 찾기로 쓸 수 있다.",
    stage: findOf(
      "고양이가 어디에서 자는지 알려 주는 문장을 찾아 눌러요.",
      "s7",
    ),
  },
  {
    id: "m21",
    nameKo: "가리키는 말 알기",
    category: "comprehension",
    whenKo:
      "읽기 확인의 관계와 추론으로 쓸 수 있다. He 가 누구인지 알아야 답할 수 있다. m22 와 답이 든 문장이 같으므로 읽기 확인에는 둘 가운데 하나만 쓴다.",
    stage: askOf(
      "글에서 누가 달걀을 먹나요?",
      ["우리 형", "나", "우리 고양이"],
      "우리 형",
    ),
  },
  {
    id: "m22",
    nameKo: "일의 차례 알기",
    category: "comprehension",
    whenKo:
      "읽기 확인의 관계와 추론으로 쓸 수 있다. 글에 적힌 일의 차례를 묻는다. m21 과 답이 든 문장이 같으므로 읽기 확인에는 둘 가운데 하나만 쓴다.",
    stage: askOf(
      "형이 학교에 가기 전에 하는 일은 무엇인가요?",
      ["학교에 도착해요", "고양이와 놀아요", "달걀을 먹어요"],
      "달걀을 먹어요",
    ),
  },
  {
    id: "m23",
    nameKo: "미루어 알기",
    category: "comprehension",
    whenKo:
      "읽기 확인의 관계와 추론으로 쓸 수 있다. 글에 적힌 것으로 미루어 아는 것을 묻는다.",
    stage: askOf(
      "글을 보면 형은 아침에 어떤가요?",
      ["부지런해요", "늦잠을 자요", "학교에 늦어요"],
      "부지런해요",
    ),
  },
  {
    id: "m24",
    nameKo: "정보 찾기",
    category: "comprehension",
    whenKo:
      "읽기 확인의 정보 찾기로 쓸 수 있다. 글의 I 가 글을 쓴 아이라는 것을 알아야 찾을 수 있다.",
    stage: findOf(
      "글을 쓴 아이가 무엇을 하는지 알려 주는 문장을 찾아 눌러요.",
      "s2",
    ),
  },
  {
    id: "m25",
    nameKo: "가리키는 말 알기",
    category: "comprehension",
    whenKo:
      "읽기 확인의 관계와 추론으로 쓸 수 있다. his 가 누구를 가리키는지 알아야 답할 수 있다. 물음에 고양이가 자는 곳이 적혀 있으므로, m20 도 쓰려면 m20 을 먼저 쓴다.",
    stage: askOf(
      "고양이가 자는 침대는 누구의 침대인가요?",
      ["글을 쓴 아이 침대", "우리 고양이 침대", "우리 형 침대"],
      "우리 형 침대",
    ),
  },
];

export const MATERIALS: readonly Prepared[] = [
  ...PAST.map(changed),
  ...RULES,
  ...CHECKS,
];

/**
 * 선생님에게 알리는 준비된 활동. 쓰기 종이('내 말로 설명하기')는 읽기 수업에서 꺼 두었으므로(13절 C336) 뺀다.
 * 재료와 받는 길은 그대로 남아 있어 지난 수업의 기록을 읽을 수 있다. 다시 켤 때 고칠 곳은 여기 말고도 출력 규격 · 대본 · 안내문 두 파일이 더 있다(작업 장부의 task166-write-paper-off-removed-text.md).
 */
export const TOLD_MATERIALS: readonly Prepared[] = MATERIALS.filter(
  ({ stage }) => stage.kind !== "write",
);

/** 물음이 쪽지에 다 적혀 있지 않은 활동의 앞 물음. 종이에는 처음부터 보인다(재료의 shownKo). 끝 종이처럼 물음만 따로 적을 때 앞에 붙인다. */
export const ASKED_KO: Readonly<Record<string, string>> = {
  m4: "형은 학교에 어떻게 가나요?",
};

/**
 * 보기만 하는 쪽지가 다루는 문장. 예문 없이 낱말만 늘어놓은 쪽지만 적는다.
 * 적지 않으면 쪽지 위의 '모르겠어요'나 막연한 물음이 괄호에 적힌 I · he · my 가 든 문장 모두에 도움으로 남는다.
 */
export const PAPER_IN: Readonly<Record<string, readonly string[]>> = {
  [MORE_NOTE]: ["s2", "s3"],
};
/**
 * 준비된 활동의 답이 든 오늘 글의 문장(도움의 셈에만 쓴다. 선생님에게 주는 재료의 글에는 들지 않는다).
 * 새 문장으로 묻는 m8 · m9 의 답은 오늘 글에 없다. 적힌 것은 그 새 문장과 낱말이 겹치는 문장 모두이고, 답 문장이 아니라 빼는 데 쓴다:
 * 거기서 생긴 틀림 · 모름 · 물음 · 적은 도움을 이 문장들에 넘기지 않는다(read1-facts 의 ownSpotsOf). m8 · m9 자신도 이 문장들에 준 앞의 도움을 넘겨받지 않는다(causesOnNew).
 * m15 는 정해 둔 답이 없지만 문장 하나의 뜻을 물으므로 그 문장을 적는다. 보기만 하는 활동과, 글 전체를 묻는 m7 은 적지 않는다.
 */
export const ANSWER_IN: Readonly<Record<string, readonly string[]>> = {
  m2: ["s5"],
  m3: ["s3"],
  m4: ["s5"],
  m6: ["s3"],
  m8: ["s1", "s5", "s6"],
  m9: ["s2", "s3", "s7"],
  m15: ["s5"],
  // 읽기 확인의 물음. m23 은 일찍 일어나는 것과 일찍 도착하는 것 둘로 미루어 안다
  m20: ["s7"],
  m21: ["s4"],
  m22: ["s4"],
  m23: ["s1", "s6"],
  m24: ["s2"],
  m25: ["s7"],
  // 추가 연습에만 쓰는 오늘 글의 문항(live1-practice-material 의 MORE_ITEMS). p2 는 두 문장을 이어야 답할 수 있다
  p1: ["s6"],
  p2: ["s2", "s3"],
};
