// 말하기 · 쓰기 듣기의 '못 들은 듣기' 규칙(13절 C292 (1) · (2) · (4) · (5)). 12-23 밤 말하기 활동 6 · 7 의 꼴(들린 글 둘 뒤 소리 없는 듣기
// 셋, 이어서 소리 없는 듣기 셋)을 순수 규칙에 넣는다. 듣기 길이(ms)는 장면을 적은 자료이고, 문턱은 시험용 설정에서 읽는다.
import { describe, expect, it } from "vitest";
import {
  type ClientListen,
  type ClientListenEntry,
  ClientListenSchema,
} from "@/core/conversation/client-listen";
import {
  finalActivityNos,
  INPUT_JSON_MAX,
  inputFitsActivity,
  parseAttemptInput,
} from "@/core/session/attempt";
import type { Activity } from "@/core/session/preview";
import {
  joinListenSummary,
  listenProgressOf,
  micGuidedNos,
  withListenSummary,
} from "@/core/speaking/listen-summary";
import {
  type HeardFacts,
  layerSilenceOf,
  repeatActionOf,
  silenceKindOf,
  silenceStreakOf,
  uncountedOutcomeOf,
} from "@/core/speaking/mic-silence";
import { type ListenOutcome, speechSettingsFrom } from "@/core/speech/listen";
import { iosHeardOf } from "@/core/tts/ios-voice";
import { testSettingValues } from "../fixtures/settings";

const values = testSettingValues();
const settings = speechSettingsFrom((key) => values[key]);
const at = { buttonMinMs: settings.deafButtonMinMs };
const NO_SPEECH: ListenOutcome = {
  kind: "error",
  code: "no-speech",
  group: "retry",
  partialText: "",
};
const heardAs = (text: string): ListenOutcome => ({
  kind: "result",
  text,
  pieces: [text],
  endedBy: "silence",
  restarts: 0,
  watchdogRestarts: 0,
});
/** 단추로 끝낸 소리 없는 듣기(audiostart 뒤 openMs 만에 누름). */
const button = (
  openMs: number,
  outcome: ListenOutcome = NO_SPEECH,
): HeardFacts => ({
  outcome,
  audioAt: 100,
  pressedAt: 100 + openMs,
  sound: false,
});

describe("못 들은 듣기 가르기(C292 (1))", () => {
  it("단추로 끝낸 듣기는 audiostart 뒤 speech.deaf_button_min_ms 를 넘고 소리 · 결과가 없을 때만 못 들은 듣기다", () => {
    expect(silenceKindOf(button(at.buttonMinMs + 1), at)).toBe("silent");
    expect(
      silenceKindOf(button(at.buttonMinMs + 1, { kind: "no-result" }), at),
    ).toBe("silent");
    expect(silenceKindOf(button(at.buttonMinMs), at)).toBe("other");
    expect(silenceKindOf(button(227), at)).toBe("other");
    expect(
      silenceKindOf({ ...button(at.buttonMinMs * 2), sound: true }, at),
    ).toBe("heard");
    expect(silenceKindOf({ ...button(9000), audioAt: undefined }, at)).toBe(
      "other",
    );
  });

  it("M-1 띠 감지에 걸렸어도 아이가 짧게 누른 듣기는 세지 않는다(회화의 iosHeardOf 와 같은 갈래)", () => {
    const deaf: ListenOutcome = { kind: "deaf", audiostartMs: 12, retries: 0 };
    for (const openMs of [0, 400, at.buttonMinMs, at.buttonMinMs + 1]) {
      const facts = button(openMs, deaf);
      const talk = iosHeardOf(
        deaf,
        { sound: false, text: false, button: true, openMs },
        at.buttonMinMs,
      );
      expect(silenceKindOf(facts, at), String(openMs)).toBe(talk);
    }
    expect(silenceKindOf(button(400, deaf), at)).toBe("other");
    // 화면에는 지금의 말소리 없음으로 간다(누름이 아무 일도 안 한 것처럼 보이지 않게)
    expect(uncountedOutcomeOf(deaf)).toEqual(NO_SPEECH);
    expect(uncountedOutcomeOf(NO_SPEECH)).toBe(NO_SPEECH);
  });

  it("띠 감지(deaf)는 못 들은 듣기, 들린 글은 들음이고, 저절로 끝난 조용함 · 끊김 · 네트워크 · 마이크를 쓸 수 없음은 지금 규칙대로 둔다", () => {
    const quiet = { sound: false, audioAt: 10 };
    expect(
      silenceKindOf(
        { ...quiet, outcome: { kind: "deaf", audiostartMs: 8, retries: 0 } },
        at,
      ),
    ).toBe("silent");
    expect(silenceKindOf({ ...quiet, outcome: heardAs("hi") }, at)).toBe(
      "heard",
    );
    expect(silenceKindOf({ ...quiet, outcome: NO_SPEECH }, at)).toBe("other");
    const others: ListenOutcome[] = [
      { kind: "interrupted", reason: "leave", partialText: "" },
      { kind: "stalled", partialText: "" },
      { kind: "error", code: "network", group: "network", partialText: "" },
      {
        kind: "error",
        code: "not-allowed",
        group: "mic-unavailable",
        partialText: "",
      },
      { kind: "error", code: "audio-capture", group: "retry", partialText: "" },
    ];
    for (const outcome of others)
      expect(silenceKindOf(button(9000, outcome), at)).toBe("other");
  });

  it("버림 층을 켜는 셈(보완 4): 띠 감지는 한 번, 단추로 끝낸 긴 무음은 이어진 둘째에 켜고, 들림은 0 으로 되돌리며 가를 수 없는 듣기는 그대로 둔다", () => {
    const deaf: ListenOutcome = { kind: "deaf", audiostartMs: 8, retries: 0 };
    expect(layerSilenceOf(0, "silent", deaf)).toEqual({ quiet: 1, arm: true });
    const one = layerSilenceOf(0, "silent", NO_SPEECH);
    expect(one).toEqual({ quiet: 1, arm: false });
    expect(layerSilenceOf(one.quiet, "silent", NO_SPEECH)).toEqual({
      quiet: 2,
      arm: true,
    });
    expect(layerSilenceOf(one.quiet, "heard", heardAs("hi"))).toEqual({
      quiet: 0,
      arm: false,
    });
    // 짧은 누름(띠에 걸린 것도)은 other 다
    for (const outcome of [NO_SPEECH, deaf])
      expect(layerSilenceOf(one.quiet, "other", outcome)).toEqual({
        quiet: 1,
        arm: false,
      });
  });

  it("12-23 밤 활동 6 · 7: 들린 글 둘 뒤 소리 없는 듣기가 speech.deaf_skip_after 번 이어지면 안내에 닿고, 짧은 누름은 셈을 바꾸지 않는다", () => {
    let streak = 0;
    const step = (facts: HeardFacts) => {
      const next = silenceStreakOf(
        streak,
        silenceKindOf(facts, at),
        settings.deafSkipAfter,
      );
      streak = next.streak;
      return next;
    };
    const said = (text: string): HeardFacts => ({
      outcome: heardAs(text),
      audioAt: 10,
      sound: true,
    });
    expect(step(said("The singer sings saw"))).toEqual({
      streak: 0,
      over: false,
    });
    step(said("The singer sings awesome"));
    const reached: boolean[] = [];
    for (let i = 0; i < settings.deafSkipAfter; i += 1) {
      reached.push(step(button(at.buttonMinMs + 500)).over);
      // 사이에 짧게 누른 것은 세지 않는다
      if (i === 0)
        expect(step(button(227))).toEqual({ streak: 1, over: false });
    }
    expect(reached.at(-1)).toBe(true);
    expect(reached.slice(0, -1).every((over) => !over)).toBe(true);
    // 다음 활동에서도 같은 셈이 이어진다(활동 7 — 처음 무음에서 바로 안내)
    expect(step(button(at.buttonMinMs + 500)).over).toBe(true);
    // 소리가 들어오면 0 부터
    expect(step(said("ok")).streak).toBe(0);
  });
});

describe("따라 말하기 단추 줄", () => {
  it("C292 (5) 들린 글이 있으면 '다음'이 있고, 들린 글이 없으면 '말하기'만이다", () => {
    expect(repeatActionOf(undefined)).toBe("speak");
    expect(repeatActionOf("close")).toBe("again");
    expect(repeatActionOf("again")).toBe("again");
    expect(repeatActionOf("good")).toBe("none");
  });
});

describe("시도에 남기는 듣기 요약(C292 (4))", () => {
  const entry = (d: number): ClientListenEntry => ({
    o: "error:no-speech",
    by: "button",
    d,
    as: 8,
    snd: false,
    hid: false,
  });
  const summary = (n: number): ClientListen => ({
    br: "iPad Safari 27.0",
    r3d: false,
    listens: Array.from({ length: n }, (_, i) => entry(i)),
    mf: 0,
  });

  it("시도 내용은 그대로 두고 요약을 붙이며, 남길 듣기가 없으면 칸이 없다", () => {
    const input = { heard: ["a"], failures: 0 };
    const out = withListenSummary(input, summary(3));
    expect(out).toMatchObject(input);
    expect(ClientListenSchema.parse(out.clientListen).listens).toHaveLength(3);
    expect(withListenSummary(input, summary(0))).toBe(input);
    expect(withListenSummary(input, undefined)).toBe(input);
  });

  it("시도 글자 수 상한을 넘으면 오래된 듣기부터 빼고, 하나도 들어가지 않으면 시도만 남긴다", () => {
    const long = { heard: ["x".repeat(INPUT_JSON_MAX - 400)], failures: 0 };
    const out = withListenSummary(long, summary(20));
    const kept = out.clientListen?.listens ?? [];
    expect(JSON.stringify(out).length).toBeLessThanOrEqual(INPUT_JSON_MAX);
    expect(kept.length).toBeGreaterThan(0);
    expect(kept.length).toBeLessThan(20);
    expect(kept.at(-1)?.d).toBe(19);
    const full = { heard: ["x".repeat(INPUT_JSON_MAX)] };
    expect(withListenSummary(full, summary(2))).toBe(full);
  });

  it("같은 시도의 뒷말은 앞 요약 뒤에 잇는다", () => {
    const joined = joinListenSummary(summary(2), { ...summary(1), mf: 4 });
    expect(joined?.listens.map((l) => l.d)).toEqual([0, 1, 0]);
    expect(joined?.mf).toBe(4);
    expect(joinListenSummary(undefined, undefined)).toBeUndefined();
    expect(joinListenSummary(summary(1), undefined)).toEqual(summary(1));
  });

  it("말로 답하는 여섯 종류는 요약이 있어도 없어도 읽히고, 판 1 시도와 말하지 않는 종류에는 받지 않는다", () => {
    const spoken = { heard: ["a"], failures: 0 };
    const kinds: Record<string, object> = {
      "repeat-word": spoken,
      "repeat-sentence": spoken,
      question: spoken,
      together: { index: 0, tries: [{ heard: "a" }] },
      "writing-own-repeat": { skipped: "no_mic" },
      "own-speak": { heard: ["a"] },
    };
    for (const [kind, content] of Object.entries(kinds)) {
      const input = { v: 2, kind, step: "final", ...content };
      expect(parseAttemptInput(input), kind).toEqual(input);
      const withSummary = { ...input, clientListen: summary(2) };
      expect(parseAttemptInput(withSummary), kind).toEqual(withSummary);
      expect(parseAttemptInput({ ...withSummary, v: 1 }), kind).toBeUndefined();
    }
    const listening = { v: 2, kind: "listening", step: "final", tries: [1] };
    expect(parseAttemptInput(listening)).toEqual(listening);
    expect(
      parseAttemptInput({ ...listening, clientListen: summary(1) }),
    ).toBeUndefined();
  });

  it("안내에 닿아 남긴 진행 시도(말한 글 없이 요약만)는 이어 할 자리를 옮기지 않는다", () => {
    const row = {
      activityNo: 6,
      input: {
        v: 2,
        kind: "repeat-sentence",
        step: "progress",
        heard: [],
        failures: 0,
        clientListen: summary(3),
      },
    };
    expect(parseAttemptInput(row.input)).toEqual(row.input);
    expect(finalActivityNos([row])).toEqual([]);
  });

  it("활동 도중에 남기는 진행 시도는 말로 답하는 모든 활동에 맞는 꼴이고, 이어 할 자리를 옮기지 않는다(M-3)", () => {
    const activities: Activity[] = [
      { kind: "repeat-word", index: 0 },
      { kind: "repeat-sentence", index: 1 },
      { kind: "question", index: 0 },
      { kind: "together", index: 2 },
      { kind: "spare", base: "repeat-sentence", index: 0 },
      { kind: "spare", base: "question", index: 0 },
      { kind: "writing-own-repeat" },
      { kind: "own-speak" },
    ] as Activity[];
    for (const activity of activities) {
      const input = listenProgressOf(activity, summary(2));
      const name = JSON.stringify(activity);
      const parsed = parseAttemptInput(input);
      expect(parsed, name).toEqual(input);
      if (!parsed) continue;
      expect(inputFitsActivity(activity, parsed), name).toBe(true);
      expect(parsed.step, name).toBe("progress");
      expect(finalActivityNos([{ activityNo: 1, input }]), name).toEqual([]);
      expect(JSON.stringify(input), name).toContain('"listens"');
    }
  });

  it("앞서 안내에 닿은 활동은 그 활동에 남긴 진행 시도의 되살림 단계로 안다(보완 2 (3))", () => {
    const activity = { kind: "repeat-sentence", index: 0 } as Activity;
    const last = (tv?: ClientListenEntry["tv"]): ClientListen => ({
      ...summary(1),
      listens: [entry(1), { ...entry(2), ...(tv ? { tv } : {}) }],
    });
    const row = (activityNo: number, tv?: ClientListenEntry["tv"]) => ({
      activityNo,
      input: listenProgressOf(activity, last(tv)),
    });
    expect(
      micGuidedNos([
        row(3),
        row(4, { p: "device", dn: 2, dr: "recover" }),
        row(6, { p: "device", dn: 3, dr: "guide" }),
        row(6, { p: "device", dn: 3, dr: "guide" }),
        { activityNo: 7, input: { broken: true } },
      ]),
    ).toEqual([6]);
  });
});
