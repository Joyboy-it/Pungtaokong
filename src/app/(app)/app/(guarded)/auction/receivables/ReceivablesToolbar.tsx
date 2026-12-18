"use client";

import { RotateCcw, Search, X } from "lucide-react";
import Link from "next/link";
import type { AgingBucket, FollowUpFilter } from "@/modules/auction";
import { receivablesHref } from "./href";
import styles from "./receivables.module.css";

type Props = {
  q: string;
  bucket?: AgingBucket;
  bidder?: string;
  followUp: FollowUpFilter | "";
};

export function ReceivablesToolbar({ q, bucket, bidder, followUp }: Props) {
  const hasFilter = Boolean(q || bucket || bidder || followUp);

  return (
    <div className={styles.toolbar}>
      <form method="get" action="/app/auction/receivables" role="search" className={styles.searchForm}>
        {bucket ? <input type="hidden" name="bucket" value={bucket} /> : null}
        {bidder ? <input type="hidden" name="bidder" value={bidder} /> : null}
        {followUp ? <input type="hidden" name="followUp" value={followUp} /> : null}
        <div className={styles.searchWrap}>
          <Search size={16} strokeWidth={2} className={styles.searchIcon} aria-hidden="true" />
          <input
            type="search"
            name="q"
            defaultValue={q}
            key={q}
            className={styles.searchInput}
            aria-label="ค้นหาลูกหนี้ค้างชำระ"
            placeholder="ค้นหาชื่อผู้ประมูล รหัส PTY เลขที่บิล หรือผู้ติดตาม..."
            autoComplete="off"
          />
          {q ? (
            <Link
              href={receivablesHref({ bucket, bidder, followUp })}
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
        <nav className={styles.segment} aria-label="กรองตามสถานะการติดตาม">
          <Link
            href={receivablesHref({ q, bucket, bidder, followUp: "" })}
            className={followUp === "" ? styles.segItemActive : styles.segItem}
            aria-current={followUp === "" ? "page" : undefined}
          >
            ทั้งหมด
          </Link>
          <Link
            href={receivablesHref({ q, bucket, bidder, followUp: "none" })}
            className={followUp === "none" ? styles.segItemActive : styles.segItem}
            aria-current={followUp === "none" ? "page" : undefined}
          >
            ยังไม่เคยติดตาม
          </Link>
          <Link
            href={receivablesHref({ q, bucket, bidder, followUp: "followed" })}
            className={followUp === "followed" ? styles.segItemActive : styles.segItem}
            aria-current={followUp === "followed" ? "page" : undefined}
          >
            ติดตามแล้ว
          </Link>
        </nav>

        {hasFilter ? (
          <Link href="/app/auction/receivables" className={styles.resetLink}>
            <RotateCcw size={14} strokeWidth={2.2} aria-hidden="true" />
            <span>ล้างตัวกรอง</span>
          </Link>
        ) : null}
      </div>
    </div>
  );
}
