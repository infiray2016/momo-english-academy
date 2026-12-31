// 보관 기간이 지난 원문을 지우는 매일 작업 GET /api/cron/retention(정본 5.1). Vercel Cron 이 CRON_SECRET 을 실어 부른다(vercel.json).
// 비밀값이 없거나 다르면 401, 설정이 이상해 지우지 않았거나 일부가 실패했으면 500 이다. 응답과 로그에는 수만 있다.
import { requireCron } from "@/server/access/guard";
import { eraseOldTexts } from "@/server/retention";

export const dynamic = "force-dynamic";
/** 무료 요금제의 함수 한도(초). 작업은 그 안에서 스스로 멈춘다(server/retention BUDGET_MS). */
export const maxDuration = 300;

const HTTP_OK = 200;
const HTTP_FAILED = 500;

export async function GET(request: Request) {
  requireCron(request);
  const outcome = await eraseOldTexts();
  return Response.json(outcome, {
    status: outcome.ok ? HTTP_OK : HTTP_FAILED,
    headers: { "cache-control": "no-store" },
  });
}
