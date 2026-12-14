"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { addPeriod, type NotifyDay } from "@/lib/membership";
import { sendExpireNotice } from "@/lib/membership-notify";
import { dropCredential, takeCredential } from "@/lib/membership-credential";
import { type SaveState } from "./state";

/** 발급한 계정의 아이디·비밀번호로 로그인이 되는지 확인한다.
 *  판정은 고도몰이 로그인 때 쓰는 함수로 서버에서 하고, 맞다/아니다만 받아 온다.
 *  평문은 이 함수 안에서만 쓰이고 어디에도 남기지 않는다 — 로그도 찍지 않는다. */
/** 소개 페이지 가입 버튼이 어느 상품으로 갈지 */
export async function saveMembershipSetting(_prev: SaveState, formData: FormData): Promise<SaveState> {
  const digits = (k: string) => {
    const v = String(formData.get(k) ?? "").replace(/[^0-9]/g, "");
    return v || null;
  };
  const shopBase = String(formData.get("shopBase") ?? "").trim() || "https://viaelite.co.kr";
  if (!/^https?:\/\//.test(shopBase)) {
    return { done: true, ok: false, message: "몰 주소는 https:// 로 시작해야 합니다." };
  }
  const data = {
    monthlyGoodsNo: digits("monthlyGoodsNo"),
    yearlyGoodsNo: digits("yearlyGoodsNo"),
    shopBase: shopBase.replace(/\/+$/, ""),
    cardFirst: formData.get("cardFirst") === "on",
  };
  await prisma.membershipSetting.upsert({
    where: { id: "main" },
    create: { id: "main", ...data },
    update: data,
  });
  revalidatePath("/admin/membership");
  const none = !data.monthlyGoodsNo && !data.yearlyGoodsNo;
  return {
    done: true,
    ok: true,
    message: none
      ? "저장했습니다. 상품번호가 비어 있어, 소개 페이지는 지금처럼 신청만 받습니다."
      : "저장했습니다. 소개 페이지 가입 버튼이 결제 화면으로 바로 갑니다.",
  };
}

/* ───────────── 멤버십 기간 관리 ───────────── */

/** 결제한 주문을 멤버십으로 올린다 — 여기서부터 만료일이 생기고 안내가 나간다 */
export async function registerMembership(formData: FormData) {
  const orderNo = String(formData.get("orderNo") ?? "").trim();
  if (!orderNo) return;
  const plan = String(formData.get("plan") ?? "monthly") === "yearly" ? "yearly" : "monthly";
  const name = String(formData.get("name") ?? "").trim() || "고객";
  const phone = String(formData.get("phone") ?? "").replace(/[^0-9]/g, "");
  const email = String(formData.get("email") ?? "").trim() || null;
  const memId = String(formData.get("memId") ?? "").trim() || null;
  const amount = Number(String(formData.get("amount") ?? "0").replace(/[^0-9]/g, "")) || 0;

  const now = new Date();
  await prisma.membership.upsert({
    where: { orderNo },
    create: {
      orderNo,
      name,
      phone,
      email,
      memId,
      plan,
      amount,
      startedAt: now,
      expiresAt: addPeriod(now, plan),
    },
    update: { name, phone, email, memId, amount },
  });
  revalidatePath("/admin/membership");
}

/** 결제를 확인했으니 한 주기 늘린다 — 만료 전이면 남은 기간에 붙이고, 지났으면 오늘부터 */
export async function extendMembership(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const m = await prisma.membership.findUnique({ where: { id } });
  if (!m) return;
  const base = m.expiresAt > new Date() ? m.expiresAt : new Date();
  await prisma.membership.update({
    where: { id },
    data: {
      expiresAt: addPeriod(base, m.plan),
      status: "active",
      // 다음 주기의 안내가 다시 나가도록 보낸 기록을 비운다
      notified7: null,
      notified3: null,
      notified0: null,
    },
  });
  revalidatePath("/admin/membership");
}

/** 정기 안내를 기다리지 않고 결제 링크를 지금 보낸다 */
export async function sendRenewNow(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const m = await prisma.membership.findUnique({ where: { id } });
  if (!m || !m.phone) return;
  const left = Math.ceil((m.expiresAt.getTime() - Date.now()) / 86400_000);
  const day: NotifyDay = left <= 0 ? 0 : left <= 3 ? 3 : 7;
  const r = await sendExpireNotice(m, day);
  await prisma.membership.update({
    where: { id },
    data: { memo: r.sent ? null : `발송 실패: ${r.reason ?? ""}`.slice(0, 200) },
  });
  revalidatePath("/admin/membership");
}

/** 더 쓰지 않겠다고 한 분 — 안내를 멈춘다 */
export async function stopMembership(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  await prisma.membership.update({ where: { id }, data: { status: "stopped" } });
  revalidatePath("/admin/membership");
}

/** 승인 — 계정을 발행하고, 기간을 열고, 아이디·임시 비밀번호를 문자로 보낸다.
 *  어느 단계에서 멈췄는지 memo 에 남긴다. 조용히 실패하면 사람이 모른다. */
/**
 * 고도몰에 계정을 만들었다고 표시한다.
 *
 * 왜 우리가 계정을 만들지 않나 —
 *   외부에서 회원을 만드는 API 는 NHN 보안 조치로 막혔다(2026-12-10).
 *   그래서 계정은 고도몰 관리자에서 사람이 만들고, 여기서는 그 사실만 적는다.
 *
 * 문자도 우리가 보내지 않는다 — 고도몰 'CRM > 메시지 발송 > 자동 알림 발송' 의
 * **가입승인** 알림이 승인 처리될 때 알아서 나간다.
 *
 * 그러니 이 버튼이 하는 일은 둘뿐이다.
 *   1) 처리했다고 표시해서 대기 목록에서 내린다
 *   2) 맡아 두던 비밀번호를 지운다 — 계정이 생겼으니 더 들고 있을 이유가 없다
 */
export async function markIssued(formData: FormData) {
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return;
  const memId = String(formData.get("memId") ?? "").trim();

  await prisma.membership.update({
    where: { id },
    data: { issuedAt: new Date(), ...(memId ? { memId } : {}) },
  });
  if (memId) await dropCredential(memId);
  revalidatePath("/admin/membership");
}

/** 잘못 눌렀을 때 — 대기 목록으로 되돌린다 (비밀번호는 이미 지워졌으니 돌아오지 않는다) */
export async function unmarkIssued(formData: FormData) {
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return;
  await prisma.membership.update({ where: { id }, data: { issuedAt: null } });
  revalidatePath("/admin/membership");
}

/** 대기 줄에서 고객이 정한 비밀번호를 꺼내 보여준다 (어드민 안에서만 불린다) */
export async function revealPassword(memId: string): Promise<{ pw: string | null; reason?: string }> {
  const id = memId.trim();
  if (!id) return { pw: null, reason: "아이디가 없습니다" };
  return takeCredential(id);
}
