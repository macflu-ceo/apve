// VIP몰 초대 — 컨시어지 코드로만 회원가입이 가능하다.
// 가입 링크(/i/{code})로 들어오면 코드를 쿠키에 담아두고, 카카오 왕복 뒤 가입 시점에 담당 컨시어지로 묶는다.
import { cookies } from "next/headers";
import { prisma } from "@/lib/db";

export const REFERRAL_COOKIE = "vip_ref";
const MAX_AGE = 60 * 60 * 24 * 30; // 30일 — 링크를 받고 바로 가입하지 않아도 유지된다

export type Concierge = {
  id: string;
  code: string;
  name: string;
  nickname: string | null;
  avatarUrl: string | null;
};

/** 코드 형식 검증 — DB를 때리기 전에 걸러낸다 */
export function isCodeShape(v: string | null | undefined): v is string {
  return !!v && /^[a-zA-Z0-9_-]{2,32}$/.test(v);
}

/** 코드로 초대한 컨시어지를 찾는다. 없거나 비활성이면 null */
export async function resolveConcierge(code: string | null | undefined): Promise<Concierge | null> {
  if (!isCodeShape(code)) return null;
  const p = await prisma.partner.findUnique({
    where: { code },
    select: {
      id: true,
      code: true,
      name: true,
      nickname: true,
      active: true,
      status: true,
      multiLink: { select: { avatarUrl: true, displayName: true } },
    },
  });
  if (!p || !p.active || p.status === "rejected" || !p.code) return null;
  return {
    id: p.id,
    code: p.code,
    name: p.multiLink?.displayName || p.nickname || p.name,
    nickname: p.nickname,
    avatarUrl: p.multiLink?.avatarUrl ?? null,
  };
}

/** 쿠키에 담긴 초대 코드 (형식만 확인 — 유효성은 resolveConcierge로) */
export function readReferralCookie(): string | null {
  const v = cookies().get(REFERRAL_COOKIE)?.value;
  return isCodeShape(v) ? v : null;
}

/** 쿠키에 담긴 코드로 컨시어지를 되찾는다 */
export async function currentInviter(): Promise<Concierge | null> {
  return resolveConcierge(readReferralCookie());
}
