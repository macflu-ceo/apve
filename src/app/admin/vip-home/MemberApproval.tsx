"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { approveMembersAction } from "./actions";
import type { GodoMember } from "@/lib/godomall/member";

function when(s: string | null) {
  if (!s) return "-";
  return s.replace("T", " ").slice(0, 16);
}

/**
 * 비아엘리떼 가입 승인.
 * 고도몰 관리자에 들어가지 않고 여기서 체크 → 승인한다.
 */
export default function MemberApproval({
  pending,
  recent,
  message,
}: {
  pending: GodoMember[];
  recent: GodoMember[];
  message?: string;
}) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [picked, setPicked] = useState<number[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [tab, setTab] = useState<"pending" | "recent">("pending");

  const rows = tab === "pending" ? pending : recent;
  const toggle = (n: number) =>
    setPicked((p) => (p.includes(n) ? p.filter((x) => x !== n) : [...p, n]));

  function approve(ids: number[]) {
    if (ids.length === 0) return;
    start(async () => {
      const r = await approveMembersAction(ids);
      setMsg(r.ok ? `${ids.length}명 승인했습니다.` : `승인 실패: ${r.message}`);
      if (r.ok) setPicked([]);
      router.refresh();
    });
  }

  if (message) {
    return (
      <div className="rounded-lg bg-[#fff6f6] p-4 text-sm text-red-600">
        비아엘리떼 회원 정보를 불러오지 못했습니다 — {message}
      </div>
    );
  }

  return (
    <div>
      <div className="mb-3 flex items-center gap-2">
        <button
          onClick={() => { setTab("pending"); setPicked([]); }}
          className={`rounded-full px-3 py-1.5 text-xs font-bold ${tab === "pending" ? "bg-ink text-white" : "bg-line text-sub"}`}
        >
          승인 대기 {pending.length}
        </button>
        <button
          onClick={() => { setTab("recent"); setPicked([]); }}
          className={`rounded-full px-3 py-1.5 text-xs font-bold ${tab === "recent" ? "bg-ink text-white" : "bg-line text-sub"}`}
        >
          최근 가입 {recent.length}
        </button>
        <div className="flex-1" />
        {tab === "pending" && rows.length > 0 && (
          <button
            onClick={() => approve(picked)}
            disabled={busy || picked.length === 0}
            className="btn-brand disabled:opacity-40"
          >
            {busy ? "승인 중…" : `선택 ${picked.length}명 가입 승인`}
          </button>
        )}
        {msg && <span className="text-sm text-green-700">{msg}</span>}
      </div>

      {rows.length === 0 ? (
        <div className="rounded-lg bg-[#faf9f7] p-6 text-sm text-sub">
          {tab === "pending"
            ? "승인을 기다리는 회원이 없습니다. 고도몰에서 가입승인을 아직 안 켜셨다면, 가입한 사람은 바로 회원이 됩니다."
            : "최근 가입한 회원이 없습니다."}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b border-line text-left text-xs text-sub">
                {tab === "pending" && <th className="w-9 py-2" />}
                <th className="py-2">아이디</th>
                <th className="py-2">이름</th>
                <th className="py-2">연락처</th>
                <th className="py-2">가입</th>
                <th className="py-2">상태</th>
                {tab === "pending" && <th className="py-2" />}
              </tr>
            </thead>
            <tbody>
              {rows.map((m) => (
                <tr key={m.memNo} className="border-b border-line/60">
                  {tab === "pending" && (
                    <td className="py-2">
                      <input
                        type="checkbox"
                        className="h-4 w-4"
                        checked={picked.includes(m.memNo)}
                        onChange={() => toggle(m.memNo)}
                      />
                    </td>
                  )}
                  <td className="py-2">
                    {m.memId}
                    {m.simpleJoin && (
                      <span className="ml-1.5 rounded bg-[#FEE500] px-1.5 py-0.5 text-[10px] font-bold text-[#191600]">
                        카카오
                      </span>
                    )}
                  </td>
                  <td className="py-2">{m.name || "-"}</td>
                  <td className="py-2">{m.phone || "-"}</td>
                  <td className="py-2 text-xs text-sub">{when(m.regDt)}</td>
                  <td className="py-2 text-xs">
                    {m.approved ? (
                      <span className="text-green-700">승인됨</span>
                    ) : (
                      <span className="text-amber-600">대기</span>
                    )}
                  </td>
                  {tab === "pending" && (
                    <td className="py-2 text-right">
                      <button
                        onClick={() => approve([m.memNo])}
                        disabled={busy}
                        className="btn-line px-3 py-1.5 text-xs"
                      >
                        승인
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
