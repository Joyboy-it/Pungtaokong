import { CheckCircle2, Clock, FileText, Receipt } from "lucide-react";
import Link from "next/link";
import { withTransaction } from "@/lib/db";
import { auction } from "@/modules/auction";
import { Banner } from "@/ui/Banner";
import { requirePageActor } from "../../../../../guard";
import { BackLink } from "../../../../BackLink";
import { money, thaiDay } from "../../../../format";
import { PageHead } from "../../../../PageHead";
import { orNotFound, requireId } from "../../../access";
import { FoundationOrg } from "../../../FoundationOrg";
import { PAYMENT_METHOD_LABEL } from "../../../labels";
import { PrintButton } from "../../../receipts/[id]/PrintButton";
import styles from "./bill.module.css";

const PRINT_ONLY_SHEET =
  '@media print { [data-text-scale] > header, [data-text-scale] > nav, a[href="#main"] { display: none !important; } html, body, main, [data-text-scale] { background: #fff !important; color: #0f172a !important; padding: 0 !important; margin: 0 !important; max-width: none !important; min-height: 0 !important; width: 100% !important; } }';
const PRINT_SLIP_PAGE = "@page { size: 80mm auto; margin: 2mm 3mm; }";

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
      <div className={styles.page}>
        <PageHead backHref={back} title="บิลยอดขายประมูล" description="เอกสารภายในสำหรับพิมพ์ให้ผู้ประมูล" />
        <Banner tone="warning">พิมพ์บิลได้เมื่อยอดขายผ่านการตรวจสอบและยังไม่ถูกยกเลิก</Banner>
      </div>
    );
  }

  const paidOff = Number(sale.outstanding) <= 0;
  const hasPaid = Number(sale.paid) > 0;
  const hasWrittenOff = Number(sale.writtenOff) > 0;
  const settlementLabel =
    sale.kind === "opening" ? "ยอดขายยกมา" : sale.settlement === "cash" ? "เงินสดเต็มจำนวน" : "ผ่อนชำระ";
  const docTitle = sale.kind === "opening" ? "บิลยอดขายยกมา" : "บิลยอดขายประมูล";
  const showDueDate = sale.kind === "sale" && sale.settlement !== "cash";

  return (
    <div className={styles.page}>
      <style>{slip ? `${PRINT_SLIP_PAGE} ${PRINT_ONLY_SHEET}` : PRINT_ONLY_SHEET}</style>

      <div className={`${styles.toolbar} ${styles.screenOnly}`}>
        <BackLink href={back} />

        <div className={styles.paperSwitch} role="group" aria-label="ขนาดกระดาษ">
          <Link
            href={`/app/auction/sales/${id}/bill`}
            className={`${styles.switchTab} ${!slip ? styles.switchTabActive : ""}`}
            aria-current={!slip ? "page" : undefined}
          >
            <FileText size={16} strokeWidth={2.2} aria-hidden="true" />
            <span>กระดาษ A4</span>
          </Link>
          <Link
            href={`/app/auction/sales/${id}/bill?paper=slip`}
            className={`${styles.switchTab} ${slip ? styles.switchTabActive : ""}`}
            aria-current={slip ? "page" : undefined}
          >
            <Receipt size={16} strokeWidth={2.2} aria-hidden="true" />
            <span>กระดาษแถบ 80 มม.</span>
          </Link>
        </div>

        <div className={styles.printWrap}>
          <PrintButton label={slip ? "พิมพ์บิลแถบ" : "พิมพ์บิล A4"} />
        </div>
      </div>

      <article className={`${styles.sheet} ${slip ? styles.slip : ""}`} aria-labelledby="bill-title">
        <div className={styles.accentBar} aria-hidden="true" />

        <div className={styles.sheetInner}>
          <header className={styles.head}>
            <div className={styles.orgBlock}>
              <FoundationOrg className={styles.org} logoClassName={styles.logo} />
            </div>

            <div className={styles.docBlock}>
              <h1 id="bill-title" className={styles.title}>
                {docTitle}
              </h1>
              <p className={styles.docNo}>
                <span>เลขที่</span>
                <strong>{sale.docNumber}</strong>
              </p>
              <span className={`${styles.statusBadge} ${paidOff ? styles.statusPaid : styles.statusDue}`}>
                {paidOff ? (
                  <CheckCircle2 size={15} strokeWidth={2.4} aria-hidden="true" />
                ) : (
                  <Clock size={15} strokeWidth={2.4} aria-hidden="true" />
                )}
                <span>{paidOff ? "ชำระครบแล้ว" : "ค้างชำระ"}</span>
              </span>
            </div>
          </header>

          <section className={styles.metaGrid} aria-label="ข้อมูลผู้ประมูลและเอกสาร">
            <div className={styles.metaCard}>
              <p className={styles.metaEyebrow}>ผู้ประมูล</p>
              <p className={styles.bidderName}>{sale.bidderName}</p>
              <div className={styles.bidderSub}>
                <span className={styles.codePill}>{sale.bidderCode}</span>
                <span className={styles.settlementText}>{settlementLabel}</span>
              </div>
            </div>

            <div className={styles.metaCard}>
              <p className={styles.metaEyebrow}>ข้อมูลเอกสาร</p>
              <dl className={styles.metaList}>
                <div className={styles.metaRow}>
                  <dt>{sale.kind === "opening" ? "ยกมา ณ วันที่" : "วันที่ประมูล"}</dt>
                  <dd>{sale.occurredOn ? thaiDay(sale.occurredOn) : "—"}</dd>
                </div>
                {showDueDate ? (
                  <div className={styles.metaRow}>
                    <dt>วันครบกำหนดชำระ</dt>
                    <dd>{thaiDay(sale.dueOn)}</dd>
                  </div>
                ) : null}
                {sale.seasonLabel ? (
                  <div className={styles.metaRow}>
                    <dt>ซีซัน</dt>
                    <dd>{sale.seasonLabel}</dd>
                  </div>
                ) : null}
                <div className={styles.metaRow}>
                  <dt>ผู้จัดทำ</dt>
                  <dd>{sale.makerName}</dd>
                </div>
              </dl>
            </div>
          </section>

          <section className={styles.itemsSection} aria-label="รายการสินค้า">
            <div className={styles.tableWrap}>
              <table className={styles.items}>
                <thead>
                  <tr>
                    <th className={styles.colIndex}>#</th>
                    <th>รายการสินค้า</th>
                    <th className={styles.num}>จำนวน</th>
                    <th className={`${styles.num} ${styles.colPrice}`}>ราคา/หน่วย</th>
                    <th className={styles.num}>รวม (บาท)</th>
                  </tr>
                </thead>
                <tbody>
                  {sale.items.length > 0 ? (
                    sale.items.map((item, idx) => (
                      <tr key={item.id}>
                        <td className={styles.colIndex}>{idx + 1}</td>
                        <td>
                          <div className={styles.itemName}>{item.description}</div>
                          {item.location ? <div className={styles.itemLoc}>{`สำหรับ ${item.location}`}</div> : null}
                          {item.note ? <div className={styles.itemNote}>{item.note}</div> : null}
                        </td>
                        <td className={styles.num}>
                          {item.quantity}
                          {item.unit ? ` ${item.unit}` : ""}
                        </td>
                        <td className={`${styles.num} ${styles.colPrice}`}>{money(item.price)}</td>
                        <td className={`${styles.num} ${styles.lineTotal}`}>{money(item.lineTotal)}</td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td className={styles.colIndex}>1</td>
                      <td>
                        <div className={styles.itemName}>ยอดค้างชำระยกมา</div>
                      </td>
                      <td className={styles.num}>1</td>
                      <td className={`${styles.num} ${styles.colPrice}`}>{money(sale.total)}</td>
                      <td className={`${styles.num} ${styles.lineTotal}`}>{money(sale.total)}</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <section className={styles.summarySplit} aria-label="สรุปยอดและการรับชำระ">
            <div className={styles.sideInfo}>
              {sale.note ? (
                <div className={styles.noteBox}>
                  <p className={styles.sideTitle}>หมายเหตุ</p>
                  <p className={styles.noteText}>{sale.note}</p>
                </div>
              ) : null}

              <div className={styles.paymentsBox}>
                <div className={styles.sideHead}>
                  <h2 className={styles.sideTitle}>การรับชำระ</h2>
                  {posted.length > 0 ? <span className={styles.countChip}>{`${posted.length} ครั้ง`}</span> : null}
                </div>
                {posted.length > 0 ? (
                  <ul className={styles.paymentList}>
                    {posted.map((payment) => (
                      <li key={payment.id} className={styles.paymentItem}>
                        <div className={styles.paymentMeta}>
                          <span className={styles.paymentDate}>{payment.paidOn ? thaiDay(payment.paidOn) : ""}</span>
                          <span className={styles.paymentMethod}>
                            {payment.method ? PAYMENT_METHOD_LABEL[payment.method] : ""}
                            {payment.docNumber ? ` · ${payment.docNumber}` : ""}
                          </span>
                        </div>
                        <span className={styles.paymentAmount}>{`${money(payment.amount ?? "0")} บาท`}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className={styles.noPayments}>ยังไม่มีรายการรับชำระ</p>
                )}
              </div>
            </div>

            <div className={styles.totalsBox}>
              <dl className={styles.totalsList}>
                <div className={styles.totalRow}>
                  <dt>ยอดขายทั้งหมด</dt>
                  <dd>{`${money(sale.total)} บาท`}</dd>
                </div>
                <div className={`${styles.totalRow} ${hasPaid ? styles.totalRowPaid : ""}`}>
                  <dt>รับชำระแล้ว</dt>
                  <dd>{`${money(sale.paid)} บาท`}</dd>
                </div>
                {hasWrittenOff ? (
                  <div className={styles.totalRow}>
                    <dt>ตัดหนี้สูญ</dt>
                    <dd>{`${money(sale.writtenOff)} บาท`}</dd>
                  </div>
                ) : null}
              </dl>

              <div className={`${styles.grandRow} ${paidOff ? styles.grandPaid : styles.grandDue}`}>
                <span className={styles.grandLabel}>ยอดคงเหลือ</span>
                <strong className={styles.grandAmount}>{`${money(sale.outstanding)} บาท`}</strong>
              </div>
            </div>
          </section>

          {!slip ? (
            <section className={styles.signGrid} aria-label="ส่วนลงลายมือชื่อ">
              <div className={styles.signBox}>
                <div className={styles.signLine} />
                <p className={styles.signName}>{`(${sale.makerName})`}</p>
                <p className={styles.signRole}>ผู้จัดทำ / ผู้รับเงิน</p>
              </div>
              <div className={styles.signBox}>
                <div className={styles.signLine} />
                <p className={styles.signName}>{`(${sale.bidderName})`}</p>
                <p className={styles.signRole}>ผู้ประมูล / ผู้รับเอกสาร</p>
              </div>
            </section>
          ) : null}
        </div>
      </article>
    </div>
  );
}
