// 진짜 엔진 · 안내문 · 화면 자료 줄이기를 끝점에 이어 붙인 시험. 6단계 수업 파일과 시드의 단계 값으로 한 수업을 걷는다. Claude 만 가짜다.
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type {
  LiveView,
  TutorLine,
  TutorOpen,
} from "@/core/tutor/reading/contract";
import { fullOf, slimOf } from "@/core/tutor/reading/wire";
import { lessons, levelSpecs, unitSpecs, vocab } from "@/db/schema/content";
import { profiles } from "@/db/schema/learning";
import type { Db } from "@/server/db";
import { readTutorArea } from "@/server/tutor/area";
import { buildTutorSource, tutorKit } from "@/server/tutor/source";
import levelFile from "../../seed/level-specs.json";
import unitFile from "../../seed/unit-specs.json";
import vocabFile from "../../seed/vocab.json";
import {
  areaOf,
  contentOf,
  seedSource,
} from "../fixtures/tutor/engine/seed-lesson";
import {
  ENGLISH_NAME,
  resetHousehold,
  setupTalkDb,
  type TalkDb,
} from "./talk-fixture";
import {
  benchOf,
  openSession,
  replyRule,
  rowOf,
  sessionOf,
  turnBody,
  turnsOf,
} from "./tutor-fixture";

const content = contentOf("six-story");
const { level, unit } = content;
const REVISION = 9;
const CHUNK = 500;
let bed: TalkDb;
let db: Db;
let lessonId: string;

beforeAll(async () => {
  bed = await setupTalkDb();
  db = bed.db;
  // 공용 준비가 넣어 둔 읽기 단계와 단원과 낱말을 시드의 것으로 바꾼다
  await db.delete(levelSpecs).where(eq(levelSpecs.area, "reading"));
  await db.delete(unitSpecs).where(eq(unitSpecs.area, "reading"));
  await db.delete(vocab);
  // 표에는 차례가 없다. 거꾸로 넣어 읽는 쪽이 차례를 되돌리는지 본다
  const words = vocabFile.vocab.toReversed().map((v) => ({
    word: v.word,
    meaning: v.meaningKo,
    partsOfSpeech: v.pos,
    bandLevel: v.level,
    forms: v.forms,
  }));
  for (let i = 0; i < words.length; i += CHUNK)
    await db.insert(vocab).values(words.slice(i, i + CHUNK));
  await db.insert(levelSpecs).values(
    levelFile.levelSpecs
      .filter((s) => s.area === "reading" && s.level === level)
      .map((spec) => ({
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
    unitFile.unitSpecs
      .filter((s) => s.area === "reading" && s.level === level)
      .map((s) => ({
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
  const [row] = await db
    .insert(lessons)
    .values({
      area: "reading",
      level,
      unit,
      kind: "tutor",
      lessonNo: 1,
      listTitle: content.titleKo,
      content,
      newWords: [],
      unitWords: [],
      generation: {},
      revision: REVISION,
      correction: 0,
    })
    .returning({ id: lessons.id });
  lessonId = row.id;
});
afterAll(() => bed.testDb.drop());

/** 선생님의 응답 하나. */
const teacher = (over: Record<string, unknown> = {}) => ({
  say: [{ talkKo: "{NAME}, 좋아요.", en: "", meaningKo: "" }],
  offers: ["더 읽어 주세요"],
  read: { signal: "other", guessKo: "", confidence: "mid" },
  move: { nameKo: "잇기", whyKo: "까닭" },
  help: "none",
  useMaterial: "",
  stage: {
    kind: "none",
    category: "other",
    taskKo: "",
    story: { title: "", sentences: [], glossary: [] },
    bodyJson: "",
    answerSentenceId: null,
  },
  point: { sentenceId: "", word: "" },
  done: false,
  kept: { decision: "none", whyKo: "" },
  isCheck: false,
  askExamples: [],
  ...over,
});

describe("DB 에서 만든 재료", () => {
  it("단계와 단원의 값이 시드 파일로 만든 것과 차례까지 같다", async () => {
    const own = areaOf(content);
    expect(
      await readTutorArea(db, { level, unit, revision: REVISION }),
    ).toEqual({
      ...own,
      // 시드 파일의 낱말에는 엔진이 쓰지 않는 칸(뜻 · 예문 · 그림)이 더 있다
      vocab: own.vocab.map(({ word, level, pos, forms }) => ({
        word,
        level,
        pos,
        forms,
      })),
    });
  });

  it("안내문의 열쇠가 시드 파일로 만든 것과 같다(jsonb 를 지나도 글자가 같다)", async () => {
    const [lesson] = await db
      .select()
      .from(lessons)
      .where(eq(lessons.id, lessonId));
    const { promptKey } = await buildTutorSource(db, lesson, tutorKit);
    expect(promptKey).toBe(seedSource("six-story").promptKey);
  });
});

describe("6단계 수업을 끝까지", () => {
  it("열고, 읽고, 문제를 풀고, 맺고, 다시 열면 끝 종이가 보인다", async () => {
    const profileId = await resetHousehold(db);
    const sessionId = await openSession(db, {
      profileId,
      lessonId,
      kit: tutorKit,
    });
    const bench = benchOf(db, { kit: tutorKit, slimOf });
    const opened = (await (
      await bench.open(sessionId, "?enter=1")
    ).json()) as TutorOpen;
    let view: LiveView = fullOf(opened.view, opened.fixed);
    expect(view).toMatchObject({
      lessonId: sessionId,
      phase: "child",
      turn: 0,
      voice: { mode: "real", rates: { en: 0.85, ko: 1 } },
    });
    expect(view.desk?.story?.sentences).toHaveLength(
      content.story.sentences.length,
    );

    const send = async (
      input: Record<string, unknown>,
      reply: Record<string, unknown>,
    ): Promise<TutorLine[]> => {
      bench.fake.push(replyRule(reply));
      const lines = await bench.turnLines(
        sessionId,
        turnBody(sessionId, {
          text: undefined,
          deskId: view.desk?.id,
          turn: view.turn + 1,
          ...input,
        }),
      );
      const last = lines.at(-1);
      if (last?.t !== "view") throw new Error(JSON.stringify(last));
      view = fullOf(last.view, opened.fixed);
      return lines;
    };

    const lines = await send(
      { kind: "seen", words: [], seconds: 3 },
      teacher({ useMaterial: "c1", isCheck: true }),
    );
    expect(lines.some((l) => l.t === "say")).toBe(true);
    expect(JSON.stringify(lines)).toContain(`${ENGLISH_NAME}, 좋아요.`);
    expect(view).toMatchObject({ phase: "child", turn: 1, desk: { id: "c1" } });

    const [answer] = content.checks[0].answerLines;
    await send(
      {
        kind: "answer",
        answer,
        text: content.story.sentences.find((s) => s.id === answer)?.en,
        seconds: 4,
      },
      teacher({ done: true, askExamples: ["왜요?", "누구예요?", "언제예요?"] }),
    );
    expect(view).toMatchObject({ turn: 2, mark: { verdict: "right" } });
    expect(view.after).not.toBeNull();
    expect((await sessionOf(db, sessionId)).status).toBe("completed");
    expect(await turnsOf(db, sessionId)).toMatchObject([
      { turnNo: 1, segment: "teach", inputKind: "seen", noReply: null },
      { turnNo: 2, segment: "check", inputKind: "answer", result: "unaided" },
    ]);

    // 안내문은 두 번 모두 같고, 앞의 대화가 그대로 이어진다
    const sent = bench.fake.requests.map(
      (r) => r.body as { system: string; messages: unknown[] },
    );
    expect(sent[1].system).toBe(sent[0].system);
    expect(sent[1].messages.slice(0, sent[0].messages.length)).toEqual(
      sent[0].messages,
    );
    expect(sent[1].messages).toHaveLength(3);

    const ended = (await (
      await bench.open(sessionId, "?enter=1")
    ).json()) as TutorOpen;
    expect(ended.view).toMatchObject({ phase: "closed" });
    expect(ended.view.recap?.totals.unaided).toBe(1);
    expect((await rowOf(db, sessionId)).state).toBeNull();
  });
});

describe("이름과 같은 낱말이 든 답", () => {
  it("고른 답과 만든 문장은 가리지 않은 글 그대로 채점에 들어가고, 쓴 글만 가린다", async () => {
    const check = content.checks.find((c) => c.id === "c7");
    if (check?.kind !== "choose") throw new Error("c7 이 고르기가 아니다");
    const { answer } = check;
    // 낱말 목록에는 hurry 만 있어서, 이름이 이 꼴이면 가림 함수는 어디에서나 가린다
    const name = "hurried";
    expect(answer).toContain(name);
    const profileId = await resetHousehold(db);
    await db
      .update(profiles)
      .set({ englishName: name })
      .where(eq(profiles.id, profileId));
    const sessionId = await openSession(db, {
      profileId,
      lessonId,
      kit: tutorKit,
    });
    const bench = benchOf(db, { kit: tutorKit, slimOf });
    const opened = (await (await bench.open(sessionId)).json()) as TutorOpen;
    let view = fullOf(opened.view, opened.fixed);
    const send = async (
      input: Record<string, unknown>,
      reply: Record<string, unknown>,
    ) => {
      bench.fake.push(replyRule(teacher(reply)));
      const lines = await bench.turnLines(
        sessionId,
        turnBody(sessionId, {
          text: undefined,
          deskId: view.desk?.id,
          turn: view.turn + 1,
          ...input,
        }),
      );
      const last = lines.at(-1);
      if (last?.t !== "view") throw new Error(JSON.stringify(last));
      view = fullOf(last.view, opened.fixed);
    };
    const inputs = async () =>
      (await turnsOf(db, sessionId)).map(({ input }) => input);

    await send(
      { kind: "seen", words: [], seconds: 3 },
      { useMaterial: "c7", isCheck: true },
    );
    await send(
      { kind: "answer", answer, text: answer, seconds: 4 },
      {
        stage: {
          ...teacher().stage,
          kind: "build",
          category: "grammar",
          taskKo: "문장을 만들어요",
          bodyJson: JSON.stringify({
            frameEn: "",
            tiles: answer.split(" "),
            answerEn: answer,
            alsoOk: [],
          }),
        },
      },
    );
    expect(view).toMatchObject({
      mark: { verdict: "right" },
      desk: { stage: { build: { answerEn: answer } } },
    });
    await send({ kind: "answer", answer, text: answer, seconds: 5 }, {});
    await send({ kind: "talk", text: `I ${name}.` }, {});
    expect(await inputs()).toMatchObject([
      { kind: "seen" },
      { kind: "answer", answer, text: answer },
      { kind: "answer", answer, text: answer },
      { kind: "talk", text: "I {NAME}." },
    ]);
  });
});
