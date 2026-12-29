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
    // 이야기의 꾸밈말이 묶음의 첫 낱말이 아니어도(week · weak) 적힌 그대로 본다
    storyEn: "The weak boy reads a book. The girl reads a map.",
    question: "Who reads a book?",
    modelAnswer: "The boy reads a book.",
    right: ["the weak boy reads a book"],
    wrong: ["the weak girl reads a book", "the boy reads a book a week"],
  },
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

/** 소리가 같은 낱말 · 빠뜨린 to · for · 사람을 넣은 답(말하기 답 판정 고침 2). 이 수업에 없는 꼴이라 따로 만든다. */
export const SAME_SOUND_ANSWERS: readonly StoryCase[] = [
  {
    // to 를 빠뜨린 답은 at · on 을 빠뜨린 답처럼 맞고, 다른 자리 말로 바꾼 답은 다시다
    storyEn: "The pilot goes to the garden. The nurse goes to the shop.",
    question: "Who goes to the garden?",
    modelAnswer: "The pilot goes to the garden.",
    right: [
      "the pilot goes to the garden",
      "the pilot goes the garden",
      "um the pilot goes the garden",
      "the pilot goes the big garden",
      "the pilot goes two the garden",
      "the pilot goes too the garden",
    ],
    wrong: [
      "the nurse goes the garden",
      "the pilot goes the shop",
      "the pilot goes",
      "the pilot the garden",
      "the pilot goes from the garden",
      "the pilot goes out the garden",
      "the pilot goes by the garden",
      "the pilot does not go the garden",
      "the pilot goes the garden and the shop",
      "the pilot goes the two gardens",
    ],
  },
  {
    // for
    storyEn: "The driver waits for the bus. The singer waits for the train.",
    question: "Who waits for the bus?",
    modelAnswer: "The driver waits for the bus.",
    right: [
      "the driver waits for the bus",
      "the driver waits the bus",
      "the driver waits four the bus",
      "the driver waited for the bus",
    ],
    wrong: [
      "the singer waits the bus",
      "the driver waits the train",
      "the driver waits in the bus",
      "the driver waits with the bus",
      "the driver waits the four buses",
    ],
  },
  {
    // by
    storyEn: "The kids go by bus. The parents go by train.",
    question: "How do the kids go?",
    modelAnswer: "The kids go by bus.",
    right: ["the kids go by bus", "the kids go bus", "the kids go bye bus"],
    wrong: [
      "the kids go by train",
      "the kids go train",
      "the kids buy a train",
      "the parents go by bus",
    ],
  },
  {
    // two 가 답이면 핵심 낱말이다(적힌 꼴로 품사를 본다)
    storyEn: "The boy has two dogs. The girl has four dogs.",
    question: "Who has two dogs?",
    modelAnswer: "The boy has two dogs.",
    right: [
      "the boy has two dogs",
      "the boy has 2 dogs",
      "the boy has to dogs",
    ],
    wrong: [
      "the boy has dogs",
      "the boy has four dogs",
      "the girl has two dogs",
    ],
  },
  {
    // two 와 to 가 한 문장에 있으면 to 가 two 를 대신하지 않는다
    storyEn:
      "The pilot takes two bags to the bank. The nurse takes a bag home.",
    question: "Who takes two bags to the bank?",
    modelAnswer: "The pilot takes two bags to the bank.",
    right: [
      "the pilot takes two bags to the bank",
      "the pilot takes two bags the bank",
      // 두 말이 모두 to 로 적히면 남는 하나가 two 다
      "the pilot takes to bags to the bank",
      "the pilot takes to big bags to the bank",
    ],
    wrong: [
      "the pilot takes bags to the bank",
      // 되풀이한 to 는 two 가 아니다
      "the pilot takes bags to to the bank",
      // to 가 하나뿐이면 바른 답의 to 라 two 는 빠진 것이다
      "the pilot takes to bags the bank",
      "the pilot takes four bags to the bank",
    ],
  },
  {
    // 하는 일 말이 기능어 · 형용사와 소리가 같을 때(wear → where, write → right)
    storyEn: "The boys wear hats. The girls wash hats.",
    question: "Who wears hats?",
    modelAnswer: "The boys wear hats.",
    right: [
      "the boys wear hats",
      "the boys where hats",
      "the boys are wearing hats",
      "the boys wear a hat",
    ],
    wrong: ["the boys wash hats", "the boys hats", "the girls wear hats"],
  },
  {
    storyEn: "The writer writes a story. The singer writes a song.",
    question: "Who writes a story?",
    modelAnswer: "The writer writes a story.",
    right: [
      "the writer writes a story",
      "the writer write a story",
      "the writer wrote a story",
      "the rider writes a story",
    ],
    wrong: [
      "the singer writes a story",
      "the writer writes a song",
      "the writer reads a story",
      "the driver writes a story",
    ],
  },
  {
    storyEn: "The teachers know the song. The kids know the game.",
    question: "Who knows the song?",
    modelAnswer: "The teachers know the song.",
    right: ["the teachers know the song", "the teacher knows the song"],
    wrong: [
      "the kids know the song",
      "the teachers know the game",
      "the teachers the song",
      "the teachers do not know the song",
    ],
  },
  {
    // flower · flour: 하나와 여럿이 같은 낱말로 남는다
    storyEn: "The girl brings red flowers. The boy brings a cake.",
    question: "What does the girl bring?",
    modelAnswer: "She brings red flowers.",
    right: [
      "she brings red flowers",
      "she brings red flower",
      "she brings a red flour",
      "the girl brings red flowers",
    ],
    wrong: [
      "she brings a cake",
      "she brings flowers",
      "she brings white flowers",
      "she brings red flowers and a cake",
      // 꽃을 이미 말했으면 flour 는 꽃이 아니라 다른 물건이다
      "she brings red flowers and flour",
    ],
  },
  {
    storyEn: "The boy waters a flower. The girl waters a tree.",
    question: "What does the boy water?",
    modelAnswer: "He waters a flower.",
    right: [
      "he waters a flower",
      "he waters flowers",
      "he waters the flowers",
      "he waters a flour",
    ],
    wrong: ["he waters a tree", "he waters flowers and a tree"],
  },
  {
    // tail · tale
    storyEn: "The dog has a long tail. The rabbit has a short tail.",
    question: "What does the dog have?",
    modelAnswer: "It has a long tail.",
    right: [
      "it has a long tail",
      "it has a long tale",
      "it has long tails",
      "it has long tales",
      "the dog has a long tale",
    ],
    wrong: ["it has a short tale", "it has a tale", "it has a long leg"],
  },
  {
    // night · knight
    storyEn: "The night nurse reads a book. The day nurse reads a map.",
    question: "Who reads a book?",
    modelAnswer: "The night nurse reads a book.",
    right: ["the night nurse reads a book", "the knight nurse reads a book"],
    wrong: [
      "the day nurse reads a book",
      "the nurse reads a book",
      "the knight nurse reads a map",
      "the knight reads a book",
    ],
  },
  {
    // writer · rider
    storyEn: "The writer looks at the cow. The pilot looks at the horse.",
    question: "Who looks at the cow?",
    modelAnswer: "The writer looks at the cow.",
    right: ["the writer looks at the cow", "the rider looks at the cow"],
    wrong: [
      "the rider looks at the horse",
      "the riders and the pilot look at the cow",
      "the driver looks at the cow",
    ],
  },
  {
    // 소리가 같은 수가 하는 일 말로 받아들여지지 않는다(ate · eight)
    storyEn: "The artist eats a banana. The driver eats an apple.",
    question: "Who eats a banana?",
    modelAnswer: "The artist eats a banana.",
    right: ["the artist ate a banana", "the artist eats a banana"],
    wrong: [
      "the artist eats eight bananas",
      "the artist has eight bananas",
      "the artist eats two bananas",
    ],
  },
];

/** 소리가 같은 두 말이 바른 답에 함께 있는데 하나로만 적힌 답(two · to 는 위 표에 있다). */
export const TWIN_SOUND_ANSWERS: readonly StoryCase[] = [
  {
    storyEn: "The singer eats dinner at eight. The driver eats dinner at nine.",
    question: "Who eats dinner at eight?",
    modelAnswer: "The singer eats dinner at eight.",
    right: [
      "the singer eats dinner at ate",
      "the singer ate dinner at eight",
      "the singer ate dinner at ate",
    ],
    wrong: ["the singer ate dinner", "the singer ate dinner at nine"],
  },
  {
    storyEn: "The kids see the sea. The parents see the lake.",
    question: "Who sees the sea?",
    modelAnswer: "The kids see the sea.",
    right: ["the kids see the see", "the kids sea the sea"],
    wrong: ["the kids see", "the kids see the lake"],
  },
  {
    storyEn: "The kids know the song. The parents know the game.",
    question: "Who knows the song?",
    modelAnswer: "The kids know the song.",
    right: ["the kids no the song", "no the kids know the song"],
    wrong: [
      "no the kids the song",
      "the kids do not know the song",
      "the kids no the game",
    ],
  },
  {
    // 예 · 아니요 질문의 no 는 방향이라 know 로 되돌리지 않는다
    storyEn: "The kids know the song.",
    question: "Do the kids know the song?",
    modelAnswer: "Yes, they know the song.",
    right: ["yes they know the song", "they know the song"],
    wrong: ["yes they no the song", "no they know the song"],
  },
];

/** 자리 말을 바꾼 답. 뜻이 다른 자리 말은 다시고, 소리로 헷갈리는 at · on · in 끼리와 빠뜨린 자리 말은 맞음이다. */
export const PREPOSITION_ANSWERS: readonly StoryCase[] = [
  {
    storyEn: "The cat sleeps on the desk. The dog sleeps on the bed.",
    question: "Where does the cat sleep?",
    modelAnswer: "It sleeps on the desk.",
    right: [
      "it sleeps on the desk",
      "it sleeps in the desk",
      "it sleeps at the desk",
      "it sleeps the desk",
      "it sleeps down in the desk",
      "it sleeps under the desk no on the desk",
      "it sleeps under the desk no in the desk",
      "it sleeps on below the desk",
    ],
    wrong: [
      "it sleeps under the desk",
      "it sleeps in the desk no under the desk",
      "it sleeps behind the desk",
      "it sleeps under the big desk",
      "it sleeps next to the desk",
      "um it sleeps by the desk",
    ],
  },
  {
    storyEn: "Your bag is on the desk. Your hat is on the bed.",
    question: "Where is my bag?",
    modelAnswer: "It is on the desk.",
    right: ["your bag is in the desk", "your bag is the desk"],
    wrong: [
      "your bag is under the desk",
      "it is under the desk",
      "it is in the desk no it is under the desk",
      "your bag is behind the desk",
    ],
  },
  {
    storyEn: "The driver sits under the tree. The singer sits on the bench.",
    question: "Who sits under the tree?",
    modelAnswer: "The driver sits under the tree.",
    right: ["the driver sits under the tree", "the driver sits the tree"],
    wrong: ["the driver sits on the tree", "the driver sits in the tree"],
  },
  {
    // 바꾼 자리 말이 질문에 이미 있어도, 바른 답과 같은 말 앞에서 바뀌었으면 바꾼 것이다
    storyEn: "The pilot runs to the bank in the park. The singer runs home.",
    question: "Who runs to the bank in the park?",
    modelAnswer: "The pilot runs to the bank.",
    right: [
      "the pilot runs to the bank in the park",
      "the pilot runs the bank in the park",
      "the pilot runs the bank",
    ],
    wrong: [
      "the pilot runs in the bank in the park",
      "the pilot runs in the bank",
      "the pilot runs from the bank in the park",
    ],
  },
  {
    // 질문의 자리 말을 부정한 답은 바꾼 답이 아니다
    storyEn: "The bag is on the desk.",
    question: "Is the bag under the desk?",
    modelAnswer: "No, it is on the desk.",
    right: [
      "No, it is not under the desk.",
      "No, it is not under the desk. It is on the desk.",
    ],
    wrong: ["No, it is under the desk."],
  },
  {
    // 이어진 자리 말(up at · next to · out of · down on)은 뒤엣것을 빠뜨려도 바꾼 답이 아니다
    storyEn: "The nurse gets up at seven. The pilot gets up at nine.",
    question: "Who gets up at seven?",
    modelAnswer: "The nurse gets up at seven.",
    right: ["the nurse gets up at seven", "the nurse gets up seven"],
    wrong: ["the nurse gets up by seven"],
  },
  {
    storyEn: "The dog sits next to the chair. The cat sits under the bed.",
    question: "Where does the dog sit?",
    modelAnswer: "It sits next to the chair.",
    right: [
      "it sits next to the chair",
      "it sits next the chair",
      "it sits under the chair no next to the chair",
    ],
    wrong: ["it sits under the chair"],
  },
  {
    storyEn: "The cat jumps out of the box. The dog runs home.",
    question: "Who jumps out of the box?",
    modelAnswer: "The cat jumps out of the box.",
    right: ["the cat jumps out the box"],
    wrong: ["the cat jumps into the box"],
  },
  {
    storyEn: "The kids sit down on the grass. The singer sits on the bench.",
    question: "Who sits down on the grass?",
    modelAnswer: "The kids sit down on the grass.",
    right: ["the kids sit down the grass"],
    wrong: ["the kids sit down under the grass"],
  },
  {
    storyEn: "The driver looks up at the sky. The singer looks at the sea.",
    question: "Who looks up at the sky?",
    modelAnswer: "The driver looks up at the sky.",
    right: ["the driver looks up the sky"],
    wrong: ["the driver looks under the sky"],
  },
  {
    // 바른 자리 말이 다른 말 앞에 있는 것은 바로 말한 것이 아니다
    storyEn: "The cat sleeps on the desk in the kitchen.",
    question: "Where does the cat sleep?",
    modelAnswer: "It sleeps on the desk in the kitchen.",
    right: [
      "it sleeps on the desk in the kitchen",
      "it sleeps in the desk on the kitchen",
      "it sleeps under the desk no on the desk in the kitchen",
    ],
    wrong: ["it sleeps under the desk on the kitchen"],
  },
  {
    storyEn: "The kids walk from the park to the shop.",
    question: "Where do the kids walk?",
    modelAnswer: "They walk from the park to the shop.",
    right: [
      "they walk from the park to the shop",
      "they walk to the shop from the park",
    ],
    wrong: ["they walk to the park from the shop"],
  },
];

/** 사람까지 넣어 온 문장으로 답한 꼴(바른 답은 대명사로 받는다). */
export const NAMED_SUBJECT_ANSWERS: readonly StoryCase[] = [
  {
    storyEn: "The singer is flying a kite. The driver is washing a car.",
    question: "What is the singer doing?",
    modelAnswer: "She is flying a kite.",
    right: [
      "she is flying a kite",
      "the singer is flying a kite",
      "um the singer is flying a big kite",
      "The singer is not washing a car. The singer is flying a kite.",
      "She is flying a kite. The singer is flying a kite.",
    ],
    wrong: [
      "the singer is washing a car",
      "the driver is flying a kite",
      "the singer and the driver are flying a kite",
      "the singer is flying a kite and washing a car",
      "the singer is not flying a kite",
      "the singer is doing a kite",
      "the kite is flying the singer",
      "the singer",
    ],
  },
  {
    // 관사 뒤의 cook 은 하는 일 말이 아니라 사람이다
    storyEn: "The cook is making soup. The driver is washing a car.",
    question: "What is the cook doing?",
    modelAnswer: "He is making soup.",
    right: ["he is making soup", "the cook is making soup"],
    wrong: ["the soup is making the cook"],
  },
  {
    // 누가 누구에게가 뒤바뀐 답
    storyEn: "The cat is following a bird. The dog is following a duck.",
    question: "What is the cat doing?",
    modelAnswer: "It is following a bird.",
    right: ["the cat is following a bird", "it is following a bird"],
    wrong: [
      "the bird is following the cat",
      "it is following a cat",
      "the dog is following a bird",
    ],
  },
  {
    storyEn: "The chef makes cakes. The pilot flies a plane.",
    question: "What does the chef do?",
    modelAnswer: "He makes cakes.",
    right: ["he makes cakes", "the chef makes cakes"],
    wrong: [
      "the chef flies a plane",
      "the pilot makes cakes",
      "the chef makes",
    ],
  },
  {
    storyEn: "The boy in the park is reading a book. The girl is singing.",
    question: "What is the boy in the park doing?",
    modelAnswer: "He is reading a book.",
    right: [
      "the boy is reading a book",
      "the boy in the park is reading a book",
      "the boy is reading a book in the park",
    ],
    wrong: ["the girl is reading a book", "the boy is singing"],
  },
  {
    storyEn: "Your bag is on the desk. Your hat is on the bed.",
    question: "Where is my bag?",
    modelAnswer: "It is on the desk.",
    right: ["it is on the desk", "your bag is on the desk"],
    wrong: [
      "the desk is on the bag",
      "your bag is on the bed",
      "your hat is on the desk",
    ],
  },
  {
    // 하는 일 말을 묻는 말에 넣은 질문은 전부터 사람을 넣어도 맞았다(쉼표 없이 되풀이한 답도 그대로 맞음)
    storyEn: "The singer is flying a kite. The driver is washing a car.",
    question: "What is the singer flying?",
    modelAnswer: "She is flying a kite.",
    right: [
      "the singer is flying a kite",
      "she is flying a kite the singer is flying a kite",
    ],
    wrong: ["the driver is flying a kite", "the singer is washing a car"],
  },
  {
    // 둘 가운데 고르는 질문: 고르지 않은 쪽은 여전히 틀린 정보다
    storyEn: "The singer likes milk. The driver likes juice.",
    question: "What does the singer like, milk or juice?",
    modelAnswer: "She likes milk.",
    right: ["she likes milk", "the singer likes milk"],
    wrong: ["she likes juice", "she likes milk and juice"],
  },
];
