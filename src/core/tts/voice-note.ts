// 회화 화면의 목소리 기록 꼴(13절 C363, 04절 parent_alerts 의 종류 voice_note). 회화 화면을 열 때와 소리 · 듣기의 계기가 걸릴 때 기기가
// 보내고(lib/tts/voice-note), 끝점(api/voice-note)이 이 규격으로만 받아 서버가 한 행을 남긴다. 글 · 이름 · 소리 칸은 없다. 순수 모듈.
//
// 못 들은 듣기(13절 C378)도 같은 길로 온다: 회화 · 말하기 · 쓰기에서 인식 글 없이 끝난 듣기 하나가 한 줄(did unheard)이고, 요약 칸은 다음 기록에 실리는
// 것과 같다(core/conversation/client-listen).
import { z } from "zod";
import { ClientListenEntrySchema } from "@/core/conversation/client-listen";
import { MIC_BROWSER_MAX } from "@/core/profile/start";
import { IOS_AUDIO_STATES, IOS_SWITCH_WHYS } from "./ios-voice";

/** parent_alerts 의 종류. */
export const VOICE_NOTE_KIND = "voice_note";

/**
 * 한 일: open_ai AI 음성으로 엶(새로 불러온 쪽이면 그 까닭과 함께) · open_device 기기 음성으로 엶 · silent 그 문장만 소리 없음 · press '한 번 더 눌러 주세요' 안내 ·
 * reload 새로 불러옴 · guide '이 탭을 닫고 새로 열기' 안내.
 */
export const VOICE_NOTE_DIDS = [
  "open_ai",
  "open_device",
  "silent",
  "press",
  "reload",
  "guide",
] as const;
export type VoiceNoteDid = (typeof VOICE_NOTE_DIDS)[number];

/**
 * 까닭: 소리 · 듣기의 계기(IOS_SWITCH_WHYS)와 기기 음성으로 연 까닭 넷 — no_voice 그 선생님의 AI 음성이 없음 · no_layer 버리는 듣기 층이 놓이지
 * 않음 · lead 이야기 방식이 아닌 수업 · device_called 이 문서가 이미 기기 음성을 부름.
 */
export const VOICE_NOTE_WHYS = [
  ...IOS_SWITCH_WHYS,
  "no_voice",
  "no_layer",
  "lead",
  "device_called",
] as const;
export type VoiceNoteWhy = (typeof VOICE_NOTE_WHYS)[number];

/** 기기가 보내는 몸통: s 세션 id · did 한 일 · why 까닭(open_ai 가 아니면 꼭) · ae 소리 출력 상태 · br 기기 이름. */
export const VoiceNoteSchema = z
  .strictObject({
    s: z.uuid(),
    did: z.enum(VOICE_NOTE_DIDS),
    why: z.enum(VOICE_NOTE_WHYS).optional(),
    ae: z.enum(IOS_AUDIO_STATES).optional(),
    br: z.string().min(1).max(MIC_BROWSER_MAX),
  })
  .refine((note) => note.did === "open_ai" || note.why !== undefined, {
    message: "open_ai 가 아니면 까닭이 있어야 한다",
    path: ["why"],
  });
export type VoiceNote = z.infer<typeof VoiceNoteSchema>;

/** 못 들은 듣기 한 줄: l 은 그 듣기의 요약(어느 문서의 언제 것인지는 l.dt · l.at). 앞 차례의 시간 묶음(tm)은 싣지 않는다. */
export const UnheardNoteSchema = z.strictObject({
  s: z.uuid(),
  did: z.literal("unheard"),
  br: z.string().min(1).max(MIC_BROWSER_MAX),
  l: ClientListenEntrySchema.omit({ tm: true }),
});
export type UnheardNote = z.infer<typeof UnheardNoteSchema>;

/** 화면 쪽이 알리는 몫(세션 id · 기기 이름은 보내는 함수가 채운다). */
export type VoiceNoteEvent = Pick<VoiceNote, "did" | "why" | "ae">;
