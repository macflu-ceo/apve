"use server";

import crypto from "crypto";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { notifySignupApproved } from "@/lib/crm/events";

/** 강제 탈퇴 — 관리자가 회원을 탈퇴 처리(개인정보 즉시 파기 + 로그인 차단).
 * 거래·정산 기록(FK)은 남기되 개인 식별정보는 모두 익명화. 회원 본인 탈퇴와 동일 처리. */
export async function forceDeletePartner(id: string) {
  await prisma.partner.update({
    where: { id },
    data: {
      active: false,
      status: "rejected",
      name: "탈퇴회원",
      nickname: null,
      phone: null,
      email: null,
      ci: null,
      residentNoEnc: null,
      address: null,
      bankName: null,
      bankAccount: null,
      accountHolder: null,
      idCardUrl: null,
      bankbookUrl: null,
      conciergeNo: null,
      passwordHash: "deleted:" + crypto.randomBytes(16).toString("hex"),
    },
  });
  revalidatePath("/admin/partners");
  return { ok: true, message: "강제 탈퇴 처리되었습니다." };
}

/** 가입 신청 승인 — 고도몰에서 발급한 코드를 입력해 부여하고 활성화 */
export async function approvePartner(id: string, code: string) {
  const c = code.trim();
  if (!/^[a-zA-Z0-9_-]+$/.test(c)) return { ok: false, message: "코드는 영문/숫자/-/_ 만 사용하세요." };
  const dup = await prisma.partner.findFirst({ where: { code: c, NOT: { id } } });
  if (dup) return { ok: false, message: `이미 사용 중인 코드입니다: ${c}` };

  await prisma.partner.update({
    where: { id },
    data: { status: "approved", code: c, active: true },
  });
  await notifySignupApproved(id).catch(() => {}); // 승인 환영 알림톡 (mock)
  revalidatePath("/admin/partners");
  return { ok: true, message: "승인 완료" };
}

/** 가입 신청 반려 */
export async function rejectPartner(id: string) {
  await prisma.partner.update({ where: { id }, data: { status: "rejected", active: false } });
  revalidatePath("/admin/partners");
  return { ok: true, message: "반려되었습니다." };
}

/** 회원 등급 수동 지정 (null이면 실적 기반 자동 판정으로 되돌림)
 * 컨시어지 등급(systemKey 없는 커스텀 등급)으로 지정하면 컨시어지 번호를 자동 부여하고,
 * 다른 등급/자동으로 바꾸면 컨시어지 자격을 해제한다 → 등급 하나로 컨시어지 on/off. */
export async function setPartnerGrade(id: string, gradeId: string | null) {
  const grade = gradeId ? await prisma.grade.findUnique({ where: { id: gradeId } }) : null;
  const isConciergeGrade = !!grade && grade.isConcierge; // 등급의 컨시어지 권한 플래그로 정확히 판정
  const partner = await prisma.partner.findUnique({ where: { id }, select: { conciergeNo: true } });

  if (isConciergeGrade && partner?.conciergeNo == null) {
    // 컨시어지로 승격 → 다음 번호 원자적 부여 (경합 시 unique 제약으로 재시도)
    for (let attempt = 0; attempt < 5; attempt++) {
      const max = await prisma.partner.aggregate({ _max: { conciergeNo: true } });
      const next = (max._max.conciergeNo ?? 0) + 1 + attempt;
      try {
        await prisma.partner.update({ where: { id }, data: { gradeId, conciergeNo: next } });
        break;
      } catch (e) {
        if (attempt === 4) throw e; // 5회 실패 시 에러 전파
      }
    }
  } else if (!isConciergeGrade && partner?.conciergeNo != null) {
    // 컨시어지 등급이 아닌 걸로 변경 → 자격 해제
    await prisma.partner.update({ where: { id }, data: { gradeId, conciergeNo: null } });
  } else {
    await prisma.partner.update({ where: { id }, data: { gradeId } });
  }

  revalidatePath("/admin/partners");
  revalidatePath("/me");
  revalidatePath("/concierge");
}

/** 정산 정보 확인 완료 처리 */
export async function verifySettlement(id: string, verified: boolean) {
  await prisma.partner.update({
    where: { id },
    data: {
      settlementStatus: verified ? "verified" : "submitted",
      docsStatus: verified ? "approved" : "submitted",
      settlementRejectReason: null,
      settlementRejectedAt: null,
    },
  });
  revalidatePath("/admin/partners");
  revalidatePath("/me");
}

/** 정산 서류 반려 — 사유를 남기면 회원 정산정보 화면에 그대로 노출되고 재등록을 받는다.
 * 실수로 확인완료한 건도 이 버튼으로 되돌릴 수 있다. */
export async function rejectSettlement(id: string, reason: string) {
  const r = reason.trim();
  if (r.length < 2) return { ok: false, message: "반려 사유를 입력해주세요. (회원에게 그대로 안내됩니다)" };
  await prisma.partner.update({
    where: { id },
    data: {
      settlementStatus: "rejected",
      docsStatus: "rejected",
      settlementRejectReason: r,
      settlementRejectedAt: new Date(),
    },
  });
  revalidatePath("/admin/partners");
  revalidatePath("/me");
  return { ok: true, message: "반려 처리되었습니다." };
}

/** AI 이미지 일일 부여량 변경 — 매일 자정 갱신되고 남은 분량은 소멸한다 */
export async function setAiDailyLimit(id: string, limit: number) {
  const n = Math.floor(Number(limit));
  if (!Number.isFinite(n) || n < 0 || n > 999) return { ok: false, message: "0~999 사이로 입력해주세요." };
  await prisma.partner.update({ where: { id }, data: { aiDailyLimit: n } });
  revalidatePath("/admin/partners");
  return { ok: true, message: `일일 부여량을 ${n}장으로 변경했습니다.` };
}

/** AI 이미지 누적 충전량 가감 — 소멸하지 않고 일일 분량 소진 후 차감된다 */
export async function addAiCredits(id: string, delta: number) {
  const d = Math.floor(Number(delta));
  if (!Number.isFinite(d) || d === 0) return { ok: false, message: "충전/차감할 수량을 입력해주세요." };

  const p = await prisma.partner.findUnique({ where: { id }, select: { aiCredits: true } });
  if (!p) return { ok: false, message: "회원을 찾을 수 없습니다." };

  const next = Math.max(0, p.aiCredits + d); // 음수로 내려가지 않게
  await prisma.partner.update({ where: { id }, data: { aiCredits: next } });
  revalidatePath("/admin/partners");
  return { ok: true, message: `충전 잔여 ${next}장` };
}

/** 파트너 활성/비활성 토글 */
export async function togglePartnerActive(id: string, active: boolean) {
  await prisma.partner.update({ where: { id }, data: { active } });
  revalidatePath("/admin/partners");
}
