// 합성 소리의 열쇠와 글의 갈래(spec 설계 1 '캐시 열쇠' · '호칭 든 글을 가르는 법' · 설계 8 '열쇠'). 켜는 판 1 에서는 열쇠를 합성 기록
// (tts_calls.cache_key)에만 적어 고정 글의 되풀이 비율을 잰다(둘째 판이 같은 열쇠로 저장한다). 해시 함수는 부르는 쪽이 넘긴다(순수 모듈 —
// 서버는 node:crypto 의 SHA-256 을 넘긴다). 글은 열쇠의 재료로만 쓰고 어디에도 남기지 않는다.
import { ttsRateText } from "./rate";

/**
 * 열쇠 판. 합성 요청의 꼴(보내는 칸 · 정규화)을 바꿀 때 올려 옛 소리를 한꺼번에 쓰지 않게 한다(spec 설계 1). 기술 값이라 설정 키가 아니다.
 */
export const TTS_KEY_VERSION = 1;

/** 읽기 선택 칸의 갈래(접점 다): 고정 글(시드 · 앱 상수) · 그때 만든 글(AI 글 · 아이 말에서 온 글). */
export type TtsLineKind = "fixed" | "made";
/** 끝점 요청 · 합성 기록의 갈래(접점 바): 고정 글 · 호칭 든 고정 글 · 그때 만든 글. */
export type TtsTextKind = "fixed" | "named" | "made";

/**
 * 읽기 선택 칸(갈래 · '호칭 든 글' 표지)에서 끝점 요청의 갈래를 정한다. 호칭이 든 고정 글은 named, 그때 만든 글은 호칭이 들어도 made 다
 * (둘 다 저장하지 않고 열쇠를 남기지 않는다 — 기록의 갈래만 다르다).
 */
export function ttsTextKindOf({
  kind,
  named,
}: {
  kind: TtsLineKind;
  named: boolean;
}): TtsTextKind {
  if (kind === "made") return "made";
  return named ? "named" : "fixed";
}

/** 열쇠 · 길이 판정에 쓰는 글: 유니코드 정규화(NFC)와 앞뒤 빈칸 정리. */
export function normalizeTtsText(text: string): string {
  return text.normalize("NFC").trim();
}

export type TtsKeyParts = {
  family: string;
  voice: string;
  lang: string;
  rate: number;
  encoding: string;
  text: string;
};

/**
 * 열쇠의 재료 글(열쇠 판 · 계열 · 목소리 이름 · 언어 · 빠르기 글자 · 소리 형식 · 정규화한 글). 리전은 넣지 않는다(spec 설계 1).
 * JSON 배열로 이어 칸 사이의 경계가 글에 섞이지 않게 한다.
 */
export function ttsCacheKeyMaterial(parts: TtsKeyParts): string {
  return JSON.stringify([
    TTS_KEY_VERSION,
    parts.family,
    parts.voice,
    parts.lang,
    ttsRateText(parts.rate),
    parts.encoding,
    normalizeTtsText(parts.text),
  ]);
}

/** 열쇠(부르는 쪽이 넘긴 해시 — 서버는 SHA-256 16진 글). */
export function ttsCacheKey(
  parts: TtsKeyParts,
  hash: (material: string) => string,
): string {
  return hash(ttsCacheKeyMaterial(parts));
}

/** 합성 기록에 적을 열쇠: 고정 글만 열쇠를 남기고, 호칭 든 글과 그때 만든 글은 비운다(spec 설계 8 · AC-28k). */
export function ttsRecordKeyOf(
  kind: TtsTextKind,
  parts: TtsKeyParts,
  hash: (material: string) => string,
): string | null {
  return kind === "fixed" ? ttsCacheKey(parts, hash) : null;
}
