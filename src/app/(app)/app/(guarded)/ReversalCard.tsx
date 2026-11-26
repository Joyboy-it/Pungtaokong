import type { Actor } from "@/modules/identity";
import type { ReversalRow } from "@/modules/reversals";
import { Card } from "@/ui/Card";
import { StatusBadge } from "@/ui/StatusBadge";
import { money } from "./format";
import { ReversalActions } from "./ReversalActions";
import { reversalActionSpecs } from "./reversal-specs";
import styles from "./reversal.module.css";

type Props = {
  reversal: ReversalRow;
  actor: Actor;
  /** ข้อความท้ายคำถามในกล่องยืนยัน เช่น "ของรายจ่ายให้ ร้านสมชาย" */
  subject: string;
  makerName: string;
};

/** คำขอยกเลิก (กลับรายการ) ของรายการที่ Post แล้ว พร้อมปุ่มตามสิทธิ์ ใช้ร่วมกันระหว่างรายจ่ายและยอดยกมา */
export function ReversalCard({ reversal, actor, subject, makerName }: Props) {
  const specs = reversalActionSpecs(actor, reversal);
  return (
    <Card>
      <h2>คำขอยกเลิกรายการ</h2>
      <p>
        <StatusBadge status={reversal.status} round={reversal.round} postedWord="ยกเลิกรายการแล้ว" />
      </p>
      <dl className={styles.summary}>
        <div className={styles.row}>
          <dt>ผู้ขอ</dt>
          <dd>{makerName}</dd>
        </div>
        <div className={styles.row}>
          <dt>เหตุผล</dt>
          <dd>{reversal.reason}</dd>
        </div>
        <div className={styles.row}>
          <dt>ยอดที่ยกเลิก</dt>
          <dd>{money(reversal.amount)} บาท</dd>
        </div>
        {reversal.docNumber ? (
          <div className={styles.row}>
            <dt>เลขที่เอกสาร</dt>
            <dd>{reversal.docNumber}</dd>
          </div>
        ) : null}
      </dl>
      {specs.length > 0 ? (
        <ReversalActions id={reversal.id} specs={specs} summary={`${subject} รวม ${money(reversal.amount)} บาท`} />
      ) : null}
    </Card>
  );
}
