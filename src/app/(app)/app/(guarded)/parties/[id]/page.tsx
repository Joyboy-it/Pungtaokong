import Decimal from "decimal.js";
import {
  AlertTriangle,
  Banknote,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Clock,
  FileText,
  Gavel,
  Gift,
  MapPin,
  Pencil,
  Phone,
  ShieldAlert,
  StickyNote,
  UserRound,
  UserX,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { withTransaction } from "@/lib/db";
import { formatThaiDate } from "@/lib/time";
import { auction } from "@/modules/auction";
import type { AgingBucket } from "@/modules/auction";
import { can } from "@/modules/identity";
import { PartyError, party } from "@/modules/parties";
import { requirePageActor } from "../../../guard";
import { PageHead } from "../../PageHead";
import { money, thaiDay } from "../../format";
import { requireId } from "../../auction/access";
import { BIDDER_KIND_LABEL, BUCKET_LABEL } from "../../auction/labels";
import { PartyActions } from "../PartyActions";
import styles from "./party-detail.module.css";

function initialOf(name: string): string {
  const trimmed = name.trim();
  return trimmed ? [...trimmed][0] : "?";
}

function bucketClass(bucket: AgingBucket): string {
  if (bucket === "not_due") return `${styles.bucketPill} ${styles.bucketSafe}`;
  if (bucket === "d1_7" || bucket === "d8_15") return `${styles.bucketPill} ${styles.bucketWarn}`;
  return `${styles.bucketPill} ${styles.bucketLate}`;
}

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

  const hasDebt = new Decimal(debts.total).gt(0);
  const canCreate = can(actor, "record.create");
  const canManage = can(actor, "treasury.manage");
  const avatarClass = person.anonymized
    ? `${styles.avatar} ${styles.avatarAnon}`
    : person.kind === "company"
      ? `${styles.avatar} ${styles.avatarCompany}`
      : `${styles.avatar} ${styles.avatarPerson}`;

  return (
    <div className={styles.page}>
      <PageHead
        backHref="/app/parties"
        title={person.name}
        description={`รหัส ${person.code} · ${BIDDER_KIND_LABEL[person.kind]}`}
        action={
          !person.anonymized && canCreate ? (
            <Link href={`/app/parties/${id}/edit`} className={styles.editBtn}>
              <Pencil size={16} strokeWidth={2.2} aria-hidden="true" />
              <span>แก้ไขข้อมูล</span>
            </Link>
          ) : undefined
        }
      />

      {person.anonymized ? (
        <div className={styles.anonBanner} role="status">
          <UserX size={20} strokeWidth={2} className={styles.anonBannerIcon} aria-hidden="true" />
          <p>ลบข้อมูลส่วนตัวของบุคคลนี้แล้ว ประวัติยอดขายและการรับเงินที่ลงบัญชีแล้วไม่เปลี่ยน</p>
        </div>
      ) : null}

      <section className={person.anonymized ? `${styles.heroCard} ${styles.heroCardAnon}` : styles.heroCard} aria-label="สรุปข้อมูลบุคคลภายนอก">
        <div className={styles.heroIdentity}>
          <span className={avatarClass} aria-hidden="true">
            {person.anonymized ? <UserX size={26} strokeWidth={2} /> : person.kind === "company" ? <Building2 size={26} strokeWidth={2} /> : initialOf(person.name)}
          </span>
          <div className={styles.identityBody}>
            <div className={styles.identityTop}>
              <p className={person.anonymized ? `${styles.identityName} ${styles.identityNameAnon}` : styles.identityName}>{person.name}</p>
              <span className={styles.codePill}>{person.code}</span>
            </div>
            <div className={styles.badgeRow}>
              <span className={person.kind === "company" ? `${styles.badge} ${styles.badgeCompany}` : `${styles.badge} ${styles.badgePerson}`}>
                {person.kind === "company" ? <Building2 size={14} strokeWidth={2} aria-hidden="true" /> : <UserRound size={14} strokeWidth={2} aria-hidden="true" />}
                <span>{BIDDER_KIND_LABEL[person.kind]}</span>
              </span>
              {person.bidder ? (
                <span className={`${styles.badge} ${styles.badgeBidder}`}>
                  <Gavel size={14} strokeWidth={2} aria-hidden="true" />
                  <span>ผู้ประมูล</span>
                </span>
              ) : null}
              {person.donor ? (
                <span className={`${styles.badge} ${styles.badgeDonor}`}>
                  <Gift size={14} strokeWidth={2} aria-hidden="true" />
                  <span>ผู้บริจาค</span>
                </span>
              ) : null}
              {!person.bidder && !person.donor ? <span className={`${styles.badge} ${styles.badgeMuted}`}>ยังไม่มีรายการ</span> : null}
            </div>
            <p className={styles.createdMeta}>
              <Calendar size={14} strokeWidth={2} aria-hidden="true" />
              <span>เพิ่มเข้าระบบเมื่อ {formatThaiDate(person.createdAt)}</span>
            </p>
          </div>
        </div>

        <div className={styles.kpiGrid}>
          <div className={`${styles.kpiCard} ${hasDebt ? styles.kpiDebt : styles.kpiClear}`}>
            <span className={styles.kpiLabel}>
              <Wallet size={15} strokeWidth={2.2} aria-hidden="true" />
              <span>ยอดค้างชำระรวม</span>
            </span>
            <p className={styles.kpiValue}>{money(debts.total)} บาท</p>
            <p className={styles.kpiSub}>{debts.rows.length > 0 ? `${debts.rows.length} รายการที่ยังไม่ครบ` : "ไม่มีรายการค้างชำระ"}</p>
          </div>
          <div className={styles.kpiCard}>
            <span className={styles.kpiLabel}>
              <Gavel size={15} strokeWidth={2.2} aria-hidden="true" />
              <span>รายการประมูล</span>
            </span>
            <p className={styles.kpiValue}>{person.salesCount.toLocaleString("th-TH")}</p>
            <p className={styles.kpiSub}>รายการทั้งหมด</p>
          </div>
          <div className={styles.kpiCard}>
            <span className={styles.kpiLabel}>
              <Gift size={15} strokeWidth={2.2} aria-hidden="true" />
              <span>รายการบริจาค</span>
            </span>
            <p className={styles.kpiValue}>{person.donationsCount.toLocaleString("th-TH")}</p>
            <p className={styles.kpiSub}>รายการทั้งหมด</p>
          </div>
        </div>
      </section>

      <div className={styles.workspace}>
        <aside className={styles.sideRail}>
          <section className={styles.card} aria-labelledby="party-contact-heading">
            <div className={styles.cardHead}>
              <div className={styles.cardTitleGroup}>
                <span className={`${styles.cardIcon} ${styles.cardIconViolet}`} aria-hidden="true">
                  <UserRound size={18} strokeWidth={2} />
                </span>
                <h2 id="party-contact-heading" className={styles.cardTitle}>
                  ข้อมูลติดต่อและรายละเอียด
                </h2>
              </div>
            </div>
            <div className={styles.cardBody}>
              <dl className={styles.detailList}>
                <div className={styles.detailItem}>
                  <span className={styles.detailIcon} aria-hidden="true">
                    <Phone size={16} strokeWidth={2} />
                  </span>
                  <div className={styles.detailContent}>
                    <dt>เบอร์โทรศัพท์</dt>
                    <dd>
                      {person.phone ? (
                        <a href={`tel:${person.phone}`} className={styles.phoneLink}>
                          {person.phone}
                        </a>
                      ) : (
                        <span className={styles.emptyValue}>ไม่มี</span>
                      )}
                    </dd>
                  </div>
                </div>

                <div className={styles.detailItem}>
                  <span className={styles.detailIcon} aria-hidden="true">
                    <MapPin size={16} strokeWidth={2} />
                  </span>
                  <div className={styles.detailContent}>
                    <dt>ที่อยู่</dt>
                    <dd>{person.address ? person.address : <span className={styles.emptyValue}>ยังไม่ได้ระบุ</span>}</dd>
                  </div>
                </div>

                <div className={styles.detailItem}>
                  <span className={styles.detailIcon} aria-hidden="true">
                    <StickyNote size={16} strokeWidth={2} />
                  </span>
                  <div className={styles.detailContent}>
                    <dt>หมายเหตุ</dt>
                    <dd>{person.note ? person.note : <span className={styles.emptyValue}>ไม่มีหมายเหตุ</span>}</dd>
                  </div>
                </div>
              </dl>
            </div>
          </section>

          {!person.anonymized && canCreate ? (
            <section className={styles.card} aria-labelledby="party-quick-heading">
              <div className={styles.cardHead}>
                <div className={styles.cardTitleGroup}>
                  <span className={`${styles.cardIcon} ${styles.cardIconAmber}`} aria-hidden="true">
                    <Gavel size={18} strokeWidth={2} />
                  </span>
                  <h2 id="party-quick-heading" className={styles.cardTitle}>
                    ทำรายการด่วน
                  </h2>
                </div>
              </div>
              <div className={styles.cardBody}>
                <div className={styles.quickList}>
                  <Link href={`/app/auction/sales/new?bidder=${id}`} className={styles.quickLink}>
                    <span className={styles.quickLinkLeft}>
                      <span className={styles.quickIconAmber} aria-hidden="true">
                        <Gavel size={16} strokeWidth={2} />
                      </span>
                      <span>ขายประมูลให้บุคคลนี้</span>
                    </span>
                    <ChevronRight size={18} strokeWidth={2} aria-hidden="true" />
                  </Link>
                  <Link href="/app/auction/donations/new" className={styles.quickLink}>
                    <span className={styles.quickLinkLeft}>
                      <span className={styles.quickIconRose} aria-hidden="true">
                        <Gift size={16} strokeWidth={2} />
                      </span>
                      <span>บันทึกการบริจาค</span>
                    </span>
                    <ChevronRight size={18} strokeWidth={2} aria-hidden="true" />
                  </Link>
                </div>
              </div>
            </section>
          ) : null}

          {!person.anonymized && canManage ? (
            <section className={styles.dangerCard} aria-labelledby="party-privacy-heading">
              <div className={styles.dangerHead}>
                <span className={`${styles.cardIcon} ${styles.cardIconDanger}`} aria-hidden="true">
                  <ShieldAlert size={18} strokeWidth={2} />
                </span>
                <h2 id="party-privacy-heading" className={styles.dangerTitle}>
                  การจัดการข้อมูลส่วนบุคคล
                </h2>
              </div>
              <div className={styles.dangerBody}>
                <p className={styles.dangerText}>
                  หากเจ้าของข้อมูลขอให้ลบข้อมูลส่วนบุคคล สามารถล้างชื่อ เบอร์โทร ที่อยู่ และหมายเหตุได้ โดยรายการที่ลงบัญชีแล้วจะยังคงประวัติเดิมไว้
                </p>
                <div className={styles.dangerActionWrap}>
                  <PartyActions id={id} summary={`${person.name} (${person.code}) รายการที่ลงบัญชีแล้วไม่เปลี่ยนชื่อ`} />
                </div>
              </div>
            </section>
          ) : null}
        </aside>

        <div className={styles.mainPanel}>
          <section className={styles.card} aria-labelledby="party-debts-heading">
            <div className={styles.cardHead}>
              <div className={styles.cardTitleGroup}>
                <span className={`${styles.cardIcon} ${styles.cardIconAmber}`} aria-hidden="true">
                  <FileText size={18} strokeWidth={2} />
                </span>
                <h2 id="party-debts-heading" className={styles.cardTitle}>
                  ยอดที่ยังค้างชำระ
                </h2>
              </div>
              <span className={styles.cardCount}>{debts.rows.length.toLocaleString("th-TH")} รายการ</span>
            </div>

            {debts.rows.length === 0 ? (
              <div className={styles.emptyDebts}>
                <span className={styles.emptyIcon} aria-hidden="true">
                  <CheckCircle2 size={26} strokeWidth={2} />
                </span>
                <p className={styles.emptyTitle}>บุคคลนี้ไม่มียอดค้างชำระ</p>
                <p className={styles.emptySub}>รายการประมูลทั้งหมดชำระครบถ้วนแล้ว หรือยังไม่มีบิลค้างชำระ</p>
              </div>
            ) : (
              <>
                <ul className={styles.debtList}>
                  {debts.rows.map((row) => (
                    <li key={row.saleId} className={styles.debtItem}>
                      <div className={styles.debtMain}>
                        <div className={styles.debtTop}>
                          <Link href={`/app/auction/sales/${row.saleId}`} className={styles.debtDocLink}>
                            <FileText size={16} strokeWidth={2} aria-hidden="true" />
                            <span>{row.docNumber ?? "ยอดขาย"}</span>
                          </Link>
                          {!row.heldOn ? <span className={styles.openingChip}>ยอดขายยกมา</span> : null}
                          <span className={bucketClass(row.bucket)}>
                            {row.bucket === "not_due" ? (
                              <Clock size={13} strokeWidth={2.2} aria-hidden="true" />
                            ) : (
                              <AlertTriangle size={13} strokeWidth={2.2} aria-hidden="true" />
                            )}
                            <span>{BUCKET_LABEL[row.bucket]}</span>
                          </span>
                        </div>

                        <div className={styles.debtMeta}>
                          <span>{row.heldOn ? `วันประมูล ${thaiDay(row.heldOn)}` : "ยอดขายยกมา"}</span>
                          <span>ครบกำหนด {thaiDay(row.dueOn)}</span>
                        </div>

                        {row.lastFollowUp ? (
                          <span className={styles.followUpChip}>
                            <Calendar size={13} strokeWidth={2} aria-hidden="true" />
                            <span>
                              ติดตามล่าสุด
                              {row.lastFollowUp.promisedOn ? ` · นัดชำระ ${thaiDay(row.lastFollowUp.promisedOn)}` : ""}
                              {row.lastFollowUp.assignee ? ` (${row.lastFollowUp.assignee})` : ""}
                            </span>
                          </span>
                        ) : null}
                      </div>

                      <div className={styles.debtRight}>
                        <span className={styles.debtAmount}>{money(row.outstanding)} บาท</span>
                        <div className={styles.debtActions}>
                          {canCreate ? (
                            <Link href={`/app/auction/sales/${row.saleId}/pay`} className={styles.payBtn}>
                              <Banknote size={15} strokeWidth={2.2} aria-hidden="true" />
                              <span>รับชำระเงิน</span>
                            </Link>
                          ) : null}
                          <Link href={`/app/auction/sales/${row.saleId}`} className={styles.viewBtn}>
                            <span>ดูรายละเอียด</span>
                            <ChevronRight size={15} strokeWidth={2} aria-hidden="true" />
                          </Link>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>

                <div className={styles.debtFooter}>
                  <span className={styles.debtFooterLabel}>รวมยอดค้างชำระทั้งหมด ({debts.rows.length} รายการ)</span>
                  <span className={styles.debtFooterValue}>{money(debts.total)} บาท</span>
                </div>
              </>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
