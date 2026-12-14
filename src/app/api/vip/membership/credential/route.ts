import { NextResponse } from "next/server";
import { corsHeaders } from "@/lib/vip-feed";
import { checkIdRule, checkPasswordRule, storeCredential } from "@/lib/membership-credential";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// POST /api/vip/membership/credential — 멤버십 결제 화면이 고객이 정한 비밀번호를 맡긴다.
// 고도몰 주문에는 아이디만 남고, 비밀번호는 여기서 암호화해 계정을 만들 때까지만 보관한다.
function headers(origin: string | null) {
  return {
    ...corsHeaders(origin),
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Cache-Control": "no-store",
  };
}

export async function POST(req: Request) {
  const origin = req.headers.get("origin");
  const h = headers(origin);
  let body: { memId?: unknown; pw?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, message: "잘못된 요청입니다." }, { status: 400, headers: h });
  }
  const memId = String(body.memId ?? "").trim();
  const pw = String(body.pw ?? "");
  const bad = checkIdRule(memId) ?? checkPasswordRule(pw);
  if (bad) return NextResponse.json({ ok: false, message: bad }, { status: 400, headers: h });
  try {
    await storeCredential(memId, pw);
  } catch {
    return NextResponse.json(
      { ok: false, message: "잠시 후 다시 시도해 주세요." },
      { status: 500, headers: h },
    );
  }
  return NextResponse.json({ ok: true }, { headers: h });
}

export async function OPTIONS(req: Request) {
  return new NextResponse(null, { status: 204, headers: headers(req.headers.get("origin")) });
}
