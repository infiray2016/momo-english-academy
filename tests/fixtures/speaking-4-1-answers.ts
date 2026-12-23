// 말하기 4단계 단원 1 첫 수업(seed/lessons/speaking/4/1.json)의 앱 판정 답 표. 질문 글마다 '맞음이어야 하는 답'과 '다시여야 하는 답'.
// 아이가 머뭇거리는 소리를 섞거나 이야기와 어긋나지 않는 꾸밈말을 붙인 답은 맞음이고, 틀린 정보는 다시다.

export type AnswerCase = {
  question: string;
  right: readonly string[];
  wrong: readonly string[];
};

export const SPEAKING_4_1_ANSWERS: readonly AnswerCase[] = [
  {
    question: "Who draws a dog?",
    right: [
      "The boys draw a dog",
      "um the boys draw a dog",
      "the boys draw a big dog",
      "the happy boys draw a cute dog",
      "the boys draw a brown dog",
    ],
    wrong: [
      "the artist draws a dog",
      "the boys draw a cat",
      "the boys draw a dog and a cat",
      "the girls draw a big dog",
      "um",
    ],
  },
  {
    question: "Who reads a map?",
    right: [
      "The driver reads a map",
      "um the driver reads a map",
      "the driver uh reads a map",
      "well the driver reads a map",
      "oh hmm the driver er reads a map",
      "the driver reads a big map",
      "the driver reads an old map",
      "the tall driver reads a very big map",
      "the driver slowly reads a map",
      "the driver reads a map now",
      "the driver reads a map too",
      "the driver is reading a big map",
      "The driver does not read a book. He reads a map.",
      "the driver doesn't read a book he reads a map",
      "The driver doesn't read a book, the driver reads a map.",
      "the driver never reads a book but the driver reads a map",
      "It is not my teacher. The driver reads a map.",
      "the driver reads a map not a book",
    ],
    wrong: [
      "um",
      "uh hmm well",
      "my teacher reads a map",
      "the driver reads a book",
      "the driver and my teacher read a map",
      "the driver reads a big map and a book",
      "the driver draws a map",
      "the driver reads and draws a map",
      "the driver reads a map at school",
      "the driver reads a map yesterday",
      "the driver reads a map tomorrow",
      "the driver almost reads a map",
      "the driver does not read a map",
      "the driver doesn't read a map",
      "the driver doesn’t read a map",
      "the driver never reads a map",
      "the driver is not reading a map",
      "the driver isn't reading a map",
      "the driver does not, um, read a map",
      "the driver does not read, um, a map",
      "the driver does not read a map at home",
      "the driver does not read my map",
      "The driver reads a map. The driver does not read a map.",
      "my teacher does not read a map",
      "big map",
    ],
  },
  {
    question: "Who makes a kite?",
    right: [
      "The artist makes a kite",
      "um the artist makes um a kite",
      "the artist makes a red kite",
      "the artist makes a beautiful kite",
      "the artist makes a kite today",
    ],
    wrong: [
      "the singer makes a kite",
      "the artist makes a card",
      "the artist makes a kite and a card",
      "the artist makes a paper kite",
      "the artist makes a red",
      "the artist makes a kite tonight",
    ],
  },
  {
    question: "Who eats a banana?",
    right: [
      "The artist eats a banana",
      "uh the artist eats a banana",
      "the artist eats a yellow banana",
      "the hungry artist eats a long banana",
      "the artist eats a banana quickly",
      "the artist is hungry and eats a banana",
    ],
    wrong: [
      "the driver eats a banana",
      "the artist eats an apple",
      "the artist eats an orange and a banana",
      "the artist eats a banana and an orange",
      "the artist eats a banana cake",
      "the artist eats a small apple",
    ],
  },
  {
    question: "Who rides a bike?",
    right: [
      "The dancer rides a bike",
      "hmm the dancer rides a bike",
      "the dancer rides a new bike",
      "the dancer rides a bike fast",
      "the dancer rides a blue bike",
      "the worried dancer rides a bike",
      "the tired dancer rides a bike",
    ],
    wrong: [
      "the driver rides a bike",
      "the dancer rides a horse",
      "the dancer rides a bike and a horse",
      "the dancer rides a bike in the park",
      "the dancer washes and rides a bike",
    ],
  },
  {
    question: "Who opens the window?",
    right: [
      "My friends open the window",
      "um my friends open the window",
      "my friends open the big window",
      "my good friends open the window",
      "my friends open the window it is big",
    ],
    wrong: [
      "the driver opens the window",
      "my friends open the door",
      "my friends open the window and the door",
      "my friends open and close the window",
      "my friends open the big door",
    ],
  },
  {
    question: "Who swims in the lake?",
    right: [
      "The girls swim in the lake",
      "er the girls swim in the lake",
      "the girls swim in the big lake",
      "the girls swim fast in the lake",
      "the girls swim in the cold lake together",
    ],
    wrong: [
      "the driver swims in the lake",
      "the girls swim in the sea",
      "the girls swim in the lake and the sea",
      "the girls run and swim in the lake",
    ],
  },
  {
    question: "Who drinks orange juice?",
    right: [
      "The dancer drinks orange juice",
      "um the dancer drinks orange juice",
      "the dancer drinks cold orange juice",
      "the thirsty dancer drinks orange juice",
      "the dancer drinks orange juice too",
    ],
    wrong: [
      "my teacher drinks orange juice",
      "the dancer drinks milk",
      "the dancer drinks orange juice and milk",
      "the dancer drinks apple juice",
      "the dancer drinks cold juice",
    ],
  },
  {
    question: "Who gets a card?",
    right: [
      "My teacher gets a card",
      "oh um my teacher gets a card",
      "my teacher gets a nice card",
      "my kind teacher gets a card",
      "my teacher gets a pretty pink card",
    ],
    wrong: [
      "the singer gets a card",
      "my teacher gets a ball",
      "my teacher gets a card and a ball",
      "my teacher gets a birthday card",
    ],
  },
  {
    question: "Who walks to the park?",
    right: [
      "The singer walks to the park",
      "well um the singer walks to the park",
      "the singer walks to the big park",
      "the singer walks slowly to the park",
      "the singer walks to the park again",
    ],
    wrong: [
      "the dancer walks to the park",
      "the singer walks home",
      "the singer walks home to the park",
      "the singer walks to the park and the bank",
      "the singer runs to the park",
    ],
  },
  {
    question: "Who runs to the bank?",
    right: [
      "The driver runs to the bank",
      "the driver um runs to the bank",
      "the driver runs fast to the bank",
      "the driver runs to the small bank",
      "the busy driver runs to the bank",
    ],
    wrong: [
      "the dancer runs to the bank",
      "the driver runs to the shop",
      "the driver runs to the bank and the shop",
      "the driver walks to the bank",
    ],
  },
];

/** 바른 답이 부정이거나 무엇을 묻는 꼴(4단계 단원 2 부터 나올 꼴이라 따로 만든다). */
export const NEGATION_ANSWERS: readonly StoryCase[] = [
  {
    storyEn: "The driver does not like milk. The singer likes milk.",
    question: "Who does not like milk?",
    modelAnswer: "The driver does not like milk.",
    right: [
      "the driver does not like milk",
      "the driver doesn't like milk",
      "um the happy driver doesn't like cold milk",
    ],
    wrong: [
      "the driver likes milk",
      "the singer does not like milk",
      "not the driver likes milk",
    ],
  },
  {
    storyEn: "The driver does not like milk. The driver likes juice.",
    question: "What does the driver not like?",
    modelAnswer: "The driver does not like milk.",
    right: ["the driver doesn't like milk"],
    wrong: ["the driver likes milk", "the driver doesn't like juice"],
  },
  {
    storyEn: "The man drives a bus. The girl drives a car.",
    question: "What does the man drive?",
    modelAnswer: "He drives a bus.",
    right: [
      "He does not drive a car. He drives a bus.",
      "he drives a bus not a car",
      "He doesn't drive a car, he drives a big bus.",
    ],
    wrong: [
      "he does not drive a bus but a car",
      "he does not drive a bus but",
      "he does not drive a bus",
      "he never drives a bus",
      "He does not drive a bus. He drives a car.",
    ],
  },
  {
    storyEn: "The parents dance in the kitchen. The kids play in the park.",
    question: "Where do the parents dance?",
    modelAnswer: "They dance in the kitchen.",
    right: [
      "they dance in the kitchen",
      "they don't dance in the park but in the kitchen",
      "ok they dance in the kitchen",
      "hmmm they dance in the kitchen",
    ],
    wrong: [
      "they don't dance in the kitchen but in the park",
      "they don't dance in the kitchen",
      "they dance in the kitchen later",
    ],
  },
  {
    storyEn: "The driver is tall. The singer is short.",
    question: "Who is tall?",
    modelAnswer: "The driver is tall.",
    right: ["the driver is tall", "The driver is not short. He is tall."],
    wrong: ["the driver is not tall", "the driver isn't tall"],
  },
];

/** 이야기 · 질문 · 바른 답에 꾸밈말이나 때가 든 꼴(이 수업에는 거의 없어 따로 만든다). */
export type StoryCase = AnswerCase & { storyEn: string; modelAnswer: string };

export const STORY_MODIFIER_ANSWERS: readonly StoryCase[] = [
  {
    // 바른 답의 꾸밈말
    storyEn: "The artist paints the big white wall. The driver paints a door.",
    question: "Who paints the big white wall?",
    modelAnswer: "The artist paints the big white wall.",
    right: [
      "the artist paints the big white wall",
      "the artist paints the old big white wall",
      "the young artist paints the big white wall",
    ],
    wrong: [
      "the artist paints the small white wall",
      "the artist paints the big red wall",
    ],
  },
  {
    // 이야기에만 나온 꾸밈말: 들은 대로 붙이면 맞고, 바꾸거나 다른 물건에서 옮겨 오면 틀리다
    storyEn: "The driver reads a big map. My teacher reads a small book.",
    question: "Who reads a map?",
    modelAnswer: "The driver reads a map.",
    right: [
      "the driver reads a big map",
      "the driver reads a big old map",
      "the tall driver reads a map",
      "the driver reads a very big map",
      "the driver reads a map it is big",
    ],
    wrong: [
      "the driver reads a small map",
      "the driver reads an old map",
      "the big driver reads a map",
      "the driver reads a map it is small",
      "the driver reads a small book",
    ],
  },
  {
    // 하는 일의 꾸밈말
    storyEn: "The singer walks slowly to the park. The dancer walks fast home.",
    question: "Who walks to the park?",
    modelAnswer: "The singer walks to the park.",
    right: [
      "the singer walks slowly to the park",
      "the singer slowly walks to the park",
      "the happy singer walks to the park",
    ],
    wrong: [
      "the singer walks fast to the park",
      "the singer walks to the park quickly",
    ],
  },
  {
    // 이어지는 문장(he · it)이 이름씨를 꾸민다
    storyEn: "The driver reads a map. He is tall. It is old.",
    question: "Who reads a map?",
    modelAnswer: "The driver reads a map.",
    right: ["the tall driver reads a map", "the driver reads a big old map"],
    wrong: ["the short driver reads a map", "the driver reads a new map"],
  },
  {
    // 때
    storyEn: "The driver reads a map today. My teacher reads a book tomorrow.",
    question: "Who reads a map?",
    modelAnswer: "The driver reads a map.",
    right: ["the driver reads a map today"],
    wrong: [
      "the driver reads a map tomorrow",
      "the driver reads a map yesterday",
      "the driver reads a map now",
    ],
  },
  {
    // 지난 일
    storyEn: "The driver ate an apple. The artist ate a banana.",
    question: "Who ate a banana?",
    modelAnswer: "The artist ate a banana.",
    right: ["the artist ate a yellow banana", "the artist ate a banana today"],
    wrong: ["the artist ate a banana now", "the artist ate a banana tomorrow"],
  },
];
