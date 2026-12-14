// 회화 선생님 말 · 잘못 들린 말(intent 2026-12-14-회화-선생님-말-수준과-잘못-들린-말 spec 판 1 · 13절 C261, plan 묶음 A)의 앱 몫: 소리 가까운 되받음
// 판단(near-heard nearHeardOf — 설계 '알림 조건' 1 ~ 6, AC-4), 알림 판단에 잇기(chatTurnInputOf · chatNearSourceOf — 지금 판단이 먼저, AC-4 끝 문장 ·
// AC-5 의 순수 몫), 선생님 행 move.chat.note(AC-6), 설정 키 talk.chat_near_heard_max_words(0 이면 끔). 통합 몫(마지막 사용자 메시지 · 가림 · 호출 수)은
// tests/integration/talk-chat-turn.test.ts 다(CI 가 돌림).
import { describe, expect, it } from "vitest";
import {
  chatRecognizerNoteLineOf,
  chatUserMessageOf,
} from "@/core/conversation/chat-message";
import { chatSaidSayOf } from "@/core/conversation/chat-rows";
import {
  chatFallbackReplyOf,
  chatNearSourceOf,
  chatTeacherRowMoveOf,
  chatTurnInputOf,
} from "@/core/conversation/chat-turn-plan";
import {
  TALK_CHAT_KEYS,
  talkLessonSettingsFrom,
} from "@/core/conversation/lesson-turns";
import { readTalkMove, TalkChatSchema } from "@/core/conversation/move";
import {
  nearHeardOf,
  nearPairOf,
  soundsNear,
} from "@/core/conversation/near-heard";
import { chatTeacherRowsOfRecords } from "../../scripts/talk-chat-checks";
import { testSettingValues } from "../fixtures/settings";

const RULES = { unsureConfidence: 0.5, unsureOnPartial: false };
const MAX = testSettingValues()["talk.chat_near_heard_max_words"] as number;

/** 되받음 판단(앞 차례 글이 없는 꼴). */
const near = (heard: string, prevTeacherSay: string, maxWords = MAX) =>
  nearHeardOf({ heard, prevTeacherSay, earlierTexts: [], maxWords });

// ── 12-06 수업(회화 3단계 단원 1)의 차례 글: 선생님 말과 아이의 말 차례(spec 설계 '12-06 기록에 넣어 본 값') ──

type Line = { who: "teacher" | "child"; text: string };
const LESSON_1206: readonly Line[] = [
  {
    who: "teacher",
    text: "Hi, {NAME}! I'm happy to see you again. Did you have a fun weekend?",
  },
  {
    who: "teacher",
    text: "Maybe it was a sleepy weekend? Or a busy one? Which one?",
  },
  {
    who: "teacher",
    text: "I like Sundays. A little quiet, a little cozy. Like a sleepy cat.",
  },
  { who: "child", text: "I like Sunday too" },
  {
    who: "teacher",
    text: "Yay, we're the same! Sunday is nice. Maybe you went outside today?",
  },
  {
    who: "teacher",
    text: "Welcome back! Good job with the words. Want to tell me about your Sunday?",
  },
  {
    who: "teacher",
    text: "Hmm, let me guess. Did you watch TV? Or play a game?",
  },
  {
    who: "teacher",
    text: "Maybe you ate something yummy! I like strawberries. Do you like them?",
  },
  { who: "child", text: "Watch TV" },
  { who: "teacher", text: "Oh, you watched TV! Nice. Was it funny?" },
  { who: "child", text: "Yes funny" },
  {
    who: "teacher",
    text: "Haha, I love funny shows! Funny things make me smile too.",
  },
  {
    who: "teacher",
    text: "Was it a cartoon with animals? Or a show with people?",
  },
  {
    who: "teacher",
    text: "That's okay. We can just rest. Sunday is a good day for that.",
  },
  { who: "child", text: "Cartoon" },
  {
    who: "teacher",
    text: "Oh, it was a cartoon! Cartoons are fun. Was there an animal in it?",
  },
  {
    who: "teacher",
    text: "Maybe a cat? Or a dog? Or an airplane! That would be funny.",
  },
  {
    who: "teacher",
    text: "It's okay, {NAME}. Thank you for chatting with me today. See you soon!",
  },
  {
    who: "teacher",
    text: "Yay, you're back! Hmm, was the cartoon about a cat? Or something else?",
  },
  { who: "child", text: "It was zombie" },
  {
    who: "teacher",
    text: "Ooh, a zombie cartoon! Funny, not scary? Zombies walk so slowly.",
  },
  { who: "child", text: "Bunny" },
  {
    who: "teacher",
    text: "A bunny?! Ooh, I like bunnies. Was the bunny funny?",
  },
  { who: "child", text: "No funny" },
];

/** 12-06 의 아이 말 차례마다 되받음 판단(바로 앞 선생님 말 · 그 앞의 차례 글 그대로). */
function lesson1206Results() {
  return LESSON_1206.flatMap((line, i) => {
    if (line.who !== "child") return [];
    const before = LESSON_1206.slice(0, i);
    const prevAt = before.findLastIndex((l) => l.who === "teacher");
    return [
      {
        heard: line.text,
        result: nearHeardOf({
          heard: line.text,
          prevTeacherSay: before[prevAt]?.text ?? "",
          earlierTexts: before.slice(0, prevAt).map((l) => l.text),
          maxWords: MAX,
        }),
      },
    ];
  });
}

describe("C261 AC-4 소리 가까운 되받음 판단(near-heard nearHeardOf)", () => {
  it("C261 AC-4 funny → 'Bunny' · go → 'I Kong' · drink → 'Pink' 는 서고 다른 후보는 선생님 낱말로 바꾼 글('Funny' · 'I go' · 'Drink')이다", () => {
    expect(
      near(
        "Bunny",
        "Ooh, a zombie cartoon! Funny, not scary? Zombies walk so slowly.",
      ),
    ).toEqual({ word: "Bunny", target: "funny", alt: "Funny" });
    // go · drink 예는 물음말로 열지 않는 선생님 문장이다(고침 1 F2 — 물음말로 여는 물음 문장의 낱말은 짝이 아니다)
    expect(near("I Kong", "Do you want to go to the park?")).toEqual({
      word: "Kong",
      target: "go",
      alt: "I go",
    });
    expect(near("Pink", "Do you like to drink milk?")).toEqual({
      word: "Pink",
      target: "drink",
      alt: "Drink",
    });
  });

  it("C261 AC-4 12-06 의 말 차례 일곱 가운데 턴 16 'Bunny' 하나만 서고, 맞게 들린 말 여섯(턴 3 · 7 · 8 · 11 · 15 · 17)은 서지 않는다", () => {
    const results = lesson1206Results();
    expect(results.map((r) => r.heard)).toEqual([
      "I like Sunday too",
      "Watch TV",
      "Yes funny",
      "Cartoon",
      "It was zombie",
      "Bunny",
      "No funny",
    ]);
    expect(
      results.filter((r) => r.result !== null).map((r) => r.result),
    ).toEqual([{ word: "Bunny", target: "funny", alt: "Funny" }]);
  });

  it("C261 AC-4 'Sundays' 뒤 'Sunday'(같은 낱말의 끝 s) · 네 낱말 이상 · 짝 둘 · 설정 0 은 서지 않는다", () => {
    expect(near("Sunday", "I like Sundays.")).toBeNull();
    expect(near("I think bunny", "Funny, not scary?")).not.toBeNull();
    expect(near("I think it bunny", "Funny, not scary?")).toBeNull();
    expect(near("Bunny", "Is it funny or sunny?")).toBeNull();
    expect(near("Bunny", "Funny, not scary?", 0)).toBeNull();
  });

  it("C261 AC-4 같은 낱말은 끝 s · es · ed · ing 와 동음이의어 대표로 견주고, 앞 차례 글에 나온 낱말은 후보가 아니다", () => {
    expect(near("Watching", "Did you watch TV?")).toBeNull();
    expect(near("Goes", "Where do you go?")).toBeNull();
    expect(
      nearHeardOf({
        heard: "Sea",
        prevTeacherSay: "Can you see it? It is a bee.",
        earlierTexts: [],
        maxWords: MAX,
        homophones: [["sea", "see"]],
      }),
    ).toBeNull();
    expect(near("Bunny", "Funny, not scary?")).not.toBeNull();
    expect(
      nearHeardOf({
        heard: "Bunny",
        prevTeacherSay: "Funny, not scary?",
        earlierTexts: ["I like bunnies."],
        maxWords: MAX,
      }),
    ).toBeNull();
  });

  it("C261 AC-4 소리 가까움 규칙 셋: (가) 앞 자음만 다름 · (나) 둘 다 세 글자 이상이고 편집 거리 1 · (다) 첫 글자의 유성 · 무성 짝을 접고 남는 글자 둘 이하", () => {
    // (가) 'eat' · 'heat' 처럼 한쪽 앞 자음이 없어도 앞 자음이 다르다
    expect(near("Heat", "Do you like to eat?")).toEqual({
      word: "Heat",
      target: "eat",
      alt: "Eat",
    });
    // (나) dog · dot(편집 거리 1). 두 글자 낱말은 (나)로 보지 않는다
    expect(near("Dot", "Do you have a dog?")).toEqual({
      word: "Dot",
      target: "dog",
      alt: "Dog",
    });
    expect(near("Tea", "Do you like TV?")).toBeNull();
    // (다) 남는 글자가 셋이면 서지 않는다
    expect(near("I Kongs", "Do you want to go?")).toBeNull();
  });

  it("C261 AC-4 (다)는 첫 글자가 실제로 유성 · 무성 짝으로 갈린 때만이다(같은 첫 글자로 늘어난 'fun' → 'Funny' 는 서지 않음)", () => {
    expect(near("Funny", "Was it fun?")).toBeNull();
  });

  it("C261 AC-4 기능어 · 맞장구 말은 후보도 짝도 아니고, 선생님 말의 이름 자리 {NAME} 은 낱말로 세지 않는다", () => {
    expect(near("Yes I did", "Are you a big kid?")).toBeNull();
    expect(near("Oh", "Go on!")).toBeNull();
    expect(near("Game", "Hi, {NAME}!")).toBeNull();
    expect(near("It was bunny", "Funny, not scary?")).toEqual({
      word: "bunny",
      target: "funny",
      alt: "It was funny",
    });
  });

  it("C261 AC-4 빈 말 · 영어 낱말 없는 말 · 바로 앞 선생님 말이 빈 차례는 서지 않는다", () => {
    expect(near("", "Funny, not scary?")).toBeNull();
    expect(near("음", "Funny, not scary?")).toBeNull();
    expect(near("Bunny", "")).toBeNull();
  });
});

// ── 고침 1(코드 검토 I-1 · I-2 · M-2 · M-3 · 실호출 2026-12-14): 맞게 들린 답에 서지 않게 좁힘 ─────────

/** 들린 글 · 바로 앞 선생님 말 · 다른 후보 글(서는 쪽). */
type Fires = { teacher: string; heard: string; alt: string };

// 도구 묶음 B 의 짝 표 여덟(scripts/exp/arch-echo-noise ECHO_SWAPS)과 실호출 잡음 차례 셋(docs/research/2026-12-14-회화-선생님-말-확인/바뀐-뒤-잘못-들림)
const FIRES: readonly Fires[] = [
  {
    teacher: "Ooh, a zombie cartoon! Funny, not scary? Zombies walk so slowly.",
    heard: "Bunny",
    alt: "Funny",
  },
  { teacher: "Do you want to go to the park?", heard: "I Kong", alt: "I go" },
  { teacher: "Do you like to drink milk?", heard: "Pink", alt: "Drink" },
  { teacher: "Was it a cat?", heard: "Hat", alt: "Cat" },
  { teacher: "Do you like fish?", heard: "Dish", alt: "Fish" },
  { teacher: "Do you like cake?", heard: "Lake", alt: "Cake" },
  { teacher: "Is it red?", heard: "Bed", alt: "Red" },
  { teacher: "Do you like to run?", heard: "Fun", alt: "Run" },
  {
    teacher:
      "Yay, we like the same fruit! Red and sweet. I love it on a sunny day.",
    heard: "Bed.",
    alt: "Red.",
  },
  {
    teacher:
      "Haha, yes! Funny! Maybe the cat wants a yellow hat. Or a red hat?",
    heard: "Bed.",
    alt: "Red.",
  },
  {
    teacher:
      "Haha, yes, a funny crab! Does it walk side to side? Like this, look!",
    heard: "Bunny.",
    alt: "Funny.",
  },
  // 물음말로 열어도 or 가 든 고르기 물음이면 그 낱말은 짝이다
  { teacher: "What was it, funny or scary?", heard: "Bunny", alt: "Funny" },
];

describe("C261 고침 1 되받음 판단 좁히기(반응 말 · 물음말 물음 · 남는 모음 · 들린 글의 짝 · 두 글자 운 · like)", () => {
  it.each(FIRES)(
    "고침 1 '$teacher' 뒤 '$heard' 는 서고 다른 후보는 '$alt' 다",
    ({ teacher, heard, alt }) => {
      expect(near(heard, teacher)?.alt).toBe(alt);
    },
  );

  // 맞게 들린 답(검토 rev-a probe 의 맞는 답 · F1 ~ F5 의 예 · 실호출 잘못 섬 하나)
  const QUIET: readonly { teacher: string; heard: string; why: string }[] = [
    // F1 반응 말(yay · nice …)은 후보도 짝도 아니다
    {
      teacher:
        "Yay, we're the same! Sunday is nice. Maybe you went outside today?",
      heard: "Play outside",
      why: "F1",
    },
    {
      teacher:
        "Yay, we're the same! Sunday is nice. Maybe you went outside today?",
      heard: "Stay home",
      why: "F1",
    },
    { teacher: "Oh, nice! Did you eat lunch?", heard: "Rice", why: "F1" },
    { teacher: "Nice! What did you eat for lunch?", heard: "Rice", why: "F1" },
    { teacher: "Yay! What did you do today?", heard: "Play", why: "F1" },
    { teacher: "Yay! What color was it?", heard: "Gray", why: "F1" },
    { teacher: "Wow, cool! Do you like it?", heard: "School", why: "F1" },
    // F2 물음말로 여는 물음 문장(or 없음)의 낱말은 짝이 아니다
    { teacher: "What did you make?", heard: "Cake", why: "F2" },
    { teacher: "What did you make?", heard: "A snake", why: "F2" },
    { teacher: "What can you see?", heard: "A tree", why: "F2" },
    {
      teacher: "What can you see in the sky?",
      heard: "Three birds",
      why: "F2",
    },
    { teacher: "What did you look at?", heard: "Book", why: "F2" },
    { teacher: "What did you eat?", heard: "Meat", why: "F2" },
    { teacher: "How was the food?", heard: "Good", why: "F2" },
    { teacher: "How was school?", heard: "Cool", why: "F2" },
    { teacher: "What do you like?", heard: "Bike", why: "F2" },
    { teacher: "What do you do on a rainy day?", heard: "Play", why: "F2" },
    { teacher: "Where did you come from?", heard: "Home", why: "F2" },
    { teacher: "What do you have in your hand?", heard: "Sand", why: "F2" },
    { teacher: "What did you hear?", heard: "A bear", why: "F2" },
    {
      teacher: "Oh, you went to a mountain! What did you see?",
      heard: "I see tree.",
      why: "F2 · F4 · F5(실호출)",
    },
    // 물음말 물음 안의 잘못 들린 말도 이제 서지 않는다(덜 서는 쪽)
    { teacher: "Where do you want to go today?", heard: "I Kong", why: "F2" },
    // F3 유성 · 무성 짝 규칙은 남는 글자에 모음 글자가 없을 때만
    { teacher: "Do you want to go to the zoo?", heard: "Cool", why: "F1 · F3" },
    { teacher: "Do you want to go out?", heard: "Coat", why: "F3" },
    // F4 짝 낱말이 들린 글에 이미 있으면 그 짝은 보지 않는다
    { teacher: "Do you like to run?", heard: "Run is fun", why: "F4" },
    // F5 두 글자 운은 두 낱말의 앞 자음이 한 글자씩일 때만
    { teacher: "Can you see it?", heard: "A tree", why: "F5" },
    // 검토 rev-a probe 의 맞는 답(고치기 전에도 서지 않던 것)
    { teacher: "Do you like cats or dogs?", heard: "Dogs", why: "-" },
    { teacher: "Was it fun?", heard: "Yes, fun", why: "-" },
    { teacher: "Is it big or small?", heard: "Small", why: "-" },
    { teacher: "What color is it?", heard: "Yellow", why: "-" },
    { teacher: "Do you have a pet?", heard: "A dog", why: "-" },
    { teacher: "Did you watch TV?", heard: "Yes I did", why: "-" },
    { teacher: "Is it hot or cold?", heard: "Hot", why: "-" },
    { teacher: "Do you like the snow?", heard: "Yes snow", why: "-" },
    { teacher: "What did you eat for lunch?", heard: "Rice", why: "-" },
    { teacher: "What do you want to drink?", heard: "Milk", why: "-" },
    { teacher: "Where did you go?", heard: "The park", why: "-" },
    { teacher: "Who did you go with?", heard: "My mom", why: "-" },
    { teacher: "What did you watch?", heard: "Cartoon", why: "-" },
    { teacher: "What time do you sleep?", heard: "Ten", why: "-" },
    { teacher: "Do you like hot dogs?", heard: "Hot dog", why: "-" },
    { teacher: "Was the cake sweet?", heard: "Very sweet", why: "-" },
    { teacher: "Was it windy?", heard: "Windy", why: "-" },
    { teacher: "Was the bunny cute?", heard: "Yes, cute", why: "-" },
    { teacher: "Do you like to read?", heard: "Yes, read", why: "-" },
  ];

  it.each(QUIET)(
    "고침 1 ($why) '$teacher' 뒤 '$heard' 는 서지 않는다",
    ({ teacher, heard }) => {
      expect(near(heard, teacher)).toBeNull();
    },
  );

  it("고침 1 글자 규칙으로 잘못 들린 말과 가를 수 없는 맞는 답 넷은 지금도 선다(검토 rev-a probe — 보고의 남은 우려)", () => {
    for (const [teacher, heard] of [
      ["Do you want to go outside?", "Cold"],
      ["Did you take a picture?", "Cake"],
      ["Do you like the rain?", "Train"],
      ["Did you go with your mom?", "Mum"],
    ] as const)
      expect(near(heard, teacher)).not.toBeNull();
  });

  it("고침 1 F3 · F5 소리 가까움: (다)는 남는 글자에 모음 글자가 없을 때만, (가)의 두 글자 나머지는 앞 자음이 한 글자씩일 때만이다", () => {
    expect(soundsNear("kong", "go")).toBe(true);
    expect(soundsNear("cool", "go")).toBe(false);
    expect(soundsNear("coat", "go")).toBe(false);
    for (const [heard, target] of [
      ["bed", "red"],
      ["fun", "run"],
      ["hat", "cat"],
      ["pig", "big"],
      ["dish", "fish"],
    ] as const)
      expect(soundsNear(heard, target)).toBe(true);
    expect(soundsNear("tree", "see")).toBe(false);
    expect(soundsNear("play", "yay")).toBe(false);
  });

  it("고침 1 F6 like 는 짝이 아니라 'Do you like cake?' 뒤 'Lake' 는 cake 하나에 짝지어 선다", () => {
    expect(near("Lake", "Do you like cake?")).toEqual({
      word: "Lake",
      target: "cake",
      alt: "Cake",
    });
  });
});

// ── 고침 2(재검토 rev-a-2 I-3 · M-4, 13절 C261 보완 3): 마지막 물음이 물음말 물음이면 보지 않음 · 이음말 건너뜀 · (다)의 y ─────────

describe("C261 고침 2 되받음 판단 좁히기(마지막 물음말 물음 · 이음말 · (다)의 y)", () => {
  // 서지 않는 쪽: 재검토 probe4 의 맞는 답(말 문장 + 물음말 물음 · 이음말로 연 물음)과 probe5 의 y
  const QUIET2: readonly { teacher: string; heard: string; why: string }[] = [
    // H1 마지막 물음 문장이 물음말 물음(or 없음)이면 되받음을 보지 않는다
    {
      teacher: "I had rice for lunch. What did you eat?",
      heard: "Ice cream",
      why: "H1",
    },
    {
      teacher: "I played a game. What did you do?",
      heard: "Same",
      why: "H1",
    },
    { teacher: "I read a book. What did you do?", heard: "Cook", why: "H1" },
    {
      teacher: "My dog is big. What pet do you have?",
      heard: "A pig",
      why: "H1",
    },
    { teacher: "I like cake. What do you like?", heard: "Steak", why: "H1" },
    {
      teacher: "I went to the lake. Where did you go?",
      heard: "Cake shop",
      why: "H1",
    },
    {
      teacher: "I love the sea. Where did you go?",
      heard: "Tea house",
      why: "H1",
    },
    { teacher: "I like hats. What do you like?", heard: "Cats", why: "H1" },
    // 물음 문장이 여럿이어도 마지막이 물음말 물음이면 같다(재검토 probe4 C 의 둘 — 잘못 들린 Bunny 도 이제 서지 않음, 덜 서는 쪽)
    {
      teacher: "A funny zombie! What did it do?",
      heard: "Bunny",
      why: "H1",
    },
    { teacher: "Is it funny? What happened?", heard: "Bunny", why: "H1" },
    // H2 물음말로 여는지 볼 때 이음말(so · and · then · well · now · but · tell me)도 건너뛴다
    { teacher: "So what did you make?", heard: "Cake", why: "H2" },
    { teacher: "And what did you eat?", heard: "Meat", why: "H2" },
    { teacher: "Then what did you look at?", heard: "Book", why: "H2" },
    { teacher: "Tell me, what did you make?", heard: "Cake", why: "H2" },
    { teacher: "So, what can you see?", heard: "A tree", why: "H2" },
    { teacher: "Well, how was school?", heard: "Cool", why: "H2" },
    { teacher: "Oh, so what did you make?", heard: "Cake", why: "H2" },
    { teacher: "{NAME}, what did you make?", heard: "Cake", why: "H2" },
    { teacher: "Oh wow, what did you make?", heard: "Cake", why: "H2" },
    // H3 (다)의 남는 글자에 y 도 모음으로 센다
    { teacher: "Do you want to go out?", heard: "Cozy", why: "H3" },
    { teacher: "Is it big?", heard: "Piggy", why: "H3" },
  ];

  it.each(QUIET2)(
    "고침 2 ($why) '$teacher' 뒤 '$heard' 는 서지 않는다",
    ({ teacher, heard }) => {
      expect(near(heard, teacher)).toBeNull();
    },
  );

  it.each(FIRES)(
    "고침 2 고침 1 의 서는 쪽 '$teacher' 뒤 '$heard' 는 그대로 서고 다른 후보는 '$alt' 다",
    ({ teacher, heard, alt }) => {
      expect(near(heard, teacher)?.alt).toBe(alt);
    },
  );

  it("고침 2 12-06 수업은 그대로 턴 16 'Bunny' 하나만 선다", () => {
    expect(
      lesson1206Results()
        .filter((r) => r.result !== null)
        .map((r) => r.result),
    ).toEqual([{ word: "Bunny", target: "funny", alt: "Funny" }]);
  });

  it("고침 2 마지막 물음이 예 · 아니오 물음이거나 or 가 든 물음이면 지금 그대로 보고, 앞쪽 물음말 물음의 낱말은 짝이 아니다", () => {
    expect(near("Tummy", "What did you eat? Was it yummy?")).toEqual({
      word: "Tummy",
      target: "yummy",
      alt: "Yummy",
    });
    expect(near("Tummy", "So what did you eat? Was it yummy?")?.alt).toBe(
      "Yummy",
    );
    expect(near("Bunny", "I saw a show. Was it funny or scary?")?.alt).toBe(
      "Funny",
    );
    // 앞쪽 물음말 물음(eat)은 마지막이 예 · 아니오 물음이어도 짝이 아니다(고침 1 규칙 그대로)
    expect(near("Meat", "What did you eat? Was it good?")).toBeNull();
  });

  it("고침 2 물음 문장이 없는 차례(말 문장만)는 지금 그대로 본다", () => {
    expect(near("Hat", "I like cats. My cat is big.")).toEqual({
      word: "Hat",
      target: "cat",
      alt: "Cat",
    });
    expect(near("Bunny", "That was a funny show!")?.alt).toBe("Funny");
  });

  it("고침 2 H3 (다)는 남는 글자에 y 가 있으면 서지 않고, go → 'Kong'(남는 글자 ng)은 그대로 선다", () => {
    expect(soundsNear("cozy", "go")).toBe(false);
    expect(soundsNear("piggy", "big")).toBe(false);
    expect(soundsNear("kong", "go")).toBe(true);
    expect(near("I Kong", "Do you want to go to the park?")?.alt).toBe("I go");
  });

  it("고침 2 고침 1 의 '지금도 선다' 넷(예 · 아니오 물음 뒤)은 그대로다(13절 보완 2 (6)의 받아들인 한계)", () => {
    for (const [teacher, heard] of [
      ["Do you want to go outside?", "Cold"],
      ["Did you take a picture?", "Cake"],
      ["Do you like the rain?", "Train"],
      ["Did you go with your mom?", "Mum"],
    ] as const)
      expect(near(heard, teacher)).not.toBeNull();
  });
});

// ── 알림 판단에 잇기(spec 설계 '사용자 메시지: 알림 조건') ─────────────────

describe("C261 AC-4 · AC-5 알림 판단에 잇기(chatTurnInputOf · chatNearSourceOf)", () => {
  const child = { inputMode: "speech", text: "Bunny", clientListen: null };
  const source = {
    prevTeacherSay:
      "Ooh, a zombie cartoon! Funny, not scary? Zombies walk so slowly.",
    earlierTexts: ["It was zombie"],
    maxWords: MAX,
    homophones: [],
  };

  it("C261 AC-4 지금 판단이 null(확신 정도 0.71 · 후보 1)이면 되받음을 보고, 서면 둘째 꼴 알림과 표지(near)를 싣는다", () => {
    const input = chatTurnInputOf(child, { confidence: 0.71 }, RULES, source);
    expect(input).toEqual({
      kind: "speech",
      heard: "Bunny",
      note: { alternative: "Funny", near: true },
    });
    expect(chatUserMessageOf({ facts: [], input })).toBe(
      'Child (speech-to-text): "Bunny"\n(The recognizer was unsure about this. It may also have been: "Funny")',
    );
    // 인식기 정보가 없는 차례도 같다
    expect(chatTurnInputOf(child, undefined, RULES, source)).toEqual(input);
  });

  it("C261 AC-4 다른 후보 없는 첫 꼴(확신 정도 문턱 아래)이면 되받음 글로 다른 후보를 채운다", () => {
    expect(chatTurnInputOf(child, { confidence: 0.3 }, RULES, source)).toEqual({
      kind: "speech",
      heard: "Bunny",
      note: { alternative: "Funny", near: true },
    });
  });

  it("C261 AC-4 지금 문턱으로 둘째 후보가 있는 알림은 그대로 그 후보다(되받음을 보지 않음)", () => {
    expect(
      chatTurnInputOf(
        child,
        { confidence: 0.3, alternative: "Bonnie" },
        RULES,
        source,
      ),
    ).toEqual({
      kind: "speech",
      heard: "Bunny",
      note: { alternative: "Bonnie" },
    });
  });

  it("C261 AC-4 되받음 자료가 없거나(옛 부르는 곳) 설정 0 · 서지 않는 말이면 지금 판단 그대로다", () => {
    expect(chatTurnInputOf(child, { confidence: 0.71 }, RULES)).toEqual({
      kind: "speech",
      heard: "Bunny",
    });
    expect(
      chatTurnInputOf(child, { confidence: 0.71 }, RULES, {
        ...source,
        maxWords: 0,
      }),
    ).toEqual({ kind: "speech", heard: "Bunny" });
    expect(
      chatTurnInputOf(child, { confidence: 0.3 }, RULES, {
        ...source,
        maxWords: 0,
      }),
    ).toEqual({ kind: "speech", heard: "Bunny", note: {} });
    expect(
      chatTurnInputOf(
        { ...child, text: "Zombie" },
        { confidence: 0.71 },
        RULES,
        source,
      ),
    ).toEqual({ kind: "speech", heard: "Zombie" });
  });

  it("C261 AC-4 알림 줄의 글은 지금 둘째 꼴 그대로다(새 글 꼴 없음 — 표지는 줄에 나오지 않음)", () => {
    expect(chatRecognizerNoteLineOf({ alternative: "Funny", near: true })).toBe(
      chatRecognizerNoteLineOf({ alternative: "Funny" }),
    );
  });

  it("C261 AC-5 되받음 자료: 바로 앞 선생님 행의 say(기록 글 JSON, 앱이 붙인 마무리 물음 포함)와 그 앞의 차례 글이고, 선생님 행이 없으면 null", () => {
    const rows = [
      {
        speaker: "tori",
        turnNo: 1,
        segment: "greeting",
        text: "Hi!",
        toriRewrite: JSON.stringify({ say: "Hi! How are you?" }),
      },
      {
        speaker: "child",
        turnNo: 1,
        segment: "greeting",
        text: "Good",
        toriRewrite: null,
      },
      {
        speaker: "tori",
        turnNo: 2,
        segment: "talk",
        // 1~3단계에서 글에서 뺀 따라 할 문장은 say 에 남는다(아이는 소리로 들었다)
        text: "Funny, not scary?\nDo you want to talk more?",
        toriRewrite: JSON.stringify({
          say: "Funny, not scary? You can say, It was funny.",
        }),
      },
      {
        speaker: "child",
        turnNo: 2,
        segment: "talk",
        text: "Bunny",
        toriRewrite: null,
      },
    ];
    expect(chatNearSourceOf(rows, { maxWords: 3, homophones: [] })).toEqual({
      prevTeacherSay:
        "Funny, not scary? You can say, It was funny. Do you want to talk more?",
      earlierTexts: ["Hi! How are you?", "Good"],
      maxWords: 3,
      homophones: [],
    });
    // 기록 글이 없는 선생님 행(실패 차례의 카드 대사)은 화면 글을 쓴다
    expect(
      chatNearSourceOf(
        [{ ...rows[0], toriRewrite: null } as (typeof rows)[number]],
        { maxWords: 3, homophones: [] },
      )?.prevTeacherSay,
    ).toBe("Hi!");
    expect(
      chatNearSourceOf([rows[1] as (typeof rows)[number]], {
        maxWords: 3,
        homophones: [],
      }),
    ).toBeNull();
  });

  it("고침 1 F7 바로 앞 선생님 말은 chatSaidSayOf(대본 도구와 같은 함수)에 마무리 물음을 이은 글이다: 기록 글이 없으면 행 글 첫 줄과 뺀 문장으로 다시 세운다", () => {
    const move = chatTeacherRowMoveOf({
      plan: {
        input: { kind: "speech", heard: "Cartoon" },
        facts: [],
        closing: false,
        firstQuestion: false,
      },
      reply: chatFallbackReplyOf({ en: "Funny, not scary?" }),
      text: "Funny, not scary?",
      stage: 0,
      run: 0,
      gate: [],
      firstMs: null,
    });
    const row = {
      speaker: "tori",
      text: "Funny, not scary?\nDo you want to talk more?",
      toriRewrite: null,
      move: {
        ...move,
        chat: { ...move.chat, removed: ["You can say, It was funny."] },
      },
    };
    const said = chatSaidSayOf(row);
    expect(said).toBe("Funny, not scary? You can say, It was funny.");
    expect(
      chatNearSourceOf([row], { maxWords: 3, homophones: [] })?.prevTeacherSay,
    ).toBe(`${said} Do you want to talk more?`);
  });
});

// ── 기록(spec 데이터 · AC-6) ─────────────────────────────────────────

describe("C261 AC-6 선생님 행 move.chat.note", () => {
  const reply = chatFallbackReplyOf({ en: "Oh, funny!" });
  const moveOf = (input: Parameters<typeof chatUserMessageOf>[0]["input"]) =>
    chatTeacherRowMoveOf({
      plan: { input, facts: [], closing: false, firstQuestion: false },
      reply,
      text: reply.text,
      stage: 0,
      run: 0,
      gate: [],
      firstMs: null,
    });

  it("C261 AC-6 알림을 붙인 차례에만 갈래(지금 문턱 unsure · 되받음 near)를 싣고, 붙이지 않은 차례에는 칸이 없다", () => {
    expect(
      moveOf({
        kind: "speech",
        heard: "Bunny",
        note: { alternative: "Funny", near: true },
      }).chat?.note,
    ).toBe("near");
    expect(
      moveOf({ kind: "speech", heard: "Bunny", note: { alternative: "B" } })
        .chat?.note,
    ).toBe("unsure");
    expect(
      moveOf({ kind: "speech", heard: "Bunny", note: {} }).chat?.note,
    ).toBe("unsure");
    for (const input of [
      { kind: "speech", heard: "Bunny" },
      { kind: "speech", heard: "Bunny", note: null },
      { kind: "quiet" },
    ] as const) {
      const chat = moveOf(input).chat;
      expect(chat).toBeDefined();
      expect(chat && "note" in chat).toBe(false);
    }
  });

  it("C261 AC-6 note 를 실은 행과 옛 행(칸 없음)이 모두 그대로 읽히고, 갈래 밖 값은 받지 않는다", () => {
    const withNote = moveOf({
      kind: "speech",
      heard: "Bunny",
      note: { alternative: "Funny", near: true },
    });
    expect(readTalkMove(JSON.parse(JSON.stringify(withNote)))).toEqual(
      withNote,
    );
    const { note: _note, ...oldChat } = withNote.chat ?? {
      level: {},
      madeUp: [],
      facts: [],
      run: 0,
    };
    const oldRow = { ...withNote, chat: oldChat };
    expect(readTalkMove(oldRow)?.chat).toEqual(oldChat);
    expect(
      TalkChatSchema.safeParse({ ...oldChat, note: "maybe" }).success,
    ).toBe(false);
  });
});

// ── 설정(spec 문서 반영 09 · 설정값 원칙) ───────────────────────────────

describe("C261 설정 talk.chat_near_heard_max_words", () => {
  const values = testSettingValues();
  const settingsWith = (value: unknown) =>
    talkLessonSettingsFrom(
      (k) => (k === TALK_CHAT_KEYS.nearHeardMaxWords ? value : values[k]),
      "1-3",
    );

  it("C261 키 이름 · 기본값 3 을 읽고, 0 은 끔으로 받으며 빠짐 · 음수 · 소수는 던진다", () => {
    expect(TALK_CHAT_KEYS.nearHeardMaxWords).toBe(
      "talk.chat_near_heard_max_words",
    );
    expect(MAX).toBe(3);
    expect(settingsWith(MAX).chat.nearHeardMaxWords).toBe(3);
    expect(settingsWith(0).chat.nearHeardMaxWords).toBe(0);
    for (const bad of [undefined, -1, 1.5, "3"])
      expect(() => settingsWith(bad)).toThrow(
        /talk\.chat_near_heard_max_words/,
      );
  });
});

// ── 고침 3(13절 C261 보완 4): 한 번 알림이 선 낱말 짝을 그 수업 동안 기억 ─────────────────────

describe("C261 고침 3 한 번 선 낱말 짝을 그 수업 동안 기억(nearHeardOf 의 기억 길)", () => {
  const BUNNY = { heard: "bunny", target: "funny" } as const;
  const LAKE = { heard: "lake", target: "cake" } as const;
  /** 기억하는 짝을 넘긴 되받음 판단(앞 차례 글은 넘긴 것). */
  const recall = (
    heard: string,
    prevTeacherSay: string,
    suspects: readonly { heard: string; target: string }[],
    earlierTexts: readonly string[] = [],
    maxWords = MAX,
  ) => nearHeardOf({ heard, prevTeacherSay, earlierTexts, maxWords, suspects });

  it("고침 3 선 결과는 어느 짝으로 섰는지(들린 낱말 h 의 글 · 선생님 낱말 t)를 담고, nearPairOf 가 그 짝을 소문자로 준다", () => {
    const hit = near("Bunny.", "Funny or scary?");
    expect(hit).toEqual({ word: "Bunny", target: "funny", alt: "Funny." });
    expect(hit && nearPairOf(hit)).toEqual(BUNNY);
  });

  it("고침 3 실호출 씨앗 1 · 2: 선생님이 되묻느라 그 낱말을 말한 뒤의 바로잡음 'No, Bunny.' 에 다시 서고 다른 후보는 'No, funny.' 다", () => {
    for (const teacher of [
      "Funny, I think? Or was it a bunny? Tell me!",
      "Funny ones? Haha, me too! Or a bunny cartoon?",
    ]) {
      // 기억이 없으면 bunny 가 바로 앞 선생님 말에 있어 새 낱말이 아니다(고침 2 까지의 판단)
      expect(near("No, Bunny.", teacher)).toBeNull();
      expect(recall("No, Bunny.", teacher, [BUNNY])).toEqual({
        word: "Bunny",
        target: "funny",
        alt: "No, funny.",
      });
    }
  });

  it("고침 3 실호출 씨앗 3: 앞 차례 글에 'Lake.' 가 있어도 기억하는 짝(lake → cake)으로 'Big lake.' 에 서고 다른 후보는 'Big cake.' 다", () => {
    const teacher = "Imagine a cake as big as a mountain! Yum!";
    const earlier = ["Yay! Strawberry friends!", "Lake.", "Cake? Yes!"];
    expect(
      nearHeardOf({
        heard: "Big lake.",
        prevTeacherSay: teacher,
        earlierTexts: earlier,
        maxWords: MAX,
      }),
    ).toBeNull();
    expect(recall("Big lake.", teacher, [LAKE], earlier)?.alt).toBe(
      "Big cake.",
    );
  });

  it("고침 3 선생님이 이미 그 낱말로 넘어간 뒤(짝 낱말이 바로 앞 선생님 말에 없음) · 물음말 물음 뒤의 바로잡음에도 선다", () => {
    expect(
      recall(
        "No, Bunny.",
        "Yay! I love bunnies. Was the bunny white or brown?",
        [BUNNY],
      )?.alt,
    ).toBe("No, funny.");
    expect(recall("No, Bunny.", "What color is the bunny?", [BUNNY])?.alt).toBe(
      "No, funny.",
    );
    // 같은 낱말의 다른 꼴(끝 s · ies)도 h 로 본다 — 첫머리 대문자는 따른다
    expect(recall("Bunnies!", "Do you like it?", [BUNNY])).toEqual({
      word: "Bunnies",
      target: "funny",
      alt: "Funny!",
    });
  });

  it("고침 3 서지 않는 쪽: 들린 글에 t 도 있음 · 낱말 수 상한 넘음 · 설정 0 · 기억하는 짝 둘이 걸림", () => {
    const teacher = "Was the bunny white or brown?";
    expect(recall("Funny bunny", teacher, [BUNNY])).toBeNull();
    expect(recall("No no it was Bunny", teacher, [BUNNY])).toBeNull();
    expect(recall("No, Bunny.", teacher, [BUNNY], [], 0)).toBeNull();
    expect(recall("Bunny lake", "Was it fun?", [BUNNY, LAKE])).toBeNull();
    // 같은 들린 낱말에 선생님 낱말이 둘이어도 두 짝이다
    expect(
      recall("No, Bunny.", teacher, [
        BUNNY,
        { heard: "bunny", target: "money" },
      ]),
    ).toBeNull();
    // 같은 짝이 두 번(다른 꼴) 기억돼도 한 짝이다
    expect(
      recall("No, Bunny.", teacher, [
        BUNNY,
        { heard: "bunnies", target: "funny" },
      ])?.alt,
    ).toBe("No, funny.");
  });

  it("고침 3 기억 길이 서지 않으면 지금 길을 그대로 본다(h 가 없는 들린 글)", () => {
    expect(recall("Hat", "Was it a cat?", [BUNNY])).toEqual(
      near("Hat", "Was it a cat?"),
    );
    // 바로잡음이 바르게 들리면(t 가 있음) 기억 길은 서지 않고, 지금 길에서는 funny 가 앞 차례 글에 있어 새 낱말이 아니다(실호출 씨앗 1 의 차례 16)
    expect(
      recall(
        "No, funny.",
        "A bunny movie! So cute.",
        [BUNNY],
        ["Funny or scary?"],
      ),
    ).toBeNull();
  });

  it("고침 3 기억이 없으면(짝 목록이 비었거나 없음) 고침 2 의 판단과 한 줄도 다르지 않다", () => {
    const cases = [
      ...FIRES.map(({ teacher, heard }) => ({ teacher, heard })),
      {
        teacher: "I had rice for lunch. What did you eat?",
        heard: "Ice cream",
      },
      { teacher: "So what did you make?", heard: "Cake" },
      { teacher: "Funny, I think? Or was it a bunny?", heard: "No, Bunny." },
      { teacher: "Do you want to go outside?", heard: "Cold" },
    ];
    for (const { teacher, heard } of cases)
      expect(recall(heard, teacher, [])).toEqual(near(heard, teacher));
  });
});

describe("C261 고침 3 수업의 행에서 기억을 다시 셈(chatNearSourceOf)", () => {
  /** 선생님 행(앱이 쓰는 move — 이 차례 입력 줄의 알림 갈래를 싣는다). */
  const teacherRow = (say: string, note?: "near" | "unsure" | "none") => {
    const input =
      note === "near"
        ? {
            kind: "speech" as const,
            heard: "x",
            note: { alternative: "y", near: true as const },
          }
        : note === "unsure"
          ? { kind: "speech" as const, heard: "x", note: {} }
          : { kind: "speech" as const, heard: "x" };
    const move = chatTeacherRowMoveOf({
      plan: { input, facts: [], closing: false, firstQuestion: false },
      reply: chatFallbackReplyOf({ en: say }),
      text: say,
      stage: 0,
      run: 0,
      gate: [],
      firstMs: null,
    });
    return {
      speaker: "tori",
      text: say,
      toriRewrite: JSON.stringify({ say }),
      move,
    };
  };
  const childRow = (text: string) => ({
    speaker: "child",
    text,
    toriRewrite: null,
  });
  const OPTS = { maxWords: MAX, homophones: [] };

  it("고침 3 near 차례의 아이 말을 그때의 자료로 다시 돌려 짝을 모으고, 그 들린 글은 앞 차례 글에서 뺀다", () => {
    const rows = [
      teacherRow("Chicken and a movie! Funny or scary?"),
      childRow("Bunny."),
      teacherRow("Funny, I think? Or was it a bunny? Tell me!", "near"),
    ];
    const source = chatNearSourceOf(rows, OPTS);
    expect(source).toEqual({
      prevTeacherSay: "Funny, I think? Or was it a bunny? Tell me!",
      earlierTexts: ["Chicken and a movie! Funny or scary?"],
      maxWords: MAX,
      homophones: [],
      suspects: [{ heard: "bunny", target: "funny" }],
    });
    expect(source && nearHeardOf({ ...source, heard: "No, Bunny." })?.alt).toBe(
      "No, funny.",
    );
  });

  it("고침 3 note 가 unsure 이거나 칸이 없는 선생님 행은 기억을 만들지 않고 앞 차례 글도 그대로다(고침 2 와 같은 자료)", () => {
    for (const note of ["unsure", "none"] as const) {
      const rows = [
        teacherRow("Funny or scary?"),
        childRow("Bunny."),
        teacherRow("Funny, I think? Or was it a bunny?", note),
      ];
      expect(chatNearSourceOf(rows, OPTS)).toEqual({
        prevTeacherSay: "Funny, I think? Or was it a bunny?",
        earlierTexts: ["Funny or scary?", "Bunny."],
        maxWords: MAX,
        homophones: [],
      });
    }
  });

  it("고침 3 다시 돌린 결과가 없으면 짝 없이 넘어가되 그 들린 글은 앞 차례 글에서 뺀다", () => {
    const rows = [
      teacherRow("Hello!"),
      childRow("Zombie."),
      teacherRow("A zombie! Was it scary?", "near"),
    ];
    expect(chatNearSourceOf(rows, OPTS)).toEqual({
      prevTeacherSay: "A zombie! Was it scary?",
      earlierTexts: ["Hello!"],
      maxWords: MAX,
      homophones: [],
    });
  });

  it("고침 3 실호출 씨앗 3: 'Lake.' 의 짝을 기억한 채 두 차례 뒤 'Big lake.' 에 다시 선다", () => {
    const rows = [
      teacherRow("Yay! Strawberry friends! Strawberry cake is yummy, too."),
      childRow("Lake."),
      teacherRow("Cake? Yes! Cake is so good. Do you like cake?", "near"),
      childRow("Yes."),
      teacherRow("Haha, me too! A big strawberry cake, wow!"),
      childRow("Wow."),
      teacherRow("Imagine a cake as big as a mountain! Yum!"),
    ];
    const source = chatNearSourceOf(rows, OPTS);
    expect(source?.suspects).toEqual([{ heard: "lake", target: "cake" }]);
    expect(source?.earlierTexts).not.toContain("Lake.");
    expect(source && nearHeardOf({ ...source, heard: "Big lake." })?.alt).toBe(
      "Big cake.",
    );
  });

  it("고침 3 기억으로 선 차례도 다시 셈하면 같은 짝이 하나로 남는다(두 번째 near 행)", () => {
    const rows = [
      teacherRow("Funny or scary?"),
      childRow("Bunny."),
      teacherRow("Funny, I think? Or was it a bunny?", "near"),
      childRow("No, Bunny."),
      teacherRow("Yay! I love bunnies. Was the bunny white or brown?", "near"),
    ];
    const source = chatNearSourceOf(rows, OPTS);
    expect(source?.suspects).toEqual([{ heard: "bunny", target: "funny" }]);
    expect(source?.earlierTexts).toEqual([
      "Funny or scary?",
      "Funny, I think? Or was it a bunny?",
    ]);
    expect(source && nearHeardOf({ ...source, heard: "No, Bunny." })?.alt).toBe(
      "No, funny.",
    );
  });

  it("고침 3 talk:checks 의 되받음 의심도 같은 재료 함수로 기억 길을 본다(두 번째 잘못 들림 뒤 선생님이 bunny 로 받으면 센다)", () => {
    const tori = (text: string, note?: "near") => ({
      turnNo: 0,
      speaker: "tori" as const,
      segment: "talk",
      inputMode: null,
      text,
      move: { kind: "ai", chat: { level: {}, ...(note ? { note } : {}) } },
    });
    const kid = (text: string) => ({
      turnNo: 0,
      speaker: "child" as const,
      segment: "talk",
      inputMode: "speech" as const,
      text,
      move: null,
    });
    const rows = [
      tori("Funny or scary?"),
      kid("Bunny."),
      tori("Funny, I think? Or was it a bunny? Tell me!", "near"),
      kid("No, Bunny."),
      tori("A bunny movie! So cute.", "near"),
    ];
    expect(
      chatTeacherRowsOfRecords(rows).map((row) => row.echoSuspect),
    ).toEqual([false, false, true]);
  });
});
