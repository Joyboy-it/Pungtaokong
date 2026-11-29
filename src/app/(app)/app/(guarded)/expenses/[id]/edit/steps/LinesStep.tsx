"use client";

import Decimal from "decimal.js";
import { Trash2 } from "lucide-react";
import { MoneyError, formatThb, lineAmount, sumMoney } from "@/lib/money";
import { Button } from "@/ui/Button";
import { MoneyField } from "@/ui/MoneyField";
import { parseMoneyInput, parseQuantityInput } from "@/ui/money-input";
import { TextField } from "@/ui/TextField";
import styles from "../../../expenses.module.css";
import type { CategoryOption, Line, StepProps } from "../wizard-types";

type Props = StepProps & { categories: CategoryOption[] };

/** ยอดบรรทัด = จำนวน × ราคาต่อหน่วย ปัด 2 ตำแหน่ง คืน null ถ้ายังกรอกไม่ครบ ผิดรูปแบบ ยอดไม่เกิน 0 หรือสูงเกินรับ */
export function lineAmountOf(line: Line): Decimal | null {
  const quantity = parseQuantityInput(line.quantity);
  const unitPrice = parseMoneyInput(line.unitPrice);
  if (quantity === null || unitPrice === null || unitPrice.lte(0)) return null;
  try {
    const amount = lineAmount(quantity, unitPrice);
    return amount.gt(0) ? amount : null;
  } catch (error) {
    if (error instanceof MoneyError) return null;
    throw error;
  }
}

export function linesTotal(lines: Line[]): Decimal {
  return sumMoney(lines.flatMap((line) => lineAmountOf(line) ?? []));
}

export function LinesStep({ form, errors, update, categories }: Props) {
  const change = (key: string, patch: Partial<Line>) =>
    update({ lines: form.lines.map((line) => (line.key === key ? { ...line, ...patch } : line)) });
  const nameOf = (id: string) => categories.find((category) => category.id === id)?.label ?? "ไม่พบหมวด";

  return (
    <>
      {errors.lines ? <p className={styles.fieldError}>{errors.lines}</p> : null}
      {form.lines.length === 0 ? <p className={styles.empty}>ยังไม่มีรายการ กดหมวดรายจ่ายเพื่อเพิ่มลงบิล</p> : null}
      <div className={styles.lineList}>
        {form.lines.length > 0 ? (
          <div className={styles.lineHead} aria-hidden="true">
            <span>หมวด</span>
            <span>รายละเอียด</span>
            <span>จำนวน</span>
            <span>ราคาต่อหน่วย</span>
            <span>ยอดรวม</span>
            <span />
          </div>
        ) : null}
        {form.lines.map((line, index) => {
          const lineErrors = errors.lineErrors?.[line.key];
          const amount = lineAmountOf(line);
          return (
            <section key={line.key} className={styles.lineBox} aria-label={`รายการที่ ${index + 1}`}>
              <h3 id={`line-cat-${line.key}`} className={styles.lineName}>
                {nameOf(line.categoryId)}
              </h3>
              <div className={styles.lineDesc}>
                <TextField
                  label="รายละเอียด (ไม่บังคับ)"
                  value={line.description}
                  onChange={(e) => change(line.key, { description: e.target.value })}
                  autoComplete="off"
                />
              </div>
              <div className={styles.lineQty}>
                <TextField
                  id={`line-qty-${line.key}`}
                  label="จำนวน"
                  value={line.quantity}
                  inputMode="decimal"
                  onChange={(e) => change(line.key, { quantity: e.target.value })}
                  autoComplete="off"
                  error={lineErrors?.quantity}
                />
              </div>
              <div className={styles.linePrice}>
                <MoneyField
                  id={`line-price-${line.key}`}
                  label="ราคาต่อหน่วย (บาท)"
                  value={line.unitPrice}
                  onChange={(value) => change(line.key, { unitPrice: value })}
                  error={lineErrors?.unitPrice}
                />
              </div>
              <p className={styles.lineTotal}>
                <span className={styles.lineTotalLabel}>{`ยอดรวมของบรรทัดที่ ${index + 1}`}</span>
                <span>{amount ? `${formatThb(amount)} บาท` : "–"}</span>
              </p>
              <Button
                variant="secondary"
                icon={Trash2}
                className={styles.lineDelete}
                aria-label={`ลบบรรทัดที่ ${index + 1}`}
                onClick={() => update({ lines: form.lines.filter((item) => item.key !== line.key) })}
              >
                ลบ
              </Button>
              {lineErrors?.categoryId ? <p className={styles.fieldError}>{lineErrors.categoryId}</p> : null}
            </section>
          );
        })}
      </div>
    </>
  );
}
