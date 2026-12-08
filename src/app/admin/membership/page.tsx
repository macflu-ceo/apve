import PwProbeForm from "./PwProbeForm";
import MembershipSettingForm from "./MembershipSettingForm";
import { membershipSetting } from "@/lib/membership-setting";
import {
  membershipOrders,
  parseOptionInfo,
  ORDER_STATUS,
  SETTLE_KIND,
} from "@/lib/godomall/membership";

export const dynamic = "force-dynamic";

const won = (n: number) => n.toLocaleString("ko-KR") + "원";

/** 돈이 실제로 들어온 상태 — 승인 대상이다 */
const PAID = new Set(["p1", "p2", "g1", "d1", "d2", "s1"]);

export default async function AdminMembership({
  searchParams,
}: {
  searchParams: { goodsNo?: string };
}) {
  const setting = await membershipSetting();
  // 상품번호를 설정해 뒀으면 주소에 안 적어도 그걸로 본다
  const goodsNo =
    (searchParams.goodsNo ?? "").replace(/[^0-9]/g, "") ||
    setting.monthlyGoodsNo ||
    setting.yearlyGoodsNo ||
    "";
  const res = goodsNo ? await membershipOrders(goodsNo) : null;
  const list = res?.list ?? [];
  const paid = list.filter((o) => PAID.has(o.status));
  const unpaid = list.filter((o) => !PAID.has(o.status));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold">멤버십 가입</h1>
        <p className="mt-1 text-sm text-gray-600">
          비아엘리떼 VIP 멤버십 상품을 결제한 분을 여기서 확인하고 승인합니다.
        </p>
      </div>

      <MembershipSettingForm
        monthlyGoodsNo={setting.monthlyGoodsNo}
        yearlyGoodsNo={setting.yearlyGoodsNo}
        shopBase={setting.shopBase}
        cardFirst={setting.cardFirst}
      />

      {!goodsNo && (
        <div className="rounded border border-dashed bg-white p-5 text-sm text-gray-600">
          위에 상품번호를 넣으면 결제한 분이 여기에 나옵니다.
        </div>
      )}

      {res && !res.ok && (
        <div className="rounded border border-red-300 bg-red-50 p-3 text-sm">
          불러오지 못했습니다 — {res.message}
        </div>
      )}

      {res?.ok && (
        <div className="rounded-lg border bg-white p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-base font-semibold">결제완료 {paid.length}명</h2>
            <span className="text-xs text-gray-500">
              상품 {goodsNo} · 최근 90일 · 입금 전 {unpaid.length}건
            </span>
          </div>
          <form method="get" className="mt-2 flex items-end gap-2">
            <input
              name="goodsNo"
              defaultValue={goodsNo}
              className="w-44 rounded border px-2 py-1 text-xs"
            />
            <button className="rounded border px-3 py-1 text-xs">다른 상품 보기</button>
          </form>

          {paid.length === 0 && unpaid.length === 0 && (
            <p className="mt-3 text-sm text-gray-500">아직 주문이 없습니다.</p>
          )}

          {[
            { rows: paid, title: "", tone: "" },
            { rows: unpaid, title: "입금 전 · 취소", tone: "text-gray-400" },
          ]
            .filter((g) => g.rows.length > 0)
            .map((g) => (
              <div key={g.title || "paid"} className="mt-4">
                {g.title && (
                  <div className="mb-2 text-xs font-semibold text-gray-500">{g.title}</div>
                )}
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[820px] text-sm">
                    <thead>
                      <tr className="border-b text-left text-xs text-gray-500">
                        <th className="py-2 pr-3">주문</th>
                        <th className="py-2 pr-3">이름</th>
                        <th className="py-2 pr-3">연락처</th>
                        <th className="py-2 pr-3">금액</th>
                        <th className="py-2 pr-3">결제</th>
                        <th className="py-2 pr-3">상태</th>
                        <th className="py-2">입력하신 내용</th>
                      </tr>
                    </thead>
                    <tbody className={g.tone}>
                      {g.rows.map((o) => {
                        const fields = parseOptionInfo(o.optionInfo);
                        return (
                          <tr key={o.orderNo} className="border-b align-top">
                            <td className="py-2 pr-3 font-mono text-xs">{o.orderNo}</td>
                            <td className="py-2 pr-3">{o.name || "—"}</td>
                            <td className="py-2 pr-3">{o.phone || "—"}</td>
                            <td className="py-2 pr-3">{won(o.amount)}</td>
                            <td className="py-2 pr-3">
                              {SETTLE_KIND[o.payMethod] ?? o.payMethod}
                            </td>
                            <td className="py-2 pr-3">{ORDER_STATUS[o.status] ?? o.status}</td>
                            <td className="py-2">
                              {fields.length === 0 ? (
                                <span className="text-gray-400">—</span>
                              ) : (
                                <ul className="space-y-0.5">
                                  {fields.map((f, i) => (
                                    <li key={i} className="text-xs">
                                      {f.label && (
                                        <span className="text-gray-500">{f.label} </span>
                                      )}
                                      <b>{f.value}</b>
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}

          <p className="mt-4 text-xs text-gray-500">
            승인 버튼은 주문이 한 건 들어와 &lsquo;입력하신 내용&rsquo;의 실제 생김새를 확인한 뒤에 붙입니다.
            추측으로 만들면 아이디를 잘못 읽습니다.
          </p>
        </div>
      )}

      <PwProbeForm />
    </div>
  );
}
