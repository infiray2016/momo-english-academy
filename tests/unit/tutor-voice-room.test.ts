// 소리와 듣기가 교실에 그려진 꼴. 교실(classroom.tsx)과 머리 줄(room.tsx)은 화면의 파일이다.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Classroom } from "@/components/tutor/classroom";
import { initialState } from "@/components/tutor/lesson-state";
import { papersOf, topPaper } from "@/components/tutor/papers";
import { type SoundSwitch, TopLine } from "@/components/tutor/room";
import type { Lesson } from "@/components/tutor/use-lesson";
import { type Listening, NOT_YET } from "@/components/tutor/voice/read-first";
import type { NowReading } from "@/components/tutor/voice/voice-player";
import type { LiveSay, LiveView } from "@/core/tutor/reading/contract";
import {
  answerOf,
  deskOf,
  stepOf,
  viewOf,
} from "../fixtures/tutor/voice/views";

/** 교실을 글로 그릴 때 끼우는 값: 읽는 것 · 배치 · 말이 다 나왔는가. */
const at = vi.hoisted(() => ({
  playing: null as string | null,
  now: null as NowReading | null,
  layout: "port",
}));
vi.mock("@/components/tutor/voice/speech", async (load) => ({
  ...(await load<object>()),
  useIsSoundOn: () => true,
  useCanHear: () => true,
  useSpeech: () => ({ playing: at.playing }),
  useNowReading: () => at.now,
}));
vi.mock("@/components/tutor/room", async (load) => ({
  ...(await load<object>()),
  useRoomSize: () => ({ layout: at.layout, isShort: false }),
}));
vi.mock("@/components/tutor/voice/use-live-saying", () => ({
  useLiveSaying: (_: number, count: number) => ({
    count,
    isDone: true,
    skip: () => undefined,
  }),
}));
const drawn = (over: Partial<LiveView>) => {
  const view = viewOf(over);
  const nothing = () => undefined;
  return renderToStaticMarkup(
    createElement(Classroom, {
      view,
      lesson: {
        state: { ...initialState, view },
        dispatch: nothing,
        seconds: () => 0,
      } as unknown as Lesson,
      sound: { isOn: true, toggle: nothing },
    }),
  );
};

const readFirst = { afterKo: "여기까지가 오늘 글이에요." };
const say: LiveSay[] = [
  { type: "talk", ko: "'계속해요'를 누르면 처음부터 읽어 줄게요." },
];
const mainKo = (html: string) =>
  /<button[^>]*data-main=""[^>]*>([^<]*)</.exec(html)?.[1] ?? null;

const lesson: LiveView["lesson"] = {
  id: "six-story",
  titleKo: "글",
  genreKo: "이야기",
  level: 6,
  goalKo: "목표",
  paragraphStarts: { m1: ["s1"] },
  practiceKo: { same: "", new: "" },
};

describe("교실의 큰 단추", () => {
  it("듣기 전에는 '계속해요'이고 선생님의 첫말이 그대로 보인다", () => {
    const html = drawn({ say, readFirst });
    expect(mainKo(html)).toBe("계속해요");
    expect(html).toContain("처음부터 읽어 줄게요");
    expect(html).not.toContain(readFirst.afterKo);
  });
  it("틀린 답이 골라져 있는 동안 큰 단추가 '다시 골라 봐요'이고 누를 수 있다", () => {
    const desk = deskOf("m2");
    const over = {
      say,
      desk,
      trail: [
        {
          ...stepOf(1, desk, answerOf("걸어서"), { mark: "wrong" as const }),
          desk,
        },
      ],
    };
    const html = drawn({ ...over, lesson });
    expect(mainKo(html)).toBe("다시 골라 봐요");
    expect(html).not.toMatch(/data-main=""[^>]*disabled/);
  });
});

const talk = (ko: string): LiveSay => ({ type: "talk", ko });
const line = (en: string): LiveSay => ({
  type: "sentence",
  en,
  meaningKo: "형은 일찍 일어나요.",
  meaningFrom: "material",
});
const ko = (text: string) => ({ text, lang: "ko" }) as const;

describe("설명을 듣다가 새로 고친 교실", () => {
  const story = {
    title: "Two",
    sentences: [
      { id: "s1", en: "One.", ko: "하나예요." },
      { id: "s2", en: "Two.", ko: "둘이에요." },
    ],
    glossary: [],
  };
  const view = { say, readFirst, lesson, desk: deskOf("m1", { story }) };
  const key = topPaper(papersOf(viewOf(view)))?.key;
  /** 이 기기에 남은 것이 있는 채로 교실을 그린다. */
  const reopened = (over: Partial<Listening>) => {
    const now = { ...NOT_YET, isReading: true, total: 2, ...over };
    const kept = JSON.stringify([["live-1", { [`teach:${key}`]: now }]]);
    vi.stubGlobal("window", { localStorage: { getItem: () => kept } });
    const html = drawn(view);
    vi.unstubAllGlobals();
    return html;
  };

  it("듣던 문장의 말과 '이어서 들을래요' · '문제 풀래요'가 보인다", () => {
    const html = reopened({ at: 1, played: 1, meant: 1 });
    expect(mainKo(html)).toBe("이어서 들을래요");
    expect(html).toContain("문제 풀래요");
    expect(html).toContain("둘이에요.");
  });
  it("끝까지 들었으면 다 들은 뒤의 말과 '계속해요'가 보인다", () => {
    const after = { ko: readFirst.afterKo, turn: 0 };
    const html = reopened({
      isReading: false,
      isOver: true,
      at: 2,
      played: 2,
      meant: 2,
      after,
    });
    expect(mainKo(html)).toBe("계속해요");
    expect(html).toContain(readFirst.afterKo);
    expect(html).not.toContain("문제 풀래요");
  });
});

describe("줄인 동안의 말풍선", () => {
  const say: LiveSay[] = [
    line("My brother wakes up early."),
    talk("형은 일찍 일어나요."),
    line("He drinks milk."),
    talk("우유를 마셔요."),
  ];
  const view = viewOf({ desk: deskOf("m2"), say });
  const roomOf = (over: Partial<typeof at>) => {
    Object.assign(at, over);
    const html = drawn(view);
    const partOf = (name: string) =>
      new RegExp(`class="${name}"[^>]*>(.*?)</div>`, "s").exec(html)?.[1] ?? "";
    return {
      html,
      bubble: partOf("bubble-text"),
      foot: partOf("bubble-foot"),
    };
  };
  beforeEach(() => {
    Object.assign(at, { playing: null, now: null, layout: "port" });
  });
  const playing = `say:${view.turn}`;

  it("읽는 줄까지만 적고, 말이 다 나온 뒤에도 '끝까지 보기'가 남는다", () => {
    for (const layout of ["port", "phone"]) {
      // 첫 줄이 영어뿐이어도 그 단추가 있다
      const { html, bubble, foot } = roomOf({ playing, layout });
      expect(bubble).toContain("My brother wakes up early.");
      expect(bubble).not.toContain("형은 일찍 일어나요.</p>");
      expect(foot).toContain("말을 끝까지 보기");
      expect(html).not.toContain("뒤의 말");
      // 아이가 누를 수 있는 때는 그대로다
      expect(html).toMatch(/class="ask-button"[^>]*>/);
      expect(html).not.toMatch(/class="ask-button"[^>]*disabled/);
    }
  });
  it("끝 줄을 읽거나 읽지 않거나 가로 화면이면 줄이지 않는다", () => {
    const now = { key: playing, ...ko("우유를 마셔요.") };
    for (const over of [{ playing, now }, {}, { playing, layout: "land" }]) {
      Object.assign(at, { playing: null, now: null, layout: "port" });
      const { bubble, foot } = roomOf(over);
      expect(bubble).toContain("우유를 마셔요.");
      expect(foot).not.toContain("말을 끝까지 보기");
    }
  });
});

const lineOf = (sound: Omit<SoundSwitch, "toggle">) =>
  renderToStaticMarkup(
    createElement(TopLine, {
      goalKo: "목표",
      nowKo: "이야기 읽기",
      past: [],
      isFolded: false,
      sound: { ...sound, toggle: () => undefined },
      onPick: () => undefined,
    }),
  );
const FAILED_KO = "소리가 안 나와요. 글은 그대로 볼 수 있어요.";

describe("소리가 나지 않는다는 알림", () => {
  it("소리가 켜져 있을 때 소리 단추 옆에 보인다", () => {
    const html = lineOf({ isOn: true, noticeKo: FAILED_KO });
    expect(html).toContain(FAILED_KO);
    expect(html).toContain('role="status">소리가');
  });
  it("소리를 껐거나 알릴 것이 없으면 두지 않는다", () => {
    for (const sound of [
      { isOn: false, noticeKo: FAILED_KO },
      { isOn: true, noticeKo: null },
      { isOn: true },
    ])
      expect(lineOf(sound)).not.toContain("sound-hint");
  });
});
