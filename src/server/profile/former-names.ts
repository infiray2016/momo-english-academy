import "server-only";
// 고치기 전의 이름의 읽기와 쓰기(13절 C361). 아이마다 설정 행 하나(profile.former_names)에 두고, 이름을 고치는 거래 안에서 더한다.
// 바꾼 기록(settings_history)은 남기지 않는다. 화면에서 고르는 값이 아니고, 남기면 고칠 때마다 이름이 되풀이해 쌓인다.
import { max } from "drizzle-orm";
import { z } from "zod";
import {
  formerNamesAfter,
  type ProfileNames,
} from "@/core/profile/former-names";
import { settings } from "@/db/schema/operations";
import type { DbOrTx, Tx } from "@/server/db";
import { getSetting } from "@/server/settings";

const FORMER_NAMES_KEY = "profile.former_names";
/** 키가 아직 DB 에 없으면 앞 이름이 없는 것으로 본다. */
const formerNamesSchema = z.array(z.string()).optional();

export async function readFormerNames(
  db: DbOrTx,
  profileId: string,
): Promise<string[]> {
  return (
    (await getSetting(FORMER_NAMES_KEY, formerNamesSchema, {
      db,
      profileId,
    })) ?? []
  );
}

/** 바뀐 칸의 앞 값을 그 아이의 행에 더한다. 부르는 쪽이 프로필 행을 잠근 거래 안에서 부른다(함께 온 고치기가 서로의 값을 지우지 않게). */
export async function keepFormerNames(
  tx: Tx,
  profileId: string,
  before: ProfileNames,
  next: Partial<ProfileNames>,
): Promise<void> {
  const former = await readFormerNames(tx, profileId);
  const value = formerNamesAfter(former, before, next);
  if (value.length === former.length) return;
  const [last] = await tx.select({ v: max(settings.version) }).from(settings);
  const version = Number(last?.v ?? 0) + 1;
  await tx
    .insert(settings)
    .values({
      key: FORMER_NAMES_KEY,
      scope: "profile",
      profileId,
      value,
      version,
    })
    .onConflictDoUpdate({
      target: [settings.key, settings.profileId],
      set: { value, version },
    });
}
