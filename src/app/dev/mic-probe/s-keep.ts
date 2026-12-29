// 마이크 점검 쪽 'S 라운드'의 기록을 기기에 남기고 스스로 다시 보내기(브리프 2026-12-23-밤-수업-마이크/task-impl-probe-keep · 13절 C292 보완 3).
// 배포 로그는 1시간만 남으므로, 제때 읽지 못해도 30분짜리 점검을 다시 돌리지 않게 한다.
// - 남김: 러너가 보내는 줄을 보낼 때마다 기기 저장소에 덧붙인다. 마지막 판 하나만 두고, 상한을 넘으면 lines 의 오래된 것부터 버린다. 들은 글은 보내는 줄에
//   이미 길이뿐이다.
// - 다시 보냄: 판이 끝난 뒤 쪽이 열려 있으면 keep 분마다 keepn 번까지, 그리고 쪽을 새로 열거나 쪽이 다시 보일 때(끝난 판 · 10분 넘게 멈춘 판) 한 번.
//   원래 줄에 resent(몇 번째)와 resentAt 만 더하고, 처음과 끝에 part "resent" 한 줄씩 둔다(again 은 러너의 줄에서
//   직접 입력을 다시 켜서 잰 값이다). 새 판이 시작되면 저장소는 새 판이 쓰고, 다 보낸
//   적이 없는 앞 판은 메모리에 쥔 채 새 판 뒤에서 보낸다(새 판의 시작 · 듣기 · 화면 켜 두기에 닿지 않는다. 쪽이 닫히면 잃는다).
// - 언제 보낼지는 늘 저장소에서 다시 읽어 정한다(다른 탭이 보냈거나 이어 적을 수 있다).
// - React · DOM 없는 모듈이고 시계 · 저장소 · 보내기는 deps 로 받아 단위 시험(tests/unit/mic-probe-round-s-keep.test.ts)이 가짜로 돌린다.

const MINUTE_MS = 60_000;
/** 저장 글의 상한(글자). 사파리의 저장소 한도는 쪽 전체에 5MB(약 260만 글자)쯤이다. 30분 한 판은 10만 글자 안팎이다. */
export const S_KEPT_MAX_CHARS = 400_000;
/** 저장소가 비좁아 못 담으면 상한을 이만큼으로 줄여 다시 담아 본다. */
const KEPT_MAX_STEPS = [
  S_KEPT_MAX_CHARS,
  S_KEPT_MAX_CHARS / 4,
  S_KEPT_MAX_CHARS / 16,
];
/** 끝 줄이 없는 판을 멈춘 것으로 보기까지. */
export const S_STALL_MS = 10 * MINUTE_MS;
/** 이보다 오래된 판은 다시 보내지 않고 지운다. */
export const S_KEPT_LIFE_MS = 7 * 24 * 60 * MINUTE_MS;
/** 다시 보내다 만(쪽이 닫힘 · 못 보낸 줄이 있음) 판을 다시 보내기까지. 다른 탭이 지금 보내는 중일 수도 있어 조금 기다린다. */
export const S_TRY_MS = 3 * MINUTE_MS;
/** 다시 보내는 줄 사이의 틈 · 답을 기다리는 상한 · 처음부터 하나도 안 갈 때 그만두는 수. */
const GAP_MS = 200;
const REPLY_WAIT_MS = 15_000;
const GIVE_UP_AFTER = 5;

export type SKeepOptions = {
  /** keep — 다시 보내는 간격(주소 값은 분, 소수도 됨). 0 이면 끔. */
  everyMs: number;
  /** keepn — 판이 끝난 뒤 쪽이 열려 있는 동안 저절로 다시 보내는 수. 이때까지 화면을 켜 둔다. */
  times: number;
};
/** 주소의 물음표 값을 읽는다. 없거나 틀리면 처음 값(로그가 1시간 남으므로 25분마다 두 번). */
export function sKeepOptionsOf(search: string): SKeepOptions {
  const query = new URLSearchParams(search);
  const number = (key: string, or: number, max: number) => {
    const raw = query.get(key);
    const value = raw === null || raw.trim() === "" ? Number.NaN : Number(raw);
    return Number.isFinite(value) ? Math.min(max, Math.max(0, value)) : or;
  };
  return {
    everyMs: Math.round(number("keep", 25, 1_440) * MINUTE_MS),
    times: Math.round(number("keepn", 2, 100)),
  };
}

// ---- 저장의 꼴 ----

/** 보낸 줄 하나(로그 몸 그대로). */
type SKeptRow = Record<string, unknown> & { part: string; run: string };
export type SKept = {
  v: 1;
  run: string;
  /** 마지막 줄을 보낸 때(벽시계 ms). */
  lastAt: number;
  ended: boolean;
  /** 모든 줄을 다시 보낸 마지막 때 · 다시 보내기를 시작한 마지막 때 · 다시 보내기를 시작한 수. */
  sentAt: number | null;
  triedAt: number | null;
  resent: number;
  /** 상한 때문에 버린 줄 수. */
  dropped: number;
  rows: SKeptRow[];
};

const isRow = (value: unknown): value is SKeptRow => {
  const row = value as Partial<SKeptRow> | null;
  return typeof row?.part === "string" && typeof row.run === "string";
};
function rowOf(body: string): SKeptRow | null {
  try {
    const row: unknown = JSON.parse(body);
    return isRow(row) && row.kind === "roundS" ? row : null;
  } catch {
    return null;
  }
}

/** 저장 글을 읽는다. 꼴이 다르면 null. */
export function sKeptOf(raw: string | null): SKept | null {
  if (raw === null) return null;
  try {
    const kept = JSON.parse(raw) as Partial<SKept> | null;
    return kept?.v === 1 &&
      typeof kept.run === "string" &&
      typeof kept.lastAt === "number" &&
      typeof kept.resent === "number" &&
      Array.isArray(kept.rows) &&
      kept.rows.every(isRow)
      ? (kept as SKept)
      : null;
  } catch {
    return null;
  }
}

/** 버리는 차례(작은 것부터). 무음 상태를 말하는 줄은 늦게 버리고, 처음과 끝 줄은 버리지 않는다. */
const DROP_RANK: Record<string, number> = {
  lines: 0,
  gate: 1,
  mid: 1,
  note: 1,
  devices: 1,
  begin: 3,
  end: 3,
};
function fitted(kept: SKept, max: number): SKept {
  let size = JSON.stringify(kept).length;
  let { rows } = kept;
  for (let rank = 0; rank < 3 && size > max; rank += 1) {
    rows = rows.filter((row) => {
      if (size <= max || (DROP_RANK[row.part] ?? 2) !== rank) return true;
      size -= JSON.stringify(row).length + 1;
      return false;
    });
  }
  return {
    ...kept,
    rows,
    dropped: kept.dropped + kept.rows.length - rows.length,
  };
}

/** 줄 하나를 덧붙인다. 다른 판의 줄이면 앞 판을 버리고 새로 시작한다. */
export function sKeptWith(
  kept: SKept | null,
  body: string,
  now: number,
  max = S_KEPT_MAX_CHARS,
): SKept | null {
  const row = rowOf(body);
  if (row === null) return kept;
  const from: SKept =
    kept?.run === row.run
      ? kept
      : {
          v: 1,
          run: row.run,
          lastAt: now,
          ended: false,
          sentAt: null,
          triedAt: null,
          resent: 0,
          dropped: 0,
          rows: [],
        };
  return fitted(
    {
      ...from,
      lastAt: now,
      // 끝 줄 뒤에 쪽 사건 줄(되살아난 쪽)이 더 올 수 있다
      ended: from.ended || row.part === "end",
      rows: [...from.rows, row],
    },
    max,
  );
}

// ---- 다시 보내기의 판단과 줄 ----

/** 이 판을 다시 보내도 되는 가장 이른 때. */
export function sResendAt(kept: SKept, everyMs: number): number {
  return Math.max(
    Math.max(kept.lastAt, kept.sentAt ?? 0) + everyMs,
    kept.ended ? 0 : kept.lastAt + S_STALL_MS,
    kept.triedAt === null ? 0 : kept.triedAt + S_TRY_MS,
  );
}

/** 다시 보내는 줄. 원래 칸은 그대로다(러너의 줄에는 이 두 칸이 없다 — 시험이 지킨다). */
export const sResentLineOf = (
  row: Record<string, unknown>,
  resent: number,
  now: number,
) => ({ ...row, resent, resentAt: new Date(now).toISOString() });

export type SKeeperDeps = {
  later(fn: () => void, ms: number): number;
  cancelLater(id: number): void;
  /** 벽시계(ms). */
  wall(): number;
  options(): SKeepOptions;
  /** 기기 저장소. 던지지 않는다(못 쓰면 null · 거짓). */
  store: {
    read(): string | null;
    write(raw: string): boolean;
    clear(): void;
  };
  send(body: string, reply: (ok: boolean) => void): void;
  /** 화면 켜 두기. 같은 값으로 다시 부르면 다시 건다(가려지면 브라우저가 푼다). */
  awake(on: boolean): void;
  /** 다시 보낸 줄 수를 화면에. null 이면 지운다. */
  shown(count: number | null): void;
  /** 새 판 뒤에서 앞 판의 기록을 보내는 중인가를 화면에. */
  together(on: boolean): void;
};

/** 쪽 하나에서 기록을 남기고 다시 보내는 것. */
export class SKeeper {
  private opened = false;
  /** 이 쪽에서 판이 도는 중인가. */
  private live = false;
  private sending = false;
  private holding = false;
  /** 다시 보내기를 그만두게 하는 번호(새 판 · 닫힘). */
  private turn = 0;
  private timer: number | null = null;
  /** 새 판 뒤에서 보내는 앞 판의 수 · 그것을 그만두게 하는 번호(닫힘). */
  private behind = 0;
  private closes = 0;
  /** 저장소를 못 쓸 때만 들고 있는 판. */
  private memory: SKept | null = null;

  constructor(private readonly deps: SKeeperDeps) {}

  /** 쪽이 열렸다. 새로 불러와 잇는 판이 있으면 check 는 거짓이다. */
  open(check: boolean) {
    this.opened = true;
    if (check) this.check();
  }

  /** 쪽을 떠난다. */
  close() {
    this.opened = false;
    this.closes += 1;
    this.cancel();
    this.hold(false);
  }

  /** 러너가 보내는 줄 하나. */
  record(body: string) {
    const row = rowOf(body);
    if (row === null) return;
    if (row.part === "begin" || row.part === "resume") {
      this.cancel();
      this.live = true;
      const { everyMs, times } = this.deps.options();
      // 끝난 뒤가 아니라 시작 누름 때부터 잡아, 점검이 놓는 틈에 화면이 꺼지지 않게 한다
      this.hold(everyMs > 0 && times > 0);
      this.deps.shown(null);
    }
    const last = this.read();
    if (last !== null && last.run !== row.run) void this.sendBehind(last);
    const kept = sKeptWith(last, body, this.deps.wall());
    if (kept !== null) this.write(kept);
    if (row.part === "end") {
      this.live = false;
      this.arm();
    }
  }

  /** 쪽이 다시 보인다. */
  show() {
    if (this.live) return;
    if (this.holding) this.deps.awake(true);
    this.check();
  }

  /** 다시 보낼 때면 보내고, 아니면 다음 때를 맞춘다(쪽을 열 때 · 다시 보일 때 · 정한 때). */
  private check() {
    if (this.sending) return;
    const kept = this.read();
    const now = this.deps.wall();
    if (kept !== null && now - kept.lastAt >= S_KEPT_LIFE_MS) {
      this.memory = null;
      this.deps.store.clear();
    } else if (kept !== null) {
      const { everyMs } = this.deps.options();
      if (everyMs > 0 && now >= sResendAt(kept, everyMs)) {
        void this.resend(kept);
        return;
      }
    }
    this.arm();
  }

  /** 다음에 저절로 다시 보낼 때를 맞춘다. 다 했으면 화면 켜 두기를 놓는다. */
  private arm() {
    this.cancelTimer();
    const kept = this.read();
    const { everyMs, times } = this.deps.options();
    if (
      !this.opened ||
      this.live ||
      kept === null ||
      everyMs <= 0 ||
      kept.resent >= times
    ) {
      this.hold(false);
      return;
    }
    // 못 보낸 판도 저절로는 간격을 지켜 보낸다(끊긴 망에서 횟수를 곧바로 다 쓰지 않게)
    const at = Math.max(
      sResendAt(kept, everyMs),
      (kept.triedAt ?? 0) + everyMs,
    );
    this.timer = this.deps.later(
      () => {
        this.timer = null;
        this.check();
      },
      Math.max(GAP_MS, at - this.deps.wall()),
    );
  }

  private async resend(kept: SKept) {
    const { deps } = this;
    this.cancel();
    this.sending = true;
    const mine = this.turn;
    // 먼저 적어 다른 탭이 겹쳐 보내지 않게 한다
    this.write({ ...kept, resent: kept.resent + 1, triedAt: deps.wall() });
    const sent = await this.sendAll(kept, () => mine === this.turn);
    if (sent === null) return;
    this.sending = false;
    const latest = this.read();
    if (latest?.run === kept.run && sent === kept.rows.length) {
      this.write({ ...latest, sentAt: deps.wall() });
    }
    if (sent > 0) deps.shown(sent);
    this.arm();
  }

  /** 새 판에 자리를 내준 앞 판을 뒤에서 한 번 보낸다. 다 보낸 지 keep 분이 안 됐으면 보내지 않는다. */
  private async sendBehind(kept: SKept) {
    const { deps } = this;
    const { everyMs } = deps.options();
    const now = deps.wall();
    if (
      everyMs <= 0 ||
      now - kept.lastAt >= S_KEPT_LIFE_MS ||
      (kept.sentAt !== null && now < kept.sentAt + everyMs)
    ) {
      return;
    }
    const mine = this.closes;
    this.behind += 1;
    deps.together(true);
    // 시작 누름 안에서는 새 판의 일만 하게 한 틈 뒤에 보낸다
    await new Promise<void>((resolve) => deps.later(resolve, GAP_MS));
    await this.sendAll(kept, () => mine === this.closes);
    this.behind -= 1;
    if (this.behind === 0) deps.together(false);
  }

  /** 한 판의 줄을 차례대로 보내고 간 줄 수를 돌려준다. going 이 거짓이 되면 그만두고 null 이다. */
  private async sendAll(
    kept: SKept,
    going: () => boolean,
  ): Promise<number | null> {
    const { deps } = this;
    const resent = kept.resent + 1;
    const count = kept.rows.length;
    let sent = 0;
    const edge = (at: "start" | "end") =>
      this.post(
        sResentLineOf(
          {
            ...{ kind: "roundS", part: "resent", run: kept.run, edge: at },
            ...{ count, sent, failed: at === "end" ? count - sent : 0 },
            ...{ ended: kept.ended, dropped: kept.dropped },
          },
          resent,
          deps.wall(),
        ),
      );
    if (!going()) return null;
    await edge("start");
    for (const [i, row] of kept.rows.entries()) {
      if (!going() || (sent === 0 && i >= GIVE_UP_AFTER)) break;
      if (await this.post(sResentLineOf(row, resent, deps.wall()))) sent += 1;
    }
    if (!going()) return null;
    await edge("end");
    return going() ? sent : null;
  }

  /** 줄 하나를 보내고 답(또는 상한)과 짧은 틈을 기다린다. */
  private post(line: Record<string, unknown>): Promise<boolean> {
    const { deps } = this;
    return new Promise((resolve) => {
      let over = false;
      const done = (ok: boolean) => {
        if (over) return;
        over = true;
        deps.cancelLater(cap);
        deps.later(() => resolve(ok), GAP_MS);
      };
      const cap = deps.later(() => done(false), REPLY_WAIT_MS);
      deps.send(JSON.stringify(line), done);
    });
  }

  private hold(on: boolean) {
    if (on === this.holding) return;
    this.holding = on;
    this.deps.awake(on);
  }
  private cancelTimer() {
    if (this.timer !== null) this.deps.cancelLater(this.timer);
    this.timer = null;
  }
  private cancel() {
    this.turn += 1;
    this.sending = false;
    this.cancelTimer();
  }

  private read() {
    return this.memory ?? sKeptOf(this.deps.store.read());
  }
  /** 비좁으면 더 줄여 담고, 아예 못 쓰면 이 쪽이 열려 있는 동안만 들고 있는다. */
  private write(kept: SKept) {
    const { store } = this.deps;
    for (const max of KEPT_MAX_STEPS) {
      if (store.write(JSON.stringify(fitted(kept, max)))) {
        this.memory = null;
        return;
      }
    }
    store.clear();
    this.memory = kept;
  }
}
