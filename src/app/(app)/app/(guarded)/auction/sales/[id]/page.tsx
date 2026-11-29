import Decimal from "decimal.js";
import { HandCoins, Pencil, Printer, ReceiptText } from "lucide-react";
import Link from "next/link";
import { withTransaction } from "@/lib/db";
import { bangkokDate } from "@/lib/time";
import { approval } from "@/modules/approval";
import type { Action } from "@/modules/approval";
import { auction } from "@/modules/auction";
import { can, displayNames } from "@/modules/identity";
import { reversals } from "@/modules/reversals";
import { Banner } from "@/ui/Banner";
import { Card } from "@/ui/Card";
import { LinkButton } from "@/ui/LinkButton";
import { StatusBadge } from "@/ui/StatusBadge";
import { requirePageActor } from "../../../../guard";
import { BackLink } from "../../../BackLink";
import { HistoryList } from "../../../HistoryList";
import { ReversalCard } from "../../../ReversalCard";
import { money, thaiDateTime, thaiDay } from "../../../format";
import { orNotFound, requireId } from "../../access";
import { daysBetween, overdueText } from "../../dates";
import { PAYMENT_METHOD_LABEL } from "../../labels";
import { auctionActionSpecs } from "../../specs";
import styles from "../../auction.module.css";
import { FollowUps } from "./FollowUps";
import { SaleActions } from "./SaleActions";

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
  const hasDebt = new Decimal(detail.outstanding).gt(0);
  const maker = can(actor, "record.create");
  const own = detail.makerId === actor.id;
  const title = `${detail.kind === "opening" ? "ยอดขายยกมา" : "ยอดขาย"} ${detail.bidderName}`;
  const overdue = posted && !reversed && hasDebt ? daysBetween(detail.dueOn, bangkokDate(new Date())) : null;
  const specs = auctionActionSpecs({
    noun: detail.kind === "opening" ? "ยอดขายยกมา" : "ยอดขาย",
    path: detail.kind === "opening" ? "B" : "A",
    actor,
    record: detail,
    steps,
    canReverse: posted && !reversed && reversalClosed,
  });

  return (
    <>
      <BackLink href={detail.eventId ? `/app/auction/events/${detail.eventId}` : `/app/parties/${detail.bidderId}`} />
      <h1>{title}</h1>
      <p>
        <StatusBadge status={detail.status} round={detail.round} postedWord="บันทึกแล้ว" />
      </p>
      {reversed ? <Banner tone="warning">ยอดขายนี้ถูกยกเลิกแล้ว ไม่นับเป็นลูกหนี้ และรับชำระหรือตัดหนี้ต่อไม่ได้</Banner> : null}
      {requestPending ? <Banner tone="warning">มีคำขอยกเลิกยอดขายนี้ค้างอยู่ ระหว่างนี้รับชำระหรือตัดหนี้สูญไม่ได้</Banner> : null}

      <Card>
        <dl className={styles.summary}>
          {detail.docNumber ? (
            <div className={styles.summaryRow}>
              <dt>เลขที่เอกสาร</dt>
              <dd>{detail.docNumber}</dd>
            </div>
          ) : null}
          <div className={styles.summaryRow}>
            <dt>ผู้ประมูล</dt>
            <dd>
              <Link href={`/app/auction/bidders/${detail.bidderId}`}>
                {detail.bidderName} ({detail.bidderCode})
              </Link>
            </dd>
          </div>
          <div className={styles.summaryRow}>
            <dt>{detail.kind === "opening" ? "ยกมา ณ วันที่" : "รอบประมูล"}</dt>
            <dd>
              {detail.kind === "opening" ? (
                detail.asOf ? thaiDay(detail.asOf) : "ยังไม่ระบุ"
              ) : detail.eventId ? (
                <Link href={`/app/auction/events/${detail.eventId}`}>{detail.eventName}</Link>
              ) : (
                "ไม่ทราบ"
              )}
            </dd>
          </div>
          <div className={styles.summaryRow}>
            <dt>วันครบกำหนดชำระ</dt>
            <dd>
              {thaiDay(detail.dueOn)}
              {overdue !== null ? ` · ${overdueText(overdue)}` : ""}
            </dd>
          </div>
          <div className={styles.summaryRow}>
            <dt>ผู้บันทึก</dt>
            <dd>{detail.makerName}</dd>
          </div>
          {detail.kind === "sale" && detail.settlement ? (
            <div className={styles.summaryRow}>
              <dt>วิธีรับเงินตอนขาย</dt>
              <dd>{detail.settlement === "cash" ? "เงินสดเต็มจำนวน" : "ผ่อนชำระ"}</dd>
            </div>
          ) : null}
          {detail.seasonLabel ? (
            <div className={styles.summaryRow}>
              <dt>ซีซัน</dt>
              <dd>{detail.seasonLabel}</dd>
            </div>
          ) : null}
          {detail.note ? (
            <div className={styles.summaryRow}>
              <dt>หมายเหตุ</dt>
              <dd>{detail.note}</dd>
            </div>
          ) : null}
        </dl>
      </Card>

      {detail.kind === "sale" ? (
        <section className={styles.group}>
          <h2>รายการสินค้า</h2>
          {detail.items.length === 0 ? (
            <p className={styles.empty}>ยังไม่มีรายการสินค้า</p>
          ) : (
            <ul className={styles.rows}>
              {detail.items.map((item) => (
                <li key={item.id} className={styles.rowItem}>
                  <span className={styles.rowMain}>
                    {item.description}
                    {item.location ? ` · ${item.location}` : ""}
                  </span>
                  <span className={styles.amount}>
                    {item.quantity} {item.unit ?? ""} × {money(item.price)} = {money(item.lineTotal)} บาท
                  </span>
                  {item.note ? <span className={styles.statusNote}>{item.note}</span> : null}
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}

      <section className={styles.group}>
        <h2>ยอดเงิน</h2>
        <Card>
          <dl className={styles.summary}>
            <div className={styles.summaryRow}>
              <dt>ยอดขาย</dt>
              <dd>{money(detail.total)} บาท</dd>
            </div>
            <div className={styles.summaryRow}>
              <dt>รับชำระแล้ว</dt>
              <dd>{money(detail.paid)} บาท</dd>
            </div>
            <div className={styles.summaryRow}>
              <dt>ตัดหนี้สูญแล้ว</dt>
              <dd>{money(detail.writtenOff)} บาท</dd>
            </div>
            <div className={styles.summaryRow}>
              <dt>ยอดค้างชำระ</dt>
              <dd className={styles.money}>{money(detail.outstanding)} บาท</dd>
            </div>
          </dl>
        </Card>
      </section>

      <div className={styles.actions}>
        {posted && !reversed ? (
          <LinkButton href={`/app/auction/sales/${id}/bill`} icon={Printer} variant="secondary">
            พิมพ์บิล
          </LinkButton>
        ) : null}
        {detail.status === "draft" && own && maker ? (
          <LinkButton href={`/app/auction/sales/${id}/edit`} icon={Pencil}>
            แก้ไขร่างและส่งตรวจสอบ
          </LinkButton>
        ) : null}
        {open && hasDebt && maker ? (
          <LinkButton href={`/app/auction/sales/${id}/pay`} icon={HandCoins}>
            รับชำระ
          </LinkButton>
        ) : null}
        {open && hasDebt && maker ? (
          <LinkButton href={`/app/auction/write-offs/new?sale=${id}`} icon={ReceiptText} variant="secondary">
            ตัดหนี้สูญ
          </LinkButton>
        ) : null}
      </div>
      <SaleActions id={id} specs={specs} summary={`ของ ${detail.bidderName} รวม ${money(detail.total)} บาท`} />

      {reversal ? (
        <section className={styles.group}>
          <ReversalCard
            reversal={reversal}
            actor={actor}
            subject={`ของยอดขาย ${detail.bidderName}`}
            makerName={names.get(reversal.makerId) ?? "ไม่ทราบชื่อ"}
            steps={reversalSteps}
          />
        </section>
      ) : null}

      <section className={styles.group}>
        <h2>การรับชำระ</h2>
        {payments.rows.length === 0 ? (
          <p className={styles.empty}>ยังไม่มีการรับชำระ</p>
        ) : (
          <ul className={styles.rows}>
            {payments.rows.map((row) => (
              <li key={row.id} className={styles.rowItem}>
                <span className={styles.rowMain}>
                  <Link href={row.status === "draft" && row.makerId === actor.id ? `/app/auction/payments/${row.id}/edit` : `/app/auction/payments/${row.id}`}>
                    {row.docNumber ?? "ร่างรับชำระ"}
                  </Link>
                  <span className={styles.rowSub}>
                    {row.paidOn ? thaiDay(row.paidOn) : "ยังไม่ระบุวันที่"}
                    {row.method ? ` · ${PAYMENT_METHOD_LABEL[row.method]}` : ""} · โดย {row.makerName}
                  </span>
                  <StatusBadge status={row.status} round={row.round} postedWord="รับเงินแล้ว" />
                </span>
                {row.amount ? <span className={styles.amount}>{money(row.amount)} บาท</span> : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={styles.group}>
        <h2>หนี้สูญ</h2>
        {writeOffs.rows.length === 0 ? (
          <p className={styles.empty}>ยังไม่มีการตัดหนี้สูญ</p>
        ) : (
          <ul className={styles.rows}>
            {writeOffs.rows.map((row) => (
              <li key={row.id} className={styles.rowItem}>
                <span className={styles.rowMain}>
                  <Link href={`/app/auction/write-offs/${row.id}`}>{row.docNumber ?? "ร่างตัดหนี้สูญ"}</Link>
                  <span className={styles.rowSub}>
                    {row.reason} · โดย {row.makerName}
                  </span>
                  <StatusBadge status={row.status} round={row.round} postedWord="ตัดหนี้แล้ว" />
                </span>
                <span className={styles.amount}>{money(row.amount)} บาท</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {posted ? (
        <section className={styles.group}>
          <h2>บันทึกการติดตาม</h2>
          {followUps.length === 0 ? (
            <p className={styles.empty}>ยังไม่เคยติดตามยอดนี้</p>
          ) : (
            <ul className={styles.rows}>
              {followUps.map((row) => (
                <li key={row.id} className={styles.rowItem}>
                  <span className={styles.rowMain}>
                    {row.note}
                    <span className={styles.rowSub}>
                      {row.createdByName} · {thaiDateTime(row.createdAt)}
                      {row.promisedOn ? ` · นัดชำระ ${thaiDay(row.promisedOn)}` : ""}
                      {row.assignee ? ` · ผู้ติดตาม ${row.assignee}` : ""}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
          {open && hasDebt && (maker || can(actor, "record.review") || can(actor, "record.approve") || can(actor, "record.post")) ? (
            <FollowUps saleId={id} />
          ) : null}
        </section>
      ) : null}

      <section className={styles.group}>
        <h2>ประวัติการดำเนินการ</h2>
        <HistoryList
          entries={detail.history.map((h) => ({
            actorName: h.actorName,
            action: h.action as Action,
            at: h.at,
            reason: h.reason,
          }))}
        />
      </section>
    </>
  );
}