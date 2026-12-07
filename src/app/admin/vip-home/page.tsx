import { prisma } from "@/lib/db";
import VipSectionForm from "./VipSectionForm";
import VipSectionRow from "./VipSectionRow";
import VipHomeSettingForm from "./VipHomeSettingForm";

export const dynamic = "force-dynamic";

const KIND_LABEL: Record<string, string> = {
  deal: "핫딜",
  new: "신상품",
  brand: "브랜드별",
  category: "카테고리별",
};

export default async function AdminVipHome() {
  const [sections, setting, brandRows, catRows] = await Promise.all([
    prisma.vipHomeSection.findMany({ orderBy: [{ sort: "asc" }, { createdAt: "asc" }] }),
    prisma.vipHomeSetting.findUnique({ where: { id: "main" } }),
    prisma.product.groupBy({
      by: ["brand"],
      where: { active: true, brand: { not: null } },
      _count: { _all: true },
      orderBy: { _count: { brand: "desc" } },
      take: 120,
    }),
    prisma.product.groupBy({
      by: ["category"],
      where: { active: true, category: { not: null } },
      _count: { _all: true },
      orderBy: { _count: { category: "desc" } },
      take: 80,
    }),
  ]);

  const brands = brandRows
    .map((b) => ({ name: b.brand as string, count: b._count._all }))
    .filter((b) => b.name.trim());
  const categories = catRows
    .map((c) => ({ name: c.category as string, count: c._count._all }))
    .filter((c) => c.name.trim());

  return (
    <div>
      <h1 className="mb-2 text-2xl font-bold">비아엘리떼 회원 메인</h1>
      <p className="mb-5 text-sm text-sub">
        <b>viaelite.co.kr 에 로그인한 회원이 보는 메인</b>을 여기서 짭니다. 위에서 아래로 쌓이고,
        순서 숫자가 작을수록 위에 옵니다. 상품이 하나도 없는 칸은 메인에 나가지 않습니다.
        <br />
        돈버는명품샵 홈(‘홈 진열(섹션)’)과는 별개입니다 — 한쪽을 고쳐도 다른 쪽은 그대로입니다.
      </p>

      <div className="card mb-8 p-5">
        <h2 className="mb-3 text-sm font-bold">메인 배너</h2>
        <VipHomeSettingForm
          s={{
            bannerHeight: setting?.bannerHeight ?? 170,
            notice: setting?.notice ?? "",
            bannerOn: setting?.bannerOn ?? true,
            bannerEyebrow: setting?.bannerEyebrow ?? "",
            bannerTitle: setting?.bannerTitle ?? "",
            bannerText: setting?.bannerText ?? "",
            bannerImage: setting?.bannerImage ?? "",
            bannerLink: setting?.bannerLink ?? "",
          }}
        />
      </div>

      <div className="card mb-8 p-5">
        <h2 className="mb-3 text-sm font-bold">진열 추가</h2>
        <VipSectionForm brands={brands} categories={categories} />
      </div>

      <h2 className="mb-3 text-lg font-semibold">진열 ({sections.length})</h2>
      {sections.length === 0 ? (
        <div className="card p-6 text-sm text-sub">
          아직 없습니다. 위에서 추가하세요. 하나도 없으면 메인에는 배너만 나갑니다.
        </div>
      ) : (
        <div className="space-y-2">
          {sections.map((s) => (
            <VipSectionRow
              key={s.id}
              s={{
                id: s.id,
                kind: s.kind,
                kindLabel: KIND_LABEL[s.kind] ?? s.kind,
                title: s.title,
                subtitle: s.subtitle,
                value: s.value,
                size: s.size,
                minOff: s.minOff,
                sort: s.sort,
                active: s.active,
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
}
