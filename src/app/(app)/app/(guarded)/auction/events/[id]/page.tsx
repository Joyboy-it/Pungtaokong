import { ArrowLeft, ArrowRight, HandCoins, Pencil } from "lucide-react";
import { withTransaction } from "@/lib/db";
import { auction } from "@/modules/auction";
import { can } from "@/modules/identity";
import { Card } from "@/ui/Card";
import { LinkButton } from "@/ui/LinkButton";
import { ListRow } from "@/ui/ListRow";
import { StatusBadge } from "@/ui/StatusBadge";
import { requirePageActor } from "../../../../guard";
import { BackLink } from "../../../BackLink";
import { money, thaiDay } from "../../../format";
import { orNotFound, requireId } from "../../access";
import styles from "../../auction.module.css";

const PAGE_SIZE = 10;

export default async function EventDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ page?: string | string[] }>;
}) {
  const { id } = await params;
  requireId(id);
  const actor = await requirePageActor();
  const raw = (await searchParams).page;
  const page = Math.max(1, Math.floor(Number(Array.isArray(raw) ? raw[0] : raw)) || 1);

  const { event, summary, sales } = await orNotFound(() =>
    withTransaction(async (tx) => ({
      event: await auction.events.get(tx, actor, id),
      summary: await auction.events.summary(tx, actor, id),
      sales: await auction.sales.list(tx, actor, { eventId: id, page }),
    })),
  );
  const pages = Math.max(1, Math.ceil(sales.total / PAGE_SIZE));
  const maker = can(actor, "record.create");

  return (
    <>
      <BackLink href="/app/auction" />
      <h1>{event.name}</h1>
      <Card>
        <dl className={styles.summary}>
          <div className={styles.summaryRow}>
            <dt>เลขที่</dt>
            <dd>{event.docNumber}</dd>
          </div>
          <div className={styles.summaryRow}>
            <dt>วันที่ประมูล</dt>
            <dd>{thaiDay(event.heldOn)}</dd>
          </div>
          {event.place ? (
            <div className={styles.summaryRow}>
              <dt>สถานที่</dt>
              <dd>{event.place}</dd>
            </div>
          ) : null}
          {event.responsible ? (
            <div className={styles.summaryRow}>
              <dt>ผู้รับผิดชอบ</dt>
              <dd>{event.responsible}</dd>
            </div>
          ) : null}
          {event.note ? (
            <div className={styles.summaryRow}>
              <dt>หมายเหตุ</dt>
              <dd>{event.note}</dd>
            </div>
          ) : null}
        </dl>
      </Card>

      <section className={styles.group}>
        <h2>สรุปของรอบนี้</h2>
        <Card>
          <dl className={styles.summary}>
            <div className={styles.summaryRow}>
              <dt>ยอดขายที่บันทึกแล้ว ({summary.saleCount} รายการ)</dt>
              <dd>{money(summary.salesTotal)} บาท</dd>
            </div>
            <div className={styles.summaryRow}>
              <dt>รับชำระแล้ว</dt>
              <dd>{money(summary.paidTotal)} บาท</dd>
            </div>
            <div className={styles.summaryRow}>
              <dt>ตัดหนี้สูญแล้ว</dt>
              <dd>{money(summary.writtenOffTotal)} บาท</dd>
            </div>
            <div className={styles.summaryRow}>
              <dt>ยอดค้างชำระ</dt>
              <dd className={styles.money}>{money(summary.outstanding)} บาท</dd>
            </div>
          </dl>
        </Card>
      </section>

      <div className={styles.actions}>
        {maker ? (
          <LinkButton href={`/app/auction/sales/new?event=${id}`} icon={HandCoins}>
            เพิ่มยอดขาย
          </LinkButton>
        ) : null}
        {maker ? (
          <LinkButton href={`/app/auction/events/${id}/edit`} icon={Pencil} variant="secondary">
            แก้ไขรอบประมูล
          </LinkButton>
        ) : null}
      </div>

      <section className={styles.group}>
        <h2>ยอดขายของรอบนี้</h2>
        {sales.rows.length === 0 ? (
          <p className={styles.empty}>ยังไม่มียอดขายในรอบนี้</p>
        ) : (
          <div className={styles.list}>
            {sales.rows.map((row) => (
              <ListRow
                key={row.id}
                href={row.status === "draft" && row.makerId === actor.id ? `/app/auction/sales/${row.id}/edit` : `/app/auction/sales/${row.id}`}
                title={row.bidderName}
                subtitle={`${row.bidderCode} · ครบกำหนด ${thaiDay(row.dueOn)}`}
                amount={row.total === "0.00" ? undefined : money(row.total)}
                badge={<StatusBadge status={row.status} round={row.round} postedWord="บันทึกแล้ว" />}
              />
            ))}
          </div>
        )}
        {sales.total > PAGE_SIZE ? (
          <nav className={styles.pager} aria-label="เลือกหน้ารายการ">
            {page > 1 ? (
              <LinkButton variant="secondary" icon={ArrowLeft} href={`/app/auction/events/${id}${page - 1 > 1 ? `?page=${page - 1}` : ""}`}>
                ก่อนหน้า
              </LinkButton>
            ) : null}
            <p className={styles.pageInfo}>{`หน้า ${page} จาก ${pages}`}</p>
            {page < pages ? (
              <LinkButton variant="secondary" icon={ArrowRight} href={`/app/auction/events/${id}?page=${page + 1}`}>
                ถัดไป
              </LinkButton>
            ) : null}
          </nav>
        ) : null}
      </section>
    </>
  );
}
