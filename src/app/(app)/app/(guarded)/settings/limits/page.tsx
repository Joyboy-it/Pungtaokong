import { withTransaction } from "@/lib/db";
import { formatThaiDate } from "@/lib/time";
import { can } from "@/modules/identity";
import { settings } from "@/modules/settings";
import { Banner } from "@/ui/Banner";
import { requirePageActor } from "../../../guard";
import { LimitsEditor } from "./LimitsEditor";
import styles from "./limits.module.css";

export default async function LimitsPage() {
  const actor = await requirePageActor();
  if (!can(actor, "settings.manage")) {
    return (
      <>
        <h1>วงเงินอนุมัติ</h1>
        <Banner tone="error">คุณไม่มีสิทธิ์จัดการวงเงินอนุมัติ หากต้องการใช้งานส่วนนี้ กรุณาติดต่อผู้ดูแลระบบ</Banner>
      </>
    );
  }

  const current = await withTransaction((tx) => settings.currentApprovalLimits(tx));

  return (
    <>
      <h1>วงเงินอนุมัติ</h1>
      <p className={styles.current}>
        {current
          ? `ใช้อยู่: เวอร์ชัน ${current.version} ตั้งเมื่อ ${formatThaiDate(current.createdAt)} เหตุผล: ${current.reason}`
          : "ยังไม่เคยตั้งวงเงินอนุมัติ กำหนดช่วงยอดเงินด้านล่างแล้วบันทึก"}
      </p>
      <LimitsEditor initialRows={current?.rows ?? []} />
    </>
  );
}
