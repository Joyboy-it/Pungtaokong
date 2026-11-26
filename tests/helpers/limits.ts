import type { Tx } from "@/lib/db";
import type { Actor } from "@/modules/identity";
import { settings } from "@/modules/settings";
import type { LimitRow } from "@/modules/settings";

const ADMIN: Actor = { id: "00000000-0000-4000-8000-0000000000aa", roles: ["system_admin"] };

/** วงเงินอนุมัติสำหรับเทส (ตั้งใน transaction ของเทส ย้อนกลับพร้อมเทส ไม่แตะค่าจริง) */
export const TEST_LIMITS: LimitRow[] = [
  { minAmount: "0.00", maxAmount: "5000.00", minTier: 0, requiredApprovals: 1 },
  { minAmount: "5000.01", maxAmount: "20000.00", minTier: 1, requiredApprovals: 1 },
  { minAmount: "20000.01", maxAmount: null, minTier: 2, requiredApprovals: 2 },
];

export async function setTestLimits(tx: Tx, rows: LimitRow[] = TEST_LIMITS): Promise<void> {
  await settings.replaceApprovalLimits(tx, ADMIN, rows, "ทดสอบ");
}
