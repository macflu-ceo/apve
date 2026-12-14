import { prisma } from "@/lib/db";
import { membershipSetting } from "@/lib/membership-setting";

/** 만료 전에 알리는 시점 — 일주일 전, 사흘 전, 당일 */
export const NOTIFY_DAYS = [7, 3, 0] as const;
export type NotifyDay = (typeof NOTIFY_DAYS)[number];

const FIELD: Record<NotifyDay, "notified7" | "notified3" | "notified0"> = {
  7: "notified7",
  3: "notified3",
  0: "notified0",
};

const DAY = 86400_000;

/** 그 날의 0시부터 24시까지 */
function dayRange(daysFromNow: number) {
  const base = new Date(Date.now() + daysFromNow * DAY);
  const from = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  return { from, to: new Date(from.getTime() + DAY) };
}

export function addPeriod(from: Date, plan: string): Date {
  const d = new Date(from);
  if (plan === "yearly") d.setFullYear(d.getFullYear() + 1);
  else d.setMonth(d.getMonth() + 1);
  return d;
}

/** 결제 링크 — 월·연에 따라 다른 상품으로 보낸다 */
export async function renewLink(plan: string): Promise<string | null> {
  const s = await membershipSetting();
  const goodsNo = plan === "yearly" ? s.yearlyGoodsNo : s.monthlyGoodsNo;
  if (!goodsNo) return null;
  return `${s.shopBase.replace(/\/+$/, "")}/goods/goods_view.php?goodsNo=${goodsNo}`;
}

/** 오늘 안내해야 할 사람 — 이미 보낸 건 빼고 */
export async function dueForNotice(day: NotifyDay) {
  const { from, to } = dayRange(day);
  return prisma.membership.findMany({
    where: {
      status: "active",
      expiresAt: { gte: from, lt: to },
      [FIELD[day]]: null,
    },
    orderBy: { expiresAt: "asc" },
  });
}

export async function markNotified(id: string, day: NotifyDay) {
  await prisma.membership.update({
    where: { id },
    data: { [FIELD[day]]: new Date() },
  });
}

export function noticeText(name: string, day: NotifyDay, expiresAt: Date, link: string | null) {
  const d = `${expiresAt.getMonth() + 1}월 ${expiresAt.getDate()}일`;
  const when =
    day === 0 ? `오늘(${d})` : day === 3 ? `사흘 뒤(${d})` : `다음 주(${d})`;
  const head =
    "[비아엘리떼] VIP 멤버십 종료 안내\n\n" +
    (day === 0
      ? `${name}님, 이용 중인 VIP 멤버십이 오늘(${d}) 종료됩니다.`
      : `${name}님, 이용 중인 VIP 멤버십이 ${when} 종료됩니다.`);
  return (
    head +
    "\n\n이어서 이용하시려면 아래에서 결제해 주세요. 결제가 확인되면 이용 기간이 연장됩니다." +
    (link ? `\n${link}` : "")
  );
}

/** 지난 것들을 정리한다 — 만료일이 지났는데 active 로 남아 있으면 끊는다 */
export async function expireOverdue() {
  const r = await prisma.membership.updateMany({
    where: { status: "active", expiresAt: { lt: new Date() } },
    data: { status: "expired" },
  });
  return r.count;
}
