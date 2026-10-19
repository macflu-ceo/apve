// AI 이미지 생성 사용량 제한
//  · 하루 부여량(기본 5장) — 한국시간 자정에 갱신되고 남은 분량은 소멸한다
//  · 누적 충전량 — 소멸하지 않고, 당일 부여량을 다 쓴 뒤부터 1장씩 차감된다
//  · 둘 다 바닥나면 기존대로 1시간에 1장씩만 추가 생성
// 소멸성(일일)을 먼저 쓰고 누적분은 남겨두는 순서가 회원에게 유리하다.
import { prisma } from "@/lib/db";

export const DEFAULT_DAILY_LIMIT = 5;
export const COOLDOWN_MINUTES = 60;

/** 한국시간(KST) 기준 오늘 자정을 UTC Date 로 반환 */
export function kstMidnight(now = new Date()): Date {
  const KST_OFFSET = 9 * 60 * 60 * 1000;
  const kstNow = new Date(now.getTime() + KST_OFFSET);
  const kstMid = Date.UTC(kstNow.getUTCFullYear(), kstNow.getUTCMonth(), kstNow.getUTCDate());
  return new Date(kstMid - KST_OFFSET);
}

export type QuotaState = {
  /** 오늘 생성한 장수 */
  used: number;
  /** 오늘 부여량 (소멸성) */
  limit: number;
  /** 오늘 남은 소멸성 분량 */
  remaining: number;
  /** 누적 충전 잔여 (소멸 없음) */
  credits: number;
  /** 지금 당장 쓸 수 있는 총량 */
  available: number;
  /** 지금 생성 가능한가 */
  canGenerate: boolean;
  /** 대기해야 한다면 남은 분 */
  waitMinutes: number;
  message: string;
};

export async function getQuota(partnerId: string, now = new Date()): Promise<QuotaState> {
  const since = kstMidnight(now);

  const [partner, used, last] = await Promise.all([
    prisma.partner.findUnique({ where: { id: partnerId }, select: { aiDailyLimit: true, aiCredits: true } }),
    prisma.tryOnImage.count({ where: { partnerId, createdAt: { gte: since } } }),
    prisma.tryOnImage.findFirst({
      where: { partnerId },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    }),
  ]);

  const limit = partner?.aiDailyLimit ?? DEFAULT_DAILY_LIMIT;
  const credits = partner?.aiCredits ?? 0;
  const remaining = Math.max(0, limit - used);
  const available = remaining + credits;
  const base = { used, limit, remaining, credits, available };

  // 오늘 부여량이 남아있으면 바로 생성 가능
  if (remaining > 0) {
    return {
      ...base,
      canGenerate: true,
      waitMinutes: 0,
      message:
        `오늘 ${remaining}장 더 만들 수 있어요.` + (credits > 0 ? ` (충전 ${credits}장 보유)` : ""),
    };
  }

  // 부여량 소진 → 누적 충전분에서 차감
  if (credits > 0) {
    return {
      ...base,
      canGenerate: true,
      waitMinutes: 0,
      message: `오늘 ${limit}장을 모두 썼어요. 이제 충전분에서 차감됩니다. (${credits}장 남음)`,
    };
  }

  // 둘 다 소진 → 마지막 생성 후 1시간 경과해야 1장 추가 가능
  const lastAt = last?.createdAt;
  if (!lastAt) {
    return { ...base, canGenerate: true, waitMinutes: 0, message: "" };
  }
  const elapsedMin = Math.floor((now.getTime() - lastAt.getTime()) / 60000);
  const waitMinutes = Math.max(0, COOLDOWN_MINUTES - elapsedMin);

  if (waitMinutes === 0) {
    return {
      ...base,
      canGenerate: true,
      waitMinutes: 0,
      message: "일일 한도를 모두 사용해 1시간에 1장씩 생성됩니다.",
    };
  }

  return {
    ...base,
    canGenerate: false,
    waitMinutes,
    message: `오늘 ${limit}장을 모두 사용했어요. ${waitMinutes}분 후에 1장 더 만들 수 있어요. (매일 자정 초기화)`,
  };
}

/**
 * 1장 사용 처리 — 생성에 성공한 직후, TryOnImage 를 만들기 '전에' 호출한다.
 * (오늘 사용량을 TryOnImage 개수로 세므로 레코드 생성 전이어야 계산이 맞다)
 * 소멸성 일일 분량이 남아 있으면 차감할 게 없고, 없으면 누적 충전분을 1 줄인다.
 */
export async function consumeOne(partnerId: string, now = new Date()): Promise<"daily" | "credit" | "cooldown"> {
  const since = kstMidnight(now);
  const [partner, used] = await Promise.all([
    prisma.partner.findUnique({ where: { id: partnerId }, select: { aiDailyLimit: true } }),
    prisma.tryOnImage.count({ where: { partnerId, createdAt: { gte: since } } }),
  ]);

  if (used < (partner?.aiDailyLimit ?? DEFAULT_DAILY_LIMIT)) return "daily";

  // 동시 요청에도 음수로 내려가지 않도록 조건부 감소
  const r = await prisma.partner.updateMany({
    where: { id: partnerId, aiCredits: { gt: 0 } },
    data: { aiCredits: { decrement: 1 } },
  });
  return r.count === 1 ? "credit" : "cooldown";
}
