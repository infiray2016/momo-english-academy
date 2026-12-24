// 마이크 점검 쪽(/dev/mic-probe)의 'D 라운드'(브리프 2026-12-23-밤-수업-마이크/task-impl-probe-d · 비교 설계 ra-voice 6절 · 조사 3절): iPad 사파리의
// 음성 인식이 소리를 받지 못하는 상태(무음 상태 — audiostart 만 오고 소리 없이 끝남)에서, 마이크를 직접 받는 길(getUserMedia)에는 소리가
// 들어오는지를 가른다. 차례는 바탕값(직접 입력 켬 · 끔) → 무음 만들기(말하기 수업의 꼴: 읽기 → 누름 안 start → 단추로 stop) → 새로 고치지
// 않고 켬 → 끔 → 브라우저 인식 한 번 → 다시 무음 → 끔 → 켬 → 인식 한 번 → 끊지 않는 듣기다. 켬 · 끔은 반향 제거(echoCancellation)다. 끊지 않는
// 듣기는 끝나지 않으면 그 탭에서 더 할 수 없어서 두 판 뒤에 둔다.
// 여기에는 가르기 · 판정(dRoundsOf) · 다음에 할 일(dNextOf) · 로그 몸 · 직접 입력 재기(openDirect) · 러너(DRunner)가 있다. React · DOM 없는
// 모듈이고 마이크 · 인식 · 읽기 · 시계는 deps 로 받아 단위 시험(tests/unit/mic-probe-round-d.test.ts)이 가짜로 돌린다.
// 녹음하지 않는다: 소리 표본은 재는 동안 같은 자리에 덮어쓰고 버리며, 남기고 보내는 것은 크기 숫자와 상태뿐이다. 인식이 들은 글도 남기지 않는다.
import {
  END_WAIT_MS,
  fitsLogBody,
  LANG_OF,
  logEnvOf,
  MAX_LISTEN_MS,
  type ProbeEnv,
  SPEAK_SENTENCE,
} from "./probe-log";
import {
  errorFields,
  type RoundRecognition,
  type RoundSpeech,
  tryCall,
} from "./w-round";

/** 직접 입력을 재는 시간 · 크기를 읽는 간격 · 한 번에 읽는 표본 수(간격보다 긴 85ms 쯤이라 사이가 비지 않는다). */
export const D_DIRECT_MS = 3_000;
const D_TICK_MS = 50;
const D_FFT_SIZE = 4_096;
/**
 * 최댓값(0 ~ 1)이 이 이상이면 소리 있음(-40dB — 말소리의 최댓값은 보통 이보다 크다), D_SILENT_PEAK 아래면 무음(-54dB — 막힌 마이크는 0 에
 * 가깝다). 그 사이는 가르지 않고 다시 재게 한다. 어림값이라 숫자를 늘 함께 보인다.
 */
const D_SOUND_PEAK = 0.01;
const D_SILENT_PEAK = 0.002;
/** 마이크 허락을 묻는 창까지 기다리는 상한 · 소리 처리기의 시계가 가기를 기다리는 상한. */
const D_PERMISSION_WAIT_MS = 30_000;
const D_CLOCK_WAIT_MS = 3_000;
/** 듣기를 무음으로 셀 만큼 열려 있던 시간(수업의 speech.deaf_button_min_ms 와 같은 값). */
export const D_SILENT_MIN_MS = 2_000;
/** 이만큼 이어서 소리가 없어야 무음 상태로 본다(한 번 못 들은 것과 가른다). */
const D_SILENT_RUN = 2;
/**
 * 마지막으로 확인한 무음 뒤에 이만큼 쉬었으면 무음이 저절로 풀렸을 수 있다(11월 점검에서 45초 쉰 뒤 살아났다 — task-ana-mic-report 3절).
 * 그래서 되살아난 인식을 라로, 소리가 들어온 직접 입력을 가 · 나로 판정하지 않는다.
 */
export const D_REST_MS = 45_000;
/** 재지 못했거나 가를 수 없는 것이 이만큼 이어지면 같은 단추를 더 시키지 않고 그 줄을 알려 달라고 끝낸다. */
const D_FAIL_RUN = 3;
/** 한 번 눌러 되풀이하는 듣기 수: 무음 만들기 · 끊지 않는 듣기. */
export const D_CUT_MAX = 12;
export const D_NATURAL_TIMES = 5;
/** 듣기 사이 · 읽기 빠르기(4단계 수업과 같게) · 읽기 끝 알림을 기다리는 상한. */
const D_GAP_MS = 1_000;
const D_READ_RATE = 0.85;
const D_READ_WAIT_MS = 6_000;
/** 시작 알림이 없어도 '말해요'를 보이기까지 · 끊지 않는 듣기가 스스로 끝나기를 기다리는 상한. */
const D_SAY_FALLBACK_MS = 2_500;
const D_NATURAL_WAIT_MS = 20_000;

// ---- 기록 한 줄 ----

/** 반향 제거 켬 · 끔. */
export type DEcho = "on" | "off";
/** cut 단추로 끊는 듣기(수업의 꼴, 무음 만들기) · once 같은 꼴로 한 번(견주기의 셋째) · natural 끊지 않는 듣기. */
export type DWay = "cut" | "once" | "natural";
/** 소리가 없었을 때 묻는 'apple 이라고 말했나요'의 답. */
export type DSaid = "yes" | "no";

/** 직접 입력 한 번에서 잰 것. 못 쟀으면 peak · avg 가 null 이고 error 에 까닭이 있다. */
export type DMeasure = {
  peak: number | null;
  /** 읽은 때마다의 크기(RMS)를 고르게 나눈 값. */
  avg: number | null;
  frames: number;
  /** 트랙에 실제로 걸린 echoCancellation. 브라우저가 알려 주지 않으면 null. */
  applied: boolean | null;
  readyState: string | null;
  /** 재는 동안 한 번이라도 음소거(muted)였는가. */
  muted: boolean | null;
  /** 소리 처리기(AudioContext)의 상태. */
  ctx: string | null;
  /** 쓰인 마이크의 갈래(DMeterDeps.groupOf 를 준 때만 — S 라운드). 이름의 원문은 담지 않는다. */
  device?: string;
  error: string | null;
};
type Common = {
  said: DSaid | null;
  /** 앞 듣기가 끝난 뒤 이것을 시작하기까지 ms. 이 쪽의 첫 듣기 앞이면 null. */
  sinceListenMs: number | null;
  /** 도는 동안 화면을 떠났는가(세지 않는다). */
  hidden: boolean;
};
export type DDirect = Common &
  DMeasure & {
    kind: "direct";
    echo: DEcho;
    /** faint 는 무음도 소리 있음도 아닌 작은 소리, null 은 못 잼. */
    heard: "sound" | "faint" | "silent" | null;
  };
export type DListen = Common & {
  kind: "listen";
  way: DWay;
  /** other 는 가를 수 없는 듣기(짧음 · 시작 알림 없음 · 다른 오류). */
  heard: "heard" | "silent" | "other";
  /** start 호출 기준 ms: 시작 알림(audiostart) · 첫 말소리 알림(soundstart · speechstart) · 첫 결과. */
  asMs: number | null;
  soundMs: number | null;
  resultMs: number | null;
  /** 시작 알림부터 우리가 끊은 때(스스로 끝났으면 끝난 때)까지 ms. */
  openMs: number | null;
  /** button 단추 · cap 상한에서 끊음 · self 스스로 끝남 · user 멈추기 · missing 끝 알림이 오지 않음 · start-failed 못 엶. */
  by: "button" | "cap" | "self" | "user" | "missing" | "start-failed";
  error: string | null;
  /** 듣기 앞의 읽기가 끝 알림까지 왔는가. */
  read: boolean;
  /** 온 알림의 이름과 때(start 호출 기준 ms, 결과는 첫 것만). */
  events: [string, number][];
};
export type DEntry = DDirect | DListen;

// ---- 가르기 ----

export function dLevelOf(peak: number): "sound" | "faint" | "silent" {
  if (peak >= D_SOUND_PEAK) return "sound";
  return peak < D_SILENT_PEAK ? "silent" : "faint";
}

/**
 * 듣기 하나가 들렸는가. 무음은 시작 알림 뒤 충분히 열려 있었는데 말소리 알림도 결과도 없는 것이다(수업의 '못 들은 듣기'와 같은 뜻). 우리가
 * 끊었는데 끝 알림이 오지 않은 것은 결과가 늦는 것일 수 있어 무음으로 보지 않는다.
 */
export function dListenHeardOf(
  facts: Pick<
    DListen,
    "way" | "by" | "asMs" | "soundMs" | "resultMs" | "openMs" | "error"
  >,
): DListen["heard"] {
  if (facts.soundMs !== null || facts.resultMs !== null) return "heard";
  if (facts.way !== "natural" && facts.by === "missing") return "other";
  const quiet = facts.error === null || facts.error === "no-speech";
  return quiet &&
    facts.asMs !== null &&
    facts.openMs !== null &&
    facts.openMs >= D_SILENT_MIN_MS
    ? "silent"
    : "other";
}

/** 판정에 세는 줄: 소리가 들어왔거나, 말했는데도 소리가 없었던 것. */
function counts(entry: DEntry): boolean {
  if (entry.hidden) return false;
  if (entry.heard === "sound" || entry.heard === "heard") return true;
  return entry.heard === "silent" && entry.said === "yes";
}

/** 센 듣기가 끝에서부터 몇 번 이어서 소리 없이 끝났는가. */
function silentRunOf(entries: readonly DEntry[]): number {
  const listens = entries.filter((e) => e.kind === "listen" && counts(e));
  return listens.length - 1 - listens.findLastIndex((e) => e.heard === "heard");
}

/** 지금 무음 상태인가. */
export const dSilentNow = (entries: readonly DEntry[]): boolean =>
  silentRunOf(entries) >= D_SILENT_RUN;

/** 마이크를 거절해 못 했는가. */
const deniedOf = (e: DEntry) =>
  e.kind === "direct"
    ? e.error === "NotAllowedError"
    : e.error === "not-allowed" || e.error === "service-not-allowed";

/**
 * 못 잰 것 · 너무 작은 소리 · 가를 수 없는 듣기가 끝에서 이어졌으면 그 마지막 줄, 아니면 null. 화면을 떠난 것 · 멈춘 것 · 마이크를 거절한
 * 것(따로 안내한다)은 건너뛴다.
 */
function failingOf(entries: readonly DEntry[]): DEntry | null {
  const tried = entries.filter(
    (e) =>
      !e.hidden && !deniedOf(e) && !(e.kind === "listen" && e.by === "user"),
  );
  const run = tried.slice(-D_FAIL_RUN);
  const failed = (e: DEntry) =>
    e.heard === null || e.heard === "faint" || e.heard === "other";
  return run.length === D_FAIL_RUN && run.every(failed)
    ? (run.at(-1) ?? null)
    : null;
}

// ---- 판정 ----

/**
 * 판정을 미루는 까닭: 바탕값 없음 · 바탕값에서 이미 소리가 없음 · 반향 제거가 시킨 대로 바뀌지 않음 · 차례가 섞임 · 결과표에 없는 짝(켬만 들림) ·
 * 오래 쉰 뒤에 인식이 되살아남(저절로 풀렸을 수 있음) · 소리가 들어온 직접 입력을 오래 쉰 뒤에 잼(풀린 뒤에 잰 것일 수 있음).
 */
export type DHold =
  | "no-base"
  | "base-silent"
  | "not-applied"
  | "mixed"
  | "odd"
  | "rested"
  | "rested-direct";
type Level = "sound" | "silent";
/** ra-voice 6절 결과표의 네 줄: 가 켬 · 끔 모두 소리 있음 · 나 끔만 소리 있음 · 다 모두 무음 · 라 셋째에서 인식이 되살아남. */
export type DVerdict =
  | { path: "ga" | "na" | "da" }
  | { path: "ra"; on: Level; off: Level }
  | { path: "hold"; why: DHold };

/** 판정에 덧붙일 것: 켬 · 끔을 잴 때 트랙이 끝났거나 음소거였는가 · 반향 제거가 실제로 걸렸는지 모르는 줄이 있는가. */
export type DNotes = Record<DEcho, ("ended" | "muted")[]> & {
  appliedUnknown: boolean;
};

/** 견주기 한 판. first 는 먼저 잰 쪽(잰 것이 없이 섞였으면 null). */
export type DRound = {
  first: DEcho | null;
  steps: DEntry[];
  verdict: DVerdict;
  notes: DNotes;
};

/** 바탕값: 첫 무음이 나오기 앞에 잰 직접 입력 가운데 센 것의 마지막. */
function baseOf(entries: readonly DEntry[]) {
  const until = entries.findIndex(
    (e) => e.kind === "listen" && e.heard === "silent" && counts(e),
  );
  const before = until < 0 ? entries : entries.slice(0, until);
  const of = (echo: DEcho) =>
    before.findLast(
      (e): e is DDirect => e.kind === "direct" && e.echo === echo && counts(e),
    );
  return { on: of("on"), off: of("off") };
}

const misapplied = (e: DEntry | undefined) =>
  e?.kind === "direct" && e.applied !== null && e.applied !== (e.echo === "on");

/** 견주기에서 이 자리에 올 수 있는 것인가: 직접 입력 → 다른 쪽 직접 입력 → 브라우저 인식 한 번. */
function fits(steps: readonly DEntry[], next: DEntry): boolean {
  if (steps.length === 2) return next.kind === "listen" && next.way === "once";
  if (next.kind !== "direct") return false;
  const first = steps[0];
  return first?.kind !== "direct" || first.echo !== next.echo;
}

function verdictOf(
  base: ReturnType<typeof baseOf>,
  steps: readonly DEntry[],
  restMs: number,
  lateSound: boolean,
): DVerdict {
  const hold = (why: DHold): DVerdict => ({ path: "hold", why });
  if (base.on === undefined || base.off === undefined) return hold("no-base");
  if (base.on.heard !== "sound" || base.off.heard !== "sound") {
    return hold("base-silent");
  }
  if ([base.on, base.off, ...steps].some(misapplied)) {
    return hold("not-applied");
  }
  const levelOf = (echo: DEcho): Level =>
    steps.some(
      (s) => s.kind === "direct" && s.echo === echo && s.heard === "sound",
    )
      ? "sound"
      : "silent";
  const on = levelOf("on");
  const off = levelOf("off");
  // 인식이 되살아났으면 켬 · 끔의 소리가 무음 상태에서 들린 것인지 이미 풀린 뒤인지 알 수 없다. 그래서 가 · 나보다 먼저 본다
  if (steps[2]?.heard === "heard") {
    return restMs >= D_REST_MS ? hold("rested") : { path: "ra", on, off };
  }
  if (off === "silent") return on === "silent" ? { path: "da" } : hold("odd");
  if (lateSound) return hold("rested-direct");
  return { path: on === "sound" ? "ga" : "na" };
}

function notesOf(
  base: ReturnType<typeof baseOf>,
  steps: readonly DEntry[],
): DNotes {
  const directs = steps.filter((s) => s.kind === "direct");
  const trackOf = (echo: DEcho) => {
    const own = directs.filter((d) => d.echo === echo);
    const out: ("ended" | "muted")[] = [];
    if (own.some((d) => d.readyState === "ended")) out.push("ended");
    if (own.some((d) => d.muted === true)) out.push("muted");
    return out;
  };
  return {
    on: trackOf("on"),
    off: trackOf("off"),
    appliedUnknown: [base.on, base.off, ...directs].some(
      (d) => d?.applied === null,
    ),
  };
}

/** 견주기의 진행: 끝난 판들과, 무음이 나온 뒤 아직 끝나지 않은 판의 걸음(무음 상태가 아니면 null). */
function progressOf(entries: readonly DEntry[]) {
  const base = baseOf(entries);
  const rounds: DRound[] = [];
  let open: DEntry[] | null = null;
  let run = 0;
  // 마지막으로 확인한 무음 뒤에 듣기 앞마다 쉰 시간의 합(세지 않는 듣기의 앞도 더한다). 모르면 오래 쉰 것으로 본다
  let restMs = 0;
  // 이 판에서 소리가 들어온 직접 입력 가운데 오래 쉰 뒤에 잰 것이 있는가
  let lateSound = false;
  const close = (steps: DEntry[], mixed: boolean) => {
    const first = steps[0];
    rounds.push({
      first: first?.kind === "direct" ? first.echo : null,
      steps,
      verdict: mixed
        ? { path: "hold", why: "mixed" }
        : verdictOf(base, steps, restMs, lateSound),
      notes: notesOf(base, steps),
    });
  };
  for (const entry of entries) {
    if (entry.kind === "listen") {
      restMs += entry.sinceListenMs ?? Number.POSITIVE_INFINITY;
    }
    if (!counts(entry)) continue;
    if (entry.kind === "listen") run = entry.heard === "silent" ? run + 1 : 0;
    if (entry.kind === "listen" && entry.way === "cut") {
      if (open !== null && open.length > 0) close([...open, entry], true);
      open = run >= D_SILENT_RUN ? [] : null;
      restMs = 0;
      lateSound = false;
      continue;
    }
    if (open === null) continue;
    if (entry.kind === "direct" && entry.heard === "sound") {
      const rested = restMs + (entry.sinceListenMs ?? Number.POSITIVE_INFINITY);
      lateSound ||= rested >= D_REST_MS;
    }
    const ok = fits(open, entry);
    open = [...open, entry];
    if (ok && open.length < 3) continue;
    close(open, !ok);
    open = null;
  }
  return { base, rounds, open };
}

/** 차례가 섞이지 않고 끝난 판(보류도 든다). 섞인 판은 다시 한다. */
const settledOf = (rounds: readonly DRound[]) =>
  rounds.filter((r) => r.verdict.path !== "hold" || r.verdict.why !== "mixed");

/** 끝난 견주기 판들. 세지 않는 줄은 건너뛰고, 차례가 섞인 판은 보류로 남긴다. */
export function dRoundsOf(entries: readonly DEntry[]): DRound[] {
  return progressOf(entries).rounds;
}

// ---- 다음에 할 일 ----

/**
 * base 바탕값 재기 · make 무음 만들기 · no-silence 열두 번 넘게 해도 무음 상태가 안 됨(그만해도 됨) · compare 견주기의 직접 입력 · once 견주기의 인식 한 번 ·
 * natural 끊지 않는 듣기(두 판 뒤) · new-tab 이 탭으로는 잴 수 없음 · fresh 다 함(새 탭에서 끊지 않는 듣기만 남음) · done 그것까지 함 · report 재지 못한
 * 것이 이어져 마지막 줄을 알려 달라고 끝냄.
 */
export type DNext =
  | { step: "base" | "compare"; echo: DEcho }
  | {
      step:
        | "make"
        | "no-silence"
        | "once"
        | "natural"
        | "new-tab"
        | "fresh"
        | "done";
    }
  | { step: "report"; last: DEntry };

export function dNextOf(entries: readonly DEntry[]): DNext {
  const failing = failingOf(entries);
  if (failing !== null) return { step: "report", last: failing };
  const counted = entries.filter(counts);
  if (
    counted.length > 0 &&
    counted.every((e) => e.kind === "listen" && e.way === "natural")
  ) {
    return { step: counted.length >= D_NATURAL_TIMES ? "done" : "natural" };
  }
  const { base, rounds, open } = progressOf(entries);
  const silentAt = counted.findIndex(isSilentListen);
  if (base.on?.heard === "silent" || base.off?.heard === "silent") {
    return { step: "new-tab" };
  }
  if (base.on === undefined || base.off === undefined) {
    if (silentAt >= 0) return { step: "new-tab" };
    return { step: "base", echo: base.on === undefined ? "on" : "off" };
  }
  const settled = settledOf(rounds);
  const first: DEcho = settled.some((r) => r.first === "on") ? "off" : "on";
  const both = first === "off" && settled.some((r) => r.first === "off");
  if (open !== null && !both) {
    const done = open[0];
    if (done?.kind !== "direct") return { step: "compare", echo: first };
    if (open.length === 1) {
      return { step: "compare", echo: done.echo === "on" ? "off" : "on" };
    }
    return { step: "once" };
  }
  // 끝나지 않으면 이 탭에서 더 할 수 없으므로, 잃을 판이 없는 두 판 뒤에만 시킨다
  if (
    both &&
    dSilentNow(entries) &&
    !counted
      .slice(silentAt)
      .some((e) => e.kind === "listen" && e.way === "natural")
  ) {
    return { step: "natural" };
  }
  if (both) return { step: "fresh" };
  const cuts = counted.filter((e) => e.kind === "listen" && e.way === "cut");
  return {
    step:
      cuts.length >= D_CUT_MAX &&
      rounds.length === 0 &&
      silentRunOf(entries) === 0
        ? "no-silence"
        : "make",
  };
}

const isSilentListen = (e: DEntry) =>
  e.kind === "listen" && e.heard === "silent";

/**
 * 끊지 않는 듣기가 끝나지 않은 탭에서 보일 안내: judged 판정이 나온 뒤(새 탭에서 끊지 않는 듣기만 남음) · alone 끊지 않는 듣기만 하던 탭(여기서
 * 끝) · early 그 밖(새 탭에서 처음부터).
 */
export type DStuck = "judged" | "alone" | "early";
export function dStuckOf(entries: readonly DEntry[]): DStuck {
  if (settledOf(dRoundsOf(entries)).length > 0) return "judged";
  return entries.every((e) => e.kind === "listen" && e.way === "natural")
    ? "alone"
    : "early";
}

/** 끊지 않는 듣기의 셈: 이어서 한 묶음을 무음 상태에서 시작했는가로 나눈다. 무음 한 번 뒤에 시작한 묶음은 어느 쪽인지 몰라 세지 않는다. */
export type DNatural = Record<
  "fresh" | "silent",
  { tried: number; heard: number }
>;
export function dNaturalOf(entries: readonly DEntry[]): DNatural {
  const out: DNatural = {
    fresh: { tried: 0, heard: 0 },
    silent: { tried: 0, heard: 0 },
  };
  let group: "fresh" | "silent" | "unsure" | null = null;
  entries.forEach((entry, i) => {
    if (entry.kind !== "listen" || entry.way !== "natural") {
      group = null;
      return;
    }
    if (group === null) {
      const run = silentRunOf(entries.slice(0, i));
      group = run === 0 ? "fresh" : run < D_SILENT_RUN ? "unsure" : "silent";
    }
    if (group === "unsure" || !counts(entry)) return;
    out[group].tried += 1;
    if (entry.heard === "heard") out[group].heard += 1;
  });
  return out;
}

// ---- 로그 ----

/** 줄 하나의 로그 몸(숫자와 상태만). */
export function dEntryLogOf(entry: DEntry, n: number, env: ProbeEnv): string {
  return JSON.stringify({
    kind: "roundD-entry",
    n,
    entry,
    env: logEnvOf(env),
  });
}

/** 견주기 한 판이 끝날 때의 로그 몸: 그때까지의 판정들 · 걸음마다의 크기 · 끊지 않는 듣기의 셈. 넘치면 뒤의 판만 남긴다. */
export function dRoundLogOf(entries: readonly DEntry[], env: ProbeEnv): string {
  const { base, rounds } = progressOf(entries);
  const stepOf = (e: DEntry | undefined) =>
    e === undefined
      ? null
      : e.kind === "direct"
        ? [
            `direct-${e.echo}`,
            e.heard,
            e.peak,
            e.applied,
            e.sinceListenMs,
            e.readyState,
            e.muted,
          ]
        : [`listen-${e.way}`, e.heard, e.asMs, null, e.sinceListenMs];
  const rows = rounds.map((r) => ({
    first: r.first,
    verdict: r.verdict,
    notes: r.notes,
    steps: r.steps.map(stepOf),
  }));
  const bodyOf = (list: typeof rows) =>
    JSON.stringify({
      kind: "roundD",
      entryCount: entries.length,
      roundCount: rounds.length,
      base: [stepOf(base.on), stepOf(base.off)],
      rounds: list,
      natural: dNaturalOf(entries),
      env: logEnvOf(env),
    });
  let kept = rows;
  while (kept.length > 1 && !fitsLogBody(bodyOf(kept))) kept = kept.slice(1);
  return bodyOf(kept);
}

// ---- 직접 입력 재기 ----

type Track = {
  readonly readyState: string;
  readonly muted: boolean;
  readonly label?: string;
  getSettings(): { echoCancellation?: unknown };
  stop(): void;
};
type Stream = { getAudioTracks(): Track[]; getTracks(): Track[] };
type Node = { disconnect(): void };
type Analyser = Node & {
  fftSize: number;
  getFloatTimeDomainData(array: Float32Array<ArrayBuffer>): void;
};
type Context = {
  readonly state: string;
  readonly currentTime: number;
  resume(): Promise<void>;
  close(): Promise<void>;
  createMediaStreamSource(
    stream: Stream,
  ): Node & { connect(to: Node): unknown };
  createAnalyser(): Analyser;
};
type Timers = {
  now(): number;
  later(fn: () => void, ms: number): number;
  cancelLater(id: number): void;
};
export type DMeterDeps = Timers & {
  /** 마이크를 직접 연다. 없는 브라우저면 null. */
  getUserMedia:
    | ((constraints: {
        audio: { echoCancellation: boolean };
      }) => Promise<Stream>)
    | null;
  createContext: (() => Context) | null;
  /** 마이크 이름을 갈래로 바꾼다. 없으면 이름을 읽지 않는다. */
  groupOf?: (label: string) => string;
};
export type DMeterEvents = {
  /** 재기 시작했다(이때부터 'apple' 을 말한다). */
  live(): void;
  done(measure: DMeasure): void;
};

/**
 * 직접 입력 한 번. 누름 안에서 부른다: 마이크를 청하고 소리 처리기를 깨운 뒤 3초 동안 크기만 읽고, 끝나면(못 재도) 마이크를 끄고 이은 것을
 * 푼다. 처리기의 시계가 가지 않으면 크기가 0 으로 읽히므로 무음이 아니라 못 잰 것으로 답한다. 돌려준 함수로 그만둔다(답하지 않는다).
 */
export function openDirect(
  echo: DEcho,
  deps: DMeterDeps,
  on: DMeterEvents,
): () => void {
  let over = false;
  let timer: number | null = null;
  let stream: Stream | null = null;
  let track: Track | undefined;
  let context: Context | null = null;
  const nodes: Node[] = [];
  const hush = (s: Stream) => {
    for (const t of s.getTracks()) tryCall(() => t.stop());
  };
  const wait = (fn: () => void, ms: number) => {
    if (timer !== null) deps.cancelLater(timer);
    timer = deps.later(fn, ms);
  };
  const release = () => {
    over = true;
    if (timer !== null) deps.cancelLater(timer);
    for (const node of nodes) tryCall(() => node.disconnect());
    if (stream !== null) hush(stream);
    void context?.close().catch(() => undefined);
  };
  const finish = (
    level: Pick<DMeasure, "peak" | "avg" | "error">,
    frames = 0,
    muted?: boolean,
  ) => {
    if (over) return;
    let applied: unknown;
    let device: string | undefined;
    // 읽다 던져도 아래에서 마이크를 놓는다
    tryCall(() => {
      applied = track?.getSettings().echoCancellation;
    });
    tryCall(() => {
      if (track !== undefined) device = deps.groupOf?.(track.label ?? "");
    });
    const measure: DMeasure = {
      ...level,
      frames,
      // 새 규격은 끔이 아니면 글("all" 따위)로도 알려 준다
      applied: applied === undefined ? null : applied !== false,
      readyState: track?.readyState ?? null,
      muted: muted ?? track?.muted ?? null,
      ctx: context?.state ?? null,
      ...(device === undefined ? {} : { device }),
    };
    release();
    on.done(measure);
  };
  const fail = (error: string) => finish({ peak: null, avg: null, error });
  const wake = (ctx: Context) => void ctx.resume().catch(() => undefined);

  const measure = (ctx: Context, analyser: Analyser, mic: Track) => {
    const samples = new Float32Array(D_FFT_SIZE);
    const from = deps.now();
    const clockFrom = ctx.currentTime;
    let peak = 0;
    let sum = 0;
    let frames = 0;
    let muted = mic.muted;
    on.live();
    const tick = () => {
      analyser.getFloatTimeDomainData(samples);
      let power = 0;
      for (const s of samples) {
        peak = Math.max(peak, Math.abs(s));
        power += s * s;
      }
      sum += Math.sqrt(power / samples.length);
      frames += 1;
      muted ||= mic.muted;
      if (deps.now() - from < D_DIRECT_MS) {
        wait(tick, D_TICK_MS);
        return;
      }
      if ((ctx.currentTime - clockFrom) * 1_000 < D_DIRECT_MS / 2) {
        fail("clock-stopped");
        return;
      }
      const digits = (value: number) => Math.round(value * 1e5) / 1e5;
      finish(
        { peak: digits(peak), avg: digits(sum / frames), error: null },
        frames,
        muted,
      );
    };
    wait(tick, D_TICK_MS);
  };

  const opened = (s: Stream) => {
    if (over) {
      hush(s);
      return;
    }
    stream = s;
    track = s.getAudioTracks()[0];
    const ctx = context;
    const mic = track;
    if (ctx === null || mic === undefined) {
      fail("no-track");
      return;
    }
    try {
      const source = ctx.createMediaStreamSource(s);
      const analyser = ctx.createAnalyser();
      nodes.push(source, analyser);
      analyser.fftSize = D_FFT_SIZE;
      source.connect(analyser);
      // 마이크가 열리며 처리기가 멈췄을 수 있어 한 번 더 깨운다
      wake(ctx);
      const began = deps.now();
      const seen = ctx.currentTime;
      const check = () => {
        if (ctx.state === "running" && ctx.currentTime > seen) {
          measure(ctx, analyser, mic);
        } else if (deps.now() - began >= D_CLOCK_WAIT_MS) {
          fail(`clock-${ctx.state}`);
        } else wait(check, D_TICK_MS);
      };
      wait(check, D_TICK_MS);
    } catch (error) {
      fail(errorFields(error).code);
    }
  };

  if (deps.getUserMedia === null || deps.createContext === null) {
    fail("unsupported");
    return release;
  }
  try {
    wait(() => fail("permission-wait"), D_PERMISSION_WAIT_MS);
    const pending = deps.getUserMedia({
      audio: { echoCancellation: echo === "on" },
    });
    pending.then(opened, (error: unknown) => fail(errorFields(error).code));
    context = deps.createContext();
    wake(context);
  } catch (error) {
    fail(errorFields(error).code);
  }
  return release;
}

// ---- 러너 ----

/**
 * 도는 동안 화면에 보일 것: wait 기다려요 · read 읽어 주는 중 · tap '말하기' 단추 · say 'apple' 을 말해요(canStop 은 '다 말했어요'를 누를 수
 * 있는가, null 이면 그 단추가 없다) · said 말했는지 묻기 · ending 이번 듣기가 스스로 끝나기를 기다림. 멈춘 뒤 남는 것: denied 마이크를 거절함 ·
 * stuck 끊지 않는 듣기가 스스로 끝나지 않음.
 */
export type DView =
  | { kind: "wait" | "read" | "tap" | "said" | "ending" | "denied" | "stuck" }
  | { kind: "say"; canStop: boolean | null };
export const dBusyOf = (view: DView | null) =>
  view !== null && view.kind !== "denied" && view.kind !== "stuck";
/** 다른 라운드를 막는가: 도는 동안과, 끝나지 않은 듣기가 열려 있을 수 있는 stuck 뒤(그 탭이 닫힐 때까지). */
export const dHoldsOf = (view: DView | null) =>
  dBusyOf(view) || view?.kind === "stuck";

export type DRunnerDeps = Timers & {
  createRecognition(): RoundRecognition | null;
  speech(): RoundSpeech | null;
  direct(echo: DEcho, on: DMeterEvents): () => void;
};
export type DRunnerEvents = {
  view(view: DView | null): void;
  entry(entry: DEntry): void;
};

type Listening = {
  way: DWay;
  rec: RoundRecognition;
  startAt: number;
  sinceListenMs: number | null;
  facts: Pick<DListen, "asMs" | "soundMs" | "resultMs" | "error" | "events">;
  /** 우리가 끊은 까닭과 때. 스스로 끝나면 없다. */
  cut: { by: "button" | "cap" | "user"; at: number } | null;
};

/** 도는 직접 입력: 그만두기 · 잰 것 받기. */
type Measuring = { cancel(): void; done(measure: DMeasure): void };

/** 화면을 떠나 재다 만 직접 입력. */
const D_LEFT: DMeasure = {
  peak: null,
  avg: null,
  frames: 0,
  applied: null,
  readyState: null,
  muted: null,
  ctx: null,
  error: "left",
};

/**
 * 듣기(되풀이)와 직접 입력을 한 번에 하나씩 돌린다. 끊지 않는 듣기에서는 어느 길에서도 stop · abort 를 부르지 않고, 그것이 스스로 끝나지 않으면 그
 * 뒤로 아무것도 시작하지 않는다(열린 인식 위에 새 인식이나 마이크를 열지 않게).
 */
export class DRunner {
  private shown: DView | null = null;
  private alive = true;
  private timers: number[] = [];
  /** 도는 듣기 되풀이: 남은 수. */
  private loop: { way: DWay; left: number } | null = null;
  private mic: Listening | null = null;
  private stuck = false;
  private measuring: Measuring | null = null;
  /** 여태 남긴 줄(이어진 무음 · 이어진 못 잼을 센다). */
  private readonly kept: DEntry[] = [];
  /** 말했는지의 답을 기다리는 줄. */
  private asked: DEntry | null = null;
  private readOk = false;
  private hidden = false;
  private lastEndAt: number | null = null;

  constructor(
    private readonly deps: DRunnerDeps,
    private readonly on: DRunnerEvents,
  ) {}

  /** 직접 입력 단추(그 누름 안에서 마이크를 연다). */
  direct(echo: DEcho) {
    if (!this.begin()) return;
    const sinceListenMs = this.sinceListen();
    this.view({ kind: "wait" });
    const current: Measuring = {
      cancel: () => undefined,
      done: (measure: DMeasure) => {
        if (this.measuring !== current) return;
        this.measuring = null;
        this.settle({
          kind: "direct",
          echo,
          said: null,
          sinceListenMs,
          hidden: this.hidden,
          ...measure,
          heard: measure.peak === null ? null : dLevelOf(measure.peak),
        });
      },
    };
    this.measuring = current;
    current.cancel = this.deps.direct(echo, {
      live: () => {
        if (this.measuring === current) {
          this.view({ kind: "say", canStop: null });
        }
      },
      done: current.done,
    });
  }

  /** 듣기 단추: 무음 만들기 · 브라우저 인식 한 번 · 끊지 않는 듣기. */
  listen(way: DWay) {
    if (!this.begin()) return;
    const left =
      way === "cut" ? D_CUT_MAX : way === "natural" ? D_NATURAL_TIMES : 1;
    this.loop = { way, left };
    this.read();
  }

  /** '말하기': 수업처럼 읽기를 비우고 이 누름 안에서 인식을 연다. */
  speak() {
    if (this.shown?.kind !== "tap") return;
    this.deps.speech()?.cancel();
    this.openMic();
  }

  /** '다 말했어요': 수업의 단추처럼 stop 으로 끝낸다. */
  finish() {
    if (this.shown?.kind === "say" && this.shown.canStop === true) {
      this.closeMic("button");
    }
  }

  /** 'apple 이라고 말했나요'의 답. */
  said(answer: DSaid) {
    const entry = this.asked;
    if (entry === null) return;
    this.asked = null;
    this.emit({ ...entry, said: answer });
  }

  /** '멈추기'. 끊지 않는 듣기가 열려 있으면 되풀이만 그치고 스스로 끝나기를 기다린다. */
  stop() {
    if (!dBusyOf(this.shown)) return;
    if (this.loop !== null) this.loop.left = 0;
    if (this.mic !== null) {
      if (this.mic.way === "natural") this.view({ kind: "ending" });
      else if (this.mic.cut === null) this.closeMic("user");
      return;
    }
    if (this.asked !== null) {
      const entry = this.asked;
      this.asked = null;
      this.emit(entry);
      return;
    }
    const way = this.loop?.way;
    this.measuring?.cancel();
    this.measuring = null;
    this.clear();
    if (way !== undefined && way !== "natural") this.deps.speech()?.cancel();
    this.idle();
  }

  /** 화면을 떠났다: 도는 것은 세지 않게 남긴다. 직접 입력은 어차피 세지 않으므로 마이크를 곧바로 놓는다. */
  hide() {
    this.hidden = true;
    const current = this.measuring;
    if (current === null) return;
    current.cancel();
    current.done(D_LEFT);
  }

  /** 쪽을 떠날 때. 끊지 않는 듣기는 끊지 않고 둔다(끊으면 다음 쪽에서 재는 것이 달라진다. continuous=false 라 스스로 끝난다). */
  dispose() {
    this.alive = false;
    this.clear();
    this.measuring?.cancel();
    this.measuring = null;
    const current = this.mic;
    if (current !== null && current.way !== "natural") {
      tryCall(() => current.rec.abort());
    }
  }

  // ---- 듣기 하나 ----

  /** 짧은 읽기 → 끊지 않는 듣기는 끝 알림에서 곧바로, 나머지는 '말하기'를 눌러 연다. */
  private read() {
    const loop = this.loop;
    if (loop === null) return;
    loop.left -= 1;
    this.hidden = false;
    this.readOk = false;
    this.view({ kind: "read" });
    let settled = false;
    const go = (ok: boolean) => {
      if (settled || !this.alive || this.shown?.kind !== "read") return;
      settled = true;
      this.clear();
      this.readOk = ok;
      if (loop.way === "natural") this.openMic();
      else this.view({ kind: "tap" });
    };
    const speech = this.deps.speech();
    if (speech === null) {
      go(false);
      return;
    }
    this.after(D_READ_WAIT_MS, () => go(false));
    speech.speak(
      { text: SPEAK_SENTENCE, rate: D_READ_RATE },
      {
        start: () => undefined,
        end: () => go(true),
        error: () => go(false),
      },
    );
  }

  private openMic() {
    const way = this.loop?.way;
    const rec = this.deps.createRecognition();
    if (way === undefined || rec === null) {
      this.idle();
      return;
    }
    rec.lang = LANG_OF.A;
    rec.continuous = way !== "natural";
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    const current: Listening = {
      way,
      rec,
      startAt: this.deps.now(),
      sinceListenMs: this.sinceListen(),
      facts: {
        asMs: null,
        soundMs: null,
        resultMs: null,
        error: null,
        events: [],
      },
      cut: null,
    };
    this.mic = current;
    this.view({ kind: "wait" });
    this.attach(current);
    if (way === "natural") {
      this.after(D_NATURAL_WAIT_MS, () => this.ended(current, "missing"));
    }
    try {
      rec.start();
    } catch (error) {
      current.facts.error = errorFields(error).code;
      this.ended(current, "start-failed");
      return;
    }
    // 시작 알림이 없어도 말해 보게 한다(그 듣기는 가르지 않는다)
    this.after(D_SAY_FALLBACK_MS, () => {
      if (current.facts.asMs === null) this.say(current);
    });
  }

  private attach(current: Listening) {
    const { rec, facts } = current;
    const mine = () => this.alive && this.mic === current;
    const mark = (name: string) => {
      const at = Math.round(this.deps.now() - current.startAt);
      facts.events.push([name, at]);
      return at;
    };
    const plain = (name: string) => () => {
      if (mine()) mark(name);
    };
    const sound = (name: string) => () => {
      if (!mine()) return;
      const at = mark(name);
      facts.soundMs ??= at;
    };
    rec.onaudiostart = () => {
      if (!mine()) return;
      facts.asMs ??= mark("audiostart");
      this.say(current);
    };
    rec.onsoundstart = sound("soundstart");
    rec.onspeechstart = sound("speechstart");
    rec.onspeechend = plain("speechend");
    rec.onsoundend = plain("soundend");
    rec.onaudioend = plain("audioend");
    rec.onresult = (event) => {
      if (!mine() || facts.resultMs !== null) return;
      // 결과가 있었는지만 남긴다(들은 글은 남기지 않는다)
      for (let i = 0; i < event.results.length; i++) {
        if ((event.results[i]?.[0]?.transcript ?? "").trim() === "") continue;
        facts.resultMs = mark("result");
        return;
      }
    };
    rec.onerror = (event) => {
      if (!mine()) return;
      facts.error ??= event.error ?? "unknown";
      mark("error");
    };
    rec.onend = () => {
      if (!mine()) return;
      mark("end");
      this.ended(current, current.cut?.by ?? "self");
    };
  }

  private say(current: Listening) {
    if (current.cut !== null || this.shown?.kind !== "wait") return;
    if (current.way === "natural") {
      this.view({ kind: "say", canStop: null });
      return;
    }
    this.view({ kind: "say", canStop: false });
    // 너무 빨리 끊으면 무음인지 가를 수 없다
    this.after(D_SILENT_MIN_MS, () =>
      this.view({ kind: "say", canStop: true }),
    );
    this.after(MAX_LISTEN_MS, () => this.closeMic("cap"));
  }

  /** 인식을 stop 으로 끊고 끝 알림을 기다린다. 끝 알림이 안 오면 abort 하고 잇는다. */
  private closeMic(by: "button" | "cap" | "user") {
    const current = this.mic;
    if (current === null || current.cut !== null) return;
    current.cut = { by, at: this.deps.now() };
    this.clear();
    this.view({ kind: "wait" });
    this.after(END_WAIT_MS, () => {
      this.ended(current, "missing");
      tryCall(() => current.rec.abort());
    });
    tryCall(() => current.rec.stop());
  }

  private ended(current: Listening, by: DListen["by"]) {
    if (this.mic !== current) return;
    this.mic = null;
    this.clear();
    const at = this.deps.now();
    this.lastEndAt = at;
    const { facts } = current;
    const openMs =
      facts.asMs === null
        ? null
        : Math.round((current.cut?.at ?? at) - current.startAt) - facts.asMs;
    this.settle({
      kind: "listen",
      way: current.way,
      ...facts,
      openMs,
      heard: dListenHeardOf({ ...facts, way: current.way, by, openMs }),
      by,
      read: this.readOk,
      said: null,
      sinceListenMs: current.sinceListenMs,
      hidden: this.hidden,
    });
  }

  // ---- 줄 남기기 · 잇기 ----

  /** 소리가 없었으면 말했는지 먼저 묻는다(말하지 않은 것과 막힌 마이크는 기록으로 가를 수 없다). */
  private settle(entry: DEntry) {
    if (entry.heard === "silent" && !this.stopping()) {
      this.asked = entry;
      this.view({ kind: "said" });
      return;
    }
    this.emit(entry);
  }

  private stopping() {
    return this.shown?.kind === "ending";
  }

  private emit(entry: DEntry) {
    this.kept.push(entry);
    this.on.entry(entry);
    const loop = this.loop;
    if (
      entry.kind === "listen" &&
      entry.way === "natural" &&
      entry.by === "missing"
    ) {
      this.stuck = true;
      this.idle({ kind: "stuck" });
      return;
    }
    if (deniedOf(entry)) {
      this.idle({ kind: "denied" });
      return;
    }
    if (entry.kind === "direct" || loop === null) {
      this.idle();
      return;
    }
    const silent =
      loop.way === "cut" &&
      isSilentListen(entry) &&
      counts(entry) &&
      dSilentNow(this.kept);
    if (loop.left <= 0 || silent || failingOf(this.kept) !== null) {
      this.idle();
      return;
    }
    this.view({ kind: "wait" });
    this.after(D_GAP_MS, () => this.read());
  }

  // ---- 작은 도움 ----

  /** 새로 시작해도 되는가. */
  private begin(): boolean {
    if (!this.alive || this.stuck || dBusyOf(this.shown)) return false;
    this.hidden = false;
    return true;
  }

  private idle(view: DView | null = null) {
    this.loop = null;
    this.view(view);
  }

  private view(view: DView | null) {
    this.shown = view;
    this.on.view(view);
  }

  private sinceListen(): number | null {
    return this.lastEndAt === null
      ? null
      : Math.round(this.deps.now() - this.lastEndAt);
  }

  private after(ms: number, fn: () => void) {
    this.timers.push(
      this.deps.later(() => {
        if (this.alive) fn();
      }, ms),
    );
  }

  private clear() {
    for (const id of this.timers) this.deps.cancelLater(id);
    this.timers = [];
  }
}
