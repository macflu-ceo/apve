// 판매내역 자동 동기화 크론 — 고도몰이 고정으로 내려주는 최근 30일을 매일 갱신
// (취소/확정 상태 변화까지 반영된다. 기간은 고도몰 쪽 코드에 박혀 있어 여기서 못 바꾼다)
import { NextResponse } from "next/server";
import { syncConciergeSales } from "@/lib/godomall/sales";
import { ensureGodoAgents } from "@/lib/godomall/agent";
import { alertError } from "@/lib/report/alerts";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }
  try {
    const agents = await ensureGodoAgents().catch(() => null); // 영업사원 등록 보정(멱등)
    const r = await syncConciergeSales(); // 서버가 최근 30일을 고정으로 내려준다
    return NextResponse.json({ ok: true, ...r, agents });
  } catch (e) {
    await alertError("판매동기화", e); // 장애 신호 실시간 알림
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : "sync failed" }, { status: 500 });
  }
}
