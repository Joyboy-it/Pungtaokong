import { Clock, OctagonAlert, TriangleAlert, X } from "lucide-react";
import Link from "next/link";
import { z } from "zod";
import { withTransaction } from "@/lib/db";
import { bangkokDate } from "@/lib/time";
import { AGING_BUCKETS, auction } from "@/modules/auction";
import type { AgingBucket } from "@/modules/auction";
import { Banner } from "@/ui/Banner";
import { LinkButton } from "@/ui/LinkButton";
import { requirePageActor } from "../../../guard";
import { BackLink } from "../../BackLink";
import { money, thaiDay } from "../../format";
import { canSeeIncome } from "../access";
import { daysBetween, overdueText } from "../dates";
import { BUCKET_LABEL } from "../labels";
import styles from "../auction.module.css";
import table from "./receivables.module.css";

type Query = { bucket?: string | string[]; bidder?: string | string[] };
const first = (value: string | string[] | undefined): string => (Array.isArray(value) ? (value[0] ?? "") : (value ?? ""));

/** ไอคอนคู่กับคำของกลุ่มอายุหนี้ ไม่ใช้สีอย่างเดียว */
function BucketBadge({ bucket }: { bucket: AgingBucket }) {
  const Icon = bucket === "not_due" ? Clock : bucket === "over_60" || bucket === "d31_60" ? OctagonAlert : TriangleAlert;
  const tone = bucket === "not_due" ? styles.bucketOk : bucket === "over_60" || bucket === "d31_60" ? styles.bucketBad : styles.bucketLate;
  return (
    <span className={`${styles.bucket} ${tone}`}>
      <Icon size={18} strokeWidth={2} aria-hidden="true" />
      {BUCKET_LABEL[bucket]}
    </span>
  );
}

export default async function ReceivablesPage({ searchParams }: { searchParams: Promise<Query> }) {
  const actor = await requirePageActor();
  if (!canSeeIncome(actor)) {
    return (
      <>
        <BackLink href="/app/auction" />
        <h1>ลูกหนี้ค้างชำระ</h1>
        <Banner tone="error">คุณไม่มีสิทธิ์ดูลูกหนี้ หากต้องการใช้งาน กรุณาติดต่อผู้ดูแลระบบ</Banner>
      </>
    );
  }

  const query = await searchParams;
  const bucketParam = first(query.bucket);
  const bucket = (AGING_BUCKETS as readonly string[]).includes(bucketParam) ? (bucketParam as AgingBucket) : undefined;
  const bidderParam = z.string().uuid().safeParse(first(query.bidder));

  const { result, bidderName } = await withTransaction(async (tx) => {
    const filter = { ...(bidderParam.success ? { bidderId: bidderParam.data } : {}), ...(bucket ? { bucket } : {}) };
    const found = await auction.receivables.list(tx, actor, filter);
    const name = bidderParam.success ? (await auction.bidders.get(tx, actor, bidderParam.data).catch(() => null))?.name ?? null : null;
    return { result: found, bidderName: name };
  });
  const bidderId = bidderParam.success && bidderName !== null ? bidderParam.data : undefined;
  const today = bangkokDate(new Date());

  const hrefFor = (target?: AgingBucket) => {
    const params = new URLSearchParams();
    if (target) params.set("bucket", target);
    if (bidderId) params.set("bidder", bidderId);
    const text = params.toString();
    return text ? `/app/auction/receivables?${text}` : "/app/auction/receivables";
  };

  return (
    <>
      <BackLink href="/app/auction" />
      <h1>ลูกหนี้ค้างชำระ</h1>
      <p className={table.total}>ยอดค้างรวม {money(result.total)} บาท</p>

      {bidderId ? (
        <div className={table.filter}>
          <p>เฉพาะผู้ประมูล {bidderName}</p>
          <LinkButton href={bucket ? `/app/auction/receivables?bucket=${bucket}` : "/app/auction/receivables"} icon={X} variant="secondary">
            ดูทุกผู้ประมูล
          </LinkButton>
        </div>
      ) : null}

      <nav aria-label="กรองตามอายุหนี้" className={styles.chips}>
        <Link href={hrefFor()} className={styles.chip} aria-current={bucket ? undefined : "true"}>
          ทั้งหมด {money(result.total)} บาท
        </Link>
        {AGING_BUCKETS.map((item) => (
          <Link key={item} href={hrefFor(item)} className={styles.chip} aria-current={bucket === item ? "true" : undefined}>
            {BUCKET_LABEL[item]} {money(result.totals[item])} บาท
          </Link>
        ))}
      </nav>

      {result.rows.length === 0 ? (
        <p className={styles.empty}>{bucket || bidderId ? "ไม่มีลูกหนี้ตามตัวกรองนี้" : "ไม่มีลูกหนี้ค้างชำระ"}</p>
      ) : (
        <table className={table.table} role="table">
          <caption className={styles.visuallyHidden}>รายการลูกหนี้ค้างชำระ เรียงจากเกินกำหนดนานที่สุด</caption>
          <thead role="rowgroup">
            <tr role="row">
              <th scope="col" role="columnheader">
                ผู้ประมูล
              </th>
              <th scope="col" role="columnheader">
                วันที่ประมูล
              </th>
              <th scope="col" role="columnheader">
                ครบกำหนด
              </th>
              <th scope="col" role="columnheader">
                อายุหนี้
              </th>
              <th scope="col" role="columnheader" className={table.moneyHead}>
                ยอดค้าง
              </th>
              <th scope="col" role="columnheader">
                ติดตามล่าสุด
              </th>
            </tr>
          </thead>
          <tbody role="rowgroup">
            {result.rows.map((row) => (
              <tr key={row.saleId} role="row">
                <td role="cell" data-label="ผู้ประมูล">
                  <Link href={`/app/auction/sales/${row.saleId}`}>{row.bidderName}</Link>
                </td>
                <td role="cell" data-label="วันที่ประมูล">
                  {row.kind === "opening" ? "ยอดขายยกมา" : row.heldOn ? thaiDay(row.heldOn) : "ไม่ทราบ"}
                </td>
                <td role="cell" data-label="ครบกำหนด">
                  {thaiDay(row.dueOn)}
                </td>
                <td role="cell" data-label="อายุหนี้">
                  <span>
                    <BucketBadge bucket={row.bucket} /> {overdueText(daysBetween(row.dueOn, today))}
                  </span>
                </td>
                <td role="cell" data-label="ยอดค้าง" className={table.money}>
                  {money(row.outstanding)} บาท
                </td>
                <td role="cell" data-label="ติดตามล่าสุด" className={table.note}>
                  {row.lastFollowUp
                    ? [
                        row.lastFollowUp.assignee ? `ผู้ติดตาม ${row.lastFollowUp.assignee}` : null,
                        row.lastFollowUp.promisedOn ? `นัดชำระ ${thaiDay(row.lastFollowUp.promisedOn)}` : null,
                      ]
                        .filter(Boolean)
                        .join(" · ") || "ติดตามแล้ว"
                    : "ยังไม่เคยติดตาม"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
