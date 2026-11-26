import type { ReactNode } from "react";
import { requirePageActor } from "../guard";

/** หน้าในกลุ่มนี้ต้องผ่านการตรวจ 2FA ตามบทบาท (ผู้ที่ยังไม่เปิด TOTP เข้าได้เฉพาะหน้าตั้งค่าความปลอดภัย) */
export default async function GuardedLayout({ children }: { children: ReactNode }) {
  await requirePageActor();
  return <>{children}</>;
}
