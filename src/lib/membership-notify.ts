/** 멤버십 문자 — 만료 안내와 계정 발급 안내 두 가지뿐이다. */
import { sendSms, type SmsResult } from "@/lib/solapi";
import { renewLink, noticeText, type NotifyDay } from "@/lib/membership";

/** 만료 안내 + 결제 링크 */
export async function sendExpireNotice(
  m: { name: string; phone: string; plan: string; expiresAt: Date },
  day: NotifyDay,
): Promise<SmsResult> {
  const link = await renewLink(m.plan);
  if (!link) return { sent: false, reason: "결제 상품번호가 아직 없습니다" };
  return sendSms({
    phone: m.phone,
    subject: "비아엘리떼 VIP 멤버십 종료 안내",
    text: noticeText(m.name, day, m.expiresAt, link),
  });
}

/** 결제를 승인하고 아이디·임시 비밀번호를 보낼 때 */
export async function sendAccountIssued(args: {
  name: string;
  phone: string;
  memId: string;
  /** 임시 비밀번호로 만든 경우에만. 고객이 결제 때 정한 비밀번호면 null — 문자에 싣지 않는다 */
  tempPw: string | null;
  expiresAt: Date;
}): Promise<SmsResult> {
  const d = args.expiresAt;
  const until = `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;
  const text = args.tempPw
    ? `[비아엘리떼] VIP 멤버십 계정 안내\n\n` +
      `${args.name}님, 멤버십 가입이 확인되었습니다.\n\n` +
      `아이디 ${args.memId}\n` +
      `임시 비밀번호 ${args.tempPw}\n` +
      `이용 기간 ${until}까지\n\n` +
      `로그인 후 비밀번호를 꼭 바꿔 주세요.\nhttps://viaelite.co.kr/member/login.php`
    : `[비아엘리떼] VIP 멤버십 가입 완료\n\n` +
      `${args.name}님, 멤버십 가입이 확인되었습니다.\n\n` +
      `아이디 ${args.memId}\n` +
      `비밀번호 결제하실 때 정하신 비밀번호\n` +
      `이용 기간 ${until}까지\n\n` +
      `지금 바로 로그인하실 수 있습니다.\nhttps://viaelite.co.kr/member/login.php`;
  return sendSms({ phone: args.phone, subject: "비아엘리떼 VIP 멤버십 계정 안내", text });
}
