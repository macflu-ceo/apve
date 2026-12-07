"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveVipHomeSetting } from "./actions";

export type BannerSetting = {
  bannerHeight: number;
  notice: string;
  bannerOn: boolean;
  bannerEyebrow: string;
  bannerTitle: string;
  bannerText: string;
  bannerImage: string;
  bannerLink: string;
};

/**
 * 메인 맨 위 배너 + 안내 한 줄.
 * 배너는 고도몰 슬라이드를 쓰지 않고 우리가 그린다 — 글자만 넣어도 선다.
 */
export default function VipHomeSettingForm({ s }: { s: BannerSetting }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const [on, setOn] = useState(s.bannerOn);
  const [v, setV] = useState({
    eyebrow: s.bannerEyebrow,
    title: s.bannerTitle,
    text: s.bannerText,
    image: s.bannerImage,
    height: s.bannerHeight,
  });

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
    <form onSubmit={onSubmit}>
      <label className="mb-4 flex items-center gap-2 text-sm font-bold">
        <input
          type="checkbox"
          name="bannerOn"
          checked={on}
          onChange={(e) => setOn(e.target.checked)}
          className="h-4 w-4"
        />
        배너 사용
      </label>

      <div className="flex flex-wrap items-end gap-3">
        <div className="w-[150px]">
          <label className="text-xs text-sub">머리말 (영문)</label>
          <input
            name="bannerEyebrow"
            className="field mt-1"
            placeholder="THIS WEEK"
            value={v.eyebrow}
            onChange={(e) => setV({ ...v, eyebrow: e.target.value })}
          />
        </div>
        <div className="min-w-[200px] flex-1">
          <label className="text-xs text-sub">제목</label>
          <input
            name="bannerTitle"
            className="field mt-1"
            placeholder="이탈리아 부티크 신상 142점"
            value={v.title}
            onChange={(e) => setV({ ...v, title: e.target.value })}
          />
        </div>
        <div className="min-w-[200px] flex-1">
          <label className="text-xs text-sub">아래 한 줄</label>
          <input
            name="bannerText"
            className="field mt-1"
            placeholder="회원에게 먼저 엽니다"
            value={v.text}
            onChange={(e) => setV({ ...v, text: e.target.value })}
          />
        </div>
        <div>
          <label className="text-xs text-sub">높이(px)</label>
          <input
            name="bannerHeight"
            type="number"
            min={0}
            max={600}
            className="field mt-1 w-24"
            value={v.height}
            onChange={(e) => setV({ ...v, height: Number(e.target.value) })}
          />
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-end gap-3">
        <div className="min-w-[240px] flex-1">
          <label className="text-xs text-sub">배경 이미지 URL (선택)</label>
          <input
            name="bannerImage"
            className="field mt-1"
            placeholder="https://… (비우면 단색 바탕)"
            value={v.image}
            onChange={(e) => setV({ ...v, image: e.target.value })}
          />
        </div>
        <div className="min-w-[240px] flex-1">
          <label className="text-xs text-sub">눌렀을 때 갈 곳 (선택)</label>
          <input name="bannerLink" defaultValue={s.bannerLink} className="field mt-1" placeholder="https://…" />
        </div>
      </div>

      <div className="mt-4 border-t border-line pt-4">
        <label className="text-xs text-sub">배너 아래 안내 한 줄 (선택)</label>
        <input name="notice" defaultValue={s.notice} className="field mt-1" placeholder="주문은 컨시어지가 확인 후 연락드립니다" />
      </div>

      {/* 미리보기 — 회원 메인에 그대로 나가는 모양 */}
      <div className="mt-5">
        <div className="mb-2 text-xs text-sub">미리보기</div>
        <div
          className="flex flex-col items-center justify-center overflow-hidden border border-line bg-[#f6f4f1] text-center"
          style={{
            height: Math.max(60, Math.min(400, v.height || 0)),
            opacity: on ? 1 : 0.35,
            backgroundImage: v.image ? `url(${v.image})` : undefined,
            backgroundSize: "cover",
            backgroundPosition: "center",
          }}
        >
          <div className={v.image ? "bg-black/35 px-6 py-5 text-white" : "px-6 py-5"}>
            {v.eyebrow && (
              <div className="text-[11px] font-bold tracking-[0.26em]">{v.eyebrow}</div>
            )}
            {v.title && <div className="mt-2 text-[17px] font-semibold">{v.title}</div>}
            {v.text && <div className="mt-1.5 text-[12px] opacity-70">{v.text}</div>}
            {!v.eyebrow && !v.title && !v.text && !v.image && (
              <div className="text-[12px] text-sub">내용이 없으면 배너가 서지 않습니다</div>
            )}
          </div>
        </div>
      </div>

      <div className="mt-4 flex items-center gap-3">
        <button className="btn-brand" disabled={pending}>
          {pending ? "저장 중…" : "저장"}
        </button>
        {msg && <span className="text-sm text-green-700">{msg}</span>}
      </div>
    </form>
  );
}
