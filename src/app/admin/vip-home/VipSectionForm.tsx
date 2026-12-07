"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createVipSection } from "./actions";

type Opt = { name: string; count: number };

/** 종류마다 비워둘 칸이 다르다 — 고르면 필요한 칸만 남긴다 */
const KINDS = [
  { v: "deal", label: "핫딜 (할인 큰 순)" },
  { v: "new", label: "신상품 (최근 들어온 순)" },
  { v: "brand", label: "브랜드별" },
  { v: "category", label: "카테고리별" },
];

const PLACEHOLDER: Record<string, string> = {
  deal: "이번 주 핫딜",
  new: "새로 들어왔습니다",
  brand: "구찌",
  category: "가방",
};

export default function VipSectionForm({ brands, categories }: { brands: Opt[]; categories: Opt[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [kind, setKind] = useState("deal");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    start(async () => {
      const res = await createVipSection(fd);
      setMsg({ ok: res.ok, text: res.message });
      if (res.ok) {
        form.reset();
        setKind("deal");
        router.refresh();
      }
    });
  }

  const needsValue = kind === "brand" || kind === "category";
  const opts = kind === "brand" ? brands : categories;

  return (
    <form onSubmit={onSubmit} className="flex flex-wrap items-end gap-3">
      <div>
        <label className="text-xs text-sub">종류 *</label>
        <select
          name="kind"
          value={kind}
          onChange={(e) => setKind(e.target.value)}
          className="field mt-1 w-[180px]"
        >
          {KINDS.map((k) => (
            <option key={k.v} value={k.v}>
              {k.label}
            </option>
          ))}
        </select>
      </div>

      {needsValue && (
        <div>
          <label className="text-xs text-sub">{kind === "brand" ? "브랜드 *" : "카테고리 *"}</label>
          <select name="value" className="field mt-1 w-[200px]" required>
            <option value="">— 고르세요 —</option>
            {opts.map((o) => (
              <option key={o.name} value={o.name}>
                {o.name} ({o.count})
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="min-w-[160px] flex-1">
        <label className="text-xs text-sub">제목 *</label>
        <input name="title" required className="field mt-1" placeholder={PLACEHOLDER[kind]} />
      </div>

      <div className="min-w-[160px] flex-1">
        <label className="text-xs text-sub">부제 (선택)</label>
        <input name="subtitle" className="field mt-1" placeholder="부티크에서 크게 내린 물건입니다" />
      </div>

      <div>
        <label className="text-xs text-sub">개수</label>
        <input name="size" type="number" min={2} max={40} defaultValue={10} className="field mt-1 w-20" />
      </div>

      {kind === "deal" && (
        <div>
          <label className="text-xs text-sub">최소 할인율</label>
          <input name="minOff" type="number" min={0} max={90} defaultValue={30} className="field mt-1 w-20" />
        </div>
      )}

      <div>
        <label className="text-xs text-sub">순서</label>
        <input name="sort" type="number" defaultValue={0} className="field mt-1 w-20" />
      </div>

      <button className="btn-brand" disabled={pending}>
        {pending ? "추가 중…" : "진열 추가"}
      </button>
      {msg && (
        <span className={`text-sm ${msg.ok ? "text-green-700" : "text-red-600"}`}>{msg.text}</span>
      )}
    </form>
  );
}
