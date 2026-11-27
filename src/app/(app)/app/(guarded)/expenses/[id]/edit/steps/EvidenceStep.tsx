"use client";

import { Camera, FileUp } from "lucide-react";
import type { ChangeEvent } from "react";
import { Banner } from "@/ui/Banner";
import { AttachmentGrid } from "@/ui/AttachmentGrid";
import { SelectField } from "@/ui/SelectField";
import { TextField } from "@/ui/TextField";
import { DOCUMENT_KINDS } from "../../../labels";
import styles from "../../../expenses.module.css";
import type { StepProps, WizardFile } from "../wizard-types";

type Props = StepProps & {
  expenseId: string;
  files: WizardFile[];
  kind: string;
  onKind: (kind: string) => void;
  uploading: boolean;
  uploadError: string | null;
  onPick: (file: File) => void;
  onRemove: (file: WizardFile) => void;
};

export function EvidenceStep({ form, errors, update, expenseId, files, kind, onKind, uploading, uploadError, onPick, onRemove }: Props) {
  function picked(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) onPick(file);
  }

  return (
    <>
      <SelectField
        label="ประเภทเอกสารที่จะแนบ"
        value={kind}
        options={DOCUMENT_KINDS.map((k) => ({ value: k.value, label: k.label }))}
        onChange={(e) => onKind(e.target.value)}
      />
      <div className={styles.uploadRow}>
        <label className={styles.fileLabel}>
          <Camera size={28} strokeWidth={2} aria-hidden="true" />
          <span>ถ่ายรูปใบเสร็จ</span>
          <input type="file" accept="image/*" capture="environment" className={styles.visuallyHidden} onChange={picked} disabled={uploading} />
        </label>
        <label className={styles.fileLabel}>
          <FileUp size={28} strokeWidth={2} aria-hidden="true" />
          <span>เลือกไฟล์</span>
          <input
            type="file"
            accept="image/jpeg,image/png,application/pdf"
            className={styles.visuallyHidden}
            onChange={picked}
            disabled={uploading}
          />
        </label>
      </div>
      {uploading ? <p role="status">กำลังอัปโหลดไฟล์ กรุณารอสักครู่</p> : null}
      {uploadError ? <Banner tone="error">{uploadError}</Banner> : null}
      <AttachmentGrid
        files={files}
        viewHref={(documentId) => `/app/expenses/${expenseId}/files/${documentId}`}
        onRemove={(documentId) => {
          const file = files.find((f) => f.id === documentId);
          if (file) onRemove(file);
        }}
      />

      {files.length === 0 ? (
        <>
          <label className={styles.check} htmlFor="expense-no-evidence">
            <input
              id="expense-no-evidence"
              type="checkbox"
              checked={form.noEvidence}
              aria-invalid={errors.noEvidence ? true : undefined}
              aria-describedby={errors.noEvidence ? "expense-no-evidence-error" : undefined}
              onChange={(e) => update({ noEvidence: e.target.checked })}
            />
            <span>ไม่มีหลักฐาน</span>
          </label>
          {errors.noEvidence ? (
            <p id="expense-no-evidence-error" className={styles.fieldError}>
              {errors.noEvidence}
            </p>
          ) : null}
          {form.noEvidence ? (
            <TextField
              id="expense-no-evidence-reason"
              label="เหตุผลที่ไม่มีหลักฐาน"
              helper="เช่น ร้านค้าไม่ออกใบเสร็จ"
              value={form.noEvidenceReason}
              onChange={(e) => update({ noEvidenceReason: e.target.value })}
              autoComplete="off"
              error={errors.noEvidenceReason}
            />
          ) : null}
        </>
      ) : null}
    </>
  );
}
