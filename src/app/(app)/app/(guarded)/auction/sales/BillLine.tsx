"use client";

import type Decimal from "decimal.js";
import { Minus, Plus, StickyNote, Trash2 } from "lucide-react";
import { useState } from "react";
import { formatThb } from "@/lib/money";
import { MoneyField } from "@/ui/MoneyField";
import { TextField } from "@/ui/TextField";
import type { Row, RowProblems } from "./sale-draft";
import styles from "./sale-counter.module.css";

type Props = {
  /** ลำดับบรรทัดในบิล เริ่มที่ 0 */
  index: number;
  row: Row;
  problem?: RowProblems | undefined;
  amount: Decimal | null;
  onChange: (patch: Partial<Row>) => void;
  onRemove: () => void;
  onPriceEnter?: () => void;
};

/** จำนวนที่พิมพ์ไว้ ถ้าเป็นจำนวนเต็มตั้งแต่ 1 ขึ้นไป ไม่เช่นนั้น null */
function validQuantity(text: string): number | null {
  const value = text.trim();
  return /^\d+$/.test(value) && Number(value) >= 1 ? Number(value) : null;
}

/** หนึ่งบรรทัดของบิลแบบ 2 แถวกระชับ: แถวบนชื่อ+ยอดรวม+ปุ่มย่อย, แถวล่างจำนวน×ราคา */
export function BillLine({ index, row, problem, amount, onChange, onRemove, onPriceEnter }: Props) {
  const [noteOpen, setNoteOpen] = useState(row.note.trim() !== "");
  const quantity = validQuantity(row.quantity);
  const qtyId = `line-qty-${row.key}`;
  const qtyErrorId = `${qtyId}-error`;
  const number = index + 1;

  return (
    <section className={styles.lineBox} aria-label={`รายการที่ ${number}`}>
      <div className={styles.lineTop}>
        <div className={styles.lineTitleWrap}>
          <span className={styles.lineIndex} aria-hidden="true">
            {`${number}.`}
          </span>
          <h3 id={`line-name-${row.key}`} className={styles.lineName} tabIndex={-1}>
            <span>{row.name}</span>
            {row.location ? <span className={styles.lineWhere}>{`สำหรับ ${row.location}`}</span> : null}
          </h3>
        </div>

        <div className={styles.lineRight}>
          <p className={styles.lineTotal}>
            <span className={styles.srOnly}>{`ยอดรวมของบรรทัดที่ ${number}`}</span>
            <span className={styles.lineAmount}>{amount ? `${formatThb(amount)} บาท` : "–"}</span>
          </p>
          {!noteOpen ? (
            <button
              type="button"
              className={styles.iconAction}
              aria-label={`เพิ่มหมายเหตุบรรทัดที่ ${number}`}
              title="เพิ่มหมายเหตุ"
              onClick={() => setNoteOpen(true)}
            >
              <StickyNote size={16} strokeWidth={2} aria-hidden="true" />
            </button>
          ) : null}
          <button
            type="button"
            className={`${styles.iconAction} ${styles.iconDelete}`}
            aria-label={`ลบบรรทัดที่ ${number}`}
            title="ลบรายการ"
            onClick={onRemove}
          >
            <Trash2 size={16} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className={styles.lineControls}>
        <div className={styles.lineQty}>
          <div className={styles.stepper}>
            <button
              type="button"
              className={styles.stepBtn}
              aria-label={`ลดจำนวนบรรทัดที่ ${number}`}
              disabled={quantity === null || quantity <= 1}
              onClick={() => quantity !== null && onChange({ quantity: String(quantity - 1) })}
            >
              <Minus size={16} strokeWidth={2.5} aria-hidden="true" />
            </button>
            <label htmlFor={qtyId} className={styles.srOnly}>
              จำนวน
            </label>
            <input
              id={qtyId}
              className={`${styles.qtyInput} ${problem?.quantity ? styles.qtyInvalid : ""}`}
              value={row.quantity}
              inputMode="numeric"
              autoComplete="off"
              aria-invalid={problem?.quantity ? true : undefined}
              aria-describedby={problem?.quantity ? qtyErrorId : undefined}
              onChange={(e) => onChange({ quantity: e.target.value })}
            />
            <button type="button" className={styles.stepBtn} aria-label={`เพิ่มจำนวนบรรทัดที่ ${number}`} onClick={() => onChange({ quantity: String((quantity ?? 0) + 1) })}>
              <Plus size={16} strokeWidth={2.5} aria-hidden="true" />
            </button>
          </div>
          {problem?.quantity ? (
            <p id={qtyErrorId} className={styles.fieldError}>
              {problem.quantity}
            </p>
          ) : null}
        </div>

        <span className={styles.multiply} aria-hidden="true">
          ×
        </span>

        <div className={styles.linePrice}>
          <MoneyField
            id={`line-price-${row.key}`}
            label="ราคา (บาท)"
            compact
            value={row.price}
            onChange={(value) => onChange({ price: value })}
            onKeyDown={(event) => {
              if (event.key === "Enter" && onPriceEnter) {
                event.preventDefault();
                onPriceEnter();
              }
            }}
            error={problem?.price}
          />
        </div>
      </div>

      {noteOpen ? (
        <div className={styles.lineNote}>
          <TextField label={`หมายเหตุบรรทัดที่ ${number}`} compact value={row.note} onChange={(e) => onChange({ note: e.target.value })} autoComplete="off" />
        </div>
      ) : null}

      {problem?.product ? <p className={styles.fieldError}>{problem.product}</p> : null}
    </section>
  );
}
