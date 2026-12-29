// 읽기 6단계 수업 하나를 첫 종이부터 끝 종이까지 눌러 보는 걷기. 기준 버전(v44m)의 걷기 도구 walk-six.mjs 의 확인 항목을 옮긴 것이다.
// 아이가 처음 누르는 것 · 잘못 누른 것 · 틀린 것도 눌러 본다(13절 C350 ~ C352): 두 가지 듣기, 도중에 멈추거나 끊긴 뒤,
// 편 뜻과 고른 것을 도로 접기, 틀린 문제를 그 자리에서 다시 풀기, 돌아가 맞히기, 추가 연습 두 묶음, 질문 카드, 끝 종이의 셈.
import type { Locator } from "@playwright/test";
import { splitParts } from "../../src/components/tutor/voice/voice-parts";
import type {
  LiveDesk,
  LivePracticeFrom,
} from "../../src/core/tutor/reading/contract";
import type {
  PackItem,
  PackStory,
} from "../../src/core/tutor/reading/material";
import {
  bare,
  DONE,
  like,
  plain,
  SOUND_MS,
  SWAP_WAIT_MS,
  T,
  type TutorKit,
  turnsOf,
} from "./tutor-kit";
import {
  blankSpot,
  measureLines,
  paintOn,
  type ReadLine,
  type ReadTrace,
  spotsIn,
  textSpot,
  traceRead,
} from "./tutor-look";

/** 두 수업을 합쳐 모든 길을 지난다. */
export type WalkPlan = {
  /** 확인 문제의 차례. 앞 문제가 뒤 문제의 답을 알려 주지 않는 다섯이고, 마지막은 틀린 채로 마치자는 말을 듣는다. */
  checks: readonly string[];
  /** 뜻을 펴 볼 낱말(문장 → 낱말). */
  words: Readonly<Record<string, string>>;
  /** 설명을 듣다가 이 문장에서 낱말을 눌러 끊고, 이어 듣다가 멈춘 뒤 소리를 끄고 선생님과 읽는다. null 이면 끝까지 듣는다. */
  cutAt: string | null;
  /** 두 번 틀린 뒤에 맞히는 문제. */
  twice: string;
  /** 마지막 문항에서 틀리는 묶음. */
  missed: LivePracticeFrom;
  /** 마치자는 말 뒤에 하던 것으로 돌아가 맞히는가. */
  isBack: boolean;
};
/** 확인 문제가 나오기 전에 이야기 종이에서 보내는 수. 설명을 끝까지 들었으면 바로 문제가 나오고, 아니면 대본이 세 차례 가르친다. */
export const teachOf = ({ cutAt }: WalkPlan) => (cutAt === null ? 1 : 4);

/** 확인 문제 가운데 '모르겠어요'를 누르는 차례(0부터). */
const STUCK_AT = 2;
/** 이어 읽는 토막 사이의 쉼(ms). voice-player.ts 의 GAP_MS 와 같다. */
const GAP_MS = 300;
/** 낱말의 뜻이 펴지게 누르고 있을 시간(ms). */
const HOLD_MS = 650;
type Line = PackStory["sentences"][number];
type Item = PackItem & { text: string };
type Did = {
  wrong: number;
  stuck: number;
  isRight: boolean;
  /** 답이 든 문장을 먼저 들었는가. 그러면 스스로 한 것이 아니다. */
  wasTold: boolean;
};
type Heard = {
  parts: number;
  played: number[];
  taught: number[];
  isSkipped?: true;
};

/** 문장 하나를 들려주는 소리의 차례: 영어, 바로 그 뜻, 그리고 낱말과 문법의 설명. isPlain('글 전체 듣기')이면 설명이 없다. 물결표는 소리로 보내지 않는다. */
const partsOf = ({ en, ko, teachKo }: Line, isPlain = false) =>
  splitParts([
    { text: en, lang: "en" },
    ...[ko, ...(isPlain ? [] : teachKo)].map((text) => ({
      text,
      lang: "ko" as const,
    })),
  ]).map((p) => plain(p.text.replace(/(^|\D)~\s*/g, "$1")));
/** 문장 하나를 다 들려주는 데 적어도 걸리는 시간(ms). */
const spokenMsOf = (line: Line, isPlain: boolean) => {
  const { length } = partsOf(line, isPlain);
  return length * SOUND_MS + (length - 1) * GAP_MS;
};

/** 첫 종이가 열린 뒤에 부른다. 끝 종이까지 간다. */
export async function walkLesson(kit: TutorKit, plan: WalkPlan) {
  const { page, pack, isFact, check, press, pressAt, button, slip } = kit;
  const { stateOf, deskOf, mainIs, bubbleKo, settle, look, send } = kit;
  const { checks, words, cutAt, twice, missed, isBack } = plan;
  /** 이야기 종이의 문장이 밀지 않아도 다 보여야 하는 크기인가(가로 iPad). */
  const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
  const isAllSeen = width > height;
  const texts: Record<string, PackStory> = {
    m1: pack.story,
    ...Object.fromEntries(pack.newStories.map((n) => [n.id, n.story])),
  };
  const textOf = (id: string) => {
    const text = texts[id];
    if (!text) throw new Error(`수업 파일에 없는 글: ${id}`);
    return text;
  };
  const items = new Map<string, Item>([
    ...[...pack.checks, ...pack.more].map((i): [string, Item] => [
      i.id,
      { ...i, text: "m1" },
    ]),
    ...pack.newStories.flatMap((n) =>
      n.items.map((i): [string, Item] => [i.id, { ...i, text: n.id }]),
    ),
  ]);
  const itemOf = (desk: LiveDesk) => {
    const item = items.get(desk.id);
    if (!item) throw new Error(`책상의 ${desk.id} 은 문제가 아니다`);
    return item;
  };
  const idsOf = (textId: string) => textOf(textId).sentences.map((s) => s.id);
  const lineOf = (textId: string, id: string) =>
    textOf(textId).sentences.find((s) => s.id === id) as Line;
  const wordEntries = Object.entries(words);
  const [firstLine = "", firstName = ""] = wordEntries[0] ?? [];
  /** 답이 아닌 문장 가운데 wrongAt 번째(0부터). */
  const wrongLineOf = (
    { text, answerLines: [answer] }: Item,
    wrongAt: number,
  ) => textOf(text).sentences.filter((s) => s.id !== answer)[wrongAt]?.id ?? "";

  /** 문제마다 한 것. 끝 종이의 셈과 견준다. */
  const did = new Map<string, Did>();
  const logOf = (deskId: string): Did => {
    const log = did.get(deskId) ?? {
      wrong: 0,
      stuck: 0,
      isRight: false,
      wasTold: false,
    };
    did.set(deskId, log);
    return log;
  };
  /** 선생님이 읽어 준 문장과, 글 전체를 들으며 뜻까지 들은 문장. */
  const heard = new Set<string>();
  /** 이야기 종이마다 글 전체를 들은 것. 들은 뒤로는 그 종이에서 낸 입력에만 실려야 한다(LiveAct.readAll). */
  const listened = new Map<string, Heard>();
  /** 편 채로 듣기를 시작해 앱이 접은 낱말. 취소한 것이 아니므로 다음 '계속해요'에 실려야 한다. */
  let carried: (string | undefined)[] = [];
  const sets: { from: LivePracticeFrom; title: string; ids: string[] }[] = [];
  const talks: string[] = [];

  // ── 글 ──

  /** 글의 문장과 문단이 수업 파일과 같고, 끝까지 볼 수 있는가. mustFit 이면 밀지 않아도 다 보여야 한다. */
  async function textIsWhole(where: string, textId: string, mustFit: boolean) {
    const { sentences, paragraphs } = textOf(textId);
    const got = await page.evaluate(measureLines);
    check(
      like(
        got.sentences,
        sentences.map((s) => s.en),
      ),
      `${where}: 글의 문장 ${got.all}개가 수업 파일(${sentences.length}개)과 다르다`,
    );
    check(
      got.paragraphs === paragraphs.length,
      `${where}: 문단이 ${got.paragraphs}개다(${paragraphs.length}개)`,
    );
    check(
      got.unseen.length === 0,
      `${where}: 밀어도 다 볼 수 없는 문장 ${got.unseen.join(", ")}`,
    );
    if (mustFit)
      check(
        got.whole === got.all,
        `${where}: 밀지 않고 다 보이는 문장이 ${got.whole}/${got.all} 이다(가려진 것 ${got.hidden.join(", ")})`,
      );
  }
  const slipsNow = () => page.locator(".passage-slip").count();
  /** 새 글이 이야기이면 화면이 이야기라고 불러도 된다. */
  const sayingOf = (textId: string) => ({
    canSayStory:
      !isFact ||
      pack.newStories.find((n) => n.id === textId)?.genreKo === "이야기",
  });

  // ── 글 전체 듣기 ──

  const traceNow = () =>
    page.evaluate(() => window.__trace?.now() ?? { lines: [], mains: [] });
  /** 이 문장을 읽기 시작할 때까지 둔다. */
  const isOnLine = (id: string) =>
    page.waitForFunction(
      (id) => window.__trace?.now().lines.at(-1)?.id === id,
      id,
      { timeout: 60_000, polling: 20 },
    );
  const headOf = () => page.locator(".read-all");
  /** 큰 단추로 설명을 듣기 시작한다(isPlain 이면 종이 머리의 '글 전체 듣기'로 영어와 뜻만). 선생님에게 보내지 않아야 한다. */
  async function startListening(
    where: string,
    { ko = T.pass, isPlain = false }: { ko?: string; isPlain?: boolean } = {},
  ) {
    const acts = kit.seen.acts.length;
    await mainIs(where, ko);
    await page.evaluate(traceRead);
    await press(isPlain ? headOf() : kit.main());
    await page.waitForTimeout(300);
    await mainIs(`${where} 누른 뒤`, T.quit);
    check(
      kit.seen.acts.length === acts,
      `${where}: 읽지 않고 선생님에게 보냈다`,
    );
  }
  /** 누른 때에 끝까지 난 문장의 수. 문장이 막 끝나려던 때이면 둘 다 맞다. */
  function doneBy({ lines }: ReadTrace, textId: string) {
    const last = lines.findLast((l) => l.id !== null)?.id ?? "";
    const no = idsOf(textId).indexOf(last);
    return [no, no + 1];
  }
  /**
   * 읽는 문장의 표시가 이 문장들을 하나도 빠뜨리지 않고 차례로 지나갔고, 그때마다 그 문장이 보였는가.
   * 문장마다 다 말할 만큼 머물렀고, 글자의 크기 · 줄바꿈 · 글의 자리가 그대로였는가. isCut 이면 마지막 문장은 도중에 끊긴 것이다.
   * 설명을 듣는 동안에는 말풍선에 그 문장의 영어와 설명이 나오고 띠가 없다. '글 전체 듣기'(isPlain)에는 띠에 그 문장의 뜻만 있고 말풍선은 그대로다.
   */
  function readsInOrder(
    where: string,
    { lines }: ReadTrace,
    wanted: readonly string[],
    { textId = "m1", isCut = false, isPlain = false } = {},
  ) {
    const got = lines.filter(
      (l): l is ReadLine & { id: string } => l.id !== null,
    );
    const ids = got.map((l) => l.id);
    check(
      like(ids, wanted),
      `${where}: 읽는 표시가 ${ids.join(", ")} 로 지나갔다(${wanted.join(", ")} 여야 한다)`,
    );
    const unseen = got.filter((l) => !l.isSeen).map((l) => l.id);
    check(
      unseen.length === 0,
      `${where}: 읽는 동안 화면에 다 보이지 않은 문장 ${unseen.join(", ")}`,
    );
    for (const { id, at, slips, said } of got) {
      const sentence = lineOf(textId, id);
      check(
        like(slips, [isPlain ? plain(sentence.ko) : ""]),
        `${where}: ${id} 를 읽는 동안 띠에 보인 것이 ${JSON.stringify(slips)} 이다`,
      );
      const next = lines[lines.findIndex((l) => l.at === at) + 1];
      if (!next || (isCut && id === ids.at(-1))) continue;
      const need = spokenMsOf(sentence, isPlain);
      check(
        next.at - at >= need - 120,
        `${where}: ${id} 에 ${Math.round(next.at - at)}ms 만 머물렀다(다 말하면 ${need}ms)`,
      );
      if (isPlain) continue;
      const unsaid = [sentence.en, sentence.ko, ...sentence.teachKo].filter(
        (own) => !said.some((text) => text.includes(bare(own))),
      );
      check(
        unsaid.length === 0,
        `${where}: ${id} 를 가르치는 동안 말풍선에 나오지 않은 말 ${unsaid.join(" / ")}`,
      );
    }
    if (isPlain)
      check(
        new Set(got.flatMap((l) => l.said)).size === 1,
        `${where}: 영어와 뜻만 듣는 동안 말풍선이 바뀌었다`,
      );
    const shapes = [...new Set(got.flatMap((l) => l.shapes))];
    check(
      shapes.length === 1,
      `${where}: 읽는 동안 글자의 크기 · 글의 자리 · 줄바꿈이 바뀌었다(${shapes.join(" → ")})`,
    );
  }
  /** 처음 듣는 글: 청한 소리가 첫 문장부터 마지막 문장까지 영어, 뜻, 설명의 차례인가. 이미 받은 소리는 다시 청하지 않는다. */
  function soundsInOrder(where: string, from: number, textId: string) {
    const all = kit.soundsNow();
    const had = all.slice(0, from);
    const wanted = [
      ...new Set(textOf(textId).sentences.flatMap((s) => partsOf(s))),
    ].filter((text) => !had.includes(text));
    const got = all.slice(from, from + wanted.length);
    const at = wanted.findIndex((text, i) => text !== got[i]);
    check(
      at < 0,
      `${where}: 청한 소리의 ${at + 1}번째가 "${got[at]}" 이다("${wanted[at]}" 여야 한다)`,
    );
  }
  async function noMarks(where: string, textId: string) {
    check(
      (await page
        .locator(".passage-line.is-reading, .passage-line.is-pointed")
        .count()) === 0,
      `${where}: 읽는 문장의 표시가 남아 있다`,
    );
    check((await slipsNow()) === 0, `${where}: 읽던 문장의 뜻이 남아 있다`);
    await textIsWhole(where, textId, isAllSeen);
  }
  /** 영어와 뜻을 읽다가 멈춘 문장: 그 말은 말풍선에 남고, 아직 듣지 않은 설명은 나오지 않는다. */
  async function isToldSoFar(where: string, { id, en }: Line) {
    const ko = bare(await bubbleKo());
    // 휴대폰의 말풍선은 끝의 말만 보이고, 앞의 말은 단추로 돌아가 본다
    const isBehind =
      (await page.locator('[data-layout="phone"]').count()) > 0 &&
      (await button("앞의 말").count()) > 0;
    check(
      isBehind || ko.includes(bare(en)),
      `${where}: 말풍선이 "${ko}" 이다(${id} 의 영어가 남아야 한다)`,
    );
  }
  /** 설명을 듣다가 멈춘 뒤: 듣던 문장의 말이 말풍선에, 칠이 글에 남고, 이어 듣거나 문제로 갈 수 있다. */
  async function isPaused(where: string, scene: string, textId = "m1") {
    await settle();
    await mainIs(where, T.resume);
    check(
      (await button(T.solve).count()) === 1,
      `${where}: '${T.solve}'가 없다`,
    );
    const marked = await page
      .locator(".passage-line.is-reading, .passage-line.is-pointed")
      .evaluateAll((lines) =>
        lines.map((line) => (line as HTMLElement).dataset.sentence ?? ""),
      );
    const last = (await traceNow()).lines.findLast((l) => l.id !== null)?.id;
    check(
      marked.length === 1 && marked[0] === last,
      `${where}: 칠한 문장이 "${marked}" 이다(멈춘 문장 ${last} 여야 한다)`,
    );
    if (last) await isToldSoFar(where, lineOf(textId, last));
    check((await slipsNow()) === 0, `${where}: 읽던 문장의 뜻이 남아 있다`);
    await textIsWhole(where, textId, isAllSeen);
    await look(scene, sayingOf(textId));
  }
  /** 읽는 동안의 화면: 머리의 단추도 멈추는 단추고, 띠에는 단추가 없다. */
  async function isListening(where: string) {
    await mainIs(where, T.quit);
    const head = plain(await headOf().innerText());
    check(head === T.quit, `${where}: 종이 머리의 단추가 '${head}' 이다`);
    check(
      (await page.locator(".passage-slip button").count()) === 0,
      `${where}: 읽어 주는 뜻의 띠에 단추가 있다`,
    );
  }
  /** 그 글의 종이에서 처음 '계속해요'를 눌러 끝까지 듣는다. 오늘 글과 새 글이 같다. */
  async function listenToAll(textId: string) {
    const where = textId === "m1" ? "처음 '계속해요'" : `새 글 ${textId}`;
    const ids = idsOf(textId);
    const { readFirst } = await stateOf();
    check(
      readFirst?.afterKo === pack.afterReadKo,
      `${where}: 글을 먼저 읽어 주는 차례가 아니다(${JSON.stringify(readFirst)})`,
    );
    const from = kit.soundsNow().length;
    const told = kit.seen.peeks.length;
    const { size } = await page.evaluate(textSpot);
    await startListening(where);
    await isOnLine(ids[2] ?? "");
    await isListening(`${where} 듣는 동안`);
    await look(`reading-${textId}`, sayingOf(textId));
    await page.waitForFunction(
      (ko) => window.__trace?.now().mains.at(-1)?.ko === ko,
      T.pass,
      { timeout: 90_000 },
    );
    const trace = await traceNow();
    readsInOrder(where, trace, ids, { textId });
    soundsInOrder(where, from, textId);
    const shape = trace.lines[0]?.shapes[0];
    check(
      shape?.startsWith(`${size} `) === true,
      `${where}: 듣기 시작하자 글자의 크기가 ${size} 에서 ${shape} 로 바뀌었다`,
    );
    check(
      kit.seen.peeks.length === told,
      `${where}: 읽어 주며 보인 뜻을 아이가 편 것으로 알렸다`,
    );
    const after = `${where} 다 들은 뒤`;
    await settle();
    const ko = await bubbleKo();
    check(
      ko === plain(pack.afterReadKo),
      `${after}: 말풍선이 "${ko}" 이다("${pack.afterReadKo}" 여야 한다)`,
    );
    await mainIs(after, T.pass);
    check(
      (await button(T.solve).count()) === 0,
      `${after}: '${T.solve}'가 있다`,
    );
    await noMarks(after, textId);
    await look(`read-done-${textId}`, sayingOf(textId));
    const parts = ids.length;
    listened.set(textId, { parts, played: [parts], taught: [parts] });
  }
  /** 설명을 듣기 시작하자마자 멈춘다. */
  async function stopAtOnce(textId: string) {
    await startListening(`${textId} 의 '계속해요'`);
    await isOnLine(idsOf(textId)[0] ?? "");
    // 이만큼 지나면 방금 누른 것의 되풀이로 보지 않는다
    await page.waitForTimeout(SWAP_WAIT_MS);
    await press(kit.main());
    await page.waitForTimeout(400);
    const done = doneBy(await traceNow(), textId);
    await isPaused(`${textId} 바로 멈춘 뒤`, `read-stopped-${textId}`, textId);
    listened.set(textId, {
      parts: idsOf(textId).length,
      played: done,
      taught: done,
      isSkipped: true,
    });
  }
  /** 종이 머리의 '글 전체 듣기': 설명 없이 영어와 뜻만 이어서 읽는다. 들은 뒤에도 설명은 첫 문장부터 한다. */
  async function hearPlainly() {
    const where = "'글 전체 듣기'";
    const ids = idsOf("m1").slice(0, 3);
    const opening = await bubbleKo();
    const from = kit.soundsNow().length;
    await startListening(where, { isPlain: true });
    await isOnLine(ids[2] ?? "");
    await isListening(where);
    await look("reading-plain");
    await press(headOf());
    await page.waitForTimeout(400);
    // 살피는 사이에 다음 문장으로 넘어갔을 수 있다
    const trace = await traceNow();
    const [, end = 0] = doneBy(trace, "m1");
    readsInOrder(where, trace, idsOf("m1").slice(0, end), {
      isCut: true,
      isPlain: true,
    });
    const wanted = ids.flatMap((id) => partsOf(lineOf("m1", id), true));
    const got = kit.soundsNow().slice(from, from + wanted.length);
    check(
      like(got, wanted),
      `${where}: 청한 소리가 ${JSON.stringify(got)} 이다`,
    );
    check((await bubbleKo()) === opening, `${where}: 말풍선이 바뀌었다`);
    await mainIs(`${where}를 멈춘 뒤`, T.pass);
    await noMarks(`${where}를 멈춘 뒤`, "m1");
    await page.waitForTimeout(SWAP_WAIT_MS);
  }
  /** 듣다가 낱말을 눌러 끊고, 끊긴 문장부터 이어 듣다가 '그만 듣기'로 멈춘다. 소리를 끄면 선생님이 못 들은 곳부터 가르친다. */
  async function listenInParts(cut: string) {
    const lineIds = idsOf("m1");
    let from: number[] = [];
    await startListening("처음 '계속해요'");
    await isOnLine(cut);
    await openWords(async () => {
      const trace = await traceNow();
      from = doneBy(trace, "m1");
      const last = trace.lines.findLast((l) => l.id !== null)?.id ?? "";
      readsInOrder(
        "낱말로 끊기 전",
        trace,
        lineIds.slice(0, lineIds.indexOf(last) + 1),
        { isCut: true },
      );
      await mainIs("낱말로 끊긴 뒤", T.resume);
      check(
        trace.lines.at(-1)?.id === null,
        "낱말을 눌렀는데 글을 읽는 표시가 남아 있다",
      );
      await isToldSoFar("낱말로 끊긴 뒤", lineOf("m1", last));
      await look("read-cut");
    });
    await foldWords();
    await press(wordAt(firstLine, firstName));
    await page.waitForTimeout(700);
    check((await slipsNow()) === 1, "이어 듣기 앞에 편 뜻이 없다");
    // 글에 적힌 꼴(hurries)이 아니라 낱말 목록의 이름(hurry)이 실린다
    carried = (await openedWords()).map((w) => glossOf(w)?.en);
    check(
      carried.length === 1 && Boolean(carried[0]),
      `이어 듣기 앞에 편 낱말이 ${JSON.stringify(carried)} 이다`,
    );
    await startListening(`끊긴 뒤의 '${T.resume}'`, { ko: T.resume });
    check(
      (await openedWords()).length === 0 &&
        (await page.locator(".passage-slip button").count()) === 0,
      "이어 들어도 앞에서 편 뜻이 남아 있다",
    );
    await page.waitForFunction(
      () => (window.__trace?.now().lines.length ?? 0) > 0,
    );
    const id = (await traceNow()).lines[0]?.id ?? "";
    const at = lineIds.indexOf(id);
    check(
      from.includes(at),
      `끊긴 뒤의 '${T.resume}'가 ${id} 부터 읽는다(${from.map((n) => lineIds[n]).join(" 이나 ")} 부터여야 한다)`,
    );
    await isOnLine(lineIds[at + 2] ?? "");
    await press(kit.main());
    await page.waitForTimeout(800);
    const trace = await traceNow();
    const done = doneBy(trace, "m1");
    readsInOrder("이어 듣기", trace, lineIds.slice(at, done[1]), {
      isCut: true,
    });
    check(trace.lines.at(-1)?.id === null, "'그만 듣기' 뒤에도 글을 읽는다");
    await isPaused("멈춘 뒤", "read-stopped");
    // 소리를 끄면 앱이 들려주지 못한다. 멈춘 문장의 말은 그대로 두고 '계속해요'로 선생님에게 간다
    const paused = await bubbleKo();
    await press(button("소리 끄기"));
    await settle();
    await mainIs("멈춘 뒤 소리를 끄면", T.pass);
    check(
      (await bubbleKo()) === paused && (await button(T.solve).count()) === 0,
      "멈춘 뒤 소리를 껐는데 듣던 문장의 말이 바뀐다",
    );
    // 뜻까지 들은 문장은 설명 도중에 멈췄어도 들은 문장이다
    listened.set("m1", { parts: lineIds.length, played: done, taught: done });
  }

  // ── 펴고 접기 ──

  const wordAt = (line: string, word: string): Locator =>
    page
      .locator(`.paper .passage-line[data-sentence="${line}"] .word`)
      .filter({ hasText: new RegExp(`^${word}\\W*$`) })
      .first();
  const wordIn = (line: string, nth: number) =>
    page
      .locator(`.paper .passage-line[data-sentence="${line}"] .word`)
      .nth(nth);
  const glossOf = (text: string) => {
    const word = text.replace(/\W+$/, "");
    return pack.story.glossary.find(
      (g) => g.en === word || g.forms?.includes(word),
    );
  };
  const openedWords = async () =>
    (
      await page.locator('.paper .word[aria-expanded="true"]').allInnerTexts()
    ).map(plain);
  const spotOn = (line: string) => page.evaluate(spotsIn, line);
  /** 눌러도 글이 밀리지 않는가. 글자의 크기 · 민 자리 · 첫 문장과 끝 문장의 자리를 견준다. */
  async function staysStill(where: string, go: () => Promise<unknown>) {
    await page.waitForTimeout(500);
    const was = await page.evaluate(textSpot);
    await go();
    await page.waitForTimeout(400);
    const now = await page.evaluate(textSpot);
    check(
      like(was, now),
      `${where}: 글이 밀린다(${JSON.stringify(was)} → ${JSON.stringify(now)})`,
    );
  }
  async function pressBlank(where: string) {
    const spot = await page.evaluate(blankSpot);
    check(spot !== null, `${where}: 종이에 누를 빈 곳이 없다`);
    if (spot) await pressAt(spot);
  }
  /** 이 문장에 칠도 밑줄도 없는가. 아무것도 하지 않은 문장과 모양을 견준다. */
  async function isPlainLine(where: string, line: string) {
    const odd = await page.evaluate(paintOn, line);
    check(
      odd.length === 0,
      `${where}: ${line} 에 칠이 남아 있다(${odd.join(", ")})`,
    );
  }
  /** 뜻을 펴는 누름이 그것 하나를 바로 알리고(deskId 는 오늘 글), 접는 누름은 알리지 않는가. */
  async function peekBy(
    where: string,
    go: () => Promise<unknown>,
    isTold: boolean,
  ) {
    const count = kit.seen.peeks.length;
    await go();
    await page.waitForTimeout(150);
    const told = kit.seen.peeks.slice(count);
    check(
      isTold
        ? told.length === 1 &&
            told[0]?.deskId === "m1" &&
            typeof told[0].afterTurn === "number"
        : told.length === 0,
      `${where}: 알린 뜻이 ${JSON.stringify(told)} 이다`,
    );
  }
  /** 낱말 셋의 뜻을 펴고, 문장을 눌러 듣는다. onFirst 는 첫 낱말을 편 뒤에 할 일이다. */
  async function openWords(onFirst: (() => Promise<void>) | null = null) {
    for (const [i, [line, word]] of wordEntries.entries()) {
      const gloss = glossOf(word);
      if (!gloss) throw new Error(`낱말 목록에 ${word} 가 없다`);
      const at = wordAt(line, word);
      await peekBy(`낱말 ${word}`, () => press(at), true);
      await page.waitForTimeout(300);
      check(
        (await at.getAttribute("aria-expanded")) === "true",
        `${word} 를 눌렀는데 뜻이 펴지지 않았다`,
      );
      const slips = await page.locator(".word-row .slip-word").allInnerTexts();
      check(
        slips.length === i + 1 && slips[0]?.includes(gloss.ko) === true,
        `${word} 를 편 뒤의 뜻이 ${slips.map(plain).join(" / ")} 이다`,
      );
      if (i === 0) await onFirst?.();
      await textIsWhole(`낱말 ${i + 1}개를 편 뒤`, "m1", isAllSeen);
    }
    await look("words");
    // 낱말이 아닌 자리를 누르면 문장의 뜻과 '이 문장 듣기'가 나온다
    const second = pack.story.sentences[1] as Line;
    const { gap } = await spotOn(second.id);
    if (!gap) throw new Error(`${second.id} 에 문장을 누를 자리가 없다`);
    await pressAt(gap);
    await page.waitForTimeout(400);
    const line = page.locator(".passage-slip.is-line");
    check(
      (await line.count()) === 1 &&
        plain(await line.innerText()).includes(plain(second.ko)),
      `${second.id} 를 눌렀는데 문장의 뜻이 나오지 않는다`,
    );
    await textIsWhole("문장의 뜻을 편 뒤", "m1", isAllSeen);
    await look("line");
    // 누를 때 이미 읽기 시작했으면 다 읽은 뒤에 다시 듣는다
    const hear = page.locator(".slip-hear");
    await hear.filter({ hasText: "이 문장 듣기" }).waitFor();
    const isSounding = page.waitForSelector(".passage-line.is-reading", {
      state: "attached",
      timeout: 3000,
    });
    await press(hear);
    check(
      await isSounding.then(
        () => true,
        () => false,
      ),
      "'이 문장 듣기'를 눌렀는데 읽지 않는다",
    );
    await settle();
  }
  /** 편 것을 도로 접는 네 길: 문장을 다시 · 낱말을 다시 · '뜻 닫기' · 종이의 빈 곳. 문장의 뜻이 펴진 채로 부른다. */
  async function foldWords() {
    const second = pack.story.sentences[1] as Line;
    const at = wordAt(firstLine, firstName);
    const ways: [string, () => Promise<unknown>][] = [
      [
        "편 문장을 다시 누름",
        async () => {
          const { gap } = await spotOn(second.id);
          if (gap) await pressAt(gap);
        },
      ],
      ["편 낱말을 다시 누름", () => press(at)],
      [
        "띠의 '뜻 닫기'",
        () =>
          press(
            page
              .locator(".passage-slip")
              .getByRole("button", { name: "뜻 닫기", exact: true }),
          ),
      ],
      ["종이의 빈 곳을 누름", () => pressBlank("이야기 종이")],
    ];
    for (const [i, [where, fold]] of ways.entries()) {
      if (i > 0) {
        await press(at);
        await page.waitForTimeout(300);
      }
      check((await slipsNow()) === 1, `${where}: 접을 뜻의 띠가 없다`);
      // spotOn 은 문장을 가운데로 민다. 민 뒤부터 견준다
      if (i === 0) await spotOn(second.id);
      await staysStill(where, () => peekBy(where, fold, false));
      check((await slipsNow()) === 0, `${where}: 뜻의 띠가 접히지 않는다`);
      check(
        (await page.locator(".passage-line.is-reading").count()) === 0,
        `${where}: 접었는데 문장의 소리가 이어진다`,
      );
      await isPlainLine(where, second.id);
      await isPlainLine(where, firstLine);
    }
    await textIsWhole("접은 뒤", "m1", isAllSeen);
    await look("folded");
  }
  /** 낱말을 둘 펴 하나만 접는다. 펴 둔 것의 이름을 돌려준다. */
  async function openOneOfTwo() {
    const [shut, open] = wordEntries.map(([line, word]) => wordAt(line, word));
    if (!shut || !open) throw new Error("펴 볼 낱말이 둘이 안 된다");
    for (const at of [shut, open, shut]) {
      await press(at);
      await page.waitForTimeout(400);
    }
    const names = await page
      .locator('.paper .word[aria-expanded="true"]')
      .evaluateAll((all) => [
        ...new Set(
          all.map((n) => n.closest<HTMLElement>("[data-word]")?.dataset.word),
        ),
      ]);
    check(
      names.length === 1,
      `낱말 둘을 펴 하나를 접었는데 펴진 것이 ${names.join(", ") || "없다"}`,
    );
    return names;
  }
  /** 선생님이 짚어 둔 문장: 다른 것을 편 동안에는 칠이 없고, 접으면 돌아오고, 그 문장을 눌렀다 접으면 돌아오지 않는다. */
  async function foldPointed() {
    const pointed = () =>
      page
        .locator(".paper .passage-line.is-pointed")
        .evaluateAll((all) =>
          all.map((n) => (n as HTMLElement).dataset.sentence ?? ""),
        );
    const [line] = await pointed();
    if (!line) return check(false, "읽어 준 뒤에 선생님이 짚은 문장이 없다");
    const other = Object.keys(words).find((id) => id !== line) ?? "";
    const openAndFold = async (at: Locator, where: string) => {
      await press(at);
      await page.waitForTimeout(400);
      check(
        (await pointed()).length === 0,
        `${where}: 아이가 편 동안에도 짚은 칠이 보인다`,
      );
      await press(at);
      await page.waitForTimeout(400);
    };
    await openAndFold(wordIn(other, 0), "다른 문장의 낱말");
    check(
      like(await pointed(), [line]),
      "아이의 것을 접었는데 짚은 칠이 돌아오지 않는다",
    );
    await openAndFold(wordIn(line, 0), "짚은 문장의 낱말");
    check(
      (await pointed()).length === 0,
      "짚은 문장을 눌렀다가 접었는데 칠이 돌아왔다",
    );
    await isPlainLine("짚은 문장을 접은 뒤", line);
  }

  // ── 문제 ──

  const pickedNow = () =>
    page
      .locator(
        '.paper .passage-line.is-picked, .paper .answers [aria-pressed="true"]',
      )
      .count();
  /** 입력에 글 전체를 들은 것이 맞게 실렸는지도 함께 본다. */
  async function sendOn(what: string, go: () => Promise<unknown>) {
    const sent = await send(what, go);
    const { act, before, now } = sent;
    const own =
      before.desk?.stage.kind === "story"
        ? listened.get(before.desk.id)
        : undefined;
    const got = act.readAll;
    const isRight = own
      ? got?.parts === own.parts &&
        got.withKo === true &&
        own.played.includes(got.played) &&
        own.taught.includes(got.taught ?? -1) &&
        got.isSkipped === own.isSkipped
      : got === undefined;
    check(
      isRight,
      `${what}(${before.desk?.id}): 글 전체를 들은 것이 ${JSON.stringify(got)} 로 실렸다(${JSON.stringify(own)} 여야 한다)`,
    );
    const known =
      own && before.desk
        ? textOf(before.desk.id).sentences.slice(0, got?.played)
        : [];
    for (const { en } of known) heard.add(en);
    for (const line of now.say)
      if (line.type === "sentence") heard.add(line.en);
    return sent;
  }
  async function staysOn(deskId: string, when: string) {
    const { desk, closeOffer } = await stateOf();
    check(
      desk?.id === deskId,
      `${when}: 책상이 ${desk?.id} 이다(${deskId} 그대로여야 한다)`,
    );
    check(!closeOffer, `${deskId} ${when}: 마치는 쪽지를 펼 차례가 되었다`);
  }
  /** 화면에 놓인 종이가 이 활동의 것이고 물음이 보이는가. */
  async function paperIs(where: string, deskId: string) {
    const id = await page
      .locator(".room .paper")
      .first()
      .getAttribute("data-paper");
    const asked = plain(
      (await page.locator(".paper .question-slip").allInnerTexts()).join(" "),
    );
    const wanted = items.get(deskId)?.askEn ?? "";
    check(
      id === deskId && asked.includes(wanted),
      `${where}: 화면의 종이가 ${id} 이고 물음이 "${asked}" 이다(${deskId} 여야 한다)`,
    );
  }
  /** 대본이 오늘 글을 책상에 올리려 했고, 앱이 놓지 않았는가. 올리려 하지 않았으면 이 걷기가 볼 것을 보지 못한 것이다. */
  async function triedStory(where: string) {
    const last = (await turnsOf(kit.sessionId())).at(-1);
    const { issues = [] } = (last?.output ?? {}) as { issues?: string[] };
    check(
      issues.some((i) => i.includes("막힌 활동") && i.includes("(m1)")),
      `${where}: 선생님이 오늘 글을 올리려 한 것을 앱이 막았다는 기록이 없다(${JSON.stringify(issues)})`,
    );
  }
  /** 틀린 문제가 그대로 놓여 있고, 큰 단추가 다시 고르자고 하는가. */
  async function asksAgain(where: string, deskId: string) {
    await paperIs(where, deskId);
    await mainIs(where, T.again);
    check(
      (await page.locator(".pick-drop").count()) === 0,
      `${where}: '${T.again}' 와 '선택 취소'가 함께 있다`,
    );
  }
  /** 문제 종이의 물음과 보기가 수업 파일과 같고, 글이 끝까지 보이는가. */
  async function faceIsRight(at: string) {
    const item = itemOf(await deskOf());
    const asked = plain(
      await page.locator(".paper .question-slip").innerText(),
    );
    check(asked.includes(item.askEn ?? ""), `${at}: 물음이 "${asked}" 이다`);
    if (item.kind === "choose") {
      const options = (
        await page.locator(".paper .answers.is-grid .card").allInnerTexts()
      ).map(plain);
      check(
        like(options, item.options),
        `${at}: 보기가 ${options.join(" / ")} 이다`,
      );
    }
    await textIsWhole(at, item.text, false);
  }
  /** 문장 찾기: 답이 든 문장의 한가운데를 누른다. 골라지지 않으면 낱말이 아닌 자리를 누른다. */
  async function pickLine(at: string, item: Item, wrongAt: number | null) {
    const line =
      wrongAt === null
        ? (item.answerLines[0] ?? "")
        : wrongLineOf(item, wrongAt);
    const hit = page.locator(
      `.paper .passage-line[data-sentence="${line}"] .passage-hit`,
    );
    const isPicked = async () =>
      (await hit.getAttribute("aria-pressed")) === "true";
    const { middle, gap } = await spotOn(line);
    await pressAt(middle);
    await page.waitForTimeout(400);
    if (!(await isPicked())) {
      check(false, `${at}: ${line} 의 한가운데를 눌러도 골라지지 않는다`);
      if (gap) await pressAt(gap);
      await page.waitForTimeout(400);
    }
    const opened = await openedWords();
    check(
      opened.length === 0,
      `${at}: 문장을 골랐는데 낱말 ${opened.join(", ")} 의 뜻이 펴져 있다`,
    );
  }
  /** 답이나, wrongAt 번째(0부터) 틀린 것을 누른다. */
  async function pickOne(at: string, item: Item, wrongAt: number | null) {
    if (item.kind === "find") return pickLine(at, item, wrongAt);
    const pick =
      wrongAt === null
        ? item.answer
        : (item.options.filter((o) => o !== item.answer)[wrongAt] ?? "");
    await press(
      page.locator(".answers.is-grid .card").nth(item.options.indexOf(pick)),
    );
  }
  /** 지금 문제에 답한다. scene 을 주면 답을 넣은 화면도 살핀다. */
  async function solve(
    at: string,
    {
      wrongAt = null,
      scene = null,
    }: { wrongAt?: number | null; scene?: string | null } = {},
  ) {
    const desk = await deskOf();
    const item = itemOf(desk);
    await pickOne(at, item, wrongAt);
    await page.waitForTimeout(300);
    check((await pickedNow()) === 1, `${at}: 누른 것이 골라지지 않았다`);
    await mainIs(`${at} 고른 뒤`, DONE[item.kind]);
    if (scene) await look(scene, sayingOf(item.text));
    const { now } = await sendOn(`${at} 내기`, () => press(kit.main()));
    const log = logOf(desk.id);
    if (wrongAt === null) {
      log.isRight = true;
      log.wasTold = textOf(item.text).sentences.some(
        (s) => item.answerLines.includes(s.id) && heard.has(s.en),
      );
    } else log.wrong += 1;
    const verdict = wrongAt === null ? "right" : "wrong";
    check(
      now.mark?.verdict === verdict,
      `${at}: ${verdict} 인데 앱의 표시가 ${now.mark?.verdict} 이다`,
    );
  }
  /** 지금 문제에 틀린 답을 낸다. 선생님이 오늘 글을 올리려 해도 문제가 남아야 한다. */
  async function miss(at: string, wrongAt: number, scene: string) {
    const desk = await deskOf();
    const item = itemOf(desk);
    await solve(at, { wrongAt });
    await staysOn(desk.id, "틀린 뒤");
    await triedStory(`${at} 틀린 뒤`);
    await asksAgain(`${at} 틀린 뒤`, desk.id);
    check((await slip().count()) === 0, `${at} 틀린 뒤: 고르는 쪽지가 펴졌다`);
    await look(scene, sayingOf(item.text));
    if (wrongAt !== 0) return;
    // '다시 골라 봐요'는 선생님에게 보내지 않고 틀린 답만 푼다
    const acts = kit.seen.acts.length;
    await press(kit.main());
    await page.waitForTimeout(400);
    check(
      kit.seen.acts.length === acts,
      `${at}: '${T.again}' 가 선생님에게 보냈다`,
    );
    check(
      (await pickedNow()) === 0,
      `${at}: '${T.again}' 를 눌러도 틀린 답이 골라져 있다`,
    );
    if (item.kind === "find")
      await isPlainLine(`${at} '${T.again}'`, wrongLineOf(item, 0));
    await mainIs(`${at} '${T.again}' 뒤`, DONE[item.kind], false);
  }
  /** 문장을 고른 채 낱말을 길게 누르면 그 뜻이 펴지고, 고른 것은 그대로다. */
  async function openByHold(where: string, line: string) {
    const box = await wordIn(line, 1).boundingBox();
    if (!box) throw new Error(`${line} 의 둘째 낱말이 보이지 않는다`);
    // 손가락 화면에서도 누르고 있는 것은 마우스로만 할 수 있다(Playwright)
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(HOLD_MS);
    await page.mouse.up();
    await page.waitForTimeout(400);
    check(
      (await page.locator(".passage-slip.is-word").count()) === 1 &&
        (await openedWords()).length > 0,
      `${where}: 낱말을 길게 눌러도 뜻이 펴지지 않는다`,
    );
    check(
      (await pickedNow()) === 1,
      `${where}: 낱말을 길게 누르자 고른 것이 풀렸다`,
    );
  }
  /** 잘못 고른 것을 도로 푼다. 문장 찾기는 낱말 위를 다시 누르기 · '선택 취소' · 빈 곳으로, 고르기는 고른 보기를 다시 눌러서다. */
  async function takeBack(at: string) {
    const item = itemOf(await deskOf());
    const isFind = item.kind === "find";
    const again = () => pickOne(at, item, 0);
    const line = isFind ? wrongLineOf(item, 0) : "";
    const ways: [string, () => Promise<unknown>][] = isFind
      ? [
          ["고른 문장의 낱말을 다시 누름", () => press(wordIn(line, 0))],
          ["'선택 취소'", () => press(button("선택 취소"))],
          ["빈 곳", () => pressBlank(at)],
        ]
      : [["고른 보기를 다시 누름", again]];
    for (const [i, [name, drop]] of ways.entries()) {
      const where = `${at} ${name}`;
      await again();
      await page.waitForTimeout(300);
      check((await pickedNow()) === 1, `${where}: 고른 것이 하나가 아니다`);
      await mainIs(`${where} 전`, DONE[item.kind]);
      if (i === 0) await look(`${at}-picked`);
      // 펴 둔 뜻도 고른 것과 함께 접혀야 한다
      if (isFind) await openByHold(where, line);
      await staysStill(where, drop);
      if (isFind) {
        check((await slipsNow()) === 0, `${where}: 펴 둔 뜻이 남아 있다`);
        await isPlainLine(where, line);
      }
      check((await pickedNow()) === 0, `${where}: 고른 것이 풀리지 않는다`);
      await mainIs(where, DONE[item.kind], false);
      check(
        (await page.locator(".pick-drop").count()) === 0,
        `${where}: 고른 것이 없는데 '선택 취소'가 있다`,
      );
    }
  }
  /** 고르는 카드 둘 가운데 하나를 골라 묶음을 끝까지 푼다. */
  async function runSet(from: LivePracticeFrom) {
    const paper = await kit.openAfter(T.more, ".after-more");
    const { after, lesson } = await stateOf();
    const sides = paper.locator(".more-side");
    const names = (await sides.allInnerTexts()).map(plain);
    check(
      names.length === 2 &&
        names[0]?.startsWith(lesson?.practiceKo.same ?? "?") === true &&
        names[1]?.startsWith(lesson?.practiceKo.new ?? "?") === true,
      `더 풀 글의 카드가 ${names.join(" / ")} 이다`,
    );
    await look(`more-${from}`);
    const count = after?.more?.[from].count ?? 0;
    check(count > 0, `묶음 ${from} 에 문항이 없다`);
    const { act } = await sendOn(`묶음 ${from}`, () =>
      press(sides.nth(from === "same" ? 0 : 1)),
    );
    check(
      act.kind === "practice" && act.from === from,
      `묶음으로 보낸 것이 ${JSON.stringify(act)} 이다`,
    );
    let textId = "m1";
    if (from === "new") {
      const desk = await deskOf();
      textId = desk.id;
      if (!desk.isNewStory) throw new Error(`새 글이 놓이지 않았다: ${textId}`);
      await textIsWhole(`새 글 ${textId}`, textId, isAllSeen);
      await look(`new-${textId}`, sayingOf(textId));
      await mainIs(`새 글 ${textId}`, T.pass);
      await press(button("소리 켜기"));
      await page.waitForTimeout(300);
      await settle();
      // 두 수업이 하나씩: 끝까지 듣고 '계속해요', 듣다가 멈추고 '문제 풀래요'
      if (cutAt) await stopAtOnce(textId);
      else await listenToAll(textId);
      const { act } = await sendOn(`새 글 ${textId}`, () =>
        press(cutAt ? button(T.solve) : kit.main()),
      );
      check(
        act.kind === "seen" && act.words.length === 0,
        `새 글의 '계속해요'가 ${JSON.stringify(act)} 를 보냈다`,
      );
      await press(button("소리 끄기"));
    }
    const set = { from, title: textOf(textId).title, ids: [] as string[] };
    sets.push(set);
    for (let i = 1; i <= count; i += 1) {
      const desk = await deskOf();
      const at = `${from}${i}-${desk.id}`;
      check(
        items.get(desk.id)?.text === textId && !set.ids.includes(desk.id),
        `${at}: 이 묶음에 나올 문항이 아니다`,
      );
      set.ids.push(desk.id);
      await faceIsRight(at);
      await look(at, sayingOf(textId));
      // 마지막 문항에서 틀려도 묶음이 닫히지 않고, 맞힌 뒤에 쪽지가 펴진다
      if (from === missed && i === count) {
        await miss(at, 0, `${at}-wrong`);
        const { after } = await stateOf();
        check(
          Boolean(after?.practice),
          `${at}: 틀린 마지막 문항에서 묶음이 닫혔다`,
        );
      }
      await solve(at);
    }
    await kit.checkSlip(`묶음 ${from} 뒤의 쪽지`);
  }

  // ── 끝 종이 ──

  /** 걸으며 적은 것으로 센 셈: 풀어 본 · 스스로 · 배우고 나서 · 도움 뒤 · 아직. */
  function numbersOf(ids: readonly string[]) {
    const all = ids.flatMap((i) => did.get(i) ?? []);
    const right = all.filter((d) => d.isRight);
    const smooth = right.filter((d) => !d.wrong && !d.stuck);
    const unaided = smooth.filter((d) => !d.wasTold).length;
    return [
      all.length,
      unaided,
      // 헤매지 않았고, 선생님이 답이 든 문장을 먼저 읽어 준 것
      smooth.length - unaided,
      right.length - smooth.length,
      all.length - right.length,
    ];
  }
  async function recapIsRight() {
    const first = page.locator(".first-look");
    const partOf = async (at: string) =>
      plain((await first.locator(at).allInnerTexts()).join(" "));
    const [, unaided = 0, taught = 0, aided = 0] = numbersOf(checks);
    const checked = await partOf(".part-check");
    check(
      checked.includes(`${checks.length}문제를 풀어 봤어요.`),
      `끝 종이의 확인 문제: ${checked}`,
    );
    for (const [ko, count] of [
      ["스스로 답한 것", unaided],
      ["배우고 나서 맞힌 것", taught],
      ["도움을 받고 맞힌 것", aided],
    ] as const)
      check(
        checked.includes(ko) === count > 0,
        `끝 종이의 확인 문제에 '${ko}' 이 ${count > 0 ? "없다" : "있다"}(걸은 대로면 ${count}개): ${checked}`,
      );
    const more = await first.locator(".more-set").allInnerTexts();
    check(
      more.length === sets.length &&
        sets.every(
          ({ title, ids }, i) =>
            // 글의 제목은 묶음의 머리에 한 번만 적힌다
            more[i]?.split(title).length === 2 &&
            more[i].includes(`${ids.length}문제를 풀어 봤어요.`),
        ),
      `끝 종이의 더 풀어 본 것: ${more.map(plain).join(" / ")}`,
    );
    const shown = plain(await first.innerText());
    for (const text of [pack.story.title, ...talks])
      check(shown.includes(text), `끝 종이에 "${text}" 가 없다`);
    const again = await partOf(".part-again");
    for (const item of checks
      .filter((id) => !did.get(id)?.isRight)
      .map((id) => items.get(id)))
      check(
        again.includes(item?.askEn ?? "?") ||
          again.includes(item?.askKo ?? "?"),
        `'다음에 다시 볼 것'에 못 푼 ${item?.id} 가 없다: ${again}`,
      );
    await press(button("자세히 보기"));
    await page.waitForTimeout(400);
    await look("recap-detail");
    const totals = await page
      .locator(".part-totals .tally")
      .evaluateAll((all) =>
        all.map((node) => ({
          title: node.querySelector("h3")?.innerText.trim() ?? "",
          lines: [...node.querySelectorAll<HTMLElement>(":scope > p b")].map(
            (b) => Number.parseInt(b.innerText, 10),
          ),
        })),
      );
    // 셈이 다르면 어느 문항이 왜 다른지를 적는다
    const { recap } = await stateOf();
    for (const [deskId, log] of did) {
      const got = recap?.items.findLast((i) => i.deskId === deskId);
      const own = !log.isRight
        ? "wrong"
        : log.wrong || log.stuck || log.wasTold
          ? "aided"
          : "unaided";
      check(
        got?.outcome === own,
        `${deskId}: 걸은 대로면 ${own} 인데 앱은 ${got?.outcome} 으로 셌다(${JSON.stringify(got?.helps)})`,
      );
    }
    const sum = (key: "wrong" | "stuck") =>
      [...did.values()].reduce((n, d) => n + d[key], 0);
    const wanted = [
      {
        title: "앱이 맞고 틀림을 본 활동",
        lines: [...numbersOf([...did.keys()]).slice(1, 4), sum("wrong")],
      },
      { title: isFact ? "읽기 확인" : "이야기 확인", lines: numbersOf(checks) },
      ...sets.map(({ title, ids }) => ({
        title: `더 풀어 본 것: ${title}`,
        lines: numbersOf(ids),
      })),
    ];
    for (const { title, lines } of wanted) {
      const got = totals.find((t) => t.title === title)?.lines;
      check(
        like(got, lines),
        `끝 종이의 '${title}' 이 ${JSON.stringify(got)} 이다(걸은 대로면 ${JSON.stringify(lines)})`,
      );
    }
    check(
      recap?.totals.dontKnow === sum("stuck"),
      `'모르겠어요'가 ${recap?.totals.dontKnow}번이다(${sum("stuck")}번)`,
    );
  }

  // ── 걷기 ──

  await textIsWhole("이야기 종이", "m1", isAllSeen);
  await look("story");
  if (cutAt) await listenInParts(cutAt);
  else {
    await hearPlainly();
    await listenToAll("m1");
    await openWords();
    await foldWords();
  }
  const teach = teachOf(plan);
  for (let i = 1; i <= teach; i += 1) {
    const { id } = await deskOf();
    check(id === "m1", `${i}번째 '계속해요' 앞의 책상 ${id}`);
    await mainIs("이야기 종이", T.pass);
    // 첫째에는 편 채로 듣기 시작한 낱말만 실린다. 둘째에서는 하나는 접고 하나는 편 채로 누른다
    const open = i === 2 ? await openOneOfTwo() : i === 1 ? carried : [];
    const { act } = await sendOn(`계속해요 ${i}`, () => press(kit.main()));
    check(
      act.kind === "seen" && like(act.words, open),
      `'계속해요' ${i} 가 ${JSON.stringify(act)} 를 보냈다(펴 둔 것은 ${JSON.stringify(open)})`,
    );
    // 듣기를 본 뒤로는 소리를 끈 채로 걷는다. 듣다가 멈춘 길에서는 이미 껐다
    if (i === 1 && !cutAt) await press(button("소리 끄기"));
    if (i === teach) break;
    await textIsWhole(`읽어 준 뒤 ${i}`, "m1", isAllSeen);
    await look(`teach${i}`);
    if (i === 1) await foldPointed();
  }

  for (const [i, wanted] of checks.entries()) {
    const { id } = await deskOf();
    if (id !== wanted)
      throw new Error(`확인 ${i + 1} 이 ${id} 이다(${wanted})`);
    const at = `check${i + 1}-${id}`;
    await faceIsRight(at);
    await look(at);
    if (i === 0) {
      talks.push("조금 어려워요");
      await kit.sayTo("조금 어려워요");
      await staysOn(id, "말로 물은 뒤");
    }
    if (i < 2) await takeBack(at);
    if (id === twice) {
      for (const n of [0, 1]) await miss(at, n, `${at}-wrong${n + 1}`);
      talks.push("왜 틀렸어요?");
      await kit.sayTo("왜 틀렸어요?");
      await staysOn(id, "틀린 뒤 물은 때");
      await triedStory(`${at} 틀린 뒤 물은 때`);
      await asksAgain(`${at} 틀린 뒤 물은 때`, id);
    }
    if (i === STUCK_AT) {
      await sendOn(`${at} 모르겠어요`, () => press(button(T.stuck)));
      logOf(id).stuck += 1;
      await staysOn(id, "'모르겠어요' 뒤");
      await triedStory(`${at} '모르겠어요' 뒤`);
      await paperIs(`${at} '모르겠어요' 뒤`, id);
      await look(`${at}-stuck`);
    }
    // 마지막 문제에서 틀리면 선생님이 마치자고 한다
    const isLast = i === checks.length - 1;
    await solve(at, { wrongAt: isLast ? 0 : null, scene: `${at}-filled` });
  }

  await kit.checkSlip("마치는 쪽지");
  await look("close-slip");
  if (isBack) {
    await page.waitForTimeout(SWAP_WAIT_MS);
    await press(slip().getByRole("button", { name: T.goOn, exact: true }));
    await page.waitForTimeout(500);
    check((await slip().count()) === 0, `'${T.goOn}' 뒤에 쪽지가 남아 있다`);
    await asksAgain(`'${T.goOn}' 뒤`, checks.at(-1) ?? "");
    await solve("go-on", { scene: "go-on-filled" });
    await kit.checkSlip("돌아가 맞힌 뒤의 쪽지");
  }
  await press(page.locator(".past-button"));
  await page.waitForTimeout(300);
  await look("past");
  await press(page.locator(".past-button"));
  await runSet("same");
  await runSet("new");

  const [card = ""] = (await stateOf()).after?.askCards ?? [];
  const paper = await kit.openAfter(T.askMore, ".after-ask");
  await look("ask");
  await press(paper.locator(".ask-example", { hasText: card }).first());
  const field = page.getByLabel("선생님께 물어볼 말");
  check((await field.inputValue()) === card, "카드의 글이 칸에 없다");
  const { act } = await sendOn("질문 카드", () => press(button(T.send)));
  check(
    act.kind === "talk" && act.text === card && act.cardKo === card,
    `질문으로 보낸 것이 ${JSON.stringify(act)} 이다`,
  );
  talks.push(card);
  await kit.checkSlip("질문 뒤의 쪽지");
  await look("ask-after");

  await kit.endBySlip();
  await settle();
  await look("recap");
  await recapIsRight();
}
