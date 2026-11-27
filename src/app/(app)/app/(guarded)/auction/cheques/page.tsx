import { Landmark } from "lucide-react";
import Link from "next/link";
import { withTransaction } from "@/lib/db";
import { auction } from "@/modules/auction";
import { can } from "@/modules/identity";
import { Banner } from "@/ui/Banner";
import { LinkButton } from "@/ui/LinkButton";
import { requirePageActor } from "../../../guard";
import { BackLink } from "../../BackLink";
import { money, thaiDay } from "../../format";
import { canSeeIncome } from "../access";
import styles from "../auction.module.css";

export default async function ChequesPage() {
  const actor = await requirePageActor();
  if (!canSeeIncome(actor)) {
    return (
      <>
        <BackLink href="/app/auction" />
        <h1>เช็คที่รอเรียกเก็บ</h1>
        <Banner tone="error">คุณไม่มีสิทธิ์ดูรายการเช็ค หากต้องการใช้งาน กรุณาติดต่อผู้ดูแลระบบ</Banner>
      </>
    );
  }
  const rows = await withTransaction((tx) => auction.cheques.listPending(tx, actor));
  const maker = can(actor, "record.create");

  return (
    <>
      <BackLink href="/app/auction" />
      <h1>เช็คที่รอเรียกเก็บ</h1>
      <p>เช็คที่รับไว้แล้วแต่ยังไม่ได้นำเข้าบัญชีธนาคาร เมื่อธนาคารเรียกเก็บได้แล้ว ให้บันทึกการเรียกเก็บ</p>
      {rows.length === 0 ? (
        <p className={styles.empty}>ไม่มีเช็คที่รอเรียกเก็บ</p>
      ) : (
        <ul className={styles.rows}>
          {rows.map((row) => (
            <li key={row.id} className={styles.rowItem}>
              <span className={styles.rowMain}>
                เช็คเลขที่ {row.chequeNo} · {row.bank}
                <span className={styles.rowSub}>
                  {row.bidderName} · วันที่บนเช็ค {thaiDay(row.chequeDate)} ·{" "}
                  <Link href={`/app/auction/payments/${row.paymentId}`}>{row.paymentDocNumber ?? "ดูการรับชำระ"}</Link>
                </span>
              </span>
              <span className={styles.amount}>{money(row.amount)} บาท</span>
              {maker ? (
                <LinkButton href={`/app/auction/cheques/${row.id}/clear`} icon={Landmark} variant="secondary">
                  บันทึกว่าเรียกเก็บแล้ว
                </LinkButton>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
