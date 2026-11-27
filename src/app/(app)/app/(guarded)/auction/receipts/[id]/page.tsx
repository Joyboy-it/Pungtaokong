import { ArrowLeft } from "lucide-react";
import { FOUNDATION_NAME } from "@/app/(public)/content";
import { withTransaction } from "@/lib/db";
import { auction } from "@/modules/auction";
import { Banner } from "@/ui/Banner";
import { LinkButton } from "@/ui/LinkButton";
import { requirePageActor } from "../../../../guard";
import { BackLink } from "../../../BackLink";
import { money, thaiDay } from "../../../format";
import { orNotFound, requireId } from "../../access";
import { PAYMENT_METHOD_LABEL } from "../../labels";
import styles from "../receipt.module.css";
import { PrintButton } from "./PrintButton";

/** ตอนพิมพ์ซ่อนแถบบน แถบเมนู และลิงก์ข้ามไปเนื้อหา ให้เหลือเฉพาะใบรับเงิน */
const PRINT_ONLY_SHEET = "@media print { header, nav, a[href=\"#main\"] { display: none !important; } body, main, [data-text-scale] { background: #fff !important; padding: 0 !important; } }";

export default async function ReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  requireId(id);
  const actor = await requirePageActor();
  const payment = await orNotFound(() => withTransaction((tx) => auction.payments.get(tx, actor, id)));
  const backHref = `/app/auction/payments/${id}`;

  if (payment.status !== "posted" || payment.docNumber === null || payment.amount === null || payment.paidOn === null || payment.method === null) {
    return (
      <>
        <BackLink href={backHref} />
        <h1>ใบรับเงิน</h1>
        <Banner tone="warning">ใบรับเงินออกได้เมื่อการรับชำระผ่านการตรวจสอบและบันทึกบัญชีแล้วเท่านั้น รายการนี้ยังไม่ถึงขั้นนั้น</Banner>
      </>
    );
  }
  if (payment.reversed) {
    return (
      <>
        <BackLink href={backHref} />
        <h1>ใบรับเงิน</h1>
        <Banner tone="warning">ใบรับเงินเลขที่ {payment.docNumber} ใช้ไม่ได้แล้ว เพราะการรับชำระนี้ถูกยกเลิก</Banner>
      </>
    );
  }

  return (
    <>
      <style>{PRINT_ONLY_SHEET}</style>
      <div className={styles.screenOnly}>
        <BackLink href={backHref} />
      </div>
      <article className={styles.sheet} aria-labelledby="receipt-title">
        <div className={styles.head}>
          <p className={styles.org}>{FOUNDATION_NAME}</p>
          <h1 id="receipt-title">ใบรับเงิน</h1>
          <p className={styles.number}>เลขที่ {payment.docNumber}</p>
        </div>
        <dl className={styles.rows}>
          <div className={styles.row}>
            <dt>วันที่รับเงิน</dt>
            <dd>{thaiDay(payment.paidOn)}</dd>
          </div>
          <div className={styles.row}>
            <dt>รับเงินจาก</dt>
            <dd>{payment.bidderName}</dd>
          </div>
          {payment.saleDocNumber ? (
            <div className={styles.row}>
              <dt>ชำระค่าสินค้าประมูล เลขที่</dt>
              <dd>{payment.saleDocNumber}</dd>
            </div>
          ) : null}
          <div className={styles.row}>
            <dt>วิธีรับเงิน</dt>
            <dd>{PAYMENT_METHOD_LABEL[payment.method]}</dd>
          </div>
          {payment.method === "cheque" ? (
            <div className={styles.row}>
              <dt>เช็คเลขที่</dt>
              <dd>
                {payment.chequeNo} {payment.chequeBank}
                {payment.chequeDate ? ` ลงวันที่ ${thaiDay(payment.chequeDate)}` : ""}
              </dd>
            </div>
          ) : null}
          <div className={styles.row}>
            <dt>ผู้รับเงิน</dt>
            <dd>{payment.makerName}</dd>
          </div>
        </dl>
        <p className={styles.total}>จำนวนเงิน {money(payment.amount)} บาท</p>
        {payment.method === "cheque" ? <p className={styles.notice}>การรับเงินด้วยเช็คสมบูรณ์เมื่อเรียกเก็บเงินตามเช็คได้แล้ว</p> : null}
        <p className={styles.notice}>ใบรับเงินภายในมูลนิธิ ไม่ใช่ใบเสร็จเพื่อลดหย่อนภาษี</p>
      </article>
      <div className={styles.toolbar}>
        <PrintButton />
        <LinkButton href={backHref} icon={ArrowLeft} variant="secondary">
          กลับไปหน้ารับชำระ
        </LinkButton>
      </div>
    </>
  );
}
