// 수업에서 학습자가 실제로 한 일의 기록. 마무리 종이는 이 기록만 보고 만들어진다.
import { plain } from "./text";

/** 표현이 어디서 나왔는지. 마이크로 답한 말에는 '스스로'를 붙이지 않는다(받아 적은 글만 알 뿐이다). */
export type From =
  | "alone"
  | "helped"
  | "hinted"
  | "cards"
  | "started"
  | "talk"
  | "repeat"
  | "typed"
  | "unsure";
export const FROM_LABEL: Record<From, string> = {
  alone: "스스로",
  helped: "선생님의 도움을 받아",
  hinted: "힌트를 보고",
  cards: "낱말 카드로",
  started: "놓인 카드에 이어서",
  talk: "회화에서",
  repeat: "듣고 따라 말함",
  typed: "글로 답함",
  unsure: "잘 안 들린 곳이 있음",
};
/** 마이크를 거친 말에 붙이는 말. 받아 적은 글을 정확한 발화로 보이지 않게 하고, 이 시안에서는 판에서 고른 말이라는 것도 함께 밝힌다. */
export const MIC_NOTE =
  "마이크가 받아 적은 말이에요(시안에서는 판에서 고른 말). 소리가 맞았는지는 확인하지 않았어요.";

/** 설명을 들은 뒤의 새 문항을 어떻게 했는지. 맞힌 것을 이해했다고 적지 않고, 한 일만 적는다. */
export type How =
  | "once"
  | "again"
  | "helped"
  /** 선생님이 답을 보여 줌. 답을 보여 준 때에만 쓴다. */
  | "together"
  /** 답을 보지 않고 다른 활동으로 넘어감. */
  | "moved"
  | "open";
export const HOW_LABEL: Record<How, string> = {
  once: "한 번에 골랐어요",
  again: "다시 골랐어요",
  helped: "선생님께 물어보고 골랐어요",
  together: "선생님과 같이 봤어요",
  moved: "다른 활동으로 바꿔 봤어요",
  open: "골라 보다가 멈췄어요",
};

/** 골라 본 문항의 구실. 먼저 알아보는 문항을 맞혔다고 이해했다고 적지 않는다. */
export type TriedAs = "check" | "practice" | "probe";
export const TRIED_LABEL: Record<TriedAs, string> = {
  check: "설명을 듣고 푼 문제",
  practice: "새로 배운 것 연습",
  probe: "먼저 풀어 본 문제",
};

/** 무엇을 거쳐 다시 했는지. 힌트를 받은 것과 스스로 다시 한 것은 서로 다른 사실이라 따로 적는다. */
export type Way = "alone" | "hint" | "aided" | "shown" | "heard";
const WAY_KO: Record<Way, string> = {
  alone: "스스로",
  hint: "힌트를 본 뒤 스스로",
  aided: "선생님께 물어본 뒤",
  shown: "선생님이 보여 준 문장을 본 뒤",
  heard: "듣고",
};
type Act = "solve" | "write" | "say";
/** 다시 한 일의 말. 맞게 끝냈는지에 따라 가른다. */
const ACT_KO: Record<Act, [done: string, tried: string]> = {
  solve: ["다시 풀었어요", "다시 풀어 봤어요"],
  write: ["고쳐 썼어요", "고쳐 써 봤어요"],
  say: ["다시 말해 봤어요", "다시 말해 봤어요"],
};

/**
 * 한 일 하나. 여섯 행동이 서로 다른 사실로 남는다:
 * 글을 열어 봄(opened) · '다 읽었어요'를 누름(pressed) · 이해 문제에 답함(answered) ·
 * 답의 근거를 찾음(found) · 힌트를 받음(hinted) · 스스로 다시 풀어 봄(retried).
 */
export type Did = DidBody & {
  /** 어느 장면에서 한 일인지(장면의 이름). 장면마다 다른 가상 학습자를 가정하므로, 한 사람이 이어서 한 일로 섞지 않는다. */
  at?: string;
};
type DidBody =
  /** 글이 책상에 펴짐. 읽었다는 뜻이 아니다. text 는 글의 제목. */
  | { kind: "opened"; text: string }
  /** '다 읽었어요'를 누름. 읽었는지는 알 수 없다. */
  | { kind: "pressed"; text: string }
  /** 글에서 문장을 눌러 듣거나 낱말의 뜻을 봄. heard 는 들은 문장, words 는 뜻을 본 낱말. */
  | { kind: "read"; text: string; heard: string[]; words: string[] }
  /** 글(of)을 보며 물음에 답함. 맞고 틀림은 적지 않는다. */
  | { kind: "answered"; text: string; of: string }
  /** 글(of)에서 답이나 근거가 되는 문장을 직접 찾음. text 는 물음, en 은 찾은 문장. */
  | { kind: "found"; text: string; en: string; of: string; isAgain: boolean }
  /** 끝내 찾지 못해 선생님이 보여 준 문장. */
  | { kind: "together"; text: string; en: string; of: string }
  /** 혼자 해 보기에서 낸 문항. 맞고 틀림은 적지 않는다. */
  | { kind: "solo"; text: string }
  /** 빈칸 문항에서 낱말을 골라 봄. picks 는 고른 차례대로. as 는 그 문항의 구실이라, 이해 확인과 새로 배운 것의 연습이 섞이지 않는다. */
  | {
      kind: "tried";
      text: string;
      picks: string[];
      how: How;
      as: TriedAs;
    }
  /** 만든 문장. */
  | { kind: "made"; text: string; ko: string | null; from: From[] }
  /** 말하거나 글로 답한 표현. of 는 무엇에 한 답인지(같은 것을 다시 하면 새 것만 남는다). */
  | { kind: "said"; text: string; of: string; from: From[] }
  /** 마이크에 소리가 들어오지 않은 때. 무슨 말이었는지는 채우지 않는다. */
  | { kind: "unheard"; of: string }
  /** 카드 놓기 · 카드 나누기 · 견주기, 새 문장에 적용 · 내 말로 설명 · 다시 살펴보기를 해 봄. of 는 종이의 이름, times 는 낸 횟수. 맞고 틀림은 적지 않는다. */
  | {
      kind: "worked";
      of: string;
      tool: Tool;
      text: string;
      times: number;
      /** 맞게 하지 못해 선생님이 답을 보여 줌. */
      isTogether?: boolean;
      /** 내 말로 설명한 뒤, 글과 다른 곳이나 떠오르지 않는 곳을 선생님과 다시 봄. */
      isReread?: boolean;
    }
  /** 힌트를 받음(힌트 단추를 누르거나, 맞지 않은 뒤 선생님이 생각할 거리를 말함). of 는 어느 문제인지, text 는 그 문제의 글. */
  | { kind: "hinted"; of: string; text: string; times: number }
  /** 같은 문제를 다시 함. en 은 맞게 고쳐 쓴 문장이나 다시 말한 말, isMock 은 시안의 판에서 고른 말. */
  | {
      kind: "retried";
      of: string;
      text: string;
      en: string | null;
      way: Way;
      act: Act;
      isDone: boolean;
      times: number;
      isMock?: boolean;
    }
  /** 써서 냈지만 아직 맞게 완성하지 못한 글. text 는 일의 이름, sent 는 낸 차례대로(학습자 화면에는 적지 않는다). */
  | { kind: "wrote"; text: string; sent: string[]; isTogether: boolean }
  | { kind: "asked"; text: string };

export type Tool = "build" | "sort" | "compare" | "apply" | "own" | "again";
const TOOL_KO: Record<Tool, [first: string, more: string]> = {
  build: ["카드를 놓아 봤어요", "놓아 봤어요"],
  sort: ["카드를 나눠 봤어요", "나눠 봤어요"],
  compare: ["달라진 낱말을 골라 봤어요", "골라 봤어요"],
  apply: ["새 문장을 읽고 답해 봤어요", "답해 봤어요"],
  own: ["내 말로 설명해 봤어요", "설명해 봤어요"],
  again: ["선생님과 그 문장을 다시 봤어요", "다시 봤어요"],
};
/** 내 말로 설명한 것에 붙이는 말. 준비된 말만 알아보므로, 맞게 이해했다는 뜻으로 읽히지 않게 한다. */
export const OWN_NOTE = "설명한 내용이 다 맞는지는 확인하지 않았어요";
export const workedKo = ({ tool, times }: Extract<Did, { kind: "worked" }>) =>
  // 몇 번 썼는지는 잘하고 못한 것으로 읽힐 수 있어 적지 않는다
  times > 1 && tool !== "own"
    ? `${timesKo(times)} ${TOOL_KO[tool][1]}`
    : TOOL_KO[tool][0];

const COUNT_KO = ["한", "두", "세", "네", "다섯"];
const timesKo = (n: number) =>
  COUNT_KO[n - 1] ? `${COUNT_KO[n - 1]} 번` : `${n}번`;
/** 고치지 않고 써서 낸 횟수. 고쳐 쓴 것은 '다시 한 일'로 따로 남는다. */
const sentKo = (sent: string[]) =>
  sent.length > 1 ? `${timesKo(sent.length)} 냈어요` : "한 번 써서 냈어요";

/** 글을 펴고 넘기기만 했는가. 그 밖에 한 것이 없다. */
export const isOnlyOpened = (list: Did[]) =>
  list.length > 0 &&
  list.every((d) => d.kind === "opened" || d.kind === "pressed");

const isFact = (text: string | false | null | undefined): text is string =>
  Boolean(text);

/** 같은 장면의 같은 이름끼리 묶는다. 이름이 null 이면 뺀다. */
function groupsOf<T extends Did>(list: T[], keyOf: (did: T) => string | null) {
  const groups: { key: string; at: string | undefined; items: T[] }[] = [];
  for (const did of list) {
    const key = keyOf(did);
    if (key === null) continue;
    const group = groups.find((g) => g.key === key && g.at === did.at);
    if (group) group.items.push(did);
    else groups.push({ key, at: did.at, items: [did] });
  }
  return groups;
}

/** 글마다 실제로 한 일. 한 일을 하나씩 따로 적고, 읽었다거나 이해했다고 올려 적지 않는다. */
export function textsOf(all: Did[]) {
  const titleOf = (d: Did) =>
    d.kind === "opened" || d.kind === "pressed" || d.kind === "read"
      ? d.text
      : d.kind === "answered" || d.kind === "found" || d.kind === "together"
        ? d.of
        : null;
  return groupsOf(all, titleOf).map(({ key: title, at, items: list }) => {
    const has = (kind: "opened" | "pressed") =>
      list.some((d) => d.kind === kind && d.text === title);
    const count = (kind: "answered" | "found") =>
      list.filter((d) => d.kind === kind && d.of === title).length;
    const read = list.find((d) => d.kind === "read" && d.text === title);
    const { heard, words } =
      read?.kind === "read" ? read : { heard: [], words: [] };
    const [answers, finds] = [count("answered"), count("found")];
    return {
      title,
      at,
      facts: [
        has("opened") && "글을 펴 봤어요",
        heard.length > 0 && `문장 ${heard.length}개를 들어 봤어요`,
        words.length > 0 && `낱말 ${words.length}개의 뜻을 봤어요`,
        has("pressed") && "'다 읽었어요'를 눌렀어요",
        answers > 0 && `물음 ${answers}개에 답했어요`,
        finds > 0 && `답을 알려 주는 문장을 ${finds}개 찾았어요`,
      ].filter(isFact),
    };
  });
}

type Of<K extends Did["kind"]> = Extract<Did, { kind: K }>;
export const hintKo = ({ times }: Of<"hinted">) => `힌트를 ${times}번 봤어요`;
export function retriedKo({ way, act, isDone, times }: Of<"retried">) {
  // 보여 준 문장을 보고 쓴 것은 고쳐 쓴 것이 아니다
  const did =
    way === "shown" && act === "write"
      ? "써 봤어요"
      : ACT_KO[act][isDone ? 0 : 1];
  return [WAY_KO[way], times > 1 && timesKo(times), did]
    .filter(Boolean)
    .join(" ");
}

/** 문제 하나에서 한 일. 읽기 · 쓰기 · 말하기가 모두 이 틀로 적힌다. */
export type TaskLine = {
  key: string;
  at: string | undefined;
  title: string;
  isEn: boolean;
  /** 빈칸 문항에서 고른 낱말과 그 문항의 구실. */
  tried: { asKo: string; picks: string } | null;
  facts: string[];
  isHinted: boolean;
  isAgain: boolean;
  isMock: boolean;
};
const TASK_KINDS = ["hinted", "retried", "worked", "wrote", "tried"] as const;
const isTaskDid = (d: Did): d is Of<(typeof TASK_KINDS)[number]> =>
  (TASK_KINDS as readonly string[]).includes(d.kind);
/** 어느 문제의 기록인지. */
const taskKey = (d: Of<(typeof TASK_KINDS)[number]>) =>
  d.kind === "tried" || d.kind === "wrote" ? d.text : d.of;

/** 문제마다 힌트를 받은 것과 다시 해 본 것을 갈라 적은 줄. 뒤로 갈수록 새 문장을 골라 본 것이다. */
export function tasksOf(list: Did[]): TaskLine[] {
  const groups = groupsOf(list.filter(isTaskDid), taskKey);
  const lines = groups.map(({ key, at, items }) => {
    const one = <K extends (typeof TASK_KINDS)[number]>(kind: K) =>
      items.find((d): d is Of<K> => d.kind === kind);
    const hinted = one("hinted");
    const retried = one("retried");
    const worked = one("worked");
    const wrote = one("wrote");
    const tried = one("tried");
    // 고쳐 쓴 것과 다시 고른 것은 아래의 '다시 한 일'이 적는다
    const howKo =
      tried && !(retried && (tried.how === "again" || tried.how === "helped"))
        ? HOW_LABEL[tried.how]
        : null;
    return {
      rank: tried ? 3 : wrote ? 2 : worked ? 1 : 0,
      line: {
        key,
        at,
        title:
          retried?.en ??
          (tried ?? wrote ?? worked ?? retried ?? hinted)?.text ??
          key,
        isEn: Boolean(retried?.en ?? tried),
        tried: tried
          ? { asKo: TRIED_LABEL[tried.as], picks: tried.picks.join(" → ") }
          : null,
        facts: [
          worked && workedKo(worked),
          wrote && !retried && sentKo(wrote.sent),
          hinted && hintKo(hinted),
          retried && retriedKo(retried),
          howKo,
          (wrote?.isTogether || worked?.isTogether) && HOW_LABEL.together,
          worked?.isReread && TOOL_KO.again[0],
          worked?.tool === "own" && OWN_NOTE,
        ].filter(isFact),
        isHinted: hinted !== undefined,
        isAgain: retried !== undefined,
        isMock: retried?.isMock ?? false,
      },
    };
  });
  return lines.sort((a, b) => a.rank - b.rank).map(({ line }) => line);
}

export const isEnglish = (text: string) =>
  /[a-z]/i.test(text) && !/[가-힣]/.test(text);

/** 카드로 만든 문장에는 카드에 없는 마침표를 붙인다. */
export const closed = (text: string) =>
  /[.?!]$/.test(text) ? text : `${text}.`;

/** '내가 물어본 것'에는 물음만 적는다. 부탁이나 형편을 알리는 말, 하고 싶은 말은 적지 않는다. */
export const isAsked = (text: string) =>
  /\?|왜|무슨|무엇|뭐|뭔|어떻게|어떤|어디|언제|누구|누가|몇|(나|까)요[.\s]*$/.test(
    text,
  );

const nameOf = (did: Did) => {
  switch (did.kind) {
    case "said":
    case "unheard":
    case "worked":
    case "hinted":
    case "retried":
      return did.of;
    default:
      return plain(did.text);
  }
};

/** 기록에 하나를 더한다. 같은 장면의 같은 일은 한 번만 적고, 다시 말한 것은 새 것으로 바꾼다. */
export function added(list: Did[], did: Did): Did[] {
  const name = nameOf(did);
  const isHere = (d: Did) => d.at === did.at;
  const isSame = (d: Did) =>
    d.kind === did.kind && isHere(d) && nameOf(d) === name;
  if (did.kind === "read") {
    const before = list.find(
      (d): d is Extract<Did, { kind: "read" }> =>
        d.kind === "read" && isSame(d),
    );
    if (!before) return [...list, did];
    const merged = {
      ...before,
      heard: [...new Set([...before.heard, ...did.heard])],
      words: [...new Set([...before.words, ...did.words])],
    };
    return list.map((d) => (d === before ? merged : d));
  }
  // 힌트를 받은 횟수와 다시 해 본 횟수는 더해진다
  if (did.kind === "hinted" || did.kind === "retried") {
    const before = list.find(
      (d): d is Of<"hinted"> | Of<"retried"> =>
        (d.kind === "hinted" || d.kind === "retried") && isSame(d),
    );
    return [
      ...list.filter((d) => d !== before),
      { ...did, times: did.times + (before?.times ?? 0) },
    ];
  }
  if (["tried", "wrote", "worked"].includes(did.kind))
    return [...list.filter((d) => !isSame(d)), did];
  if (did.kind === "said")
    return [
      ...list.filter(
        (d) =>
          !isSame(d) && !(d.kind === "unheard" && isHere(d) && d.of === did.of),
      ),
      did,
    ];
  if (
    did.kind === "unheard" &&
    list.some((d) => d.kind === "said" && isHere(d) && d.of === did.of)
  )
    return list;
  return list.some(isSame) ? list : [...list, did];
}
