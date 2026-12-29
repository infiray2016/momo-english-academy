// 흘려 받는 도중의 글에서 닫힌 말만 읽는다. 화면에는 이 말만 먼저 나간다.
import { describe, expect, it } from "vitest";
import { engine } from "@/core/tutor/reading/engine";
import { liveWireOf } from "../fixtures/tutor/engine/fake-teacher";
import { seedSource } from "../fixtures/tutor/engine/seed-lesson";

const source = seedSource("six-story");
const FIRST = { talkKo: '"네" 하고 } 말해요.', en: "", meaningKo: "" };
const SECOND = { talkKo: "둘째 줄이에요.", en: "", meaningKo: "" };
const { say, ...rest } = liveWireOf({ lines: [FIRST, SECOND] });
// 속으로 적는 칸에 규격과 닮은 글이 들어 있어도 속지 않는다
const inner = {
  ...rest,
  read: { ...rest.read, guessKo: '"say":[{"talkKo":"아니에요"}]' },
};

describe("닫힌 말", () => {
  it.each([
    ["앞", JSON.stringify({ say, ...inner })],
    ["뒤", JSON.stringify({ ...inner, say })],
  ])("say 가 %s에 있어도 줄이 닫힌 글자에서 처음 나온다", (_, text) => {
    const ends = [FIRST, SECOND].map(
      (line) =>
        text.indexOf(JSON.stringify(line)) + JSON.stringify(line).length,
    );
    for (let n = 0; n <= text.length; n++)
      expect(
        engine
          .linesOf(source, text.slice(0, n))
          .map((l) => l.type === "talk" && l.ko),
      ).toEqual(
        [FIRST, SECOND]
          .filter((_, i) => n >= (ends[i] ?? 0))
          .map((l) => l.talkKo),
      );
  });
  it("say 가 비었거나 없으면 아무것도 나오지 않는다", () => {
    for (const text of [
      "",
      '{"say":[],"read":{"a":[{}]},"b":[{}]}',
      '{"read":{"say":[{"talkKo":"a","en":"","meaningKo":""}]}}',
    ])
      expect(engine.linesOf(source, text)).toEqual([]);
  });
});
