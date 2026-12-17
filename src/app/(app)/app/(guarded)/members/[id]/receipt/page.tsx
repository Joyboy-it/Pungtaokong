import { withTransaction } from "@/lib/db";
import { members } from "@/modules/members";
import { Banner } from "@/ui/Banner";
import { requirePageActor } from "../../../../guard";
import { BackLink } from "../../../BackLink";
import { money, thaiDay } from "../../../format";
import { requireId } from "../../../auction/access";
import { FoundationOrg } from "../../../auction/FoundationOrg";
import { PAYMENT_METHOD_LABEL } from "../../../auction/labels";
import { PrintButton } from "../../../auction/receipts/[id]/PrintButton";
import styles from "../../../auction/receipts/receipt.module.css";
import { orNotFound } from "../../access";

const PRINT_ONLY_SHEET = "@media print { header, nav, a[href=\"#main\"] { display: none !important; } body, main, [data-text-scale] { background: #fff !important; padding: 0 !important; } }";

export default async function MemberSaleReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  requireId(id);
  const actor = await requirePageActor();
  const row = await orNotFound(() => withTransaction((tx) => members.sales.get(tx, actor, id)));
  if (row.status !== "posted" || !row.docNumber || !row.amount || !row.receivedOn || !row.method || row.reversed) {
    return (
      <>
        <BackLink href={`/app/members/${id}`} />
        <h1>สลิปรับเงิน</h1>
        <Banner tone="warning">สลิปรับเงินออกได้เมื่อการจำหน่ายรหัสถูกบันทึกแล้วและยังไม่ถูกยกเลิก</Banner>
      </>
    );
  }

  return (
    <>
      <style>{PRINT_ONLY_SHEET}</style>
      <div className={styles.screenOnly}>
        <BackLink href={`/app/members/${id}`} />
        <PrintButton label="พิมพ์สลิปรับเงิน" />
      </div>
      <article className={styles.sheet}>
        <div className={styles.head}>
          <FoundationOrg className={styles.org} logoClassName={styles.logo} />
          <h1>สลิปรับเงินจำหน่ายรหัสสมาชิก</h1>
          <p className={styles.number}>เลขที่ {row.docNumber}</p>
        </div>
        <dl className={styles.rows}>
          <div className={styles.row}>
            <dt>วันที่รับเงิน</dt>
            <dd>{thaiDay(row.receivedOn)}</dd>
          </div>
          <div className={styles.row}>
            <dt>สมาชิก</dt>
            <dd>{row.memberName}</dd>
          </div>
          <div className={styles.row}>
            <dt>รหัสสมาชิก</dt>
            <dd>{row.codeText}</dd>
          </div>
          <div className={styles.row}>
            <dt>วิธีรับเงิน</dt>
            <dd>{PAYMENT_METHOD_LABEL[row.method]}</dd>
          </div>
          <div className={styles.row}>
            <dt>จำนวนเงิน</dt>
            <dd>{money(row.amount)} บาท</dd>
          </div>
        </dl>
        <p>เอกสารนี้เป็นสลิปรับเงินภายใน ไม่ใช่ใบเสร็จรับเงินทางภาษี</p>
      </article>
    </>
  );
}
