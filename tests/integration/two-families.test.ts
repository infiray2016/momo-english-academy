// 두 집의 기록이 섞이지 않는다(다른 가족 spec 설계 4 의 둘째 방법 · 수용 기준 1, 13절 C366). 자료가 든 집 둘을 만들고, 앱의 모든 쪽 · 서버 액션 · 끝점을 한
// 집의 쿠키로 부르며 다른 집의 id 와 PIN 을 보낸다. 답 · 기기에 적은 쿠키 · AI 와 Google 에 보낸 글에 다른 집의 표식이나 id 가 있거나, 내 집의 것이 아닌
// 줄이 하나라도 바뀌면 실패한다. 우리 집과 초대받은 집의 양쪽 방향을 모두 본다. 앱의 파일을 훑으므로 새 액션이나 끝점은 아래 표에 적기 전까지 실패한다.
// 부를 때마다 DB 를 처음으로 되돌린다. AI 와 Google 은 가짜이고, 이름 · PIN 은 지어낸 값이다.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { eq, inArray, ne } from "drizzle-orm";
import { NextRequest } from "next/server";
import ts from "typescript";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  type MockInstance,
  vi,
} from "vitest";
import { CONSENT_VERSION } from "@/core/family/consent";
import { AVATARS, TOPIC_BUNDLES } from "@/core/profile/start";
import { AREAS } from "@/core/seed/structure";
import { lessons } from "@/db/schema/content";
import { profiles, sessions } from "@/db/schema/learning";
import {
  aiCalls,
  families,
  familyConsents,
  parentAlerts,
  parentAuth,
  ttsCalls,
} from "@/db/schema/operations";
import type { Db } from "@/server/db";
import { createFakeGoogle } from "../fixtures/tts/fake-google";
import { contentOf } from "../fixtures/tutor/engine/seed-lesson";
import {
  addChild,
  COMPOSITION_LEVEL,
  emptyHousehold,
  lessonOf,
  setupChildrenDb,
  TODAY,
} from "./children-fixture";
import { jar } from "./cookie-jar";
import {
  DRAFT,
  dump,
  enter,
  furnish,
  type House,
  personal,
  type Row,
  type Rows,
  touches,
} from "./house-fixture";
import { treeText } from "./server-tree";
import { insertTeachSpeakingLesson } from "./speaking-fixture";
import {
  harnessOf,
  NOW,
  setHouseholdSetting,
  type TalkDb,
} from "./talk-fixture";
import { seedSettings } from "./test-db";
import { insertLesson } from "./tutor-fixture";

const stage = vi.hoisted(() => ({
  db: undefined as unknown,
  client: undefined as unknown,
  after: [] as (() => unknown)[],
}));
vi.mock("next/headers", async () => (await import("./cookie-jar")).fakeHeaders);
vi.mock("client-only", () => ({}));
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  connection: async () => {},
  after: (task: Promise<unknown> | (() => unknown)) => {
    stage.after.push(typeof task === "function" ? task : () => task);
  },
}));
vi.mock("next/navigation", async (importOriginal) => {
  const signal = (text: string) => {
    throw Object.assign(new Error(text), { digest: "NEXT_REDIRECT" });
  };
  return {
    ...(await importOriginal<typeof import("next/navigation")>()),
    redirect: (to: string) => signal(`신호: 이동 ${to}`),
    notFound: () => signal("신호: 없는 주소"),
    unauthorized: () => signal("신호: 401"),
    forbidden: () => signal("신호: 403"),
    unstable_rethrow: (error: unknown) => {
      if (error instanceof Error && error.message.startsWith("신호: "))
        throw error;
    },
  };
});
vi.mock("@/server/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/db")>()),
  getDb: () => stage.db,
}));
vi.mock("@/server/clock", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/clock")>()),
  now: () => new Date("2026-10-22T19:00:00+09:00"),
}));
// 시험 시드의 단원에는 이야기 방식의 주제가 없다
vi.mock("@/core/ai/calls/talk-chat", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/core/ai/calls/talk-chat")>()),
  talkChatTopicOf: () => "what the child likes",
}));
vi.mock("@/server/ai/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/ai/client")>()),
  getAnthropicClient: () => stage.client,
}));

const ROOT = join(import.meta.dirname, "../..");
const ORIGIN = "https://academy.example";
const HOME_SEAT = {
  name: "우리 집",
  isHome: true,
  label: "요청자의별명",
  mark: "가집만아는글",
  pin: "135790",
};
const GUEST_SEAT = {
  name: "초대받은 집",
  isHome: false,
  label: "초대한별명",
  mark: "나집만아는글",
  pin: "246801",
};
/** 두 집 어느 쪽의 PIN 도 아니다. */
const NEW_PIN = "975310";
const NEW_CODE = "seaside 12";
const NEW_CHILD = {
  displayName: "새별",
  englishName: "Sero",
  avatar: AVATARS[2].id,
};

let talk: TalkDb;
let db: Db;
let home: House;
let guest: House;
let before: Rows;
let lessonId: string;
let writingLessonId: string;
let google: ReturnType<typeof createFakeGoogle>;
let errors: MockInstance<typeof console.error>;

// ── 앱에 있는 것 ──

const filesUnder = (path: string): string[] =>
  readdirSync(join(ROOT, path), { withFileTypes: true }).flatMap((entry) => {
    const child = `${path}/${entry.name}`;
    return entry.isDirectory() ? filesUnder(child) : [child];
  });
const sources = filesUnder("src").filter((path) => /\.tsx?$/.test(path));
const pages = sources.filter((path) =>
  /\/page(?:\.preview|\.local)?\.tsx$/.test(path),
);

type Statements = ts.NodeArray<ts.Statement> | undefined;
const isServerMarked = (statements: Statements) =>
  statements?.some(
    (s) =>
      ts.isExpressionStatement(s) &&
      ts.isStringLiteral(s.expression) &&
      s.expression.text === "use server",
  ) ?? false;

/** 서버 액션의 이름과 파일. 파일 머리나 함수 안에 "use server" 가 있는 것이다. */
function actionsIn(path: string): [string, string][] {
  const text = readFileSync(join(ROOT, path), "utf8");
  if (!text.includes("use server")) return [];
  const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
  const isAll = isServerMarked(file.statements);
  const found: [string, string][] = [];
  const visit = (node: ts.Node, name: string): void => {
    let own = name;
    if (ts.isVariableDeclaration(node)) own = node.name.getText();
    if (ts.isFunctionLike(node)) {
      if (node.name) own = node.name.getText();
      const body = "body" in node ? node.body : undefined;
      const isTop =
        node.parent === file || node.parent?.parent?.parent?.parent === file;
      if (
        (body && ts.isBlock(body as ts.Node)
          ? isServerMarked((body as ts.Block).statements)
          : false) ||
        (isAll &&
          isTop &&
          ts.getCombinedModifierFlags(node as ts.Declaration).valueOf() &
            ts.ModifierFlags.Export)
      )
        found.push([own, path]);
    }
    ts.forEachChild(node, (child) => visit(child, own));
  };
  visit(file, "");
  return found;
}
const actions = new Map(sources.flatMap(actionsIn));

const METHOD =
  /export (?:async function|const) (GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b/g;
/** 끝점의 이름('POST api/tts/speak')과 파일. */
const endpoints = new Map(
  sources
    .filter((path) => /\/route\.tsx?$/.test(path))
    .flatMap((path) =>
      [...readFileSync(join(ROOT, path), "utf8").matchAll(METHOD)].map(
        ([, method]): [string, string] => [
          `${method} ${path.replace("src/app/", "").replace(/\/route\.tsx?$/, "")}`,
          path,
        ],
      ),
    ),
);
const load = (path: string): Promise<Record<string, Call>> =>
  import(/* @vite-ignore */ join(ROOT, path));

// ── 부르기 ──

type Call = (...args: unknown[]) => unknown;
/** 부르는 집(me)이 받는 집(of)의 것을 보낸다. */
type Send = (call: Call, of: House, me: House) => unknown;
type Case = {
  send: Send[];
  /** 답이 자기 것을 보낸 때와 같아도 되는 부름. 새는 글과 바뀌는 줄은 똑같이 본다. */
  quiet?: Send[];
  /** 그 자료를 가진 아이. 적지 않으면 첫째다. */
  as?: "sibling" | "third";
  /** 다른 집의 것을 가리킬 칸이 없는 까닭. 지금 아이의 쿠키만 다른 집의 것으로 바꾸어 부른다. */
  alone?: string;
  /** 요청자의 집만 하는 일. 초대받은 집에는 없는 주소다. */
  homeOnly?: true;
  /** 부를 때마다 새 코드를 만들어 답이 매번 다른 일. */
  isFresh?: true;
  /** 요청자의 집은 자기 것도 거절하는 일. */
  homeRefused?: true;
  /** 자기 것을 부르면 주인이 비는 표. */
  ownMay?: string[];
  /** 요청자의 집이 부를 때 바뀌어도 되는 표(모든 집이 함께 쓰는 값이나, 돌보는 집의 가족 줄). */
  homeMay?: string[];
};
const to = (...send: Send[]): Case => ({ send });
const alone = (why: string, send: Send = (call) => call()): Case => ({
  send: [send],
  alone: why,
});
/** 요청자가 '가족' 탭에서 다른 집을 돌보는 일. 그 집의 가족 줄만 바뀐다. */
const tend = (send: Send): Case => ({
  send: [send],
  homeOnly: true,
  homeMay: ["families"],
});

const MIC = { kind: "mic_unavailable", code: "not-allowed", browser: "iPad" };
const ID = "11111111-1111-4111-8111-111111111111";

const ACTIONS: Record<string, Case> = {
  // 아이 화면
  chooseChild: to((call, of) => call(of.child)),
  chooseTeacher: to((call, of) => call({ key: "mina" }, of.child)),
  startLesson: to((call, of) =>
    call({ lessonId, confirmAbort: true }, of.child),
  ),
  saveAttempts: {
    ...to(
      (call, of) =>
        call([
          {
            clientAttemptId: ID,
            sessionId: of.on.reading,
            activityNo: 1,
            input: { shownWords: [] },
          },
        ]),
      // 화면이 그려진 아이의 id 도 함께 보낸다
      (call, of) =>
        call(
          [
            {
              clientAttemptId: ID,
              sessionId: of.on.reading,
              activityNo: 1,
              input: { shownWords: [] },
            },
          ],
          of.child,
        ),
    ),
    quiet: [
      ...(["talk", "composition", "tutor", "finished"] as const).map(
        (key): Send =>
          (call, of) =>
            call([
              {
                clientAttemptId: ID,
                sessionId: of.on[key],
                activityNo: 1,
                input: { shownWords: [] },
              },
            ]),
      ),
      // 이미 있는 답의 id 로 자기 수업에 저장한다
      (call, of, me) =>
        call([
          {
            clientAttemptId: of.answer.guided,
            sessionId: me.on.reading,
            activityNo: 1,
            input: { shownWords: [] },
          },
        ]),
    ],
  },
  leaveSession: to((call, of) =>
    call({ sessionId: of.on.reading, onFirstActivity: true }),
  ),
  finishSession: to((call, of) => call({ sessionId: of.on.reading })),
  reportSessionMic: to((call, of) => call(MIC, of.child)),
  recheckAiRest: alone("쉬는 중인지만 답한다"),
  startPlacement: to((call, of) => call("speaking", of.child)),
  answerPlacement: to((call, of) =>
    call({
      sessionId: of.on.placement,
      clientAttemptId: ID,
      itemId: of.placementItem,
      answer: { kind: "dont-know" },
    }),
  ),
  reportPlacementMic: to((call, of) => call(MIC, of.child)),
  checkGuidedWriting: to(
    (call, of) =>
      call({
        sessionId: of.on.guided,
        clientAttemptId: of.answer.guided,
        activityNo: 1,
        sentences: ["x"],
      }),
    (call, of, me) =>
      call({
        sessionId: me.on.guided,
        clientAttemptId: of.answer.guided,
        activityNo: 1,
        sentences: ["x"],
      }),
  ),
  thinkoutNext: to(
    (call, of) =>
      call({
        sessionId: of.on.composition,
        clientAttemptId: of.answer.thinkout,
        activityNo: of.no.thinkout,
        answer: null,
      }),
    (call, of, me) =>
      call({
        sessionId: me.on.composition,
        clientAttemptId: of.answer.thinkout,
        activityNo: me.no.thinkout,
        answer: null,
      }),
  ),
  submitDraft: to((call, of) =>
    call({
      sessionId: of.on.composition,
      clientAttemptId: ID,
      activityNo: of.no.draft,
      text: DRAFT,
    }),
  ),
  draftFeedbackStatus: {
    ...to((call, of) => call({ sessionId: of.on.drafted })),
    as: "sibling",
  },
  submitRewrite: {
    ...to((call, of) =>
      call({
        sessionId: of.on.rewrite,
        clientAttemptId: ID,
        activityNo: of.no.rewrite,
        text: DRAFT,
      }),
    ),
    as: "sibling",
  },
  evaluateSpeakingAnswer: {
    ...to((call, of) =>
      call({
        sessionId: of.on.speaking,
        clientAttemptId: ID,
        activityNo: of.no.question,
        transcript: "I like it.",
      }),
    ),
    as: "sibling",
  },
  // 회화
  markTalkNotice: to((call, of) => call({ kind: "talk_intro" }, of.child)),
  loadTalkLessonView: {
    ...to((call, of) => call({ sessionId: of.on.talk })),
    quiet: [(call, of) => call({ sessionId: of.on.talkDone })],
  },
  advanceTalkLesson: {
    ...to((call, of) => call({ sessionId: of.on.greetingDone, to: "prep" })),
    as: "sibling",
  },
  saveLessonFollowAlong: {
    ...to((call, of, me) =>
      call({
        sessionId: of.on.preparing,
        clientAttemptId: ID,
        segment: "prep",
        index: 0,
        target: me.follow,
        heard: [me.follow],
        failures: 0,
      }),
    ),
    as: "sibling",
  },
  chooseLessonMoreTalk: to((call, of) => call({ sessionId: of.on.talk })),
  stopTalkLesson: to((call, of) =>
    call({ sessionId: of.on.talk, confirmed: true }),
  ),
  leaveTalkLesson: to((call, of) => call({ sessionId: of.on.talk })),
  readTalkLessonWrap: to((call, of) => call({ sessionId: of.on.talkDone })),
  revealTalkLessonHint: {
    ...to((call, of) => call({ sessionId: of.on.talking, tier: 0 })),
    as: "sibling",
  },
  talkClosingStatus: to((call, of) => call({ sessionId: of.on.talkDone })),
  // 처음 시작
  completeFirstRun: alone("아이의 id 를 받지 않는다", (call) =>
    call({
      ...NEW_CHILD,
      pin: NEW_PIN,
      topicBundle: TOPIC_BUNDLES[0].id,
      alphabetUnknown: false,
      startLevels: { talk: 1 },
      mic: { result: "not_checked" },
    }),
  ),
  agreeAtSetup: alone("지금 집의 동의만 적는다", (call) =>
    call({ version: CONSENT_VERSION, guardian: true, abroad: true }),
  ),
  makeFirstPin: alone("지금 집의 PIN 만 만든다", (call) => call(NEW_PIN)),
  remakeRecoveryAtSetup: alone(
    "처음 시작하는 동안에만 통한다. family-setup 시험이 본다",
    (call, of) => call(of.pin),
  ),
  chooseFirstCode: alone("지금 집의 코드만 정한다", (call) => call(NEW_CODE)),
  // 부모 화면의 문
  openParentDoor: to((call, of) => call(of.pin)),
  resetParentPin: {
    ...to((call, of) => call({ code: of.recoveryCode, newPin: NEW_PIN })),
    isFresh: true,
  },
  changeParentPin: to((call, of) => call({ pin: of.pin, newPin: NEW_PIN })),
  closeParentDoor: alone("이 기기의 부모 화면만 닫는다"),
  // 부모 화면
  viewParentChild: to((call, of) => {
    const form = new FormData();
    form.set("childId", of.sibling);
    return call(form);
  }),
  editParentChild: to((call, of) => call({ childId: of.child, ...NEW_CHILD })),
  addChildToHousehold: to((call, of) =>
    call(of.child, {
      ...NEW_CHILD,
      topicBundle: TOPIC_BUNDLES[0].id,
      alphabetUnknown: false,
      startLevels: { talk: 1 },
    }),
  ),
  acknowledgeParentAlert: to(
    (call, of, me) => call({ id: of.alert }, me.child),
    (call, of) => call({ id: of.alert }, of.child),
  ),
  changeParentLevel: to((call, of) =>
    call({ area: "talk", level: 1 }, of.child),
  ),
  changeParentReading: to((call, of) => call({ checkCount: 7 }, of.child)),
  changeParentAlertLimit: {
    ...to((call, of) => call({ kind: "monthlyCost", value: 30 }, of.child)),
    homeMay: ["settings", "settings_history"],
  },
  eraseParentTalk: to(
    (call, of, me) => call({ sessionId: of.on.talkDone }, me.child),
    (call, of) => call({ sessionId: of.on.talkDone }, of.child),
  ),
  changeParentTeacher: to((call, of) => call({ key: "leo" }, of.child)),
  saveParentCallName: to((call, of) => call({ nickname: "Star" }, of.child)),
  changeParentVoice: to((call, of) => call({ speed: "fast" }, of.child)),
  agreeAsParent: to((call, of) =>
    call(
      { version: CONSENT_VERSION, guardian: true, abroad: true },
      of.familyId,
    ),
  ),
  changeOwnCode: to((call, of) => call(NEW_CODE, of.familyId)),
  renewRecoveryAsParent: {
    ...to((call, of) => call(of.pin, of.familyId)),
    isFresh: true,
  },
  // '가족' 탭
  inviteFamily: {
    ...tend((call) => call("새로 초대할 집")),
    alone: "새 집을 만든다",
  },
  renewFamilyLink: tend((call, of) => call(of.familyId)),
  makeFamilyPinLink: tend((call, of) => call(of.familyId)),
  revokeFamilyInvite: tend((call, of) => call(of.familyId)),
  pauseFamily: tend((call, of) => call(of.familyId)),
  resumeFamily: tend((call, of) => call(of.familyId)),
  saveFamilyLabel: tend((call, of) => call(of.familyId, "고친 별명")),
  // 별명을 그대로 넣어야 지우므로, 다른 별명으로는 아무것도 바뀌지 않는다. 지우는 일은 family-erase 시험이 본다
  eraseOtherFamily: {
    ...tend((call, of, me) => call(of.familyId, me.label)),
    homeMay: [],
  },
  eraseOwnFamily: {
    ...to(
      (call, of, me) => call(me.pin, of.familyId),
      (call, of) => call(of.pin, of.familyId),
    ),
    homeRefused: true,
    ownMay: ["ai_calls", "tts_calls"],
  },
  // 개발용
  clearTeacherForPreview: {
    ...alone("지금 아이의 것만 지운다"),
    homeOnly: true,
  },
  jumpUnitForPreview: {
    ...alone("지금 아이의 단원만 옮긴다", (call) =>
      call({ area: "talk", unit: 2 }),
    ),
    homeOnly: true,
  },
  saveNicknameForPreview: {
    ...alone("지금 아이의 별명만 고친다", (call) => call({ nickname: "Sky" })),
    homeOnly: true,
  },
  readTalkMode: { ...alone("집과 상관없는 설정이다"), homeOnly: true },
  changeTalkMode: {
    ...alone("집과 상관없는 설정이다", (call) => call("claude")),
    homeOnly: true,
    homeMay: ["settings", "settings_history"],
  },
};

const post = (body: unknown) =>
  new NextRequest(`${ORIGIN}/`, {
    method: "POST",
    headers: {
      origin: ORIGIN,
      host: new URL(ORIGIN).host,
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  });
const get = (query = "") =>
  new NextRequest(`${ORIGIN}/?${query}`, {
    headers: { host: new URL(ORIGIN).host },
  });
const at = (sessionId: string) => ({ params: Promise.resolve({ sessionId }) });
const SPEAK = {
  text: "Hello!",
  use: "teacher_en",
  lang: "en-US",
  teacher: "mina",
  rate: 1,
  kind: "made",
};
const hint = { opened: 0, heard: [] };

const ENDPOINTS: Record<string, Case> = {
  "POST (parent)/parent/voice-sample": to((call, of) =>
    call(
      post({
        teacher: "mina",
        voice: "sulafat",
        speed: "normal",
        lang: "en",
        childId: of.child,
      }),
    ),
  ),
  "POST (setup)/access/submit": alone(
    "코드가 곧 그 집의 열쇠다. 들어오는 길은 family-access 시험이 본다",
    (call, of) => call(post({ code: `${of.mark} 12345` })),
  ),
  "POST (setup)/parent/children/start": to((call, of) =>
    call(post({ childId: of.child })),
  ),
  "POST api/child/remember": alone("몸통을 읽지 않는다", (call, of) =>
    call(post({ childId: of.child })),
  ),
  "GET api/cron/retention": alone(
    "비밀값이 있어야 돌고, 모든 집의 오래된 글을 지운다. retention 시험이 본다",
    (call) => call(get()),
  ),
  "POST api/dev/mic-probe-log": alone("로그에 길이만 적는다", (call) =>
    call(post({ round: 1 })),
  ),
  "POST api/talk/ko-help": to((call, of) =>
    call(
      post({
        sessionId: of.on.talk,
        clientAttemptId: ID,
        question: "이게 뭐예요?",
        hint: { opened: 0 },
      }),
    ),
  ),
  "POST api/talk/turn": to((call, of) =>
    call(
      post({
        sessionId: of.on.talk,
        clientAttemptId: ID,
        input: { mode: "speech", text: "Hello." },
        hint,
      }),
    ),
  ),
  "POST api/tts/speak": to((call, of) =>
    call(post({ ...SPEAK, sessionId: of.on.talk })),
  ),
  "GET api/tutor/[sessionId]": {
    ...to((call, of) => call(get(), at(of.on.tutor))),
    as: "sibling",
  },
  "POST api/tutor/[sessionId]/move": {
    ...to((call, of) =>
      call(
        post({ kind: "end", end: { lessonId: of.on.tutor } }),
        at(of.on.tutor),
      ),
    ),
    as: "sibling",
  },
  "POST api/tutor/[sessionId]/peek": {
    ...to((call, of) =>
      call(
        post({
          lessonId: of.on.tutor,
          peeks: [{ deskId: "d0", sentenceId: "s1" }],
        }),
        at(of.on.tutor),
      ),
    ),
    as: "sibling",
  },
  "POST api/tutor/[sessionId]/turn": {
    ...to((call, of) =>
      call(
        post({
          attemptId: ID,
          kind: "act",
          act: {
            kind: "talk",
            text: "왜 울었어요?",
            lessonId: of.on.tutor,
            deskId: "d0",
            turn: 1,
            clickedAt: 0,
          },
        }),
        at(of.on.tutor),
      ),
    ),
    as: "sibling",
  },
  "POST api/voice-note": to((call, of) =>
    call(post({ s: of.on.talk, did: "open_ai", br: "iPad" })),
  ),
};

// 이야기 방식의 회화는 턴 · 힌트 · 한국어 질문을 다른 파일이 맡는다
const chat = (send: Send): Case => ({ send: [send], as: "third" });
const CHAT = " · 이야기 방식";
const MORE_ACTIONS: Record<string, Case> = {
  "startLesson · 쓰다 만 초고": {
    ...to((call, of) =>
      call({ lessonId: writingLessonId, confirmAbort: true }, of.third),
    ),
    as: "third",
  },
  [`loadTalkLessonView${CHAT}`]: chat((call, of) =>
    call({ sessionId: of.on.chatting }),
  ),
  [`revealTalkLessonHint${CHAT}`]: chat((call, of) =>
    call({ sessionId: of.on.chatting, tier: 0 }),
  ),
  [`stopTalkLesson${CHAT}`]: chat((call, of) =>
    call({ sessionId: of.on.chatting, confirmed: true }),
  ),
  [`leaveTalkLesson${CHAT}`]: chat((call, of) =>
    call({ sessionId: of.on.chatting }),
  ),
};
const MORE_ENDPOINTS: Record<string, Case> = {
  "GET api/tutor/[sessionId] · 신호만": {
    ...to((call, of) => call(get("pulse=1"), at(of.on.tutor))),
    as: "sibling",
  },
  [`POST api/talk/turn${CHAT}`]: chat((call, of) =>
    call(
      post({
        sessionId: of.on.chatting,
        clientAttemptId: ID,
        input: { mode: "speech", text: "Hello." },
        hint,
      }),
    ),
  ),
  [`POST api/talk/ko-help${CHAT}`]: chat((call, of) =>
    call(
      post({
        sessionId: of.on.chatting,
        clientAttemptId: ID,
        question: "이게 뭐예요?",
        hint: { opened: 0 },
      }),
    ),
  ),
};

/** 주소에 칸이 있는 쪽이 그 칸에 받는 값. 칸이 없는 쪽은 적지 않아도 함께 본다. */
const PARAMS: Record<string, (of: House) => Row[]> = {
  "[area]": () => AREAS.map((area) => ({ area })),
  "[id]": (of) => Object.values(of.on).map((id) => ({ id })),
  "[sessionId]": (of) =>
    Object.values(of.on).map((sessionId) => ({ sessionId })),
};
/** 답 하나의 주소. */
const ATTEMPT_PAGE = "src/app/(parent)/parent/records/item/[id]/page.tsx";
const attemptsOf = (of: House) =>
  (before.attempts ?? [])
    .filter(touches(of.ids))
    .map((row): Row => ({ id: row.id }));
const slotOf = (path: string) => /\[\w+\]/.exec(path)?.[0];
const paramsFor = (path: string): ((of: House) => Row[]) | undefined =>
  path === ATTEMPT_PAGE ? attemptsOf : PARAMS[slotOf(path) ?? ""];
/** 부르지 않는 쪽과 까닭. */
const SKIPPED_PAGES: Record<string, string> = {
  "src/app/dev/seed-viewer/page.local.tsx":
    "배포에 들지 않는 로컬 도구이고, DB 가 아니라 수업 파일을 읽는다",
};
/** 요청자의 집에만 있는 쪽. */
const HOME_ONLY_PAGES = [
  "src/app/(parent)/parent/family/page.tsx",
  "src/app/dev/talk-mode/page.preview.tsx",
  "src/app/dev/teacher-probe/page.preview.tsx",
];

/** 처음 시작을 마친 집에서는 다른 쪽으로 보내기만 하는 쪽. */
const MOVES_ON = [
  "src/app/(setup)/access/page.tsx",
  "src/app/(setup)/first-run/page.tsx",
  "src/app/(setup)/welcome/page.tsx",
];
/** 자기 집이 열어도 그 집의 이름이나 글이 나오지 않는 쪽. 다른 집의 id 와 줄은 똑같이 본다. */
const NO_FAMILY_TEXT = [
  ...MOVES_ON,
  "src/app/(child)/[area]/lessons/page.tsx",
  "src/app/(child)/[area]/lessons/past/page.tsx",
  "src/app/(child)/[area]/placement/page.tsx",
  "src/app/(child)/result/[id]/page.tsx",
  "src/app/(parent)/parent/notice/page.tsx",
  "src/app/(setup)/join/page.tsx",
  "src/app/dev/mic-probe/away/page.preview.tsx",
  "src/app/dev/mic-probe/page.preview.tsx",
  "src/app/dev/speech-probe/page.preview.tsx",
  "src/app/dev/talk-mode/page.preview.tsx",
];

type Run = {
  out: string;
  /** 기기에 적은 쿠키와 바깥에 보낸 글. */
  sent: string;
  /** 그 가운데 AI 와 Google 에 보낸 글. */
  asked: string;
  after: Rows;
  logs: string[];
};
class Undo extends Error {}
type Options = {
  child?: string;
  /** 아이와 부모가 보는 아이의 쿠키를 이 집의 것으로 바꾼다. */
  forge?: House;
  /** 다른 모든 집의 기록을 없앤 채 부른다. */
  isAlone?: true;
  /** 부르는 집에 아이만 있고 수업 · 알림 · 동의가 없다. */
  isBare?: true;
};

/** 한 번 부르고, 응답 뒤의 일까지 끝낸 뒤의 줄을 읽고, DB 를 되돌린다. */
async function run(
  me: House,
  work: () => Promise<unknown>,
  { child = me.child, forge, isAlone, isBare }: Options = {},
): Promise<Run> {
  enter(me, child);
  jar.written.length = 0;
  stage.after.length = 0;
  errors.mockClear();
  if (forge) {
    // 이 기기의 지금 아이와 부모가 보는 아이를 다른 집의 아이로 바꾼다
    const { access, parent } = me.cookies;
    enter({ ...forge, cookies: { access, parent } });
  }
  const h = harnessOf(db);
  const { createAnthropicClient } = await import("@/server/ai/client");
  stage.client = createAnthropicClient({
    env: { ANTHROPIC_API_KEY: "test-key" },
    fetch: h.fake.fetch,
  });
  google.synthCalls.length = 0;
  let out = "";
  let after: Rows = {};
  await db
    .transaction(async (tx) => {
      stage.db = tx;
      if (isAlone) await emptyOthers(tx as unknown as Db, me);
      if (isBare) await strip(tx as unknown as Db, me);
      out = await textOf(work);
      jar.closed = true;
      while (stage.after.length > 0) await stage.after.shift()?.();
      jar.closed = false;
      after = await dump(tx as unknown as Db);
      throw new Undo();
    })
    .catch((error) => {
      if (!(error instanceof Undo)) throw error;
    })
    .finally(() => {
      stage.db = db;
    });
  const asked = JSON.stringify([
    h.fake.requests.map((r) => r.bodyText),
    google.synthCalls.map((call) => call.body),
  ]);
  return {
    out,
    after,
    asked,
    sent: `${asked}${JSON.stringify(jar.written.map(({ name, value }) => [name, value]))}`,
    logs: errors.mock.calls
      .map((args) => args.map(String).join(" "))
      .filter((line) => !/Invalid hook call/.test(line)),
  };
}

/** 이 집의 것이 아닌 줄을 모두 없앤다. 가족 줄은 남긴다. */
async function emptyOthers(on: Db, me: House): Promise<void> {
  for (const table of [
    aiCalls,
    ttsCalls,
    parentAlerts,
    parentAuth,
    familyConsents,
    profiles,
  ])
    await on.delete(table).where(ne(table.familyId, me.familyId));
}
/** 아이만 남긴다. '있다 · 없다'만 보이는 값은 이 집에 없어야 다른 집의 것이 섞인 줄 안다. */
async function strip(on: Db, house: House): Promise<void> {
  const mine = [house.child, house.sibling, house.third];
  for (const table of [parentAlerts, familyConsents])
    await on.delete(table).where(eq(table.familyId, house.familyId));
  await on.delete(sessions).where(inArray(sessions.profileId, mine));
}
/** 부를 때마다 새로 만드는 id 를 지운 글. */
const steady = ({ out, asked }: Run, me: House) =>
  `${out}\n${asked}`.replace(
    /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/g,
    (id) => (me.ids.includes(id) ? id : "새 id"),
  );

async function textOf(work: () => Promise<unknown>): Promise<string> {
  try {
    const made = await work();
    if (made instanceof Response)
      return `${made.status} ${await made.text().catch(() => "")}`;
    return JSON.stringify(made) ?? "undefined";
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("신호: "))
      return error.message;
    throw error;
  }
}

/** 다른 집의 것인지 알아보는 글. */
const tracesOf = (house: House) => [house.mark, house.label, ...house.ids];

/** 부른 집에 닿는 id. 부르는 동안 새로 생긴 아이와 수업도 든다. */
function idsAfter(me: House, rows: Rows): string[] {
  const kids = (rows.profiles ?? [])
    .filter((row) => row.familyId === me.familyId)
    .map((row) => String(row.id));
  const lessons = (rows.sessions ?? [])
    .filter((row) => kids.includes(String(row.profileId)))
    .map((row) => String(row.id));
  return [...me.ids, ...kids, ...lessons];
}
/** 모든 집이 함께 쓰는 상태 한 줄. */
const SHARED = ["ai_status", "tts_status"];
const linesOf = (rows: Row[]) => rows.map((row) => JSON.stringify(row)).sort();

/** 부른 집의 것이 아닌 줄이 그대로이고, 다른 집의 글과 id 가 어디에도 나가지 않았다. */
function expectApart(
  me: House,
  other: House,
  { out, sent, after }: Run,
  {
    may = [],
    unowned = [],
    isTending = false,
  }: { may?: string[]; unowned?: string[]; isTending?: boolean } = {},
): void {
  const mine = idsAfter(me, after);
  for (const [name, rows] of Object.entries(after)) {
    if (SHARED.includes(name) || may.includes(name)) continue;
    const isKept = (row: Row) =>
      !touches(mine)(row) &&
      // 코드를 넣은 IP 를 세는 줄은 어느 집에도 딸리지 않는다
      !(name === "parent_auth" && row.kind === "access_ip");
    const was = before[name] ?? [];
    expect(
      linesOf(rows.filter(touches(other.ids))),
      `${name} 의 ${other.name} 줄`,
    ).toEqual(linesOf(was.filter(touches(other.ids))));
    // 주인이 빈 내 줄은 남의 줄처럼 보인다. 다른 집의 줄은 위에서 이미 보았다
    if (unowned.includes(name)) continue;
    expect(linesOf(rows.filter(isKept)), `${name} 의 남의 줄`).toEqual(
      linesOf(was.filter(isKept)),
    );
    // 가족이 비어도 DB 가 받는 표가 있으므로 새 줄의 가족을 따로 본다
    const had = new Set(was.map((row) => row.id));
    for (const row of rows)
      if (!had.has(row.id) && "familyId" in row && row.kind !== "access_ip")
        expect(row.familyId, `${name} 의 새 줄`).toBe(me.familyId);
  }
  // 요청자는 자기가 붙인 별명과 그 집의 id 를 본다. 아이의 이름과 글은 보지 않는다
  const traces = tracesOf(other).filter(
    (trace) =>
      !isTending || (trace !== other.label && trace !== other.familyId),
  );
  const had = new Set(Object.values(before).flatMap((rows) => linesOf(rows)));
  const saved = Object.entries(after)
    .filter(([name]) => !SHARED.includes(name) && !may.includes(name))
    .flatMap(([, rows]) => linesOf(rows).filter((line) => !had.has(line)))
    .join("\n");
  for (const text of [out, sent, saved])
    expect(traces.filter((trace) => text.includes(trace))).toEqual([]);
}
/** 답과 바뀐 표를 한 줄로 적는다. 자기 것을 보낸 때와 다른지 본다. */
const signOf = ({ out, sent, after }: Run) =>
  JSON.stringify([
    out,
    sent,
    Object.keys(after).filter(
      (name) =>
        JSON.stringify(linesOf(after[name] ?? [])) !==
        JSON.stringify(linesOf(before[name] ?? [])),
    ),
  ]);

// ── 준비 ──

/** 아무도 부르지 않는 셋째 집. '초대받은 집 모두'를 건드리는 실수는 초대받은 집이 둘이어야 보인다. */
async function bystander(): Promise<void> {
  const [row] = await db
    .insert(families)
    .values({
      label: "지켜보는집",
      status: "active",
      codeLookup: "지켜보는집-코드",
      createdAt: NOW,
    })
    .returning();
  if (!row) throw new Error("셋째 집을 넣지 못했다");
  const familyId = row.id;
  const profileId = await addChild(db, {
    displayName: "셋째집아이",
    englishName: "Robin",
    startLevels: { reading: 1 },
    familyId,
  });
  await db
    .insert(familyConsents)
    .values({ familyId, noticeVersion: CONSENT_VERSION, agreedAt: NOW });
  await db.insert(parentAlerts).values({
    familyId,
    profileId,
    kind: "mic_unavailable",
    value: {},
    learningDay: TODAY,
    createdAt: NOW,
  });
}

beforeAll(async () => {
  google = createFakeGoogle();
  talk = await setupChildrenDb();
  db = talk.db;
  stage.db = db;
  // 앱 전체에 PIN 하나이던 색인은 마이그레이션 0017 이 없앤다
  await db.execute("DROP INDEX IF EXISTS parent_auth_one_pin_unique");
  await emptyHousehold(db);
  await db.delete(familyConsents);
  await seedSettings(
    db,
    Object.entries({
      "family.invites_open": true,
      "family.invite_days": 14,
      "family.recovery_hours": 24,
    }).map(([key, value]) => ({ key, scope: "household" as const, value })),
  );
  await insertTeachSpeakingLesson(db);
  // 아이를 하나 더 더할 자리를 둔다
  await setHouseholdSetting(db, "profile.max_count", 4);
  lessonId = (await lessonOf(db, "reading")).id;
  writingLessonId = (await lessonOf(db, "writing", COMPOSITION_LEVEL)).id;
  const tutorLessonId = await insertLesson(db);
  await db
    .update(lessons)
    .set({ content: contentOf("six-story") })
    .where(eq(lessons.id, tutorLessonId));
  home = await furnish(db, HOME_SEAT, tutorLessonId);
  guest = await furnish(db, GUEST_SEAT, tutorLessonId);
  await bystander();
  before = await dump(db);
}, 120_000);
afterAll(async () => {
  await talk?.testDb.drop();
});
beforeEach(() => {
  vi.stubEnv("GOOGLE_TTS_KEY", google.credentialsJson);
  vi.stubGlobal("fetch", google.fetch);
  errors = vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => {
  jar.closed = false;
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const WAYS = [
  ["초대받은 집이 우리 집의 것을", () => [guest, home]],
  ["우리 집이 초대받은 집의 것을", () => [home, guest]],
] as const;

describe("시험이 비어 있지 않다", () => {
  it("아이 · 수업 · 가족에 닿는 모든 표에 두 집의 줄이 있다", () => {
    expect(personal.length).toBeGreaterThan(20);
    for (const [name, rows] of Object.entries(before))
      if (
        personal.some(
          (table) =>
            (table as unknown as Record<symbol, string>)[
              Symbol.for("drizzle:Name")
            ] === name,
        )
      )
        for (const house of [home, guest])
          expect(rows.filter(touches(house.ids)).length, name).toBeGreaterThan(
            0,
          );
  });

  it("앱의 모든 서버 액션과 끝점이 표에 있고, 없어진 것은 표에도 없다", () => {
    expect(Object.keys(ACTIONS).sort()).toEqual([...actions.keys()].sort());
    expect(Object.keys(ENDPOINTS).sort()).toEqual([...endpoints.keys()].sort());
  });

  it("주소에 칸이 있는 쪽은 그 칸에 넣을 값이 있다", () => {
    expect(pages.length).toBeGreaterThan(20);
    for (const path of pages) {
      const slot = slotOf(path);
      if (slot) expect(Object.keys(PARAMS), path).toContain(slot);
    }
    for (const path of [...Object.keys(SKIPPED_PAGES), ...HOME_ONLY_PAGES])
      expect(pages).toContain(path);
  });
});

const CALLS = [
  ...Object.entries({ ...ACTIONS, ...MORE_ACTIONS }).map(
    ([title, one]) => [title, one, "action"] as const,
  ),
  ...Object.entries({ ...ENDPOINTS, ...MORE_ENDPOINTS }).map(
    ([title, one]) => [title, one, "endpoint"] as const,
  ),
];
async function callOf(title: string, kind: "action" | "endpoint") {
  const name = title.split(" · ")[0] ?? "";
  const path = (kind === "action" ? actions : endpoints).get(name) ?? "";
  const exported = kind === "action" ? name : (name.split(" ")[0] ?? "");
  return (await load(path))[exported] as Call;
}

describe.each(WAYS)("%s 부른다", (_, housesOf) => {
  it.each(CALLS)("%s", async (title, one, kind) => {
    const [me, other] = housesOf();
    const call = await callOf(title, kind);
    const isHomeOnly = one.homeOnly === true;
    const guard = {
      may: me.isHome ? one.homeMay : [],
      isTending: isHomeOnly && me.isHome,
    };
    const child = me[one.as ?? "child"];
    for (const send of [...one.send, ...(one.quiet ?? [])]) {
      const attack = await run(me, async () => send(call, other, me), {
        child,
      });
      expectApart(me, other, attack, guard);
      // 지금 아이의 쿠키까지 다른 집의 아이로 바꾼다
      const forged = await run(me, async () => send(call, other, me), {
        forge: other,
      });
      expectApart(me, other, forged, guard);
      // 자기 것을 보내면 다르게 답한다. 같으면 위의 거절은 아무것도 보지 않은 것이다
      const own = await run(me, async () => send(call, me, me), { child });
      expectApart(me, other, own, {
        ...guard,
        unowned: one.ownMay,
      });
      if (isHomeOnly && !me.isHome)
        for (const { out } of [attack, forged, own])
          expect(out).toBe("신호: 없는 주소");
      else if (
        one.send.includes(send) &&
        !one.alone &&
        !(one.homeRefused && me.isHome)
      )
        expect(signOf(attack)).not.toBe(signOf(own));
      // 다른 집에 아무 기록이 없어도 답이 같다. 다르면 다른 집의 수가 섞인 것이다
      if (!isHomeOnly && !one.isFresh) {
        const again = (options: Options) =>
          run(me, async () => send(call, me, me), { child, ...options });
        const lone = await again({ isAlone: true });
        expect(steady(own, me)).toBe(steady(lone, me));
        const bare = await again({ isBare: true });
        expectApart(me, other, bare, { ...guard, unowned: one.ownMay });
        const loneBare = await again({ isBare: true, isAlone: true });
        expect(steady(bare, me)).toBe(steady(loneBare, me));
      }
    }
  });

  it.each(pages.filter((path) => !(path in SKIPPED_PAGES)))(
    "%s",
    async (path) => {
      const [me, other] = housesOf();
      const Page = (await load(path)).default as Call;
      const paramsOf = paramsFor(path);
      const isHomeOnly = HOME_ONLY_PAGES.includes(path);
      const open = async (of: House, options: Options = {}) => {
        const runs: Run[] = [];
        for (const params of paramsOf?.(of) ?? [{}])
          runs.push(
            await run(
              me,
              async () =>
                treeText(
                  await Page({
                    params: Promise.resolve(params),
                    searchParams: Promise.resolve({}),
                  }),
                ),
              options,
            ),
          );
        if (options.isAlone) return runs;
        for (const one of runs)
          expectApart(me, other, one, { isTending: isHomeOnly && me.isHome });
        return runs;
      };
      const attack = await open(other);
      await open(other, { forge: other });
      const own = [
        ...(await open(me)),
        ...(await open(me, { child: me.sibling })),
        ...(await open(me, { child: me.third })),
      ];
      if (isHomeOnly && !me.isHome)
        for (const { out } of own) expect(out).toBe("신호: 없는 주소");
      const texts = own.map(({ out }) => out);
      if (!isHomeOnly)
        // 다른 집에 아무 기록이 없어도 보이는 것이 같다. 다르면 다른 집의 것이 섞인 것이다
        for (const options of [
          { child: me.child },
          { child: me.sibling },
          { child: me.third },
          { child: me.child, isBare: true as const },
        ]) {
          const both = await open(me, options);
          const lone = await open(me, { ...options, isAlone: true });
          expect(both.map((one) => steady(one, me))).toEqual(
            lone.map((one) => steady(one, me)),
          );
        }
      // 조각 하나가 실패해 빈 채로 보인 것을 '새지 않았다'로 세지 않는다
      expect(own.flatMap(({ logs }) => logs)).toEqual([]);
      expect(texts.some((text) => !text.startsWith("신호: "))).toBe(
        !MOVES_ON.includes(path) && !(isHomeOnly && !me.isHome),
      );
      // 다른 집의 주소로는 열리지 않는다. 영역은 집마다 같다
      if (paramsOf && slotOf(path) !== "[area]")
        for (const { out } of attack) expect(out).toBe("신호: 없는 주소");
      if (!NO_FAMILY_TEXT.includes(path) && !(isHomeOnly && !me.isHome))
        expect(texts.join()).toContain(me.mark);
    },
  );
});

describe("따로 보는 것", () => {
  it.each(WAYS)(
    "%s 읽어 주기에 보내면 합성하지 않고, 자기 수업이면 비용을 자기 집 앞으로 적는다",
    async (_, housesOf) => {
      const [me, other] = housesOf();
      const speakRoute = (await load("src/app/api/tts/speak/route.ts"))
        .POST as Call;
      const had = new Set((before.tts_calls ?? []).map((row) => row.id));
      const speak = async (of: House) => {
        const { out, after } = await run(me, async () =>
          speakRoute(post({ ...SPEAK, sessionId: of.on.talk })),
        );
        return {
          status: out.slice(0, 3),
          calls: google.synthCalls.length,
          made: (after.tts_calls ?? []).filter((row) => !had.has(row.id)),
        };
      };
      expect(await speak(other)).toEqual({ status: "403", calls: 0, made: [] });
      expect(await speak(me)).toMatchObject({
        status: "200",
        calls: 1,
        made: [
          {
            familyId: me.familyId,
            profileId: me.child,
            sessionId: me.on.talk,
          },
        ],
      });
    },
  );

  it.each(WAYS)(
    "%s 부모 화면의 쿠키로 열려고 하면 모두 PIN 화면으로 간다",
    async (_, housesOf) => {
      const [me, other] = housesOf();
      const thief = {
        ...me,
        cookies: { ...me.cookies, parent: other.cookies.parent },
      };
      const DOOR = ["openParentDoor", "resetParentPin", "closeParentDoor"];
      const behind = [...actions].filter(
        ([name, path]) =>
          /\/parent-[\w-]+\.ts$/.test(path) && !DOOR.includes(name),
      );
      expect(behind.length).toBeGreaterThan(20);
      for (const [name, path] of behind) {
        const call = (await load(path))[name] as Call;
        for (const send of ACTIONS[name]?.send ?? []) {
          const one = await run(thief, async () => send(call, me, me));
          expect(one.out, name).toBe("신호: 이동 /parent");
          expect(one.after).toEqual(before);
        }
      }
      for (const path of pages.filter((p) => p.includes("/parent/"))) {
        const Page = (await load(path)).default as Call;
        const params = PARAMS[slotOf(path) ?? ""]?.(me)[0] ?? {};
        const { out } = await run(thief, async () =>
          treeText(await Page({ params: Promise.resolve(params) })),
        );
        expect(out.includes(me.mark), path).toBe(false);
        if (path !== "src/app/(parent)/parent/page.tsx")
          expect(out, path).toBe("신호: 이동 /parent");
      }
    },
  );

  it.each(WAYS)(
    "%s 그린 화면에서 부모가 누르면 PIN 이 맞아도 어느 집도 바뀌지 않는다",
    async (_, housesOf) => {
      const [me, other] = housesOf();
      const agreed = {
        version: CONSENT_VERSION,
        guardian: true,
        abroad: true,
      };
      const path = "src/server/actions/parent-family-self.ts";
      const sends: Record<string, (call: Call, screen: unknown) => unknown> = {
        agreeAsParent: (call, screen) => call(agreed, screen),
        changeOwnCode: (call, screen) => call(NEW_CODE, screen),
        renewRecoveryAsParent: (call, screen) => call(me.pin, screen),
      };
      expect(Object.keys(sends).sort()).toEqual(
        [...actions]
          .filter(([, at]) => at === path)
          .map(([name]) => name)
          .sort(),
      );
      for (const [name, send] of Object.entries(sends)) {
        const call = (await load(path))[name] as Call;
        // 화면의 집을 보내지 않은 때도 같다
        for (const screen of [other.familyId, undefined]) {
          const { out, sent, after } = await run(me, async () =>
            send(call, screen),
          );
          expect(JSON.parse(out), name).toMatchObject({ ok: false });
          expect(after, name).toEqual(before);
          expect(sent, name).toBe("[[],[]][]");
        }
        const own = await run(me, async () => send(call, me.familyId));
        // 우리 집은 동의를 받지 않는다. 초대받은 집은 이미 동의한 판이라 줄이 늘지 않는다
        const isConsent = name === "agreeAsParent";
        expect(JSON.parse(own.out), name).toMatchObject(
          isConsent && me.isHome
            ? { ok: false, reason: "invalid" }
            : { ok: true },
        );
        if (!isConsent) expect(own.after, name).not.toEqual(before);
        expectApart(me, other, own);
      }
    },
  );

  it("모두 부른 뒤에도 DB 는 처음 그대로다", async () => {
    expect(await dump(db)).toEqual(before);
    expect(await db.$count(families)).toBe(3);
  });
});
