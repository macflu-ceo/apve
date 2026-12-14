import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { corsHeaders } from "@/lib/vip-feed";
import { membershipSetting } from "@/lib/membership-setting";
import { addPeriod } from "@/lib/membership";
import { SETTLE_KIND } from "@/lib/godomall/membership";
import { alertMembershipPaid } from "@/lib/report/alerts";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// POST /api/vip/membership/paid
// 고도몰 주문완료 화면이 "멤버십이 결제됐다"를 알려 온다.
//
// 왜 이렇게 받나 —
//   주문을 조회하는 커스텀 API 는 NHN 보안 점검으로 쓸 수 없다(2026-12-10).
//   그래서 고도몰 DB 를 읽지 않고, 주문완료 화면에 이미 떠 있는 값을 그대로 넘겨받는다.
//   화면에서 넘어온 값이라 위조가 가능하다 — 그래서 이 알림은 '승인해 달라'는 신호일 뿐이고,
//   실제 결제 여부는 긍정님이 고도몰 관리자에서 확인한 뒤 승인한다.
//
// 결제완료만 받는다 — 고도몰 주문상태가 p(결제완료) 이상일 때만. 입금 전(o)·실패(f)는 버린다.

function headers(origin: string | null) {
  return {
    ...corsHeaders(origin),
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Cache-Control": "no-store",
  };
}

/** 돈이 들어온 상태인가 — p(결제완료) g(상품준비) d(배송) s(완료). o(입금전) c/f/r/b 는 아니다 */
function isPaid(status: string): boolean {
  return /^[pgds]/i.test(status.trim());
}

const str = (v: unknown, max = 120) => String(v ?? "").trim().slice(0, max);

export async function POST(req: Request) {
  const origin = req.headers.get("origin");
  const h = headers(origin);

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false }, { status: 400, headers: h });
  }

  const orderNo = str(body.orderNo, 40).replace(/[^0-9A-Za-z-]/g, "");
  const status = str(body.orderStatus, 10);
  if (!orderNo) return NextResponse.json({ ok: false }, { status: 400, headers: h });

  // 결제완료가 아니면 조용히 무시한다 (무통장 입금 전 등)
  if (!isPaid(status)) return NextResponse.json({ ok: true, skipped: "unpaid" }, { headers: h });

  // 이 주문에 멤버십 상품이 들어 있나
  const setting = await membershipSetting();
  const monthly = setting.monthlyGoodsNo;
  const yearly = setting.yearlyGoodsNo;
  const nos = Array.isArray(body.goodsNos) ? body.goodsNos.map((v) => str(v, 20)) : [];
  const goodsNm = str(body.goodsNm, 200);

  let plan: "monthly" | "yearly" | null = null;
  if (yearly && nos.includes(yearly)) plan = "yearly";
  else if (monthly && nos.includes(monthly)) plan = "monthly";
  else if (/멤버십/.test(goodsNm)) plan = /연간|연 ?결제|1년/.test(goodsNm) ? "yearly" : "monthly";

  if (!plan) return NextResponse.json({ ok: true, skipped: "not-membership" }, { headers: h });

  // 같은 주문이 두 번 오면(새로고침) 한 번만 알린다
  const already = await prisma.membership.findUnique({ where: { orderNo } });
  if (already) return NextResponse.json({ ok: true, skipped: "duplicate" }, { headers: h });

  const name = str(body.orderName, 40) || "고객";
  const phone = str(body.cellPhone, 20).replace(/[^0-9]/g, "");
  const memId = str(body.memId, 50);
  const amount = Math.max(0, Math.round(Number(body.amount) || 0));
  const settleKind = str(body.settleKind, 10);

  // 기간은 결제한 날부터 센다 — 고객이 돈을 낸 날이 시작일이다.
  // 고도몰 승인은 따로 하지만, 그걸 기다렸다 기간을 열면 승인이 늦은 만큼 고객이 손해를 본다.
  const now = new Date();
  const expiresAt = addPeriod(now, plan);
  try {
    await prisma.membership.create({
      data: {
        memId: memId || null,
        name,
        phone,
        plan,
        orderNo,
        amount,
        startedAt: now,
        expiresAt,
        status: "active",
        memo: `결제완료 수신 ${now.toISOString()} · ${SETTLE_KIND[settleKind] || settleKind || "결제수단 미상"}`,
      },
    });
  } catch {
    // 동시에 두 번 들어온 경우 — 이미 적혔으니 알림도 보내지 않는다
    return NextResponse.json({ ok: true, skipped: "duplicate" }, { headers: h });
  }

  // 고도몰 관리자 주소 — 쇼핑몰 주소와 다르다(gdadmin.<도메인>). 바뀌면 env 로 덮는다.
  const godoAdmin = (process.env.GODO_ADMIN_URL || "https://gdadmin.viaelite.co.kr").replace(/\/+$/, "");
  await alertMembershipPaid({
    name,
    phone,
    memId,
    plan,
    amount,
    settleKind: SETTLE_KIND[settleKind] || settleKind,
    orderNo,
    approveUrl: `${godoAdmin}/member/member_list.php`,
    adminUrl: "https://www.cashboutique.co.kr/admin/membership",
  });

  return NextResponse.json({ ok: true }, { headers: h });
}

export async function OPTIONS(req: Request) {
  return new NextResponse(null, { status: 204, headers: headers(req.headers.get("origin")) });
}
