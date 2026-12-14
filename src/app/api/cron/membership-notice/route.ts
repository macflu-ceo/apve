import { purgeOldCredentials } from "@/lib/membership-credential";
import { NextResponse } from "next/server";
import { sendExpireNotice } from "@/lib/membership-notify";
import { NOTIFY_DAYS, dueForNotice, markNotified, expireOverdue } from "@/lib/membership";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// 매일 한 번 — 만료 일주일 전·사흘 전·당일에 결제 링크를 보낸다.
// 고도몰은 월 자동결제가 안 되니, 갱신은 '링크 보내고 결제 확인하면 연장'이다.
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }

  const sentBy: Record<string, number> = {};
  const failed: string[] = [];

  for (const day of NOTIFY_DAYS) {
    const rows = await dueForNotice(day);
    let sent = 0;
    for (const m of rows) {
      const r = await sendExpireNotice(m, day);
      if (r.sent) {
        await markNotified(m.id, day);
        sent++;
      } else {
        // 보냈다고 표시하지 않는다 — 설정이 채워지면 내일 다시 나간다
        failed.push(`${m.name}(D-${day}): ${r.reason ?? "실패"}`);
      }
    }
    sentBy[`D-${day}`] = sent;
  }

  const expired = await expireOverdue();
  const purged = await purgeOldCredentials();
  return NextResponse.json({ ok: true, sentBy, expired, purged, failed });
}
