import crypto from "node:crypto";
import { prisma } from "@/lib/db";

/** 고도몰 회원 비밀번호 규칙 — 10~16자, 영문 대문자·소문자·숫자·특수문자 중 2종 이상 */
export function checkPasswordRule(pw: string): string | null {
  if (pw.length < 10 || pw.length > 16) return "비밀번호는 10~16자로 정해 주세요.";
  if (/\s/.test(pw)) return "비밀번호에 공백은 쓸 수 없습니다.";
  const kinds = [/[A-Z]/, /[a-z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((r) => r.test(pw)).length;
  if (kinds < 2) return "영문 대문자·소문자·숫자·특수문자 중 2가지 이상을 섞어 주세요.";
  return null;
}

export function checkIdRule(memId: string): string | null {
  if (!/^[A-Za-z0-9_.-]{4,50}$/.test(memId)) return "아이디는 영문·숫자 4자 이상으로 정해 주세요.";
  return null;
}

function key(): Buffer {
  const raw = process.env.MEMBERSHIP_PW_KEY || "";
  const k = Buffer.from(raw, "base64");
  if (k.length !== 32) throw new Error("MEMBERSHIP_PW_KEY 가 없습니다(32바이트 base64)");
  return k;
}

function fingerprint(memId: string, pw: string): string {
  return crypto.createHmac("sha256", key()).update(`${memId}\n${pw}`).digest("base64");
}

function seal(pw: string): string {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([c.update(pw, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), body].map((b) => b.toString("base64")).join(".");
}

function open(enc: string): string {
  const [iv, tag, body] = enc.split(".").map((s) => Buffer.from(s, "base64"));
  const d = crypto.createDecipheriv("aes-256-gcm", key(), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(body), d.final()]).toString("utf8");
}

export async function storeCredential(memId: string, pw: string) {
  await prisma.membershipCredential.create({
    data: { memId: memId.toLowerCase(), enc: seal(pw), fp: fingerprint(memId.toLowerCase(), pw) },
  });
}

/**
 * 승인할 때 고객이 정한 비밀번호를 꺼낸다.
 * 같은 아이디로 서로 다른 비밀번호가 들어와 있으면 누구 것인지 알 수 없으니 쓰지 않는다(임시 비밀번호로 간다).
 * 결제를 다시 시도해 같은 비밀번호가 두 번 들어온 것은 괜찮다.
 */
export async function takeCredential(memId: string): Promise<{ pw: string | null; reason?: string }> {
  const rows = await prisma.membershipCredential.findMany({
    where: { memId: memId.toLowerCase() },
    orderBy: { createdAt: "desc" },
  });
  if (rows.length === 0) return { pw: null, reason: "결제 화면에서 받은 비밀번호가 없습니다" };
  if (new Set(rows.map((r) => r.fp)).size > 1) {
    return { pw: null, reason: "같은 아이디로 서로 다른 비밀번호가 들어와 있습니다" };
  }
  try {
    return { pw: open(rows[0].enc) };
  } catch {
    return { pw: null, reason: "비밀번호를 풀지 못했습니다(키가 바뀌었을 수 있음)" };
  }
}

export async function dropCredential(memId: string) {
  await prisma.membershipCredential.deleteMany({ where: { memId: memId.toLowerCase() } });
}

/** 14일 넘게 계정이 안 만들어진 것 — 결제를 안 했거나 취소한 것이다 */
export async function purgeOldCredentials(): Promise<number> {
  const r = await prisma.membershipCredential.deleteMany({
    where: { createdAt: { lt: new Date(Date.now() - 14 * 86400_000) } },
  });
  return r.count;
}

/** 어드민 표시용 — 아이디별로 결제 화면 비밀번호를 받았는지(값은 꺼내지 않는다) */
export async function credentialStatus(memIds: string[]): Promise<Record<string, "ok" | "conflict">> {
  const ids = Array.from(new Set(memIds.filter(Boolean).map((m) => m.toLowerCase())));
  if (ids.length === 0) return {};
  const rows = await prisma.membershipCredential.findMany({
    where: { memId: { in: ids } },
    select: { memId: true, fp: true },
  });
  const fps = new Map<string, Set<string>>();
  for (const r of rows) {
    if (!fps.has(r.memId)) fps.set(r.memId, new Set());
    fps.get(r.memId)!.add(r.fp);
  }
  const out: Record<string, "ok" | "conflict"> = {};
  fps.forEach((set, id) => { out[id] = set.size > 1 ? "conflict" : "ok"; });
  return out;
}
