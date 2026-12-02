// VIP몰 초대 링크 — /i/{컨시어지코드}
// 코드를 쿠키에 심고 회원가입 화면으로 보낸다. 코드가 없거나 틀리면 가입할 수 없다.
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { REFERRAL_COOKIE, resolveConcierge } from "@/lib/referral";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: { params: { code: string } }) {
  const concierge = await resolveConcierge(params.code);
  const url = req.nextUrl.clone();
  url.search = "";

  if (!concierge) {
    // 틀린 코드로 들어오면 전에 담아둔 코드도 지운다.
    // 남겨두면 "확인되지 않는 코드"라면서 엉뚱한 컨시어지에게 묶이는 화면이 뜬다.
    url.pathname = "/signup";
    url.searchParams.set("invite", "invalid");
    const bad = NextResponse.redirect(url);
    bad.cookies.set(REFERRAL_COOKIE, "", { path: "/", maxAge: 0 });
    return bad;
  }

  url.pathname = "/signup";
  const res = NextResponse.redirect(url);
  res.cookies.set(REFERRAL_COOKIE, concierge.code, {
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
    sameSite: "lax",
    httpOnly: true,
  });
  return res;
}
