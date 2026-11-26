"use client";

import Decimal from "decimal.js";
import { Plus, Trash2 } from "lucide-react";
import { formatThb, sumMoney } from "@/lib/money";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { MoneyField } from "@/ui/MoneyField";
import { parseMoneyInput } from "@/ui/money-input";
import { SelectField } from "@/ui/SelectField";
import { TextField } from "@/ui/TextField";
import styles from "../../../expenses.module.css";
import type { CategoryOption, Line, StepProps } from "../wizard-types";

type Props = StepProps & { categories: CategoryOption[]; newLine: () => Line };

export function linesTotal(lines: Line[]): Decimal {
  return sumMoney(
    lines.flatMap((line) => {
      const value = parseMoneyInput(line.amount);
      return value && value.gt(0) ? [value] : [];
    }),
  );
}

export function LinesStep({ form, errors, update, categories, newLine }: Props) {
  const change = (key: string, patch: Partial<Line>) =>
    update({ lines: form.lines.map((line) => (line.key === key ? { ...line, ...patch } : line)) });

  return (
    <>
      {errors.lines ? <Banner tone="error">{errors.lines}</Banner> : null}
      {form.lines.map((line, index) => {
        const lineErrors = errors.lineErrors?.[line.key];
        return (
          <section key={line.key} className={styles.lineBox} aria-label={`รายการที่ ${index + 1}`}>
            <h3>{`รายการที่ ${index + 1}`}</h3>
            <SelectField
              label="หมวดรายจ่าย"
              value={line.categoryId}
              options={[{ value: "", label: "เลือกหมวดรายจ่าย" }, ...categories.map((c) => ({ value: c.id, label: c.label }))]}
              onChange={(e) => change(line.key, { categoryId: e.target.value })}
              error={lineErrors?.categoryId}
            />
            <TextField
              label="รายละเอียด (ไม่บังคับ)"
              value={line.description}
              onChange={(e) => change(line.key, { description: e.target.value })}
              autoComplete="off"
            />
            <MoneyField
              label="ยอดเงิน (บาท)"
              value={line.amount}
              onChange={(value) => change(line.key, { amount: value })}
              error={lineErrors?.amount}
            />
            {form.lines.length > 1 ? (
              <Button
                variant="secondary"
                icon={Trash2}
                aria-label={`ลบบรรทัดที่ ${index + 1}`}
                onClick={() => update({ lines: form.lines.filter((l) => l.key !== line.key) })}
              >
                ลบบรรทัด
              </Button>
            ) : null}
          </section>
        );
      })}
      <Button variant="secondary" icon={Plus} onClick={() => update({ lines: [...form.lines, newLine()] })}>
        เพิ่มรายการ
      </Button>
      <p className={styles.total} aria-live="polite">
        รวม {formatThb(linesTotal(form.lines))} บาท
      </p>
    </>
  );
}
