/**
 * 문자 발송 — 고도몰 서버를 거쳐 솔라피로 보낸다.
 *
 * 왜 Vercel 에서 바로 쏘지 않는가 —
 *   솔라피가 2026-11-13 부터 국외 IP 접근을 막았고, 발송 키에 허용 IP 지정을 권한다.
 *   Vercel 은 미국 리전이고 고정 IP 가 없다. 고도몰 서버는 국내 고정 IP(115.89.203.48)다.
 *   그래서 고도몰 커스텀 API 의 sms 액션에 중계를 맡긴다.
 *
 * 솔라피 키는 Vercel 이 아니라 고도몰 모듈 안에 둔다 — 이 호출은 쿼리스트링이라
 * 키를 실어 보내면 서버 접근 로그에 남는다.
 */
import { apiKeyFor } from "@/lib/godomall/apikey";

const API_BASE = process.env.GODO_SALES_API_URL || "https://api.viaelite.co.kr/concierge/sales";
const API_PATH = process.env.GODO_MEMBERSHIP_PATH || "vipclub";
const API_KEY = apiKeyFor(API_PATH);

function relayUrl(): string {
  return API_BASE.replace(/\/sales$/, `/${API_PATH}`);
}

export function smsReady() {
  return Boolean(API_KEY);
}

const digits = (s: string) => s.replace(/\D/g, "");

export type SmsResult = { sent: boolean; reason?: string; messageId?: string; type?: string };

export async function sendSms(args: {
  phone: string;
  text: string;
  /** LMS 로 나갈 때만 쓰이는 제목 */
  subject?: string;
}): Promise<SmsResult> {
  if (!API_KEY) return { sent: false, reason: "고도몰 API 키 미설정" };
  const to = digits(args.phone);
  if (to.length < 10) return { sent: false, reason: "연락처가 올바르지 않습니다" };

  const u = new URL(relayUrl());
  u.searchParams.set("action", "sms");
  u.searchParams.set("to", to);
  u.searchParams.set("text", args.text);
  if (args.subject) u.searchParams.set("subject", args.subject);

  try {
    const res = await fetch(u.toString(), {
      method: "POST",
      headers: { "X-API-KEY": API_KEY },
      cache: "no-store",
    });
    if (!res.ok) return { sent: false, reason: `고도몰 응답 ${res.status}` };
    const d = (await res.json()) as {
      ok?: boolean;
      type?: string;
      messageId?: string;
      statusCode?: string;
      statusMessage?: string;
      errorMessage?: string;
      error?: string;
    };
    if (!d.ok) {
      return {
        sent: false,
        reason:
          d.errorMessage ||
          d.statusMessage ||
          d.error ||
          (d.statusCode ? `솔라피 ${d.statusCode}` : "발송되지 않았습니다"),
      };
    }
    return { sent: true, messageId: d.messageId, type: d.type };
  } catch (e) {
    return { sent: false, reason: e instanceof Error ? e.message : String(e) };
  }
}
