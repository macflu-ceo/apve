import { NextResponse } from "next/server";
import { corsHeaders } from "@/lib/vip-feed";
import { membershipLinks } from "@/lib/membership-setting";

export const dynamic = "force-dynamic";

// GET /api/vip/membership — 소개 페이지(vip.viaelite.kr)의 가입 버튼이 어디로 갈지
export async function GET(req: Request) {
  const origin = req.headers.get("origin");
  try {
    const links = await membershipLinks();
    return NextResponse.json(
      { ok: true, ...links },
      {
        headers: {
          ...corsHeaders(origin),
          // 상품번호를 넣자마자 소개 페이지가 따라오게 짧게 둔다
          "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300",
        },
      },
    );
  } catch {
    return NextResponse.json(
      { ok: false, monthly: { goodsNo: null, url: null }, yearly: { goodsNo: null, url: null }, ready: false },
      { status: 500, headers: corsHeaders(origin) },
    );
  }
}

export async function OPTIONS(req: Request) {
  return new NextResponse(null, { status: 204, headers: corsHeaders(req.headers.get("origin")) });
}
