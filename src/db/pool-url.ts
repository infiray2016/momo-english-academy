// Supabase 풀러의 두 통로. 세션 통로(5432)는 연결 하나가 닫힐 때까지 자리 하나를 차지하고 자리가 열다섯뿐이라, 서버리스 인스턴스 다섯이면 찬다.
// 앱은 거래마다 자리를 나눠 쓰는 트랜잭션 통로(6543)로만 붙는다(정본 10절 DB). 마이그레이션은 이 함수를 거치지 않는다.
const POOLER_HOST = ".pooler.supabase.com";
const SESSION_PORT = "5432";
const TRANSACTION_PORT = "6543";

/** 세션 통로를 가리키는 접속 문자열이면 트랜잭션 통로로 바꾼다. 풀러가 아닌 주소(시험용 DB 등)와 읽을 수 없는 글은 그대로 돌려준다. */
export function poolUrlOf(url: string): string {
  if (!URL.canParse(url)) return url;
  const at = new URL(url);
  if (!at.hostname.endsWith(POOLER_HOST)) return url;
  if (at.port !== "" && at.port !== SESSION_PORT) return url;
  at.port = TRANSACTION_PORT;
  return at.href;
}
