import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { withTransaction } from "@/lib/db";
import { IdentityError, lineLinked } from "@/modules/identity";
import { requireSession } from "@/modules/identity/server";
import { SecurityPanel } from "./SecurityPanel";

/** อยู่นอก (guarded) เพราะใช้แค่ session สำหรับเปลี่ยนรหัสผ่านและผูก LINE */
export default async function SecurityPage() {
  let linked = false;
  try {
    const session = await requireSession(await headers());
    linked = await withTransaction((tx) => lineLinked(tx, session.actor.id));
  } catch (error) {
    if (error instanceof IdentityError && error.code === "UNAUTHENTICATED") redirect("/login");
    throw error;
  }
  return <SecurityPanel lineLinked={linked} />;
}
