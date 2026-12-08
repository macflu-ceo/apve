// 멤버십 가입 — 고도몰 커스텀 API: api.viaelite.co.kr/concierge/membership
//
// 왜 판매내역(sales) 과 따로인가 —
//   sales 는 mc_sales_agent_statistics 를 조인해서 '영업사원 코드가 붙은 주문'만 본다.
//   멤버십 가입 주문에는 코드가 없어 거기서는 영영 안 잡힌다. 그래서 주문을 직접 본다.
const API_BASE = process.env.GODO_SALES_API_URL || "https://api.viaelite.co.kr/concierge/sales";
const API_KEY = process.env.GODO_SALES_API_KEY || "";

function url(): string {
  return API_BASE.replace(/\/sales$/, "/membership");
}

/** 고도몰 주문상태 코드 — 돈이 실제로 들어온 건 p1 부터다 */
export const ORDER_STATUS: Record<string, string> = {
  o1: "입금 전",
  p1: "결제완료",
  p2: "결제완료",
  g1: "상품준비",
  d1: "배송중",
  d2: "배송중",
  s1: "배송완료",
  c1: "취소요청",
  c2: "취소처리",
  c3: "취소완료",
  r1: "반품",
  f1: "환불",
  b1: "교환",
};

/** 고도몰 결제수단 코드 */
export const SETTLE_KIND: Record<string, string> = {
  pc: "신용카드",
  gb: "무통장입금",
  pv: "가상계좌",
  ma: "모바일결제",
  cl: "실시간계좌이체",
  ct: "간편결제",
};

export type MembershipOrder = {
  orderNo: string;
  memNo: number;
  name: string;
  email: string;
  phone: string;
  amount: number;
  payMethod: string;
  pgName: string;
  orderedAt: string;
  paidAt: string | null;
  status: string;
  goodsNm: string;
  /** 추가입력 옵션 — 이름·성별·연령·취향·아이디를 여기서 받는다 */
  optionInfo: string | null;
  addField: string | null;
};

async function call<T>(params: Record<string, string>): Promise<{ ok: boolean; data?: T; message?: string }> {
  if (!API_KEY) return { ok: false, message: "GODO_SALES_API_KEY 가 설정되지 않았습니다." };
  try {
    const u = new URL(url());
    for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
    const res = await fetch(u.toString(), { headers: { "X-API-KEY": API_KEY }, cache: "no-store" });
    const d = (await res.json().catch(() => null)) as (T & { ok?: boolean; error?: string }) | null;
    if (!d) return { ok: false, message: `비아엘리떼 응답을 읽지 못했습니다 (HTTP ${res.status})` };
    if (d.error) return { ok: false, message: d.error };
    return { ok: true, data: d };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "membership api error" };
  }
}

/** 멤버십 상품을 산 사람들 */
export async function membershipOrders(goodsNo: string, days = 90) {
  const to = new Date();
  const from = new Date(to.getTime() - days * 86400_000);
  const fmt = (d: Date) => d.toISOString().slice(0, 10);
  const r = await call<{ list: MembershipOrder[] }>({
    action: "orders",
    goodsNo,
    from: fmt(from),
    to: fmt(to),
  });
  return { ok: r.ok, list: r.data?.list ?? [], message: r.message };
}

/** 고도몰이 비밀번호를 어떤 방식으로 저장하는지 — 한 번만 확인하면 끝난다.
 *  평문은 여기서만 쓰고 저장하지 않는다. 저장된 해시는 고도몰이 돌려주지 않는다. */
export async function checkPasswordAlgo(memId: string, pw: string) {
  const r = await call<{ algo: string | null; storedLen: number; storedHex: boolean; tried: string[] }>({
    action: "pwcheck",
    memId,
    pw,
  });
  return {
    ok: r.ok,
    algo: r.data?.algo ?? null,
    storedLen: r.data?.storedLen ?? 0,
    storedHex: r.data?.storedHex ?? false,
    tried: r.data?.tried ?? [],
    message: r.message,
  };
}

/** 승인한 회원을 VIP 등급으로 올린다 */
export async function setMemberGrade(memId: string, groupSno: number) {
  const r = await call<{ memNo: number | null; groupNm: string }>({
    action: "grade",
    memId,
    groupSno: String(groupSno),
  });
  return { ok: r.ok, memNo: r.data?.memNo ?? null, groupNm: r.data?.groupNm ?? "", message: r.message };
}

/** 추가입력 옵션 문자열을 항목별로 쪼갠다.
 *  고도몰은 "이름:홍길동|성별:남" 또는 "이름 : 홍길동 / 성별 : 남" 꼴로 붙여 보낸다.
 *  구분자가 몰 설정마다 달라, 알려진 것들을 모두 끊어본다. */
export function parseOptionInfo(raw: string | null): { label: string; value: string }[] {
  if (!raw) return [];
  return raw
    .split(/\s*(?:\||<br\s*\/?>|\n|\/{1,2})\s*/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => {
      const i = p.indexOf(":");
      if (i < 0) return { label: "", value: p };
      return { label: p.slice(0, i).trim(), value: p.slice(i + 1).trim() };
    })
    .filter((p) => p.label || p.value);
}
