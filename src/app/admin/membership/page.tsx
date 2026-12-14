import MembershipRows from "./MembershipRows";
import PendingRows, { type PendingRow } from "./PendingRows";
import { prisma } from "@/lib/db";
import MembershipSettingForm from "./MembershipSettingForm";
import { membershipSetting } from "@/lib/membership-setting";

export const dynamic = "force-dynamic";

const GODO_ADMIN = (process.env.GODO_ADMIN_URL || "https://gdadmin.viaelite.co.kr").replace(
  /\/+$/,
  "",
);

const day = (d: Date) =>
  `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;

export default async function AdminMembership() {
  const [setting, members] = await Promise.all([
    membershipSetting(),
    prisma.membership.findMany({ orderBy: { expiresAt: "asc" } }),
  ]);

  // 결제는 끝났는데 아직 고도몰 계정이 없는 분 — 주문완료 화면이 보내 준 결제완료 신호로 쌓인다
  const pending: PendingRow[] = members
    .filter((m) => m.issuedAt === null && m.status === "active")
    .sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime())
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

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold">멤버십 가입</h1>
        <p className="mt-1 text-sm text-gray-600">
          결제가 끝나면 여기에 쌓입니다. 고도몰 관리자에서 계정을 만들고 승인한 뒤 처리 표시를 해주세요.
        </p>
      </div>

      <MembershipSettingForm
        monthlyGoodsNo={setting.monthlyGoodsNo}
        yearlyGoodsNo={setting.yearlyGoodsNo}
        shopBase={setting.shopBase}
        cardFirst={setting.cardFirst}
      />

      <div className="rounded-lg border bg-white p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold">승인 대기 {pending.length}명</h2>
          <span className="text-xs text-gray-500">결제완료 신호가 오면 자동으로 올라옵니다</span>
        </div>
        <PendingRows rows={pending} godoAdminUrl={GODO_ADMIN} />

        <div className="mt-4 rounded border border-gray-200 bg-gray-50 p-3 text-xs leading-relaxed text-gray-600">
          <p className="font-semibold text-gray-700">하는 순서</p>
          <ol className="mt-1 list-decimal space-y-0.5 pl-4">
            <li>
              <b>비밀번호 보기</b>를 눌러 고객이 결제 화면에서 정한 비밀번호를 확인합니다.
            </li>
            <li>
              <b>고도몰에서 계정 만들기</b>로 들어가 그 아이디·비밀번호로 회원을 등록하고,
              회원그룹을 VIP 로 지정한 뒤 <b>가입 승인</b>까지 합니다.
            </li>
            <li>
              돌아와서 <b>계정 만들었음</b>을 누릅니다. 대기 목록에서 내려가고 맡아 두던 비밀번호를 지웁니다.
            </li>
          </ol>
          <p className="mt-2">
            가입 안내 문자는 <b>고도몰이 직접 보냅니다</b> — 관리자 CRM &gt; 메시지 발송 &gt; 자동 알림 발송의
            &lsquo;가입승인&rsquo; 을 켜 두면 승인 처리할 때 나갑니다. 비밀번호는 고객이 직접 정한 것이라
            문자에 실을 필요가 없습니다.
          </p>
        </div>
      </div>

      <div className="rounded-lg border bg-white p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold">멤버십 명단</h2>
          <span className="text-xs text-gray-500">
            만료 7일·3일 전·당일에 결제 링크가 자동으로 나갑니다
          </span>
        </div>
        <MembershipRows rows={members} />
      </div>

      <div className="rounded-lg border bg-white p-5">
        <h2 className="text-base font-semibold">발급한 계정 확인</h2>
        <p className="mt-2 text-sm leading-relaxed text-gray-600">
          발급한 아이디·비밀번호가 맞는지는 쇼핑몰 로그인 화면에서 직접 확인해 주세요.
          어드민에서 회원 비밀번호를 검사하던 기능은 2026-12-10 보안 조치로 껐습니다.
        </p>
      </div>
    </div>
  );
}
