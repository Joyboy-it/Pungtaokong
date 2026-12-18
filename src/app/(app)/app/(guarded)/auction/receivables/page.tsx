import Decimal from "decimal.js";
import {
  Banknote,
  Calendar,
  CheckCircle2,
  Clock,
  History,
  MessageSquareOff,
  OctagonAlert,
  PhoneCall,
  SearchX,
  TriangleAlert,
  UserCheck,
  UserRound,
  WalletCards,
  X,
} from "lucide-react";
import Link from "next/link";
import { z } from "zod";
import { withTransaction } from "@/lib/db";
import { sumMoney, toDb } from "@/lib/money";
import { bangkokDate } from "@/lib/time";
import { AGING_BUCKETS, auction } from "@/modules/auction";
import type { AgingBucket, FollowUpFilter } from "@/modules/auction";
import { can } from "@/modules/identity";
import { Banner } from "@/ui/Banner";
import { requirePageActor } from "../../../guard";
import { money, thaiDay } from "../../format";
import { PageHead } from "../../PageHead";
import { canSeeIncome } from "../access";
import { daysBetween, overdueText } from "../dates";
import { BUCKET_LABEL } from "../labels";
import { receivablesHref } from "./href";
import { ReceivablesToolbar } from "./ReceivablesToolbar";
import styles from "./receivables.module.css";

const DESCRIPTION = "ติดตามยอดค้างชำระจากการประมูล แยกตามช่วงอายุหนี้และวันนัดชำระ";

type Query = {
  bucket?: string | string[];
  bidder?: string | string[];
  q?: string | string[];
  followUp?: string | string[];
};

const first = (value: string | string[] | undefined): string => (Array.isArray(value) ? (value[0] ?? "") : (value ?? ""));

function parseFollowUp(value: string): FollowUpFilter | "" {
  return value === "followed" || value === "none" ? value : "";
}

function initialOf(name: string): string {
  const trimmed = name.trim();
  return trimmed ? [...trimmed][0] : "?";
}

function avatarTone(bucket: AgingBucket): string {
  if (bucket === "not_due") return styles.avatarOk;
  if (bucket === "over_60" || bucket === "d31_60") return styles.avatarBad;
  return styles.avatarLate;
}

/** ไอคอนคู่กับคำของกลุ่มอายุหนี้ ไม่ใช้สีอย่างเดียว */
function BucketBadge({ bucket }: { bucket: AgingBucket }) {
  const Icon = bucket === "not_due" ? Clock : bucket === "over_60" || bucket === "d31_60" ? OctagonAlert : TriangleAlert;
  const tone = bucket === "not_due" ? styles.bucketOk : bucket === "over_60" || bucket === "d31_60" ? styles.bucketBad : styles.bucketLate;
  return (
    <span className={`${styles.bucketBadge} ${tone}`}>
      <Icon size={14} strokeWidth={2.2} aria-hidden="true" />
      {BUCKET_LABEL[bucket]}
    </span>
  );
}

const BUCKET_TONE: Record<AgingBucket, string> = {
  not_due: styles.tone_not_due,
  d1_7: styles.tone_d1_7,
  d8_15: styles.tone_d8_15,
  d16_30: styles.tone_d16_30,
  d31_60: styles.tone_d31_60,
  over_60: styles.tone_over_60,
};

const BAR_TONE: Record<AgingBucket, string> = {
  not_due: styles.bar_not_due,
  d1_7: styles.bar_d1_7,
  d8_15: styles.bar_d8_15,
  d16_30: styles.bar_d16_30,
  d31_60: styles.bar_d31_60,
  over_60: styles.bar_over_60,
};

export default async function ReceivablesPage({ searchParams }: { searchParams: Promise<Query> }) {
  const actor = await requirePageActor();
  if (!canSeeIncome(actor)) {
    return (
      <>
        <PageHead backHref="/app/auction" title="ลูกหนี้ค้างชำระ" description={DESCRIPTION} />
        <Banner tone="error">คุณไม่มีสิทธิ์ดูลูกหนี้ หากต้องการใช้งาน กรุณาติดต่อผู้ดูแลระบบ</Banner>
      </>
    );
  }

  const query = await searchParams;
  const bucketParam = first(query.bucket);
  const bucket = (AGING_BUCKETS as readonly string[]).includes(bucketParam) ? (bucketParam as AgingBucket) : undefined;
  const bidderParam = z.string().uuid().safeParse(first(query.bidder));
  const q = first(query.q).trim().slice(0, 100);
  const followUp = parseFollowUp(first(query.followUp));
  const record = can(actor, "record.create");

  const { result, bidderName } = await withTransaction(async (tx) => {
    const filter = {
      ...(bidderParam.success ? { bidderId: bidderParam.data } : {}),
      ...(bucket ? { bucket } : {}),
      ...(q ? { q } : {}),
      ...(followUp ? { followUp } : {}),
    };
    const found = await auction.receivables.list(tx, actor, filter);
    const name = bidderParam.success ? ((await auction.bidders.get(tx, actor, bidderParam.data).catch(() => null))?.name ?? null) : null;
    return { result: found, bidderName: name };
  });

  const bidderId = bidderParam.success && bidderName !== null ? bidderParam.data : undefined;
  const today = bangkokDate(new Date());
  const fmt = (n: number) => n.toLocaleString("th-TH");

  const totalDec = new Decimal(result.total);
  const notDueDec = new Decimal(result.totals.not_due);
  const overdueDec = totalDec.minus(notDueDec);
  const overdueTotal = toDb(overdueDec);
  const overdueCount = result.totalCount - result.counts.not_due;
  const criticalCount = result.counts.d31_60 + result.counts.over_60;
  const unfollowedCount = result.totalCount - result.followedCount;
  const filteredTotal = toDb(sumMoney(result.rows.map((row) => new Decimal(row.outstanding))));
  const hasFilter = Boolean(bucket || bidderId || q || followUp);

  const hrefFor = (target?: AgingBucket) => receivablesHref({ bucket: target, bidder: bidderId, q, followUp });

  return (
    <div className={styles.page}>
      <PageHead
        backHref="/app/auction"
        title="ลูกหนี้ค้างชำระ"
        description={DESCRIPTION}
        action={
          record ? (
            <Link href="/app/auction/sales/opening/new" className={styles.headAction}>
              <History size={16} strokeWidth={2.2} aria-hidden="true" />
              <span>ยอดขายยกมา</span>
            </Link>
          ) : null
        }
      />

      {/* การ์ดสรุป KPI 4 ใบ */}
      <section className={styles.kpiGrid} aria-label="สรุปภาพรวมลูกหนี้ค้างชำระ">
        <div className={styles.kpiCard}>
          <span className={`${styles.kpiIcon} ${styles.kpiIconRose}`} aria-hidden="true">
            <WalletCards size={22} strokeWidth={2} />
          </span>
          <div className={styles.kpiBody}>
            <strong className={styles.kpiMoney}>
              <span>{money(result.total)}</span>
              <span className={styles.kpiUnit}>บาท</span>
            </strong>
            <span className={styles.kpiLabel}>ยอดค้างชำระทั้งหมด</span>
            <span className={styles.kpiSub}>
              {result.totalCount > 0 ? `${fmt(result.totalCount)} บิล · ลูกหนี้ ${fmt(result.bidderCount)} ราย` : "ไม่มียอดค้างในระบบ"}
            </span>
          </div>
        </div>

        <div className={styles.kpiCard}>
          <span className={`${styles.kpiIcon} ${styles.kpiIconRed}`} aria-hidden="true">
            <OctagonAlert size={22} strokeWidth={2} />
          </span>
          <div className={styles.kpiBody}>
            <strong className={[styles.kpiMoney, overdueDec.gt(0) ? styles.kpiMoneyAlert : null].filter(Boolean).join(" ")}>
              <span>{money(overdueTotal)}</span>
              <span className={styles.kpiUnit}>บาท</span>
            </strong>
            <span className={styles.kpiLabel}>เกินกำหนดชำระ</span>
            <span className={styles.kpiSub}>
              {overdueCount > 0
                ? criticalCount > 0
                  ? `${fmt(overdueCount)} บิล · เกิน 30 วัน ${fmt(criticalCount)} บิล`
                  : `${fmt(overdueCount)} บิล ต้องเร่งติดตาม`
                : "ยังไม่มีบิลเกินกำหนด"}
            </span>
          </div>
        </div>

        <div className={styles.kpiCard}>
          <span className={`${styles.kpiIcon} ${styles.kpiIconGreen}`} aria-hidden="true">
            <Clock size={22} strokeWidth={2} />
          </span>
          <div className={styles.kpiBody}>
            <strong className={styles.kpiMoney}>
              <span>{money(result.totals.not_due)}</span>
              <span className={styles.kpiUnit}>บาท</span>
            </strong>
            <span className={styles.kpiLabel}>ยังไม่ครบกำหนด</span>
            <span className={styles.kpiSub}>{`${fmt(result.counts.not_due)} บิล รอถึงกำหนดชำระ`}</span>
          </div>
        </div>

        <div className={styles.kpiCard}>
          <span className={`${styles.kpiIcon} ${styles.kpiIconViolet}`} aria-hidden="true">
            <PhoneCall size={22} strokeWidth={2} />
          </span>
          <div className={styles.kpiBody}>
            <strong className={styles.kpiMoney}>
              <span>{`${fmt(result.followedCount)} / ${fmt(result.totalCount)}`}</span>
              <span className={styles.kpiUnit}>บิล</span>
            </strong>
            <span className={styles.kpiLabel}>บันทึกการติดตามแล้ว</span>
            <span className={styles.kpiSub}>
              {unfollowedCount > 0 ? `ยังไม่เคยติดตาม ${fmt(unfollowedCount)} บิล` : "ติดตามครบทุกบิลแล้ว"}
            </span>
          </div>
        </div>
      </section>

      {/* สัดส่วนอายุหนี้และปุ่มกรอง 7 ช่วง */}
      <section className={styles.agingCard} aria-label="ช่วงอายุหนี้ค้างชำระ">
        <div className={styles.agingHead}>
          <h2 className={styles.agingTitle}>สรุปตามช่วงอายุหนี้</h2>
          <p className={styles.agingTotal}>{`ยอดค้างรวม ${money(result.total)} บาท`}</p>
        </div>

        {totalDec.gt(0) ? (
          <div className={styles.agingBar} aria-hidden="true">
            {AGING_BUCKETS.map((item) => {
              const part = new Decimal(result.totals[item]);
              if (part.lte(0)) return null;
              const pct = part.div(totalDec).mul(100).toFixed(2);
              return <span key={item} className={`${styles.barSeg} ${BAR_TONE[item]}`} style={{ width: `${pct}%` }} />;
            })}
          </div>
        ) : null}

        <nav aria-label="กรองตามอายุหนี้" className={styles.bucketGrid}>
          <Link
            href={hrefFor()}
            className={`${styles.bucketCard} ${styles.tone_all}`}
            aria-current={bucket ? undefined : "true"}
          >
            <span className={styles.bucketCardLabel}>ทั้งหมด</span>{" "}
            <span className={[styles.bucketCardAmount, totalDec.eq(0) ? styles.bucketCardZero : null].filter(Boolean).join(" ")}>
              {`${money(result.total)} บาท`}
            </span>{" "}
            <span className={styles.bucketCardCount}>{`${fmt(result.totalCount)} บิล`}</span>
          </Link>

          {AGING_BUCKETS.map((item) => {
            const amount = result.totals[item];
            const isZero = amount === "0.00";
            return (
              <Link
                key={item}
                href={hrefFor(item)}
                className={`${styles.bucketCard} ${BUCKET_TONE[item]}`}
                aria-current={bucket === item ? "true" : undefined}
              >
                <span className={styles.bucketCardLabel}>{BUCKET_LABEL[item]}</span>{" "}
                <span className={[styles.bucketCardAmount, isZero ? styles.bucketCardZero : null].filter(Boolean).join(" ")}>
                  {`${money(amount)} บาท`}
                </span>{" "}
                <span className={styles.bucketCardCount}>{`${fmt(result.counts[item])} บิล`}</span>
              </Link>
            );
          })}
        </nav>
      </section>

      {bidderId ? (
        <div className={styles.bidderBanner}>
          <p className={styles.bidderBannerInfo}>
            <UserRound size={17} strokeWidth={2.2} aria-hidden="true" />
            <span>{`เฉพาะผู้ประมูล ${bidderName}`}</span>
          </p>
          <Link
            href={receivablesHref({ bucket, q, followUp })}
            className={styles.bidderClear}
          >
            <X size={15} strokeWidth={2.2} aria-hidden="true" />
            <span>ดูทุกผู้ประมูล</span>
          </Link>
        </div>
      ) : null}

      {/* แถบค้นหาและตัวกรองการติดตาม */}
      <ReceivablesToolbar q={q} bucket={bucket} bidder={bidderId} followUp={followUp} />

      {/* ตารางรายการลูกหนี้ค้างชำระ */}
      <section className={styles.tableCard} aria-labelledby="receivables-list-heading">
        <div className={styles.tableBar}>
          <div className={styles.tableTitleGroup}>
            <h2 id="receivables-list-heading" className={styles.tableTitle}>
              รายการลูกหนี้ค้างชำระ
            </h2>
            <span className={styles.tableCountChip}>{`${fmt(result.rows.length)} รายการ`}</span>
          </div>
          {result.rows.length > 0 ? (
            <p className={styles.tableBarMeta}>
              ยอดรวมที่แสดง <strong>{`${money(filteredTotal)} บาท`}</strong>
            </p>
          ) : null}
        </div>

        {result.rows.length === 0 ? (
          <div className={styles.emptyBox}>
            <span
              className={[styles.emptyIcon, hasFilter ? styles.emptyIconSearch : null].filter(Boolean).join(" ")}
              aria-hidden="true"
            >
              {hasFilter ? <SearchX size={26} strokeWidth={1.8} /> : <CheckCircle2 size={26} strokeWidth={1.8} />}
            </span>
            <p className={styles.emptyTitle}>{hasFilter ? "ไม่มีลูกหนี้ตามตัวกรองนี้" : "ไม่มีลูกหนี้ค้างชำระ"}</p>
            <p className={styles.emptyDesc}>
              {hasFilter
                ? "ลองเลือกช่วงอายุหนี้อื่น เปลี่ยนคำค้น หรือล้างตัวกรองเพื่อดูลูกหนี้ทั้งหมด"
                : "ยอดขายที่บันทึกแล้วทั้งหมดชำระครบถ้วนแล้ว"}
            </p>
            {hasFilter ? (
              <Link href="/app/auction/receivables" className={styles.emptyAction}>
                แสดงลูกหนี้ทั้งหมด
              </Link>
            ) : null}
          </div>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table} role="table">
            <caption className={styles.srOnly}>รายการลูกหนี้ค้างชำระ เรียงจากเกินกำหนดนานที่สุด</caption>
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
                <th scope="col" role="columnheader" className={styles.moneyHead}>
                  ยอดค้าง
                </th>
                <th scope="col" role="columnheader">
                  ติดตามล่าสุด
                </th>
              </tr>
            </thead>
            <tbody role="rowgroup">
              {result.rows.map((row) => {
                const days = daysBetween(row.dueOn, today);
                const followText = row.lastFollowUp
                  ? [
                      row.lastFollowUp.assignee ? `ผู้ติดตาม ${row.lastFollowUp.assignee}` : null,
                      row.lastFollowUp.promisedOn ? `นัดชำระ ${thaiDay(row.lastFollowUp.promisedOn)}` : null,
                    ]
                      .filter(Boolean)
                      .join(" · ") || "ติดตามแล้ว"
                  : null;

                return (
                  <tr key={row.saleId} role="row">
                    <td role="cell" data-label="ผู้ประมูล">
                      <div className={styles.bidderCell}>
                        <span className={`${styles.avatar} ${avatarTone(row.bucket)}`} aria-hidden="true">
                          {row.kind === "opening" ? <History size={17} strokeWidth={2} /> : initialOf(row.bidderName)}
                        </span>
                        <div className={styles.bidderInfo}>
                          <Link href={`/app/auction/sales/${row.saleId}`} className={styles.bidderName}>
                            {row.bidderName}
                          </Link>
                          <span className={styles.bidderMeta}>
                            {row.docNumber ? <span className={styles.docCode}>{row.docNumber}</span> : null}
                            {row.docNumber && row.bidderCode ? <span aria-hidden="true">·</span> : null}
                            {row.bidderCode ? <span>{row.bidderCode}</span> : null}
                          </span>
                        </div>
                      </div>
                    </td>

                    <td role="cell" data-label="วันที่ประมูล">
                      {row.kind === "opening" ? (
                        <span className={styles.openingPill}>
                          <History size={12} strokeWidth={2.2} aria-hidden="true" />
                          ยอดขายยกมา
                        </span>
                      ) : (
                        <span className={styles.dateText}>
                          <Calendar size={13} strokeWidth={2} className={styles.dateIcon} aria-hidden="true" />
                          {row.heldOn ? thaiDay(row.heldOn) : "ไม่ทราบ"}
                        </span>
                      )}
                    </td>

                    <td role="cell" data-label="ครบกำหนด">
                      <span className={styles.dateText}>{thaiDay(row.dueOn)}</span>
                    </td>

                    <td role="cell" data-label="อายุหนี้">
                      <span className={styles.agingCell}>
                        <BucketBadge bucket={row.bucket} />{" "}
                        <span className={[styles.overdueSub, days > 30 ? styles.overdueSubBad : null].filter(Boolean).join(" ")}>
                          {overdueText(days)}
                        </span>
                      </span>
                    </td>

                    <td role="cell" data-label="ยอดค้าง" className={styles.money}>
                      {`${money(row.outstanding)} บาท`}
                    </td>

                    <td role="cell" data-label="ติดตามล่าสุด">
                      <div className={styles.followCell}>
                        <div className={styles.followInfo}>
                          {followText ? (
                            <span className={styles.followText}>
                              <UserCheck size={14} strokeWidth={2} aria-hidden="true" />
                              <span>{followText}</span>
                            </span>
                          ) : (
                            <span className={styles.followNone}>
                              <MessageSquareOff size={14} strokeWidth={2} aria-hidden="true" />
                              <span>ยังไม่เคยติดตาม</span>
                            </span>
                          )}
                        </div>
                        <div className={styles.rowActions}>
                          {record ? (
                            <Link href={`/app/auction/sales/${row.saleId}/pay`} className={styles.actionPay}>
                              <Banknote size={13} strokeWidth={2.2} aria-hidden="true" />
                              รับชำระ
                            </Link>
                          ) : null}
                          <Link href={`/app/auction/sales/${row.saleId}`} className={styles.actionBtn}>
                            ดูข้อมูล
                          </Link>
                        </div>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
