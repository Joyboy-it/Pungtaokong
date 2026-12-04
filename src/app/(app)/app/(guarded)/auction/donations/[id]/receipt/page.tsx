import { withTransaction } from "@/lib/db";
import { donation } from "@/modules/donations";
import { Banner } from "@/ui/Banner";
import { requirePageActor } from "../../../../../guard";
import { BackLink } from "../../../../BackLink";
import { money, thaiDay } from "../../../../format";
import { orNotFound, requireId } from "../../../access";
import { FoundationOrg } from "../../../FoundationOrg";
import { PAYMENT_METHOD_LABEL } from "../../../labels";
import { PrintButton } from "../../../receipts/[id]/PrintButton";
import styles from "../../../receipts/receipt.module.css";

const PRINT_ONLY_SHEET = "@media print { header, nav, a[href=\"#main\"] { display: none !important; } body, main, [data-text-scale] { background: #fff !important; padding: 0 !important; } }";

export default async function DonationReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  requireId(id);
  const actor = await requirePageActor();
  const row = await orNotFound(() => withTransaction((tx) => donation.get(tx, actor, id)));
  if (row.status !== "posted" || !row.docNumber || !row.amount || !row.receivedOn || !row.method || row.reversed) {
    return (
      <>
        <BackLink href={`/app/auction/donations/${id}`} />
        <h1>ใบรับเงิน</h1>
        <Banner tone="warning">ใบรับเงินออกได้เมื่อบริจาคถูกบันทึกแล้วและยังไม่ถูกยกเลิก</Banner>
      </>
    );
  }

  return (
    <>
      <style>{PRINT_ONLY_SHEET}</style>
      <div className={styles.screenOnly}>
        <BackLink href={`/app/auction/donations/${id}`} />
        <PrintButton label="พิมพ์ใบรับเงิน" />
      </div>
      <article className={styles.sheet}>
        <div className={styles.head}>
          <FoundationOrg className={styles.org} logoClassName={styles.logo} />
          <h1>ใบรับเงิน</h1>
          <p className={styles.number}>เลขที่ {row.docNumber}</p>
        </div>
        <dl className={styles.rows}>
          <div className={styles.row}>
            <dt>วันที่รับเงิน</dt>
            <dd>{thaiDay(row.receivedOn)}</dd>
          </div>
          <div className={styles.row}>
            <dt>รับเงินจาก</dt>
            <dd>{row.donorName}</dd>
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
        <p>เอกสารนี้เป็นใบรับเงินภายใน ไม่ใช่ใบเสร็จรับเงินทางภาษี</p>
      </article>
    </>
  );
}
