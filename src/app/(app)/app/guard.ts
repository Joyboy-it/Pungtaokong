import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { IdentityError } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import { requireActor } from "@/modules/identity/server";

/**
 * ตรวจ session และ 2FA ตามบทบาทของหน้าที่ต้องผ่านการตรวจเต็ม
 * ทุกหน้าและ layout ในกลุ่ม (guarded) เรียกเองทุกครั้ง ไม่พึ่ง layout อย่างเดียว
 * (Next.js ไม่เรนเดอร์ layout ซ้ำเมื่อเปลี่ยนหน้าในกลุ่มเดียวกัน)
 */
export async function requirePageActor(): Promise<Actor> {
  try {
    return await requireActor(await headers());
  } catch (error) {
    if (error instanceof IdentityError) {
      if (error.code === "UNAUTHENTICATED") redirect("/login");
      if (error.code === "TWO_FACTOR_REQUIRED") redirect("/app/account/security?reason=2fa");
    }
    throw error;
  }
}
