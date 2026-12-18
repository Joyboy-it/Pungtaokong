import Decimal from "decimal.js";
import {
  ArrowUpRight,
  BadgeCheck,
  Banknote,
  Calendar,
  CalendarClock,
  ChartColumn,
  ChevronLeft,
  ChevronRight,
  Clock,
  Gavel,
  HandCoins,
  History,
  Package,
  Pencil,
  SearchX,
  WalletCards,
} from "lucide-react";
import Link from "next/link";
import { withTransaction } from "@/lib/db";
import { sumMoney, toDb } from "@/lib/money";
import { auction } from "@/modules/auction";
import type { ReceivableRow, SaleSort, SaleStatusFilter, SaleTypeFilter } from "@/modules/auction";
import { can } from "@/modules/identity";
import { Banner } from "@/ui/Banner";
import { StatusBadge } from "@/ui/StatusBadge";
import { requirePageActor } from "../../guard";
import { money, thaiDay } from "../format";
import { PageHead } from "../PageHead";
import { canSeeIncome } from "./access";
import { AuctionToolbar } from "./AuctionToolbar";
import { auctionHref } from "./href";
import styles from "./auction-home.module.css";

const PAGE_SIZE = 20;
const DESCRIPTION = "ยอดขาย การรับชำระ และลูกหนี้ประมูล";

const VALID_STATUSES: readonly SaleStatusFilter[] = [
  "in_progress",
  "draft",
  "pending_review",
  "pending_approval",
  "approved",
  "posted",
  "rejected",
  "cancelled",
];

type Query = {
  q?: string | string[];
  type?: string | string[];
  status?: string | string[];
  sort?: string | string[];
  page?: string | string[];
};

const first = (value: string | string[] | undefined): string => (Array.isArray(value) ? (value[0] ?? "") : (value ?? ""));

function parseType(value: string): SaleTypeFilter | "" {
  return value === "cash" || value === "installment" || value === "opening" ? value : "";
}

function parseStatus(value: string): SaleStatusFilter | "" {
  return VALID_STATUSES.includes(value as SaleStatusFilter) ? (value as SaleStatusFilter) : "";
}

function parseSort(value: string): SaleSort {
  return value === "held_desc" || value === "total_desc" || value === "due_asc" ? value : "newest";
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

export default async function AuctionHomePage({ searchParams }: { searchParams: Promise<Query> }) {
  const actor = await requirePageActor();
  if (!canSeeIncome(actor)) {
    return (
      <>
        <PageHead backHref="/app" title="ประมูล" description={DESCRIPTION} />
        <Banner tone="error">คุณไม่มีสิทธิ์ดูรายรับจากการประมูล หากต้องการใช้งาน กรุณาติดต่อผู้ดูแลระบบ</Banner>
      </>
    );
  }

  const query = await searchParams;
  const q = first(query.q).trim().slice(0, 100);
  const type = parseType(first(query.type));
  const status = parseStatus(first(query.status));
  const sort = parseSort(first(query.sort));
  const pageNo = Math.max(1, Math.floor(Number(first(query.page))) || 1);

  const record = can(actor, "record.create");
  const canReport = can(actor, "report.view");

  const { sales, summary, receivables, products } = await withTransaction(async (tx) => {
    const [salesResult, summaryResult, receivablesResult, productsResult] = await Promise.all([
      auction.sales.list(tx, actor, {
        page: pageNo,
        pageSize: PAGE_SIZE,
        ...(q ? { q } : {}),
        ...(type ? { type } : {}),
        ...(status ? { status } : {}),
        sort,
      }),
      auction.sales.summary(tx, actor),
      auction.receivables.list(tx, actor),
      auction.products.list(tx, actor, { page: 1 }),
    ]);
    return {
      sales: salesResult,
      summary: summaryResult,
      receivables: receivablesResult,
      products: productsResult,
    };
  });

  const receivableBySale = new Map<string, ReceivableRow>(receivables.rows.map((row) => [row.saleId, row]));
  const overdueCount = receivables.rows.filter((row) => row.bucket !== "not_due").length;
  const inProgressCount = summary.draft + summary.pending;
  const pages = Math.max(1, Math.ceil(sales.total / PAGE_SIZE));
  const hasFilter = Boolean(q || type || status);
  const rangeStart = sales.total === 0 ? 0 : (pageNo - 1) * PAGE_SIZE + 1;
  const rangeEnd = Math.min(pageNo * PAGE_SIZE, sales.total);
  const pageTotal = toDb(sumMoney(sales.rows.map((row) => new Decimal(row.total))));
  const fmt = (n: number) => n.toLocaleString("th-TH");

  return (
    <div className={styles.page}>
      <PageHead
        backHref="/app"
        title="ประมูล"
        description={DESCRIPTION}
        action={
          record ? (
            <Link href="/app/auction/sales/new" className={styles.addTrigger}>
              <HandCoins size={18} strokeWidth={2.2} aria-hidden="true" />
              <span>ขายประมูล</span>
            </Link>
          ) : null
        }
      />

      {/* การ์ดสรุปยอด คลิกเพื่อกรองรายการ หรือเปิดหน้าลูกหนี้ค้างชำระได้ทันที */}
      <nav className={styles.kpiGrid} aria-label="สรุปยอดขายประมูล">
        <Link
          href={auctionHref({ q, sort })}
          className={[styles.kpiCard, !type && !status ? styles.kpiActiveAmber : null].filter(Boolean).join(" ")}
          aria-current={!type && !status ? "page" : undefined}
        >
          <span className={`${styles.kpiIcon} ${styles.kpiIconAmber}`} aria-hidden="true">
            <Gavel size={22} strokeWidth={2} />
          </span>
          <span className={styles.kpiBody}>
            <strong className={styles.kpiNumber}>{fmt(summary.all)}</strong>
            <span className={styles.kpiLabel}>ยอดขายทั้งหมด</span>
            <span className={styles.kpiSub}>{`บันทึกแล้ว ${money(summary.postedTotal)} บาท`}</span>
          </span>
        </Link>

        <Link
          href={auctionHref({ q, type, status: status === "in_progress" ? "" : "in_progress", sort })}
          className={[styles.kpiCard, status === "in_progress" ? styles.kpiActiveBlue : null].filter(Boolean).join(" ")}
          aria-current={status === "in_progress" ? "page" : undefined}
        >
          <span className={`${styles.kpiIcon} ${styles.kpiIconBlue}`} aria-hidden="true">
            <Clock size={22} strokeWidth={2} />
          </span>
          <span className={styles.kpiBody}>
            <strong className={styles.kpiNumber}>{fmt(inProgressCount)}</strong>
            <span className={styles.kpiLabel}>กำลังดำเนินการ</span>
            <span className={styles.kpiSub}>{`ร่าง ${fmt(summary.draft)} · รอตรวจ/อนุมัติ ${fmt(summary.pending)}`}</span>
          </span>
        </Link>

        <Link
          href={auctionHref({ q, type, status: status === "posted" ? "" : "posted", sort })}
          className={[styles.kpiCard, status === "posted" ? styles.kpiActiveGreen : null].filter(Boolean).join(" ")}
          aria-current={status === "posted" ? "page" : undefined}
        >
          <span className={`${styles.kpiIcon} ${styles.kpiIconGreen}`} aria-hidden="true">
            <BadgeCheck size={22} strokeWidth={2} />
          </span>
          <span className={styles.kpiBody}>
            <strong className={styles.kpiNumber}>{fmt(summary.posted)}</strong>
            <span className={styles.kpiLabel}>บันทึกแล้ว</span>
            <span className={styles.kpiSub}>{`เงินสด ${fmt(summary.cash)} · ผ่อนชำระ ${fmt(summary.installment)}`}</span>
          </span>
        </Link>

        <Link href="/app/auction/receivables" className={`${styles.kpiCard} ${styles.kpiLinkCard}`}>
          <ArrowUpRight size={16} strokeWidth={2.2} className={styles.kpiCornerIcon} aria-hidden="true" />
          <span className={`${styles.kpiIcon} ${styles.kpiIconRose}`} aria-hidden="true">
            <WalletCards size={22} strokeWidth={2} />
          </span>
          <span className={styles.kpiBody}>
            <strong className={styles.kpiMoney}>
              <span>{money(receivables.total)}</span>
              <span className={styles.kpiUnit}>บาท</span>
            </strong>
            <span className={styles.kpiLabel}>ลูกหนี้ค้างชำระ</span>
            <span className={[styles.kpiSub, overdueCount > 0 ? styles.kpiSubAlert : null].filter(Boolean).join(" ")}>
              {overdueCount > 0
                ? `${fmt(receivables.rows.length)} บิล · เกินกำหนด ${fmt(overdueCount)} รายการ`
                : receivables.rows.length > 0
                  ? `${fmt(receivables.rows.length)} บิล · ยังไม่เกินกำหนด`
                  : "ยังไม่มีรายการค้างชำระ"}
            </span>
          </span>
        </Link>
      </nav>

      {/* ทางลัดงานประมูลย่อย */}
      <nav className={styles.quickBar} aria-label="งานประมูล">
        <Link href="/app/auction/products" className={styles.quickCard}>
          <span className={`${styles.quickIcon} ${styles.quickIconBlue}`} aria-hidden="true">
            <Package size={19} strokeWidth={2} />
          </span>
          <span className={styles.quickText}>
            <strong className={styles.quickTitle}>สินค้า</strong>
            <span className={styles.quickSub}>
              {products.counts.all > 0
                ? `ใช้งาน ${fmt(products.counts.active)} จาก ${fmt(products.counts.all)} รายการ`
                : "ทะเบียนรหัส ชื่อ และสำหรับ"}
            </span>
          </span>
          <ChevronRight size={17} strokeWidth={2} className={styles.quickArrow} aria-hidden="true" />
        </Link>

        {canReport ? (
          <Link href="/app/auction/reports" className={styles.quickCard}>
            <span className={`${styles.quickIcon} ${styles.quickIconViolet}`} aria-hidden="true">
              <ChartColumn size={19} strokeWidth={2} />
            </span>
            <span className={styles.quickText}>
              <strong className={styles.quickTitle}>รายงานการขาย</strong>
              <span className={styles.quickSub}>ยอดขายตามช่วงเวลาและสินค้าขายดี</span>
            </span>
            <ChevronRight size={17} strokeWidth={2} className={styles.quickArrow} aria-hidden="true" />
          </Link>
        ) : null}

        {record ? (
          <Link href="/app/auction/sales/opening/new" className={styles.quickCard}>
            <span className={`${styles.quickIcon} ${styles.quickIconRose}`} aria-hidden="true">
              <History size={19} strokeWidth={2} />
            </span>
            <span className={styles.quickText}>
              <strong className={styles.quickTitle}>ยอดขายยกมา</strong>
              <span className={styles.quickSub}>บันทึกยอดค้างที่มีอยู่ก่อนใช้ระบบ</span>
            </span>
            <ChevronRight size={17} strokeWidth={2} className={styles.quickArrow} aria-hidden="true" />
          </Link>
        ) : null}
      </nav>

      {/* แถบค้นหาและตัวกรอง */}
      <AuctionToolbar q={q} type={type} status={status} sort={sort} />

      {/* ตารางรายการยอดขาย */}
      <section className={styles.tableCard} aria-labelledby="auction-sales">
        <div className={styles.tableBar}>
          <div className={styles.tableTitleGroup}>
            <h2 id="auction-sales" className={styles.tableTitle}>
              ยอดขายล่าสุด
            </h2>
            <span className={styles.tableCountChip}>{`${fmt(sales.total)} รายการ`}</span>
          </div>
          {sales.rows.length > 0 ? (
            <p className={styles.tableBarMeta}>
              ยอดรวมหน้านี้ <strong>{`${money(pageTotal)} บาท`}</strong>
            </p>
          ) : null}
        </div>

        <div className={styles.tableHead} aria-hidden="true">
          <span>ผู้ประมูล / เอกสาร</span>
          <span>วันที่ประมูล / ครบกำหนด</span>
          <span>รูปแบบ</span>
          <span className={styles.tableHeadEnd}>ยอดขาย</span>
          <span>สถานะ</span>
          <span className={styles.tableHeadEnd}>จัดการ</span>
        </div>

        {sales.rows.length === 0 ? (
          <div className={styles.emptyBox}>
            <span className={styles.emptyIcon} aria-hidden="true">
              {hasFilter ? <SearchX size={26} strokeWidth={1.8} /> : <Gavel size={26} strokeWidth={1.8} />}
            </span>
            <p className={styles.emptyTitle}>
              {q
                ? "ไม่พบยอดขายที่ตรงกับคำค้น"
                : hasFilter
                  ? "ไม่พบยอดขายตามตัวกรองที่เลือก"
                  : "ยังไม่มียอดขาย"}
            </p>
            <p className={styles.emptyDesc}>
              {hasFilter
                ? "ลองเปลี่ยนคำค้น ล้างตัวกรอง หรือเริ่มบันทึกยอดขายใหม่"
                : 'เริ่มต้นด้วยการกด "ขายประมูล" เพื่อบันทึกยอดขายรายการแรก'}
            </p>
            {hasFilter ? (
              <Link href="/app/auction" className={styles.emptyAction}>
                แสดงยอดขายทั้งหมด
              </Link>
            ) : record ? (
              <Link href="/app/auction/sales/new" className={styles.emptyAction}>
                <HandCoins size={16} strokeWidth={2.2} aria-hidden="true" />
                <span>บันทึกยอดขายแรก</span>
              </Link>
            ) : null}
          </div>
        ) : (
          <ul className={styles.tableList}>
            {sales.rows.map((row) => {
              const isOwnDraft = row.status === "draft" && row.makerId === actor.id;
              const detailHref = `/app/auction/sales/${row.id}`;
              const editHref = `/app/auction/sales/${row.id}/edit`;
              const rowHref = isOwnDraft ? editHref : detailHref;
              const debt = receivableBySale.get(row.id) ?? null;
              const isOpening = row.kind === "opening";
              const isCash = !isOpening && row.settlement === "cash";

              return (
                <li key={row.id} className={styles.tableRow}>
                  <div className={styles.saleCol}>
                    <Link href={rowHref} className={styles.saleLink}>
                      <span
                        className={`${styles.avatar} ${isOpening ? styles.avatarOpening : styles.avatarSale}`}
                        aria-hidden="true"
                      >
                        {isOpening ? <History size={18} strokeWidth={2} /> : initialOf(row.bidderName)}
                      </span>
                      <span className={styles.saleText}>
                        <span className={styles.saleName}>{row.bidderName}</span>
                        <span className={styles.saleMeta}>
                          {row.docNumber ? <span className={styles.docCode}>{row.docNumber}</span> : <span>ยังไม่ออกเลข</span>}
                          <span aria-hidden="true">·</span>
                          <span>{row.bidderCode}</span>
                        </span>
                      </span>
                    </Link>
                  </div>

                  <div className={styles.dateCol}>
                    <span className={styles.datePrimary}>
                      <Calendar size={13} strokeWidth={2} className={styles.dateIcon} aria-hidden="true" />
                      <span>{row.heldOn ? thaiDay(row.heldOn) : "ยอดขายยกมา"}</span>
                    </span>
                    <span className={styles.dateSub}>
                      <span>{`ครบกำหนด ${thaiDay(row.dueOn)}`}</span>
                      {debt && debt.daysOverdue > 0 ? (
                        <span className={styles.overduePill}>{`เกิน ${fmt(debt.daysOverdue)} วัน`}</span>
                      ) : null}
                    </span>
                  </div>

                  <div className={styles.typeCol}>
                    <span
                      className={`${styles.typeBadge} ${
                        isOpening ? styles.typeOpening : isCash ? styles.typeCash : styles.typeInstallment
                      }`}
                    >
                      {isOpening ? (
                        <History size={12} strokeWidth={2.2} aria-hidden="true" />
                      ) : isCash ? (
                        <Banknote size={12} strokeWidth={2.2} aria-hidden="true" />
                      ) : (
                        <CalendarClock size={12} strokeWidth={2.2} aria-hidden="true" />
                      )}
                      <span>{isOpening ? "ยอดยกมา" : isCash ? "เงินสด" : "ผ่อนชำระ"}</span>
                    </span>
                    <span className={styles.typeSub}>
                      {!isOpening && row.itemCount > 0 ? `${fmt(row.itemCount)} รายการ · ${row.makerName}` : row.makerName}
                    </span>
                  </div>

                  <div className={styles.amountCol}>
                    {row.total === "0.00" ? (
                      <span className={styles.amountMuted}>—</span>
                    ) : (
                      <span className={styles.amountMain}>{`${money(row.total)} บาท`}</span>
                    )}
                    {debt ? (
                      <span className={[styles.amountDebt, debt.daysOverdue > 0 ? styles.amountDebtOverdue : null].filter(Boolean).join(" ")}>
                        {`ค้าง ${money(debt.outstanding)} บาท`}
                      </span>
                    ) : null}
                  </div>

                  <div className={styles.statusCol}>
                    <StatusBadge status={row.status} round={row.round} postedWord="บันทึกแล้ว" />
                  </div>

                  <div className={styles.actionsCol}>
                    {isOwnDraft ? (
                      <Link href={editHref} className={styles.actionEdit}>
                        <Pencil size={13} strokeWidth={2.2} aria-hidden="true" />
                        แก้ไข
                      </Link>
                    ) : null}
                    {record && debt ? (
                      <Link href={`/app/auction/sales/${row.id}/pay`} className={styles.actionPay}>
                        <Banknote size={13} strokeWidth={2.2} aria-hidden="true" />
                        รับชำระ
                      </Link>
                    ) : null}
                    <Link href={detailHref} className={styles.actionBtn}>
                      ดูข้อมูล
                    </Link>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {sales.total > 0 ? (
          <div className={styles.tableFoot}>
            <p className={styles.footRange}>
              แสดง <strong>{`${fmt(rangeStart)}–${fmt(rangeEnd)}`}</strong> จาก <strong>{fmt(sales.total)}</strong> รายการ
            </p>
            {pages > 1 ? (
              <nav className={styles.pager} aria-label="เลือกหน้ารายการ">
                {pageNo > 1 ? (
                  <Link href={auctionHref({ q, type, status, sort, page: pageNo - 1 })} className={styles.pageLink}>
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
                    <Link key={item} href={auctionHref({ q, type, status, sort, page: item })} className={styles.pageLink}>
                      {item}
                    </Link>
                  ),
                )}

                {pageNo < pages ? (
                  <Link href={auctionHref({ q, type, status, sort, page: pageNo + 1 })} className={styles.pageLink}>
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
