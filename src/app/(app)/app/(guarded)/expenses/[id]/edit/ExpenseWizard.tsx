"use client";

import { ArrowLeft, ArrowRight, List, Send } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { formatThb, toDb } from "@/lib/money";
import { bangkokDate } from "@/lib/time";
import type { ExpenseDraftInput, ExpensePreview } from "@/modules/expenses";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { ConfirmDialog } from "@/ui/ConfirmDialog";
import { focusFirstInvalidSoon } from "@/ui/focus";
import { LinkButton } from "@/ui/LinkButton";
import { formatMoneyInput, parseMoneyInput } from "@/ui/money-input";
import { StepProgress } from "@/ui/StepProgress";
import {
  createExpenseDraftAction,
  previewExpenseAction,
  removeExpenseFileAction,
  saveExpenseDraftAction,
  submitExpenseAction,
} from "../../actions";
import styles from "../../expenses.module.css";
import { BasicsStep } from "./steps/BasicsStep";
import { EvidenceStep } from "./steps/EvidenceStep";
import { LinesStep, linesTotal } from "./steps/LinesStep";
import { PurposeStep } from "./steps/PurposeStep";
import { ReviewStep } from "./steps/ReviewStep";
import { BACKDATE_LIMIT_DAYS, GENERAL, MAX_FILES, MAX_FILE_BYTES, daysBack } from "./wizard-types";
import type { CategoryOption, Errors, Form, Line, Option, WizardFile } from "./wizard-types";

export type WizardDraft = {
  id: string;
  payee: string | null;
  vendorRef: string | null;
  expenseDate: string | null;
  backdatedReason: string | null;
  purposeId: string | null;
  noEvidenceReason: string | null;
  lines: { categoryId: string; description: string; amount: string }[];
  files: WizardFile[];
};

type Props = { categories: CategoryOption[]; purposes: Option[]; draft?: WizardDraft };

const STEP_LABELS = ["ผู้รับเงินและวันที่", "รายการและยอดเงิน", "วัตถุประสงค์ของเงิน", "หลักฐาน", "ตรวจสอบก่อนยืนยัน"];
const FAILED = "เชื่อมต่อไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง";

let lineCounter = 0;
/** กุญแจของบรรทัดในฟอร์ม (ใช้ระบุบรรทัดเท่านั้น ไม่ถูกส่งไปเซิร์ฟเวอร์) */
const nextKey = () => `line-${++lineCounter}`;
const newLine = (): Line => ({ key: nextKey(), categoryId: "", description: "", amount: "" });

export function ExpenseWizard({ categories, purposes, draft }: Props) {
  const [id, setId] = useState<string | null>(draft?.id ?? null);
  const [step, setStep] = useState(1);
  const [form, setForm] = useState<Form>(() => ({
    payee: draft?.payee ?? "",
    vendorRef: draft?.vendorRef ?? "",
    expenseDate: draft?.expenseDate ?? "",
    backdatedReason: draft?.backdatedReason ?? "",
    lines:
      draft && draft.lines.length > 0
        ? draft.lines.map((l) => ({ key: nextKey(), categoryId: l.categoryId, description: l.description, amount: formatMoneyInput(l.amount) }))
        : [newLine()],
    purpose: null,
    noEvidence: Boolean(draft?.noEvidenceReason),
    noEvidenceReason: draft?.noEvidenceReason ?? "",
    ackReason: "",
  }));
  const [errors, setErrors] = useState<Errors>({});
  const [files, setFiles] = useState<WizardFile[]>(draft?.files ?? []);
  const [kind, setKind] = useState("receipt");
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<WizardFile | null>(null);
  const [preview, setPreview] = useState<ExpensePreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, setPending] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [done, setDone] = useState(false);
  const busy = useRef(false);
  const bodyRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    headingRef.current?.focus();
  }, [step, done]);

  function update(patch: Partial<Form>) {
    setForm((current) => ({ ...current, ...patch }));
    setErrors((current) => {
      const next: Errors = { ...current };
      for (const key of Object.keys(patch)) {
        delete next[key as keyof Errors];
        if (key === "lines") delete next.lineErrors;
        if (key === "noEvidence" || key === "noEvidenceReason") delete next.noEvidence;
      }
      return next;
    });
  }

  /** ทำงานที่คุยกับเซิร์ฟเวอร์ครั้งละหนึ่งงาน ผิดพลาดแสดงเป็นข้อความถาวรและอยู่ขั้นเดิม */
  async function guarded(work: () => Promise<boolean>): Promise<boolean> {
    if (busy.current) return false;
    busy.current = true;
    setPending(true);
    setError(null);
    try {
      return await work();
    } catch {
      setError(FAILED);
      return false;
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  async function save(draftId: string, patch: ExpenseDraftInput): Promise<boolean> {
    const result = await saveExpenseDraftAction({ id: draftId, patch });
    if (!result.ok) setError(result.message);
    return result.ok;
  }

  function invalid(next: Errors, radioStep = false) {
    setErrors(next);
    if (radioStep) setTimeout(() => bodyRef.current?.querySelector<HTMLElement>('input[type="radio"]')?.focus(), 0);
    else focusFirstInvalidSoon(bodyRef.current);
  }

  async function nextFromBasics() {
    const next: Errors = {};
    const today = bangkokDate(new Date());
    if (form.payee.trim() === "") next.payee = "กรุณากรอกชื่อผู้รับเงิน";
    if (form.expenseDate === "") next.expenseDate = "กรุณาเลือกวันที่ของรายจ่าย";
    else if (form.expenseDate > today) next.expenseDate = "วันที่ต้องไม่เป็นวันในอนาคต";
    else if (daysBack(today, form.expenseDate) > BACKDATE_LIMIT_DAYS && form.backdatedReason.trim() === "") {
      next.backdatedReason = "กรุณาบอกเหตุผลที่บันทึกย้อนหลัง";
    }
    if (Object.keys(next).length > 0) return invalid(next);

    const ok = await guarded(async () => {
      let draftId = id;
      if (!draftId) {
        const created = await createExpenseDraftAction();
        if (!created.ok) {
          setError(created.message);
          return false;
        }
        draftId = created.id;
        setId(draftId);
      }
      return save(draftId, {
        payee: form.payee.trim(),
        vendorRef: form.vendorRef.trim() || null,
        expenseDate: form.expenseDate,
        backdatedReason: daysBack(today, form.expenseDate) > BACKDATE_LIMIT_DAYS ? form.backdatedReason.trim() : null,
      });
    });
    if (ok) {
      setSaved(true);
      setStep(2);
    }
  }

  async function nextFromLines() {
    const lineErrors: NonNullable<Errors["lineErrors"]> = {};
    for (const line of form.lines) {
      const problem: { categoryId?: string; amount?: string } = {};
      if (line.categoryId === "") problem.categoryId = "กรุณาเลือกหมวดรายจ่าย";
      const value = parseMoneyInput(line.amount);
      if (line.amount.trim() === "") problem.amount = "กรุณากรอกยอดเงิน";
      else if (value === null) problem.amount = "ยอดเงินไม่ถูกต้อง กรอกเป็นตัวเลข เช่น 1,500.00";
      else if (value.lte(0)) problem.amount = "ยอดเงินต้องมากกว่า 0";
      if (problem.categoryId || problem.amount) lineErrors[line.key] = problem;
    }
    if (Object.keys(lineErrors).length > 0) return invalid({ lineErrors });

    const ok = await guarded(() =>
      save(id as string, {
        lines: form.lines.map((line) => ({
          categoryId: line.categoryId,
          description: line.description.trim(),
          amount: toDb(parseMoneyInput(line.amount) as NonNullable<ReturnType<typeof parseMoneyInput>>),
        })),
      }),
    );
    if (ok) {
      setSaved(true);
      setStep(3);
    }
  }

  async function nextFromPurpose() {
    if (form.purpose === null) return invalid({ purpose: "กรุณาเลือกวัตถุประสงค์ของเงิน" }, true);
    const ok = await guarded(() => save(id as string, { purposeId: form.purpose === GENERAL ? null : form.purpose }));
    if (ok) {
      setSaved(true);
      setStep(4);
    }
  }

  async function nextFromEvidence() {
    if (files.length === 0) {
      if (!form.noEvidence) return invalid({ noEvidence: "กรุณาแนบหลักฐาน หรือเลือก ไม่มีหลักฐาน แล้วบอกเหตุผล" });
      if (form.noEvidenceReason.trim() === "") return invalid({ noEvidenceReason: "กรุณาบอกเหตุผลที่ไม่มีหลักฐาน" });
    }
    const ok = await guarded(async () => {
      const reason = files.length === 0 ? form.noEvidenceReason.trim() : null;
      if (!(await save(id as string, { noEvidenceReason: reason }))) return false;
      const result = await previewExpenseAction({ id: id as string });
      if (!result.ok) {
        setError(result.message);
        return false;
      }
      setPreview(result.preview);
      return true;
    });
    if (ok) {
      setSaved(true);
      setStep(5);
    }
  }

  async function upload(file: File) {
    if (!id || uploading) return;
    setUploadError(null);
    if (files.length >= MAX_FILES) return setUploadError(`แนบไฟล์ได้ไม่เกิน ${MAX_FILES} ไฟล์ต่อรายการ`);
    if (file.size > MAX_FILE_BYTES) return setUploadError("ไฟล์ใหญ่เกิน 10 MB กรุณาเลือกไฟล์ที่เล็กกว่านี้");
    setUploading(true);
    try {
      const body = new FormData();
      body.set("kind", kind);
      body.set("file", file);
      const response = await fetch(`/app/expenses/${id}/files`, { method: "POST", body });
      const result = (await response.json().catch(() => null)) as { ok: boolean; documentId?: string; message?: string } | null;
      if (response.ok && result?.ok && result.documentId) {
        setFiles((current) => [...current, { id: result.documentId as string, fileName: file.name, kind, size: file.size }]);
        update({ noEvidence: false, noEvidenceReason: "" });
      } else {
        setUploadError(result?.message ?? "อัปโหลดไฟล์ไม่สำเร็จ กรุณาลองอีกครั้ง");
      }
    } catch {
      setUploadError(FAILED);
    } finally {
      setUploading(false);
    }
  }

  async function removeFile(reason?: string) {
    const target = removing;
    if (!target || !id) return;
    const ok = await guarded(async () => {
      const result = await removeExpenseFileAction({ id, documentId: target.id, reason: reason ?? "" });
      if (!result.ok) setUploadError(result.message);
      return result.ok;
    });
    setRemoving(null);
    if (ok) {
      setUploadError(null);
      setFiles((current) => current.filter((f) => f.id !== target.id));
    }
  }

  function requestSubmit() {
    if (preview && preview.duplicates.length > 0 && form.ackReason.trim() === "") {
      return invalid({ ackReason: "กรุณาบอกเหตุผลที่ยืนยันว่าไม่ซ้ำ" });
    }
    setConfirming(true);
  }

  async function submit() {
    const duplicated = (preview?.duplicates.length ?? 0) > 0;
    const ok = await guarded(async () => {
      if (duplicated && !(await save(id as string, { duplicateAckReason: form.ackReason.trim() }))) return false;
      const result = await submitExpenseAction({ id: id as string });
      if (!result.ok) {
        setError(result.message);
        return false;
      }
      return true;
    });
    setConfirming(false);
    if (ok) setDone(true);
  }

  const total = formatThb(linesTotal(form.lines));
  const blocked = (preview?.missing.length ?? 0) > 0;
  const ackMissing = (preview?.duplicates.length ?? 0) > 0 && form.ackReason.trim() === "";

  if (done) {
    return (
      <div className={styles.wizard}>
        <h1 ref={headingRef} tabIndex={-1}>
          ส่งตรวจสอบเรียบร้อยแล้ว
        </h1>
        <Banner tone="success">{`ส่งรายจ่ายให้ ${form.payee.trim()} รวม ${total} บาท ไปให้ผู้ตรวจสอบแล้ว คุณติดตามสถานะได้ที่รายการรายจ่าย`}</Banner>
        <LinkButton href="/app/expenses" icon={List}>
          ไปที่รายการรายจ่าย
        </LinkButton>
      </div>
    );
  }

  const stepProps = { form, errors, update };

  return (
    <div ref={bodyRef} className={styles.wizard}>
      <StepProgress current={step} total={5} labels={STEP_LABELS} />
      <h1 ref={headingRef} tabIndex={-1}>
        {STEP_LABELS[step - 1]}
      </h1>
      {saved ? (
        <p className={styles.savedNote} role="status">
          บันทึกร่างแล้ว
        </p>
      ) : null}
      {error ? <Banner tone="error">{error}</Banner> : null}

      <Card>
        {step === 1 ? <BasicsStep {...stepProps} /> : null}
        {step === 2 ? <LinesStep {...stepProps} categories={categories} newLine={newLine} /> : null}
        {step === 3 ? <PurposeStep {...stepProps} purposes={purposes} /> : null}
        {step === 4 && id ? (
          <EvidenceStep
            {...stepProps}
            expenseId={id}
            files={files}
            kind={kind}
            onKind={setKind}
            uploading={uploading}
            uploadError={uploadError}
            onPick={upload}
            onRemove={setRemoving}
          />
        ) : null}
        {step === 5 && preview ? (
          <ReviewStep {...stepProps} categories={categories} purposes={purposes} files={files} preview={preview} onEdit={setStep} />
        ) : null}

        <div className={styles.stickyBar}>
          {step > 1 ? (
            <Button variant="secondary" icon={ArrowLeft} onClick={() => setStep(step - 1)} disabled={pending}>
              {step === 5 ? "กลับไปแก้ไข" : "ย้อนกลับ"}
            </Button>
          ) : null}
          {step === 1 ? (
            <Button icon={ArrowRight} pending={pending} onClick={nextFromBasics}>
              ถัดไป
            </Button>
          ) : null}
          {step === 2 ? (
            <Button icon={ArrowRight} pending={pending} onClick={nextFromLines}>
              ถัดไป
            </Button>
          ) : null}
          {step === 3 ? (
            <Button icon={ArrowRight} pending={pending} onClick={nextFromPurpose}>
              ถัดไป
            </Button>
          ) : null}
          {step === 4 ? (
            <Button icon={ArrowRight} pending={pending || uploading} onClick={nextFromEvidence}>
              ถัดไป
            </Button>
          ) : null}
          {step === 5 ? (
            <Button icon={Send} pending={pending} disabled={blocked || ackMissing} onClick={requestSubmit}>
              ส่งตรวจสอบ
            </Button>
          ) : null}
        </div>
      </Card>

      <ConfirmDialog
        open={confirming}
        title={`ส่งตรวจสอบรายจ่ายให้ ${form.payee.trim()} รวม ${total} บาท`}
        confirmLabel="ยืนยันส่งตรวจสอบ"
        pending={pending}
        onCancel={() => setConfirming(false)}
        onConfirm={submit}
      >
        <p>เมื่อส่งแล้ว คุณแก้ไขรายการนี้ไม่ได้อีก ผู้ตรวจสอบจะเป็นผู้ตรวจต่อ</p>
      </ConfirmDialog>
      <ConfirmDialog
        key={removing?.id ?? "none"}
        open={removing !== null}
        title={`ถอดไฟล์ ${removing?.fileName ?? ""} ออกจากรายจ่ายนี้`}
        confirmLabel="ยืนยันถอดไฟล์"
        requireReason
        pending={pending}
        onCancel={() => setRemoving(null)}
        onConfirm={removeFile}
      >
        <p>ไฟล์ยังถูกเก็บไว้ในระบบเพื่อการตรวจสอบ แต่จะไม่แสดงเป็นหลักฐานของรายการนี้</p>
      </ConfirmDialog>
    </div>
  );
}
