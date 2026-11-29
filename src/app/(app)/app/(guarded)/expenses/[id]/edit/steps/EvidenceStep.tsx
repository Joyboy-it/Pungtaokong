"use client";

import { Banner } from "@/ui/Banner";
import { AttachmentGrid } from "@/ui/AttachmentGrid";
import { TextField } from "@/ui/TextField";
import styles from "../../../expenses.module.css";
import type { StepProps, WizardFile } from "../wizard-types";

type Props = StepProps & {
  expenseId: string;
  files: WizardFile[];
  uploading: boolean;
  uploadError: string | null;
  onRemove: (file: WizardFile) => void;
};

export function EvidenceStep({ form, errors, update, expenseId, files, uploading, uploadError, onRemove }: Props) {
  const showFiles = files.length > 0;
  const showReason = files.length === 0 && (form.noEvidence || Boolean(errors.noEvidence));
  if (!uploading && !uploadError && !showFiles && !showReason) return null;

  return (
    <div className={styles.evidenceBody}>
      {uploading ? <p role="status">กำลังอัปโหลดไฟล์ กรุณารอสักครู่</p> : null}
      {uploadError ? <Banner tone="error">{uploadError}</Banner> : null}
      {showFiles ? (
        <AttachmentGrid
          files={files}
          viewHref={(documentId) => `/app/expenses/${expenseId}/files/${documentId}`}
          onRemove={(documentId) => {
            const file = files.find((f) => f.id === documentId);
            if (file) onRemove(file);
          }}
        />
      ) : null}
      {showReason && errors.noEvidence ? (
        <p id="expense-no-evidence-error" className={styles.fieldError}>
          {errors.noEvidence}
        </p>
      ) : null}
      {showReason && form.noEvidence ? (
        <TextField
          id="expense-no-evidence-reason"
          label="เหตุผลที่ไม่มีหลักฐาน"
          value={form.noEvidenceReason}
          onChange={(e) => update({ noEvidenceReason: e.target.value })}
          autoComplete="off"
          error={errors.noEvidenceReason}
        />
      ) : null}
    </div>
  );
}
