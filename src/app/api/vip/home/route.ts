import { NextResponse } from "next/server";
import { corsHeaders, homeSections, homeSetting } from "@/lib/vip-feed";

export const dynamic = "force-dynamic";

// GET /api/vip/home — 비아엘리떼 회원 메인 진열 (어드민에서 짠 그대로)
export async function GET(req: Request) {
  const origin = req.headers.get("origin");
  try {
    const [setting, sections] = await Promise.all([homeSetting(), homeSections()]);
    return NextResponse.json({ ok: true, ...setting, sections }, { headers: corsHeaders(origin) });
  } catch {
    return NextResponse.json(
      { ok: false, bannerHeight: 170, notice: null, sections: [] },
      { status: 500, headers: corsHeaders(origin) },
    );
  }
}

export async function OPTIONS(req: Request) {
  return new NextResponse(null, { status: 204, headers: corsHeaders(req.headers.get("origin")) });
}
