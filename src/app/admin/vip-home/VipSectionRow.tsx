"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { updateVipSection, deleteVipSection } from "./actions";

type S = {
  id: string;
  kind: string;
  kindLabel: string;
  title: string;
  subtitle: string | null;
  value: string | null;
  size: number;
  minOff: number;
  sort: number;
  active: boolean;
};

export default function VipSectionRow({ s }: { s: S }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({
    title: s.title,
    subtitle: s.subtitle ?? "",
    size: s.size,
    minOff: s.minOff,
    sort: s.sort,
  });

  const run = (fn: () => Promise<unknown>) =>
    start(async () => {
      await fn();
      router.refresh();
    });

  return (
    <div className="card p-4">
      <div className="flex items-center gap-3">
        <span className="shrink-0 rounded-full bg-line px-2.5 py-1 text-[11px] font-bold">
          {s.kindLabel}
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-bold">{s.title}</div>
          <div className="truncate text-xs text-sub">
            {s.value ? `${s.value} · ` : ""}
            {s.subtitle || "부제 없음"} · {s.size}개
            {s.kind === "deal" ? ` · ${s.minOff}% 이상` : ""} · 순서 {s.sort}
          </div>
        </div>

        <button onClick={() => setOpen((v) => !v)} className="btn-line px-3 py-2 text-xs">
          {open ? "닫기" : "수정"}
        </button>
        <button
          onClick={() => run(() => updateVipSection(s.id, { active: !s.active }))}
          disabled={pending}
          className={`rounded-full px-3 py-1 text-xs font-bold ${s.active ? "bg-deal/15 text-deal" : "bg-line text-sub"}`}
        >
          {s.active ? "노출중" : "숨김"}
        </button>
        <button
          onClick={() => {
            if (confirm(`"${s.title}" 진열을 지울까요?`)) run(() => deleteVipSection(s.id));
          }}
          disabled={pending}
          className="text-xs text-red-500 hover:underline"
        >
          삭제
        </button>
      </div>

      {open && (
        <div className="mt-4 flex flex-wrap items-end gap-3 border-t border-line pt-4">
          <div className="min-w-[160px] flex-1">
            <label className="text-xs text-sub">제목</label>
            <input
              className="field mt-1"
              value={f.title}
              onChange={(e) => setF({ ...f, title: e.target.value })}
            />
          </div>
          <div className="min-w-[160px] flex-1">
            <label className="text-xs text-sub">부제</label>
            <input
              className="field mt-1"
              value={f.subtitle}
              onChange={(e) => setF({ ...f, subtitle: e.target.value })}
            />
          </div>
          <div>
            <label className="text-xs text-sub">개수</label>
            <input
              type="number"
              min={2}
              max={40}
              className="field mt-1 w-20"
              value={f.size}
              onChange={(e) => setF({ ...f, size: Number(e.target.value) })}
            />
          </div>
          {s.kind === "deal" && (
            <div>
              <label className="text-xs text-sub">최소 할인율</label>
              <input
                type="number"
                min={0}
                max={90}
                className="field mt-1 w-20"
                value={f.minOff}
                onChange={(e) => setF({ ...f, minOff: Number(e.target.value) })}
              />
            </div>
          )}
          <div>
            <label className="text-xs text-sub">순서</label>
            <input
              type="number"
              className="field mt-1 w-20"
              value={f.sort}
              onChange={(e) => setF({ ...f, sort: Number(e.target.value) })}
            />
          </div>
          <button
            className="btn-brand"
            disabled={pending}
            onClick={() =>
              run(async () => {
                await updateVipSection(s.id, {
                  title: f.title.trim() || s.title,
                  subtitle: f.subtitle.trim() || null,
                  size: f.size,
                  minOff: f.minOff,
                  sort: f.sort,
                });
                setOpen(false);
              })
            }
          >
            {pending ? "저장 중…" : "저장"}
          </button>
        </div>
      )}
    </div>
  );
}
