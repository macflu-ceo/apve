import { NextResponse } from "next/server";
import { corsHeaders, newArrivals } from "@/lib/vip-feed";

export const dynamic = "force-dynamic";

// GET /api/vip/new?limit=50 — 비아엘리떼 메인에 깔 신상품 목록
export async function GET(req: Request) {
  const origin = req.headers.get("origin");
  const limit = Math.max(1, Math.min(60, Number(new URL(req.url).searchParams.get("limit")) || 50));
  try {
    const items = await newArrivals(limit);
    return NextResponse.json({ ok: true, items }, { headers: corsHeaders(origin) });
  } catch {
    return NextResponse.json({ ok: false, items: [] }, { status: 500, headers: corsHeaders(origin) });
  }
}

export async function OPTIONS(req: Request) {
  return new NextResponse(null, { status: 204, headers: corsHeaders(req.headers.get("origin")) });
}
