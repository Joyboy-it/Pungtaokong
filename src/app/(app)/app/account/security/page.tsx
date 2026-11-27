import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { IdentityError } from "@/modules/identity";
import { requireSession } from "@/modules/identity/server";
import { SecurityPanel } from "./SecurityPanel";

/** อยู่นอก (guarded) เพราะใช้แค่ session สำหรับเปลี่ยนรหัสผ่าน */
export default async function SecurityPage() {
  try {
    await requireSession(await headers());
  } catch (error) {
    if (error instanceof IdentityError && error.code === "UNAUTHENTICATED") redirect("/login");
    throw error;
  }
  return <SecurityPanel />;
}
