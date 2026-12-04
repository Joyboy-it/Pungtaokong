import { Pencil } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { withTransaction } from "@/lib/db";
import { auction } from "@/modules/auction";
import { PartyError, party } from "@/modules/parties";
import { can } from "@/modules/identity";
import { Card } from "@/ui/Card";
import { LinkButton } from "@/ui/LinkButton";
import { requirePageActor } from "../../../guard";
import { BackLink } from "../../BackLink";
import { money, thaiDay } from "../../format";
import { requireId } from "../../auction/access";
import { BIDDER_KIND_LABEL, BUCKET_LABEL } from "../../auction/labels";
import styles from "../../auction/auction.module.css";
import { PartyActions } from "../PartyActions";

export default async function PartyDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  requireId(id);
  const actor = await requirePageActor();
  const { person, debts } = await (async () => {
    try {
      return await withTransaction(async (tx) => ({
        person: await party.get(tx, actor, id),
        debts: await auction.receivables.byBidder(tx, actor, id),
      }));
    } catch (error) {
      if (error instanceof PartyError && (error.code === "NOT_FOUND" || error.code === "FORBIDDEN")) notFound();
      throw error;
    }
  })();

  return (
    <>
      <BackLink href="/app/parties" />
      <h1>{person.name}</h1>
      <Card>
        <dl className={styles.summary}>
          <div className={styles.summaryRow}>
            <dt>รหัส</dt>
            <dd>{person.code}</dd>
          </div>
          <div className={styles.summaryRow}>
            <dt>ประเภท</dt>
            <dd>{BIDDER_KIND_LABEL[person.kind]}</dd>
          </div>
          <div className={styles.summaryRow}>
            <dt>เบอร์โทรศัพท์</dt>
            <dd>{person.phone ?? "ไม่มี"}</dd>
          </div>
          <div className={styles.summaryRow}>
            <dt>บทบาท</dt>
            <dd>{[person.bidder ? "ผู้ประมูล" : null, person.donor ? "ผู้บริจาค" : null].filter(Boolean).join(" ") || "ยังไม่มีรายการ"}</dd>
          </div>
          <div className={styles.summaryRow}>
            <dt>ยอดค้างชำระรวม</dt>
            <dd className={styles.money}>{money(debts.total)} บาท</dd>
          </div>
        </dl>
      </Card>
      {person.anonymized ? (
        <p className={styles.statusNote}>ลบข้อมูลส่วนตัวของบุคคลนี้แล้ว ประวัติยอดขายและการรับเงินที่ลงบัญชีแล้วไม่เปลี่ยน</p>
      ) : (
        <>
          {can(actor, "record.create") ? (
            <div className={styles.actions}>
              <LinkButton href={`/app/parties/${id}/edit`} icon={Pencil} variant="secondary">
                แก้ไขข้อมูล
              </LinkButton>
            </div>
          ) : null}
          {can(actor, "treasury.manage") ? <PartyActions id={id} summary={`${person.name} (${person.code}) รายการที่ลงบัญชีแล้วไม่เปลี่ยนชื่อ`} /> : null}
        </>
      )}
      <section className={styles.group}>
        <h2>ยอดที่ยังค้างชำระ</h2>
        {debts.rows.length === 0 ? (
          <p className={styles.empty}>บุคคลนี้ไม่มียอดค้างชำระ</p>
        ) : (
          <ul className={styles.rows}>
            {debts.rows.map((row) => (
              <li key={row.saleId} className={styles.rowItem}>
                <span className={styles.rowMain}>
                  <Link href={`/app/auction/sales/${row.saleId}`}>{row.docNumber ?? "ยอดขาย"}</Link>
                  <span className={styles.rowSub}>
                    {row.heldOn ? thaiDay(row.heldOn) : "ยอดขายยกมา"} · ครบกำหนด {thaiDay(row.dueOn)} · {BUCKET_LABEL[row.bucket]}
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
