// AI 읽기 수업의 화면 시험이 함께 쓰는 것: 수업과 단계 자료 넣기, 가짜 선생님 걸기, 소리 켜기, 화면을 다루는 손.
// 선생님의 응답은 가짜 AI 서버가 tests/fixtures/tutor/engine/walk-teacher.ts 의 대본으로 만든다. 소리는 나지 않고, 무엇을 어떤 차례로 청했는지만 모은다.
import { readFileSync } from "node:fs";
import type { Locator, Page } from "@playwright/test";
import { and, asc, eq, inArray } from "drizzle-orm";
import { LEVEL_MAX } from "../../src/core/seed/structure";
import type {
  LiveAct,
  LivePeek,
  LiveView,
  TutorOpen,
  TutorTurnBody,
} from "../../src/core/tutor/reading/contract";
import type { PackJson } from "../../src/core/tutor/reading/material";
import { fullOf } from "../../src/core/tutor/reading/wire";
import {
  lessons,
  levelSpecs,
  unitSpecs,
  vocab,
} from "../../src/db/schema/content";
import { tutorTurns } from "../../src/db/schema/learning";
import type { FakeRule } from "../fixtures/ai/fake-anthropic";
import type { WalkTeacherArgs } from "../fixtures/tutor/engine/walk-teacher";
import { e2eDb, withHouseholdSetting } from "./db";
import { fakeAiRequests } from "./fake-ai";
import { expect } from "./fixtures";
import { insertHousehold } from "./household";
import { PHOTOS_DIR, PHOTOS_ENV } from "./photos";
import { installTts } from "./tts";
import { inspect, inspectSix } from "./tutor-look";

export const STORY_FILE = "seed/tutor/reading/6/5-1.json";
export const FACT_FILE = "seed/tutor/reading/6/5-2.json";
/** 4단계 · 우리말로 묻는 시험용 수업(AC-R15). */
export const KO_FILE = "tests/fixtures/tutor/reading/4/1-1.json";
const readJson = (file: string) => JSON.parse(readFileSync(file, "utf8"));
export const packOf = (file: string) => readJson(file) as PackJson;

/** 걷는 창. TUTOR_VIEW=1290x713 처럼 주면 모든 시험이 그 크기로 걷는다(다른 크기를 손으로 볼 때). */
export function viewOf(width: number, height: number) {
  const [w = width, h = height] = (process.env.TUTOR_VIEW ?? "")
    .split("x")
    .filter(Boolean)
    .map(Number);
  return { width: w, height: h };
}

/** 단추가 바뀐 직후의 누름을 화면이 받지 않는 시간보다 길게(close-slip.tsx 의 SWAP_GUARD_MS). */
export const SWAP_WAIT_MS = 500;
/** 가짜 소리 하나의 길이(ms). 말풍선의 줄은 0.7초마다 하나씩 나오므로, 토막이 적은 문장(s7)에서도 마지막 줄이 나올 틈이 남게 한다. */
export const SOUND_MS = 160;
/** 선생님에게 보낸 글에서 아이가 한 일이 시작되는 표시. 다른 쓰임의 AI 호출에는 없다. */
const DID = "[앱] 방금 아이가 한 것";

export const T = {
  pass: "계속해요",
  resume: "이어서 들을래요",
  solve: "문제 풀래요",
  quit: "그만 듣기",
  again: "다시 골라 봐요",
  stuck: "모르겠어요",
  ask: "질문하기",
  send: "보내기",
  more: "문제 더 풀래요",
  askMore: "선생님께 질문할래요",
  end: "여기서 끝낼래요",
  goOn: "하던 것 이어서 할래요",
  retry: "다시 물어보기",
  skip: "그냥 이어서 하기",
} as const;
/** 문제의 종류마다의 내는 단추. */
export const DONE = {
  find: "이 문장이에요",
  choose: "이걸로 할래요",
} as const;

export const plain = (text: string) => text.replace(/\s+/g, " ").trim();
/** 말풍선의 글을 견줄 꼴. 줄바꿈과 빈칸을 뺀다. */
export const bare = (text: string) => text.replace(/\s+/g, "");
export const like = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

// ── DB ──

type SpecFile<K extends string> = Record<
  K,
  {
    area: string;
    level: number;
    unit: number;
    cefr: string;
    band: string;
    canDo: string;
    learningElement: unknown;
    topic: string;
    words: string[];
    revision: number;
    correction: number;
  }[]
>;
type VocabFile = {
  vocab: {
    word: string;
    meaningKo: string;
    pos: string[];
    level: number;
    forms: unknown;
  }[];
};
const CHUNK = 500;
/** 그 단계의 읽기 자료(단계 · 단원 규격, 낱말)를 시드의 것으로 바꾼다. 시험용 시드의 것은 지어낸 낱말이다. 되돌리는 함수를 준다. */
export async function putReadingLevel(
  level: number,
): Promise<() => Promise<void>> {
  const db = e2eDb();
  const atLevel = and(
    eq(levelSpecs.area, "reading"),
    eq(levelSpecs.level, level),
  );
  const atUnits = and(
    eq(unitSpecs.area, "reading"),
    eq(unitSpecs.level, level),
  );
  const oldLevels = await db.select().from(levelSpecs).where(atLevel);
  const oldUnits = await db.select().from(unitSpecs).where(atUnits);
  const own = <T extends { area: string; level: number }>(rows: T[]) =>
    rows.filter((r) => r.area === "reading" && r.level === level);
  const levels = own(
    (readJson("seed/level-specs.json") as SpecFile<"levelSpecs">).levelSpecs,
  );
  const units = own(
    (readJson("seed/unit-specs.json") as SpecFile<"unitSpecs">).unitSpecs,
  );
  await db.delete(levelSpecs).where(atLevel);
  await db.delete(unitSpecs).where(atUnits);
  await db.insert(levelSpecs).values(
    levels.map((spec) => ({
      area: "reading" as const,
      level,
      cefr: spec.cefr,
      band: spec.band,
      canDo: spec.canDo,
      spec,
      revision: spec.revision,
      correction: spec.correction,
    })),
  );
  await db.insert(unitSpecs).values(
    units.map((s) => ({
      area: "reading" as const,
      level,
      unit: s.unit,
      learningPoints: [s.learningElement],
      topic: s.topic,
      targetVocab: s.words,
      revision: s.revision,
      correction: s.correction,
    })),
  );
  const words = (readJson("seed/vocab.json") as VocabFile).vocab.map((v) => ({
    word: v.word,
    meaning: v.meaningKo,
    partsOfSpeech: v.pos,
    bandLevel: v.level,
    forms: v.forms,
  }));
  const added: string[] = [];
  for (let i = 0; i < words.length; i += CHUNK) {
    const rows = await db
      .insert(vocab)
      .values(words.slice(i, i + CHUNK))
      .onConflictDoNothing()
      .returning({ id: vocab.id });
    added.push(...rows.map((r) => r.id));
  }
  return async () => {
    for (let i = 0; i < added.length; i += CHUNK)
      await e2eDb()
        .delete(vocab)
        .where(inArray(vocab.id, added.slice(i, i + CHUNK)));
    await e2eDb().delete(levelSpecs).where(atLevel);
    await e2eDb().delete(unitSpecs).where(atUnits);
    if (oldLevels.length > 0)
      await e2eDb().insert(levelSpecs).values(oldLevels);
    if (oldUnits.length > 0) await e2eDb().insert(unitSpecs).values(oldUnits);
  };
}

/** 수업 파일들을 목록에 놓는다. 앞에서부터 차례대로 단원의 첫째 · 둘째 수업이다. */
export async function insertTutorFiles(
  files: readonly string[],
): Promise<void> {
  await e2eDb()
    .insert(lessons)
    .values(
      files.map((file, i) => {
        const content = packOf(file);
        return {
          area: "reading" as const,
          level: content.level,
          unit: content.unit,
          kind: "tutor" as const,
          lessonNo: i + 1,
          listTitle: content.titleKo,
          content,
          newWords: [],
          unitWords: [],
          generation: {},
          revision: content.revision,
          correction: content.correction,
        };
      }),
    );
}
/** 스위치를 켜고 읽기를 그 수업들의 단계로 둔 집에서 go 를 한다. */
export async function withTutorHome(
  {
    files,
    checkBase = 3,
  }: {
    files: readonly [string, ...string[]];
    /** 읽기 확인의 기준 수(부모가 정하는 값). */
    checkBase?: 3 | 5 | 7;
  },
  go: (home: { profileId: string; pin: string }) => Promise<void>,
): Promise<void> {
  const run = async () => {
    await insertTutorFiles(files);
    const { level } = packOf(files[0]);
    await go(await insertHousehold({ startLevels: { reading: level } }));
  };
  await withHouseholdSetting("lesson.tutor_mode", "on", () =>
    withHouseholdSetting("lesson.check_items.reading", checkBase, () =>
      // 시험용 시드는 1단계까지라, 그 뒤 단계에서 시작하는 집을 넣지 못한다
      withHouseholdSetting("seed.complete_through_level", LEVEL_MAX, run),
    ),
  );
}
export const dropTutorLessons = () =>
  e2eDb().delete(lessons).where(eq(lessons.kind, "tutor"));
export const turnsOf = (sessionId: string) =>
  e2eDb()
    .select()
    .from(tutorTurns)
    .where(eq(tutorTurns.sessionId, sessionId))
    .orderBy(asc(tutorTurns.turnNo));

// ── 가짜 선생님 ──

/** 그 수업의 가짜 선생님. pace 로 나눠 흘리는 수와 늦춤을 정한다. */
export const teacherRule = (
  args: WalkTeacherArgs,
  pace: { chunks?: number; delayMs?: number; firstDelayMs?: number } = {},
): FakeRule => ({
  when: { bodyIncludes: DID },
  reply: { kind: "answer", by: "tutor", args, ...pace },
});
/** 선생님을 부른 요청들. */
export const teacherCalls = async () =>
  (await fakeAiRequests()).filter((r) => JSON.stringify(r.body).includes(DID));

// ── 화면 ──

/**
 * 이 서버에는 합성 열쇠가 없어 늘 '소리를 낼 수 없음'이라고 답한다. 그 칸만 참으로 바꿔 소리를 켠다.
 * 줄이 오는 대로 넘기므로 흘려보냄은 그대로다. page.route 는 답을 다 받은 뒤에 넘겨 쓸 수 없다.
 */
function turnSoundOn(): void {
  const real = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const res = await real(input, init);
    const url = typeof input === "string" ? input : String(input);
    if (!url.includes("/api/tutor/") || res.status !== 200 || !res.body)
      return res;
    const [decoder, encoder] = [new TextDecoder(), new TextEncoder()];
    let rest = "";
    const swap = (text: string) =>
      encoder.encode(text.replaceAll('"isReady":false', '"isReady":true'));
    const body = res.body.pipeThrough(
      new TransformStream<Uint8Array, Uint8Array>({
        transform(chunk, out) {
          rest += decoder.decode(chunk, { stream: true });
          const end = rest.lastIndexOf("\n") + 1;
          if (end > 0) out.enqueue(swap(rest.slice(0, end)));
          rest = rest.slice(end);
        },
        flush(out) {
          if (rest) out.enqueue(swap(rest));
        },
      }),
    );
    return new Response(body, { status: res.status, headers: res.headers });
  };
}
/** 기기 음성을 부른 수를 센다(AC-R7). */
function countDeviceVoice(): void {
  const counted = window as unknown as { __deviceVoice: number };
  counted.__deviceVoice = 0;
  const synth = window.speechSynthesis;
  const speak = synth.speak.bind(synth);
  synth.speak = (utterance) => {
    counted.__deviceVoice += 1;
    speak(utterance);
  };
}

export type TutorKit = Awaited<ReturnType<typeof openKit>>;
/** 쪽 하나를 다루는 손. 쪽을 열기 전에 부른다. name 은 그림의 이름에 붙는다. */
export async function openKit(
  page: Page,
  {
    pack,
    name,
    isTouch,
    canHear = true,
  }: { pack: PackJson; name: string; isTouch: boolean; canHear?: boolean },
) {
  const isFact = pack.genreKo === "비문학";
  /** 이야기인 새 글의 제목. 그 제목이 함께 적힌 글은 이야기라고 불러도 된다. */
  const storyTitles = pack.newStories
    .filter((n) => n.genreKo === "이야기")
    .map((n) => n.story.title);
  const seen = {
    acts: [] as LiveAct[],
    peeks: [] as LivePeek[],
    /** 청한 소리의 글을 차례대로. */
    sounds: [] as string[],
    errors: [] as string[],
  };
  const check = (isRight: boolean, text: string) => {
    if (!isRight) expect.soft(isRight, text).toBe(true);
  };
  await page.addInitScript(countDeviceVoice);
  if (canHear) await page.addInitScript(turnSoundOn);
  const spoken = await installTts(page, { audio: { durationMs: SOUND_MS } });
  // 소리의 앞을 다듬는 자리는 OfflineAudioContext 로 푼다. 소리가 아닌 가짜 바이트를 진짜로 풀면 웹킷이 수천 번에 한 번 쪽째로 죽으므로(2026-12-29 잰 것, 실제 MP3 는 4,000번에 0번) 풀지 못한 것으로 답한다
  await page.addInitScript(() => {
    window.OfflineAudioContext = class {
      decodeAudioData = () => Promise.reject(new DOMException("가짜 소리"));
    } as unknown as typeof OfflineAudioContext;
  });
  page.on("pageerror", (e) => {
    // 앱의 오류가 아닌 알림 둘: 창 크기를 바꾸는 순간 다음 그림으로 미룬다는 것과, 쪽을 떠나며 끊긴 요청을 웹킷이 알리는 것
    if (
      !/^(?:Error: )?(?:ResizeObserver loop|Fetch API cannot load \S+ .*due to access control checks)/.test(
        String(e),
      )
    )
      seen.errors.push(String(e));
  });
  page.on("request", (req) => {
    if (req.method() !== "POST") return;
    const { pathname } = new URL(req.url());
    if (pathname.endsWith("/turn")) {
      const body = req.postDataJSON() as TutorTurnBody;
      if (body.kind === "act") seen.acts.push(body.act);
    }
    if (pathname.endsWith("/peek"))
      seen.peeks.push(...(req.postDataJSON() as { peeks: LivePeek[] }).peeks);
  });

  const sessionId = () => page.url().split("/session/")[1]?.split("?")[0] ?? "";
  /** 서버가 아는 지금 화면. 수업을 닫지 않는 읽기다. */
  const stateOf = async (): Promise<LiveView> => {
    const { fixed, view } = (await page.evaluate(
      async (path) => (await fetch(path, { cache: "no-store" })).json(),
      `/api/tutor/${sessionId()}`,
    )) as TutorOpen;
    return fullOf(view, fixed);
  };
  const deskOf = async () => {
    const { desk } = await stateOf();
    if (!desk) throw new Error("책상이 비어 있다");
    return desk;
  };
  const main = () => page.locator("[data-main]");
  const button = (ko: string) =>
    page.getByRole("button", { name: ko, exact: true });
  const slip = () => page.locator(".close-slip");
  /** 손가락 화면에서는 두드리고, 그 밖에서는 누른다. */
  const press = (at: Locator) => (isTouch ? at.tap() : at.click());
  const pressAt = ({ x, y }: { x: number; y: number }) =>
    isTouch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y);
  const mainKo = async () =>
    (await main().count()) ? plain(await main().innerText()) : null;
  /** 큰 단추의 글과, 누를 수 있는지. */
  async function mainIs(where: string, ko: string, isOn = true) {
    const got = await mainKo();
    check(got === ko, `${where}: 큰 단추가 '${got}' 이다('${ko}' 여야 한다)`);
    if (got !== null)
      check(
        (await main().isEnabled()) === isOn,
        `${where}: 큰 단추 '${got}' 를 누를 수 ${isOn ? "없다" : "있다"}`,
      );
  }
  const bubbleKo = async () =>
    plain((await page.locator(".bubble-text").allInnerTexts()).join(" "));

  /** 아이의 차례가 될 때까지 둔다. */
  const childTurn = () =>
    page.waitForSelector('.live-shell[data-phase="child"]:not([data-busy])', {
      timeout: 30_000,
    });
  /** 말이 다 나오고 종이가 자리를 잡을 때까지 둔다. */
  async function settle() {
    await page.waitForSelector(".bubble[data-speaking]", {
      state: "detached",
      timeout: 30_000,
    });
    await page.waitForTimeout(450);
  }
  /** 끝이 있는 움직임이 모두 끝날 때까지 둔다. */
  const atRest = () =>
    page.evaluate(() =>
      Promise.race([
        Promise.allSettled(
          document
            .getAnimations()
            .filter(
              (a) =>
                a.effect?.getTiming().iterations !== Number.POSITIVE_INFINITY,
            )
            .map((a) => a.finished),
        ),
        new Promise((done) => setTimeout(done, 1500)),
      ]).then(() => undefined),
    );
  let shotNo = 0;
  async function shot(scene: string) {
    if (!process.env[PHOTOS_ENV]) return;
    shotNo += 1;
    const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
    const no = String(shotNo).padStart(2, "0");
    await page.screenshot({
      path: `${PHOTOS_DIR}/tutor/${name}-${width}x${height}-${no}-${scene}.png`,
    });
  }
  /** 문제 종이에서 밀지 않고 한 번에 보인 글의 줄 가운데 가장 적은 수. */
  const least = { rows: Number.POSITIVE_INFINITY, scene: "" };
  /** 화면 하나를 살피고 그림을 남긴다. canSayStory: 이야기라고 불러도 되는 화면인가. */
  async function look(scene: string, { canSayStory = !isFact } = {}) {
    await atRest();
    for (const fault of await page.evaluate(inspect))
      check(false, `${scene}: ${fault}`);
    const { faults, stories, rows } = await page.evaluate(
      inspectSix,
      storyTitles,
    );
    for (const fault of faults) check(false, `${scene}: ${fault}`);
    if (rows !== null && rows < least.rows)
      Object.assign(least, { rows, scene });
    check(
      canSayStory || stories.length === 0,
      `${scene}: 비문학 수업에 '이야기'라는 글 ${stories.join(" / ")}`,
    );
    await shot(scene);
  }
  /** 입력 하나를 내고 다음 차례까지 둔다. 차례와 선생님을 부른 횟수가 꼭 하나씩 는다. */
  async function send(what: string, go: () => Promise<unknown>) {
    const before = await stateOf();
    const calls = (await teacherCalls()).length;
    const acts = seen.acts.length;
    await go();
    await expect
      .poll(async () => (await stateOf()).turn, {
        message: `${what}: 차례가 넘어가지 않는다`,
        timeout: 30_000,
      })
      .toBe(before.turn + 1);
    await childTurn();
    // 말을 끝까지 듣지 않고 넘긴다. 그사이 말이 끝나면 단추가 없다
    const rest = button("말을 끝까지 보기");
    if (await rest.count())
      await rest.click({ timeout: 400 }).catch(() => undefined);
    await settle();
    const called = (await teacherCalls()).length - calls;
    check(called === 1, `${what}: 선생님을 ${called}번 불렀다`);
    const act = seen.acts[acts];
    if (!act || seen.acts.length !== acts + 1)
      throw new Error(`${what}: 낸 입력이 ${seen.acts.length - acts}개다`);
    return { act, before, now: await stateOf() };
  }
  /** '질문하기'에 적어 보낸다. */
  async function sayTo(text: string) {
    await press(button(T.ask));
    await page.getByLabel("선생님께 물어볼 말").fill(text);
    const sent = await send(`'${text}'`, () => press(button(T.send)));
    check(
      sent.act.kind === "talk" && sent.act.text === text,
      `말로 물은 것이 ${JSON.stringify(sent.act)} 이다`,
    );
    return sent;
  }
  /** 마치는 쪽지의 머리글과 단추가 맞고, 초점이 쪽지에 있는가. 세 선택은 크기와 글자가 같아야 한다. */
  async function checkSlip(where: string) {
    await slip().waitFor({ timeout: 15_000 });
    const text = plain(await slip().innerText());
    const { desk, kept, after, closeOffer } = await stateOf();
    check(closeOffer && Boolean(after), `${where}: 고를 차례가 아니다`);
    check(text.includes("이제 무엇을 할까요?"), `${where}: 머리글 ${text}`);
    const names = (await slip().getByRole("button").allInnerTexts()).map(plain);
    const wanted = [
      ...(after?.more && !after.practice ? [T.more] : []),
      T.askMore,
      T.end,
    ];
    const ways = names.filter((ko) => ko !== T.goOn);
    check(like(ways, wanted), `${where}: 단추가 ${ways.join(" / ")} 이다`);
    check(
      names.includes(T.goOn) || (desk?.done === true && kept.length === 0),
      `${where}: 이어서 할 것이 있는데 '${T.goOn}'가 없다`,
    );
    const looks = await slip()
      .locator(".after-ways > button")
      .evaluateAll((all) =>
        all.map((node) => {
          const { width, height } = node.getBoundingClientRect();
          const { fontSize, backgroundColor } = getComputedStyle(node);
          return `${Math.round(width)} ${Math.round(height)} ${fontSize} ${backgroundColor}`;
        }),
      );
    check(
      looks.length === wanted.length && new Set(looks).size === 1,
      `${where}: 선택의 크기나 무게가 다르다: ${looks.join(" / ")}`,
    );
    check(
      await slip().evaluate((n) => n.contains(document.activeElement)),
      `${where}: 초점이 쪽지에 있지 않다`,
    );
    check((await main().count()) === 0, `${where}: 활동의 단추가 보인다`);
  }
  /** 쪽지에서 마친 뒤의 종이(고르는 종이 .after-more · 질문 종이 .after-ask)를 연다. */
  async function openAfter(ko: string, at: string) {
    await page.waitForTimeout(SWAP_WAIT_MS);
    await press(slip().getByRole("button", { name: ko, exact: true }));
    const paper = page.locator(at);
    await paper.waitFor({ timeout: 5000 });
    await page.waitForTimeout(SWAP_WAIT_MS);
    return paper;
  }
  /** 쪽지의 '여기서 끝낼래요'로 끝낸다. 선생님을 부르지 않는다. */
  async function endBySlip() {
    const calls = (await teacherCalls()).length;
    await page.waitForTimeout(SWAP_WAIT_MS);
    await press(slip().getByRole("button", { name: T.end, exact: true }));
    await page.waitForSelector(".kind-recap");
    check((await teacherCalls()).length === calls, "끝내는 데 선생님을 불렀다");
  }
  /** 목록을 열고 수업의 카드를 눌러 첫 종이까지 간다. */
  async function openLesson() {
    await page.goto("/reading/lessons");
    await enterFromList();
  }
  async function enterFromList() {
    await expect(
      page.locator("[data-lesson-board][data-hydrated]"),
    ).toHaveCount(1);
    await press(
      page
        .locator("[data-tutor-lessons]")
        .getByRole("button", { name: pack.titleKo }),
    );
    await page.waitForURL(/\/session\/[0-9a-f-]+$/);
    await page.waitForSelector('.room .paper[data-paper="m1"]');
    await childTurn();
    await settle();
  }
  /** 문제의 답이나, 틀린 것 가운데 하나를 고른다. */
  async function pick(
    item: PackJson["checks"][number],
    isWrong: boolean,
  ): Promise<void> {
    if (item.kind === "choose") {
      const ko = isWrong
        ? item.options.find((o) => o !== item.answer)
        : item.answer;
      await press(
        page
          .locator(".answers.is-grid .card")
          .nth(item.options.indexOf(`${ko}`)),
      );
    } else {
      const [answer] = item.answerLines;
      const all = await page
        .locator(".paper .passage-line")
        .evaluateAll((lines) =>
          lines.map((n) => (n as HTMLElement).dataset.sentence ?? ""),
        );
      const id = isWrong ? all.find((s) => s !== answer) : answer;
      // 자판으로 고른다. 손가락으로 누르는 자리는 걷기(tutor-walk.ts)가 본다
      const hit = page.locator(
        `.paper .passage-line[data-sentence="${id}"] .passage-hit`,
      );
      await hit.focus();
      await page.keyboard.press("Enter");
    }
  }
  /** 걷기가 끝날 때: 기기 음성을 부르지 않았고 쪽의 오류가 없다. */
  async function finish() {
    const voices = await page.evaluate(
      () => (window as unknown as { __deviceVoice: number }).__deviceVoice,
    );
    check(voices === 0, `기기 음성을 ${voices}번 불렀다`);
    check(seen.errors.length === 0, `쪽의 오류: ${seen.errors.join(" | ")}`);
  }

  return {
    page,
    pack,
    isFact,
    seen,
    least,
    soundsNow: () => spoken.map((s) => plain(s.text)),
    soundRequests: spoken,
    check,
    sessionId,
    stateOf,
    deskOf,
    main,
    mainIs,
    button,
    slip,
    press,
    pressAt,
    bubbleKo,
    childTurn,
    settle,
    shot,
    look,
    send,
    sayTo,
    checkSlip,
    openAfter,
    endBySlip,
    openLesson,
    enterFromList,
    pick,
    finish,
  };
}
