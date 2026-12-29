// 이음 부품: 묶을 때 시안의 speech.tsx 자리에 들어간다(build.mjs). 시안의 부품이 부르는 useSpeech 를 여기서 받아,
// 앱의 소리(선생님의 목소리, voice-page.ts)로 읽는다. 기기의 목소리는 쓰지 않는다(13절 C324).
// 소리가 꺼져 있는 동안에는 아무것도 하지 않는 값을 준다. 켜고 꺼도 나무의 꼴이 같아 교실이 새로 만들어지지 않는다.
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
} from "react";
import { plainOf } from "../quoted";
import { player, tap, watchPage } from "./voice-page";
import type { Lang, Part } from "./voice-parts";
import type { NowReading, TapMore } from "./voice-player";

export type { NowReading, Part };

type Speech = {
  /** 누르면 정말 들리는가. 소리가 켜져 있고, 서버가 소리를 줄 수 있을 때다. */
  canHear: boolean;
  /** 지금 읽는 것의 이름. 읽는 자리에 표시를 할 때 견준다. */
  playing: string | null;
  /** 읽는다. 같은 것을 읽는 중에 다시 부르면 멈춘다. */
  read: (key: string, text: string, lang: Lang) => void;
  readAll: (key: string, parts: Part[], more?: TapMore) => void;
  stop: () => void;
};
const nothing = () => undefined;
const QUIET: Speech = {
  canHear: false,
  playing: null,
  read: nothing,
  readAll: nothing,
  stop: nothing,
};
const SpeechContext = createContext<Speech>(QUIET);
const NowContext = createContext<NowReading | null>(null);
export const useSpeech = () => useContext(SpeechContext);
export const useIsSoundOn = () => useContext(SpeechContext) !== QUIET;
/** 듣는 단추와 '누르면 들려요' 같은 안내를 보일 수 있는가. */
export const useCanHear = () => useContext(SpeechContext).canHear;
/** 지금 소리가 나고 있는 토막(13절 C324). 없으면 null. 책상의 글에서 지금 읽는 문장을 짚는 데 쓴다. */
export const useNowReading = (): NowReading | null => useContext(NowContext);
/** 재생기의 상태(읽는 것 · 막힘 · 실패). */
export const useVoiceState = () =>
  useSyncExternalStore(player.subscribe, player.state, player.state);

export function SpeechProvider({
  isOn,
  canSound,
  children,
}: {
  isOn: boolean;
  /** 이 서버가 소리를 줄 수 있는가. */
  canSound: boolean;
  children: ReactNode;
}) {
  const { playing, now } = useVoiceState();
  useEffect(() => {
    if (!isOn) return;
    const unwatch = watchPage();
    // 끄는 그때 읽던 것을 멈춘다
    return () => {
      unwatch();
      player.stop();
    };
  }, [isOn]);
  const speech = useMemo<Speech>(
    () => ({
      canHear: canSound,
      playing,
      read: (key, text, lang) => tap(key, [{ text, lang }]),
      readAll: (key, parts, more) =>
        tap(
          key,
          parts.map((part) => ({ ...part, text: plainOf(part.text) })),
          more,
        ),
      stop: player.stop,
    }),
    [playing, canSound],
  );
  return (
    <SpeechContext.Provider value={isOn ? speech : QUIET}>
      <NowContext.Provider value={isOn ? now : null}>
        {children}
      </NowContext.Provider>
    </SpeechContext.Provider>
  );
}
