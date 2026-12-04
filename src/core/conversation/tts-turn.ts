// 회화 화면의 AI 음성 판정(읽어 주기 AI 음성 spec 설계 1 '미리 받기' · 설계 2 '글은 왔는데 소리가 아직인 틈', plan 정한 것 11 · 12 · 14 ·
// '이야기 방식과 만나는 자리', 묶음 마). DB · 브라우저 없는 순수 함수다. 회화 틀(talk-frame) · 읽기 줄(tori) · 따라 말하기 · 힌트 · '인사 듣기'가
// 같은 함수로 글의 갈래와 '호칭 든 글' 표지를 정하므로, 미리 받기와 읽기의 줄 열쇠가 같다. tts.mode off 와 켜지 않은 기기에서는 이 모듈의 값을
// 쓰지 않는다(부르는 쪽이 표지를 싣지 않아 읽기 선택 칸이 고치기 전과 같다, AC-28n).

import { PLACEHOLDER_NAME } from "@/core/seed/structure";
import type { SpeakHeard } from "@/core/speech/pace";
import type { ClientSpeakEntry } from "./client-listen";

/** 글의 갈래(plan 정한 것 14): 고정 글(시드 · 앱 상수) · 그때 만든 글(AI 글 · 확실하지 않은 줄). */
export type TtsTurnKind = "fixed" | "made";

/** 읽기 선택 칸의 AI 음성 표지(lib/speech/types SpeakTts 와 같은 꼴 — core 는 lib 를 가져오지 않는다). */
export type TtsTurnMark = {
  kind: TtsTurnKind;
  named: boolean;
  teacher?: string;
  koHelp?: true;
};

/**
 * 읽기 줄 항목의 갈래(client_listen sp 의 w — plan 정한 것 14): 붙인 카드 줄 · 맞장구 · 짧은 준비 · 바닥선 · 짧은 말은 시드 · 목록의 줄이라 고정 글.
 * 선생님 문장(tori) · 소리 줄(sound — 새 방식 · 이야기 방식은 AI 가 고른 말일 수 있다) · 정리 줄(wrap)은 그때 만든 글이다. 고정 글인지 확실하지
 * 않은 줄은 그때 만든 글로 둔다(이름 확인이 더 걸릴 뿐 보내는 것이 줄어드는 쪽).
 */
const FIXED_WHATS: ReadonlySet<ClientSpeakEntry["w"]> = new Set([
  "card",
  "wait",
  "prep",
  "floor",
  "short",
]);

export function ttsKindOfWhat(w: ClientSpeakEntry["w"]): TtsTurnKind {
  return FIXED_WHATS.has(w) ? "fixed" : "made";
}

/** 채우기 전 글에 이름 자리({NAME})가 있는가('호칭 든 글' — 어긋남 12). */
export function ttsNamedOf(rawText: string): boolean {
  return rawText.includes(PLACEHOLDER_NAME);
}

/**
 * 읽기 하나의 AI 음성 표지(채우기 전 글로 판정). 한국어로 묻기의 알려 준 표현은 그때 만든 글이고 이름 확인 (ㄴ)의 첫머리 예외를 받는다(koHelp).
 * teacher 는 '인사 듣기'처럼 틀의 선생님과 다른 후보를 읽을 때만 싣는다.
 */
export function ttsMarkOf({
  rawText,
  kind,
  koHelp = false,
  teacher,
}: {
  rawText: string;
  kind: TtsTurnKind;
  koHelp?: boolean;
  teacher?: string | undefined;
}): TtsTurnMark {
  return {
    kind: koHelp ? "made" : kind,
    named: ttsNamedOf(rawText),
    ...(teacher === undefined ? {} : { teacher }),
    ...(koHelp ? { koHelp: true as const } : {}),
  };
}

/** 읽기 줄 항목의 표지(w 로 갈래, ko 표지가 있으면 알려 준 표현). */
export function ttsItemMarkOf(item: {
  text: string;
  w: ClientSpeakEntry["w"];
  ko?: string | undefined;
}): TtsTurnMark {
  return ttsMarkOf({
    rawText: item.text,
    kind: ttsKindOfWhat(item.w),
    koHelp: item.ko !== undefined,
  });
}

/**
 * 읽기 줄에서 지금 미리 받을 항목의 차례(spec 설계 1 '앞서 받기' · plan '이야기 방식과 만나는 자리' 4): 그때 만든 글은 넣는 순간 곧바로(이름
 * 확인은 문서 단위 객체가 한다), 고정 글은 읽는 차례보다 tts.prefetch_lines 줄 앞까지. waiting 은 아직 읽지 않은 항목(줄 머리가 0).
 */
export function ttsPrefetchIndicesOf(
  waiting: readonly { kind: TtsTurnKind }[],
  prefetchLines: number,
): number[] {
  return waiting.flatMap((item, i) =>
    item.kind === "made" || i < prefetchLines ? [i] : [],
  );
}

/**
 * 수업을 열 때 받는 필수 목록(spec 설계 1 '필수 목록', 읽을 차례가 가까운 줄부터): 지금 말풍선의 줄(기존 방식의 수업 첫 줄 · 이어 열 때의 지금
 * 차례 — 이야기 방식의 첫 말은 'start' 입구의 AI 글이라 열 때 없다, 어긋남 4) → 맞장구 목록 → 짧은 준비 쪽지의 들려줄 말 → 다시 말할 차례의
 * 짧은 말(자리 둘). 같은 글은 한 번만.
 */
export function ttsRequiredListOf({
  current,
  waitLines,
  prepSays,
  shortLines,
}: {
  current: readonly { text: string; w: ClientSpeakEntry["w"]; ko?: string }[];
  waitLines: readonly string[];
  prepSays: readonly string[];
  shortLines: readonly string[];
}): { text: string; mark: TtsTurnMark }[] {
  const seen = new Set<string>();
  const out: { text: string; mark: TtsTurnMark }[] = [];
  const push = (text: string, mark: TtsTurnMark) => {
    if (text.trim() === "" || seen.has(text)) return;
    seen.add(text);
    out.push({ text, mark });
  };
  for (const item of current) push(item.text, ttsItemMarkOf(item));
  for (const text of waitLines)
    push(text, ttsMarkOf({ rawText: text, kind: "fixed" }));
  for (const text of prepSays)
    push(text, ttsMarkOf({ rawText: text, kind: "fixed" }));
  for (const text of shortLines)
    push(text, ttsMarkOf({ rawText: text, kind: "fixed" }));
  return out;
}

/**
 * 첫 소리 기다림 칸을 켤 때(spec 설계 2 '선생님 창' · '말풍선', plan '생각'과 점 셋): AI 음성을 쓰는 기기에서 그 차례의 첫 줄(글)이 온 때,
 * 보낸 때(기다림 시각)를 이어받는다 — 맞장구의 talk.wait_line_seconds 도 보낸 때부터 잰다. 쓰지 않으면 없음(지금처럼 글에서 풀림).
 */
export function ttsSoundWaitOnFirstLine({
  ttsOn,
  sentAt,
}: {
  ttsOn: boolean;
  sentAt: number | null;
}): number | null {
  return ttsOn ? sentAt : null;
}

/** 선생님 창 '생각'(spec 설계 2): 회화 턴 · 한국어 질문을 기다리거나, 글은 왔고 그 차례의 첫 소리가 아직이면. */
export function ttsThinkingOf({
  waitingSince,
  koWaitingSince,
  soundWaitSince,
}: {
  waitingSince: number | null;
  koWaitingSince: number | null;
  soundWaitSince: number | null;
}): boolean {
  return (
    waitingSince !== null || koWaitingSince !== null || soundWaitSince !== null
  );
}

/**
 * 맞장구를 줄 머리 앞에 끼울까(plan 정한 것 12 · spec 설계 2 '맞장구'): talk.wait_line_seconds 가 찼을 때 글은 왔는데 그 차례의 첫 소리가 아직
 * 나지 않았고, 줄 머리의 문장이 소리를 기다리는 중(감싸개가 가져오는 중)일 때만. 소리가 곧 시작할 차례(쉼 · 기기 음성 시작 전)는 끼우지 않는다.
 */
export function ttsWaitCutInOf({
  soundWaiting,
  fetching,
}: {
  /** 첫 소리 기다림 칸이 켜져 있다(글이 왔고 첫 소리가 아직). */
  soundWaiting: boolean;
  /** 감싸개가 줄 머리 문장의 소리를 기다리는 중. */
  fetching: boolean;
}): boolean {
  return soundWaiting && fetching;
}

/**
 * 가져오는 중 누름의 기록(plan 정한 것 11 · spec 설계 2 '가져오는 중 누름'): 감싸개가 소리를 기다리는 동안 끊긴 읽기({ cancelled, fetching })이고
 * 그 차례에 소리가 한 번도 나지 않았으며 그 차례에 과제 자극(1~3단계 소리 줄)이 있으면, 지금 '들려주지 못함'과 같은 갈래(소리 줄의 not_played)로
 * 적는다 — 그 뒤 받은 답이 '소리를 한 번도 들려주지 못한 채 받은 답'과 같이 기술 오류(읽어 주기 실패)가 된다. 그 밖은 없음(지금처럼 끊김).
 */
export function ttsFetchPressHitchOf({
  outcome,
  soundStarted,
  turnHasSound,
}: {
  outcome: { kind: string; fetching?: true };
  soundStarted: boolean;
  turnHasSound: boolean;
}): { w: "sound"; h: Extract<SpeakHeard, "not_played"> } | undefined {
  if (outcome.kind !== "cancelled" || outcome.fetching !== true)
    return undefined;
  if (soundStarted || !turnHasSound) return undefined;
  return { w: "sound", h: "not_played" };
}
