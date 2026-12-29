import { describe, expect, it } from "vitest";
import {
  type Follow,
  followOf,
  readingLineOf,
  seatLinesOf,
  seatSayOf,
  toldSayOf,
} from "@/components/tutor/voice/follow-reading";
import type { NowReading } from "@/components/tutor/voice/voice-player";
import type { LiveSay } from "@/core/tutor/reading/contract";

const talk = (ko: string): LiveSay => ({ type: "talk", ko });
const line = (en: string): LiveSay => ({
  type: "sentence",
  en,
  meaningKo: "형은 일찍 일어나요.",
  meaningFrom: "material",
});
const ko = (text: string) => ({ text, lang: "ko" }) as const;
const en = (text: string) => ({ text, lang: "en" }) as const;

describe("지금 읽는 토막이 든 줄", () => {
  const say = [
    talk("좋아요. 첫 문장을 읽어 줄게요."),
    line("My brother wakes up early."),
    talk("형은 일찍 일어나요. wakes up 은 일어난다는 말이에요."),
    line("My brother wakes up early."),
    talk("좋아요. 준비되면 '계속해요'를 눌러요."),
  ];
  it("한국어 줄은 그 문장이 든 줄이고, 영어는 그 문장의 줄이다", () => {
    expect(readingLineOf(say, ko("첫 문장을 읽어 줄게요."), 0)).toBe(0);
    expect(readingLineOf(say, en("My brother wakes up early."), 0)).toBe(1);
    const second = ko("wakes up 은 일어난다는 말이에요.");
    expect(readingLineOf(say, second, 2)).toBe(2);
  });
  it("같은 글이 여러 줄에 있으면 읽던 줄부터 찾는다", () => {
    expect(readingLineOf(say, en("My brother wakes up early."), 2)).toBe(3);
    expect(readingLineOf(say, ko("좋아요."), 0)).toBe(0);
    expect(readingLineOf(say, ko("좋아요."), 3)).toBe(4);
    // 뒤에 없으면 앞에서 찾는다
    expect(readingLineOf(say, ko("첫 문장을 읽어 줄게요."), 3)).toBe(0);
  });
  it("영어 줄의 뜻은 읽지 않으므로 그 줄로 보지 않고, 없는 글이면 null 이다", () => {
    expect(readingLineOf(say, ko("형은 일찍 일어나요."), 0)).toBe(2);
    expect(readingLineOf(say, en("He runs."), 0)).toBeNull();
    expect(readingLineOf([], ko("좋아요."), 0)).toBeNull();
  });
});

describe("말풍선에 넘길 줄", () => {
  const lines = ["0", "1", "2", "3", "4", "5", "6"];
  /** 시안의 말풍선이 받은 줄에서 끝의 keep 줄만 보인 것. */
  const shownBy = (
    keep: number,
    at: Parameters<typeof seatLinesOf>[1],
  ): string[] => lines.slice(0, seatLinesOf(lines.length, at)).slice(-keep);

  it("세로 화면은 읽는 줄과 그 앞줄을, 휴대폰은 읽는 줄 하나를 보인다", () => {
    const port = { layout: "port", focus: "read" } as const;
    expect(shownBy(2, { ...port, line: 0 })).toEqual(["0"]);
    expect(shownBy(2, { ...port, line: 3 })).toEqual(["2", "3"]);
    const phone = { layout: "phone", focus: "write" } as const;
    expect(shownBy(1, { ...phone, line: 0 })).toEqual(["0"]);
    expect(shownBy(1, { ...phone, line: 6 })).toEqual(["6"]);
  });
  it("읽지 않으면 끝 줄이 보인다", () => {
    for (const layout of ["port", "phone"] as const)
      expect(shownBy(1, { layout, focus: "read", line: null })).toEqual(["6"]);
  });
  it("가로 화면과 쓰기 칸이 열린 화면에는 모두 넘긴다", () => {
    expect(seatLinesOf(7, { layout: "land", focus: "read", line: 2 })).toBe(7);
    expect(seatLinesOf(7, { layout: "port", focus: "ask", line: 2 })).toBe(7);
  });
  it("앱이 한 문장씩 가르치는 동안에는 가로 화면에서도 말하는 데까지만 나온다", () => {
    const land = { layout: "land", focus: "read", isTeaching: true } as const;
    expect(seatLinesOf(3, { ...land, line: 0 })).toBe(1);
    expect(seatLinesOf(3, { ...land, line: 2 })).toBe(3);
    // 멈춘 동안에는 그 문장의 말을 모두 보인다
    expect(seatLinesOf(3, { ...land, line: null })).toBe(3);
  });
  it("받은 줄보다 많이 넘기지 않는다", () => {
    expect(seatLinesOf(0, { layout: "port", focus: "read", line: 0 })).toBe(0);
  });
});

describe("따라갈 줄", () => {
  const say = [
    talk("첫 문장을 읽어 줄게요."),
    line("My brother wakes up early."),
    talk("형은 일찍 일어나요."),
    line("He drinks milk."),
  ];
  const idle: Follow = { playing: null, line: null, isWhole: false };
  const reading = (part: ReturnType<typeof ko | typeof en>) => ({
    key: "say:3",
    ...part,
  });
  const next = (
    was: Follow,
    playing: string | null,
    now: NowReading | null = null,
    isNarrow = true,
  ) => followOf(was, { playing, reading: now, no: 3, say, isNarrow });

  it("이 차례의 읽기가 시작됐으면 첫 소리가 나기 전에도 첫 줄이다", () => {
    expect(next(idle, "say:3").line).toBe(0);
    // 다른 차례의 읽기이거나, 말이 모두 남는 가로 화면이면 아니다
    expect(next(idle, "say:2").line).toBeNull();
    expect(next(idle, "say:3", null, false).line).toBeNull();
  });
  it("소리가 나면 그 줄을 따라가고, 끝나면 없다", () => {
    const now = next(
      next(idle, "say:3"),
      "say:3",
      reading(en("He drinks milk.")),
    );
    expect(now.line).toBe(3);
    expect(next(now, null)).toEqual(idle);
  });
  it("영어 카드의 소리가 나는 동안에는 누르기 전에 읽던 줄 그대로다", () => {
    const was = next(idle, "say:3", reading(ko("형은 일찍 일어나요.")));
    const tapped = next(was, "line:3:1");
    expect(tapped.line).toBe(2);
    // 그 카드의 소리가 나기 시작한 뒤에도, 이어서 다른 카드를 눌러도 같다
    const now = { key: "line:3:1", ...en("My brother wakes up early.") };
    expect(next(tapped, "line:3:1", now)).toEqual(tapped);
    expect(next(tapped, "line:3:3").line).toBe(2);
    expect(next(tapped, null).line).toBeNull();
  });
  it("카드를 눌러도 보이던 줄이 사라지지 않는다", () => {
    const shown = ({ line }: Follow) =>
      seatLinesOf(say.length, { layout: "port", focus: "read", line });
    for (const part of [ko("형은 일찍 일어나요."), en("He drinks milk.")]) {
      const was = next(idle, "say:3", reading(part));
      expect(shown(next(was, "line:3:1"))).toBe(shown(was));
    }
    // 끝 줄을 읽는 중이면 줄이지 않은 채다
    const last = next(idle, "say:3", reading(en("He drinks milk.")));
    expect(shown(next(last, "line:3:1"))).toBe(say.length);
  });
  it("앱이 가르치는 동안에도 말하는 줄을 따라가고, 뜻을 말하는 동안에는 그 문장의 줄에 머문다", () => {
    const own = [
      line("He drinks milk."),
      talk("drinks 는 '마셔요'예요. s 가 붙었어요."),
      talk("milk 는 '우유'예요."),
    ];
    const follow = (
      part: ReturnType<typeof ko | typeof en> | null,
      was: Follow = idle,
    ) =>
      followOf(was, {
        playing: "all:m1",
        reading: part && { key: "all:m1", ...part },
        no: 5,
        say: own,
        isNarrow: true,
        allKey: "all:m1",
      });
    const lineOn = (part: Parameters<typeof follow>[0]) => follow(part).line;
    expect(lineOn(null)).toBe(0);
    expect(lineOn(en("He drinks milk."))).toBe(0);
    expect(lineOn(ko("그는 우유를 마셔요."))).toBe(0);
    expect(lineOn(ko("s 가 붙었어요."))).toBe(1);
    expect(lineOn(ko("milk 는 '우유'예요."))).toBe(2);
    // '끝까지 보기'를 한 번 눌렀다고 남은 문장이 모두 말을 앞질러 나오지 않는다
    const whole = { playing: "all:m1", line: 2, isWhole: true };
    expect(follow(en("He drinks milk."), whole).isWhole).toBe(false);
  });
  it("줄이지 않은 말에서 누른 줄이나, 말풍선의 것이 아닌 소리에는 줄이지 않는다", () => {
    const tapped = next(idle, "line:3:1");
    expect(tapped.line).toBeNull();
    expect(next(tapped, "line:3:1").line).toBeNull();
    const was = next(idle, "say:3", reading(ko("형은 일찍 일어나요.")));
    expect(next({ ...was, isWhole: true }, "line:3:1").line).toBeNull();
    for (const key of ["line:2:1", "line:3:9", "s1"])
      expect(next(was, key).line).toBeNull();
    expect(next(was, "line:3:1", null, false).line).toBeNull();
  });
  it("'끝까지 보기'는 그 읽기가 끝날 때까지 이어지고, 다음 읽기에서는 잊는다", () => {
    const was = { ...next(idle, "say:3"), isWhole: true };
    const later = next(was, "say:3", reading(en("He drinks milk.")));
    expect(later).toEqual({ playing: "say:3", line: 3, isWhole: true });
    expect(next(next(later, null), "say:3").isWhole).toBe(false);
  });
});

describe("가르치다가 멈춘 문장의 말", () => {
  const say: LiveSay[] = [
    { type: "sentence", en: "A.", meaningKo: "가.", meaningFrom: "material" },
    { type: "talk", ko: "첫 설명." },
    { type: "talk", ko: "둘째 설명." },
  ];
  it("말한 데까지만 남기고, 하지 않은 설명은 보이지 않는다", () => {
    expect(toldSayOf(say, { no: 7, lines: 1 }, 7)).toEqual(say.slice(0, 1));
    expect(toldSayOf(say, { no: 7, lines: 2 }, 7)).toEqual(say.slice(0, 2));
    expect(toldSayOf(say, { no: 7, lines: 3 }, 7)).toEqual(say);
  });
  it("그 문장의 말이 아직 나오기 전에 멈췄으면 영어와 뜻만 남긴다", () => {
    expect(toldSayOf(say, { no: 6, lines: 3 }, 7)).toEqual(say.slice(0, 1));
  });
});

describe("줄인 동안의 말풍선에 넘기는 줄", () => {
  const say = [
    line("My brother wakes up early."),
    talk("형은 일찍 일어나요."),
    line("He drinks milk."),
    talk("우유를 마셔요."),
  ];
  it("뒤의 줄은 빼지 않고 적지 않는 줄로 넘겨, '듣기'가 말 전체를 읽는다", () => {
    const lines = say.map((one) =>
      one.type === "talk"
        ? { ko: one.ko, en: null }
        : { ko: one.meaningKo, en: one.en },
    );
    const seat = seatSayOf(lines, 2);
    expect(seat.map(({ ko, en }) => ({ ko, en }))).toEqual(lines);
    expect(seat.map((one) => Boolean(one.slipKo))).toEqual([
      false,
      false,
      true,
      true,
    ]);
  });
});
