"use server";

import { revalidatePath } from "next/cache";
import { isAdmin } from "@/lib/admin";
import { syncConciergeSales } from "@/lib/godomall/sales";
import { runSaleTriggers } from "@/lib/crm/notify";

/**
 * 판매내역을 다시 끌어온다.
 *
 * 기간은 고를 수 없다 — 고도몰 API 가 2026-12-14 부터 파라미터를 받지 않고
 * **최근 30일**을 고정으로 내려준다(NHN 보안 기준). 인자는 호출부 호환을 위해 남겨 두고 쓰지 않는다.
 */
export async function syncSalesAction(_from?: string, _to?: string) {
  if (!isAdmin()) return { ok: false, message: "권한이 없습니다." };

  try {
    const r = await syncConciergeSales();
    // 알림톡 트리거: 판매발생 + 수수료 마일스톤 (mock — 발송대행사 연결 시 실발송)
    const t = await runSaleTriggers();
    revalidatePath("/admin/sales");
    revalidatePath("/admin");
    const parts = [`${r.fetched}건 조회`, `${r.upserted}건 반영`];
    if (r.canceled > 0) parts.push(`취소 ${r.canceled}건`);
    if (r.skippedUnpaid > 0) parts.push(`미결제 ${r.skippedUnpaid}건 제외`);
    if (r.unmatchedCode > 0) parts.push(`⚠️ 코드 미매칭 ${r.unmatchedCode}건`);
    if (t.sale + t.milestone > 0) parts.push(`알림톡 ${t.sale + t.milestone}건`);
    return { ok: true, message: parts.join(" · ") };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "동기화 실패" };
  }
}
