"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { checkPasswordAlgo } from "@/lib/godomall/membership";

export type PwProbeState = {
  done: boolean;
  ok: boolean;
  algo: string | null;
  storedLen: number;
  storedHex: boolean;
  message: string;
};

export const PW_PROBE_INIT: PwProbeState = {
  done: false,
  ok: false,
  algo: null,
  storedLen: 0,
  storedHex: false,
  message: "",
};

/** 고도몰이 비밀번호를 어떻게 저장하는지 한 번만 맞혀본다.
 *  평문은 이 함수 안에서만 쓰이고 어디에도 남기지 않는다 — 로그도 찍지 않는다. */
export async function probePassword(_prev: PwProbeState, formData: FormData): Promise<PwProbeState> {
  const memId = String(formData.get("memId") ?? "").trim();
  const pw = String(formData.get("pw") ?? "");
  if (!memId || !pw) {
    return { ...PW_PROBE_INIT, done: true, message: "아이디와 비밀번호를 모두 넣어 주세요." };
  }

  const r = await checkPasswordAlgo(memId, pw);
  if (!r.ok) {
    return { ...PW_PROBE_INIT, done: true, message: r.message || "확인하지 못했습니다." };
  }
  if (r.algo) {
    return {
      done: true,
      ok: true,
      algo: r.algo,
      storedLen: r.storedLen,
      storedHex: r.storedHex,
      message: "",
    };
  }
  return {
    done: true,
    ok: false,
    algo: null,
    storedLen: r.storedLen,
    storedHex: r.storedHex,
    message:
      "알려진 방식 " +
      r.tried.length +
      "가지 중에 맞는 것이 없습니다. 비밀번호를 방금 바꾼 계정이 맞는지 확인해 주세요.",
  };
}

export type SaveState = { done: boolean; ok: boolean; message: string };
export const SAVE_INIT: SaveState = { done: false, ok: false, message: "" };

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
