"use client";

// 취향 등록 바텀시트 — 카테고리별 사이즈 동적 입력 + 고도몰 브랜드 검색
import { useEffect, useState, useTransition } from "react";
import { brandLabel, brandMatches } from "@/lib/brand-ko";
import { submitRecommendLead } from "./actions";

// brandLabel() 이 내놓는 표기와 정확히 같아야 목록 맨 앞으로 끌어올려진다.
const FAMOUS_BRANDS = ["구찌", "디올", "프라다", "미우미우", "보테가베네타", "발렌시아가", "셀린느", "로에베"];
const CATEGORIES = ["가방", "지갑·소품", "신발", "아우터", "상의", "바지·스커트", "시계·주얼리"];
// 카테고리 → 사이즈 필드 키 (아우터·상의는 같은 사이즈 체계라 통합)
const SIZE_KEY: Record<string, string> = { 신발: "신발", 아우터: "의류", 상의: "의류", "바지·스커트": "하의" };
const SHOE_NOTE =
  "신발은 브랜드·라스트마다 핏이 달라, 내 사이즈의 재고를 만나는 일이 가장 어렵습니다. 등록해두시면 사이즈가 확인된 상품만 정성껏 골라 추천드립니다.";
function sizeField(key: string, gender: string): { label: string; options: string[]; note: string } {
  const female = gender !== "남성"; // 미선택 시 여성 기준 + 남성 선택 시 전환
  if (key === "신발")
    return {
      label: "신발 사이즈 (mm)",
      options: female
        ? ["220", "225", "230", "235", "240", "245", "250", "255"]
        : ["250", "255", "260", "265", "270", "275", "280", "285", "290"],
      note: SHOE_NOTE,
    };
  if (key === "의류")
    return {
      label: "상의·아우터 사이즈",
      options: female
        ? ["44(XS)", "55(S)", "66(M)", "77(L)", "88(XL)"]
        : ["90(S)", "95(M)", "100(L)", "105(XL)", "110(2XL)"],
      note: "",
    };
  return {
    label: "하의 사이즈",
    options: female
      ? ["24", "25", "26", "27", "28", "29", "30"]
      : ["28", "29", "30", "31", "32", "33", "34", "36"],
    note: "",
  };
}
const CLOTHING_NOTE =
  "이탈리아·프랑스 등 해외 사이즈 표기는 저희가 국내 기준으로 변환해 확인합니다. 익숙한 한국 사이즈로만 선택해 주세요 — 맞음새 검수까지 마친 상품으로 추천드립니다.";
const AGES = ["20대", "30대", "40대", "50대+"];
const GENDERS = ["여성", "남성"];
const BUDGETS = ["100만원 이하", "100~300만원", "300~500만원", "500만원 이상"];

export default function RecommendSheet({
  slug,
  conciergeName,
  inviteCode,
}: {
  slug: string;
  conciergeName: string;
  /** 컨시어지 코드 — 있으면 VIP몰 가입 신청 줄이 함께 뜬다 */
  inviteCode?: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(false);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [brands, setBrands] = useState<string[]>([]);
  const [cats, setCats] = useState<string[]>([]);
  const [sizeMap, setSizeMap] = useState<Record<string, string[]>>({});
  const [ageRange, setAgeRange] = useState("");
  const [gender, setGender] = useState("");
  const [budget, setBudget] = useState("");
  const [memo, setMemo] = useState("");

  // 관심 브랜드 — 취급하는 브랜드를 전부 펼쳐 보여준다.
  // 예전엔 유명 8개만 칩으로 두고 나머지는 검색을 열어야 나왔는데,
  // 어떤 브랜드를 취급하는지 모르는 사람은 검색어부터 떠올릴 수 없다.
  const [brandQuery, setBrandQuery] = useState("");
  const [allBrands, setAllBrands] = useState<string[] | null>(null);

  useEffect(() => {
    if (open && allBrands === null) {
      fetch("/api/m/brands")
        .then((r) => r.json())
        .then((d) => setAllBrands(Array.isArray(d.brands) ? d.brands : []))
        .catch(() => setAllBrands([]));
    }
  }, [open, allBrands]);

  const toggle = (list: string[], set: (v: string[]) => void, v: string) =>
    set(list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  // 유명 브랜드를 앞에, 나머지는 가나다순. 한글 표기가 있으면 한글로 보여준다.
  const brandList = (() => {
    const labels = new Map<string, string>(); // 표시명 → 원문(중복 제거용)
    for (const b of allBrands ?? []) {
      const l = brandLabel(b);
      if (!labels.has(l)) labels.set(l, b);
    }
    const all = [...labels.keys()];
    const famous = FAMOUS_BRANDS.filter((f) => all.includes(f));
    const rest = all.filter((b) => !famous.includes(b)).sort((a, b) => a.localeCompare(b, "ko"));
    return [...famous, ...rest];
  })();

  // 검색어는 한글·영문 아무거나 — "구찌" 로도 Gucci 가 걸린다.
  const brandShown = brandQuery.trim()
    ? brandList.filter((b) => brandMatches(b, brandQuery) || (allBrands ?? []).some((o) => brandLabel(o) === b && brandMatches(o, brandQuery)))
    : brandList;

  const sizeKeys = Array.from(new Set(cats.map((c) => SIZE_KEY[c]).filter((k): k is string => !!k)));

  const submit = () =>
    start(async () => {
      const sizes = sizeKeys
        .map((k) => (sizeMap[k]?.length ? `${sizeField(k, gender).label} ${sizeMap[k].join("/")}` : null))
        .filter(Boolean)
        .join(" · ");
      const r = await submitRecommendLead({
        slug, name, phone, brands, categories: cats, ageRange, gender, budget, sizes, memo,
      });
      if (r.ok) setDone(true);
      else setMsg(r.message);
    });

  const chip = (on: boolean) =>
    `rounded-full border px-3 py-1.5 text-[12.5px] font-semibold transition ${
      on ? "border-[#4A60FF] bg-[#4A60FF] text-white" : "border-gray-200 bg-white text-gray-600"
    }`;

  return (
    <>
      {/* 하단 고정 CTA */}
      <div className="fixed inset-x-0 bottom-0 z-40 mx-auto max-w-[430px] bg-gradient-to-t from-white via-white/95 to-transparent px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-6">
        {inviteCode && (
          <a
            href={`https://viaelite.co.kr/member/join.php?code=${inviteCode}`}
            target="_blank"
            rel="noopener"
            className="mb-2 flex items-center justify-between rounded-2xl border border-[#4A60FF]/30 bg-white px-4 py-3 text-[13px] font-bold text-[#4A60FF] shadow-[0_4px_14px_rgba(20,30,80,.08)] active:scale-[0.99]"
          >
            <span>비아엘리떼 VIP몰 회원가입</span>
            <span aria-hidden>→</span>
          </a>
        )}
        <button
          onClick={() => setOpen(true)}
          className="w-full rounded-2xl bg-[#4A60FF] py-4 text-[16px] font-extrabold text-white shadow-[0_10px_28px_rgba(74,96,255,.4)] active:scale-[0.98]"
        >
          💎 내 취향 등록하기
        </button>
      </div>

      {open && (
        <div className="fixed inset-0 z-50 mx-auto flex max-w-[430px] items-end bg-black/45" onClick={() => !pending && setOpen(false)}>
          <div
            className="max-h-[90dvh] w-full overflow-y-auto rounded-t-3xl bg-white px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-gray-200" />
            {done ? (
              <div className="py-10 text-center">
                <div className="text-5xl">💌</div>
                <div className="mt-4 text-lg font-extrabold">등록 완료!</div>
                <p className="mt-2 text-sm text-gray-500">
                  {conciergeName} 님이 취향에 맞는 명품이 들어오면<br />바로 추천해드릴게요.
                </p>
                <button onClick={() => setOpen(false)} className="mt-6 w-full rounded-2xl bg-[#4A60FF] py-3.5 font-bold text-white">
                  확인
                </button>
              </div>
            ) : (
              <>
                <div className="text-lg font-extrabold">내 취향 등록하기</div>
                <p className="mt-1 text-[13px] text-gray-500">
                  한 번 등록해두시면, 이탈리아 부티크에 취향에 맞는 상품이 입고될 때마다 {conciergeName} 님이 가장 먼저 알려드립니다.
                </p>

                <div className="mt-4 space-y-4">
                  <div className="flex gap-2">
                    <input value={name} onChange={(e) => setName(e.target.value)} placeholder="이름 *"
                      className="w-1/3 rounded-xl border border-gray-200 px-3.5 py-3 text-sm outline-none focus:border-[#4A60FF]" />
                    <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="연락처 (010-0000-0000) *" inputMode="tel"
                      className="flex-1 rounded-xl border border-gray-200 px-3.5 py-3 text-sm outline-none focus:border-[#4A60FF]" />
                  </div>

                  {/* 관심 브랜드 — 전체 노출 + 한글/영문 검색 */}
                  <div>
                    <div className="mb-2 flex items-baseline justify-between">
                      <div className="text-[13px] font-bold text-gray-700">관심 브랜드 <span className="font-normal text-gray-400">(복수 선택)</span></div>
                      {brands.length > 0 && <div className="text-[12px] font-bold text-[#4A60FF]">{brands.length}개 선택</div>}
                    </div>
                    <input
                      value={brandQuery}
                      onChange={(e) => setBrandQuery(e.target.value)}
                      placeholder="브랜드 검색 (구찌, gucci …)"
                      className="mb-2 w-full rounded-xl border border-gray-200 px-3.5 py-2.5 text-sm outline-none focus:border-[#4A60FF]"
                    />
                    <div className="max-h-64 overflow-y-auto rounded-xl border border-gray-200 p-2.5">
                      <div className="flex flex-wrap gap-1.5">
                        {allBrands === null && <span className="text-[12px] text-gray-400">브랜드 불러오는 중…</span>}
                        {allBrands !== null && brandShown.length === 0 && <span className="text-[12px] text-gray-400">검색 결과가 없어요</span>}
                        {brandShown.map((b) => (
                          <button key={b} onClick={() => toggle(brands, setBrands, b)} className={chip(brands.includes(b))}>{b}</button>
                        ))}
                      </div>
                    </div>
                    {/* 목록에 없는 브랜드(직접 적어 넣은 것)도 선택 상태로 남는다 */}
                    {brands.filter((b) => !brandList.includes(b)).length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {brands.filter((b) => !brandList.includes(b)).map((b) => (
                          <button key={b} onClick={() => toggle(brands, setBrands, b)} className={chip(true)}>{b} ✕</button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div>
                    <div className="mb-2 text-[13px] font-bold text-gray-700">성별</div>
                    <div className="flex flex-wrap gap-1.5">
                      {GENDERS.map((g) => (
                        <button key={g} onClick={() => { setGender(g); setSizeMap({}); }} className={chip(gender === g)}>{g}</button>
                      ))}
                    </div>
                  </div>

                  {/* 관심 카테고리 */}
                  <div>
                    <div className="mb-2 text-[13px] font-bold text-gray-700">관심 카테고리 <span className="font-normal text-gray-400">(복수 선택)</span></div>
                    <div className="flex flex-wrap gap-1.5">
                      {CATEGORIES.map((c) => (
                        <button key={c} onClick={() => toggle(cats, setCats, c)} className={chip(cats.includes(c))}>{c}</button>
                      ))}
                    </div>
                  </div>

                  {/* 선택한 카테고리별 사이즈 (성별·한국 기준 객관식, 복수 선택) */}
                  {sizeKeys.length > 0 && (
                    <div className="space-y-3 rounded-xl bg-[#F4F6FF] p-3.5">
                      <div className="text-[13px] font-bold text-gray-700">
                        내 사이즈 <span className="font-normal text-gray-400">— {gender || "여성"} 기준 · 복수 선택 가능</span>
                      </div>
                      {sizeKeys.map((k) => {
                        const field = sizeField(k, gender);
                        const selected = sizeMap[k] ?? [];
                        const toggleSize = (v: string) =>
                          setSizeMap({ ...sizeMap, [k]: selected.includes(v) ? selected.filter((x) => x !== v) : [...selected, v] });
                        return (
                          <div key={k}>
                            <div className="mb-1.5 text-[12.5px] font-semibold text-gray-600">{field.label}</div>
                            <div className="flex flex-wrap gap-1.5">
                              {field.options.map((o) => (
                                <button
                                  key={o}
                                  onClick={() => toggleSize(o)}
                                  className={`rounded-lg px-2.5 py-1.5 text-[12px] font-semibold transition ${
                                    selected.includes(o) ? "bg-[#4A60FF] text-white" : "bg-white text-gray-600 ring-1 ring-gray-200"
                                  }`}
                                >
                                  {o}
                                </button>
                              ))}
                            </div>
                            {field.note && <p className="mt-1.5 text-[11px] leading-relaxed text-gray-500">{field.note}</p>}
                          </div>
                        );
                      })}
                      {sizeKeys.some((k) => k !== "신발") && (
                        <p className="border-t border-[#E3E8FF] pt-2.5 text-[11px] leading-relaxed text-gray-500">{CLOTHING_NOTE}</p>
                      )}
                    </div>
                  )}

                  <div>
                    <div className="mb-2 text-[13px] font-bold text-gray-700">나이대</div>
                    <div className="flex flex-wrap gap-1.5">
                      {AGES.map((a) => (
                        <button key={a} onClick={() => setAgeRange(a)} className={chip(ageRange === a)}>{a}</button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="mb-2 text-[13px] font-bold text-gray-700">구매 예산</div>
                    <div className="flex flex-wrap gap-1.5">
                      {BUDGETS.map((b) => (
                        <button key={b} onClick={() => setBudget(b)} className={chip(budget === b)}>{b}</button>
                      ))}
                    </div>
                  </div>

                  <textarea value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="찾는 상품이나 요청사항이 있다면 적어주세요 (선택)" rows={2}
                    className="w-full resize-none rounded-xl border border-gray-200 px-3.5 py-3 text-sm outline-none focus:border-[#4A60FF]" />

                  {msg && <div className="text-center text-[13px] font-semibold text-red-500">{msg}</div>}

                  <button onClick={submit} disabled={pending}
                    className="w-full rounded-2xl bg-[#4A60FF] py-4 text-[15px] font-extrabold text-white shadow-[0_8px_20px_rgba(74,96,255,.35)] disabled:opacity-60">
                    {pending ? "등록 중…" : "취향 등록하기"}
                  </button>
                  <p className="pb-1 text-center text-[11px] leading-relaxed text-gray-400">
                    남겨주신 정보는 맞춤 추천 목적으로만 사용됩니다.
                  </p>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
