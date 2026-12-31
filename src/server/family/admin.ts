import "server-only";
// 요청자가 다른 집을 돌보는 일(다른 가족 spec 설계 2 · 5 · 7, 13절 C366 ~ C370): 목록, 초대, 새 링크, PIN 다시 정하기 링크, 멈추기, 이름 고치기.
// 부르는 쪽(부모 화면의 '가족' 탭과 그 서버 액션)이 requireAccess · requireParent · requireHomeFamily 를 차례로 부른다. 바꾸는 함수는 요청자의
// 집을 받지 않는다. 다른 집 아이의 이름과 글은 읽지 않는다. 링크의 비밀 부분은 만든 때 한 번만 돌려주고 DB 에는 찾기값만 둔다. 로그에는 오류의 이름과
// 코드만 남긴다.
import { and, asc, count, desc, eq, max, sql } from "drizzle-orm";
import { notFound } from "next/navigation";
import { z } from "zod";
import { accessKeyMaterial } from "@/core/access-token";
import {
  FAMILY_CODE_RANDOM_BYTES,
  type FamilyCode,
  familyCodeLookup,
  makeFamilyCode,
  recoveryCodeLookup,
} from "@/core/family/code";
import { familyLabelOf } from "@/core/family/label";
import {
  type FamilyState,
  familyStateOf,
  inviteExpiryOf,
  recoveryExpiryOf,
} from "@/core/family/state";
import {
  inviteMessage,
  inviteUntilText,
  newLinkMessage,
  recoveryMessage,
} from "@/core/family/text";
import { profiles } from "@/db/schema/learning";
import { families, familyConsents, parentAuth } from "@/db/schema/operations";
import { currentFamily } from "@/server/access/family";
import type { Db, DbOrTx, Tx } from "@/server/db";
import { dbErrorTag } from "@/server/db/safe-error";
import type { ParentContext } from "@/server/parent/context";
import { appTimezoneSchema, getSettings } from "@/server/settings";
import { readFamiliesUsage } from "./usage";

/** 요청자의 집이 아니면 없는 주소로 답한다. 접근 쿠키와 PIN 은 부르는 쪽이 앞에서 확인한다. */
export async function requireHomeFamily(): Promise<void> {
  if (!(await currentFamily()).isHome) notFound();
}

/** 행이 없어도 되는 키다. 없으면 초대가 닫힌 것으로 보고, 기한이 없는 링크는 만들지 않는다(spec 설계 10). */
const familySettings = {
  "app.timezone": appTimezoneSchema,
  "family.invites_open": z.boolean().optional(),
  "family.invite_days": z.int().min(1).optional(),
  "family.recovery_hours": z.number().positive().optional(),
};

async function readFamilySettings(db: DbOrTx) {
  const s = await getSettings(familySettings, { db });
  const inviteDays = s["family.invite_days"] ?? null;
  return {
    timeZone: s["app.timezone"],
    invitesOpen: s["family.invites_open"] === true && inviteDays !== null,
    inviteDays,
    recoveryHours: s["family.recovery_hours"] ?? null,
  };
}

// ── 목록 ──

export type FamilyRow = {
  id: string;
  isHome: boolean;
  label: string;
  state: FamilyState;
  children: number;
  inviteExpiresAt: Date | null;
  /** 가장 새 안내에 동의한 때. */
  agreedAt: Date | null;
  hasPin: boolean;
  costMicros: number;
  lessonsDone: number;
  lastUsedDay: string | null;
};
export type FamiliesView = {
  timeZone: string;
  invitesOpen: boolean;
  recoveryHours: number | null;
  /** 우리 집이 맨 앞이고 그 뒤는 초대한 차례다. */
  families: FamilyRow[];
  erasedMicros: number;
  totalMicros: number;
};

/** 모든 집의 한 줄씩. 요청자의 집이 아니면 null 이다. */
export async function readFamilies(
  ctx: Pick<ParentContext, "db" | "familyId" | "now">,
): Promise<FamiliesView | null> {
  const usage = await readFamiliesUsage(ctx);
  if (!usage) return null;
  const { db, now } = ctx;
  const [settings, rows, consents, pins] = await Promise.all([
    readFamilySettings(db),
    db
      .select({
        id: families.id,
        isHome: families.isHome,
        label: families.label,
        status: families.status,
        inviteExpiresAt: families.inviteExpiresAt,
        children: count(profiles.id),
      })
      .from(families)
      .leftJoin(profiles, eq(profiles.familyId, families.id))
      .groupBy(families.id)
      .orderBy(
        desc(families.isHome),
        asc(families.createdAt),
        asc(families.id),
      ),
    db
      .select({
        familyId: familyConsents.familyId,
        agreedAt: max(familyConsents.agreedAt),
      })
      .from(familyConsents)
      .groupBy(familyConsents.familyId),
    db
      .select({ familyId: parentAuth.familyId })
      .from(parentAuth)
      .where(eq(parentAuth.kind, "pin")),
  ]);
  return {
    timeZone: settings.timeZone,
    invitesOpen: settings.invitesOpen,
    recoveryHours: settings.recoveryHours,
    families: rows.map(({ status, ...row }) => {
      const used = usage.families.find(({ familyId }) => familyId === row.id);
      return {
        ...row,
        state: familyStateOf({ ...row, status }, now),
        agreedAt:
          consents.find(({ familyId }) => familyId === row.id)?.agreedAt ??
          null,
        hasPin: pins.some(({ familyId }) => familyId === row.id),
        costMicros: used?.costMicros ?? 0,
        lessonsDone: used?.lessonsDone ?? 0,
        lastUsedDay: used?.lastUsedDay ?? null,
      };
    }),
    erasedMicros: usage.erasedMicros,
    totalMicros: usage.totalMicros,
  };
}

// ── 바꾸기 ──

export type FamilyFailure = {
  ok: false;
  /** invalid 이름의 꼴 · closed 초대가 닫혀 있음 · not_found 그런 집이 없거나 우리 집임 · state 그 집의 지금 상태에서는 할 수 없음. */
  reason: "invalid" | "closed" | "not_found" | "state" | "unavailable";
};
export type FamilyChange = { ok: true } | FamilyFailure;
export type FamilyLink =
  | {
      ok: true;
      familyId: string;
      label: string;
      /** 보낼 글. 링크가 들어 있고 지금 한 번만 돌려준다. */
      message: string;
      /** 시작해야 하는 날('1월 12일까지'). 기한이 없는 링크면 null. */
      until: string | null;
    }
  | FamilyFailure;

/** address 는 앱의 주소다. */
type Deps = { db: Db; now: Date };
type LinkDeps = Deps & { address: string };

const fail = (reason: FamilyFailure["reason"]): FamilyFailure => ({
  ok: false,
  reason,
});

async function attempt<T>(
  name: string,
  work: () => Promise<T>,
): Promise<T | FamilyFailure> {
  try {
    return await work();
  } catch (error) {
    console.error(`가족 탭 실패(${name}, ${dbErrorTag(error)})`);
    return fail("unavailable");
  }
}

/** 새 코드와 두 가지 찾기값의 열쇠. 접근 코드의 열쇠 재료가 없으면 null. */
function newCode(): { code: FamilyCode; keyMaterial: string } | null {
  const keyMaterial = accessKeyMaterial(process.env);
  if (!keyMaterial) return null;
  const random = crypto.getRandomValues(
    new Uint8Array(FAMILY_CODE_RANDOM_BYTES),
  );
  return { code: makeFamilyCode(random), keyMaterial };
}

/** 다른 집의 줄을 잠그고 work 에 넘긴다. 그런 집이 없거나 요청자의 집이면 아무것도 하지 않는다. */
async function withGuest<T>(
  { db, now }: Deps,
  familyId: unknown,
  work: (
    tx: Tx,
    family: { id: string; label: string; state: FamilyState },
  ) => Promise<T | FamilyFailure>,
): Promise<T | FamilyFailure> {
  const id = z.uuid().safeParse(familyId).data;
  if (!id) return fail("not_found");
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({
        id: families.id,
        label: families.label,
        status: families.status,
        inviteExpiresAt: families.inviteExpiresAt,
      })
      .from(families)
      .where(and(eq(families.id, id), eq(families.isHome, false)))
      .for("update");
    if (!row) return fail("not_found");
    const { label } = row;
    return work(tx, { id, label, state: familyStateOf(row, now) });
  });
}

const notStarted = (state: FamilyState) =>
  state === "invited" || state === "invite_expired";

/** 다른 집을 초대한다. 초대가 닫혀 있으면 만들지 않는다. */
export function createInvite(
  { db, now, address }: LinkDeps,
  typedLabel: unknown,
): Promise<FamilyLink> {
  return attempt("초대", async () => {
    const { invitesOpen, inviteDays, timeZone } = await readFamilySettings(db);
    if (!invitesOpen || inviteDays === null) return fail("closed");
    const label = familyLabelOf(typedLabel);
    if (!label) return fail("invalid");
    const made = newCode();
    if (!made) return fail("unavailable");
    const expiresAt = inviteExpiryOf(now, inviteDays, timeZone);
    const [row] = await db
      .insert(families)
      .values({
        label,
        status: "invited",
        codeLookup: await familyCodeLookup(made.code, made.keyMaterial),
        inviteExpiresAt: expiresAt,
        createdAt: now,
      })
      .returning({ id: families.id });
    if (!row) return fail("unavailable");
    return {
      ok: true,
      familyId: row.id,
      label,
      message: inviteMessage({
        label,
        address,
        code: made.code,
        expiresAt,
        timeZone,
      }),
      until: inviteUntilText(expiresAt, timeZone),
    };
  });
}

/**
 * 들어오는 링크를 새로 만든다. 세대가 늘어 앞 링크와 코드, 들어와 있던 기기가 모두 통하지 않는다. 시작 전인 집이면 기한도 새로 세고, 이때는 초대가
 * 열려 있어야 한다. 멈춘 집에는 만들지 않는다.
 */
export function renewLink(
  deps: LinkDeps,
  familyId: unknown,
): Promise<FamilyLink> {
  return attempt("새 링크", async () => {
    const { invitesOpen, inviteDays, timeZone } = await readFamilySettings(
      deps.db,
    );
    const made = newCode();
    if (!made) return fail("unavailable");
    const { code, keyMaterial } = made;
    const codeLookup = await familyCodeLookup(code, keyMaterial);
    const { address, now } = deps;
    return withGuest(deps, familyId, async (tx, { id, label, state }) => {
      if (state === "paused") return fail("state");
      const again = notStarted(state);
      if (again && (!invitesOpen || inviteDays === null)) return fail("closed");
      const expiresAt =
        again && inviteDays !== null
          ? inviteExpiryOf(now, inviteDays, timeZone)
          : null;
      await tx
        .update(families)
        .set({
          codeLookup,
          codeGeneration: sql`${families.codeGeneration} + 1`,
          // 링크로 다시 들어온 집이 자기 코드를 새로 정하게 한다(C371)
          ownCodeSetAt: null,
          ...(expiresAt ? { inviteExpiresAt: expiresAt } : {}),
        })
        .where(eq(families.id, id));
      return {
        ok: true as const,
        familyId: id,
        label,
        message: expiresAt
          ? inviteMessage({ label, address, code, expiresAt, timeZone })
          : newLinkMessage({ address, code }),
        until: expiresAt ? inviteUntilText(expiresAt, timeZone) : null,
      };
    });
  });
}

/** 시작하지 않은 초대를 거둔다. 줄을 지우므로 보낸 링크도, 링크로 들어와 있던 기기도 통하지 않는다. */
export function revokeInvite(
  deps: Deps,
  familyId: unknown,
): Promise<FamilyChange> {
  return attempt("초대 거두기", () =>
    withGuest(deps, familyId, async (tx, { id, state }) => {
      // 그사이 동의하고 시작했으면 거두지 않는다. 멈추거나 지우는 일은 따로 한다
      if (!notStarted(state)) return fail("state");
      await tx.delete(families).where(eq(families.id, id));
      return { ok: true as const };
    }),
  );
}

/** PIN 을 다시 정하는 링크를 만든다. 한 번만 통하고, 앞에 보낸 링크는 통하지 않게 된다. 부모가 가진 복구 코드는 그대로다. */
export function makePinLink(
  deps: LinkDeps,
  familyId: unknown,
): Promise<FamilyLink> {
  return attempt("PIN 링크", async () => {
    const { recoveryHours, timeZone } = await readFamilySettings(deps.db);
    const made = newCode();
    if (recoveryHours === null || !made) return fail("unavailable");
    const { code, keyMaterial } = made;
    const recoveryLookup = await recoveryCodeLookup(code, keyMaterial);
    const expiresAt = recoveryExpiryOf(deps.now, recoveryHours);
    return withGuest(deps, familyId, async (tx, { id, label, state }) => {
      const [pin] = await tx
        .select({ id: parentAuth.id })
        .from(parentAuth)
        .where(and(eq(parentAuth.kind, "pin"), eq(parentAuth.familyId, id)));
      if (state !== "active" || !pin) return fail("state");
      await tx
        .update(families)
        .set({ recoveryLookup, recoveryExpiresAt: expiresAt })
        .where(eq(families.id, id));
      const { address } = deps;
      return {
        ok: true as const,
        familyId: id,
        label,
        message: recoveryMessage({ address, code, expiresAt, timeZone }),
        until: null,
      };
    });
  });
}

/** 쓰는 집을 멈추거나 멈춘 집을 다시 연다. 기록은 그대로다. 이미 그 상태이면 그대로 둔다. */
export function setFamilyPaused(
  deps: Deps,
  familyId: unknown,
  paused: boolean,
): Promise<FamilyChange> {
  return attempt("멈추기", () =>
    withGuest(deps, familyId, async (tx, { id, state }) => {
      if (notStarted(state)) return fail("state");
      if ((state === "paused") === paused) return { ok: true as const };
      await tx
        .update(families)
        .set({
          status: paused ? "paused" : "active",
          pausedAt: paused ? deps.now : null,
        })
        .where(eq(families.id, id));
      return { ok: true as const };
    }),
  );
}

export function renameFamily(
  deps: Deps,
  familyId: unknown,
  typedLabel: unknown,
): Promise<FamilyChange> {
  const label = familyLabelOf(typedLabel);
  if (!label) return Promise.resolve(fail("invalid"));
  return attempt("이름 고치기", () =>
    withGuest(deps, familyId, async (tx, { id }) => {
      await tx.update(families).set({ label }).where(eq(families.id, id));
      return { ok: true as const };
    }),
  );
}
