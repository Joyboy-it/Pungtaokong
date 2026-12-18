"use client";

import { CalendarDays, Lock, UserRound } from "lucide-react";
import { DateField } from "@/ui/DateField";
import { thaiDay } from "../../format";
import type { BidderChoice } from "../actions";
import { BidderSearch } from "./BidderSearch";
import styles from "./sale-counter.module.css";

type Props = {
  /** บันทึกร่างแล้ว: วันที่และผู้ประมูลเปลี่ยนไม่ได้ */
  locked: boolean;
  heldOn: string;
  bidder: BidderChoice | null;
  bidders: BidderChoice[];
  errors: { heldOn?: string; bidder?: string };
  addHref: string;
  onDateChange: (value: string) => void;
  onBidderSelect: (value: BidderChoice) => void;
};

/** แถบข้อมูลผู้ประมูลและวันที่ประมูลแบบกะทัดรัดในแถวบนสุดของเคาน์เตอร์ขาย */
export function PartyBar({ locked, heldOn, bidder, bidders, errors, addHref, onDateChange, onBidderSelect }: Props) {
  return (
    <section id="section-party" className={styles.partyRow} aria-labelledby="panel-party">
      <h2 id="panel-party" className={styles.srOnly}>
        วันที่ประมูลและผู้ชนะ
      </h2>
      {locked ? (
        <div className={styles.lockedRow}>
          <div className={styles.partyCard}>
            <span className={styles.partyIcon}>
              <CalendarDays size={20} strokeWidth={2} aria-hidden="true" />
            </span>
            <dl className={styles.partyText}>
              <dt>วันที่ประมูล</dt>
              <dd>{thaiDay(heldOn)}</dd>
            </dl>
          </div>
          <div className={styles.partyCard}>
            <span className={styles.partyIcon}>
              <UserRound size={20} strokeWidth={2} aria-hidden="true" />
            </span>
            <dl className={styles.partyText}>
              <dt>ผู้ประมูล</dt>
              <dd>{bidder?.name}</dd>
              {bidder ? <dd className={styles.partySub}>{[bidder.code, bidder.phone].filter(Boolean).join(" · ")}</dd> : null}
            </dl>
          </div>
          <p className={`${styles.lockNotice} ${styles.partyWide}`}>
            <Lock size={14} strokeWidth={2.2} aria-hidden="true" />
            <span>เปลี่ยนวันที่ประมูลหรือผู้ประมูลไม่ได้หลังบันทึกร่างแล้ว หากเลือกผิด ให้สร้างยอดขายใหม่</span>
          </p>
        </div>
      ) : (
        <div className={styles.partyGrid}>
          <div className={`${styles.partyCard} ${styles.dateCard}`}>
            <span className={styles.partyIcon}>
              <CalendarDays size={20} strokeWidth={2} aria-hidden="true" />
            </span>
            <div className={styles.partyField}>
              <DateField
                id="sale-date"
                label="วันที่ประมูล"
                shortcuts={false}
                echo={false}
                value={heldOn}
                onChange={onDateChange}
                error={errors.heldOn}
              />
            </div>
          </div>
          <BidderSearch selected={bidder} initial={bidders} onSelect={onBidderSelect} error={errors.bidder} addHref={addHref} />
        </div>
      )}
    </section>
  );
}
