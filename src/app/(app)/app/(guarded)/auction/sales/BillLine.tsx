"use client";

import type Decimal from "decimal.js";
import { Minus, Package, Plus, StickyNote, Trash2 } from "lucide-react";
import { useState } from "react";
import { formatThb } from "@/lib/money";
import { Button } from "@/ui/Button";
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
};

/** จำนวนที่พิมพ์ไว้ ถ้าเป็นจำนวนเต็มตั้งแต่ 1 ขึ้นไป ไม่เช่นนั้น null */
function validQuantity(text: string): number | null {
  const value = text.trim();
  return /^\d+$/.test(value) && Number(value) >= 1 ? Number(value) : null;
}

/** หนึ่งบรรทัดของบิล: สินค้า, จำนวนด้วยปุ่ม − +, ราคา, ยอดรวม และปุ่มลบ หมายเหตุซ่อนไว้จนกดเพิ่ม */
export function BillLine({ index, row, problem, amount, onChange, onRemove }: Props) {
  const [noteOpen, setNoteOpen] = useState(row.note.trim() !== "");
  const quantity = validQuantity(row.quantity);
  const qtyId = `line-qty-${row.key}`;
  const qtyErrorId = `${qtyId}-error`;
  const number = index + 1;

  return (
    <section className={styles.lineBox} aria-label={`รายการที่ ${number}`}>
      <div className={styles.lineProduct}>
        <span className={styles.lineThumb} aria-hidden="true">
          <Package size={26} strokeWidth={1.75} aria-hidden="true" />
        </span>
        <h3 id={`line-name-${row.key}`} className={styles.lineName} tabIndex={-1}>
          {row.name}
          {row.location ? <span className={styles.lineWhere}>{`สำหรับ ${row.location}`}</span> : null}
        </h3>
      </div>

      <div className={styles.lineQty}>
        <span className={styles.lineCaption} aria-hidden="true">
          จำนวน
        </span>
        <div className={styles.stepper}>
          <button
            type="button"
            className={styles.stepBtn}
            aria-label={`ลดจำนวนบรรทัดที่ ${number}`}
            disabled={quantity === null || quantity <= 1}
            onClick={() => quantity !== null && onChange({ quantity: String(quantity - 1) })}
          >
            <Minus size={22} strokeWidth={2.5} aria-hidden="true" />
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
            <Plus size={22} strokeWidth={2.5} aria-hidden="true" />
          </button>
        </div>
        {problem?.quantity ? (
          <p id={qtyErrorId} className={styles.fieldError}>
            {problem.quantity}
          </p>
        ) : null}
      </div>

      <div className={styles.linePrice}>
        <MoneyField id={`line-price-${row.key}`} label="ราคา (บาท)" value={row.price} onChange={(value) => onChange({ price: value })} error={problem?.price} />
      </div>

      <p className={styles.lineTotal}>
        <span className={styles.lineCaption} aria-hidden="true">
          ยอดรวม
        </span>
        <span className={styles.srOnly}>{`ยอดรวมของบรรทัดที่ ${number}`}</span>
        <span className={styles.lineAmount}>{amount ? `${formatThb(amount)} บาท` : "–"}</span>
      </p>

      <Button variant="secondary" icon={Trash2} className={styles.lineDelete} aria-label={`ลบบรรทัดที่ ${number}`} onClick={onRemove}>
        ลบ
      </Button>

      <div className={styles.lineNote}>
        {noteOpen ? (
          <TextField label={`หมายเหตุบรรทัดที่ ${number}`} value={row.note} onChange={(e) => onChange({ note: e.target.value })} autoComplete="off" />
        ) : (
          <Button variant="secondary" icon={StickyNote} className={styles.noteToggle} aria-label={`เพิ่มหมายเหตุบรรทัดที่ ${number}`} onClick={() => setNoteOpen(true)}>
            เพิ่มหมายเหตุ
          </Button>
        )}
      </div>

      {problem?.product ? <p className={styles.fieldError}>{problem.product}</p> : null}
    </section>
  );
}
