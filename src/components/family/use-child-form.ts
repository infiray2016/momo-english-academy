// 아이 한 명의 답(이름 · 아바타 · 알파벳 · 주제 묶음 · 시작 단계). 첫 실행과 아이 더하기가 같은 상태와 같은 규칙을 쓴다. 화면 메모리에만 둔다.
import { useState } from "react";
import { firstRunNameStateOf } from "@/core/profile/name-check";
import { romanizeGivenName } from "@/core/profile/romanize";
import type {
  AvatarId,
  FirstRunInput,
  TopicBundleId,
} from "@/core/profile/start";
import type { Area } from "@/core/seed/structure";

/** 알파벳을 모르면 시작 단계를 고를 수 없는 영역(3.1). */
export const ALPHABET_AREAS: readonly Area[] = ["reading", "writing"];

export type StartLevels = Partial<Record<Area, number>>;

export function useChildForm(nameForbidden: readonly string[]) {
  const [displayName, setDisplayName] = useState("");
  const [englishName, setEnglishName] = useState("");
  const [englishEdited, setEnglishEdited] = useState(false);
  const [nickname, setNickname] = useState("");
  const [avatar, setAvatar] = useState<AvatarId | undefined>();
  const [alphabetUnknown, setAlphabetUnknown] = useState<boolean | undefined>();
  const [topic, setTopic] = useState<TopicBundleId | undefined>();
  const [startLevels, setStartLevels] = useState<StartLevels>({});
  const [levelArea, setLevelArea] = useState<Area>("reading");

  const englishShown = englishEdited
    ? englishName
    : romanizeGivenName(displayName);
  const nameState = firstRunNameStateOf({
    displayName,
    englishName: englishShown,
    nickname,
    forbidden: nameForbidden,
  });

  /** 저장에 보낼 답. 고르지 않은 것이 있으면 없다. */
  function answers(): Omit<FirstRunInput, "pin" | "mic"> | undefined {
    if (!avatar || alphabetUnknown === undefined || !topic) return undefined;
    return {
      displayName: displayName.trim(),
      englishName: englishShown.trim(),
      ...(nickname.trim() !== "" ? { toriNickname: nickname.trim() } : {}),
      avatar,
      topicBundle: topic,
      alphabetUnknown,
      startLevels,
    };
  }

  return {
    displayName,
    setDisplayName,
    englishShown,
    changeEnglish(value: string) {
      setEnglishName(value);
      // 다 지우면 한글 이름에서 다시 채운다
      setEnglishEdited(value !== "");
    },
    nickname,
    setNickname,
    nameState,
    avatar,
    setAvatar,
    alphabetUnknown,
    chooseAlphabet(unknown: boolean) {
      setAlphabetUnknown(unknown);
      if (!unknown) return;
      // 알파벳 · 소리 단원에서 시작하므로 읽기 · 쓰기 칸은 고를 수 없다(정할 것 처)
      setStartLevels((s) => {
        const { reading: _r, writing: _w, ...rest } = s;
        return rest;
      });
    },
    topic,
    setTopic,
    startLevels,
    pickLevel(area: Area, level: number | undefined) {
      setStartLevels((s) => {
        const { [area]: _drop, ...rest } = s;
        return level === undefined ? rest : { ...rest, [area]: level };
      });
    },
    levelArea,
    setLevelArea,
    answers,
  };
}
export type ChildForm = ReturnType<typeof useChildForm>;
