// 회화 듣기 사건 기록(13절 C149 · 분석 보고 task-talk-speech-analysis 4.1). 음성 접점(browser.ts)의 기록 사건(onTrace)을 받아
// 듣기마다 요약(o · by · d · as · snd · fr · tc, 11-06 에 pe · ss · rs · ts · te · hid — 분석 task-ipad-listen-analysis 6.2, 11-13 에 읽어 주기
// 시각 k0 · ks · kd · kn — 회화 Claude 주도 plan 묶음 V, 이야기 방식의 인식기 칸 cf · na · int — 회화 대화 구조 R spec 설계 11)으로 줄인다. 받을 때 글 · 인식 글 · 오류 메시지를 버리고 시각 · 종류만 남긴다(녹음 금지 ·
// 이름 가림). window 를 읽지 않는다(단위 시험이 돈다). 버리는 듣기(iPad 버리는 듣기 spec 설계 5)는 버림 객체의 end 만 pe 의 앞 객체로 보고,
// 층이 남긴 discard-note 를 다음 진짜 요약의 dc 로 붙인다. 버림의 소리 · 결과 사건은 진짜 칸에 넣지 않는다. iPad Google 음성(iPad AI 음성
// 켜기 spec 설계 9)은 감싸개가 남긴 voice-note 를 같은 꼴로 다음 진짜 요약의 tv 로 붙인다. 못 들은 듣기의 셈 · 되살림 단계(dn · dr — 13절 C292)는
// 듣기가 끝난 뒤에 남으므로 방금 끝난 진짜 요약의 tv 에 더한다. 무음이 난 자리와 그때의 인식기 상태를 가르는 칸(fn · sn · sc · hm · os · ov · be)과
// 아이 차례의 시간 묶음(tm)은 13절 C301 보완 1 이다. 인식 글은 '글이 바뀌었는가'를 가르는 동안만 들고 있다가 듣기가 끝나면 버린다.
import {
  CLIENT_ALTERNATIVES_MAX,
  CLIENT_LISTEN_MS_MAX,
  CLIENT_LISTENS_MAX,
  CLIENT_ORDER_MAX,
  CLIENT_SPEAKS_MAX,
  CLIENT_UNHEARD_MAX,
  type ClientListenEntry,
  DISCARD_COUNT_MAX,
  type DiscardNote,
  LISTEN_LANG_PATTERN,
  LISTEN_RESULT_PATTERN,
  TURN_TIME_VERSION,
  type TurnTime,
} from "@/core/conversation/client-listen";
import type { EndedBy, ListenOutcome } from "@/core/speech/listen";
import {
  IOS_AUDIO_STATES,
  IOS_REVIVE_STAGES,
  IOS_SWITCH_WHYS,
  type IosVoiceNote,
} from "@/core/tts/ios-voice";
import type { ListenPage } from "./listen-page";
import type { OpenedSession, SpeechTraceEntry } from "./types";

/** 남겨 두는 사건 수 상한(기술 값 — 오래된 것부터 버림. 한 기록 사이의 듣기 CLIENT_LISTENS_MAX 개를 넉넉히 덮는다). */
const KEPT_MAX = 2000;

type SynthState = NonNullable<ClientListenEntry["ts"]>;

/**
 * ms 값을 서버 꼴(0 ~ CLIENT_LISTEN_MS_MAX)에 맞춘다(순수). 10분 넘게 쉰 뒤의 틈(pe · tc)이 턴 요청 · 따라 말하기 저장을 통째로 거절시키지
 * 않게 자르고, 걸린 값은 상한 그대로 남겨 '상한 이상'임을 안다(검토 rev-mic-1 I-1).
 */
export function clampListenMs(ms: number): number {
  return Math.min(CLIENT_LISTEN_MS_MAX, Math.max(0, Math.round(ms)));
}

/** 셈(np · n)을 서버 꼴(0 ~ DISCARD_COUNT_MAX 정수)에 맞춘다. */
function clampCount(n: number): number {
  return Math.min(DISCARD_COUNT_MAX, Math.max(0, Math.round(n)));
}

/** 차례(fn · sn)를 서버 꼴(1 ~ CLIENT_ORDER_MAX 정수)에 맞춘다. */
function clampOrder(n: number): number {
  return Math.min(CLIENT_ORDER_MAX, Math.max(1, Math.round(n)));
}

/**
 * 층이 남긴 dc 에서 접점 표 칸만 옮긴다(순수). 섞여 온 다른 칸(글 등)은 버리고, ms · 셈은 서버 꼴 상한으로 잘라 턴 요청 · 따라 말하기 저장이
 * 통째로 거절되지 않게 한다(clampListenMs 와 같은 뜻).
 */
function noteOf(dc: DiscardNote): DiscardNote {
  const out: DiscardNote = {};
  if (dc.g !== undefined) out.g = dc.g;
  if (dc.sr !== undefined) out.sr = dc.sr;
  if (dc.why !== undefined) out.why = dc.why;
  if (dc.rw !== undefined) out.rw = dc.rw;
  if (dc.as !== undefined) out.as = clampListenMs(dc.as);
  if (dc.d !== undefined) out.d = clampListenMs(dc.d);
  if (dc.s0 !== undefined) out.s0 = clampListenMs(dc.s0);
  if (dc.s1 !== undefined) out.s1 = clampListenMs(dc.s1);
  if (dc.w !== undefined) out.w = clampListenMs(dc.w);
  if (dc.sk !== undefined) out.sk = dc.sk;
  if (dc.np !== undefined) out.np = clampCount(dc.np);
  if (dc.n !== undefined) out.n = clampCount(dc.n);
  if (dc.qa !== undefined) out.qa = clampListenMs(dc.qa);
  if (dc.ql !== undefined) out.ql = dc.ql;
  return out;
}

const AUDIO_STATES: ReadonlySet<string> = new Set(IOS_AUDIO_STATES);
const SWITCH_WHYS: ReadonlySet<string> = new Set(IOS_SWITCH_WHYS);
const REVIVE_STAGES: ReadonlySet<string> = new Set(IOS_REVIVE_STAGES);

/**
 * 감싸개가 남긴 voice-note 에서 접점 표 칸(p · ac · ck · sw · dn · dr · ae)만 옮긴다(순수). 섞여 온 다른 칸(글 등)과 목록 밖 값은 버린다 — 서버 꼴이 목록 밖
 * 값을 받지 않아 턴 요청 · 따라 말하기 저장이 통째로 거절되지 않게(noteOf 와 같은 뜻). p 가 목록 밖이면 칸째 없다. ck 는 ac 가 running 일
 * 때만 옮긴다.
 */
function voiceNoteOf(
  tv: IosVoiceNote,
  ae: IosVoiceNote["ae"],
): IosVoiceNote | undefined {
  if (tv.p !== "ai" && tv.p !== "device") return undefined;
  const out: IosVoiceNote = { p: tv.p };
  if (tv.ac !== undefined && AUDIO_STATES.has(tv.ac)) out.ac = tv.ac;
  // ck 는 ac 가 running 일 때만 뜻이 있다(spec 설계 9) — 그 밖이면 옮기지 않는다
  if (typeof tv.ck === "boolean" && out.ac === "running") out.ck = tv.ck;
  if (tv.sw !== undefined && SWITCH_WHYS.has(tv.sw)) out.sw = tv.sw;
  if (tv.dn !== undefined && Number.isFinite(tv.dn))
    out.dn = Math.min(CLIENT_UNHEARD_MAX, Math.max(1, Math.round(tv.dn)));
  // dr · ae 는 센 듣기에만 뜻이 있다
  if (out.dn !== undefined && tv.dr !== undefined && REVIVE_STAGES.has(tv.dr))
    out.dr = tv.dr;
  if (out.dn !== undefined && ae !== undefined && AUDIO_STATES.has(ae))
    out.ae = ae;
  return out;
}

/** 확신 정도의 자릿수(소수 둘째 자리, 회화 대화 구조 R spec 설계 11 '싣는 곳'). */
const CONFIDENCE_PLACES = 100;

/**
 * 듣기 끝 기록의 인식기 칸을 서버 꼴에 맞춘다(순수): 확신 정도는 0 ~ 1 · 소수 둘째 자리(수가 아니면 뺌), 후보 수는 0 ~ CLIENT_ALTERNATIVES_MAX
 * 정수, 섞인 글 표지 mx 는 참일 때만 싣는다. 섞여 온 다른 칸(글 등)은 버린다.
 */
function recOf(rec: { cf?: number; na: number; int: boolean; mx?: boolean }): {
  cf?: number;
  na: number;
  int: boolean;
  mx?: boolean;
} {
  const cf =
    rec.cf !== undefined && Number.isFinite(rec.cf)
      ? Math.min(
          1,
          Math.max(
            0,
            Math.round(rec.cf * CONFIDENCE_PLACES) / CONFIDENCE_PLACES,
          ),
        )
      : undefined;
  return {
    ...(cf === undefined ? {} : { cf }),
    na: Math.min(CLIENT_ALTERNATIVES_MAX, Math.max(0, Math.round(rec.na))),
    int: rec.int === true,
    ...(rec.mx === true ? { mx: true } : {}),
  };
}

/** 글을 버린 사건. */
type Kept =
  /** lang 은 규칙에 언어가 있는 듣기(한국어 질문)에만 있다(요약의 lg). */
  | {
      at: number;
      k: "begin";
      listen: number;
      capMs: number | undefined;
      lang?: string;
      /** 앞 듣기를 연 뒤 쪽이 가려져 있던 길이의 합(hm). */
      hiddenMs?: number;
      /** 이 기록에서 몇 번째 듣기인가(fn) · 앞 듣기를 연 뒤 장면이 바뀌었는가(sc). */
      order?: number;
      moved?: boolean;
      /** 어느 문서의 언제 것인가(dt · at). */
      page?: Pick<ClientListenEntry, "dt" | "at">;
    }
  | {
      at: number;
      k: "start-call";
      listen: number;
      recognizer: number;
      synth?: SynthState;
      /** 이 문서의 몇 번째 인식 세션인가 · 앞 세션과 겹쳤는가(sn · ov). */
      opened?: Pick<OpenedSession, "no" | "overlap">;
    }
  | { at: number; k: "stop-call"; listen: number; recognizer: number }
  | { at: number; k: "rec-start"; listen: number; recognizer: number }
  | { at: number; k: "audio"; listen: number }
  | { at: number; k: "sound"; listen: number }
  /** changed 는 앞 결과와 글이 달라졌는가(tm 의 lr), worded 는 빈 글이 아니었는가(takeUnheard). 글은 남기지 않는다. */
  | {
      at: number;
      k: "result";
      listen: number;
      changed?: true;
      worded?: true;
    }
  /** 인식 객체 end(pe — 앞 객체 end 뒤 경과). 버림 객체의 end 는 듣기 번호가 없다(그 듣기의 사건으로 세지 않게). */
  | { at: number; k: "rec-end"; listen?: number; recognizer?: number }
  /** 버리는 듣기 층이 진짜 앞에 남긴 '그 앞 버림' 칸(다음 진짜 요약의 dc). */
  | { at: number; k: "note"; dc: DiscardNote }
  /** iPad Google 음성 감싸개가 진짜 앞에 남긴 칸(다음 진짜 요약의 tv). */
  | { at: number; k: "voice"; tv: IosVoiceNote }
  /** 감싸개가 못 들은 듣기의 끝에 남긴 셈 · 되살림 단계(방금 끝난 진짜 요약의 tv 에 더한다). */
  | { at: number; k: "unheard"; tv: IosVoiceNote }
  | { at: number; k: "button"; listen: number }
  | {
      at: number;
      k: "done";
      listen: number;
      o: string;
      by?: EndedBy;
      /** 인식기 정보(후보 수를 넘겨 연 듣기만 — 수 · 참거짓, 글 없음). */
      rec?: { cf?: number; na: number; int: boolean; mx?: boolean };
    }
  | { at: number; k: "speak" }
  | { at: number; k: "speak-start" }
  /** 읽기 끝 · 오류 알림. why 는 끝 알림 · 끊김(interrupted · canceled) · 그 밖 오류(te). */
  | { at: number; k: "speak-end"; why: "end" | "cancel" | "error" }
  /** 음성 접점의 감시 상한이 끝낸 발화(C166 R1 — 시작 알림이 없었어도 그때 읽기가 끝난 것으로 본다). */
  | { at: number; k: "speak-timeout" }
  /** 쪽이 숨음(hid). */
  | { at: number; k: "hidden" };

/** 읽기를 끊은 오류 코드(Web Speech — 앱 · 다른 읽기 · 듣기가 끊음). */
const SPEAK_CANCEL_CODES: ReadonlySet<string> = new Set([
  "interrupted",
  "canceled",
]);

function resultKindOf(outcome: ListenOutcome): string {
  switch (outcome.kind) {
    case "result":
    case "no-result":
    case "stalled":
    case "deaf":
      return outcome.kind;
    case "interrupted":
      return `interrupted:${outcome.reason}`;
    case "error": {
      const o = `error:${outcome.code}`;
      return LISTEN_RESULT_PATTERN.test(o) ? o : "error:other";
    }
  }
}

/** 기록 사건 하나를 글 없는 사건으로(요약에 쓰지 않는 것은 버림). */
function keptOf(entry: SpeechTraceEntry): Kept | undefined {
  const { at } = entry;
  switch (entry.kind) {
    case "listen-begin":
      return {
        at,
        k: "begin",
        listen: entry.listen,
        capMs: entry.rule.capMs,
        ...(entry.rule.lang === undefined ? {} : { lang: entry.rule.lang }),
        ...(entry.hiddenMs === undefined ? {} : { hiddenMs: entry.hiddenMs }),
      };
    case "recognizer-call": {
      const { listen, recognizer } = entry;
      if (entry.call === "stop")
        return { at, k: "stop-call", listen, recognizer };
      if (entry.call !== "start") return undefined;
      return {
        at,
        k: "start-call",
        listen,
        recognizer,
        ...(entry.synth ? { synth: entry.synth } : {}),
      };
    }
    case "recognizer-event": {
      const type = entry.event.type;
      const { recognizer } = entry;
      if (type === "start")
        return { at, k: "rec-start", listen: entry.listen, recognizer };
      if (type === "audiostart")
        return { at, k: "audio", listen: entry.listen };
      if (type === "soundstart" || type === "speechstart")
        return { at, k: "sound", listen: entry.listen };
      if (type === "result") return { at, k: "result", listen: entry.listen };
      if (type === "end")
        return { at, k: "rec-end", listen: entry.listen, recognizer };
      return undefined;
    }
    case "button":
      return { at, k: "button", listen: entry.listen };
    case "listen-done":
      return {
        at,
        k: "done",
        listen: entry.listen,
        o: resultKindOf(entry.outcome),
        ...(entry.outcome.kind === "result"
          ? { by: entry.outcome.endedBy }
          : {}),
        ...(entry.rec === undefined ? {} : { rec: recOf(entry.rec) }),
      };
    case "speak":
      // 읽어 주기 제약을 푸는 소리 없는 글(unlockFromGesture)은 읽기로 보지 않는다
      return entry.text.trim() === "" ? undefined : { at, k: "speak" };
    case "speak-event":
      if (entry.type === "start") return { at, k: "speak-start" };
      if (entry.type === "timeout") return { at, k: "speak-timeout" };
      if (entry.type === "end") return { at, k: "speak-end", why: "end" };
      return {
        at,
        k: "speak-end",
        why:
          entry.code !== undefined && SPEAK_CANCEL_CODES.has(entry.code)
            ? "cancel"
            : "error",
      };
    case "page-hidden":
      return { at, k: "hidden" };
    case "discard-event":
      // 버림의 audiostart · 소리 · 결과 · 오류는 진짜 칸에 들지 않는다. end 만 pe 의 앞 객체로 센다(설계 5)
      return entry.event.type === "end" ? { at, k: "rec-end" } : undefined;
    case "discard-note":
      return { at, k: "note", dc: noteOf(entry.dc) };
    case "voice-note": {
      const tv = voiceNoteOf(entry.tv, entry.ae);
      if (tv === undefined) return undefined;
      return { at, k: tv.dn === undefined ? "voice" : "unheard", tv };
    }
    default:
      return undefined;
  }
}

/**
 * 듣기 직전 읽어 주기와의 관계(순수): 시작 앞 마지막 읽기가 시작한 뒤 끝 · 오류 알림이 시작 앞에 왔으면 그 뒤 ms, 아니면 읽는 중 끊음('cut').
 * 감시 상한이 끝낸 발화(speak-timeout)는 시작 알림이 없었어도 그때 끝난 것으로 본다 — 감시가 살린 턴을 '읽는 중 끊음'으로 세지 않게(검토 A
 * M-2). 앞에 읽기가 없으면 없음.
 */
function speakRelationOf(
  kept: readonly Kept[],
  beginAt: number,
): ClientListenEntry["tc"] {
  const speakAt = lastSpeakAt(kept, beginAt);
  if (speakAt === undefined) return undefined;
  const endedAt = speakEndedAt(kept, speakAt, beginAt);
  return endedAt === undefined ? "cut" : clampListenMs(beginAt - endedAt);
}

/**
 * 이 읽기(speakAt)가 듣기 시작 앞에 끝난 시각(순수): 그 읽기의 시작 알림 뒤 마지막 끝 · 오류 알림, 또는 감시 알림. 없으면 읽는 중 끊음이라
 * 없음. tc 와 kd 가 같은 끝을 쓴다.
 */
function speakEndedAt(
  kept: readonly Kept[],
  speakAt: number,
  beginAt: number,
): number | undefined {
  let startedAt: number | undefined;
  let endedAt: number | undefined;
  for (const e of kept) {
    if (e.at < speakAt || e.at > beginAt) continue;
    if (e.k === "speak-start" && startedAt === undefined) startedAt = e.at;
    if (e.k === "speak-end" && startedAt !== undefined && e.at >= startedAt)
      endedAt = e.at;
    if (e.k === "speak-timeout") endedAt = e.at;
  }
  return endedAt;
}

/**
 * 앞 듣기 끝 뒤 이 듣기 앞의 읽어 주기 시각(k0 · ks · kd · kn, 순수 — 회화 Claude 주도 plan 묶음 V). 이 듣기 시작에서 거꾸로 잰 ms 다(화면
 * 시각은 서버 시각과 맞출 수 없음). kd 의 끝은 tc 와 같은 끝(마지막 읽기의 끝 · 감시 알림)이라 읽는 중 끊었으면 없다. 그 사이 읽기가
 * 없으면 넷 다 없다. 소리 없는 풀기 글은 keptOf 가 이미 버려 셈 밖이다.
 */
function speakTimingOf(
  kept: readonly Kept[],
  begin: Extract<Kept, { k: "begin" }>,
): Pick<ClientListenEntry, "k0" | "ks" | "kd" | "kn"> {
  const from = previousDoneAt(kept, begin);
  const speaks = kept.filter(
    (e) => e.k === "speak" && e.at >= from && e.at <= begin.at,
  );
  const firstSpeakAt = speaks[0]?.at;
  const lastSpeak = speaks.at(-1)?.at;
  if (firstSpeakAt === undefined || lastSpeak === undefined) return {};
  const startedAt = kept.find(
    (e) => e.k === "speak-start" && e.at >= firstSpeakAt && e.at <= begin.at,
  )?.at;
  const endedAt = speakEndedAt(kept, lastSpeak, begin.at);
  return {
    k0: clampListenMs(begin.at - firstSpeakAt),
    ...(startedAt === undefined
      ? {}
      : { ks: clampListenMs(startedAt - firstSpeakAt) }),
    ...(startedAt !== undefined && endedAt !== undefined && endedAt >= startedAt
      ? { kd: clampListenMs(endedAt - startedAt) }
      : {}),
    kn: Math.min(CLIENT_SPEAKS_MAX, speaks.length),
  };
}

/** 시작 앞 마지막 읽기(at), 없으면 없음. */
function lastSpeakAt(kept: readonly Kept[], beginAt: number) {
  let speakAt: number | undefined;
  for (const e of kept) if (e.k === "speak" && e.at <= beginAt) speakAt = e.at;
  return speakAt;
}

/**
 * 듣기 앞 마지막 읽기의 끝 까닭(te, 순수): 그 읽기 뒤 듣기 끝까지 처음 온 끝 · 오류 · 감시 알림. 끊긴 읽기의 늦은 알림은 듣기 시작 뒤에 오므로
 * 듣기 끝까지 본다. 앞에 읽기가 없거나 알림이 없으면 없음.
 */
function speakEndOf(
  kept: readonly Kept[],
  beginAt: number,
  doneAt: number,
): ClientListenEntry["te"] {
  const speakAt = lastSpeakAt(kept, beginAt);
  if (speakAt === undefined) return undefined;
  for (const e of kept) {
    if (e.at < speakAt || e.at > doneAt) continue;
    if (e.k === "speak-timeout") return "timeout";
    if (e.k === "speak-end") return e.why;
  }
  return undefined;
}

/** 앞 듣기 끝 시각(순수). 앞 듣기가 없으면 기록 처음(-Infinity). hid 와 k0 · kn 이 같은 경계를 쓴다. */
function previousDoneAt(
  kept: readonly Kept[],
  begin: Extract<Kept, { k: "begin" }>,
): number {
  let prevDoneAt = Number.NEGATIVE_INFINITY;
  for (const e of kept)
    if (e.k === "done" && e.listen < begin.listen && e.at <= begin.at)
      prevDoneAt = Math.max(prevDoneAt, e.at);
  return prevDoneAt;
}

/** 앞 듣기(없으면 기록 처음) 끝 뒤 이 듣기 시작 앞에 쪽이 숨었는가(hid, 순수). */
function hiddenBefore(
  kept: readonly Kept[],
  begin: Extract<Kept, { k: "begin" }>,
): boolean {
  const prevDoneAt = previousDoneAt(kept, begin);
  return kept.some(
    (e) => e.k === "hidden" && e.at >= prevDoneAt && e.at <= begin.at,
  );
}

/** 이 시각 앞 마지막 인식 객체 end(어느 인식 객체든, 버림 포함 — pe, 순수). */
function recognizerEndBefore(
  kept: readonly Kept[],
  at: number,
): number | undefined {
  let last: number | undefined;
  for (const e of kept) if (e.k === "rec-end" && e.at <= at) last = e.at;
  return last;
}

/**
 * 이 듣기 시작 바로 앞(앞 듣기 끝 뒤)에 남은 마지막 버림 칸(dc, 순수). 없으면 없음. 앞 듣기의 시작 · 끝에서 멈춘다 —
 * 층이 note 를 늦게(앞 진짜 도중에) 남기는 순서 실수가 있어도 그 note 가 다음 진짜 요약에 조용히 붙지 않게(묶음 4 검토 M3).
 */
function noteBefore(
  kept: readonly Kept[],
  begin: Extract<Kept, { k: "begin" }>,
): DiscardNote | undefined {
  const i = kept.indexOf(begin);
  for (let j = i - 1; j >= 0; j--) {
    const e = kept[j];
    if (e?.k === "begin" || e?.k === "done") return undefined;
    if (e?.k === "note") return Object.keys(e.dc).length > 0 ? e.dc : undefined;
  }
  return undefined;
}

/**
 * 이 듣기 시작 바로 앞(앞 듣기 끝 뒤)에 남은 마지막 iPad Google 음성 칸(tv, 순수). 없으면 없음. noteBefore 와 같이 앞 듣기의 시작 · 끝에서
 * 멈춘다(늦게 남은 칸이 다음 진짜에 조용히 붙지 않게).
 */
function voiceBefore(
  kept: readonly Kept[],
  begin: Extract<Kept, { k: "begin" }>,
): IosVoiceNote | undefined {
  const i = kept.indexOf(begin);
  for (let j = i - 1; j >= 0; j--) {
    const e = kept[j];
    if (e?.k === "begin" || e?.k === "done") return undefined;
    if (e?.k === "voice") return e.tv;
  }
  return undefined;
}

/** 이 듣기 끝 바로 뒤(다음 듣기의 시작 · 끝 앞)에 남은 못 들은 듣기의 셈 · 되살림 단계(tv 의 dn · dr, 순수). 세지 않았으면 없음. */
function unheardAfter(
  kept: readonly Kept[],
  done: Extract<Kept, { k: "done" }>,
): IosVoiceNote | undefined {
  for (let j = kept.indexOf(done) + 1; j < kept.length; j++) {
    const e = kept[j];
    if (e?.k === "begin" || e?.k === "done") return undefined;
    if (e?.k === "unheard") return e.tv;
  }
  return undefined;
}

/** 듣기가 끝난 까닭(by, 순수). 끊김 · 멈춤처럼 까닭을 적지 않는 끝이면 없음. */
function endedByOf(
  mine: readonly Kept[],
  begin: Extract<Kept, { k: "begin" }>,
  done: Extract<Kept, { k: "done" }>,
): ClientListenEntry["by"] {
  if (done.by !== undefined) return done.by;
  if (done.o !== "no-result" && !done.o.startsWith("error:")) return undefined;
  if (mine.some((e) => e.k === "button")) return "button";
  return begin.capMs !== undefined &&
    clampListenMs(done.at - begin.at) >= begin.capMs
    ? "cap"
    : "browser";
}

/** 이 듣기의 마지막 인식 객체를 처음 멈춘 때(순수). 멈추지 않았으면 없음. */
function lastStopOf(
  mine: readonly Kept[],
): Extract<Kept, { k: "stop-call" }> | undefined {
  const last = mine.findLast((e) => e.k === "start-call")?.recognizer;
  return mine.find((e) => e.k === "stop-call" && e.recognizer === last) as
    | Extract<Kept, { k: "stop-call" }>
    | undefined;
}

/** 무음이 난 자리와 그때의 인식기 상태를 가르는 칸(순수 — 13절 C301 보완 1). 재지 못한 칸은 비운다. */
function markCellsOf(
  mine: readonly Kept[],
  begin: Extract<Kept, { k: "begin" }>,
): Pick<ClientListenEntry, "fn" | "sn" | "sc" | "hm" | "os" | "ov" | "be"> {
  const start = mine.find((e) => e.k === "start-call");
  const startedAt = mine.find(
    (e) => e.k === "rec-start" && e.recognizer === start?.recognizer,
  )?.at;
  const stop = lastStopOf(mine);
  const endedAt = mine.find(
    (e) => e.k === "rec-end" && e.recognizer === stop?.recognizer,
  )?.at;
  return {
    ...(begin.order === undefined ? {} : { fn: clampOrder(begin.order) }),
    ...(start?.opened === undefined ? {} : { sn: clampOrder(start.opened.no) }),
    ...(begin.moved === true ? { sc: true } : {}),
    ...(begin.hiddenMs === undefined
      ? {}
      : { hm: clampListenMs(begin.hiddenMs) }),
    ...(start !== undefined && startedAt !== undefined && startedAt >= start.at
      ? { os: clampListenMs(startedAt - start.at) }
      : {}),
    ...(start?.opened?.overlap === true ? { ov: true } : {}),
    ...(stop !== undefined && endedAt !== undefined && endedAt >= stop.at
      ? { be: clampListenMs(endedAt - stop.at) }
      : {}),
  };
}

/** 끝난 듣기 하나의 요약(순수). */
function summaryOf(
  kept: readonly Kept[],
  begin: Extract<Kept, { k: "begin" }>,
  done: Extract<Kept, { k: "done" }>,
): ClientListenEntry {
  const mine = kept.filter((e) => "listen" in e && e.listen === begin.listen);
  const first = (k: Kept["k"]) => mine.find((e) => e.k === k)?.at;
  const d = clampListenMs(done.at - begin.at);
  const startCalls = mine.filter(
    (e): e is Extract<Kept, { k: "start-call" }> => e.k === "start-call",
  );
  const startAt = startCalls[0]?.at;
  const audioAt = first("audio");
  const soundAt = first("sound");
  const resultAt = first("result");
  const by = endedByOf(mine, begin, done);
  const tc = speakRelationOf(kept, begin.at);
  const te = speakEndOf(kept, begin.at, done.at);
  const prevEndAt =
    startAt === undefined ? undefined : recognizerEndBefore(kept, startAt);
  const synth = startCalls[0]?.synth;
  const dc = noteBefore(kept, begin);
  const before = voiceBefore(kept, begin);
  const unheard = unheardAfter(kept, done);
  const tv = unheard === undefined ? before : { ...before, ...unheard };
  const info = done.rec;
  return {
    o: done.o,
    ...(by ? { by } : {}),
    d,
    ...(startAt !== undefined && audioAt !== undefined && audioAt >= startAt
      ? { as: clampListenMs(audioAt - startAt) }
      : {}),
    snd: first("sound") !== undefined,
    ...(resultAt !== undefined
      ? { fr: clampListenMs(resultAt - begin.at) }
      : {}),
    ...(tc === undefined ? {} : { tc }),
    ...(startAt !== undefined && prevEndAt !== undefined
      ? { pe: clampListenMs(startAt - prevEndAt) }
      : {}),
    ...(startAt !== undefined && soundAt !== undefined && soundAt >= startAt
      ? { ss: clampListenMs(soundAt - startAt) }
      : {}),
    ...(startCalls.length > 0 ? { rs: startCalls.length - 1 } : {}),
    ...(synth ? { ts: synth } : {}),
    ...(te === undefined ? {} : { te }),
    hid: hiddenBefore(kept, begin),
    ...(dc ? { dc } : {}),
    ...(tv ? { tv } : {}),
    ...(begin.lang !== undefined && LISTEN_LANG_PATTERN.test(begin.lang)
      ? { lg: begin.lang }
      : {}),
    ...speakTimingOf(kept, begin),
    ...(info === undefined
      ? {}
      : {
          ...(info.cf === undefined ? {} : { cf: info.cf }),
          na: info.na,
          int: info.int,
          ...(info.mx === true ? { mx: true } : {}),
        }),
    ...markCellsOf(mine, begin),
    ...begin.page,
  };
}

/** 아이 차례 하나를 보낸 때 틀이 넘기는 것(시각은 performance.now). */
export type TurnSent = {
  /** 그 차례의 시도 id. */
  id: string;
  /** '잘 모르겠어요'를 누른 때(그 단추로 보낸 차례만). 있으면 기준이 이 누름이고, 없으면 방금 끝난 듣기다. */
  dontKnowAt?: number;
  /** 인식 확인이 뜬 때와 끝난 때(확인이 있던 차례만). */
  confirmFrom?: number;
  confirmTo?: number;
  confirmEnd?: TurnTime["ch"];
};

/** 도는 차례의 시간 묶음: 기준 시각과 지금까지 잰 칸. closed 뒤의 때는 적지 않는다. */
type TurnClock = { base: number; tm: TurnTime; closed: boolean };

/** 기준 뒤의 ms. 기준보다 앞이면 잴 수 없는 값이라 없음. */
function sinceOf(base: number, at: number | undefined): number | undefined {
  return at === undefined || at < base ? undefined : clampListenMs(at - base);
}

/**
 * 방금 끝난 듣기에서 시간 묶음의 기준과 듣기 쪽 칸(by · lr · e)을 정한다(순수). 기준은 단추로 끝났으면 누른 때, 앱이 스스로 멈췄으면 마지막 객체를 멈춘 때,
 * 브라우저가 끝냈으면 끝난 때다. 끝난 듣기가 없으면 없음.
 */
function turnBaseOf(
  kept: readonly Kept[],
): { base: number; cells: Pick<TurnTime, "by" | "lr" | "e"> } | undefined {
  const done = kept.findLast((e) => e.k === "done");
  const begin = kept.find(
    (e) => e.k === "begin" && e.listen === done?.listen,
  ) as Extract<Kept, { k: "begin" }> | undefined;
  if (done === undefined || begin === undefined) return undefined;
  const mine = kept.filter((e) => "listen" in e && e.listen === begin.listen);
  const by = endedByOf(mine, begin, done);
  const endedAt =
    by === "button"
      ? mine.find((e) => e.k === "button")?.at
      : by === "browser"
        ? undefined
        : lastStopOf(mine)?.at;
  const base = Math.min(done.at, endedAt ?? done.at);
  const changedAt = mine.findLast(
    (e) => e.k === "result" && e.changed === true && e.at <= base,
  )?.at;
  return {
    base,
    cells: {
      ...(by === undefined ? {} : { by }),
      ...(changedAt === undefined
        ? {}
        : { lr: clampListenMs(base - changedAt) }),
      e: clampListenMs(done.at - base),
    },
  };
}

export type ListenLog = {
  /** 음성 접점의 기록 사건 하나(createBrowserSpeech 의 onTrace). */
  record(entry: SpeechTraceEntry, opened?: OpenedSession): void;
  /** 지난번 꺼낸 뒤 끝난 듣기의 요약을 차례대로 꺼낸다(최근 CLIENT_LISTENS_MAX 개). */
  take(): ClientListenEntry[];
  /** 지난번 부른 뒤 인식 글 없이 끝난 듣기의 요약(그 자리에서 보내는 몫 — unheard-watch). take 가 꺼낼 것에는 닿지 않는다. */
  takeUnheard(): ClientListenEntry[];
  /** 활동이나 토막이 바뀜(다음 듣기의 sc). */
  scene(): void;
  /** 아이 차례를 보냄: 앞 차례의 시간 묶음을 닫고 새 묶음을 잰다. 앞 차례 묶음을 실어 보내는 take 보다 뒤에 부른다. */
  turnSent(turn: TurnSent): void;
  /** 그 차례의 때 하나: 서버를 부름(s) · 첫 줄을 받음(r) · 첫 글자가 그려짐(g) · 선생님 첫 소리(a). g · a 는 r 뒤 처음 것만 적는다. */
  turnAt(cell: "s" | "r" | "g" | "a", at: number): void;
  /** 그 차례를 더 재지 않는다(아이가 누름 · 아이 말 없는 요청). 이미 잰 칸은 남는다. */
  turnClose(): void;
  /** 그 차례의 묶음을 버린다(쉬었다 다시 보냄 — 기다린 시간이 섞인 값이 된다). */
  turnDrop(id: string): void;
};

/** 듣기 사건 기록 하나(회화 틀이 세션 동안 하나). page 를 넘기면 듣기마다 문서 표지와 시각을 적는다. */
export function createListenLog({
  page,
}: {
  page?: ListenPage;
} = {}): ListenLog {
  let kept: Kept[] = [];
  /** 이 번호까지의 듣기는 꺼냈다. */
  let takenThrough = 0;
  /** 이 번호까지의 못 들은 듣기는 그 자리에서 보냈다. */
  let sentThrough = 0;
  let begins = 0;
  /** 장면이 바뀐 수와, 앞 듣기를 연 때의 그 수. */
  let scenes = 0;
  let sceneAtBegin: number | undefined;
  /** 지금 듣기에서 마지막으로 온 인식 글(글이 바뀐 때를 가르는 데만 쓰고 듣기가 끝나면 버린다). */
  let heardText = "";
  let clock: TurnClock | undefined;
  /** 다 잰 묶음 가운데 아직 싣지 못한 것(그 기록에 듣기 항목이 없었음). */
  let turns: TurnTime[] = [];

  function turnClose() {
    if (clock) clock.closed = true;
  }

  /** 사건 하나를 남기기 전에 앞뒤가 있어야 아는 칸을 채운다. */
  function stepped(
    k: Kept,
    entry: SpeechTraceEntry,
    opened: OpenedSession | undefined,
  ): Kept {
    if (k.k === "start-call" && opened !== undefined)
      return { ...k, opened: { no: opened.no, overlap: opened.overlap } };
    if (k.k === "begin") {
      begins += 1;
      const moved = sceneAtBegin !== undefined && sceneAtBegin !== scenes;
      sceneAtBegin = scenes;
      heardText = "";
      turnClose();
      return {
        ...k,
        order: begins,
        ...(moved ? { moved } : {}),
        ...(page ? { page: { dt: page.tag, at: page.wall(k.at) } } : {}),
      };
    }
    if (k.k === "done") heardText = "";
    if (k.k === "hidden") turnClose();
    if (
      k.k === "result" &&
      entry.kind === "recognizer-event" &&
      entry.event.type === "result"
    ) {
      const text = entry.event.results.map((r) => r.transcript).join(" ");
      if (text === heardText) return k;
      heardText = text;
      return {
        ...k,
        changed: true,
        ...(text.trim() === "" ? {} : { worded: true }),
      };
    }
    return k;
  }

  /** 이 번호 뒤에 끝난 듣기(차례대로)와 그 요약. */
  function endedAfter(through: number) {
    return kept.flatMap((e) => {
      if (e.k !== "done" || e.listen <= through) return [];
      const begin = kept.find(
        (b): b is Extract<Kept, { k: "begin" }> =>
          b.k === "begin" && b.listen === e.listen,
      );
      return [
        { no: e.listen, entry: begin ? summaryOf(kept, begin, e) : undefined },
      ];
    });
  }

  /** 잰 묶음을 뒤 항목부터 하나씩 붙인다. 항목이 모자라면 앞선 묶음을 다음 기록까지 들고 있는다. */
  function withTurns(entries: ClientListenEntry[]): ClientListenEntry[] {
    if (clock) turns.push(clock.tm);
    clock = undefined;
    turns = turns.slice(-CLIENT_LISTENS_MAX);
    const room = Math.min(entries.length, turns.length);
    if (room === 0) return entries;
    const carried = turns.slice(-room);
    turns = turns.slice(0, -room);
    const from = entries.length - room;
    return entries.map((entry, i) => {
      const tm = carried[i - from];
      return tm === undefined ? entry : { ...entry, tm };
    });
  }

  return {
    record(entry, opened) {
      const plain = keptOf(entry);
      if (plain === undefined) return;
      const k = stepped(plain, entry, opened);
      kept.push(k);
      if (kept.length > KEPT_MAX) kept = kept.slice(kept.length - KEPT_MAX);
    },
    take() {
      const ended = endedAfter(takenThrough);
      takenThrough = Math.max(takenThrough, ...ended.map((e) => e.no));
      return withTurns(
        ended.flatMap((e) => e.entry ?? []).slice(-CLIENT_LISTENS_MAX),
      );
    },
    takeUnheard() {
      const ended = endedAfter(sentThrough);
      sentThrough = Math.max(sentThrough, ...ended.map((e) => e.no));
      // 중간 글이 온 뒤 끊긴 듣기는 들은 것이다(회화의 iosHeardOf 와 같게)
      const worded = (no: number) =>
        kept.some((k) => k.k === "result" && k.listen === no && k.worded);
      return ended.flatMap(({ no, entry }) =>
        entry === undefined || entry.o === "result" || worded(no) ? [] : entry,
      );
    },
    scene() {
      scenes += 1;
    },
    turnSent(turn) {
      if (clock) turns.push(clock.tm);
      clock = undefined;
      const from =
        turn.dontKnowAt === undefined
          ? turnBaseOf(kept)
          : { base: turn.dontKnowAt, cells: { by: "dont_know" as const } };
      if (from === undefined) return;
      const c0 = sinceOf(from.base, turn.confirmFrom);
      const c1 = sinceOf(from.base, turn.confirmTo);
      clock = {
        base: from.base,
        closed: false,
        tm: {
          v: TURN_TIME_VERSION,
          id: turn.id,
          ...from.cells,
          ...(c0 === undefined ? {} : { c0 }),
          ...(c1 === undefined ? {} : { c1 }),
          ...(turn.confirmEnd === undefined ? {} : { ch: turn.confirmEnd }),
        },
      };
    },
    turnAt(cell, at) {
      if (!clock || clock.closed) return;
      const { base, tm } = clock;
      if (cell === "s") {
        // 첫 줄까지 받은 뒤 끊겨 다시 보냈다: 앞 부름의 칸과 섞이므로 버린다
        if (tm.r !== undefined) {
          clock = undefined;
          return;
        }
      } else if (tm[cell] !== undefined) return;
      else if (cell !== "r" && tm.r === undefined) return;
      const value = sinceOf(base, at);
      if (value !== undefined) clock.tm = { ...tm, [cell]: value };
    },
    turnClose,
    turnDrop(id) {
      if (clock?.tm.id === id) clock = undefined;
      turns = turns.filter((t) => t.id !== id);
    },
  };
}
