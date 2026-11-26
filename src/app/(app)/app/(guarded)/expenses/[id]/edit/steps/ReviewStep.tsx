"use client";

import { Pencil } from "lucide-react";
import type { ReactNode } from "react";
import { formatThb } from "@/lib/money";
import type { ExpensePreview } from "@/modules/expenses";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { StatusBadge } from "@/ui/StatusBadge";
import { TextField } from "@/ui/TextField";
import { FIELD_LABELS } from "../../../../field-labels";
import { FLAG_HINTS, FLAG_LABELS, GENERAL_PURPOSE } from "../../../labels";
import { money, thaiDay } from "../../../../format";
import styles from "../../../expenses.module.css";
import { GENERAL } from "../wizard-types";
import type { CategoryOption, Option, StepProps, WizardFile } from "../wizard-types";
import { linesTotal } from "./LinesStep";

type Props = StepProps & {
  categories: CategoryOption[];
  purposes: Option[];
  files: WizardFile[];
  preview: ExpensePreview;
  onEdit: (step: number) => void;
};

function Section({ title, step, onEdit, children }: { title: string; step: number; onEdit: (step: number) => void; children: ReactNode }) {
  return (
    <section className={styles.section}>
      <div className={styles.sectionHead}>
        <h3>{title}</h3>
        <Button variant="secondary" icon={Pencil} aria-label={`แก้ไข${title}`} onClick={() => onEdit(step)}>
          แก้ไข
        </Button>
      </div>
      {children}
    </section>
  );
}

export function ReviewStep({ form, errors, update, categories, purposes, files, preview, onEdit }: Props) {
  const categoryName = new Map(categories.map((c) => [c.id, c.label]));
  const purposeName = form.purpose === GENERAL ? GENERAL_PURPOSE : (purposes.find((p) => p.id === form.purpose)?.name ?? GENERAL_PURPOSE);
  const missing = preview.missing.map((field) => FIELD_LABELS[field] ?? field);

  return (
    <>
      {missing.length > 0 ? <Banner tone="error">{`ยังกรอกไม่ครบ: ${missing.join(", ")} กรุณากลับไปแก้ไข`}</Banner> : null}
      {preview.flags.length > 0 ? (
        <Banner tone="warning">
          รายการนี้จะถูกทำเครื่องหมายให้ผู้ตรวจสอบเห็น:
          <ul className={styles.flagList}>
            {preview.flags.map((flag) => (
              <li key={flag}>{`${FLAG_LABELS[flag]} (${FLAG_HINTS[flag]})`}</li>
            ))}
          </ul>
        </Banner>
      ) : null}

      <Section title="ผู้รับเงินและวันที่" step={1} onEdit={onEdit}>
        <dl className={styles.summary}>
          <div className={styles.summaryRow}>
            <dt>ผู้รับเงิน</dt>
            <dd>{form.payee}</dd>
          </div>
          {form.vendorRef ? (
            <div className={styles.summaryRow}>
              <dt>เลขที่ใบเสร็จ</dt>
              <dd>{form.vendorRef}</dd>
            </div>
          ) : null}
          <div className={styles.summaryRow}>
            <dt>วันที่</dt>
            <dd>{form.expenseDate ? thaiDay(form.expenseDate) : "ยังไม่ระบุ"}</dd>
          </div>
          {form.backdatedReason && preview.flags.includes("backdated") ? (
            <div className={styles.summaryRow}>
              <dt>เหตุผลที่ย้อนหลัง</dt>
              <dd>{form.backdatedReason}</dd>
            </div>
          ) : null}
        </dl>
      </Section>

      <Section title="รายการและยอดเงิน" step={2} onEdit={onEdit}>
        <dl className={styles.summary}>
          {form.lines.map((line) => (
            <div key={line.key} className={styles.summaryRow}>
              <dt>{[categoryName.get(line.categoryId), line.description].filter(Boolean).join(" · ")}</dt>
              <dd>{line.amount ? `${line.amount} บาท` : "-"}</dd>
            </div>
          ))}
        </dl>
        <p className={styles.total}>รวม {formatThb(linesTotal(form.lines))} บาท</p>
      </Section>

      <Section title="วัตถุประสงค์ของเงิน" step={3} onEdit={onEdit}>
        <p>{purposeName}</p>
      </Section>

      <Section title="หลักฐาน" step={4} onEdit={onEdit}>
        {files.length > 0 ? <p>{`แนบไฟล์ ${files.length} ไฟล์`}</p> : <p>{`ไม่มีหลักฐาน: ${form.noEvidenceReason}`}</p>}
      </Section>

      {preview.duplicates.length > 0 ? (
        <section className={styles.section}>
          <Banner tone="warning">พบรายจ่ายที่อาจซ้ำกับรายการนี้ กรุณาตรวจสอบก่อนส่ง</Banner>
          {preview.duplicates.map((d) => (
            <div key={d.id} className={styles.duplicate}>
              <p>
                <strong>{d.payee ?? "ไม่ระบุผู้รับเงิน"}</strong> {d.expenseDate ? thaiDay(d.expenseDate) : ""} · {money(d.total)} บาท
                {d.docNumber ? ` · เลขที่ ${d.docNumber}` : ""}
              </p>
              <StatusBadge status={d.status} />
            </div>
          ))}
          <TextField
            label="เหตุผลที่ยืนยันว่าไม่ซ้ำ"
            helper="ต้องกรอกก่อนจึงจะส่งตรวจสอบได้ เช่น ซื้อของคนละครั้ง แต่ร้านออกใบเสร็จเลขเดียวกัน"
            value={form.ackReason}
            onChange={(e) => update({ ackReason: e.target.value })}
            autoComplete="off"
            error={errors.ackReason}
          />
        </section>
      ) : null}
    </>
  );
}
