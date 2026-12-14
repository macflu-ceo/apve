import { redirect } from "next/navigation";

// 비아엘리떼 어드민을 한 화면으로 합쳤다 (2026-12-14).
export default function Legacy() {
  redirect("/admin/viaelite");
}
