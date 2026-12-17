import { Contact, Gavel, Gift, IdCard, WalletCards } from "lucide-react";
import Link from "next/link";
import { withTransaction } from "@/lib/db";
import { auction } from "@/modules/auction";
import { Banner } from "@/ui/Banner";
import { requirePageActor } from "../../guard";
import { money } from "../format";
import { canSeeIncome } from "../auction/access";
import styles from "../auction/auction.module.css";

export default async function IncomePage() {
  const actor = await requirePageActor();
  if (!canSeeIncome(actor)) {
    return (
      <>
        <h1>รายรับ</h1>
        <Banner tone="error">คุณไม่มีสิทธิ์ดูรายรับ หากต้องการใช้งาน กรุณาติดต่อผู้ดูแลระบบ</Banner>
      </>
    );
  }

  const data = await withTransaction(async (tx) => {
    const receivables = await auction.receivables.list(tx, actor);
    return { receivables };
  });
  const overdue = data.receivables.rows.filter((row) => row.bucket !== "not_due").length;

  return (
    <>
      <h1>รายรับ</h1>
      <p>เลือกงานที่ต้องการ ประมูล บริจาค และสมาชิกแยกกัน เพื่อเข้าได้ทันที</p>
      <nav aria-label="งานรายรับ" className={styles.features}>
        <Link href="/app/auction" className={`${styles.entry} ${styles.feature}`}>
          <span className={styles.entryHead}>
            <Gavel size={32} strokeWidth={2} aria-hidden="true" />
            ประมูล
          </span>
          <span className={styles.entryNote}>ยอดขาย รับชำระ และลูกหนี้</span>
        </Link>
        <Link href="/app/parties" className={`${styles.entry} ${styles.feature}`}>
          <span className={styles.entryHead}>
            <Contact size={32} strokeWidth={2} aria-hidden="true" />
            บุคคลภายนอก
          </span>
          <span className={styles.entryNote}>รายชื่อคนที่ให้เงินหรือเป็นหนี้มูลนิธิ</span>
        </Link>
        <Link href="/app/auction/donations" className={`${styles.entry} ${styles.feature}`}>
          <span className={styles.entryHead}>
            <Gift size={32} strokeWidth={2} aria-hidden="true" />
            บริจาค
          </span>
          <span className={styles.entryNote}>รับเงินบริจาค รวมผู้ไม่ระบุชื่อ</span>
        </Link>
        <Link href="/app/members" className={`${styles.entry} ${styles.feature}`}>
          <span className={styles.entryHead}>
            <IdCard size={32} strokeWidth={2} aria-hidden="true" />
            สมาชิก
          </span>
          <span className={styles.entryNote}>ทะเบียนสมาชิกและจำหน่ายรหัสสมาชิก</span>
        </Link>
      </nav>
      <nav aria-label="ทางลัดของรายรับ" className={styles.entries}>
        <Link href="/app/auction/receivables" className={styles.entry}>
          <span className={styles.entryHead}>
            <WalletCards size={28} strokeWidth={2} aria-hidden="true" />
            ลูกหนี้ค้างชำระ
          </span>
          <span className={styles.entryFigure}>{money(data.receivables.total)} บาท</span>
          <span className={styles.entryNote}>{overdue > 0 ? `เกินกำหนดแล้ว ${overdue} รายการ` : "ยังไม่มีรายการเกินกำหนด"}</span>
        </Link>
      </nav>
    </>
  );
}
