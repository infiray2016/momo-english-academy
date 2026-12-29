// 운영 빌드 확인(13절 C354 (나), 11-06 의 '설정이 빠진 채 배포'를 되풀이하지 않게): 운영 배포(VERCEL_ENV=production)의 빌드에서만
// 환경 변수의 값이 실제로 이어지는지 보고 예 · 아니요로만 적는다. 하나라도 아니요면 1 로 끝나 빌드가 멈추고, 지금 열려 있는 판이 그대로 남는다.
// 프리뷰 · CI · 로컬 빌드에서는 아무것도 하지 않는다. 값 · 접속 문자열 · 토큰 · 오류 원문은 찍지 않는다. 데이터베이스는 읽기만 하고,
// Claude 는 모델 목록(값이 들지 않는 호출), Google 은 접근 토큰까지만 부른다.
import { readFileSync, realpathSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { sql } from "drizzle-orm";
import postgres from "postgres";
import { accessKeyMaterial, decodeAccessCodeHash } from "@/core/access-token";
import { poolUrlOf } from "@/db/pool-url";
import { createDb, POOL_MAX } from "@/server/db";
import { accessTokenOf, readTtsCredentials } from "@/server/tts/credentials";

type Env = Readonly<Record<string, string | undefined>>;
export type ProdCheck = {
  name: string;
  run: (env: Env) => Promise<boolean> | boolean;
};

/** 바깥 서비스를 기다리는 시간(ms, 기술 값)과 시도 수. 빌드 기계의 첫 연결이 느릴 수 있다. */
const TIMEOUT_MS = 20_000;
const TRIES = 2;
/** 한꺼번에 보낸 질의를 기다리는 시간(ms, 기술 값). 정상이면 1초 안에 끝난다. */
const BURST_LIMIT_MS = 10_000;

/** 저장소의 마이그레이션 수. 데이터베이스에 적용된 수가 이보다 적으면 코드가 없는 칸을 읽는다. */
export function migrationCountOf(root: string): number {
  const journal = JSON.parse(
    readFileSync(path.join(root, "drizzle/meta/_journal.json"), "utf8"),
  ) as { entries: unknown[] };
  return journal.entries.length;
}

/** 이 판의 코드가 읽는 설정 키(시드의 목록). 하나라도 DB 에 없으면 그 값을 읽는 화면이나 AI 호출이 실패한다. */
export function settingKeysOf(root: string): string[] {
  const file = JSON.parse(
    readFileSync(path.join(root, "seed/settings.json"), "utf8"),
  ) as { settings: { key: string }[] };
  return file.settings.map((s) => s.key);
}

/** DB 에 없는 설정 키(순수). */
export function missingKeys(
  needed: readonly string[],
  present: readonly string[],
): string[] {
  const have = new Set(present);
  return needed.filter((key) => !have.has(key));
}

async function databaseReady(env: Env): Promise<boolean> {
  const url = env.DATABASE_URL?.trim();
  if (!url) return false;
  const sql = postgres(poolUrlOf(url), {
    prepare: false, // 트랜잭션 풀러용(scripts/db-ping.ts 와 같다)
    max: 1,
    connect_timeout: TIMEOUT_MS / 1000,
    onnotice: () => {},
  });
  try {
    const settings = await sql<
      { key: string }[]
    >`select distinct key from settings`;
    const missing = missingKeys(
      settingKeysOf("."),
      settings.map((s) => s.key),
    );
    // 키의 이름은 비밀이 아니다(공개 저장소의 시드에 있다). 무엇을 넣어야 하는지 빌드 기록에서 바로 보이게 한다
    if (missing.length > 0)
      console.log(`운영 확인: DB 에 없는 설정 ${missing.join(" ")}`);
    const [applied] = await sql<
      { n: number }[]
    >`select count(*)::int as n from drizzle.__drizzle_migrations`;
    return missing.length === 0 && (applied?.n ?? 0) >= migrationCountOf(".");
  } finally {
    await sql.end({ timeout: 5 }).catch(() => {});
  }
}

/** 정한 시간 안에 모두 답했는가. 답이 오지 않는 일과 실패한 일을 같게 본다. */
export async function allAnswered(
  jobs: readonly Promise<unknown>[],
  limitMs: number,
): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<false>((go) => {
    timer = setTimeout(() => go(false), limitMs);
  });
  const all = Promise.all(jobs).then(
    () => true,
    () => false,
  );
  try {
    return await Promise.race([all, late]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 앱이 쓰는 연결 그대로 질의를 연결 수보다 많이 한꺼번에 보내 모두 답이 오는지 본다. 2026-12-29 에 이어 보낸 질의의 답이 오지 않아 홈이
 * 300초 멈췄고, 질의를 하나씩 보내는 확인으로는 드러나지 않았다. 읽기만 한다.
 */
async function burstReady(env: Env): Promise<boolean> {
  const url = env.DATABASE_URL?.trim();
  if (!url) return false;
  const db = createDb(url, { idleInTxMs: BURST_LIMIT_MS });
  const read = () => db.execute(sql`select key from settings limit 1`);
  try {
    return await allAnswered(
      [
        ...Array.from({ length: POOL_MAX * 4 }, read),
        ...Array.from({ length: POOL_MAX }, () =>
          db.transaction((tx) =>
            tx.execute(sql`select key from settings limit 1`),
          ),
        ),
      ],
      BURST_LIMIT_MS,
    );
  } finally {
    void db.$client.end({ timeout: 1 }).catch(() => {});
  }
}

async function claudeReady(env: Env): Promise<boolean> {
  const apiKey = env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey) return false;
  const response = await fetch("https://api.anthropic.com/v1/models?limit=1", {
    headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  return response.ok;
}

async function voiceReady(env: Env): Promise<boolean> {
  const creds = readTtsCredentials(env);
  if (!creds) return false;
  const token = await accessTokenOf(creds, {
    env,
    fetch,
    nowMs: Date.now(),
    timeoutMs: TIMEOUT_MS,
  });
  return token.ok;
}

export const PROD_CHECKS: readonly ProdCheck[] = [
  { name: "데이터베이스 · 마이그레이션 · 설정값", run: databaseReady },
  { name: "한꺼번에 보낸 질의", run: burstReady },
  {
    name: "가족 코드",
    run: (env) => decodeAccessCodeHash(accessKeyMaterial(env)) !== null,
  },
  { name: "Claude 키", run: claudeReady },
  { name: "Google 음성 키", run: voiceReady },
  { name: "시각 당기기가 없음", run: (env) => !env.CLOCK_SHIFT_DAYS?.trim() },
];

async function passes(check: ProdCheck, env: Env): Promise<boolean> {
  for (let i = 0; i < TRIES; i += 1) {
    try {
      if (await check.run(env)) return true;
    } catch {
      // 오류 글에 접속 정보가 섞일 수 있어 찍지 않는다
    }
  }
  return false;
}

export async function checkProdEnv(
  env: Env,
  checks: readonly ProdCheck[] = PROD_CHECKS,
): Promise<{ code: 0 | 1; lines: string[] }> {
  if (env.VERCEL_ENV !== "production") return { code: 0, lines: [] };
  const results = await Promise.all(
    checks.map(async (check) => ({
      name: check.name,
      ok: await passes(check, env),
    })),
  );
  return {
    code: results.every((r) => r.ok) ? 0 : 1,
    lines: results.map((r) => `운영 확인: ${r.name} ${r.ok ? "예" : "아니요"}`),
  };
}

function isDirectRun(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isDirectRun()) {
  checkProdEnv(process.env).then(({ code, lines }) => {
    for (const line of lines) console.log(line);
    process.exit(code);
  });
}
