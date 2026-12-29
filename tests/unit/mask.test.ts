// 6.1 이름 바꾸기 · 가림 · AC-N4(P9 몫)(plan-p09b 증명 표). 이름은 지어낸 이름, 전화번호는 견본 꼴만 쓴다.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import {
  speakingAnswerSpec,
  speakingPresentationSpec,
} from "@/core/ai/calls/speaking";
import { thinkoutSpec } from "@/core/ai/calls/thinkout";
import { writingFeedbackSpec } from "@/core/ai/calls/writing";
import { capabilitiesOf, requestConfigOf } from "@/core/ai/combo";
import {
  BUILTIN_CONTACT_PATTERNS,
  CONTACT_MASK,
  createMasker,
  fillName,
  fillNameDeep,
  NAME_CONTEXT_FORMS,
  nameContextWordsOf,
  nameVariantsOf,
  TWO_SYLLABLE_SURNAMES,
} from "@/core/ai/mask";
import { buildAiRequest } from "@/core/ai/request";
import { saidWordsOf } from "@/core/conversation/said";
import { PLACEHOLDER_NAME } from "@/core/seed/structure";
import { MODEL_PRICES_FIXTURE } from "../fixtures/ai/model-prices";
import {
  SAMPLE_ADDRESS,
  SAMPLE_CONTACT_PATTERNS,
  SAMPLE_EMAIL,
  SAMPLE_NAMES,
  SAMPLE_PHONE,
  speakingAnswerSample,
  speakingPresentationSample,
  thinkoutSample,
  writingFeedbackSample,
} from "../fixtures/ai/sample-inputs";
import { testSettingValues } from "../fixtures/settings";

const noVocab = () => false;

describe("6.1 가림", () => {
  it("6.1 가림: 한글 이름 · 성을 뺀 이름 · 영어 이름의 대소문자 · 띄어쓰기 · 하이픈 변형을 {NAME} 으로 바꾼다", () => {
    const masker = createMasker({
      names: SAMPLE_NAMES,
      isVocabWord: noVocab,
      contactPatterns: [],
    });
    const cases: [string, string][] = [
      ["제 이름은 가나다예요.", `제 이름은 ${PLACEHOLDER_NAME}예요.`],
      ["나다는 사과를 좋아해요.", `${PLACEHOLDER_NAME}는 사과를 좋아해요.`],
      ["My name is Ganada.", `My name is ${PLACEHOLDER_NAME}.`],
      ["I am ganada!", `I am ${PLACEHOLDER_NAME}!`],
      ["I am GANADA", `I am ${PLACEHOLDER_NAME}`],
      ["call me Ga Nada", `call me ${PLACEHOLDER_NAME}`],
      ["call me ga-nada, ok", `call me ${PLACEHOLDER_NAME}, ok`],
    ];
    for (const [input, expected] of cases) {
      expect(masker(input).text).toBe(expected);
    }
    const result = masker("Ganada and 가나다");
    expect(result).toEqual({
      text: `${PLACEHOLDER_NAME} and ${PLACEHOLDER_NAME}`,
      names: 2,
      contacts: 0,
    });

    // 넉 자 이름의 두 글자 성
    expect(TWO_SYLLABLE_SURNAMES).toContain("남궁");
    const four = nameVariantsOf(
      { displayName: "남궁가나", englishName: "Gana", nickname: null },
      noVocab,
    );
    expect(four).toContain("남궁가나");
    expect(four).toContain("가나");
    // 두 글자 성이 아니면 넉 자 그대로만
    expect(
      nameVariantsOf(
        { displayName: "가나다라", englishName: "Ra", nickname: null },
        noVocab,
      ),
    ).toEqual(["가나다라", "Ra"]);
    // 영어 이름의 조각 · 별명, 긴 것부터, 두 글자 미만 버림
    expect(
      nameVariantsOf(
        { displayName: "가나다", englishName: "Mina-Jo K", nickname: "Minnie" },
        noVocab,
      ),
    ).toEqual(["Mina-Jo K", "Minnie", "Mina", "가나다", "나다", "Jo"]);
  });

  it("6.1 가림: vocab 단어와 같은 이름 변형은 바꾸지 않는다", () => {
    const vocab = new Set(["may", "jo"]);
    const isVocabWord = (w: string) => vocab.has(w.toLowerCase());
    const names = { displayName: "가나다", englishName: "May", nickname: null };
    expect(nameVariantsOf(names, isVocabWord)).toEqual(["가나다", "나다"]);
    const masker = createMasker({ names, isVocabWord, contactPatterns: [] });
    expect(masker("I can go in May. 가나다 here").text).toBe(
      `I can go in May. ${PLACEHOLDER_NAME} here`,
    );
  });

  it("6.1 가림: 낱말 안에 든 이름 글자(영문자 사이)는 바꾸지 않는다", () => {
    const masker = createMasker({
      names: { displayName: "가나다", englishName: "Ann", nickname: null },
      isVocabWord: noVocab,
      contactPatterns: [],
    });
    expect(masker("Anna and Joann like planning. Ann!").text).toBe(
      `Anna and Joann like planning. ${PLACEHOLDER_NAME}!`,
    );
    expect(masker("ann's bag, (Ann)").text).toBe(
      `${PLACEHOLDER_NAME}'s bag, (${PLACEHOLDER_NAME})`,
    );
    // 정규식 특수 문자가 든 이름도 글자 그대로
    const odd = createMasker({
      names: { displayName: "가나다", englishName: "O'Ne.il", nickname: null },
      isVocabWord: noVocab,
      contactPatterns: [],
    });
    expect(odd("I am o'ne.il. OxNexil").text).toBe(
      `I am ${PLACEHOLDER_NAME}. OxNexil`,
    );
  });

  it("6.1 가림: 전화번호 · 전자 우편과 시드 contact 정규식을 가린 자리로 바꾼다", () => {
    expect(CONTACT_MASK).toBe("***");
    expect(BUILTIN_CONTACT_PATTERNS.length).toBeGreaterThan(0);
    const masker = createMasker({
      names: SAMPLE_NAMES,
      isVocabWord: noVocab,
      contactPatterns: ["\\d{1,4}동 \\d{1,4}호"],
    });
    const result = masker(
      `전화는 ${SAMPLE_PHONE} 이고 ${SAMPLE_PHONE.replaceAll("-", "")}, 02.123.4567, 메일 ${SAMPLE_EMAIL}, 101동 202호 가나다`,
    );
    expect(result.text).toBe(
      `전화는 ${CONTACT_MASK} 이고 ${CONTACT_MASK}, ${CONTACT_MASK}, 메일 ${CONTACT_MASK}, ${CONTACT_MASK} ${PLACEHOLDER_NAME}`,
    );
    expect(result).toMatchObject({ names: 1, contacts: 5 });
    // 영문자에 붙여 쓴 번호도 가린다(검토 I-2, 숫자 경계)
    const glued = createMasker({
      names: SAMPLE_NAMES,
      isVocabWord: noVocab,
      contactPatterns: [],
    });
    expect(glued(`Ganada${SAMPLE_PHONE}`)).toEqual({
      text: `${PLACEHOLDER_NAME}${CONTACT_MASK}`,
      names: 1,
      contacts: 1,
    });
    expect(glued(`call${SAMPLE_PHONE.replaceAll("-", "")}`)).toEqual({
      text: `call${CONTACT_MASK}`,
      names: 0,
      contacts: 1,
    });
    // 짧은 수 · 낱말에 붙은 수 꼴은 그대로
    expect(masker("score 10 and 3.5 and 2026, 1010-1234-5678").text).toBe(
      "score 10 and 3.5 and 2026, 1010-1234-5678",
    );
  });
});

describe("6.1 화면", () => {
  it("6.1 화면: {NAME} 을 영어 이름으로 채운다", () => {
    expect(
      fillName(
        `Hi ${PLACEHOLDER_NAME}! ${PLACEHOLDER_NAME}, ready?`,
        SAMPLE_NAMES.englishName,
      ),
    ).toBe("Hi Ganada! Ganada, ready?");
    expect(fillName("no name here", "Ganada")).toBe("no name here");
  });

  it("6.1 화면: AI 결과 값 안의 글마다 {NAME} 을 채우고 꼴 · 수 · 참거짓은 그대로 둔다", () => {
    const value = {
      praise: `${PLACEHOLDER_NAME}, 잘 썼어요.`,
      sentences: [{ index: 0, correct: true }],
      fixes: [
        {
          sentenceIndex: 0,
          original: `with ${PLACEHOLDER_NAME}`,
          distractors: [`to ${PLACEHOLDER_NAME}`],
        },
      ],
    };
    expect(fillNameDeep(value, "Ganada")).toEqual({
      praise: "Ganada, 잘 썼어요.",
      sentences: [{ index: 0, correct: true }],
      fixes: [
        {
          sentenceIndex: 0,
          original: "with Ganada",
          distractors: ["to Ganada"],
        },
      ],
    });
    // 넘긴 값은 바꾸지 않는다(저장은 가린 글 그대로)
    expect(value.praise).toBe(`${PLACEHOLDER_NAME}, 잘 썼어요.`);
  });
});

describe("AC-N4 가림", () => {
  const values = testSettingValues();
  const book = new Map(
    MODEL_PRICES_FIXTURE.models.map((m) => [
      m.model,
      { caps: capabilitiesOf(m) },
    ]),
  );
  const masker = createMasker({
    names: SAMPLE_NAMES,
    isVocabWord: noVocab,
    contactPatterns: SAMPLE_CONTACT_PATTERNS,
  });
  const leaks = (body: unknown) => {
    const text = JSON.stringify(body);
    return {
      contact: text.includes(SAMPLE_PHONE) || text.includes(SAMPLE_ADDRESS),
      email: text.includes(SAMPLE_EMAIL) || text.includes("@example.com"),
      name:
        text.includes(SAMPLE_NAMES.displayName) ||
        text.toLowerCase().includes(SAMPLE_NAMES.englishName.toLowerCase()),
      masked: text.includes(CONTACT_MASK),
    };
  };

  it("AC-N4 생각 꺼내기 요청 본문에 아이가 쓴 전화번호가 없고 가린 자리로 바뀐다", () => {
    const input = thinkoutSample(2);
    expect(JSON.stringify(input.history)).toContain(SAMPLE_PHONE);
    const { body } = buildAiRequest(thinkoutSpec, input, {
      config: requestConfigOf({ purpose: "thinkout", values, book }),
      masker,
      rules: thinkoutSpec.rulesOf(values, input),
    });
    expect(leaks(body)).toEqual({
      contact: false,
      email: false,
      name: false,
      masked: true,
    });
  });

  it("AC-N4 쓰기 첨삭 · 말하기 평가 요청 본문에도 전화번호 · 전자 우편이 없다", () => {
    const feedbackConfig = requestConfigOf({
      purpose: "writing_feedback",
      values,
      book,
    });
    for (const level of [6, 10] as const) {
      const input = writingFeedbackSample(level);
      expect(
        input.draft.includes(SAMPLE_PHONE) ||
          input.draft.includes(SAMPLE_EMAIL),
      ).toBe(true);
      const { body } = buildAiRequest(writingFeedbackSpec, input, {
        config: feedbackConfig,
        masker,
        rules: writingFeedbackSpec.rulesOf(values, input),
      });
      expect(leaks(body)).toEqual({
        contact: false,
        email: false,
        name: false,
        masked: true,
      });
    }
    const speakingConfig = requestConfigOf({
      purpose: "speaking_eval",
      values,
      book,
    });
    const answer = speakingAnswerSample(6, {
      transcript: `my number is ${SAMPLE_PHONE} and mail ${SAMPLE_EMAIL}`,
    });
    const presentation = speakingPresentationSample(10, {
      transcript: `I like winter. Call me at ${SAMPLE_PHONE}. I am Ganada.`,
    });
    for (const body of [
      buildAiRequest(speakingAnswerSpec, answer, {
        config: speakingConfig,
        masker,
        rules: {},
      }).body,
      buildAiRequest(speakingPresentationSpec, presentation, {
        config: speakingConfig,
        masker,
        rules: {},
      }).body,
    ]) {
      expect(leaks(body)).toEqual({
        contact: false,
        email: false,
        name: false,
        masked: true,
      });
    }
  });
});

// ── 이름 문맥 가림(AI 음성 spec 설계 6 '호칭과 같은 글자의 학습 낱말' · spec:422-426 · AC-28t 단위, 13절 C237 · C239 (3)) ──

const REPO_ROOT = join(import.meta.dirname, "../..");

/** 호칭이 vocab 낱말(sky)인 프로필(지어낸 이름). 영어 이름 Momo 는 vocab 낱말이 아니다. */
const SKY_NAMES = {
  displayName: "가나다",
  englishName: "Momo",
  nickname: "Sky",
};
const vocabOf =
  (...words: string[]) =>
  (variant: string) =>
    words.includes(variant.toLowerCase());
const skyMasker = () =>
  createMasker({
    names: SKY_NAMES,
    isVocabWord: vocabOf("sky"),
    contactPatterns: [],
  });

describe("AC-28t 이름 문맥 가림", () => {
  it("AC-28t 호칭이 vocab 낱말(sky)인 프로필의 가림 함수는 'My name is Sky' · 'I'm Sky' · 'Call me Sky' · 'Hi Sky' 의 Sky 를 이름 자리로 바꾼다", () => {
    const masker = skyMasker();
    const cases: [string, string][] = [
      ["My name is Sky", `My name is ${PLACEHOLDER_NAME}`],
      ["I'm Sky", `I'm ${PLACEHOLDER_NAME}`],
      ["Call me Sky", `Call me ${PLACEHOLDER_NAME}`],
      ["Hi Sky", `Hi ${PLACEHOLDER_NAME}`],
      // 대소문자 · 쉼표 · 끝 문장 부호 · 줄인 꼴 · 다른 인사말
      ["my name's sky.", `my name's ${PLACEHOLDER_NAME}.`],
      ["My name’s Sky!", `My name’s ${PLACEHOLDER_NAME}!`],
      ["I am SKY.", `I am ${PLACEHOLDER_NAME}.`],
      ["Hello, Sky!", `Hello, ${PLACEHOLDER_NAME}!`],
      ["bye sky", `bye ${PLACEHOLDER_NAME}`],
      ["Goodbye, Sky. See you!", `Goodbye, ${PLACEHOLDER_NAME}. See you!`],
      // 선생님 부름을 따라 한 말(spec 설계 6 경우 (2))
      ["Hi Sky! I like the sky.", `Hi ${PLACEHOLDER_NAME}! I like the sky.`],
    ];
    for (const [input, expected] of cases)
      expect(masker(input).text, input).toBe(expected);
    expect(masker("Hi Sky, my name is Sky")).toEqual({
      text: `Hi ${PLACEHOLDER_NAME}, my name is ${PLACEHOLDER_NAME}`,
      names: 2,
      contacts: 0,
    });
  });

  it("AC-28t 'I like the sky' · 'The sky is blue' · 단답 'Sky!' 처럼 이름 문맥 밖의 vocab 낱말은 그대로 둔다", () => {
    const masker = skyMasker();
    for (const input of [
      "I like the sky",
      "The sky is blue",
      "Sky!",
      "sky",
      // 'I'm X' 는 X 가 말의 끝 낱말일 때만이다
      "I'm Sky and I like dogs.",
      // 낱말 경계 밖(다른 낱말 안 · 앞 낱말 끝의 hi)
      "Look at this sky.",
      "Hi Skyler!",
      "My name is Skyblue.",
    ])
      expect(masker(input), input).toEqual({
        text: input,
        names: 0,
        contacts: 0,
      });
  });

  it("AC-28t 이름 꼴과 낱말 쓰임이 같은 글(닉네임 Happy 의 'I'm happy')은 이름 문맥으로 보아 가리고, 꼴 밖의 'I am very happy' · 'I'm happy today' 는 그대로다", () => {
    const masker = createMasker({
      names: { displayName: "가나다", englishName: "Momo", nickname: "Happy" },
      isVocabWord: vocabOf("happy"),
      contactPatterns: [],
    });
    expect(masker("I'm happy.").text).toBe(`I'm ${PLACEHOLDER_NAME}.`);
    expect(masker("I am very happy.").text).toBe("I am very happy.");
    expect(masker("I'm happy today.").text).toBe("I'm happy today.");
  });

  it("AC-28t vocab 낱말이 아닌 이름 변형은 지금처럼 어디서나 가리고, vocab 낱말인 영어 이름 · 조각도 이름 문맥에서 가린다", () => {
    // 호칭 Sky(vocab) · 영어 이름 Momo(vocab 아님)
    expect(skyMasker()("Momo likes the sky").text).toBe(
      `${PLACEHOLDER_NAME} likes the sky`,
    );
    // 영어 이름 자체가 vocab 낱말(Rose)이고 닉네임이 없는 프로필
    const rose = createMasker({
      names: { displayName: "가나다", englishName: "Rose", nickname: null },
      isVocabWord: vocabOf("rose"),
      contactPatterns: [],
    });
    expect(rose("My name is Rose.").text).toBe(
      `My name is ${PLACEHOLDER_NAME}.`,
    );
    expect(rose("I like the rose.").text).toBe("I like the rose.");
    // 여러 조각 이름: 이름 전체와 vocab 아닌 조각은 어디서나, vocab 조각(Sunny)은 이름 문맥에서만
    const sunny = createMasker({
      names: {
        displayName: "가나다",
        englishName: "Sunny Kim",
        nickname: null,
      },
      isVocabWord: vocabOf("sunny"),
      contactPatterns: [],
    });
    expect(sunny("I am Sunny Kim.").text).toBe(`I am ${PLACEHOLDER_NAME}.`);
    expect(sunny("Kim is here. It is sunny.").text).toBe(
      `${PLACEHOLDER_NAME} is here. It is sunny.`,
    );
    expect(sunny("Hi Sunny!").text).toBe(`Hi ${PLACEHOLDER_NAME}!`);
  });

  it("AC-28t 가린 글을 다시 가려도 같다(회화 요청이 저장한 아이 글을 한 번 더 가리는 자리)", () => {
    const masker = skyMasker();
    for (const input of ["My name is Sky.", "Hi Sky! I like the sky."]) {
      const once = masker(input).text;
      expect(masker(once)).toEqual({ text: once, names: 0, contacts: 0 });
    }
  });

  it("AC-28t 이름 문맥 꼴 목록은 spec:423 의 (나)(다)(라) 그대로다(모듈 상수)", () => {
    expect(NAME_CONTEXT_FORMS).toEqual({
      introduce: ["my name is", "my name's", "call me"],
      selfAtEnd: ["i'm", "i am"],
      greet: ["hi", "hello", "bye", "goodbye"],
    });
    // 이름 문맥에서만 가릴 낱말: 호칭 · 영어 이름의 변형 가운데 vocab 낱말인 것(두 글자 이상, 한글 변형은 들지 않음)
    expect(nameContextWordsOf(SKY_NAMES, vocabOf("sky", "momo"))).toEqual([
      "Momo",
      "Sky",
    ]);
    expect(
      nameContextWordsOf(
        { displayName: "가나다", englishName: "Sunny Kim", nickname: "A" },
        vocabOf("sunny", "a"),
      ),
    ).toEqual(["Sunny"]);
  });
});

describe("AC-28t '말했다'와 앱 채점", () => {
  const lexicon = {
    unitWords: ["sky", "see"],
    lemmaOf: (surface: string) =>
      ["sky", "see"].includes(surface.toLowerCase())
        ? surface.toLowerCase()
        : undefined,
    homophones: [] as string[][],
  };
  const saidOf = (heard: string) =>
    saidWordsOf({ aiWords: ["sky"], heard, hintKind: "none", ...lexicon });

  it("AC-28t '말했다'는 판정 함수를 바꾸지 않고 가린 글로 센다: 이름을 대는 꼴의 Sky 는 AI 가 sky 를 돌려줘도 세지 않고, 'I can see the sky' 는 지금처럼 센다", () => {
    const masker = skyMasker();
    // (나) 이름을 대는 꼴 — 가린 글에 sky 가 없어 세지 않는다(가리기 전 글이면 세어졌다)
    expect(saidOf("My name is Sky.")).toEqual(["sky"]);
    expect(saidOf(masker("My name is Sky.").text)).toEqual([]);
    expect(saidOf(masker("Hi Sky!").text)).toEqual([]);
    // (다) 낱말로 쓴 말 — 가림이 글을 바꾸지 않으므로 결과가 가리기 전과 같다
    for (const heard of ["I can see the sky.", "The sky is blue.", "Sky!"]) {
      expect(masker(heard).text).toBe(heard);
      expect(saidOf(masker(heard).text)).toEqual(saidOf(heard));
      expect(saidOf(heard)).toEqual(["sky"]);
    }
  });

  it("AC-28t 앱이 채점하는 일치율 모듈(따라 말하기 · 말하기 질문 답 · 단계 평가 허용 답 · 세션 시도)과 판정 함수는 가림 함수를 가져오지 않는다(가리기 전 글로 본다)", () => {
    for (const path of [
      "src/core/speech/match-rate.ts",
      "src/core/speaking/judge.ts",
      "src/core/answer/check.ts",
      "src/core/session/attempt.ts",
      "src/core/session/spare-outcome.ts",
      "src/core/conversation/said.ts",
      "src/core/conversation/listen.ts",
    ]) {
      const source = readFileSync(join(REPO_ROOT, path), "utf8");
      expect(source, path).not.toContain("@/core/ai/mask");
      expect(source, path).not.toContain("maskerFor");
    }
  });
  it("AC-28t 가림 함수(maskerFor · createMasker · maskNameAnswer · maskSingleAnswer)를 부르는 자리는 AI 요청 · 회화 아이 행 · 요약 · 한국어 도움 · AI 읽기 수업의 아이 글뿐이다(채점 함수에 가린 글을 넘기는 새 길이 생기면 이 목록이 바뀐다)", () => {
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) walk(path);
        else if (/\.tsx?$/.test(entry.name)) files.push(path);
      }
    };
    walk(join(REPO_ROOT, "src"));
    const call =
      /(?<!function )\b(maskerFor|createMasker|maskNameAnswer|maskSingleAnswer)\(/g;
    const sites = files.flatMap((path) =>
      readFileSync(path, "utf8")
        .split("\n")
        .filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line))
        .flatMap((line) => [...line.matchAll(call)].map((m) => m[1]))
        .map((name) => `${relative(REPO_ROOT, path)} ${name}`),
    );
    expect([...new Set(sites)].sort()).toEqual([
      // 이름 묻기 턴의 한 낱말 답 가림(maskNameAnswer 안)
      "src/core/conversation/listen.ts maskSingleAnswer",
      // maskerFor 가 가림 함수를 만드는 유일한 곳이고, 아래 여섯이 그것을 부른다
      "src/server/ai/run.ts createMasker",
      "src/server/ai/run.ts maskerFor",
      "src/server/ai/talk.ts maskerFor",
      "src/server/conversation/closing.ts maskerFor",
      "src/server/conversation/ko-help.ts maskerFor",
      // 회화 아이 행(이름 묻기 턴)
      "src/server/conversation/lesson-turn.ts maskNameAnswer",
      "src/server/conversation/turn.ts maskerFor",
      // AI 읽기 수업에서 아이가 쓴 글
      "src/server/tutor/child.ts maskerFor",
    ]);
  });
});
