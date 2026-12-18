import Decimal from "decimal.js";
import {
  BadgeCheck,
  Banknote,
  CalendarClock,
  ClipboardList,
  FileText,
  Gavel,
  HandCoins,
  History,
  MessageSquareText,
  Package,
  Pencil,
  Printer,
  ReceiptText,
  WalletCards,
} from "lucide-react";
import Link from "next/link";
import { withTransaction } from "@/lib/db";
import { bangkokDate } from "@/lib/time";
import { approval } from "@/modules/approval";
import type { Action } from "@/modules/approval";
import { auction } from "@/modules/auction";
import { can, displayNames } from "@/modules/identity";
import { reversals } from "@/modules/reversals";
import { Banner } from "@/ui/Banner";
import { LinkButton } from "@/ui/LinkButton";
import { StatusBadge } from "@/ui/StatusBadge";
import { requirePageActor } from "../../../../guard";
import { HistoryList } from "../../../HistoryList";
import { PageHead } from "../../../PageHead";
import { ReversalCard } from "../../../ReversalCard";
import { money, thaiDateTime, thaiDay } from "../../../format";
import { orNotFound, requireId } from "../../access";
import { daysBetween, overdueText } from "../../dates";
import { PAYMENT_METHOD_LABEL } from "../../labels";
import { auctionActionSpecs } from "../../specs";
import { FollowUps } from "./FollowUps";
import { SaleActions } from "./SaleActions";
import styles from "./sale-detail.module.css";

const SALE = "auction_sale";

export default async function SaleDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  requireId(id);
  const actor = await requirePageActor();

  const data = await orNotFound(() =>
    withTransaction(async (tx) => {
      const detail = await auction.sales.get(tx, actor, id);
      const [payments, writeOffs, followUps] = await Promise.all([
        auction.payments.list(tx, actor, { saleId: id }),
        auction.writeOffs.list(tx, actor, { saleId: id }),
        detail.status === "posted" ? auction.followUps.list(tx, actor, id) : Promise.resolve([]),
      ]);
      const requests = await reversals.list(tx, { sourceType: SALE, sourceId: id });
      const reversal = requests.at(-1) ?? null;
      const reversalSteps = reversal ? await approval.historyOf(tx, "reversal", reversal.id) : [];
      const steps = await approval.historyOf(tx, SALE, id);
      const names = await displayNames(tx, [reversal?.makerId ?? detail.makerId]);
      return { detail, payments, writeOffs, followUps, reversal, reversalSteps, steps, names };
    }),
  );
  const { detail, payments, writeOffs, followUps, reversal, reversalSteps, steps, names } = data;

  const reversalClosed = !reversal || reversal.status === "rejected" || reversal.status === "cancelled";
  const posted = detail.status === "posted";
  const reversed = detail.reversed;
  const requestPending = posted && !reversed && !reversalClosed;
  const open = posted && !reversed && !requestPending;
  const totalDec = new Decimal(detail.total);
  const paidDec = new Decimal(detail.paid);
  const writtenOffDec = new Decimal(detail.writtenOff);
  const outstandingDec = new Decimal(detail.outstanding);
  const hasDebt = outstandingDec.gt(0);
  const maker = can(actor, "record.create");
  const own = detail.makerId === actor.id;
  const isOpening = detail.kind === "opening";
  const isCash = !isOpening && detail.settlement === "cash";
  const title = `${isOpening ? "ยอดขายยกมา" : "ยอดขาย"} ${detail.bidderName}`;
  const overdue = posted && !reversed && hasDebt ? daysBetween(detail.dueOn, bangkokDate(new Date())) : null;
  const specs = auctionActionSpecs({
    noun: isOpening ? "ยอดขายยกมา" : "ยอดขาย",
    path: isOpening ? "B" : "A",
    actor,
    record: detail,
    steps,
    canReverse: posted && !reversed && reversalClosed,
  });

  const paidPct = totalDec.gt(0) ? Decimal.min(100, paidDec.div(totalDec).mul(100)).toNumber() : 0;
  const writeOffPct = totalDec.gt(0) ? Decimal.min(100 - paidPct, writtenOffDec.div(totalDec).mul(100)).toNumber() : 0;
  const settledPct = Math.round(paidPct + writeOffPct);

  const canPrint = posted && !reversed;
  const canEditDraft = detail.status === "draft" && own && maker;
  const canPayOrWriteOff = open && hasDebt && maker;
  const hasAnyAction = canPrint || canEditDraft || canPayOrWriteOff || specs.length > 0;
  const canFollowUp =
    open && hasDebt && (maker || can(actor, "record.review") || can(actor, "record.approve") || can(actor, "record.post"));

  return (
    <div className={styles.page}>
      <PageHead
        backHref="/app/auction"
        title={title}
        description={
          <span className={styles.headMeta}>
            <StatusBadge status={detail.status} round={detail.round} postedWord="บันทึกแล้ว" />
            {detail.docNumber ? <span className={styles.docChip}>{detail.docNumber}</span> : null}
            <span className={`${styles.kindPill} ${isOpening ? styles.kindOpening : isCash ? styles.kindCash : styles.kindInstallment}`}>
              {isOpening ? (
                <>
                  <History size={13} strokeWidth={2.2} aria-hidden="true" />
                  <span>ยอดขายยกมา</span>
                </>
              ) : isCash ? (
                <>
                  <Banknote size={13} strokeWidth={2.2} aria-hidden="true" />
                  <span>เงินสดเต็มจำนวน</span>
                </>
              ) : (
                <>
                  <CalendarClock size={13} strokeWidth={2.2} aria-hidden="true" />
                  <span>ผ่อนชำระ</span>
                </>
              )}
            </span>
          </span>
        }
      />

      {reversed ? <Banner tone="warning">ยอดขายนี้ถูกยกเลิกแล้ว ไม่นับเป็นลูกหนี้ และรับชำระหรือตัดหนี้ต่อไม่ได้</Banner> : null}
      {requestPending ? <Banner tone="warning">มีคำขอยกเลิกยอดขายนี้ค้างอยู่ ระหว่างนี้รับชำระหรือตัดหนี้สูญไม่ได้</Banner> : null}

      {/* การ์ดสรุปยอดเงิน 4 ใบ + แถบความคืบหน้าการชำระ */}
      <section className={styles.kpiPanel} aria-label="สรุปยอดเงิน">
        <div className={styles.kpiGrid}>
          <div className={styles.kpiCard}>
            <span className={`${styles.kpiIcon} ${styles.kpiIconAmber}`} aria-hidden="true">
              <Gavel size={20} strokeWidth={2} />
            </span>
            <div className={styles.kpiBody}>
              <span className={styles.kpiLabel}>ยอดขาย</span>
              <strong className={styles.kpiValue}>{`${money(detail.total)} บาท`}</strong>
            </div>
          </div>

          <div className={styles.kpiCard}>
            <span className={`${styles.kpiIcon} ${styles.kpiIconGreen}`} aria-hidden="true">
              <BadgeCheck size={20} strokeWidth={2} />
            </span>
            <div className={styles.kpiBody}>
              <span className={styles.kpiLabel}>รับชำระแล้ว</span>
              <strong className={styles.kpiValue}>{`${money(detail.paid)} บาท`}</strong>
            </div>
          </div>

          <div className={styles.kpiCard}>
            <span className={`${styles.kpiIcon} ${styles.kpiIconSlate}`} aria-hidden="true">
              <ReceiptText size={20} strokeWidth={2} />
            </span>
            <div className={styles.kpiBody}>
              <span className={styles.kpiLabel}>ตัดหนี้สูญแล้ว</span>
              <strong className={styles.kpiValue}>{`${money(detail.writtenOff)} บาท`}</strong>
            </div>
          </div>

          <div className={`${styles.kpiCard} ${hasDebt ? styles.kpiCardDebt : styles.kpiCardClear}`}>
            <span className={`${styles.kpiIcon} ${hasDebt ? styles.kpiIconRose : styles.kpiIconGreen}`} aria-hidden="true">
              <WalletCards size={20} strokeWidth={2} />
            </span>
            <div className={styles.kpiBody}>
              <span className={styles.kpiLabel}>ยอดค้างชำระ</span>
              <strong className={`${styles.kpiValue} ${hasDebt ? styles.kpiValueDebt : styles.kpiValueClear}`}>
                {`${money(detail.outstanding)} บาท`}
              </strong>
            </div>
          </div>
        </div>

        {posted && !reversed && totalDec.gt(0) ? (
          <div className={styles.progressBarWrap}>
            <div className={styles.progressTop}>
              <span>{hasDebt ? "ความคืบหน้าการรับชำระ" : "ชำระครบถ้วนแล้ว"}</span>
              <span>{`${settledPct}% ของยอดขาย`}</span>
            </div>
            <div className={styles.progressTrack} aria-hidden="true">
              {paidPct > 0 ? <span className={styles.progressPaid} style={{ width: `${paidPct}%` }} /> : null}
              {writeOffPct > 0 ? <span className={styles.progressWriteOff} style={{ width: `${writeOffPct}%` }} /> : null}
            </div>
          </div>
        ) : null}
      </section>

      {/* แถบปุ่มดำเนินการ */}
      {hasAnyAction ? (
        <div className={styles.actionBar}>
          <div className={styles.actionGroup}>
            {canEditDraft ? (
              <LinkButton href={`/app/auction/sales/${id}/edit`} icon={Pencil}>
                แก้ไขร่างและบันทึก
              </LinkButton>
            ) : null}
            {canPayOrWriteOff ? (
              <LinkButton href={`/app/auction/sales/${id}/pay`} icon={HandCoins}>
                รับชำระ
              </LinkButton>
            ) : null}
            {canPrint ? (
              <LinkButton href={`/app/auction/sales/${id}/bill`} icon={Printer} variant="secondary">
                พิมพ์บิล
              </LinkButton>
            ) : null}
            {canPayOrWriteOff ? (
              <LinkButton href={`/app/auction/write-offs/new?sale=${id}`} icon={ReceiptText} variant="secondary">
                ตัดหนี้สูญ
              </LinkButton>
            ) : null}
          </div>
          {specs.length > 0 ? (
            <div className={styles.actionGroup}>
              <SaleActions id={id} specs={specs} summary={`ของ ${detail.bidderName} รวม ${money(detail.total)} บาท`} />
            </div>
          ) : null}
        </div>
      ) : null}

      {reversal ? (
        <ReversalCard
          reversal={reversal}
          actor={actor}
          subject={`ของยอดขาย ${detail.bidderName}`}
          makerName={names.get(reversal.makerId) ?? "ไม่ทราบชื่อ"}
          steps={reversalSteps}
        />
      ) : null}

      {/* เนื้อหาหลัก 2 คอลัมน์ */}
      <div className={styles.mainGrid}>
        <div className={styles.colStack}>
          {/* ข้อมูลเอกสารและผู้ประมูล */}
          <section className={styles.sectionCard} aria-labelledby="sale-overview-heading">
            <div className={styles.sectionHead}>
              <div className={styles.sectionTitleGroup}>
                <span className={`${styles.sectionIcon} ${styles.secIconAmber}`} aria-hidden="true">
                  <FileText size={16} strokeWidth={2.2} />
                </span>
                <h2 id="sale-overview-heading" className={styles.sectionTitle}>
                  ข้อมูลรายการ
                </h2>
              </div>
            </div>
            <div className={styles.sectionBody}>
              <dl className={styles.infoGrid}>
                {detail.docNumber ? (
                  <div className={styles.infoItem}>
                    <dt>เลขที่เอกสาร</dt>
                    <dd>{detail.docNumber}</dd>
                  </div>
                ) : null}
                <div className={styles.infoItem}>
                  <dt>ผู้ประมูล</dt>
                  <dd>
                    <Link href={`/app/parties/${detail.bidderId}`} className={styles.bidderLink}>
                      {detail.bidderName}
                    </Link>
                    <span className={styles.bidderCode}>({detail.bidderCode})</span>
                  </dd>
                </div>
                <div className={styles.infoItem}>
                  <dt>{isOpening ? "ยกมา ณ วันที่" : "วันที่ประมูล"}</dt>
                  <dd>
                    {isOpening ? (detail.asOf ? thaiDay(detail.asOf) : "ยังไม่ระบุ") : detail.heldOn ? thaiDay(detail.heldOn) : "ไม่ทราบ"}
                  </dd>
                </div>
                <div className={styles.infoItem}>
                  <dt>วันครบกำหนดชำระ</dt>
                  <dd>
                    <span>{thaiDay(detail.dueOn)}</span>
                    {overdue !== null ? (
                      <span
                        className={`${styles.overdueTag} ${
                          overdue <= 0 ? styles.overdueOk : overdue > 30 ? styles.overdueBad : styles.overdueLate
                        }`}
                      >
                        {overdueText(overdue)}
                      </span>
                    ) : null}
                  </dd>
                </div>
                <div className={styles.infoItem}>
                  <dt>ผู้บันทึก</dt>
                  <dd>{detail.makerName}</dd>
                </div>
                {detail.kind === "sale" && detail.settlement ? (
                  <div className={styles.infoItem}>
                    <dt>วิธีรับเงินตอนขาย</dt>
                    <dd>{detail.settlement === "cash" ? "เงินสดเต็มจำนวน" : "ผ่อนชำระ"}</dd>
                  </div>
                ) : null}
                {detail.seasonLabel ? (
                  <div className={styles.infoItem}>
                    <dt>ซีซัน</dt>
                    <dd>{detail.seasonLabel}</dd>
                  </div>
                ) : null}
                {detail.note ? (
                  <div className={`${styles.infoItem} ${styles.infoWide}`}>
                    <dt>หมายเหตุ</dt>
                    <dd>{detail.note}</dd>
                  </div>
                ) : null}
              </dl>
            </div>
          </section>

          {/* รายการสินค้า */}
          {detail.kind === "sale" ? (
            <section className={styles.sectionCard} aria-labelledby="sale-items-heading">
              <div className={styles.sectionHead}>
                <div className={styles.sectionTitleGroup}>
                  <span className={`${styles.sectionIcon} ${styles.secIconBlue}`} aria-hidden="true">
                    <Package size={16} strokeWidth={2.2} />
                  </span>
                  <h2 id="sale-items-heading" className={styles.sectionTitle}>
                    รายการสินค้า
                  </h2>
                </div>
                <span className={styles.sectionChip}>{`${detail.items.length} รายการ`}</span>
              </div>
              {detail.items.length === 0 ? (
                <p className={styles.emptyNote}>ยังไม่มีรายการสินค้า</p>
              ) : (
                <>
                  <ul className={styles.itemList}>
                    {detail.items.map((item) => (
                      <li key={item.id} className={styles.itemRow}>
                        <span className={styles.itemMain}>
                          <span className={styles.itemTitle}>
                            {item.description}
                            {item.location ? <span className={styles.itemLoc}>{item.location}</span> : null}
                          </span>
                          {item.note ? <span className={styles.itemNote}>{item.note}</span> : null}
                        </span>
                        <span className={styles.itemPricing}>
                          <span className={styles.itemTotal}>{`${money(item.lineTotal)} บาท`}</span>
                          <span className={styles.itemCalc}>
                            {`${item.quantity} ${item.unit ?? ""} × ${money(item.price)}`}
                          </span>
                        </span>
                      </li>
                    ))}
                  </ul>
                  <div className={styles.itemFoot}>
                    <span>รวมทั้งสิ้น</span>
                    <span>{`${money(detail.total)} บาท`}</span>
                  </div>
                </>
              )}
            </section>
          ) : null}

          {/* การรับชำระ */}
          <section className={styles.sectionCard} aria-labelledby="sale-payments-heading">
            <div className={styles.sectionHead}>
              <div className={styles.sectionTitleGroup}>
                <span className={`${styles.sectionIcon} ${styles.secIconGreen}`} aria-hidden="true">
                  <Banknote size={16} strokeWidth={2.2} />
                </span>
                <h2 id="sale-payments-heading" className={styles.sectionTitle}>
                  การรับชำระ
                </h2>
              </div>
              <span className={styles.sectionChip}>{`${payments.rows.length} รายการ`}</span>
            </div>
            {payments.rows.length === 0 ? (
              <p className={styles.emptyNote}>ยังไม่มีการรับชำระ</p>
            ) : (
              <ul className={styles.recordList}>
                {payments.rows.map((row) => (
                  <li key={row.id} className={styles.recordRow}>
                    <span className={styles.recordMain}>
                      <span className={styles.recordHead}>
                        <Link
                          href={row.status === "draft" && row.makerId === actor.id ? `/app/auction/payments/${row.id}/edit` : `/app/auction/payments/${row.id}`}
                          className={styles.recordLink}
                        >
                          {row.docNumber ?? "ร่างรับชำระ"}
                        </Link>
                        <StatusBadge status={row.status} round={row.round} postedWord="รับเงินแล้ว" />
                      </span>
                      <span className={styles.recordSub}>
                        {row.paidOn ? thaiDay(row.paidOn) : "ยังไม่ระบุวันที่"}
                        {row.method ? ` · ${PAYMENT_METHOD_LABEL[row.method]}` : ""} · โดย {row.makerName}
                      </span>
                    </span>
                    {row.amount ? <span className={styles.recordAmount}>{`${money(row.amount)} บาท`}</span> : null}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* หนี้สูญ */}
          <section className={styles.sectionCard} aria-labelledby="sale-writeoffs-heading">
            <div className={styles.sectionHead}>
              <div className={styles.sectionTitleGroup}>
                <span className={`${styles.sectionIcon} ${styles.secIconRose}`} aria-hidden="true">
                  <ReceiptText size={16} strokeWidth={2.2} />
                </span>
                <h2 id="sale-writeoffs-heading" className={styles.sectionTitle}>
                  หนี้สูญ
                </h2>
              </div>
              <span className={styles.sectionChip}>{`${writeOffs.rows.length} รายการ`}</span>
            </div>
            {writeOffs.rows.length === 0 ? (
              <p className={styles.emptyNote}>ยังไม่มีการตัดหนี้สูญ</p>
            ) : (
              <ul className={styles.recordList}>
                {writeOffs.rows.map((row) => (
                  <li key={row.id} className={styles.recordRow}>
                    <span className={styles.recordMain}>
                      <span className={styles.recordHead}>
                        <Link href={`/app/auction/write-offs/${row.id}`} className={styles.recordLink}>
                          {row.docNumber ?? "ร่างตัดหนี้สูญ"}
                        </Link>
                        <StatusBadge status={row.status} round={row.round} postedWord="ตัดหนี้แล้ว" />
                      </span>
                      <span className={styles.recordSub}>
                        {row.reason} · โดย {row.makerName}
                      </span>
                    </span>
                    <span className={styles.recordAmount}>{`${money(row.amount)} บาท`}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {/* คอลัมน์ขวา: บันทึกการติดตาม + ประวัติ */}
        <div className={styles.colStack}>
          {posted ? (
            <section className={styles.sectionCard} aria-labelledby="sale-followups-heading">
              <div className={styles.sectionHead}>
                <div className={styles.sectionTitleGroup}>
                  <span className={`${styles.sectionIcon} ${styles.secIconViolet}`} aria-hidden="true">
                    <MessageSquareText size={16} strokeWidth={2.2} />
                  </span>
                  <h2 id="sale-followups-heading" className={styles.sectionTitle}>
                    บันทึกการติดตาม
                  </h2>
                </div>
                <span className={styles.sectionChip}>{`${followUps.length} ครั้ง`}</span>
              </div>
              <div className={styles.sectionBody}>
                {followUps.length === 0 ? (
                  <p className={styles.emptyInline}>ยังไม่เคยติดตามยอดนี้</p>
                ) : (
                  <ul className={styles.followList}>
                    {followUps.map((row) => (
                      <li key={row.id} className={styles.followItem}>
                        <p className={styles.followNote}>{row.note}</p>
                        <div className={styles.followMeta}>
                          <span>{`${row.createdByName} · ${thaiDateTime(row.createdAt)}`}</span>
                          {row.promisedOn ? <span className={styles.followTag}>{`นัดชำระ ${thaiDay(row.promisedOn)}`}</span> : null}
                          {row.assignee ? <span className={styles.followTag}>{`ผู้ติดตาม ${row.assignee}`}</span> : null}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
                {canFollowUp ? (
                  <div className={followUps.length > 0 ? styles.followFormWrap : undefined}>
                    <FollowUps saleId={id} />
                  </div>
                ) : null}
              </div>
            </section>
          ) : null}

          <section className={styles.sectionCard} aria-labelledby="sale-history-heading">
            <div className={styles.sectionHead}>
              <div className={styles.sectionTitleGroup}>
                <span className={`${styles.sectionIcon} ${styles.secIconSlate}`} aria-hidden="true">
                  <ClipboardList size={16} strokeWidth={2.2} />
                </span>
                <h2 id="sale-history-heading" className={styles.sectionTitle}>
                  ประวัติการดำเนินการ
                </h2>
              </div>
            </div>
            <div className={styles.sectionBody}>
              <HistoryList
                entries={detail.history.map((h) => ({
                  actorName: h.actorName,
                  action: h.action as Action,
                  at: h.at,
                  reason: h.reason,
                }))}
              />
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
