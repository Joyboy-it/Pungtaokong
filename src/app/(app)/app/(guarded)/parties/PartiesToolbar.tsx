"use client";

import { ArrowUpDown, RotateCcw, Search, SlidersHorizontal, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { PartyKind, PartyRoleFilter, PartySort } from "@/modules/parties";
import { partiesHref } from "./href";
import styles from "./parties.module.css";

type Props = {
  q: string;
  kind: PartyKind | "";
  role: PartyRoleFilter | "";
  sort: PartySort;
};

export function PartiesToolbar({ q, kind, role, sort }: Props) {
  const router = useRouter();
  const hasFilter = Boolean(q || kind || role || sort !== "newest");

  return (
    <div className={styles.toolbar}>
      <form method="get" action="/app/parties" role="search" className={styles.searchForm}>
        {kind ? <input type="hidden" name="kind" value={kind} /> : null}
        {role ? <input type="hidden" name="role" value={role} /> : null}
        {sort !== "newest" ? <input type="hidden" name="sort" value={sort} /> : null}
        <div className={styles.searchWrap}>
          <Search size={16} strokeWidth={2} className={styles.searchIcon} aria-hidden="true" />
          <input
            type="search"
            name="q"
            defaultValue={q}
            key={q}
            className={styles.searchInput}
            aria-label="ค้นหาบุคคลภายนอก"
            placeholder="ค้นหาชื่อ รหัส PTY เบอร์โทร หรือที่อยู่..."
            autoComplete="off"
          />
          {q ? (
            <Link href={partiesHref({ kind, role, sort })} className={styles.clearBtn} aria-label="ล้างคำค้นหา" title="ล้างคำค้นหา">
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
        <nav className={styles.segment} aria-label="กรองตามประเภท">
          <Link href={partiesHref({ q, kind: "", role, sort })} className={kind === "" ? styles.segItemActive : styles.segItem} aria-current={kind === "" ? "page" : undefined}>
            ทั้งหมด
          </Link>
          <Link
            href={partiesHref({ q, kind: "person", role, sort })}
            className={kind === "person" ? styles.segItemActive : styles.segItem}
            aria-current={kind === "person" ? "page" : undefined}
          >
            บุคคลธรรมดา
          </Link>
          <Link
            href={partiesHref({ q, kind: "company", role, sort })}
            className={kind === "company" ? styles.segItemActive : styles.segItem}
            aria-current={kind === "company" ? "page" : undefined}
          >
            บริษัท/ร้านค้า
          </Link>
        </nav>

        <label className={styles.selectPill}>
          <SlidersHorizontal size={15} strokeWidth={2} className={styles.selectIcon} aria-hidden="true" />
          <span className={styles.srOnly}>กรองตามบทบาท</span>
          <select
            className={styles.selectControl}
            value={role}
            onChange={(e) => router.push(partiesHref({ q, kind, role: e.target.value as PartyRoleFilter | "", sort }))}
          >
            <option value="">บทบาท: ทั้งหมด</option>
            <option value="bidder">ผู้ประมูล</option>
            <option value="donor">ผู้บริจาค</option>
            <option value="both">ทั้งผู้ประมูลและผู้บริจาค</option>
            <option value="none">ยังไม่มีรายการ</option>
          </select>
        </label>

        <label className={styles.selectPill}>
          <ArrowUpDown size={15} strokeWidth={2} className={styles.selectIcon} aria-hidden="true" />
          <span className={styles.srOnly}>เรียงลำดับ</span>
          <select
            className={styles.selectControl}
            value={sort}
            onChange={(e) => router.push(partiesHref({ q, kind, role, sort: e.target.value as PartySort }))}
          >
            <option value="newest">เรียง: เพิ่มล่าสุด</option>
            <option value="name">เรียง: ชื่อ ก–ฮ</option>
            <option value="code">เรียง: รหัส PTY</option>
          </select>
        </label>

        {hasFilter ? (
          <Link href="/app/parties" className={styles.resetLink}>
            <RotateCcw size={14} strokeWidth={2.2} aria-hidden="true" />
            <span>ล้างตัวกรอง</span>
          </Link>
        ) : null}
      </div>
    </div>
  );
}
