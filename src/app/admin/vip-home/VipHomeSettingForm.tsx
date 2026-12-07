"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveVipHomeSetting } from "./actions";

export default function VipHomeSettingForm({
  bannerHeight,
  notice,
}: {
  bannerHeight: number;
  notice: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    start(async () => {
      const res = await saveVipHomeSetting(fd);
      setMsg(res.message);
      router.refresh();
    });
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-wrap items-end gap-3">
      <div>
        <label className="text-xs text-sub">배너 높이(px)</label>
        <input
          name="bannerHeight"
          type="number"
          min={0}
          max={600}
          defaultValue={bannerHeight}
          className="field mt-1 w-28"
        />
        <p className="mt-1 text-[11px] text-sub">0 이면 배너를 감춥니다. 배너 이미지는 고도몰 관리자에서 바꿉니다.</p>
      </div>
      <div className="min-w-[240px] flex-1">
        <label className="text-xs text-sub">맨 위 안내 한 줄 (선택)</label>
        <input
          name="notice"
          defaultValue={notice}
          className="field mt-1"
          placeholder="오늘 들어온 신상 142점"
        />
      </div>
      <button className="btn-brand" disabled={pending}>
        {pending ? "저장 중…" : "저장"}
      </button>
      {msg && <span className="text-sm text-green-700">{msg}</span>}
    </form>
  );
}
