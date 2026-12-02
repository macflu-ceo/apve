import { NextResponse } from "next/server";
import { corsHeaders, relatedGoods } from "@/lib/vip-feed";

export const dynamic = "force-dynamic";

// GET /api/vip/related?goodsNo=12345&limit=6 — 상품 상세 하단 관련상품(같은 카테고리·비슷한 가격)
export async function GET(req: Request) {
  const origin = req.headers.get("origin");
  const sp = new URL(req.url).searchParams;
  const goodsNo = (sp.get("goodsNo") ?? "").trim();
  const limit = Math.max(4, Math.min(6, Number(sp.get("limit")) || 6));
  if (!/^\d{1,12}$/.test(goodsNo)) {
    return NextResponse.json({ ok: false, items: [] }, { status: 400, headers: corsHeaders(origin) });
  }
  try {
    const items = await relatedGoods(goodsNo, limit);
    return NextResponse.json({ ok: true, items }, { headers: corsHeaders(origin) });
  } catch {
    return NextResponse.json({ ok: false, items: [] }, { status: 500, headers: corsHeaders(origin) });
  }
}

export async function OPTIONS(req: Request) {
  return new NextResponse(null, { status: 204, headers: corsHeaders(req.headers.get("origin")) });
}
