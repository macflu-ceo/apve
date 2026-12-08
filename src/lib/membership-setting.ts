import { prisma } from "@/lib/db";

export type MembershipPlanLink = {
  /** 고도몰 상품번호 — 없으면 아직 상품을 안 만든 것이다 */
  goodsNo: string | null;
  /** 바로 결제로 가는 주소 (goodsNo 가 없으면 null) */
  url: string | null;
};

export type MembershipLinks = {
  monthly: MembershipPlanLink;
  yearly: MembershipPlanLink;
  /** 둘 중 하나라도 있으면 소개 페이지 버튼이 결제로 간다 */
  ready: boolean;
};

const clean = (v: string | null | undefined) => {
  const s = (v ?? "").replace(/[^0-9]/g, "");
  return s || null;
};

export async function membershipSetting() {
  const row = await prisma.membershipSetting.findUnique({ where: { id: "main" } });
  return {
    monthlyGoodsNo: row?.monthlyGoodsNo ?? null,
    yearlyGoodsNo: row?.yearlyGoodsNo ?? null,
    shopBase: row?.shopBase ?? "https://viaelite.co.kr",
    cardFirst: row?.cardFirst ?? true,
  };
}

/** 소개 페이지가 쓰는 모양 — 상품이 없으면 url 이 null 이고, 그러면 신청 모달로 돌아간다 */
export async function membershipLinks(): Promise<MembershipLinks> {
  const s = await membershipSetting();
  const base = s.shopBase.replace(/\/+$/, "");
  const link = (goodsNo: string | null): MembershipPlanLink => ({
    goodsNo,
    url: goodsNo ? `${base}/goods/goods_view.php?goodsNo=${goodsNo}` : null,
  });
  const monthly = link(clean(s.monthlyGoodsNo));
  const yearly = link(clean(s.yearlyGoodsNo));
  return { monthly, yearly, ready: Boolean(monthly.url || yearly.url) };
}
