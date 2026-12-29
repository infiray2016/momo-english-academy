// 쓰기 종이에 글이 함께 놓이는가의 시험(요청 22). 가짜 선생님으로만 돌고, 네트워크를 쓰지 않는다.
import { afterEach, describe, expect, it } from "vitest";
import type { LiveAct, LiveView } from "@/core/tutor/reading/contract";
import { inBasePack } from "../fixtures/tutor/engine/base-pack";
import { liveWireOf } from "../fixtures/tutor/engine/fake-teacher";
import { fakeStage } from "../fixtures/tutor/engine/fake-wire";
import { STORY } from "../fixtures/tutor/engine/past-material";
import {
  at,
  type Body,
  closeAll,
  fitting,
  serve,
  step,
} from "../fixtures/tutor/engine/testkit";

inBasePack();

afterEach(closeAll);

type Wire = ReturnType<typeof liveWireOf>;
type Lesson = Awaited<ReturnType<typeof serve>>;
/** no 번째 차례에 선생님에게 보낸 글. */
const toldAt = ({ calls }: Lesson, no: number) =>
  (calls[no - 1]?.body as Body | undefined)?.messages.at(-1)?.content ?? "";
/** 차례마다 정해 둔 응답을 내는 수업을 열고, 활동을 하나씩 하며 나아간다. */
async function lessonOf(...replies: Wire[]) {
  const s = await serve({}, { answer: ({ step: no }) => replies[no - 1] });
  let view = await s.start();
  const go = async (act: LiveAct = fitting(view)) => {
    view = (await step(s, act)).after;
    return view;
  };
  return { s, go, view: () => view };
}
const put = (id: string) => liveWireOf({ useMaterial: id });
const writeOn = (promptKo: string) =>
  liveWireOf({ stage: { kind: "write", taskKo: null, write: { promptKo } } });
const talk = (view: LiveView): LiveAct => ({
  kind: "talk",
  text: "왜요?",
  ...at(view),
});
const DOG = {
  title: "My Dog",
  sentences: [
    { id: "s1", en: "My dog runs fast.", ko: "우리 개는 빨리 달려요." },
    { id: "s2", en: "He likes the park.", ko: "우리 개는 공원을 좋아해요." },
  ],
  glossary: [{ en: "park", ko: "공원" }],
};
const newStory = liveWireOf({ stage: fakeStage("story", DOG) });

describe("쓰기 활동의 책상에 놓이는 글", () => {
  it("준비된 쓰기(m7 · m13 · m15)와 선생님이 만든 쓰기에 오늘 글이 함께 놓인다", async () => {
    const { go } = await lessonOf(
      put("m7"),
      put("m13"),
      put("m15"),
      writeOn("고양이는 아침에 무엇을 해요?"),
      liveWireOf({}),
    );
    for (const id of ["m7", "m13", "m15", "t1"])
      expect((await go()).desk).toMatchObject({ id, story: STORY });
    // 지나온 종이에도 같은 글이 남는다
    const { trail } = await go();
    expect(trail.slice(1).map((t) => t.desk.story)).toEqual(
      Array(4).fill(STORY),
    );
  });
  it("앞 책상에 글이 없었어도 놓인다", async () => {
    const { go } = await lessonOf(put("m5"), put("m7"));
    expect((await go()).desk?.story).toBeNull();
    expect((await go()).desk?.story).toEqual(STORY);
  });
  it("새 글을 낸 뒤에는 그 글이 놓이고, 바뀐 쓰기를 앱이 다시 놓지 않는다", async () => {
    const { go, view } = await lessonOf(
      put("m7"),
      newStory,
      liveWireOf({}),
      writeOn("개는 무엇을 해요?"),
    );
    expect((await go()).desk?.story).toEqual(STORY);
    expect((await go(talk(view()))).desk).toMatchObject({ id: "t1" });
    expect(await go()).toMatchObject({
      desk: { id: "t1", story: DOG },
      deskIsBack: false,
    });
    expect((await go()).desk).toMatchObject({
      stage: { kind: "write" },
      story: DOG,
    });
  });
  it("응답 없이 이어 갈 때도 앱은 바뀐 쓰기를 다시 놓지 않고, 선생님이 다시 올리면 글이 함께 놓인다", async () => {
    const { s, go, view } = await lessonOf(put("m7"), put("m5"), put("m7"));
    await go();
    await go(talk(view()));
    await s.plan(view(), "failAll");
    const stalled = await go();
    expect(stalled.phase).toBe("stalled");
    const skipped = await s.hold("skip", stalled);
    expect(skipped.desk?.id).toBe("m5");
    expect((await step(s, talk(skipped))).after.desk).toMatchObject({
      id: "m7",
      story: STORY,
    });
  });
});

describe("글이 놓인 쓰기 종이의 사실", () => {
  it("선생님이 짚은 문장이 쓰기 종이에 그려지고, 그려지지 않았다고 알리지 않는다", async () => {
    const point = { sentenceId: "s5", word: null };
    const { s, go } = await lessonOf(
      liveWireOf({ useMaterial: "m7", point }),
      liveWireOf({}),
    );
    expect((await go()).point).toEqual(point);
    await go();
    expect(toldAt(s, 2)).toContain("m7(write)");
    expect(toldAt(s, 2)).not.toContain("그려지지 않았다");
  });
  it("글을 그대로 옮겨 써도 제 말이라고 알리지 않고, 기록에는 보인 글과 같다고 남는다", async () => {
    const { s, go, view } = await lessonOf(put("m7"), liveWireOf({}));
    await go();
    const text = "He takes the bus to school.";
    await go({ kind: "write", text, seconds: 1, ...at(view()) });
    const told = toldAt(s, 2);
    expect(told).toContain(`아이가 이렇게 썼다: "${text}"`);
    expect(told).not.toMatch(/제 말|자기 말|스스로/);
    const { recap } = await s.end(view());
    const { written } = recap?.items.at(-1) ?? {};
    // 쓰기 종이에 함께 놓인 글은 쓸 때 보이던 글이다
    expect(written?.match).toBe("now");
    expect(written?.at).toMatchObject({ from: "paper", deskId: "m7", text });
  });
});
