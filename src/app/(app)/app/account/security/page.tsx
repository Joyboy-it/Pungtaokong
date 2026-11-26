import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { IdentityError } from "@/modules/identity";
import { requireSession } from "@/modules/identity/server";
import type { SessionInfo } from "@/modules/identity/server";
import { SecurityPanel } from "./SecurityPanel";

/** อยู่นอก (guarded) เพื่อให้ผู้ที่ยังไม่เปิด TOTP เข้ามาตั้งค่าได้ */
export default async function SecurityPage({ searchParams }: { searchParams: Promise<{ reason?: string }> }) {
  let session: SessionInfo;
  try {
    session = await requireSession(await headers());
  } catch (error) {
    if (error instanceof IdentityError && error.code === "UNAUTHENTICATED") redirect("/login");
    throw error;
  }
  const { reason } = await searchParams;
  return <SecurityPanel twoFactorEnabled={session.twoFactorEnabled} reason={reason} />;
}
