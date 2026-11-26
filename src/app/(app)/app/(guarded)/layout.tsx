import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { IdentityError } from "@/modules/identity";
import { requireActor } from "@/modules/identity/server";

/** หน้าในกลุ่มนี้ต้องผ่านการตรวจ 2FA ตามบทบาท (ผู้ที่ยังไม่เปิด TOTP เข้าได้เฉพาะหน้าตั้งค่าความปลอดภัย) */
export default async function GuardedLayout({ children }: { children: ReactNode }) {
  try {
    await requireActor(await headers());
  } catch (error) {
    if (error instanceof IdentityError) {
      if (error.code === "UNAUTHENTICATED") redirect("/login");
      if (error.code === "TWO_FACTOR_REQUIRED") redirect("/app/account/security?reason=2fa");
    }
    throw error;
  }
  return <>{children}</>;
}
