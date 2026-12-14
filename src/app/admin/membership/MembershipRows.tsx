import { extendMembership, sendRenewNow, stopMembership } from "./actions";

const DAY = 86400_000;
const won = (n: number) => n.toLocaleString("ko-KR") + "원";
const ymd = (d: Date) =>
  `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;

type Row = {
  id: string;
  name: string;
  phone: string;
  memId: string | null;
  plan: string;
  amount: number;
  expiresAt: Date;
  status: string;
  notified7: Date | null;
  notified3: Date | null;
  notified0: Date | null;
  memo: string | null;
};

const STATUS: Record<string, string> = {
  active: "이용중",
  expired: "만료",
  stopped: "중단",
};

export default function MembershipRows({ rows }: { rows: Row[] }) {
  if (rows.length === 0) {
    return (
      <p className="mt-3 text-sm text-gray-500">
        아직 등록된 멤버십이 없습니다. 아래 결제완료 목록에서 &lsquo;멤버십 등록&rsquo;을 누르면 여기에 들어옵니다.
      </p>
    );
  }
  return (
    <div className="mt-3 overflow-x-auto">
      <table className="w-full min-w-[860px] text-sm">
        <thead>
          <tr className="border-b text-left text-xs text-gray-500">
            <th className="py-2 pr-3">이름</th>
            <th className="py-2 pr-3">연락처</th>
            <th className="py-2 pr-3">아이디</th>
            <th className="py-2 pr-3">주기</th>
            <th className="py-2 pr-3">만료일</th>
            <th className="py-2 pr-3">안내</th>
            <th className="py-2">처리</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((m) => {
            const left = Math.ceil((m.expiresAt.getTime() - Date.now()) / DAY);
            const near = m.status === "active" && left <= 7;
            const sent = [
              m.notified7 && "7일",
              m.notified3 && "3일",
              m.notified0 && "당일",
            ].filter(Boolean) as string[];
            return (
              <tr key={m.id} className="border-b align-middle">
                <td className="py-2 pr-3">
                  {m.name}
                  {m.memo && (
                    <div className="mt-0.5 max-w-[220px] text-[11px] leading-snug text-red-600">{m.memo}</div>
                  )}
                </td>
                <td className="py-2 pr-3 font-mono text-xs">{m.phone || "—"}</td>
                <td className="py-2 pr-3 font-mono text-xs">{m.memId || "—"}</td>
                <td className="py-2 pr-3">
                  {m.plan === "yearly" ? "연" : "월"}
                  <span className="ml-1 text-xs text-gray-400">{won(m.amount)}</span>
                </td>
                <td className="py-2 pr-3">
                  <div className={near ? "font-semibold text-red-600" : ""}>{ymd(m.expiresAt)}</div>
                  <div className="text-xs text-gray-500">
                    {STATUS[m.status] ?? m.status}
                    {m.status === "active" && (left >= 0 ? ` · ${left}일 남음` : "")}
                  </div>
                </td>
                <td className="py-2 pr-3 text-xs text-gray-500">
                  {sent.length ? sent.join(" · ") + " 보냄" : "—"}
                </td>
                <td className="py-2">
                  <div className="flex flex-wrap gap-1">
                    <form action={extendMembership}>
                      <input type="hidden" name="id" value={m.id} />
                      <button className="rounded bg-[#4A60FF] px-2 py-1 text-xs font-semibold text-white">
                        {m.plan === "yearly" ? "1년" : "1개월"} 연장
                      </button>
                    </form>
                    <form action={sendRenewNow}>
                      <input type="hidden" name="id" value={m.id} />
                      <button className="rounded border px-2 py-1 text-xs">링크 보내기</button>
                    </form>
                    {m.status === "active" && (
                      <form action={stopMembership}>
                        <input type="hidden" name="id" value={m.id} />
                        <button className="rounded border px-2 py-1 text-xs text-gray-500">중단</button>
                      </form>
                    )}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
