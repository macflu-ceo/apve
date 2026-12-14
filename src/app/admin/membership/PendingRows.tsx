"use client";

import { useState } from "react";
import { markIssued, revealPassword } from "./actions";

export type PendingRow = {
  id: string;
  name: string;
  phone: string;
  memId: string | null;
  plan: string;
  amount: number;
  orderNo: string;
  startedAt: string;
  memo: string | null;
};

const won = (n: number) => n.toLocaleString("ko-KR") + "원";

export default function PendingRows({
  rows,
  godoAdminUrl,
}: {
  rows: PendingRow[];
  godoAdminUrl: string;
}) {
  if (rows.length === 0) {
    return <p className="mt-3 text-sm text-gray-500">승인을 기다리는 분이 없습니다.</p>;
  }
  return (
    <div className="mt-3 space-y-3">
      {rows.map((r) => (
        <Row key={r.id} row={r} godoAdminUrl={godoAdminUrl} />
      ))}
    </div>
  );
}

function Row({ row, godoAdminUrl }: { row: PendingRow; godoAdminUrl: string }) {
  const [pw, setPw] = useState<string | null>(null);
  const [why, setWhy] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [memId, setMemId] = useState(row.memId ?? "");

  async function reveal() {
    setBusy(true);
    const r = await revealPassword(memId);
    setPw(r.pw);
    setWhy(r.pw ? null : (r.reason ?? "꺼내지 못했습니다"));
    setBusy(false);
  }

  return (
    <div className="rounded border border-amber-300 bg-amber-50/60 p-3">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
        <span className="font-semibold">{row.name}</span>
        <span className="text-gray-600">{row.phone || "연락처 없음"}</span>
        <span className="text-gray-600">
          {row.plan === "yearly" ? "연 결제" : "월 결제"} {won(row.amount)}
        </span>
        <span className="text-xs text-gray-500">주문 {row.orderNo}</span>
        <span className="text-xs text-gray-500">{row.startedAt}</span>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
        <label className="text-xs text-gray-600">아이디</label>
        <input
          value={memId}
          onChange={(e) => setMemId(e.target.value)}
          placeholder="고객이 정한 아이디"
          className="w-44 rounded border px-2 py-1 font-mono text-xs"
        />

        <label className="ml-2 text-xs text-gray-600">비밀번호</label>
        {pw ? (
          <code className="rounded border border-gray-300 bg-white px-2 py-1 font-mono text-xs">
            {pw}
          </code>
        ) : (
          <button
            type="button"
            onClick={reveal}
            disabled={busy || !memId}
            className="rounded border px-2 py-1 text-xs disabled:opacity-40"
          >
            {busy ? "꺼내는 중…" : "보기"}
          </button>
        )}
        {why && <span className="text-xs text-red-600">{why}</span>}
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-2">
        <a
          href={`${godoAdminUrl}/member/member_regist.php`}
          target="_blank"
          rel="noreferrer"
          className="rounded border bg-white px-3 py-1 text-xs"
        >
          고도몰에서 계정 만들기 ↗
        </a>
        <form action={markIssued}>
          <input type="hidden" name="id" value={row.id} />
          <input type="hidden" name="memId" value={memId} />
          <button className="rounded bg-gray-900 px-3 py-1 text-xs text-white">
            계정 만들었음
          </button>
        </form>
        {row.memo && <span className="text-[11px] text-gray-500">{row.memo}</span>}
      </div>
    </div>
  );
}
