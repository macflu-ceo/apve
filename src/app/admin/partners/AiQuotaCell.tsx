"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setAiDailyLimit, addAiCredits } from "./actions";

/** 회원별 AI 이미지 생성 한도 — 일일 부여량(소멸성) + 누적 충전량 */
export default function AiQuotaCell({
  partnerId,
  dailyLimit,
  credits,
  usedToday,
}: {
  partnerId: string;
  dailyLimit: number;
  credits: number;
  /** 오늘 생성한 장수 */
  usedToday: number;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [limitInput, setLimitInput] = useState(String(dailyLimit));
  const [creditInput, setCreditInput] = useState("");

  const run = (fn: () => Promise<{ ok: boolean; message?: string }>) =>
    start(async () => {
      const r = await fn();
      if (!r.ok && r.message) alert(r.message);
      router.refresh();
    });

  const addCredit = (n: number) => run(() => addAiCredits(partnerId, n));

  return (
    <div className="text-xs">
      <button
        onClick={() => setOpen(!open)}
        className="whitespace-nowrap rounded-full bg-brandsoft px-2 py-0.5 font-bold text-brand ring-1 ring-brand/20"
      >
        일 {dailyLimit} · 충전 {credits} {open ? "▲" : "▼"}
      </button>

      {open && (
        <div className="mt-2 w-60 space-y-2 rounded-lg border border-line bg-[#fafafa] p-2 text-left">
          <div className="text-[11px] text-sub">
            오늘 <b className="text-ink">{usedToday}</b>장 사용 · 남은 소멸분{" "}
            <b className="text-ink">{Math.max(0, dailyLimit - usedToday)}</b>장
          </div>

          <div className="border-t border-line pt-2">
            <div className="mb-1 font-bold">일일 부여량 (매일 갱신·소멸)</div>
            <div className="flex gap-1">
              <input
                type="number"
                min={0}
                max={999}
                value={limitInput}
                onChange={(e) => setLimitInput(e.target.value)}
                className="w-16 rounded border border-line px-1.5 py-0.5 text-ink"
              />
              <button
                onClick={() => run(() => setAiDailyLimit(partnerId, Number(limitInput)))}
                disabled={pending}
                className="rounded-full bg-ink px-2 py-0.5 font-bold text-white"
              >
                저장
              </button>
            </div>
          </div>

          <div className="border-t border-line pt-2">
            <div className="mb-1 font-bold">누적 충전 (소멸 없음)</div>
            <div className="mb-1 flex gap-1">
              {[10, 50, 100].map((n) => (
                <button
                  key={n}
                  onClick={() => addCredit(n)}
                  disabled={pending}
                  className="rounded-full bg-brand px-2 py-0.5 font-bold text-white"
                >
                  +{n}
                </button>
              ))}
            </div>
            <div className="flex gap-1">
              <input
                type="number"
                value={creditInput}
                onChange={(e) => setCreditInput(e.target.value)}
                placeholder="직접 입력"
                className="w-20 rounded border border-line px-1.5 py-0.5 text-ink"
              />
              <button
                onClick={() => { addCredit(Number(creditInput)); setCreditInput(""); }}
                disabled={pending || creditInput === ""}
                className="rounded-full bg-brand px-2 py-0.5 font-bold text-white"
              >
                추가
              </button>
              <button
                onClick={() => { addCredit(-Number(creditInput)); setCreditInput(""); }}
                disabled={pending || creditInput === ""}
                className="rounded-full bg-line px-2 py-0.5 font-bold text-sub"
              >
                차감
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
