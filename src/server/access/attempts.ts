import "server-only";

// 가족 접근 코드 제출: IP 마다 실패 세기 · 잠금 · 하루 지난 IP 행 지우기(10절 · 5절 parent_auth, plan-p03b 파일별 값 3, C56 (3)).
// 다른 집의 코드를 맞혀 볼 수 있는 길은 모두 countedByIp 를 지난다: 코드와 링크 넣기, 집 이름 확인 뒤의 '네', 자기 코드 정하기(own-code.ts).
// 시각은 부르는 쪽이 한 시계 값(now)으로 넘기고, 질의 SQL 안에서 현재 시각 함수를 쓰지 않는다(매개변수로 넘긴다).
import { and, eq, lt } from "drizzle-orm";
import { z } from "zod";
import {
  accessKeyMaterial,
  decodeAccessCodeHash,
  hashIp,
} from "@/core/access-token";
import { parentAuth } from "@/db/schema/operations";
import { findFamilyByCode } from "@/server/access/code";
import { issueFamilyCookie } from "@/server/access/family";
import { type Db, getDb, type Tx } from "@/server/db";
import { getSettings } from "@/server/settings";

/** 5절 'IP 는 해시로 두고 하루 뒤 지운다'. 개인정보 고정 규칙이라 이름 붙인 상수다(C57). */
export const ACCESS_IP_RETENTION_MS = 24 * 60 * 60 * 1000;
const SECONDS_PER_DAY = 24 * 60 * 60;
const MS_PER_SECOND = 1000;
const MS_PER_MINUTE = 60 * 1000;

const positiveInt = z.number().int().positive();
const SETTING_SCHEMAS = {
  "access.cookie_days": positiveInt,
  "parent.pin_max_attempts": positiveInt,
  "parent.lock_minutes": positiveInt,
};

export type CodeDeps = {
  ip: string;
  now: Date;
  db?: Db;
  env?: Readonly<Record<string, string | undefined>>;
};
export type NewCookie = { token: string; maxAgeSeconds: number };
type Refused =
  | { kind: "wrong" }
  | { kind: "locked"; retryAfterSeconds: number }
  | { kind: "not_configured" };
export type SubmitResult =
  | ({ kind: "ok" } & NewCookie)
  /** 맞는 코드다. 집 이름을 보이고 '네'를 누르면 confirmed 로 다시 보낸다. 쿠키는 아직 없다. */
  | { kind: "confirm"; home: string }
  | Refused;

type Attempt<T> = (
  tx: Tx,
  context: { keyMaterial: string; cookieSeconds: number },
) => Promise<T | undefined>;

/**
 * 코드를 다루는 일 하나를 그 IP 의 셈 안에서 한다. 잠겨 있으면 하지 않고, attempt 가 undefined 를 돌려주면 틀린 것으로 센다.
 * 맞아도 셈은 그대로 둔다. 되돌리면 자기 집의 코드를 사이사이 넣으며 다른 집의 코드를 끝없이 맞혀 볼 수 있다(C369). 셈은 잠금이 지났을 때와
 * 마지막으로 틀린 지 하루가 지났을 때 0 이 된다.
 * 키 재료가 없거나 풀리지 않으면 DB 를 건드리지 않고 not_configured(실패로 세지 않는다). 설정 행이 없으면 SettingMissingError 가 그대로 나간다.
 */
export async function countedByIp<T>(
  { ip, now, db, env = process.env }: CodeDeps,
  attempt: Attempt<T>,
): Promise<{ kind: "done"; value: T } | Refused> {
  const keyMaterial = accessKeyMaterial(env);
  if (!keyMaterial || !decodeAccessCodeHash(keyMaterial)) {
    return { kind: "not_configured" };
  }
  const conn = db ?? getDb();
  const settings = await getSettings(SETTING_SCHEMAS, { db: conn });
  const ipHash = await hashIp(ip, keyMaterial);
  const nowMs = now.getTime();

  return conn.transaction(async (tx) => {
    // (가) 하루 지난 IP 행을 지운다
    await tx
      .delete(parentAuth)
      .where(
        and(
          eq(parentAuth.kind, "access_ip"),
          lt(parentAuth.updatedAt, new Date(nowMs - ACCESS_IP_RETENTION_MS)),
        ),
      );
    // (나) 그 IP 행을 넣되 이미 있으면 그대로 둔다. (다) 그 행을 잠그고 읽는다(같은 IP 의 동시 제출은 줄을 선다)
    const lockRow = async () => {
      await tx
        .insert(parentAuth)
        // 코드를 맞히기 전이라 어느 가족인지 모른다
        .values({
          kind: "access_ip",
          familyId: null,
          ipHash,
          failedCount: 0,
          updatedAt: now,
        })
        .onConflictDoNothing({ target: parentAuth.ipHash });
      const [locked] = await tx
        .select({
          id: parentAuth.id,
          failedCount: parentAuth.failedCount,
          lockedUntil: parentAuth.lockedUntil,
        })
        .from(parentAuth)
        .where(eq(parentAuth.ipHash, ipHash))
        .for("update");
      return locked;
    };
    // 앞에 줄 선 제출이 행을 지우고 끝나면 FOR UPDATE 가 0행을 받는다. 그때는 행을 새로 넣고 한 번 더 한다(검토 M-3)
    const row = (await lockRow()) ?? (await lockRow());
    if (!row) throw new Error("접근 코드 IP 행을 읽지 못했습니다");

    // (라) 잠겨 있으면 코드를 보지 않는다
    const lockedUntilMs = row.lockedUntil?.getTime();
    if (lockedUntilMs !== undefined && lockedUntilMs > nowMs) {
      return {
        kind: "locked",
        retryAfterSeconds: Math.ceil((lockedUntilMs - nowMs) / MS_PER_SECOND),
      };
    }

    // (마) 맞으면 셈을 그대로 두고 끝낸다. 셀 것이 없는 행은 남기지 않는다(IP 를 까닭 없이 두지 않게)
    const value = await attempt(tx, {
      keyMaterial,
      cookieSeconds: settings["access.cookie_days"] * SECONDS_PER_DAY,
    });
    if (value !== undefined) {
      if (row.failedCount === 0)
        await tx.delete(parentAuth).where(eq(parentAuth.id, row.id));
      return { kind: "done", value };
    }

    // (바) 틀리면 센다. 잠금이 지난 행이면 0 부터
    const lockExpired = lockedUntilMs !== undefined;
    const failures = (lockExpired ? 0 : row.failedCount) + 1;
    if (failures >= settings["parent.pin_max_attempts"]) {
      const lockMs = settings["parent.lock_minutes"] * MS_PER_MINUTE;
      await tx
        .update(parentAuth)
        .set({
          failedCount: 0,
          lockedUntil: new Date(nowMs + lockMs),
          updatedAt: now,
        })
        .where(eq(parentAuth.id, row.id));
      return {
        kind: "locked",
        retryAfterSeconds: Math.ceil(lockMs / MS_PER_SECOND),
      };
    }
    await tx
      .update(parentAuth)
      .set({ failedCount: failures, lockedUntil: null, updatedAt: now })
      .where(eq(parentAuth.id, row.id));
    return { kind: "wrong" };
  });
}

/**
 * 접근 코드나 초대 링크의 값을 확인한다. 맞으면 먼저 집 이름만 주고, 그 이름을 보고 '네'를 누른 요청(confirmed)에만 쿠키를 준다. 우리 집의 환경 변수
 * 코드에는 묻지 않는다(C367). 초대한 집이 시작한 때는 여기서 적지 않는다(동의할 때다).
 */
export async function submitAccessCode({
  code,
  confirmed = false,
  ...deps
}: CodeDeps & { code: string; confirmed?: boolean }): Promise<SubmitResult> {
  const { now } = deps;
  const result = await countedByIp<SubmitResult>(
    deps,
    async (tx, { keyMaterial, cookieSeconds }) => {
      const family = await findFamilyByCode(tx, { code, keyMaterial, now });
      if (!family) return undefined;
      if (!confirmed && !family.byEnvCode)
        return { kind: "confirm", home: family.label };
      const token = await issueFamilyCookie({
        familyId: family.id,
        generation: family.codeGeneration,
        keyMaterial,
        now,
        ttlSeconds: cookieSeconds,
      });
      return { kind: "ok", token, maxAgeSeconds: cookieSeconds };
    },
  );
  return result.kind === "done" ? result.value : result;
}
