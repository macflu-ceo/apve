// 고도몰 커스텀 API 인증키 — 컨트롤러마다 키가 다르다.
//
// 2026-12-10, NHN커머스 보안 점검에서 "컨트롤러들이 같은 키를 공유한다"는 지적을 받아
// sales / agent / stock / member / catalog / vipclub 을 각각 다른 키로 재발급했다.
// 예전 공용 키(GODO_SALES_API_KEY)는 폐기했다.
//
// 환경변수 이름 : GODO_API_KEY_SALES, GODO_API_KEY_AGENT, GODO_API_KEY_STOCK,
//                GODO_API_KEY_MEMBER, GODO_API_KEY_CATALOG, GODO_API_KEY_VIPCLUB
export function apiKeyFor(path: string): string {
  const env = process.env as Record<string, string | undefined>;
  return env[`GODO_API_KEY_${path.toUpperCase().replace(/[^A-Z0-9]/g, "")}`] || "";
}
