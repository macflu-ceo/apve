// 비아엘리떼(고도몰) 회원 가입승인.
// 커스텀 API: api.viaelite.co.kr/concierge/member (MemberController.php)
//
// 고도몰 관리자에서 "회원 리스트 > 선택 가입 승인" 을 누르는 일을 우리 어드민에서 한다.
// es_member 의 appFl 을 'y' 로 올리고 approvalDt 를 찍는다.
const API_BASE = process.env.GODO_SALES_API_URL || "https://api.viaelite.co.kr/concierge/sales";
import { apiKeyFor } from "./apikey";
const API_KEY = apiKeyFor("member");

function memberUrl(): string {
  return API_BASE.replace(/\/sales$/, "/member");
}

export type GodoMember = {
  memNo: number;
  memId: string;
  name: string | null;
  phone: string | null;
  email: string | null;
  regDt: string | null;
  groupSno: number | null;
  approved: boolean;
  approvalDt: string | null;
  /** 카카오 같은 간편가입으로 들어온 회원 */
  simpleJoin: boolean;
};

export type MemberListResult = {
  ok: boolean;
  list: GodoMember[];
  /** 왜 비었는지 화면에서 말해줄 수 있게 */
  message?: string;
};

async function call(params: Record<string, string>): Promise<{ ok: boolean; data?: unknown; message?: string }> {
  if (!API_KEY) return { ok: false, message: "고도몰 API 키가 설정되지 않았습니다." };
  try {
    const url = new URL(memberUrl());
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    const res = await fetch(url.toString(), { headers: { "X-API-KEY": API_KEY }, cache: "no-store" });
    const d = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
    if (!d) return { ok: false, message: `비아엘리떼 응답을 읽지 못했습니다 (HTTP ${res.status})` };
    if (!d.ok) return { ok: false, message: d.error || `HTTP ${res.status}` };
    return { ok: true, data: d };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "member api error" };
  }
}

async function list(action: "pending" | "members", limit: number, q?: string): Promise<MemberListResult> {
  const params: Record<string, string> = { action, limit: String(limit) };
  if (q) params.q = q;
  const r = await call(params);
  if (!r.ok) return { ok: false, list: [], message: r.message };
  const d = r.data as { list?: GodoMember[] };
  return { ok: true, list: Array.isArray(d.list) ? d.list : [] };
}

/** 승인을 기다리는 회원 */
export function pendingMembers(limit = 100): Promise<MemberListResult> {
  return list("pending", limit);
}

/** 최근 가입 회원 (검색어가 있으면 아이디·이름·연락처로 찾는다) */
export function recentMembers(limit = 30, q?: string): Promise<MemberListResult> {
  return list("members", limit, q);
}

/** 가입 승인 — 여러 명을 한 번에 */
export async function approveMembers(memNos: number[]): Promise<{ ok: boolean; message?: string }> {
  const ids = memNos.filter((n) => Number.isFinite(n) && n > 0);
  if (ids.length === 0) return { ok: false, message: "고를 회원이 없습니다." };
  const r = await call({ action: "approve", memNo: ids.join(",") });
  return { ok: r.ok, message: r.message };
}
