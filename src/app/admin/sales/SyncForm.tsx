"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { syncSalesAction } from "./actions";

export default function SyncForm() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  function run() {
    setMsg(null);
    start(async () => {
      const r = await syncSalesAction();
      setMsg({ ok: r.ok, text: r.message });
      if (r.ok) router.refresh();
    });
  }

  return (
    <div className="card mb-6 p-4">
      <div className="flex flex-wrap items-center gap-3">
        <button onClick={run} disabled={pending} className="btn-brand h-[42px] px-5">
          {pending ? "가져오는 중…" : "고도몰에서 가져오기 (최근 30일)"}
        </button>
        <span className="text-xs text-sub">매일 자동으로도 한 번 돕니다</span>
      </div>
      {msg && (
        <p className={`mt-3 text-sm ${msg.ok ? "text-green-700" : "text-red-600"}`}>{msg.text}</p>
      )}
      <p className="mt-2 text-xs text-sub">
        고도몰 [영업사원 통계] 와 동일 기준입니다. 취소·반품 건은 자동으로 취소 처리되며, 같은 주문은 중복 없이 갱신됩니다.
      </p>
      <p className="mt-1 text-xs text-sub">
        기간은 고를 수 없습니다 — 고도몰 API 가 2026-12-14 보안 기준에 따라 요청값을 받지 않고
        <b> 최근 30일</b>을 고정으로 내려줍니다. 그보다 오래된 건은 이미 쌓인 값이 그대로 남습니다.
      </p>
    </div>
  );
}
