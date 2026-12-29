// 어느 문장에 앞에서 어떤 도움이 있었는가. '도움 없이 맞힘'과 '도움을 받고 맞힘'을 가르는 규칙이 여기에 있다.

import type { Lexicon } from "@/core/seed/text";
import { type Desk1, isViewOnly, isWriteSkip, pointedOn } from "./desk";
import { packNow, type Reveal } from "./pack";
import {
  ABOUT_ASIDE,
  ABOUT_ASKED,
  aimedIn,
  allIdsOf,
  answerLineOf,
  answersOf,
  type Cause,
  type CauseKind,
  type CountRules,
  contentWords,
  type FactStep1,
  hasAnswer,
  hasPhrase,
  heardIn,
  isFromMain,
  isLineKnown,
  isMainStory,
  isPlacedId,
  keysOf,
  knownSpotsOf,
  linesIn,
  linesOf,
  lowerWords,
  type NewLine,
  type Now,
  namedIn,
  namesOption,
  newLinesOf,
  ownSpotsOf,
  paperSpotsOf,
  readLinesOf,
  runOf,
  saysLine,
  sayText,
  sentencesIn,
  shownBy,
  shownText,
  tellsAnswer,
  touchesOf,
  wordSpotsIn,
} from "./spots";
import type { Story } from "./stage-schema";

/** 이 차례가 어느 문장에 도움을 남겼는가. */
export function causesOf(
  step: FactStep1,
  lexicon: Lexicon,
  rules: CountRules = {},
): Cause[] {
  const { turn, desk, event, help, point, deskAfter } = step;
  const isTight = rules.isHelpScoped === true;
  const allIds = allIdsOf(rules);
  const out: Cause[] = [];
  const add = (
    kind: CauseKind,
    ids: readonly string[],
    more: Pick<Cause, "ownOf" | "isEcho"> = {},
  ) => {
    for (const sentence of ids)
      if (!out.some((c) => c.kind === kind && c.sentence === sentence))
        out.push({ turn, sentence, kind, ...more });
  };
  const here = knownSpotsOf(desk, lexicon, rules);
  const own = ownSpotsOf(desk, lexicon, rules);
  /** 글이 그 문장의 영어를 한 부분이라도 말하는가. except(새 문장이나 아이가 방금 낸 답)에도 든 낱말은 그쪽의 것으로 본다. */
  const saysEnOf = (from: string, id: string, except: readonly string[]) => {
    const en = linesOf(rules).find((l) => l.id === id)?.en ?? "";
    const words = contentWords(from, lexicon);
    const others = contentWords(except.join("\n"), lexicon);
    return (
      (hasPhrase(from, en) && !except.some((line) => hasPhrase(line, en))) ||
      [...contentWords(en, lexicon)].some((w) => words.has(w) && !others.has(w))
    );
  };
  const newLines = isTight ? newLinesOf(desk, rules) : [];
  /** 새 문장 활동에서 생긴 틀림 · 모름 · 물음 · 적은 도움은 새 문장과 낱말이 겹칠 뿐인 오늘 글의 문장에 남기지 않는다. from(아이나 선생님의 말)이 그 문장의 다른 낱말을 부른 때는 남긴다. */
  const addHere = (kind: CauseKind, ids: readonly string[], from: string) =>
    add(
      kind,
      ids.filter(
        (id) =>
          own.includes(id) ||
          !here?.includes(id) ||
          saysEnOf(
            from,
            id,
            newLines.map((l) => l.en),
          ),
      ),
    );
  const { act } = event;
  const isStuck = act.type === "stuck" || act.type === "wantsAnswer";
  const isAsked = act.type === "asked";
  /** 아이가 쓰기 칸에 지금 고르기의 답을 먼저 적은 차례. 답을 적은 말은 물음이 아니다. */
  const isWritten = isTight && wroteAnswer(step);
  const wrote = "text" in act && act.type !== "answer" ? act.text : "";
  const text = isWritten
    ? linesIn(wrote)
        .filter((line) => !isAnswerLine(line, desk))
        .join(" ")
    : wrote;
  const found = sentencesIn(text, lexicon, { isAsk: true }, rules);
  /** 아이의 말이 가리킨 문장. 내용으로 찾지 못했으면 부른 영어 낱말이 든 문장이다. 아래의 모든 길이 이것을 함께 쓴다. */
  /** 물은 말에 선생님이 문장이 정해진 쪽지(paperIn)를 새로 올렸으면, 물음은 부른 낱말이 든 문장이 아니라 그 쪽지의 문장에 닿는다. 낱말의 뜻을 푼 차례는 뺀다. */
  const onNote =
    deskAfter.id !== desk.id && help !== ABOUT_ASKED
      ? rules.paperIn?.[deskAfter.id]
      : undefined;
  const meant =
    found.length === 0 && rules.isAskScoped
      ? (onNote ?? namedIn([text], rules))
      : found;
  const asked = isAsked ? meant : [];
  const isScoped = rules.isAskScoped === true && asked.length > 0;
  const isOption = isAsked && namesOption(text, desk);
  const isAboutAnswer = !isScoped || isOption;
  if (act.type === "answer" && act.verdict === "wrong")
    addHere("wrong", here ?? [], "");
  const paper = isStuck || isAsked ? paperSpotsOf(desk, lexicon, rules) : [];
  const meantSpots =
    rules.isAskScoped && (isStuck || isAsked || here !== null) ? meant : [];
  /** 모든 문장이 아니라 활동의 답 문장이나 종이의 문장, 아이의 말이 가리킨 문장으로 좁혔는가. */
  const isNarrow = here !== null || paper.length > 0 || meantSpots.length > 0;
  const calledIn = (lines: readonly string[]) =>
    rules.isAskScoped && isNarrow ? namedIn(lines, rules) : [];
  /** 활동이나 종이의 문장에, 아이의 말이 가리킨 문장을 더한 것. 어느 쪽도 없으면 모든 문장이고, isHelpScoped 이면 어디에도 남기지 않는다. */
  const wide = isNarrow || isTight ? paper : allIds;
  const usual = [...(here ?? wide), ...meantSpots];
  if (isStuck) addHere("stuck", usual, text);
  if (isAsked) {
    const isOnAnswer = isTight ? isOption : isAboutAnswer;
    const ids = [...(isOnAnswer ? (here ?? []) : []), ...asked];
    // 답 문장이 있는 책상에서 문장도 보기도 가리키지 않은 물음은 그것만으로는 남기지 않는다(isHelpScoped)
    const vague = isTight && here !== null ? [] : usual;
    addHere("asked", ids.length > 0 ? ids : vague, text);
  }

  const said = sayText(step);
  const heard = heardIn(said, lexicon, { isAsk: false }, rules);
  /**
   * 고르기의 답과 상관없는 것을 물었고, 선생님의 말에서 글의 문장을 찾았는가. 찾지 못했으면 아니라고 본다.
   * 선생님이 답이나 답 문장도 말했으면 아래의 told 가 그 문장에 남는다. 찾기는 답을 떠본 물음인지 알 수 없어 보지 않는다.
   */
  const isAside =
    desk.stage.kind === "choose" && !isAboutAnswer && heard.length > 0;
  const isOnlyAsked =
    help === ABOUT_ASKED || (isAside && ABOUT_ASIDE.includes(help));
  const isPut = deskAfter.id !== desk.id;
  const isRight = act.type === "answer" && act.verdict === "right";
  if (isScoped && isOnlyAsked) addHere("helped", asked, text);
  else if (help !== null && help !== "none") {
    const kind = help === "show_answer_next" ? "told" : "helped";
    const isWord = rules.isWordScoped === true && help === ABOUT_ASKED;
    const words = isWord ? wordSpotsIn(step, lexicon, rules) : [];
    /** 도움이 가리킨 문장을 선생님의 말에서 찾은 것(isHelpScoped 의 규칙). 있으면 책상의 답도 새 활동의 답도 아니라 여기에 남긴다. */
    const isReread = isPut && ABOUT_ASIDE.includes(help);
    const spots = !isTight
      ? []
      : isWord
        ? here && words
        : isReread
          ? heard
          : [];
    /** 글로 쓰는 종이를 적지 않고 넘겼는가('넘어갈래요'). 그 종이는 하지 않은 채로 남는다. */
    const isSkipped = isWriteSkip(step);
    /** 아이가 이미 답한 활동에서 답을 더 내지 않고 넘겼거나('계속해요') 쓰기 종이를 적지 않고 넘겼는가. 그 뒤의 가르침은 그 활동을 두고 준 도움이 아니다. */
    const isPassed = isSkipped || (desk.done && act.type === "read");
    /** 답을 정하는 활동이 없거나 이미 답하고 넘긴 책상에서 들려준 글의 문장(isReadScoped 의 규칙). 있으면 도움은 여기에 남긴다. */
    const read =
      rules.isReadScoped && (here === null || isPassed) && kind === "helped"
        ? readLinesOf(step, rules)
        : [];
    // 책상에 답을 정하는 활동이 없으면 무엇을 도왔는지 말에서 찾고, 찾지 못하면 물은 종이의 문장이나 모든 문장에 남긴다
    const aimed = read.length
      ? read
      : spots?.length
        ? spots
        : (here ?? aimedIn(step, lexicon, rules));
    const lines = step.say.flatMap(({ ko, en }) => [ko, en ?? ""]);
    addHere(
      kind,
      aimed.length > 0 ? aimed : [...usual, ...calledIn(lines)],
      said,
    );
    /** 떠나는 활동에서 막힌 아이에게 준 도움인가: 새 문장 활동에서 생겼거나, 답 문장이 없는 책상에서 아무 문장도 가리키지 않은 것이다. 새로 놓은 활동의 도움이 아니다. */
    const isVague = here === null && [...aimed, ...usual].length === 0;
    const isPast =
      isTight &&
      kind === "helped" &&
      (isStuck || isAsked || (act.type === "answer" && !isRight)) &&
      (newLines.length > 0 || isVague);
    /** 넘긴 종이를 그대로 두었는가. 새로 놓은 활동이 없다. */
    const isKept = isPassed && !isPut && (isSkipped || deskAfter.done);
    if ((kind === "helped" || here === null) && !isPast && !isKept) {
      const at = isWord ? (read.length > 0 ? heard : words) : (spots ?? []);
      const next = ownSpotsOf(deskAfter, lexicon, rules);
      add(kind, at.length > 0 ? next.filter((id) => at.includes(id)) : next);
    }
  }
  /** 새 문장 활동과 낱말이 겹친다는 까닭만으로 오늘 글의 문장에 닿은 것. except 는 새 문장의 것으로 볼 말이고, 없으면 새 문장 전체다. */
  const nearNew = (
    on: Desk1,
    from: string,
    ids: readonly string[],
    except?: readonly string[],
  ) => {
    const asks = isTight ? newLinesOf(on, rules).map((l) => l.en) : [];
    if (asks.length === 0) return [];
    const near = touchesOf(on, lexicon, rules) ?? [];
    return ids.filter(
      (id) =>
        near.includes(id) &&
        !isPlacedId(id) &&
        !saysEnOf(from, id, except ?? asks),
    );
  };
  // 답 문장을 어림한 활동에서는 무엇을 되풀이했는지 알 수 없어, 되풀이로 보지 않고 지금처럼 센다
  const isEchoing =
    isTight &&
    (isRight || isWritten) &&
    (isLineKnown(desk, rules) || own.some(isPlacedId));
  // 아이가 낸 답에 없던 그 문장의 영어 낱말을 말한 것은 되풀이가 아니라 귀띔이다. 찾기의 답은 누른 문장 전체다
  if (isEchoing)
    add(
      "told",
      heard.filter(
        (id) => own.includes(id) && !saysEnOf(said, id, answersOf(desk)),
      ),
      { isEcho: true },
    );
  // 새 문장을 통째로 되풀이한 말과 아이가 낸 답을 빼고도 오늘 글의 그 문장의 낱말을 말했으면, 그 문장을 가리킨 말로 본다
  const rest = withoutLines(said, newLines);
  add("told", nearNew(desk, rest, heard, answersOf(desk)), { isEcho: true });
  add("told", heard);
  for (const d of [desk, deskAfter])
    if (hasAnswer(said, d))
      add(
        "told",
        ownSpotsOf(d, lexicon, rules),
        isEchoing && d === desk ? { isEcho: true } : {},
      );
  const isTold = { isAsk: false };
  if (isPut) {
    const { told, own: ownText } = shownBy(deskAfter, rules);
    const shown = `${told}\n${ownText}`;
    const ownOf = deskAfter.id;
    const near = heardIn(shown, lexicon, isTold, rules);
    add("shown", nearNew(deskAfter, shown, near), { ownOf, isEcho: true });
    add("shown", heardIn(told, lexicon, isTold, rules));
    if (hasAnswer(told, deskAfter))
      add("shown", ownSpotsOf(deskAfter, lexicon, rules));
    add("shown", heardIn(ownText, lexicon, isTold, rules), { ownOf });
  }
  if (point) {
    const spots = pointedOn(deskAfter, point).lines;
    const ids = isMainStory(deskAfter.story)
      ? spots.flatMap((s) => s.id ?? [])
      : spots.flatMap((s) => heardIn(s.en, lexicon, isTold, rules));
    // 규칙이 있으면 짚은 예문이 글의 어느 문장과도 가깝지 않을 때 아무 문장에도 남기지 않는다
    const isUnknown = !rules.isLineScoped && spots.length > 0;
    add("pointed", isUnknown && ids.length === 0 ? allIds : ids);
  }
  return out;
}

/** 물음이 아니고, 지금 고르기의 답의 낱말만으로 된 문장인가. */
function isAnswerLine(line: string, desk: Desk1): boolean {
  const own = keysOf(
    desk.stage.kind === "choose" ? (desk.stage.choose?.answer ?? "") : "",
  );
  return (
    !line.includes("?") &&
    hasAnswer(line, desk) &&
    [...keysOf(line)].every((key) => own.has(key))
  );
}

/**
 * 아이가 쓰기 칸에 그때 놓인 활동의 답을 먼저 적었는가. 그 차례에 선생님이 준 도움은 아이의 답보다 뒤의 일이다.
 * 답의 낱말만으로 된 문장이 하나라도 있을 때만 그렇게 본다. 모른다고 읽힌 말과 물음표가 든 문장, 다른 보기도 함께 부른 말은 뺀다. 애매하면 도움으로 남긴다.
 */
function wroteAnswer({ desk, event: { act } }: Now): boolean {
  const { stage } = desk;
  if (act.type !== "asked" && act.type !== "said") return false;
  if (stage.kind !== "choose" || !stage.choose) return false;
  const { answer, options } = stage.choose;
  const own = keysOf(answer);
  // 다른 보기도 불렀으면 어느 것이 아이의 답인지 모른다
  const others = keysOf(options.filter((o) => o !== answer).join("\n"));
  if ([...keysOf(act.text)].some((key) => others.has(key) && !own.has(key)))
    return false;
  return linesIn(act.text).some((line) => isAnswerLine(line, desk));
}

/** 글에서 그 영어 문장들을 통째로 뺀 나머지. 낱말로 견주어 대소문자와 부호는 가리지 않는다. */
function withoutLines(text: string, lines: readonly NewLine[]): string {
  return lines.reduce((rest, { en }) => {
    const words = lowerWords(en).map((w) => w.replace(/\W/g, "\\$&"));
    if (words.length === 0) return rest;
    const line = new RegExp(`\\b${words.join("[^a-z0-9가-힣]+")}\\b`, "gi");
    return rest.replace(line, " ");
  }, text);
}

/** 글이 새 문장이나 그 뜻, 또는 고르기의 답을 그대로 말하는가. 오늘 글에도 나오는 말은 이 활동의 답을 말한 증거가 되지 않는다. */
function tellsNew(text: string, { stage }: Desk1, asked: readonly NewLine[]) {
  const answer = stage.kind === "choose" ? (stage.choose?.answer ?? "") : "";
  const isOwn =
    keysOf(answer).size > 0 &&
    !isFromMain(answer) &&
    !packNow().story.sentences.some(({ ko }) => ko.includes(answer.trim()));
  return (
    (isOwn && hasPhrase(text, answer)) ||
    asked.some((line) => saysLine(text, line))
  );
}

/**
 * 새 문장으로 묻는 활동의 앞선 도움. 오늘 글과 낱말이 겹친다는 까닭으로 앞 활동의 도움을 넘겨받지 않는다. 세는 것은 셋이다.
 * 같은 새 문장이 놓인 책상(놓인 뒤 그 위에 덮은 보기만 하는 종이도 든다)에서 그 문장을 두고 생긴 것, 활동을 놓는 차례에 준 도움과 그때 말한 답,
 * 그 밖의 차례에 선생님이 그 문장이나 답을 그대로 말하거나 보여 주거나 짚은 것.
 * 새 글이 놓인 뒤에는 답을 우리말로 풀어 말한 것(answerCues)도 답을 말한 것이다. 글을 읽는 책상에서 한 말도 같다.
 */
function causesOnNew(
  past: readonly FactStep1[],
  desk: Desk1,
  asked: readonly NewLine[],
  lexicon: Lexicon,
  given: CountRules,
): Cause[] {
  const placed: Story = given.placed ??
    (desk.story && !isMainStory(desk.story) ? desk.story : null) ?? {
      title: "",
      sentences: asked.map((line, i) => ({ id: `s${i + 1}`, ...line })),
      glossary: [],
    };
  const isAsked = ({ en }: { en: string }) =>
    asked.some((line) => runOf(line.en) === runOf(en));
  const lines = placed.sentences.filter(isAsked).map((s) => `placed:${s.id}`);
  /** 같은 새 문장을 묻거나 보이는 책상. */
  const isOn = (on: Desk1) =>
    on.id === desk.id ||
    newLinesOf(on, given).some(isAsked) ||
    (on.stage.kind === "story" && (on.story?.sentences.some(isAsked) ?? false));
  const same = past
    .map((s) => s.desk)
    .filter((d) => isOn(d) && !isViewOnly(d.stage));
  const rules: CountRules = {
    ...given,
    placed,
    answerIn: {
      ...given.answerIn,
      ...Object.fromEntries([desk, ...same].map(({ id }) => [id, lines])),
    },
  };
  const putAt = past.findIndex((s) => s.deskAfter.id === desk.id);
  /** 그 새 글을 읽는 종이가 처음 놓인 차례. */
  const readAt = past.findIndex(
    ({ deskAfter: d }) => d.stage.kind === "story" && isOn(d),
  );
  const cue = given.answerCues?.[desk.id];
  return past.flatMap((step, i) => {
    if (step.desk.id === desk.id && wroteAnswer(step)) return [];
    const tells = (text: string) =>
      tellsNew(text, desk, asked) ||
      (readAt >= 0 && i >= readAt && cue?.test(text) === true);
    const causes = causesOf(step, lexicon, rules).filter((c) => {
      const text = c.kind === "shown" ? shownText(step, rules) : sayText(step);
      const isTold = tellsAnswer(text, desk, rules) || tells(text);
      return (
        lines.includes(c.sentence) &&
        c.ownOf !== desk.id &&
        !(c.isEcho && !isTold)
      );
    });
    const isOver = putAt >= 0 && i > putAt && isViewOnly(step.desk.stage);
    const isHereOn = isOn(step.desk) || isOver;
    /** 새 글을 읽는 책상인가. 그 글을 두고 하는 말이라, 문항을 놓는 차례의 말처럼 답의 낱말까지 본다. */
    const isPaper = isOn(step.desk) && step.desk.stage.kind === "story";
    const isPut = step.deskAfter.id === desk.id;
    const said = sayText(step);
    const { told, own } = shownBy(step.deskAfter, rules);
    const isMoved = step.deskAfter.id !== step.desk.id;
    const pointed = step.point
      ? pointedOn(step.deskAfter, step.point).lines
      : [];
    const isHere: Partial<Record<CauseKind, boolean>> = {
      helped: isPut,
      told:
        tells(said) ||
        ((isPut || isPaper) && hasAnswer(said, desk)) ||
        (isPut && step.help === "show_answer_next"),
      shown:
        isMoved && (isPut ? hasAnswer(told, desk) : tells(`${told}\n${own}`)),
      pointed: pointed.some(isAsked),
    };
    const [first = ""] = lines;
    // 새 문장이 놓인 책상에서는 문장의 셈에 남은 것을 모두 세고, 거기에 걸리지 않은 답의 말만 더한다
    if (isHereOn)
      return [
        ...causes,
        ...(["told", "shown"] as const).flatMap((kind) =>
          isHere[kind] && !causes.some((c) => c.kind === kind)
            ? [{ turn: step.turn, sentence: first, kind }]
            : [],
        ),
      ];
    // 낱말이 겹치지 않아 문장의 셈에는 남지 않은 답(오늘 글에 없는 답의 말)도 하나로 적는다
    return (["helped", "told", "shown", "pointed"] as const).flatMap((kind) => {
      if (!isHere[kind]) return [];
      const left = causes.filter((c) => c.kind === kind);
      return left.length > 0 || kind === "helped"
        ? left
        : [{ turn: step.turn, sentence: first, kind }];
    });
  });
}

/**
 * 활동의 답이 든 문장의 영어. 앱이 짚을 수 있을 때만 적고, 어느 문장인지 모르면 빈 목록이다(touchesOf 와 달리 모든 문장으로 넓히지 않는다).
 * 새 문장으로 묻는 활동의 answerIn 은 답 문장이 아니라 낱말이 겹치는 오늘 글의 문장이므로 보지 않는다.
 */
export function answerSentencesOf(desk: Desk1, rules: CountRules): string[] {
  const line = answerLineOf(desk, rules);
  if (line !== null) return [line];
  const asked = newLinesOf(desk, rules);
  if (asked.length > 0) return asked.length === 1 ? asked.map((l) => l.en) : [];
  const ids = rules.answerIn?.[desk.id] ?? [];
  return packNow()
    .story.sentences.filter((s) => ids.includes(s.id))
    .map((s) => s.en);
}

/** 아이가 편 우리말 뜻 하나. from 은 편 때 그 종이에 놓였던 글이다. */
type Meaning = { ko: string; isWord: boolean; from: Story | null };

/**
 * 아이가 편 우리말 뜻이 그 활동의 답을 알려 주는가. 선생님의 말이 답을 알려 줬는지 볼 때 쓰는 견줌 그대로다.
 * 낱말 뜻은 답의 낱말 하나만 같아도 알려 준 것으로 본다(셈의 hasAnswer). 문장 뜻에는 여러 낱말이 들어 우연히 겹치기 쉬우므로, 답 전체가 나올 때만 그렇게 본다(드러남의 showsAnswer).
 * 새 문장으로 묻는 활동은, 그 새 문장이 든 글에서 편 뜻이 아니면 오늘 글에도 나오는 말을 증거로 보지 않는다(tellsNew).
 */
export function isAnswerInMeaning(
  { ko, isWord, from }: Meaning,
  desk: Desk1,
  rules: CountRules,
): boolean {
  const { stage } = desk;
  if (stage.kind !== "choose") return tellsAnswer(ko, desk, rules);
  const asked = newLinesOf(desk, rules);
  const isOn = asked.some(({ en }) =>
    from?.sentences.some((s) => runOf(s.en) === runOf(en)),
  );
  if (asked.length > 0 && !isOn) return tellsNew(ko, desk, []);
  if (isWord) return hasAnswer(ko, desk);
  const answer = stage.choose?.answer.trim() ?? "";
  return !/^[가-힣]?$/.test(answer) && hasPhrase(ko, answer);
}

/** 선생님이 한 것. 아이가 한 것(틀림 · 모름 · 물음)과 짚은 것은 답 문장에 바로 남으므로 여기에 없다. */
const BY_TEACHER: readonly CauseKind[] = ["told", "helped", "shown"];

/** 그 활동의 답이 든 문장과 단서. 선생님이 만든 활동에는 적힌 단서가 없고, 답이 든 문장을 모르면 null 이다. */
function revealOf(desk: Desk1, rules: CountRules): Reveal | null {
  const known = rules.revealedBy?.[desk.id];
  if (known) return known;
  const answers = answerSentencesOf(desk, rules).map(runOf);
  const lines = [
    ...(desk.story?.sentences ?? []),
    ...packNow().story.sentences,
  ].filter(({ en }) => answers.includes(runOf(en)));
  return lines.length > 0 ? { lines, cue: /(?!)/ } : null;
}

/** 그 활동이 놓이기 전의 글이 답을 드러내는가: 답이 든 문장이나 그 뜻, 답이 되는 일을 풀어 말한 우리말, 고를 답 전체. 다른 문장에도 그대로 나오는 답은 그 문장을 말한 것일 수 있어 빼고 본다. */
function isRevealing(text: string, desk: Desk1, { lines, cue }: Reveal) {
  if (cue.test(text) || lines.some((line) => saysLine(text, line))) return true;
  const { stage } = desk;
  const answer = stage.kind === "choose" ? (stage.choose?.answer ?? "") : "";
  const own = lines.map((line) => runOf(line.en));
  const isElsewhere = (desk.story ?? packNow().story).sentences.some(
    ({ en }) => !own.includes(runOf(en)) && runOf(en).includes(runOf(answer)),
  );
  return !isElsewhere && hasPhrase(text, answer);
}

/** 앞 차례의 도움 가운데 답을 드러낸 것만 남긴다(revealedBy 의 규칙). 그 활동이 놓인 책상에서 생긴 것과, 놓는 차례에 준 도움은 그대로 둔다. */
function revealingOnly(
  causes: readonly Cause[],
  past: readonly FactStep1[],
  desk: Desk1,
  rules: CountRules,
): Cause[] {
  const own = revealOf(desk, rules);
  if (!own) return [...causes];
  const putAt = past.findIndex((s) => s.deskAfter.id === desk.id);
  return causes.filter(({ turn, kind }) => {
    const i = past.findIndex((s) => s.turn === turn);
    const step = past[i];
    if (!step || !BY_TEACHER.includes(kind) || step.desk.id === desk.id)
      return true;
    const isPut = step.deskAfter.id === desk.id;
    if (isPut && (kind === "helped" || step.help === "show_answer_next"))
      return true;
    const text = kind === "shown" ? shownText(step, rules) : sayText(step);
    if (isRevealing(text, desk, own)) return true;
    // 놓인 뒤에는 답의 낱말 하나만 말해도 그 활동의 답이다
    const isAfter = putAt >= 0 && i >= putAt;
    return (
      isAfter &&
      (rules.answerCues?.[desk.id]?.test(text) === true ||
        tellsAnswer(text, desk, rules))
    );
  });
}

/** 이 정답보다 앞서 그 문장에 남은 도움(없으면 빈 목록). */
export function causesBefore(
  past: readonly FactStep1[],
  now: Now,
  lexicon: Lexicon,
  rules: CountRules = {},
): Cause[] {
  const causes = touchingBefore(past, now, lexicon, rules);
  return rules.revealedBy
    ? revealingOnly(causes, past, now.desk, rules)
    : causes;
}

/** 앞 차례에서 그 활동의 답 문장에 닿은 것 모두. */
function touchingBefore(
  past: readonly FactStep1[],
  { desk }: Now,
  lexicon: Lexicon,
  rules: CountRules,
): Cause[] {
  const asked = rules.isHelpScoped ? newLinesOf(desk, rules) : [];
  if (asked.length > 0) return causesOnNew(past, desk, asked, lexicon, rules);
  const touched = touchesOf(desk, lexicon, rules) ?? [];
  return past.flatMap((step) => {
    const isSame = rules.isAskScoped && step.desk.id === desk.id;
    if (isSame && wroteAnswer(step)) return [];
    const causes = causesOf(step, lexicon, rules).filter((c) => {
      const text = c.kind === "shown" ? shownText(step, rules) : sayText(step);
      return (
        touched.includes(c.sentence) &&
        c.ownOf !== desk.id &&
        !(c.isEcho && !tellsAnswer(text, desk, rules))
      );
    });
    if (causes.length > 0) return causes;
    // 그 활동이 놓이기 전에 답의 낱말을 말하거나 보여 준 것. 같은 이야기를 한 때만 센다
    const isPut =
      step.deskAfter.id !== step.desk.id && step.deskAfter.id !== desk.id;
    const { told, own } = shownBy(step.deskAfter, rules);
    const texts = [
      { kind: "told", text: sayText(step) },
      { kind: "shown", text: isPut ? `${told}\n${own}` : "" },
    ] as const;
    return texts.flatMap(({ kind, text }) =>
      hasAnswer(text, desk)
        ? sentencesIn(text, lexicon, { isAsk: true }, rules)
            .filter((id) => touched.includes(id))
            .map((sentence) => ({ turn: step.turn, sentence, kind }))
        : [],
    );
  });
}
