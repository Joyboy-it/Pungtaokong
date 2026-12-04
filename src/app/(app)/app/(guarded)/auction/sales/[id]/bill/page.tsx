import { FileText, Receipt } from "lucide-react";
import { withTransaction } from "@/lib/db";
import { auction } from "@/modules/auction";
import { Banner } from "@/ui/Banner";
import { LinkButton } from "@/ui/LinkButton";
import { requirePageActor } from "../../../../../guard";
import { BackLink } from "../../../../BackLink";
import { money, thaiDay } from "../../../../format";
import { orNotFound, requireId } from "../../../access";
import { FoundationOrg } from "../../../FoundationOrg";
import { PAYMENT_METHOD_LABEL } from "../../../labels";
import { PrintButton } from "../../../receipts/[id]/PrintButton";
import styles from "./bill.module.css";

const PRINT_ONLY_SHEET = "@media print { header, nav, a[href=\"#main\"] { display: none !important; } body, main, [data-text-scale] { background: #fff !important; color: #111 !important; padding: 0 !important; } }";

type Query = { paper?: string | string[] };

export default async function SaleBillPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Query> }) {
  const { id } = await params;
  requireId(id);
  const actor = await requirePageActor();
  const paper = (await searchParams).paper;
  const slip = (Array.isArray(paper) ? paper[0] : paper) === "slip";
  const data = await orNotFound(() =>
    withTransaction(async (tx) => {
      const sale = await auction.sales.get(tx, actor, id);
      const rows = [];
      for (let page = 1; ; page += 1) {
        const batch = await auction.payments.list(tx, actor, { saleId: id, page });
        rows.push(...batch.rows);
        if (rows.length >= batch.total) break;
      }
      const posted = [];
      for (const row of rows) {
        if (row.status !== "posted") continue;
        const detail = await auction.payments.get(tx, actor, row.id);
        if (!detail.reversed && detail.amount && detail.paidOn && detail.method) posted.push(detail);
      }
      return { sale, posted };
    }),
  );
  const { sale, posted } = data;
  const back = `/app/auction/sales/${id}`;

  if (sale.status !== "posted" || sale.reversed) {
    return (
      <>
        <BackLink href={back} />
        <h1>บิลยอดขาย</h1>
        <Banner tone="warning">พิมพ์บิลได้เมื่อยอดขายผ่านการตรวจสอบและยังไม่ถูกยกเลิก</Banner>
      </>
    );
  }

  return (
    <>
      <style>{PRINT_ONLY_SHEET}</style>
      <div className={styles.screenOnly}>
        <BackLink href={back} />
        <div className={styles.screenOnly}>
          <LinkButton href={`/app/auction/sales/${id}/bill`} icon={FileText} variant={slip ? "secondary" : "primary"}>
            กระดาษ A4
          </LinkButton>
          <LinkButton href={`/app/auction/sales/${id}/bill?paper=slip`} icon={Receipt} variant={slip ? "primary" : "secondary"}>
            กระดาษแถบ 80 มม.
          </LinkButton>
          <PrintButton label={slip ? "พิมพ์บิลแถบ" : "พิมพ์บิล A4"} />
        </div>
      </div>
      <article className={`${styles.sheet} ${slip ? styles.slip : ""}`} aria-labelledby="bill-title">
        <div className={styles.head}>
          <FoundationOrg className={styles.org} logoClassName={styles.logo} />
          <h1 id="bill-title">บิลยอดขายประมูล</h1>
          <p className={styles.number}>เลขที่ {sale.docNumber}</p>
          <p className={styles.note}>เอกสารภายใน ไม่ใช่ใบเสร็จรับเงินทางภาษี</p>
        </div>
        <p>
          ผู้ประมูล {sale.bidderName} ({sale.bidderCode})
          <br />
          {sale.kind === "opening" ? "ยอดขายยกมา" : "วันที่ประมูล"} {sale.occurredOn ? thaiDay(sale.occurredOn) : ""}
          <br />
          {sale.settlement === "cash" ? "เงินสดเต็มจำนวน" : "ผ่อนชำระ"}
          {sale.seasonLabel ? ` · ซีซัน ${sale.seasonLabel}` : ""}
        </p>
        <table className={styles.items}>
          <thead>
            <tr>
              <th>สินค้า</th>
              <th className={styles.num}>จำนวน</th>
              <th className={styles.num}>ราคา</th>
              <th className={styles.num}>รวม</th>
            </tr>
          </thead>
          <tbody>
            {sale.items.map((item) => (
              <tr key={item.id}>
                <td>
                  {item.description}
                  {item.location ? ` (${item.location})` : ""}
                  {item.note ? <div>{item.note}</div> : null}
                </td>
                <td className={styles.num}>
                  {item.quantity} {item.unit ?? ""}
                </td>
                <td className={styles.num}>{money(item.price)}</td>
                <td className={styles.num}>{money(item.lineTotal)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <table className={styles.totals}>
          <tbody>
            <tr>
              <td>ยอดขาย</td>
              <td className={styles.num}>{money(sale.total)} บาท</td>
            </tr>
            <tr>
              <td>รับแล้ว</td>
              <td className={styles.num}>{money(sale.paid)} บาท</td>
            </tr>
            <tr>
              <td>คงเหลือ</td>
              <td className={styles.num}>{money(sale.outstanding)} บาท</td>
            </tr>
          </tbody>
        </table>
        {posted.length > 0 ? (
          <>
            <h2>การรับชำระ</h2>
            <ul>
              {posted.map((payment) => (
                <li key={payment.id}>
                  {payment.paidOn ? thaiDay(payment.paidOn) : ""} {payment.method ? PAYMENT_METHOD_LABEL[payment.method] : ""} {money(payment.amount ?? "0")} บาท
                  {payment.docNumber ? ` เลขที่ ${payment.docNumber}` : ""}
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </article>
    </>
  );
}
