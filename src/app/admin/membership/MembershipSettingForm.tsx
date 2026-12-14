"use client";

import { useFormState, useFormStatus } from "react-dom";
import { saveMembershipSetting } from "./actions";
import { SAVE_INIT } from "./state";

function Submit() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="rounded bg-gray-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
    >
      {pending ? "저장 중…" : "저장"}
    </button>
  );
}

export default function MembershipSettingForm({
  monthlyGoodsNo,
  yearlyGoodsNo,
  shopBase,
  cardFirst,
}: {
  monthlyGoodsNo: string | null;
  yearlyGoodsNo: string | null;
  shopBase: string;
  cardFirst: boolean;
}) {
  const [state, action] = useFormState(saveMembershipSetting, SAVE_INIT);

  return (
    <div className="rounded-lg border bg-white p-5">
      <h2 className="text-base font-semibold">가입 버튼이 갈 곳</h2>
      <p className="mt-2 text-sm leading-relaxed text-gray-600">
        고도몰에 만든 멤버십 상품 번호를 넣으면, 소개 페이지(vip.viaelite.kr)의 가입 버튼이
        바로 그 결제 화면으로 갑니다. 상품 주소{" "}
        <code className="rounded bg-gray-100 px-1">goods_view.php?goodsNo=</code> 뒤의 숫자입니다.
        <b> 비워두면 지금처럼 신청만 받습니다</b> — 상품이 없다고 버튼이 깨지지 않습니다.
      </p>

      <form action={action} className="mt-4 space-y-3">
        <div className="flex flex-wrap gap-3">
          <label className="text-sm">
            <span className="mb-1 block text-xs text-gray-500">월 결제 상품번호</span>
            <input
              name="monthlyGoodsNo"
              defaultValue={monthlyGoodsNo ?? ""}
              placeholder="1000639486"
              className="w-48 rounded border px-3 py-2 text-sm"
            />
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-xs text-gray-500">연 결제 상품번호</span>
            <input
              name="yearlyGoodsNo"
              defaultValue={yearlyGoodsNo ?? ""}
              placeholder="1000639487"
              className="w-48 rounded border px-3 py-2 text-sm"
            />
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-xs text-gray-500">몰 주소</span>
            <input
              name="shopBase"
              defaultValue={shopBase}
              className="w-64 rounded border px-3 py-2 text-sm"
            />
          </label>
        </div>

        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="cardFirst" defaultChecked={cardFirst} />
          결제 화면에서 신용카드를 먼저 고르게 한다
          <span className="text-xs text-gray-500">
            (몰 기본값은 무통장입금이라, 카드로 끝낼 분을 입금 대기로 보냅니다)
          </span>
        </label>

        <Submit />
      </form>

      {state.done && (
        <div
          className={
            "mt-3 rounded border p-3 text-sm " +
            (state.ok ? "border-green-300 bg-green-50" : "border-amber-300 bg-amber-50")
          }
        >
          {state.message}
        </div>
      )}
    </div>
  );
}
