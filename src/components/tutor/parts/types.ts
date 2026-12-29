// 수업 기록의 꼴(fixtures/*.json). 파일 하나에 수업 하나 또는 수업의 배열을 넣는다.
// stage 의 칸은 실험 도구의 gen-data/stage-spec.md 그대로이고, 아이가 한 일(ChildAct)은 gen-desk.ts 의 ChildAct 와 이름을 맞췄다.

export type Area = "reading" | "writing" | "speaking" | "talk";
export type StageKind =
  | "story"
  | "find"
  | "choose"
  | "build"
  | "compare"
  | "speak"
  | "note";

export type Sentence = { id: string; en: string; ko: string };
export type Gloss = { en: string; ko: string };
export type Story = {
  title: string;
  sentences: Sentence[];
  glossary: Gloss[];
  /** 제목 옆에 붙일 그림(앱 낱말 그림의 이름). 글에 맞는 그림이 있을 때만 적는다. */
  pictures?: string[];
};

/** 책상에 놓이는 활동 하나. kind 에 맞는 칸만 채우고 나머지는 null 이거나 없다. */
export type Stage = {
  kind: StageKind;
  /** 할 일 한 줄. 활동 안에 물음이 따로 있으면 화면에 보이지 않는다(slipOf). */
  taskKo: string | null;
  story?: Story | null;
  find?: {
    questionKo: string;
    answerId: string;
    /** 답한 뒤 근거 문장을 찾을 때: 앞에서 답한 물음과 그때 고른 답. */
    ofKo?: string;
    answerKo?: string;
  } | null;
  /** story 가 함께 있으면 글을 보면서 답하는 물음이다(stemEn 은 null, 물음은 stemKo). */
  choose?: {
    stemEn: string | null;
    stemKo: string;
    options: string[];
    answer: string;
    /** 글에 나온 낱말로 만든 새 문장 하나를 읽는 종이인가(제목 없이 문장만 놓는다). */
    isNew?: boolean;
  } | null;
  build?: {
    frameEn: string | null;
    tiles: string[];
    answerEn: string;
    alsoOk: string[];
    /** 만들 문장의 뜻. 종이의 쪽지에 보인다. */
    meaningKo?: string | null;
  } | null;
  compare?: {
    leftEn: string;
    leftKo: string;
    rightEn: string;
    rightKo: string;
    focus: string[];
    askKo: string | null;
    answerWord: string | null;
    /** 살펴보기인가. 확인 단추 없이 누르면 바로 반응하고, 맞고 틀림을 매기지 않는다(isLook). */
    isLook?: boolean;
    /** 왼쪽 · 오른쪽 문장이 누구 이야기인지. en 은 그 사람을 가리키는 말. */
    who?: { labelKo: string; en: string }[] | null;
  } | null;
  speak?: {
    mode: "repeat" | "answer" | "readAloud";
    modelEn: string | null;
    questionEn: string | null;
    questionKo: string | null;
    chunks: string[];
  } | null;
  note?: { linesKo: string[]; examples: { en: string; ko: string }[] } | null;
};

/** 말 한 덩이. en 이 있으면 영어 문장이고 ko 는 그 뜻이다. en 이 null 이면 한국어 말이다. */
export type SayLine = { ko: string; en: string | null };
export type Point = { sentenceId: string | null; word: string | null };
export type Verdict = "right" | "wrong";

export type TeacherStep = {
  type: "teacher";
  /** 여는 말처럼 판단이 없는 차례는 null. */
  read: {
    signal: string;
    guessKo: string;
    confidence: "low" | "mid" | "high";
  } | null;
  move: { nameKo: string; whyKo: string } | null;
  say: SayLine[];
  /** 올릴 활동. 책상을 그대로 두면 null 이거나 없다. find 의 story 가 null 이면 앞에 놓였던 글을 쓴다. */
  desk?: { id: string; stage: Stage } | null;
  point?: Point | null;
  /** 책상이 빌 때 보일 짧은 답 카드(없으면 기본 카드). 손으로 쓴 예에서만 쓴다. */
  replies?: string[];
};

/** 아이가 한 일. 한 사건에 둘이 있으면(활동을 하고 말함) 아이 차례를 둘 잇달아 적는다. */
export type ChildAct =
  | {
      type: "answer";
      kind: "find" | "choose" | "build" | "compare";
      /** find 는 문장 id, choose 는 보기, build 는 만든 문장, compare 는 누른 낱말. */
      answer: string;
    }
  /** '다 읽었어요' · '알겠어요'. glossary 는 누른 낱말. */
  | { type: "read"; glossary: Gloss[] }
  /** 영어로 말함. 인식된 글과 확신. */
  | { type: "spoke"; heard: string; confidence: "low" | "high" }
  /** 한국어로 한 말. */
  | { type: "said"; text: string }
  /** 질문. */
  | { type: "asked"; text: string };

export type ChildStep = {
  type: "child";
  action: ChildAct;
  verdict?: Verdict | null;
  /** 보는 사람에게 보이는 안내: 이 아이는 여기서 이렇게 했어요. */
  noteKo: string;
  /** 보는 사람이 틀리게 답했을 때의 선생님 말(손으로 쓴 예에만). 있으면 기록을 넘기지 않고 다시 해 보게 한다. */
  other?: { say: SayLine[] };
  /** 회화에서 힌트를 누르면 보일 답의 예. */
  hint?: { en: string; ko: string };
};
export type Step = TeacherStep | ChildStep;

export type Lesson = {
  id: string;
  area: Area;
  source: "experiment" | "sample";
  /** lesson: 수업(기본) · activity: 활동 하나 보기 · talk: 회화. */
  view?: "lesson" | "activity" | "talk";
  titleKo?: string;
  teacher?: "mina" | "leo";
  child: { labelKo: string; profileKo: string };
  plan: {
    goalKo: string;
    hookKo: string;
    steps: { aimKo: string; kind: StageKind }[];
    easierKo: string;
    harderKo: string;
  } | null;
  steps: Step[];
  /** 손으로 쓴 예에서, 기록에 없는 질문을 받았을 때의 답(묻는 카드의 글 → 말, "*" 는 그 밖). */
  asks?: Record<string, SayLine[]>;
};
