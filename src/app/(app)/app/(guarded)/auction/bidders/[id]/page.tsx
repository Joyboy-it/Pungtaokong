import { Pencil } from "lucide-react";
import Link from "next/link";
import { withTransaction } from "@/lib/db";
import { auction } from "@/modules/auction";
import { can } from "@/modules/identity";
import { Card } from "@/ui/Card";
import { LinkButton } from "@/ui/LinkButton";
import { requirePageActor } from "../../../../guard";
import { BackLink } from "../../../BackLink";
import { money, thaiDay } from "../../../format";
import { orNotFound, requireId } from "../../access";
import { BidderActions } from "../../BidderActions";
import { BIDDER_KIND_LABEL, BUCKET_LABEL } from "../../labels";
import styles from "../../auction.module.css";

export default async function BidderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  requireId(id);
  const actor = await requirePageActor();
  const { bidder, debts } = await orNotFound(() =>
    withTransaction(async (tx) => ({
      bidder: await auction.bidders.get(tx, actor, id),
      debts: await auction.receivables.byBidder(tx, actor, id),
    })),
  );

  return (
    <>
      <BackLink href="/app/auction/bidders" />
      <h1>{bidder.name}</h1>
      <Card>
        <dl className={styles.summary}>
          <div className={styles.summaryRow}>
            <dt>รหัสผู้ประมูล</dt>
            <dd>{bidder.code}</dd>
          </div>
          <div className={styles.summaryRow}>
            <dt>ประเภท</dt>
            <dd>{BIDDER_KIND_LABEL[bidder.kind]}</dd>
          </div>
          <div className={styles.summaryRow}>
            <dt>เบอร์โทรศัพท์</dt>
            <dd>{bidder.phone ?? "ไม่มี"}</dd>
          </div>
          <div className={styles.summaryRow}>
            <dt>ยอดค้างชำระรวม</dt>
            <dd className={styles.money}>{money(debts.total)} บาท</dd>
          </div>
        </dl>
      </Card>

      {bidder.anonymized ? (
        <p className={styles.statusNote}>ลบข้อมูลส่วนตัวของผู้ประมูลคนนี้แล้ว ประวัติยอดขายและการรับเงินยังอยู่ครบ</p>
      ) : (
        <>
          {can(actor, "record.create") ? (
            <div className={styles.actions}>
              <LinkButton href={`/app/auction/bidders/${id}/edit`} icon={Pencil} variant="secondary">
                แก้ไขข้อมูล
              </LinkButton>
            </div>
          ) : null}
          {can(actor, "treasury.manage") ? (
            <BidderActions id={id} summary={`${bidder.name} (${bidder.code}) ประวัติยอดขายและการรับเงินยังอยู่ครบ`} />
          ) : null}
        </>
      )}

      <section className={styles.group}>
        <h2>ยอดที่ยังค้างชำระ</h2>
        {debts.rows.length === 0 ? (
          <p className={styles.empty}>ผู้ประมูลคนนี้ไม่มียอดค้างชำระ</p>
        ) : (
          <ul className={styles.rows}>
            {debts.rows.map((row) => (
              <li key={row.saleId} className={styles.rowItem}>
                <span className={styles.rowMain}>
                  <Link href={`/app/auction/sales/${row.saleId}`}>{row.docNumber ?? "ยอดขาย"}</Link>
                  <span className={styles.rowSub}>
                    {row.eventName ?? "ยอดขายยกมา"} · ครบกำหนด {thaiDay(row.dueOn)} · {BUCKET_LABEL[row.bucket]}
                  </span>
                </span>
                <span className={styles.amount}>{money(row.outstanding)} บาท</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
