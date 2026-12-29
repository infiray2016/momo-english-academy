// 마이크 점검 쪽(/dev/mic-probe)의 'V 라운드'(브리프 2026-12-23-통화-음량/task-impl-vround · 분석 보고 4절): iPad 에서 선생님 말이 통화
// 음량으로 나는지, 버리는 듣기를 닫으면 미디어 음량으로 돌아오는지, 그 뒤 진짜 듣기가 사는지를 잰다.
// 기계는 음량 종류를 읽을 수 없어 귀로 가른다: 준비 두 걸음에서 미디어 음량은 1 ~ 2칸, 통화 음량은 끝까지로 맞추면 '크게'는 통화, '작게'는
// 미디어다. 차례는 V1(버림 안 소리) → V2 ×3(닫고 0.3초 뒤 소리 → 1초 뒤 진짜) → V3 ×3(그 소리를 0.8초에 끊고 곧바로 진짜) → V4 ×3(닫고
// playback → 소리 → auto → 진짜) → V5 둘(버림 안 소리, 이득 없음 · 있음) → 쪽을 새로 불러온 뒤 V6 둘(세션 없이 소리 · 버림을 열었다 닫고 소리).
// V5 의 둘째 뒤에는 두 소리를 견주는 물음을 하나 더 한다. 답은 소리마다 받되, 진짜가 있는 차례는 소리와 진짜 사이를 벌리지 않게 진짜가 끝난 뒤에 묻는다.
// 여기에는 차례 짜기(vPlanOf) · 판정(vVerdictOf) · 차례 줄(vRowsOf) · 끝 로그(vLogOf) · 러너가 있다. React · DOM 없는 모듈이고 인식 · 소리 ·
// 오디오 세션 · 시계는 deps 로 받아 단위 시험(tests/unit/mic-probe-round-v.test.ts)이 가짜로 돌린다. 녹음하지 않고, 진짜 듣기의 결과는
// 유무와 'apple' 이 들었는지만 남긴다(들은 글은 기록에 넣지 않는다). audioSession.type 은 V4 만 바꾸고 끝 · 멈춤 · 떠남에서 auto 로 되돌린다.
import {
  A_AUDIO_URL,
  A_CUT_AFTER_START_MS,
  A_DECOY_MS,
  A_OPEN_GESTURE_WAIT_MS,
  A_SOUND_END_WAIT_MS,
  DECOY_GAP_MS,
  END_WAIT_MS,
  fitsLogBody,
  hasWord,
  keepResultEvent,
  LANG_OF,
  logEnvOf,
  MAX_LISTEN_MS,
  type ProbeEnv,
  type ProbeEvent,
  type ProbeRecord,
  ROUND_SILENCE_MS,
  ROUND2_SOUND_AFTER_AS_MS,
  ROUND2_SOUND_TAIL_MS,
  SESSION_TYPE_RESTORE,
  type StopReason,
  type VAnswer,
  type VCompare,
  type VKind,
} from "./probe-log";
import {
  errorFields,
  type RoundContext,
  type RoundDeps,
  type RoundRecognition,
  type RoundSpeech,
  tryCall,
} from "./w-round";

/** 되풀이해 내는 소리(점검용 영어 한 문장, 2초 남짓). */
export const V_SOUND_URL = A_AUDIO_URL.wav;
/** 버림이 끝난(end) 뒤 소리까지. */
export const V_CLOSE_GAP_MS = 300;
/** V3: 소리 시작 뒤 끊기까지. */
export const V_CUT_MS = A_CUT_AFTER_START_MS;
/** V5 둘째: 이득(약 +9.5dB). 뒤에 눌림 방지를 둔다. */
export const V_BOOST_GAIN = 3;
/** 답을 누른 뒤 다음 차례의 첫 일까지. */
const V_STEP_GAP_MS = 1_000;
/** 준비: 되풀이하는 소리 사이 · 사건을 남기는 되풀이 수(그 뒤는 소리만 낸다). */
const V_LOOP_GAP_MS = 600;
const V_LOOP_KEEP = 3;
/** 버림의 시작 알림(audiostart)을 기다리는 상한 · 시작 알림 뒤 적어도 열어 두는 시간. */
const V_OPEN_WAIT_MS = 3_000;
const V_OPEN_HOLD_MS = 300;
/** 소리 앞에 저절로 끝난 버림을 다시 열기까지 · 다시 여는 수. */
const V_REOPEN_GAP_MS = 500;
const V_REOPEN_MAX = 2;
const V_READY_REOPEN_MAX = 20;
/** 준비 둘째 걸음: 마이크 허락을 묻는 창이 뜰 수 있어 넉넉히 기다린다. */
const V_READY_OPEN_WAIT_MS = 30_000;
/** 진짜: 시작 알림이 없을 때 '말해요'를 보이기까지 · 보인 뒤 결과를 기다리는 상한. */
const V_SAY_FALLBACK_MS = 2_500;
const V_NO_RESULT_MS = 6_000;
const V_LOAD_WAIT_MS = 10_000;
const V_REPS = 3;
/** 마이크를 거절했을 때의 인식 오류 이름(끝 로그의 failed 에도 이 이름으로 남는다). */
const NOT_ALLOWED = "not-allowed";
/** 끝 로그에 넣는 판 번호의 글자 수 상한. */
export const V_OS_MAX_CHARS = 20;

// ---- 차례 ----

/** main: 첫 쪽에서 도는 차례(준비 · V1 ~ V5) · again: 같은 탭에서 쪽을 새로 불러온 뒤 도는 차례(V6). */
export type VPart = "main" | "again";

export type VPlanStep = {
  /** 두 몫을 통틀어 이어지는 번호. */
  step: number;
  kind: VKind;
  rep: number;
  /** none 마이크 없이 소리 · inside 버림이 열린 동안 소리 · before 버림을 열었다 닫은 뒤 소리. */
  mic: "none" | "inside" | "before";
  /** 준비: '다 했어요'를 누를 때까지 소리를 되풀이한다. */
  loop: boolean;
  cut: boolean;
  playback: boolean;
  boost: boolean;
  real: boolean;
};

type Shape = Omit<VPlanStep, "step" | "kind" | "rep">;
const PLAIN: Shape = {
  mic: "none",
  loop: false,
  cut: false,
  playback: false,
  boost: false,
  real: false,
};
const PLAN: readonly {
  part: VPart;
  kind: VKind;
  times: number;
  shape: Partial<Shape>;
}[] = [
  { part: "main", kind: "ready-low", times: 1, shape: { loop: true } },
  {
    part: "main",
    kind: "ready-high",
    times: 1,
    shape: { mic: "inside", loop: true },
  },
  { part: "main", kind: "V1", times: 1, shape: { mic: "inside" } },
  {
    part: "main",
    kind: "V2",
    times: V_REPS,
    shape: { mic: "before", real: true },
  },
  {
    part: "main",
    kind: "V3",
    times: V_REPS,
    shape: { mic: "before", cut: true, real: true },
  },
  {
    part: "main",
    kind: "V4",
    times: V_REPS,
    shape: { mic: "before", playback: true, real: true },
  },
  { part: "main", kind: "V5", times: 1, shape: { mic: "inside" } },
  {
    part: "main",
    kind: "V5-boost",
    times: 1,
    shape: { mic: "inside", boost: true },
  },
  { part: "again", kind: "V6-bare", times: 1, shape: {} },
  { part: "again", kind: "V6-after", times: 1, shape: { mic: "before" } },
];

/** 그 몫의 차례(분석 보고 4절 표의 순서 그대로). */
export function vPlanOf(part: VPart): VPlanStep[] {
  return PLAN.flatMap((p) =>
    Array.from({ length: p.times }, (_, i) => ({ ...p, rep: i + 1 })),
  )
    .map((p, step) => ({ ...p, step }))
    .filter((p) => p.part === part)
    .map(({ step, kind, rep, shape }) => ({
      step,
      kind,
      rep,
      ...PLAIN,
      ...shape,
    }));
}

// ---- 쪽을 새로 불러온 뒤 잇기 ----

const HASH_HEAD = "#v6-";
/** V6 을 이을 주소 끝(회차 표지를 담는다 — 앞 몫의 답은 기기 안 기록에서 이 표지로 찾는다). */
export const vHashOf = (autoRun: string) => `${HASH_HEAD}${autoRun}`;
/** 주소 끝에서 회차 표지를 되찾는다. 이을 것이 아니면 null. */
export function vRunOfHash(hash: string): string | null {
  return /^#v6-([\w-]{1,40})$/.exec(hash)?.[1] ?? null;
}

// ---- 차례 줄 · 판정 ----

export type VRow = {
  step: number;
  kind: VKind;
  rep: number;
  answer: VAnswer | null;
  result: boolean | null;
  apple: boolean | null;
  /** 진짜의 start → audiostart ms. */
  realAs: number | null;
  /** 소리가 시작할 때 마이크(인식)가 열려 있었는가. */
  micAtSound: boolean;
  /** 앞서 열린(audiostart) 인식의 end → 소리 시작 ms(소리 때 열려 있었거나, 시작 알림이 온 적이 없거나, 소리가 안 났으면 null). */
  micOffMs: number | null;
  /** 소리가 시작할 때의 outputLatency ms. */
  latencyMs: number | null;
  /** 소리가 시작할 때 읽은 audioSession.type. */
  soundType: string | null;
  /** V5 둘째의 견줌 답. */
  compare: VCompare | null;
};

function vRowOf(record: ProbeRecord): VRow | null {
  const v = record.v;
  if (v === undefined || record.autoStep === null) return null;
  const { events } = record;
  const sound = events.find((e) => e.type === "speak-start");
  const before = (type: ProbeEvent["type"]) =>
    sound === undefined
      ? undefined
      : events.findLast((e) => e.type === type && e.at <= sound.at);
  const opened = before("audiostart");
  const ended = before("end");
  const micAtSound =
    opened !== undefined &&
    (ended === undefined || ended.attempt < opened.attempt);
  const out = events.find(
    (e) => e.type === "audio-out" && e.code === "sound-start",
  )?.out;
  const real = record.attempts.length - 1;
  const realStart = v.result === null ? undefined : record.attempts[real];
  const realOpen = events.find(
    (e) => e.type === "audiostart" && e.attempt === real,
  );
  return {
    step: record.autoStep,
    ...v,
    realAs:
      realStart === undefined || realOpen === undefined
        ? null
        : Math.round(realOpen.at - realStart.startCallAt),
    micAtSound,
    micOffMs:
      sound === undefined ||
      opened === undefined ||
      ended === undefined ||
      micAtSound
        ? null
        : Math.round(sound.at - ended.at),
    latencyMs: out?.latencyMs ?? null,
    soundType: out?.type ?? null,
    compare: v.compare ?? null,
  };
}

/** 그 회차의 차례 줄. 준비를 다시 해 두 번 돈 차례는 뒤의 것만 센다. */
export function vRowsOf(
  records: readonly ProbeRecord[],
  autoRun: string,
): VRow[] {
  const rows = new Map<number, VRow>();
  for (const record of records) {
    if (record.strategy !== "VR" || record.autoRun !== autoRun) continue;
    const row = vRowOf(record);
    if (row !== null) rows.set(row.step, row);
  }
  return [...rows.values()].sort((a, b) => a.step - b.step);
}

/** 무음 모드가 꺼져 있었는가: 예(off) · 아니요(on) · 모르겠어요(unknown). */
export const V_SILENTS = ["off", "on", "unknown"] as const;
export type VSilent = (typeof V_SILENTS)[number];
/** 말하라고 나올 때마다 'apple' 을 말했는가(진짜에 결과가 없는 차례가 있을 때만 묻는다). */
export const V_SAIDS = ["yes", "no", "unknown"] as const;
export type VSaid = (typeof V_SAIDS)[number];

/**
 * 판정을 미루는 까닭: 무음 모드가 켜짐 · 모름 · 전제가 깨져 셀 줄이 모자람 · 준비가 안 맞음(V1 이 '크게'가 아님) · '작게'가 한 번도 없음 ·
 * 같은 차례의 답이 섞임 · 진짜에 결과가 없는데 말했는지 모름.
 */
export type VHold =
  | "silent-on"
  | "silent-unknown"
  | "unmeasured"
  | "not-ready"
  | "no-quiet"
  | "mixed"
  | "not-said";

/** 가 말하는 동안 마이크를 닫음 · 나 가 + 유형 바꾸기 · 다 통화 음량에 맞춤(분석 보고 3절) · hold 보류. */
export type VVerdict =
  /** cutHeard / cutTried: V3(소리를 끊고 곧바로 진짜)에서 진짜가 들은 수 / 센 차례 수 · typeTried: V4 에서 센 차례 수(판정에는 쓰지 않는다). */
  | { path: "ga"; cutHeard: number; cutTried: number; typeTried: number }
  | { path: "na" }
  /** compare: V5 의 견줌 답(두 소리 가운데 하나라도 버림이 닫힌 채 났으면 null). */
  /** typeRefused: 기기가 유형 바꾸기를 받지 않아(V4 의 소리가 시작할 때 playback 이 아님) 나를 잴 수 없었고, 그 소리도 셋 모두 '크게'였다. */
  | { path: "da"; compare: VCompare | null; typeRefused?: true }
  | { path: "hold"; why: VHold };

/**
 * 판정에 세는 줄: 답이 있고, 버림이 열렸다가(audiostart) 닫힌 뒤에 소리가 난 줄. V4 는 소리가 시작할 때 유형이 실제로 playback 인 줄만.
 */
const countedOf = (rows: readonly VRow[], kind: "V2" | "V3" | "V4") =>
  rows.filter(
    (r) =>
      r.kind === kind &&
      r.answer !== null &&
      !r.micAtSound &&
      r.micOffMs !== null &&
      (kind !== "V4" || r.soundType === "playback"),
  );

/** 진짜 듣기에 결과가 없는 차례가 있는가. 마이크가 죽은 것인지 말하지 않은 것인지는 기록으로 못 가르므로 끝 화면에서 묻는다. */
export function vAsksSaid(rows: readonly VRow[]): boolean {
  return (["V2", "V3", "V4"] as const).some(
    (kind) => !heardAll(countedOf(rows, kind)),
  );
}

const heardAll = (list: readonly VRow[]) =>
  list.every((r) => r.result === true);

/**
 * 갈 길(분석 보고 3절 '점검 결과 → 갈 길'): V2 가 셋 모두 '작게'이고 그 진짜가 셋 모두 들었으면 가, V2 가 셋 모두 '크게'이고 V4 가 셋 모두
 * '작게'이며 V4 의 진짜가 셋 모두 들었으면 나, 둘 다 아니면 다. 그 앞에서 잴 수 없었던 회차를 보류로 거른다(고침 1 — 틀린 판정을 내지 않는다).
 * V4 는 V2 가 '크게'일 때(나 · 다를 가를 때)만 본다(고침 2 — 유형 바꾸기를 받지 않는 기기에서도 V2 로 분명한 '가'를 낸다).
 * 무음 모드를 아직 묻지 않았거나 앞 몫의 기록이 아예 없으면 null.
 * '들었다'는 결과가 있다는 뜻이다(다른 낱말로 들려도 마이크는 산 것이다 — apple 여부는 로그에 따로 남는다).
 */
export function vVerdictOf(
  rows: readonly VRow[],
  end: { silent: VSilent | null; said: VSaid | null },
): VVerdict | null {
  if (end.silent === null || !rows.some((r) => r.kind === "V2")) return null;
  const hold = (why: VHold): VVerdict => ({ path: "hold", why });
  if (end.silent !== "off") {
    return hold(end.silent === "on" ? "silent-on" : "silent-unknown");
  }
  const v2 = countedOf(rows, "V2");
  const v4 = countedOf(rows, "V4");
  if (v2.length < V_REPS) return hold("unmeasured");
  if (
    !rows.some((r) => r.kind === "V1" && r.answer === "loud" && r.micAtSound)
  ) {
    return hold("not-ready");
  }
  /** 셋이 모두 같은 답이면 그 답, 섞였으면 null. */
  const answerOf = (list: readonly VRow[]) => {
    const first = list[0]?.answer ?? null;
    return list.every((r) => r.answer === first) ? first : null;
  };
  const closed = answerOf(v2);
  if (closed === null) return hold("mixed");

  if (closed === "quiet") {
    if (heardAll(v2)) {
      const cut = countedOf(rows, "V3");
      return {
        path: "ga",
        cutHeard: cut.filter((r) => r.result === true).length,
        cutTried: cut.length,
        typeTried: v4.length,
      };
    }
    if (end.said !== "yes") return hold("not-said");
  }
  // 기기가 유형 바꾸기를 받지 않았고(전제는 맞는데 V4 를 하나도 못 셈) 그 소리가 셋 모두 '크게'면 나는 없는 길이다.
  // 다시 해도 같은 결과라 보류하지 않고 다로 간다(고침 2 보고의 우려). 그 소리가 '작게'였거나 섞였으면 까닭을 알 수 없으므로 보류한다.
  const refused = rows.filter(
    (r) =>
      r.kind === "V4" &&
      r.answer !== null &&
      !r.micAtSound &&
      r.micOffMs !== null &&
      r.soundType !== "playback",
  );
  const typeRefused =
    closed === "loud" &&
    v4.length === 0 &&
    refused.length >= V_REPS &&
    refused.every((r) => r.answer === "loud");
  if (closed === "loud" && !typeRefused) {
    if (v4.length < V_REPS) return hold("unmeasured");
    if (answerOf(v4) === null) return hold("mixed");
  }
  // V2 가 모두 안 들린 때도 본다: 준비에서 볼륨을 0 까지 내린 것일 수 있다
  if (!rows.some((r) => r.answer === "quiet")) return hold("no-quiet");
  if (closed === "loud" && !typeRefused) {
    if (!heardAll(v4) && end.said !== "yes") return hold("not-said");
    if (answerOf(v4) === "quiet" && heardAll(v4)) return { path: "na" };
  }
  const v5 = rows.filter((r) => r.kind === "V5" || r.kind === "V5-boost");
  return {
    path: "da",
    compare: v5.every((r) => r.micAtSound)
      ? (v5.find((r) => r.compare !== null)?.compare ?? null)
      : null,
    ...(typeRefused ? { typeRefused: true as const } : {}),
  };
}

// ---- 끝 로그 ----

/** 로그의 steps 줄 순서(칸 이름). */
export const V_STEP_KEYS =
  "step,kind,rep,answer,result,apple,realAs,micAtSound,micOffMs,latencyMs,soundType,compare";

/** 몫 하나가 끝날 때(와 끝 물음에 답한 뒤)의 로그 몸: 차례 줄 · 판정(물음 앞이면 null) · 끝 물음의 답. 차례마다의 사건은 기록 로그(recordLogOf)에 있다. */
export function vLogOf(
  records: readonly ProbeRecord[],
  env: ProbeEnv,
  end: {
    autoRun: string;
    part: VPart;
    hidden: number;
    stopped: boolean;
    failed: string | null;
    silent: VSilent | null;
    said: VSaid | null;
    osVersion: string;
  },
): string {
  const rows = vRowsOf(records, end.autoRun);
  const base = {
    kind: "roundV" as const,
    autoRun: end.autoRun,
    part: end.part,
    hiddenCount: end.hidden,
    stopped: end.stopped,
    failed: end.failed,
    verdict: vVerdictOf(rows, end),
    silent: end.silent,
    said: end.said,
    osVersion: end.osVersion.trim().slice(0, V_OS_MAX_CHARS),
    env: logEnvOf(env),
  };
  const full = JSON.stringify({
    ...base,
    stepKeys: V_STEP_KEYS,
    steps: rows.map((r) => [
      r.step,
      r.kind,
      r.rep,
      r.answer,
      r.result,
      r.apple,
      r.realAs,
      r.micAtSound,
      r.micOffMs,
      r.latencyMs,
      r.soundType,
      r.compare,
    ]),
  });
  return fitsLogBody(full)
    ? full
    : JSON.stringify({ ...base, truncated: true });
}

// ---- 러너 ----

type Output = {
  state: string | null;
  time: number | null;
  latencyMs: number | null;
  rate: number | null;
};

export type VRoundDeps = Omit<RoundDeps, "speech"> & {
  /** 이 누름 안에서 소리 출력(AudioContext)을 연다. */
  open(reply: (ok: boolean, detail: string) => void): void;
  /** 소리를 미리 받아 둔다. */
  load(url: string, reply: (ok: boolean, detail: string) => void): void;
  sound: RoundSpeech;
  /** 나는 소리를 끊는다(끝 알림은 오지 않는다). */
  cut(): string;
  /** 소리 출력이 멈춰 있으면 이 누름 안에서 깨운다. */
  wake(): void;
  output(): Output;
  session(): { type: string | null; state: string | null };
  /** audioSession.type 을 바꾸고 앞뒤 값을 돌려준다. API 가 없으면 undefined. */
  setSessionType(
    type: string,
  ): { before: string; after: string; threw?: string } | undefined;
  /** 오디오 세션의 상태 바뀜(statechange)을 듣는다. 돌려준 함수로 그만 듣는다. */
  watchSession(onChange: () => void): () => void;
};

/**
 * 러너가 화면에 보일 것: wait 기다려요 · ready-low · ready-high 준비 두 걸음('다 했어요' 단추) · listen 소리를 들어요 · say 'apple' 을 말해요 ·
 * ask 소리가 어땠는지(단추 셋) · compare V5 의 두 소리를 견줌(단추 셋) · redo 준비를 다시 할지 · failed 소리나 마이크를 못 엶 ·
 * denied 마이크를 거절함.
 */
export type VRoundView = {
  kind:
    | "wait"
    | "ready-low"
    | "ready-high"
    | "listen"
    | "say"
    | "ask"
    | "compare"
    | "redo"
    | "failed"
    | "denied";
};

export type VRoundEvents = {
  view(view: VRoundView | null): void;
  /** 차례 하나가 끝난 때(기록 · 마지막 인식의 end 때, 인식을 안 열었으면 null). */
  finish(record: ProbeRecord, endAt: number | null): void;
  done(result: {
    hidden: number;
    stopped: boolean;
    failed: string | null;
  }): void;
};

type Run = {
  plan: VPlanStep;
  record: ProbeRecord;
  v: NonNullable<ProbeRecord["v"]>;
  rec: RoundRecognition | null;
  attempt: number;
  /** 지금 인식이 열려 있는가(start 뒤 end 앞) · 시작 알림이 왔는가 · 진짜인가. */
  micOpen: boolean;
  micLive: boolean;
  real: boolean;
  /** 시작 알림 · 저절로 끝남 · 우리가 닫은 뒤 end 를 기다리는 이음. */
  onLive: (() => void) | null;
  onDrop: (() => void) | null;
  onEnd: (() => void) | null;
  timers: number[];
  quiet: number | null;
  soundCalled: boolean;
  reopens: number;
  loops: number;
  /** 진짜 듣기를 닫는 중이거나 닫았다. */
  closing: boolean;
  asking: boolean;
  /** V5 둘째의 답 뒤, 견줌 물음의 답을 기다린다. */
  comparing: boolean;
  endAt: number | null;
  done: boolean;
};

export class VRoundRunner {
  private run: Run | null = null;
  private index = -1;
  private started = false;
  private over = false;
  private hidden = 0;
  private roundTimers: number[] = [];
  /** '준비 다시 하기'의 답을 기다릴 때, 그대로 가면 이을 차례. */
  private redoNext: number | null = null;
  /** 유형을 auto 아닌 값으로 바꿔 둔 채인가. */
  private changed = false;
  private unwatch: (() => void) | null = null;

  constructor(
    private readonly ctx: RoundContext,
    private readonly deps: VRoundDeps,
    private readonly on: VRoundEvents,
    private readonly plan: readonly VPlanStep[],
    readonly autoRun: string,
  ) {}

  /** 지금 도는(마지막으로 시작한) 차례의 자리. 아직이면 -1. */
  get currentIndex() {
    return this.index;
  }

  /** 시작 누름 안에서 부른다: 소리 출력을 열고 소리를 받아 둔 뒤 첫 차례로 간다. */
  start() {
    if (this.started || this.over) return;
    this.started = true;
    this.on.view({ kind: "wait" });
    this.unwatch = this.deps.watchSession(() => {
      const run = this.run;
      if (run !== null) this.pushOut(run, "session-state", "change");
    });
    this.once(
      A_OPEN_GESTURE_WAIT_MS,
      // 답이 없으면 그대로 가 본다(A 라운드와 같음). 소리가 안 나면 요청자의 답이 '안 들림'으로 남는다
      true,
      (reply) => this.deps.open(reply),
      (ok) => {
        if (!ok) {
          this.fail("open");
          return;
        }
        this.once(
          V_LOAD_WAIT_MS,
          false,
          (reply) => this.deps.load(V_SOUND_URL, reply),
          (loaded) => {
            if (loaded) this.runStep(0);
            else this.fail("load");
          },
        );
      },
    );
  }

  /** 준비 화면의 '다 했어요'. */
  ready() {
    const run = this.run;
    if (run === null || !run.plan.loop || run.closing) return;
    // 마이크가 아직 안 열린 둘째 걸음은 넘기지 않는다(단추도 보이지 않는다)
    if (run.plan.mic === "inside" && !run.micLive) return;
    run.closing = true;
    this.clearTimers(run);
    this.deps.sound.cancel();
    this.on.view({ kind: "wait" });
    this.closeMic(run, () => {
      this.finishStep(run);
      this.runStep(this.index + 1);
    });
  }

  /** '크게 · 작게 · 안 들림'. 이 누름으로 멈춘 소리 출력도 깨운다. */
  answer(value: VAnswer) {
    const run = this.run;
    if (run === null || !run.asking) return;
    run.asking = false;
    run.v.answer = value;
    this.push(run, "press", { code: value });
    this.deps.wake();
    if (run.plan.boost) {
      run.comparing = true;
      this.on.view({ kind: "compare" });
      return;
    }
    this.finishStep(run);
    if (run.plan.kind === "V1" && value !== "loud") {
      // 버림 안 소리가 '크게'가 아니면 두 음량이 갈리지 않은 것이다. 뒤 차례가 헛되지 않게 준비를 다시 할지 묻는다
      this.redoNext = this.index + 1;
      this.on.view({ kind: "redo" });
      return;
    }
    this.runStep(this.index + 1);
  }

  /** V5 둘째 뒤의 '둘째가 더 컸어요 · 비슷했어요 · 소리가 깨졌어요'. */
  compare(value: VCompare) {
    const run = this.run;
    if (run === null || !run.comparing) return;
    run.comparing = false;
    run.v.compare = value;
    this.push(run, "press", { code: value });
    this.deps.wake();
    this.finishStep(run);
    this.runStep(this.index + 1);
  }

  /** '준비 다시 하기'(true) · '그대로 하기'(false). */
  redo(again: boolean) {
    const next = this.redoNext;
    if (this.over || next === null) return;
    this.redoNext = null;
    this.runStep(again ? 0 : next);
  }

  /** '멈추기': 도는 차례를 그대로 기록하고 끝낸다. */
  stop() {
    if (this.over) return;
    const run = this.run;
    if (run !== null) {
      this.push(run, "abort-call", { code: "user" });
      run.record.stopReason ??= "user";
      run.record.stopMethod ??= "abort";
      this.finishStep(run);
    }
    this.close(run);
    this.on.view(null);
    this.on.done({ hidden: this.hidden, stopped: true, failed: null });
  }

  /** 쪽을 떠날 때: 알림 없이 모두 끊는다. */
  dispose() {
    if (this.over) return;
    const run = this.run;
    if (run !== null) {
      run.done = true;
      this.clearTimers(run);
      this.run = null;
    }
    this.close(run);
  }

  note(type: "hidden" | "visible") {
    if (type === "hidden") this.hidden += 1;
    if (this.run !== null) this.push(this.run, type);
  }

  /** 답을 한 번만 받는 부름(상한 안에 답이 없으면 otherwise 로 잇는다). */
  private once(
    ms: number,
    otherwise: boolean,
    call: (reply: (ok: boolean) => void) => void,
    then: (ok: boolean) => void,
  ) {
    let settled = false;
    const reply = (ok: boolean) => {
      if (settled || this.over) return;
      settled = true;
      this.clearRoundTimers();
      then(ok);
    };
    this.roundTimers.push(this.deps.later(() => reply(otherwise), ms));
    try {
      call(reply);
    } catch {
      reply(false);
    }
  }

  private fail(reason: string) {
    const run = this.run;
    if (run !== null) this.finishStep(run);
    this.close(run);
    this.on.view({ kind: reason === NOT_ALLOWED ? "denied" : "failed" });
    this.on.done({ hidden: this.hidden, stopped: true, failed: reason });
  }

  /** 라운드를 닫는다: 타이머 · 소리 · 마이크를 끊고 유형을 되돌린다. */
  private close(run: Run | null) {
    this.over = true;
    this.clearRoundTimers();
    this.unwatch?.();
    this.unwatch = null;
    this.deps.sound.cancel();
    if (run?.micOpen === true) tryCall(() => run.rec?.abort());
    if (this.changed) {
      this.changed = false;
      this.deps.setSessionType(SESSION_TYPE_RESTORE);
    }
  }

  // ---- 차례 ----

  private runStep(index: number) {
    if (this.over) return;
    const plan = this.plan[index];
    if (plan === undefined) {
      this.close(null);
      this.on.done({ hidden: this.hidden, stopped: false, failed: null });
      return;
    }
    this.index = index;
    const prev = this.ctx.prevEnd();
    const v: Run["v"] = {
      kind: plan.kind,
      rep: plan.rep,
      answer: null,
      result: null,
      apple: null,
    };
    const run: Run = {
      plan,
      v,
      record: {
        id: 0,
        ...this.ctx.header,
        resetStep: "as-is",
        strategy: "VR",
        lang: LANG_OF.VR,
        pressedAt: this.deps.isoNow(),
        tapAt: this.deps.now(),
        sincePrevEndMs: null,
        prevStopReason: prev.reason,
        prevStopMethod: prev.method,
        ttsBetween: null,
        webAudioState: this.deps.output().state,
        audioSessionType: this.deps.session().type,
        visibilityAtStart: this.deps.visibility(),
        attempts: [],
        events: [],
        stopReason: null,
        stopMethod: null,
        droppedInterims: 0,
        autoRun: this.autoRun,
        autoStep: plan.step,
        decoy: null,
        unlockBefore: null,
        round: null,
        v,
      },
      rec: null,
      attempt: 0,
      micOpen: false,
      micLive: false,
      real: false,
      onLive: null,
      onDrop: null,
      onEnd: null,
      timers: [],
      quiet: null,
      soundCalled: false,
      reopens: 0,
      loops: 0,
      closing: false,
      asking: false,
      comparing: false,
      endAt: null,
      done: false,
    };
    this.run = run;
    this.on.view({ kind: "wait" });
    this.pushOut(run, "audio-out", "step");
    const begin = () => {
      if (plan.loop) {
        if (plan.mic === "inside") this.openReady(run);
        else this.loopSound(run);
      } else if (plan.mic === "inside") this.insideSound(run);
      else if (plan.mic === "before") this.soundAfterMic(run);
      else this.playSound(run, () => this.afterSound(run));
    };
    // 첫 차례(누름 바로 뒤)는 기다리지 않는다
    if (index === 0) begin();
    else this.after(run, V_STEP_GAP_MS, begin);
  }

  private finishStep(run: Run) {
    if (run.done) return;
    run.done = true;
    this.clearTimers(run);
    if (this.run === run) this.run = null;
    this.on.finish(run.record, run.endAt);
  }

  private ask(run: Run) {
    run.asking = true;
    this.on.view({ kind: "ask" });
  }

  // ---- 준비 ----

  private loopSound(run: Run) {
    if (run.closing || (run.plan.mic === "inside" && !run.micLive)) return;
    this.on.view({
      kind: run.plan.mic === "inside" ? "ready-high" : "ready-low",
    });
    run.loops += 1;
    this.playSound(run, () =>
      this.after(run, V_LOOP_GAP_MS, () => this.loopSound(run)),
    );
  }

  /** 준비 둘째 걸음: 버림을 열어 둔 채 소리를 되풀이한다. 버림이 저절로 끝나면 소리를 멈추고 다시 연다. */
  private openReady(run: Run) {
    run.onDrop = () => {
      this.deps.sound.cancel();
      this.clearTimers(run);
      this.on.view({ kind: "wait" });
      run.reopens += 1;
      if (run.reopens > V_READY_REOPEN_MAX) this.fail("mic");
      else this.after(run, V_REOPEN_GAP_MS, () => this.openReady(run));
    };
    if (!this.openMic(run, false)) {
      this.fail("mic");
      return;
    }
    const cap = this.after(run, V_READY_OPEN_WAIT_MS, () => this.fail("mic"));
    run.onLive = () => {
      this.deps.cancelLater(cap);
      this.loopSound(run);
    };
  }

  // ---- 소리와 마이크의 차례 ----

  /** V1 · V5: 버림이 열린 동안 소리를 내고, 닫은 뒤 묻는다. 소리 앞에 버림이 저절로 끝나면 다시 연다. */
  private insideSound(run: Run) {
    run.onDrop = () => {
      if (run.soundCalled || run.reopens >= V_REOPEN_MAX) return;
      run.reopens += 1;
      this.clearTimers(run);
      this.after(run, V_REOPEN_GAP_MS, () => this.insideSound(run));
    };
    this.openMic(run, false);
    this.whenLive(run, V_OPEN_WAIT_MS, () =>
      this.after(run, ROUND2_SOUND_AFTER_AS_MS, () =>
        this.playSound(run, () =>
          this.after(run, ROUND2_SOUND_TAIL_MS, () =>
            this.closeMic(run, () => this.ask(run)),
          ),
        ),
      ),
    );
  }

  /** V2 · V3 · V4 · V6 둘째: 버림을 열었다 닫고 0.3초 뒤 소리. V4 는 닫힌 바로 뒤 playback 으로 바꾼다. */
  private soundAfterMic(run: Run) {
    const from = this.deps.now();
    this.openMic(run, false);
    this.whenLive(run, V_OPEN_WAIT_MS, () => {
      const hold = Math.max(
        V_OPEN_HOLD_MS,
        A_DECOY_MS - (this.deps.now() - from),
      );
      this.after(run, hold, () =>
        this.closeMic(run, () => {
          if (run.plan.playback) this.setType(run, "playback");
          this.after(run, V_CLOSE_GAP_MS, () =>
            this.playSound(run, () => this.afterSound(run)),
          );
        }),
      );
    });
  }

  /** 소리 뒤: 진짜가 없으면 묻고, 끊은 소리면 곧바로, 아니면 1초 뒤 진짜를 연다(V4 는 열기 직전에 auto 로 되돌린다). */
  private afterSound(run: Run) {
    if (!run.plan.real) {
      this.ask(run);
      return;
    }
    if (run.plan.cut) {
      this.openReal(run);
      return;
    }
    this.on.view({ kind: "wait" });
    this.after(run, DECOY_GAP_MS, () => {
      if (run.plan.playback) this.setType(run, SESSION_TYPE_RESTORE);
      this.openReal(run);
    });
  }

  /** 진짜 듣기: 시작 알림이 오면 'apple' 을 말하라고 보인다(알림이 늦어도 첫말이 잘리지 않게). */
  private openReal(run: Run) {
    this.on.view({ kind: "wait" });
    run.v.result = false;
    run.v.apple = false;
    this.pushOut(run, "audio-out", "real");
    run.onDrop = () => {
      run.record.stopReason ??= "natural";
      this.clearTimers(run);
      this.ask(run);
    };
    if (!this.openMic(run, true)) {
      run.record.stopReason ??= "start-failed";
      this.ask(run);
      return;
    }
    this.whenLive(run, V_SAY_FALLBACK_MS, () => {
      this.push(run, "prompt", { code: "apple" });
      this.on.view({ kind: "say" });
      this.after(run, V_NO_RESULT_MS, () => {
        if (run.v.result !== true) this.closeReal(run, "no-result");
      });
      this.after(run, MAX_LISTEN_MS, () => this.closeReal(run, "cap"));
    });
  }

  private closeReal(run: Run, reason: StopReason) {
    if (run.closing) return;
    run.closing = true;
    this.clearTimers(run);
    this.on.view({ kind: "wait" });
    run.record.stopReason ??= reason;
    run.record.stopMethod ??= "stop";
    this.closeMic(run, () => this.ask(run));
  }

  // ---- 인식 ----

  /** 새 인식 객체로 start. 못 열면 false(까닭은 사건으로 남는다). */
  private openMic(run: Run, real: boolean): boolean {
    const rec = this.deps.createRecognition();
    const attempt = run.record.attempts.length;
    if (rec === null) {
      this.push(run, "no-recognition");
      return false;
    }
    rec.lang = run.record.lang;
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    this.attach(run, rec, attempt);
    run.rec = rec;
    run.attempt = attempt;
    run.real = real;
    run.micOpen = true;
    run.micLive = false;
    const at = this.deps.now();
    // 들은 글은 남기지 않는다(lastText 는 늘 빈 글)
    run.record.attempts.push({
      startCallAt: at,
      nth: this.ctx.nextNth(),
      lastText: "",
    });
    if (attempt === 0) {
      const prevAt = this.ctx.prevEnd().at;
      run.record.sincePrevEndMs = prevAt === null ? null : at - prevAt;
      run.record.ttsBetween = this.ctx.spokeSinceEnd();
    }
    this.push(run, "start-call");
    try {
      rec.start();
      return true;
    } catch (error) {
      run.micOpen = false;
      this.push(run, "start-threw", errorFields(error));
      return false;
    }
  }

  private attach(run: Run, rec: RoundRecognition, attempt: number) {
    const current = () =>
      this.run === run && run.attempt === attempt && !run.done;
    const log = (type: ProbeEvent["type"]) => () =>
      this.push(run, type, {}, attempt);
    rec.onaudiostart = () => {
      this.push(run, "audiostart", {}, attempt);
      if (!current()) return;
      run.micLive = true;
      const live = run.onLive;
      run.onLive = null;
      live?.();
    };
    rec.onsoundstart = log("soundstart");
    rec.onspeechstart = log("speechstart");
    rec.onspeechend = log("speechend");
    rec.onsoundend = log("soundend");
    rec.onaudioend = log("audioend");
    rec.onresult = (event) => {
      // 버림이 들은 것은 쓰지도 남기지도 않는다
      if (!current() || !run.real) return;
      let text = "";
      let final = false;
      for (let i = 0; i < event.results.length; i++) {
        const result = event.results[i];
        text += result?.[0]?.transcript ?? "";
        if (i >= event.resultIndex && result?.isFinal === true) final = true;
      }
      if (text.trim() === "") return;
      const apple = hasWord(text, "apple");
      const news = !run.v.result || (apple && !run.v.apple);
      run.v.result = true;
      if (apple) run.v.apple = true;
      if (news || keepResultEvent(run.record, { attempt, final })) {
        this.push(
          run,
          "result",
          { final, ...(apple ? { apple: true } : {}) },
          attempt,
        );
      } else {
        run.record.droppedInterims += 1;
      }
      if (run.closing) return;
      if (run.quiet !== null) this.deps.cancelLater(run.quiet);
      run.quiet = this.after(run, ROUND_SILENCE_MS, () =>
        this.closeReal(run, "silence"),
      );
    };
    rec.onerror = (event) => {
      this.push(
        run,
        "error",
        { code: event.error ?? "", message: event.message ?? "" },
        attempt,
      );
      // 마이크를 거절한 것은 다시 열어도 풀리지 않는다. 곧바로 멈추고 허용해 달라고 알린다
      if (current() && event.error === NOT_ALLOWED) this.fail(NOT_ALLOWED);
    };
    rec.onend = () => {
      this.push(run, "end", {}, attempt);
      if (!current()) return;
      run.micOpen = false;
      run.micLive = false;
      run.endAt = this.deps.now();
      const next = run.onEnd ?? run.onDrop;
      run.onEnd = null;
      run.onDrop = null;
      next?.();
    };
  }

  /** 시작 알림이 오거나 상한이 지나면 한 번 잇는다. */
  private whenLive(run: Run, ms: number, then: () => void) {
    let called = false;
    const go = () => {
      if (called) return;
      called = true;
      run.onLive = null;
      this.deps.cancelLater(cap);
      then();
    };
    const cap = this.after(run, ms, go);
    run.onLive = go;
  }

  /** 인식을 stop 으로 닫고 end 뒤에 잇는다. 이미 끝났으면 곧바로, end 가 안 오면 상한 뒤 abort 하고 잇는다. */
  private closeMic(run: Run, then: () => void) {
    run.onLive = null;
    run.onDrop = null;
    if (!run.micOpen) {
      then();
      return;
    }
    const cap = this.after(run, END_WAIT_MS, () => {
      run.onEnd = null;
      run.micOpen = false;
      run.micLive = false;
      run.endAt = this.deps.now();
      this.push(run, "end-missing");
      tryCall(() => run.rec?.abort());
      then();
    });
    run.onEnd = () => {
      this.deps.cancelLater(cap);
      then();
    };
    this.push(run, "stop-call");
    tryCall(() => run.rec?.stop());
  }

  // ---- 소리 · 유형 ----

  /** 소리를 한 번 낸다. 끝 · 끊음 · 오류 · 상한 가운데 먼저 온 것 뒤에 한 번 잇는다. */
  private playSound(run: Run, then: () => void) {
    // 준비의 되풀이는 처음 몇 번만 사건으로 남긴다
    const keep = run.loops <= V_LOOP_KEEP;
    const utterance = run.plan.mic === "inside" ? "line" : "bare";
    const log = (
      type: ProbeEvent["type"],
      code?: string,
      place?: "sound-call" | "sound-start" | "sound-end",
    ) => {
      if (!keep) return;
      this.push(run, type, {
        utterance,
        ...(code === undefined ? {} : { code }),
      });
      if (place !== undefined) this.pushOut(run, "audio-out", place);
    };
    let settled = false;
    const live = () => !settled && !run.done && this.run === run;
    const finish = () => {
      settled = true;
      this.deps.cancelLater(cap);
      then();
    };
    const cap = this.after(run, A_SOUND_END_WAIT_MS, () => {
      if (!live()) return;
      log("speak-end-missing");
      this.deps.sound.cancel();
      finish();
    });
    run.soundCalled = true;
    if (!run.plan.loop) this.on.view({ kind: "listen" });
    this.ctx.markSpoke();
    log("speak-call", undefined, "sound-call");
    this.deps.sound.speak(
      {
        text: V_SOUND_URL,
        ...(run.plan.boost ? { boost: V_BOOST_GAIN } : {}),
      },
      {
        start: (label) => {
          if (!live()) return;
          log("speak-start", label, "sound-start");
          if (!run.plan.cut) return;
          this.after(run, V_CUT_MS, () => {
            if (!live()) return;
            log("speak-end", `cut ${this.deps.cut()}`, "sound-end");
            finish();
          });
        },
        end: () => {
          if (!live()) return;
          log("speak-end", undefined, "sound-end");
          finish();
        },
        error: (code) => {
          if (!live()) return;
          log("speak-error", code);
          finish();
        },
      },
    );
  }

  private setType(run: Run, type: string) {
    const result = this.deps.setSessionType(type);
    if (result !== undefined) {
      this.changed = result.after !== SESSION_TYPE_RESTORE;
    }
    this.push(run, "session-type", {
      code:
        result === undefined
          ? "unsupported"
          : `${result.before}>${result.after}${result.threw === undefined ? "" : ` ${result.threw}`}`,
    });
  }

  // ---- 작은 도움 ----

  private push(
    run: Run,
    type: ProbeEvent["type"],
    more: Omit<ProbeEvent, "type" | "at" | "attempt"> = {},
    attempt: number = run.attempt,
  ) {
    if (run.done) return;
    run.record.events.push({ type, at: this.deps.now(), attempt, ...more });
  }

  /** 그때의 소리 출력 값과 오디오 세션 유형 · 상태를 남긴다. */
  private pushOut(run: Run, type: "audio-out" | "session-state", code: string) {
    const session = this.deps.session();
    this.push(run, type, {
      code,
      out: {
        ...this.deps.output(),
        type: session.type,
        session: session.state,
      },
    });
  }

  private after(run: Run, ms: number, fn: () => void): number {
    const id = this.deps.later(() => {
      if (!run.done && this.run === run) fn();
    }, ms);
    run.timers.push(id);
    return id;
  }

  private clearTimers(run: Run) {
    for (const id of run.timers) this.deps.cancelLater(id);
    run.timers = [];
    run.quiet = null;
  }

  private clearRoundTimers() {
    for (const id of this.roundTimers) this.deps.cancelLater(id);
    this.roundTimers = [];
  }
}
