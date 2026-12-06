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
 * 가져오는 중 누름의 기록(plan 정한 것 11 · spec 설계 2 '가져오는 중 누름'): 감싸개가 소리를 기다리는 동안 끊긴 읽기({ cancelled, fetching })가
 * 말하기 누름(듣기 시작)으로 끊긴 것이고, 그 차례에 소리가 한 번도 나지 않았으며 그 차례에 과제 자극(1~3단계 소리 줄)이 있으면, 지금 '들려주지
 * 못함'과 같은 갈래(소리 줄의 not_played)로 적는다 — 그 뒤 받은 답이 '소리를 한 번도 들려주지 못한 채 받은 답'과 같이 기술 오류(읽어 주기 실패)가
 * 된다. 말풍선 다시 듣기 · 쪽 숨김 · 힌트 듣기의 새 읽기로 끊긴 것은 적지 않는다(spec:170 '말하기를 누른 경우'뿐 — 검토 rev-ma M-1). 그 밖은 없음.
 */
export function ttsFetchPressHitchOf({
  outcome,
  pressed,
  soundStarted,
  turnHasSound,
}: {
  outcome: { kind: string; fetching?: true };
  /** 틀이 듣기를 열기 직전에 세운 표지(말하기 누름 · 듣기 시작으로 끊었다). */
  pressed: boolean;
  soundStarted: boolean;
  turnHasSound: boolean;
}): { w: "sound"; h: Extract<SpeakHeard, "not_played"> } | undefined {
  if (outcome.kind !== "cancelled" || outcome.fetching !== true)
    return undefined;
  if (!pressed || soundStarted || !turnHasSound) return undefined;
  return { w: "sound", h: "not_played" };
}

/** 다시 그린 틀이 다시 넣을 재료의 원천(회화 화면 자료의 몫 — 구조로만 받는다). */
export type TtsOpeningView = {
  englishName: string;
  log: readonly (
    | { speaker: "teacher"; lines: readonly { en: string }[] }
    | { speaker: "child"; text: string | null }
  )[];
  current: { lines: readonly { en: string }[] } | null;
  /** 선생님 말이 없는 마지막 아이 행(끊긴 행 — 화면 자료의 대화 기록에는 없다). */
  retryTurn: { mode: string; text: string | null } | null;
};

/**
 * 판이 바뀌어 다시 그린 틀이 이름 확인 재료로 다시 넣을 글(문서 단위 객체는 감싸개를 만들 때 재료를 비운다 — 묶음 마 고침 1, 검토 rev-ma I-1 ·
 * 13절 C237). 선생님 문장은 대화 기록 · 지금 말풍선의 줄을 이름 자리를 채운 글로(읽기 글과 같게), 아이 인식 글은 대화 기록의 행마다 하나씩
 * 그리고 끊긴 아이 행(retryTurn)이 말 입력이고 글이 있으면 그 글도 넣는다(대화 기록이 끊긴 행을 빼므로 — 빠지면 그 행에서 말한 친구 이름이
 * 다시 보낸 턴의 답 첫머리에 올 때 걸리지 않는다). 앞 턴의 다른 후보 글(recognizer.alternative)은 저장되지 않아 되살리지 못한다(남는 한계).
 */
export function ttsOpeningNotesOf(view: TtsOpeningView): {
  teacher: string[];
  child: string[];
} {
  const teacher: string[] = [];
  const child: string[] = [];
  const fill = (text: string) =>
    text.split(PLACEHOLDER_NAME).join(view.englishName);
  for (const row of view.log) {
    if (row.speaker === "teacher")
      for (const line of row.lines) teacher.push(fill(line.en));
    else if (row.text) child.push(row.text);
  }
  for (const line of view.current?.lines ?? []) teacher.push(fill(line.en));
  const retry = view.retryTurn;
  if (retry?.mode === "speech" && retry.text) child.push(retry.text);
  return { teacher, child };
}

// ── 맞장구 끼우기 · 붙잡기 · 버리기의 상태(plan 정한 것 12 · spec 설계 2 '맞장구', 묶음 마 고침 1 — 검토 rev-ma I-3 · M-3) ──
// 읽기 줄(tori useSpeakQueue)이 줄 머리 문장(head)의 소리를 기다리는 동안 talk.wait_line_seconds 가 차면 맞장구(wait)를 앞에 끼운다: head 의 기다림을
// 끊고 [wait, head] 차례로 다시 넣으며, head 의 요청은 붙잡아 둔다. 읽기 줄은 차례마다 아래 함수로 상태를 넘기고, 이 함수들은 무엇을 알릴지 ·
// 건너뛸지 · 읽기를 끊을지만 정한다(접점 · 시계 없음).

/** 끼운 동안의 상태. */
export type TtsCutState = Readonly<{
  /** head 의 첫 기다림(끊긴 것)을 받았다(다시 넣은 head 는 그 뒤 차례). */
  headCut: boolean;
  /** head 의 소리가 준비됐다(붙잡기가 알림). */
  headReady: boolean;
  /** 맞장구가 소리를 기다리는 동안 head 가 먼저 준비돼 맞장구 읽기를 끊었다. */
  dropWait: boolean;
}>;

export const TTS_CUT_START: TtsCutState = {
  headCut: false,
  headReady: false,
  dropWait: false,
};

/** 읽기 줄 항목이 끼운 상태에서 맡은 몫. */
export type TtsCutRole = "head" | "wait" | "other";

/**
 * 맞장구를 끼울까(순수): AI 음성 몫이 있고, 읽는 중인 줄 머리가 있으며, 감싸개가 그 소리를 기다리는 중이고, 이미 끼운 것이 없고, 줄 머리가
 * 맞장구가 아닐 때만(맞장구 앞에 맞장구를 끼우지 않는다 — 검토 rev-ma M-3).
 */
export function ttsCutInAllowedOf({
  ttsOn,
  head,
  running,
  cutting,
  fetching,
}: {
  ttsOn: boolean;
  head: { w: ClientSpeakEntry["w"] } | undefined;
  running: boolean;
  cutting: boolean;
  fetching: boolean;
}): boolean {
  return (
    ttsOn &&
    head !== undefined &&
    head.w !== "wait" &&
    running &&
    !cutting &&
    fetching
  );
}

/**
 * 끼운 상태의 한 걸음(순수). 사건:
 * - before: 그 항목을 읽기 직전 — head 가 이미 준비된 뒤의 맞장구는 읽지 않고 건너뛴다(spec 설계 2 '첫 문장의 소리가 먼저 준비되면 맞장구를 버리고').
 * - head-ready: 붙잡기가 head 의 소리 준비를 알림 — 그때 맞장구가 소리를 기다리는 중이면 그 읽기를 끊는다(cancelSpeaking).
 * - spoken: 그 항목의 읽기 결과 — 끼우려고 끊은 head 의 첫 기다림과 버린 맞장구(끊김)는 알리지 않는다. 다시 넣은 head 의 결과로 끼움이 끝난다.
 * - end: 줄을 비움 · 틀이 사라짐(끼움을 버린다).
 * report 는 그 결과를 틀에 알릴지(spoken 만), skip 은 그 항목을 읽지 않을지(before 만), cancelSpeaking 은 지금 읽기를 끊을지다.
 */
export function ttsCutStepOf(
  state: TtsCutState | null,
  event:
    | { type: "before"; role: TtsCutRole }
    | { type: "head-ready"; current: TtsCutRole | undefined; fetching: boolean }
    | { type: "spoken"; role: TtsCutRole; outcome: { kind: string } }
    | { type: "end" },
): {
  state: TtsCutState | null;
  report: boolean;
  skip: boolean;
  cancelSpeaking: boolean;
} {
  const out = (
    next: TtsCutState | null,
    over: Partial<{
      report: boolean;
      skip: boolean;
      cancelSpeaking: boolean;
    }> = {},
  ) => ({
    state: next,
    report: over.report ?? false,
    skip: over.skip ?? false,
    cancelSpeaking: over.cancelSpeaking ?? false,
  });
  if (event.type === "end") return out(null);
  if (state === null) return out(null, { report: event.type === "spoken" });
  switch (event.type) {
    case "before":
      return out(state, { skip: event.role === "wait" && state.headReady });
    case "head-ready": {
      const dropping =
        state.headCut && event.current === "wait" && event.fetching;
      return out(
        { ...state, headReady: true, dropWait: state.dropWait || dropping },
        { cancelSpeaking: dropping },
      );
    }
    case "spoken":
      if (event.role === "head" && !state.headCut)
        return out({ ...state, headCut: true });
      if (
        event.role === "wait" &&
        state.dropWait &&
        event.outcome.kind === "cancelled"
      )
        return out(state);
      if (event.role === "head") return out(null, { report: true });
      return out(state, { report: true });
  }
}
