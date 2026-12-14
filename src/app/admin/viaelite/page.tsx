// 비아엘리떼 어드민 — 회원과 메인 배치를 한 화면에서 본다.
// 예전에는 '멤버십 가입'(/admin/membership)과 '회원 메인'(/admin/vip-home)으로 갈라져 있었다.
import { prisma } from "@/lib/db";
import { membershipSetting } from "@/lib/membership-setting";

import PendingRows, { type PendingRow } from "../membership/PendingRows";
import MembershipRows from "../membership/MembershipRows";
import MembershipSettingForm from "../membership/MembershipSettingForm";

import VipSectionForm from "../vip-home/VipSectionForm";
import VipSectionRow from "../vip-home/VipSectionRow";
import VipHomeSettingForm from "../vip-home/VipHomeSettingForm";

export const dynamic = "force-dynamic";

const GODO_ADMIN = (process.env.GODO_ADMIN_URL || "https://gdadmin.viaelite.co.kr").replace(/\/+$/, "");

const KIND_LABEL: Record<string, string> = {
  deal: "핫딜",
  new: "신상품",
  brand: "브랜드별",
  category: "카테고리별",
  brandwall: "브랜드 모아보기",
  catwall: "카테고리별 보기",
};

const won = (n: number) => n.toLocaleString("ko-KR") + "원";
const day = (d: Date) =>
  `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;

export default async function AdminViaelite() {
  const [members, setting, vipSetting, sections, brandRows, catRows] = await Promise.all([
    prisma.membership.findMany({ orderBy: { createdAt: "desc" } }),
    membershipSetting(),
    prisma.vipHomeSetting.findUnique({ where: { id: "main" } }),
    prisma.vipHomeSection.findMany({ orderBy: [{ sort: "asc" }, { createdAt: "asc" }] }),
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

  const pending: PendingRow[] = members
    .filter((m) => m.issuedAt === null && m.status === "active")
    .map((m) => ({
      id: m.id,
      name: m.name,
      phone: m.phone,
      memId: m.memId,
      plan: m.plan,
      amount: m.amount,
      orderNo: m.orderNo,
      startedAt: day(m.startedAt),
      memo: m.memo,
    }));

  const live = members.filter((m) => m.status === "active" && m.expiresAt > new Date());
  const revenue = members.reduce((s, m) => s + (m.amount || 0), 0);

  const brands = brandRows
    .map((b) => ({ name: b.brand as string, count: b._count._all }))
    .filter((b) => b.name.trim());
  const categories = catRows
    .map((c) => ({ name: c.category as string, count: c._count._all }))
    .filter((c) => c.name.trim());

  return (
    <div>
      <h1 className="mb-2 text-2xl font-bold">비아엘리떼</h1>
      <p className="mb-5 text-sm text-sub">
        회원과 <b>viaelite.co.kr 에 로그인한 회원이 보는 메인</b>을 여기서 봅니다.
        돈버는명품샵 홈(‘홈 진열(섹션)’)과는 별개입니다 — 한쪽을 고쳐도 다른 쪽은 그대로입니다.
      </p>

      {/* 한눈에 */}
      <div className="mb-8 grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          { label: "전체 가입자", value: `${members.length}명` },
          { label: "이용 중", value: `${live.length}명` },
          { label: "승인 대기", value: `${pending.length}명` },
          { label: "누적 결제액", value: won(revenue) },
        ].map((k) => (
          <div key={k.label} className="card p-4">
            <div className="text-xs text-sub">{k.label}</div>
            <div className="mt-1 text-xl font-bold">{k.value}</div>
          </div>
        ))}
      </div>

      {/* 1. 승인 대기 */}
      <div className="card mb-8 p-5">
        <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-sm font-bold">승인 대기 {pending.length}명</h2>
          <a
            href={`${GODO_ADMIN}/member/member_list.php`}
            target="_blank"
            rel="noreferrer"
            className="text-xs text-sub underline"
          >
            고도몰 회원관리 열기 ↗
          </a>
        </div>
        <p className="mb-3 text-xs text-sub">
          멤버십 결제가 끝나면 자동으로 올라옵니다. 비밀번호를 확인해 고도몰에서 계정을 만들고
          회원그룹을 VIP 로 지정한 뒤, 돌아와서 처리 표시를 해주세요.
          가입 안내 문자는 고도몰이 승인 처리 때 직접 보냅니다.
        </p>
        <PendingRows rows={pending} godoAdminUrl={GODO_ADMIN} />
      </div>

      {/* 2. 회원 명단 */}
      <div className="card mb-8 p-5">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-sm font-bold">회원 {members.length}명</h2>
          <span className="text-xs text-sub">만료 7일·3일 전·당일에 결제 링크가 자동으로 나갑니다</span>
        </div>
        <MembershipRows rows={members} />
      </div>

      {/* 3. 멤버십 상품 설정 */}
      <div className="card mb-8 p-5">
        <h2 className="mb-3 text-sm font-bold">멤버십 상품 설정</h2>
        <MembershipSettingForm
          monthlyGoodsNo={setting.monthlyGoodsNo}
          yearlyGoodsNo={setting.yearlyGoodsNo}
          shopBase={setting.shopBase}
          cardFirst={setting.cardFirst}
        />
      </div>

      {/* 4. 메인 배너 */}
      <div className="card mb-8 p-5">
        <h2 className="mb-3 text-sm font-bold">메인 배너</h2>
        <VipHomeSettingForm
          s={{
            bannerHeight: vipSetting?.bannerHeight ?? 170,
            notice: vipSetting?.notice ?? "",
            bannerOn: vipSetting?.bannerOn ?? true,
            bannerEyebrow: vipSetting?.bannerEyebrow ?? "",
            bannerTitle: vipSetting?.bannerTitle ?? "",
            bannerText: vipSetting?.bannerText ?? "",
            bannerImage: vipSetting?.bannerImage ?? "",
            bannerLink: vipSetting?.bannerLink ?? "",
          }}
        />
      </div>

      {/* 5. 메인 상품 배치 */}
      <div className="card mb-8 p-5">
        <h2 className="mb-1 text-sm font-bold">메인 상품 배치 — 진열 추가</h2>
        <p className="mb-3 text-xs text-sub">
          위에서 아래로 쌓이고, 순서 숫자가 작을수록 위에 옵니다. 상품이 하나도 없는 칸은 메인에 나가지 않습니다.
        </p>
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
