// 보낼 링크의 주소(다른 가족 spec 설계 2, 13절 C367 · C370). 쿠키는 주소마다 따로라서, 운영 배포에서는 요청자가 어느 주소로 열었든 정식 주소로 만든다.
// 그 밖(프리뷰 · 로컬 · 시험)에서는 지금 연 앱의 주소를 쓴다.

type Env = Readonly<Record<string, string | undefined>>;

/** origin 은 요청의 Origin 머리글이다. 정할 수 없으면 null. VERCEL_PROJECT_PRODUCTION_URL 에는 https:// 가 없다. */
export function linkAddress(origin: string | null, env: Env): string | null {
  const official = env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (env.VERCEL_ENV === "production" && official) return `https://${official}`;
  return origin || null;
}
