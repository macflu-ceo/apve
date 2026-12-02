// 비아엘리떼 단일가 정책
// 고도몰에 올라온 가격을 공급가로 보고, 그 위에 마진을 붙인 값이 판매가다.
// 전 회원에게 똑같이 적용된다 — 컨시어지 링크로 들어왔는지에 따라 달라지지 않는다.
// 마진율은 어드민 설정(SiteSetting.priceMarginPercent)에서 바꾼다. 기본 10%이고, 이 마진에서 컨시어지 수수료가 나간다.
import { prisma } from "@/lib/db";

export const DEFAULT_MARGIN_PERCENT = 10;

const TTL_MS = 5 * 60 * 1000; // 상품 수천 건을 도는 수집 루프에서 매번 DB를 때리지 않도록 캐시
let cached: { percent: number; at: number } | null = null;

/** 현재 단일가 마진율(%) — 설정값, 없으면 기본 10 */
export async function getMarginPercent(): Promise<number> {
  if (cached && Date.now() - cached.at < TTL_MS) return cached.percent;
  let percent = DEFAULT_MARGIN_PERCENT;
  try {
    const row = await prisma.siteSetting.findUnique({
      where: { id: "main" },
      select: { priceMarginPercent: true },
    });
    if (row && Number.isFinite(row.priceMarginPercent)) percent = row.priceMarginPercent;
  } catch {
    // 설정을 못 읽으면 기본값으로 간다 — 수집이 멈추는 것보다 낫다
  }
  percent = Math.min(200, Math.max(0, Math.round(percent)));
  cached = { percent, at: Date.now() };
  return percent;
}

/** 설정 변경 직후 즉시 반영시키기 위해 캐시를 비운다 */
export function clearMarginCache() {
  cached = null;
}

/** 공급가 + 마진율 → 판매가 (10원 단위 반올림) */
export function applyMargin(raw: number | null | undefined, percent: number): number | null {
  if (raw == null || raw <= 0) return raw ?? null;
  return Math.round((raw * (1 + percent / 100)) / 10) * 10;
}

/** 고도몰 공급가 → 단일 판매가 (현재 설정된 마진율 적용) */
export async function retailPrice(raw: number | null | undefined): Promise<number | null> {
  return applyMargin(raw, await getMarginPercent());
}
