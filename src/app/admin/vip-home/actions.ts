"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";

const KINDS = new Set(["deal", "new", "brand", "category"]);

function clampInt(v: FormDataEntryValue | null, lo: number, hi: number, dflt: number) {
  const n = Number(v);
  if (!Number.isFinite(n)) return dflt;
  return Math.max(lo, Math.min(hi, Math.round(n)));
}

export async function createVipSection(formData: FormData) {
  const kind = String(formData.get("kind") ?? "");
  if (!KINDS.has(kind)) return { ok: false, message: "진열 종류를 고르세요." };

  const title = String(formData.get("title") ?? "").trim();
  if (!title) return { ok: false, message: "제목을 입력하세요." };

  const value = String(formData.get("value") ?? "").trim() || null;
  if ((kind === "brand" || kind === "category") && !value) {
    return { ok: false, message: kind === "brand" ? "브랜드를 고르세요." : "카테고리를 고르세요." };
  }

  await prisma.vipHomeSection.create({
    data: {
      kind,
      title,
      subtitle: String(formData.get("subtitle") ?? "").trim() || null,
      value,
      size: clampInt(formData.get("size"), 2, 40, 10),
      minOff: clampInt(formData.get("minOff"), 0, 90, 30),
      sort: clampInt(formData.get("sort"), -999, 999, 0),
    },
  });
  revalidatePath("/admin/vip-home");
  return { ok: true, message: `추가: ${title}` };
}

export async function updateVipSection(
  id: string,
  data: { title?: string; subtitle?: string | null; size?: number; minOff?: number; sort?: number; active?: boolean },
) {
  await prisma.vipHomeSection.update({ where: { id }, data });
  revalidatePath("/admin/vip-home");
}

export async function deleteVipSection(id: string) {
  await prisma.vipHomeSection.delete({ where: { id } });
  revalidatePath("/admin/vip-home");
}

export async function saveVipHomeSetting(formData: FormData) {
  const str = (k: string) => String(formData.get(k) ?? "").trim() || null;
  const data = {
    bannerHeight: clampInt(formData.get("bannerHeight"), 0, 600, 170),
    notice: str("notice"),
    bannerOn: formData.get("bannerOn") === "on",
    bannerEyebrow: str("bannerEyebrow"),
    bannerTitle: str("bannerTitle"),
    bannerText: str("bannerText"),
    bannerImage: str("bannerImage"),
    bannerLink: str("bannerLink"),
  };
  await prisma.vipHomeSetting.upsert({
    where: { id: "main" },
    create: { id: "main", ...data },
    update: data,
  });
  revalidatePath("/admin/vip-home");
  return { ok: true, message: "저장했습니다." };
}

/** 비아엘리떼 가입 승인 — 고도몰 es_member.appFl 을 올린다 */
export async function approveMembersAction(memNos: number[]) {
  const { approveMembers } = await import("@/lib/godomall/member");
  const r = await approveMembers(memNos);
  revalidatePath("/admin/vip-home");
  return r;
}
