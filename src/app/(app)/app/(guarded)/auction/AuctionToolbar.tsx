"use client";

import { ArrowUpDown, RotateCcw, Search, SlidersHorizontal, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { SaleSort, SaleStatusFilter, SaleTypeFilter } from "@/modules/auction";
import { auctionHref } from "./href";
import styles from "./auction-home.module.css";

type Props = {
  q: string;
  type: SaleTypeFilter | "";
  status: SaleStatusFilter | "";
  sort: SaleSort;
};

export function AuctionToolbar({ q, type, status, sort }: Props) {
  const router = useRouter();
  const hasFilter = Boolean(q || type || status || sort !== "newest");

  return (
    <div className={styles.toolbar}>
      <form method="get" action="/app/auction" role="search" className={styles.searchForm}>
        {type ? <input type="hidden" name="type" value={type} /> : null}
        {status ? <input type="hidden" name="status" value={status} /> : null}
        {sort !== "newest" ? <input type="hidden" name="sort" value={sort} /> : null}
        <div className={styles.searchWrap}>
          <Search size={16} strokeWidth={2} className={styles.searchIcon} aria-hidden="true" />
          <input
            type="search"
            name="q"
            defaultValue={q}
            key={q}
            className={styles.searchInput}
            aria-label="ค้นหายอดขายประมูล"
            placeholder="ค้นหาชื่อผู้ประมูล รหัส PTY หรือเลขที่เอกสาร..."
            autoComplete="off"
          />
          {q ? (
            <Link
              href={auctionHref({ type, status, sort })}
              className={styles.clearBtn}
              aria-label="ล้างคำค้นหา"
              title="ล้างคำค้นหา"
            >
              <X size={15} strokeWidth={2.2} aria-hidden="true" />
            </Link>
          ) : null}
        </div>
        <button type="submit" className={styles.searchSubmit}>
          <Search size={15} strokeWidth={2.2} aria-hidden="true" />
          <span>ค้นหา</span>
        </button>
      </form>

      <div className={styles.filterGroup}>
        <nav className={styles.segment} aria-label="กรองตามรูปแบบการขาย">
          <Link
            href={auctionHref({ q, type: "", status, sort })}
            className={type === "" ? styles.segItemActive : styles.segItem}
            aria-current={type === "" ? "page" : undefined}
          >
            ทั้งหมด
          </Link>
          <Link
            href={auctionHref({ q, type: "cash", status, sort })}
            className={type === "cash" ? styles.segItemActive : styles.segItem}
            aria-current={type === "cash" ? "page" : undefined}
          >
            เงินสด
          </Link>
          <Link
            href={auctionHref({ q, type: "installment", status, sort })}
            className={type === "installment" ? styles.segItemActive : styles.segItem}
            aria-current={type === "installment" ? "page" : undefined}
          >
            ผ่อนชำระ
          </Link>
          <Link
            href={auctionHref({ q, type: "opening", status, sort })}
            className={type === "opening" ? styles.segItemActive : styles.segItem}
            aria-current={type === "opening" ? "page" : undefined}
          >
            ยอดยกมา
          </Link>
        </nav>

        <label className={styles.selectPill}>
          <SlidersHorizontal size={15} strokeWidth={2} className={styles.selectIcon} aria-hidden="true" />
          <span className={styles.srOnly}>กรองตามสถานะ</span>
          <select
            className={styles.selectControl}
            value={status}
            onChange={(e) => router.push(auctionHref({ q, type, status: e.target.value as SaleStatusFilter | "", sort }))}
          >
            <option value="">สถานะ: ทั้งหมด</option>
            <option value="in_progress">กำลังดำเนินการ</option>
            <option value="draft">ร่าง</option>
            <option value="pending_review">รอตรวจสอบ</option>
            <option value="pending_approval">รออนุมัติ</option>
            <option value="posted">บันทึกแล้ว</option>
            <option value="rejected">ไม่อนุมัติ</option>
            <option value="cancelled">ยกเลิกแล้ว</option>
          </select>
        </label>

        <label className={styles.selectPill}>
          <ArrowUpDown size={15} strokeWidth={2} className={styles.selectIcon} aria-hidden="true" />
          <span className={styles.srOnly}>เรียงลำดับ</span>
          <select
            className={styles.selectControl}
            value={sort}
            onChange={(e) => router.push(auctionHref({ q, type, status, sort: e.target.value as SaleSort }))}
          >
            <option value="newest">เรียง: บันทึกล่าสุด</option>
            <option value="held_desc">เรียง: วันประมูลล่าสุด</option>
            <option value="total_desc">เรียง: ยอดมากไปน้อย</option>
            <option value="due_asc">เรียง: ครบกำหนดใกล้สุด</option>
          </select>
        </label>

        {hasFilter ? (
          <Link href="/app/auction" className={styles.resetLink}>
            <RotateCcw size={14} strokeWidth={2.2} aria-hidden="true" />
            <span>ล้างตัวกรอง</span>
          </Link>
        ) : null}
      </div>
    </div>
  );
}
