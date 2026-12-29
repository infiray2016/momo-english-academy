// 말풍선의 '듣기'가 그린 꼴(quoted.tsx)이 아니라 처음 글의 글자를 소리로 넘긴다.
import { createElement, type FunctionComponent } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { quotedKo } from "@/components/tutor/quoted";
import { SpeechProvider, useSpeech } from "@/components/tutor/voice/speech";

const tap = vi.hoisted(() => vi.fn());
vi.mock("@/components/tutor/voice/voice-page", () => ({
  tap,
  player: {
    subscribe: () => () => undefined,
    state: () => ({ playing: null, now: null }),
    stop: () => undefined,
  },
  watchPage: () => () => undefined,
}));

it("묶어 그린 말도 글자 그대로 읽는다", () => {
  const ko = "'계속해요'를 누르면 문제를 낼게요.";
  const Probe = () => {
    useSpeech().readAll("say:1", [
      { text: quotedKo(ko) as string, lang: "ko" },
      { text: "He runs.", lang: "en" },
    ]);
    return null;
  };
  const Page = SpeechProvider as FunctionComponent<{
    isOn: boolean;
    canSound: boolean;
  }>;
  renderToStaticMarkup(
    createElement(Page, { isOn: true, canSound: true }, createElement(Probe)),
  );
  expect(tap).toHaveBeenCalledWith(
    "say:1",
    [
      { text: ko, lang: "ko" },
      { text: "He runs.", lang: "en" },
    ],
    undefined,
  );
});
