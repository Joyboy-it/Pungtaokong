import {
  Building2,
  ChevronLeft,
  ChevronRight,
  Gavel,
  Gift,
  MapPin,
  Pencil,
  Phone,
  SearchX,
  StickyNote,
  UserRound,
  Users,
  UserX,
} from "lucide-react";
import Link from "next/link";
import { withTransaction } from "@/lib/db";
import { can } from "@/modules/identity";
import { party } from "@/modules/parties";
import type { PartyKind, PartyRoleFilter, PartySort } from "@/modules/parties";
import { Banner } from "@/ui/Banner";
import { requirePageActor } from "../../guard";
import { PageHead } from "../PageHead";
import { canSeeIncome } from "../auction/access";
import { BIDDER_KIND_LABEL } from "../auction/labels";
import { partiesHref } from "./href";
import { PartiesToolbar } from "./PartiesToolbar";
import { PartyAddButton } from "./PartyAddButton";
import { PartyRowDelete } from "./PartyRowDelete";
import styles from "./parties.module.css";

const PAGE_SIZE = 20;

type Query = {
  q?: string | string[];
  kind?: string | string[];
  role?: string | string[];
  sort?: string | string[];
  page?: string | string[];
};

const first = (value: string | string[] | undefined): string => (Array.isArray(value) ? (value[0] ?? "") : (value ?? ""));

function parseKind(value: string): PartyKind | "" {
  return value === "person" || value === "company" ? value : "";
}

function parseRole(value: string): PartyRoleFilter | "" {
  return value === "bidder" || value === "donor" || value === "both" || value === "none" ? value : "";
}

function parseSort(value: string): PartySort {
  return value === "name" || value === "code" ? value : "newest";
}

function initialOf(name: string): string {
  const trimmed = name.trim();
  return trimmed ? [...trimmed][0] : "?";
}

function pageNumbers(current: number, total: number): (number | "…")[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const items: (number | "…")[] = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);
  if (start > 2) items.push("…");
  for (let p = start; p <= end; p++) items.push(p);
  if (end < total - 1) items.push("…");
  items.push(total);
  return items;
}

export default async function PartiesPage({ searchParams }: { searchParams: Promise<Query> }) {
  const actor = await requirePageActor();
  if (!canSeeIncome(actor)) {
    return (
      <>
        <PageHead backHref="/app" title="บุคคลภายนอก" description="ทะเบียนผู้ประมูล ผู้บริจาค และคู่ค้ารายรับของมูลนิธิ" />
        <Banner tone="error">คุณไม่มีสิทธิ์ดูบุคคลภายนอก หากต้องการใช้งาน กรุณาติดต่อผู้ดูแลระบบ</Banner>
      </>
    );
  }

  const query = await searchParams;
  const q = first(query.q).trim().slice(0, 100);
  const kind = parseKind(first(query.kind));
  const role = parseRole(first(query.role));
  const sort = parseSort(first(query.sort));
  const pageNo = Math.max(1, Math.floor(Number(first(query.page))) || 1);
  const maker = can(actor, "record.create");

  const {
    list: { rows, total },
    counts,
  } = await withTransaction(async (tx) => {
    const [list, summary] = await Promise.all([
      party.list(tx, actor, {
        page: pageNo,
        pageSize: PAGE_SIZE,
        ...(q ? { q } : {}),
        ...(kind ? { kind } : {}),
        ...(role ? { role } : {}),
        sort,
      }),
      party.summary(tx, actor),
    ]);
    return { list, counts: summary };
  });

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const hasFilter = Boolean(q || kind || role);
  const rangeStart = total === 0 ? 0 : (pageNo - 1) * PAGE_SIZE + 1;
  const rangeEnd = Math.min(pageNo * PAGE_SIZE, total);
  const fmt = (n: number) => n.toLocaleString("th-TH");

  return (
    <div className={styles.page}>
      <PageHead
        backHref="/app"
        title="บุคคลภายนอก"
        description="ทะเบียนผู้ประมูล ผู้บริจาค และคู่ค้ารายรับของมูลนิธิ"
        action={maker ? <PartyAddButton /> : null}
      />

      {/* การ์ดสรุปยอด คลิกเพื่อกรองรายการได้ทันที */}
      <nav className={styles.kpiGrid} aria-label="สรุปจำนวนบุคคลภายนอก">
        <Link
          href={partiesHref({ q, sort })}
          className={[styles.kpiCard, !kind && !role ? styles.kpiActiveViolet : null].filter(Boolean).join(" ")}
          aria-current={!kind && !role ? "page" : undefined}
        >
          <span className={`${styles.kpiIcon} ${styles.kpiIconViolet}`} aria-hidden="true">
            <Users size={22} strokeWidth={2} />
          </span>
          <span className={styles.kpiBody}>
            <strong className={styles.kpiNumber}>{fmt(counts.all)}</strong>
            <span className={styles.kpiLabel}>ทั้งหมด</span>
            <span className={styles.kpiSub}>{`บุคคล ${fmt(counts.person)} · นิติบุคคล ${fmt(counts.company)}`}</span>
          </span>
        </Link>

        <Link
          href={partiesHref({ q, kind, role: role === "bidder" ? "" : "bidder", sort })}
          className={[styles.kpiCard, role === "bidder" ? styles.kpiActiveAmber : null].filter(Boolean).join(" ")}
          aria-current={role === "bidder" ? "page" : undefined}
        >
          <span className={`${styles.kpiIcon} ${styles.kpiIconAmber}`} aria-hidden="true">
            <Gavel size={22} strokeWidth={2} />
          </span>
          <span className={styles.kpiBody}>
            <strong className={styles.kpiNumber}>{fmt(counts.bidder)}</strong>
            <span className={styles.kpiLabel}>ผู้ประมูล</span>
            <span className={styles.kpiSub}>มีประวัติการประมูล</span>
          </span>
        </Link>

        <Link
          href={partiesHref({ q, kind, role: role === "donor" ? "" : "donor", sort })}
          className={[styles.kpiCard, role === "donor" ? styles.kpiActiveRose : null].filter(Boolean).join(" ")}
          aria-current={role === "donor" ? "page" : undefined}
        >
          <span className={`${styles.kpiIcon} ${styles.kpiIconRose}`} aria-hidden="true">
            <Gift size={22} strokeWidth={2} />
          </span>
          <span className={styles.kpiBody}>
            <strong className={styles.kpiNumber}>{fmt(counts.donor)}</strong>
            <span className={styles.kpiLabel}>ผู้บริจาค</span>
            <span className={styles.kpiSub}>มีประวัติการบริจาค</span>
          </span>
        </Link>

        <Link
          href={partiesHref({ q, kind: kind === "company" ? "" : "company", role, sort })}
          className={[styles.kpiCard, kind === "company" ? styles.kpiActiveBlue : null].filter(Boolean).join(" ")}
          aria-current={kind === "company" ? "page" : undefined}
        >
          <span className={`${styles.kpiIcon} ${styles.kpiIconBlue}`} aria-hidden="true">
            <Building2 size={22} strokeWidth={2} />
          </span>
          <span className={styles.kpiBody}>
            <strong className={styles.kpiNumber}>{fmt(counts.company)}</strong>
            <span className={styles.kpiLabel}>บริษัท / ร้านค้า</span>
            <span className={styles.kpiSub}>{counts.unused > 0 ? `ยังไม่มีรายการ ${fmt(counts.unused)}` : "มีรายการครบแล้ว"}</span>
          </span>
        </Link>
      </nav>

      {/* แถบค้นหาและตัวกรอง */}
      <PartiesToolbar q={q} kind={kind} role={role} sort={sort} />

      {/* ตารางรายชื่อบุคคลภายนอก */}
      <section className={styles.tableCard} aria-label="รายชื่อบุคคลภายนอก">
        <div className={styles.tableHead} aria-hidden="true">
          <span>บุคคลภายนอก</span>
          <span>ประเภท</span>
          <span>ข้อมูลติดต่อ</span>
          <span>บทบาท</span>
          <span className={styles.tableHeadEnd}>จัดการ</span>
        </div>

        {rows.length === 0 ? (
          <div className={styles.emptyBox}>
            <span className={styles.emptyIcon} aria-hidden="true">
              {hasFilter ? <SearchX size={26} strokeWidth={1.8} /> : <Users size={26} strokeWidth={1.8} />}
            </span>
            <p className={styles.emptyTitle}>
              {q
                ? "ไม่พบบุคคลภายนอกที่ตรงกับคำค้น"
                : hasFilter
                  ? "ไม่พบบุคคลภายนอกตามตัวกรองที่เลือก"
                  : "ยังไม่มีบุคคลภายนอก"}
            </p>
            <p className={styles.emptyDesc}>
              {hasFilter
                ? "ลองเปลี่ยนคำค้น ล้างตัวกรอง หรือเพิ่มรายชื่อใหม่"
                : "เริ่มต้นด้วยการเพิ่มผู้ประมูล ผู้บริจาค หรือร้านค้าเข้าระบบ"}
            </p>
            {hasFilter ? (
              <Link href="/app/parties" className={styles.emptyAction}>
                แสดงรายชื่อทั้งหมด
              </Link>
            ) : maker ? (
              <PartyAddButton variant="empty" />
            ) : null}
          </div>
        ) : (
          <ul className={styles.tableList}>
            {rows.map((row) => {
              const canDelete = maker && !row.bidder && !row.donor && !row.anonymized;
              return (
                <li key={row.id} className={styles.tableRow}>
                  <div className={styles.partyCol}>
                    <Link href={`/app/parties/${row.id}`} className={styles.partyLink}>
                      <span
                        className={`${styles.avatar} ${
                          row.anonymized ? styles.avatarAnon : row.kind === "company" ? styles.avatarCompany : styles.avatarPerson
                        }`}
                        aria-hidden="true"
                      >
                        {row.anonymized ? (
                          <UserX size={18} strokeWidth={2} />
                        ) : row.kind === "company" ? (
                          <Building2 size={18} strokeWidth={2} />
                        ) : (
                          initialOf(row.name)
                        )}
                      </span>
                      <span className={styles.partyText}>
                        <span className={[styles.partyName, row.anonymized ? styles.partyNameAnon : null].filter(Boolean).join(" ")}>
                          {row.name}
                        </span>
                        <span className={styles.partyCode}>{row.code}</span>
                      </span>
                    </Link>
                  </div>

                  <div className={styles.kindCol}>
                    <span className={`${styles.kindBadge} ${row.kind === "company" ? styles.kindCompany : styles.kindPerson}`}>
                      {row.kind === "company" ? (
                        <Building2 size={13} strokeWidth={2} aria-hidden="true" />
                      ) : (
                        <UserRound size={13} strokeWidth={2} aria-hidden="true" />
                      )}
                      {BIDDER_KIND_LABEL[row.kind]}
                    </span>
                  </div>

                  <div className={styles.contactCol}>
                    {row.phone ? (
                      <span className={`${styles.contactLine} ${styles.contactPhone}`}>
                        <Phone size={13} strokeWidth={2} className={styles.contactIcon} aria-hidden="true" />
                        <span>{row.phone}</span>
                      </span>
                    ) : null}
                    {row.address ? (
                      <span className={styles.contactLine} title={row.address}>
                        <MapPin size={13} strokeWidth={2} className={styles.contactIcon} aria-hidden="true" />
                        <span className={styles.contactSub}>{row.address}</span>
                      </span>
                    ) : null}
                    {row.note ? (
                      <span className={styles.contactLine} title={row.note}>
                        <StickyNote size={13} strokeWidth={2} className={styles.contactIcon} aria-hidden="true" />
                        <span className={styles.contactSub}>{row.note}</span>
                      </span>
                    ) : null}
                    {!row.phone && !row.address && !row.note ? <span className={styles.mutedDash}>—</span> : null}
                  </div>

                  <div className={styles.rolesCol}>
                    {row.anonymized ? (
                      <span className={`${styles.roleBadge} ${styles.roleAnon}`}>ลบข้อมูลส่วนตัวแล้ว</span>
                    ) : null}
                    {row.bidder ? (
                      <span className={`${styles.roleBadge} ${styles.roleBidder}`}>
                        <Gavel size={12} strokeWidth={2.2} aria-hidden="true" />
                        <span>ผู้ประมูล</span>
                        <span className={styles.roleCount}>{row.salesCount}</span>
                      </span>
                    ) : null}
                    {row.donor ? (
                      <span className={`${styles.roleBadge} ${styles.roleDonor}`}>
                        <Gift size={12} strokeWidth={2.2} aria-hidden="true" />
                        <span>ผู้บริจาค</span>
                        <span className={styles.roleCount}>{row.donationsCount}</span>
                      </span>
                    ) : null}
                    {!row.bidder && !row.donor && !row.anonymized ? (
                      <span className={`${styles.roleBadge} ${styles.roleNone}`}>ยังไม่มีรายการ</span>
                    ) : null}
                  </div>

                  <div className={styles.actionsCol}>
                    <Link href={`/app/parties/${row.id}`} className={styles.actionBtn}>
                      ดูข้อมูล
                    </Link>
                    {maker && !row.anonymized ? (
                      <Link href={`/app/parties/${row.id}/edit`} className={styles.actionEdit}>
                        <Pencil size={13} strokeWidth={2.2} aria-hidden="true" />
                        แก้ไข
                      </Link>
                    ) : null}
                    {canDelete ? <PartyRowDelete id={row.id} name={row.name} code={row.code} /> : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {total > 0 ? (
          <div className={styles.tableFoot}>
            <p className={styles.footRange}>
              แสดง <strong>{`${fmt(rangeStart)}–${fmt(rangeEnd)}`}</strong> จาก <strong>{fmt(total)}</strong> รายการ
            </p>
            {pages > 1 ? (
              <nav className={styles.pager} aria-label="เลือกหน้ารายการ">
                {pageNo > 1 ? (
                  <Link href={partiesHref({ q, kind, role, sort, page: pageNo - 1 })} className={styles.pageLink}>
                    <ChevronLeft size={16} strokeWidth={2} aria-hidden="true" />
                    <span>ก่อนหน้า</span>
                  </Link>
                ) : (
                  <span className={styles.pageDisabled} aria-disabled="true">
                    <ChevronLeft size={16} strokeWidth={2} aria-hidden="true" />
                    <span>ก่อนหน้า</span>
                  </span>
                )}

                {pageNumbers(pageNo, pages).map((item, idx) =>
                  item === "…" ? (
                    <span key={`e-${idx}`} className={styles.pageEllipsis} aria-hidden="true">
                      …
                    </span>
                  ) : item === pageNo ? (
                    <span key={item} className={styles.pageCurrent} aria-current="page">
                      {item}
                    </span>
                  ) : (
                    <Link key={item} href={partiesHref({ q, kind, role, sort, page: item })} className={styles.pageLink}>
                      {item}
                    </Link>
                  ),
                )}

                {pageNo < pages ? (
                  <Link href={partiesHref({ q, kind, role, sort, page: pageNo + 1 })} className={styles.pageLink}>
                    <span>ถัดไป</span>
                    <ChevronRight size={16} strokeWidth={2} aria-hidden="true" />
                  </Link>
                ) : (
                  <span className={styles.pageDisabled} aria-disabled="true">
                    <span>ถัดไป</span>
                    <ChevronRight size={16} strokeWidth={2} aria-hidden="true" />
                  </span>
                )}
              </nav>
            ) : null}
          </div>
        ) : null}
      </section>
    </div>
  );
}
