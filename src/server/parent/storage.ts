import "server-only";
// '저장 공간' 칸의 자료(부모 화면 1차 spec 설계 5 '저장 공간' · AC-P11). DB 크기는 저장하지 않고 화면을 열 때 잰다. 크기와 한도는 집 전체이고,
// 대화 수는 그 아이의 것이다.
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { profiles } from "@/db/schema/learning";
import { getSettings } from "@/server/settings";
import { countKeptTalks } from "./activity";
import type { ParentContext } from "./context";

/** 단위 바꿈(설정값이 아니다). Postgres 와 Supabase 가 쓰는 1MB = 1024 × 1024 바이트. */
const BYTES_PER_MB = 1024 * 1024;

export type StorageUsage = { usedMb: number; limitMb: number; talks: number };

export async function readStorage(ctx: ParentContext): Promise<StorageUsage> {
  const { db, profileId } = ctx;
  const settings = await getSettings(
    { "db.size_limit_mb": z.number().positive() },
    { db, profileId },
  );
  const [size] = await db
    .select({
      bytes: sql`pg_database_size(current_database())`.mapWith(Number),
    })
    .from(profiles)
    .where(eq(profiles.id, profileId));
  if (!size) throw new Error("DB 크기를 재지 못했다");
  return {
    usedMb: size.bytes / BYTES_PER_MB,
    limitMb: settings["db.size_limit_mb"],
    talks: await countKeptTalks(ctx),
  };
}
