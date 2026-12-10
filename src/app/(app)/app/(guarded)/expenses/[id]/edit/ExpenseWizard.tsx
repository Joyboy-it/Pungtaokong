"use client";

import { Camera, FileUp, LayoutGrid, List, Paperclip, Receipt, Save, Send, UserRound } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { ChangeEvent, MouseEvent } from "react";
import type Decimal from "decimal.js";
import { MoneyError, formatQuantity, formatThb, lineAmount, toDb } from "@/lib/money";
import { bangkokDate } from "@/lib/time";
import type { ExpenseDraftInput, ExpenseFlag, ExpensePreview } from "@/modules/expenses";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { ConfirmDialog } from "@/ui/ConfirmDialog";
import { LinkButton } from "@/ui/LinkButton";
import { NoticeDialog } from "@/ui/NoticeDialog";
import { StatusBadge } from "@/ui/StatusBadge";
import { DateField } from "@/ui/DateField";
import { TextField } from "@/ui/TextField";
import { formatMoneyInput, parseMoneyInput, parseQuantityInput } from "@/ui/money-input";
import {
  createExpenseDraftAction,
  previewExpenseAction,
  removeExpenseFileAction,
  saveExpenseDraftAction,
  submitExpenseAction,
} from "../../actions";
import { FIELD_LABELS } from "../../../field-labels";
import { money, thaiDay } from "../../../format";
import { PageHead } from "../../../PageHead";
import { FLAG_HINTS, FLAG_LABELS } from "../../labels";
import styles from "../../expenses.module.css";
import { CategoryBoard } from "./CategoryBoard";
import { PanelHead } from "./PanelHead";
import { BasicsStep } from "./steps/BasicsStep";
import { EvidenceStep } from "./steps/EvidenceStep";
import { LinesStep, linesTotal } from "./steps/LinesStep";
import { BACKDATE_LIMIT_DAYS, MAX_FILES, MAX_FILE_BYTES, daysBack } from "./wizard-types";
import type { CategoryOption, Errors, Form, Line, WizardFile } from "./wizard-types";

export type WizardDraft = {
  id: string;
  payee: string | null;
  vendorRef: string | null;
  expenseDate: string | null;
  backdatedReason: string | null;
  noEvidenceReason: string | null;
  lines: { categoryId: string; description: string; quantity: string; unitPrice: string }[];
  files: WizardFile[];
};

type Props = { categories: CategoryOption[]; draft?: WizardDraft; backHref?: string };

const FAILED = "เชื่อมต่อไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง";

let lineCounter = 0;
/** กุญแจของบรรทัดในฟอร์ม (ใช้ระบุบรรทัดเท่านั้น ไม่ถูกส่งไปเซิร์ฟเวอร์) */
const nextKey = () => `line-${++lineCounter}`;
type LineProblem = NonNullable<Errors["lineErrors"]>[string];

function lineProblems(line: Line): LineProblem {
  const problem: LineProblem = {};
  if (line.categoryId === "") problem.categoryId = "กรุณาเลือกหมวดรายจ่าย";
  const quantity = parseQuantityInput(line.quantity);
  if (line.quantity.trim() === "") problem.quantity = "กรุณากรอกจำนวน";
  else if (quantity === null) problem.quantity = "จำนวนไม่ถูกต้อง กรอกเป็นตัวเลขมากกว่า 0 ทศนิยมไม่เกิน 3 ตำแหน่ง เช่น 2.5";
  const price = parseMoneyInput(line.unitPrice);
  if (line.unitPrice.trim() === "") problem.unitPrice = "กรุณากรอกราคาต่อหน่วย";
  else if (price === null) problem.unitPrice = "ราคาต่อหน่วยไม่ถูกต้อง กรอกเป็นตัวเลข เช่น 1,500.00";
  else if (price.lte(0)) problem.unitPrice = "ราคาต่อหน่วยต้องมากกว่า 0";
  if (quantity && price && price.gt(0)) {
    try {
      if (lineAmount(quantity, price).lte(0)) problem.unitPrice = "ยอดรวมของบรรทัดนี้ต้องมากกว่า 0.00 บาท ลองเพิ่มจำนวนหรือราคา";
    } catch (error) {
      if (!(error instanceof MoneyError)) throw error;
      problem.unitPrice = "ยอดรวมของบรรทัดนี้สูงเกินกว่าที่ระบบรับได้";
    }
  }
  return problem;
}

/** บรรทัดที่ผ่าน `lineProblems` แล้ว ในรูปที่ส่งไปเซิร์ฟเวอร์ (ยอดคำนวณจากจำนวน × ราคา) */
function lineBody(line: Line) {
  const quantity = parseQuantityInput(line.quantity) as Decimal;
  const unitPrice = parseMoneyInput(line.unitPrice) as Decimal;
  return {
    categoryId: line.categoryId,
    description: line.description.trim(),
    quantity: formatQuantity(quantity),
    unitPrice: toDb(unitPrice),
    amount: toDb(lineAmount(quantity, unitPrice)),
  };
}

function linesAreValid(lines: Line[]): boolean {
  return lines.length > 0 && lines.every((line) => Object.keys(lineProblems(line)).length === 0);
}

function validate(form: Form, files: WizardFile[]): Errors {
  const next: Errors = {};
  const today = bangkokDate(new Date());
  if (form.payee.trim() === "") next.payee = "กรุณากรอกชื่อผู้รับเงิน";
  if (form.expenseDate === "") next.expenseDate = "กรุณาเลือกวันที่ของรายจ่าย";
  else if (form.expenseDate > today) next.expenseDate = "วันที่ต้องไม่เป็นวันในอนาคต";
  else if (daysBack(today, form.expenseDate) > BACKDATE_LIMIT_DAYS && form.backdatedReason.trim() === "") {
    next.backdatedReason = "กรุณาบอกเหตุผลที่บันทึกย้อนหลัง";
  }

  const lineErrors: NonNullable<Errors["lineErrors"]> = {};
  for (const line of form.lines) {
    const problem = lineProblems(line);
    if (problem.categoryId || problem.quantity || problem.unitPrice) lineErrors[line.key] = problem;
  }
  if (Object.keys(lineErrors).length > 0) next.lineErrors = lineErrors;
  if (form.lines.length === 0) next.lines = "กรุณาเพิ่มอย่างน้อยหนึ่งรายการ";
  if (files.length === 0) {
    if (!form.noEvidence) next.noEvidence = "กรุณาแนบหลักฐาน หรือเลือก ไม่มีหลักฐาน แล้วบอกเหตุผล";
    else if (form.noEvidenceReason.trim() === "") next.noEvidenceReason = "กรุณาบอกเหตุผลที่ไม่มีหลักฐาน";
  }
  return next;
}

function errorItems(errors: Errors): { id: string; message: string }[] {
  const items: { id: string; message: string }[] = [];
  if (errors.payee) items.push({ id: "expense-payee", message: errors.payee });
  if (errors.expenseDate) items.push({ id: "expense-date", message: errors.expenseDate });
  if (errors.backdatedReason) items.push({ id: "expense-backdated", message: errors.backdatedReason });
  if (errors.lines) items.push({ id: "section-lines", message: errors.lines });
  for (const [key, problem] of Object.entries(errors.lineErrors ?? {})) {
    if (problem.categoryId) items.push({ id: `line-cat-${key}`, message: problem.categoryId });
    if (problem.quantity) items.push({ id: `line-qty-${key}`, message: problem.quantity });
    if (problem.unitPrice) items.push({ id: `line-price-${key}`, message: problem.unitPrice });
  }
  if (errors.noEvidence) items.push({ id: "expense-no-evidence", message: errors.noEvidence });
  if (errors.noEvidenceReason) items.push({ id: "expense-no-evidence-reason", message: errors.noEvidenceReason });
  if (errors.ackReason) items.push({ id: "expense-ack", message: errors.ackReason });
  return items;
}

/** เก็บเฉพาะส่วนที่กรอกถูกแล้ว เพื่อบันทึกร่างโดยไม่บังคับให้ครบทุกช่อง */
function partialPatch(form: Form, files: WizardFile[]): ExpenseDraftInput | null {
  const patch: ExpenseDraftInput = {};
  let any = false;
  const today = bangkokDate(new Date());
  if (form.payee.trim() !== "") {
    patch.payee = form.payee.trim();
    patch.vendorRef = form.vendorRef.trim() || null;
    any = true;
  }
  if (form.expenseDate !== "" && form.expenseDate <= today) {
    const back = daysBack(today, form.expenseDate) > BACKDATE_LIMIT_DAYS;
    if (!back || form.backdatedReason.trim() !== "") {
      patch.expenseDate = form.expenseDate;
      patch.backdatedReason = back ? form.backdatedReason.trim() : null;
      any = true;
    }
  }
  if (linesAreValid(form.lines)) {
    patch.lines = form.lines.map(lineBody);
    any = true;
  }
  if (files.length > 0) {
    patch.noEvidenceReason = null;
    any = true;
  } else if (form.noEvidence && form.noEvidenceReason.trim() !== "") {
    patch.noEvidenceReason = form.noEvidenceReason.trim();
    any = true;
  }
  return any ? patch : null;
}

function fullPatch(form: Form, files: WizardFile[]): ExpenseDraftInput {
  const today = bangkokDate(new Date());
  const back = daysBack(today, form.expenseDate) > BACKDATE_LIMIT_DAYS;
  return {
    payee: form.payee.trim(),
    vendorRef: form.vendorRef.trim() || null,
    expenseDate: form.expenseDate,
    backdatedReason: back ? form.backdatedReason.trim() : null,
    lines: form.lines.map(lineBody),
    noEvidenceReason: files.length === 0 ? form.noEvidenceReason.trim() : null,
  };
}

export function ExpenseWizard({ categories, draft, backHref = "/app/expenses" }: Props) {
  const [id, setId] = useState<string | null>(draft?.id ?? null);
  const [form, setForm] = useState<Form>(() => ({
    payee: draft?.payee ?? "",
    vendorRef: draft?.vendorRef ?? "",
    expenseDate: draft?.expenseDate ?? bangkokDate(new Date()),
    backdatedReason: draft?.backdatedReason ?? "",
    lines: (draft?.lines ?? []).map((l) => ({
      key: nextKey(),
      categoryId: l.categoryId,
      description: l.description,
      quantity: l.quantity,
      unitPrice: formatMoneyInput(l.unitPrice),
    })),
    noEvidence: Boolean(draft?.noEvidenceReason),
    noEvidenceReason: draft?.noEvidenceReason ?? "",
    ackReason: "",
  }));
  const [errors, setErrors] = useState<Errors>({});
  const [files, setFiles] = useState<WizardFile[]>(draft?.files ?? []);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<WizardFile | null>(null);
  const [preview, setPreview] = useState<ExpensePreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [touched, setTouched] = useState(false);
  const [pending, setPending] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [problemsOpen, setProblemsOpen] = useState(false);
  const [done, setDone] = useState(false);
  const busy = useRef(false);
  const dirty = useRef(false);
  const idRef = useRef<string | null>(draft?.id ?? null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const pendingFocus = useRef<string | null>(null);
  useEffect(() => {
    if (done) headingRef.current?.focus();
  }, [done]);

  useEffect(() => {
    const key = pendingFocus.current;
    if (!key) return;
    pendingFocus.current = null;
    document.getElementById(`line-price-${key}`)?.focus();
  }, [form.lines]);

  useEffect(() => {
    if (!dirty.current || done) return;
    const timer = setTimeout(() => {
      const patch = partialPatch(form, files);
      if (patch) void guarded(() => persist(patch));
    }, 800);
    return () => clearTimeout(timer);
  }, [form, files, done]);

  function update(patch: Partial<Form>) {
    dirty.current = true;
    setTouched(true);
    setSaved(false);
    setForm((current) => ({ ...current, ...patch }));
    if (Object.keys(patch).some((key) => key !== "ackReason")) setPreview(null);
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

  function invalid(next: Errors) {
    setErrors(next);
    setProblemsOpen(true);
  }

  /** ปิดกล่องแจ้งเตือนแล้วพาไปที่ช่องที่ต้องแก้ (ปิดก่อนจึงโฟกัสช่องได้หลังกล่องคืนโฟกัสเดิม) */
  function goToField(event: MouseEvent<HTMLAnchorElement>, fieldId: string) {
    event.preventDefault();
    setProblemsOpen(false);
    setTimeout(() => {
      const target = document.getElementById(fieldId);
      target?.scrollIntoView?.({ block: "center" });
      target?.focus();
    }, 0);
  }

  /** ทำงานที่คุยกับเซิร์ฟเวอร์ครั้งละหนึ่งงาน ผิดพลาดแสดงเป็นข้อความถาวร */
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

  async function persist(patch: ExpenseDraftInput): Promise<boolean> {
    let draftId = idRef.current;
    if (!draftId) {
      const created = await createExpenseDraftAction();
      if (!created.ok) {
        setError(created.message);
        return false;
      }
      draftId = created.id;
      idRef.current = draftId;
      setId(draftId);
    }
    const result = await saveExpenseDraftAction({ id: draftId, patch });
    if (!result.ok) {
      setError(result.message);
      return false;
    }
    setSaved(true);
    return true;
  }

  function addCategory(categoryId: string) {
    const line: Line = { key: nextKey(), categoryId, description: "", quantity: "1", unitPrice: "" };
    pendingFocus.current = line.key;
    update({ lines: [...form.lines, line] });
  }

  async function saveDraft() {
    const patch = partialPatch(form, files);
    if (!patch) {
      const next: Errors = {};
      if (form.payee.trim() === "") next.payee = "กรุณากรอกชื่อผู้รับเงิน";
      if (form.expenseDate === "") next.expenseDate = "กรุณาเลือกวันที่ของรายจ่าย";
      if (Object.keys(next).length > 0) invalid(next);
      return;
    }
    await guarded(() => persist(patch));
  }

  async function upload(file: File) {
    if (uploading) return;
    setUploadError(null);
    if (files.length >= MAX_FILES) return setUploadError(`แนบไฟล์ได้ไม่เกิน ${MAX_FILES} ไฟล์ต่อรายการ`);
    if (file.size > MAX_FILE_BYTES) return setUploadError("ไฟล์ใหญ่เกิน 10 MB กรุณาเลือกไฟล์ที่เล็กกว่านี้");
    setUploading(true);
    try {
      if (!idRef.current) {
        const created = await createExpenseDraftAction();
        if (!created.ok) {
          setUploadError(created.message);
          return;
        }
        idRef.current = created.id;
        setId(created.id);
      }
      const body = new FormData();
      body.set("kind", "receipt");
      body.set("file", file);
      const response = await fetch(`/app/expenses/${idRef.current}/files`, { method: "POST", body });
      const result = (await response.json().catch(() => null)) as { ok: boolean; documentId?: string; message?: string } | null;
      if (response.ok && result?.ok && result.documentId) {
        dirty.current = true;
        setFiles((current) => [...current, { id: result.documentId as string, fileName: file.name, kind: "receipt", size: file.size }]);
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

  function pickFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) void upload(file);
  }

  async function removeFile(reason?: string) {
    const target = removing;
    if (!target || !idRef.current) return;
    const draftId = idRef.current;
    const ok = await guarded(async () => {
      const result = await removeExpenseFileAction({ id: draftId, documentId: target.id, reason: reason ?? "" });
      if (!result.ok) setUploadError(result.message);
      return result.ok;
    });
    setRemoving(null);
    if (ok) {
      dirty.current = true;
      setUploadError(null);
      setFiles((current) => current.filter((f) => f.id !== target.id));
    }
  }

  async function requestSubmit() {
    const next = validate(form, files);
    if (preview && preview.duplicates.length > 0 && form.ackReason.trim() === "") {
      next.ackReason = "กรุณาบอกเหตุผลที่ยืนยันว่าไม่ซ้ำ";
    }
    if (Object.keys(next).length > 0) return invalid(next);

    let seen: ExpensePreview | null = null;
    const ok = await guarded(async () => {
      if (!(await persist(fullPatch(form, files)))) return false;
      const result = await previewExpenseAction({ id: idRef.current as string });
      if (!result.ok) {
        setError(result.message);
        return false;
      }
      seen = result.preview;
      setPreview(result.preview);
      return true;
    });
    if (!ok || !seen) return;
    const ready = seen as ExpensePreview;
    if (ready.missing.length > 0) return;
    if (ready.duplicates.length > 0 && form.ackReason.trim() === "") return;
    setConfirming(true);
  }

  async function submit() {
    const duplicated = (preview?.duplicates.length ?? 0) > 0;
    const draftId = idRef.current as string;
    const ok = await guarded(async () => {
      if (duplicated && !(await persist({ duplicateAckReason: form.ackReason.trim() }))) return false;
      const result = await submitExpenseAction({ id: draftId });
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
  const today = bangkokDate(new Date());
  const backdated = form.expenseDate !== "" && daysBack(today, form.expenseDate) > BACKDATE_LIMIT_DAYS;
  const flags = new Set<ExpenseFlag>(preview?.flags ?? []);
  if (backdated) flags.add("backdated");
  if (files.length === 0 && form.noEvidence) flags.add("no_evidence");
  const problems = errorItems(errors);
  const statusText = pending || uploading ? "กำลังบันทึก" : saved ? "บันทึกร่างแล้ว" : touched ? "มีการแก้ไขที่ยังไม่บันทึก" : null;
  const blocked = (preview?.missing.length ?? 0) > 0;
  const ackMissing = (preview?.duplicates.length ?? 0) > 0 && form.ackReason.trim() === "";
  const stepProps = { form, errors, update };

  if (done) {
    return (
      <div className={styles.done}>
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

  const counts: Record<string, number> = {};
  for (const line of form.lines) counts[line.categoryId] = (counts[line.categoryId] ?? 0) + 1;

  return (
    <div className={styles.counter}>
      <div className={styles.top}>
        <PageHead
          backHref={backHref}
          title="บันทึกรายจ่าย"
          action={
            statusText ? (
              <p className={saved && !pending && !uploading ? styles.savedNote : styles.statusNote} role="status">
                {statusText}
              </p>
            ) : undefined
          }
        />
        {error ? <Banner tone="error">{error}</Banner> : null}
        {preview && preview.missing.length > 0 ? (
          <Banner tone="error">{`ยังกรอกไม่ครบ: ${preview.missing.map((field) => FIELD_LABELS[field] ?? field).join(", ")} กรุณากลับไปแก้ไข`}</Banner>
        ) : null}
      </div>

      <div className={styles.work}>
      <section id="section-evidence" className={`${styles.panel} ${styles.evidencePanel}`} aria-labelledby="panel-evidence">
        <PanelHead
          id="panel-evidence"
          icon={Paperclip}
          tone="rose"
          title="หลักฐาน"
          trailing={
            <div className={styles.evidenceTools}>
              {files.length === 0 ? (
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
              ) : null}
              {form.noEvidence ? null : (
                <>
                  <label className={styles.fileLabel}>
                    <Camera size={22} strokeWidth={2} aria-hidden="true" />
                    <span>ถ่ายรูปใบเสร็จ</span>
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={(event) => pickFile(event)}
                      disabled={uploading}
                    />
                  </label>
                  <label className={styles.fileLabel}>
                    <FileUp size={22} strokeWidth={2} aria-hidden="true" />
                    <span>เลือกไฟล์</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,application/pdf"
                      onChange={(event) => pickFile(event)}
                      disabled={uploading}
                    />
                  </label>
                </>
              )}
            </div>
          }
        />
        <EvidenceStep
          {...stepProps}
          expenseId={id ?? ""}
          files={files}
          uploading={uploading}
          uploadError={uploadError}
          onRemove={setRemoving}
        />
      </section>

      <section className={`${styles.panel} ${styles.pickPanel}`} aria-labelledby="panel-pick">
        <PanelHead id="panel-pick" icon={LayoutGrid} tone="green" title="เลือกหมวดรายจ่าย" />
        <CategoryBoard categories={categories} counts={counts} onAdd={addCategory} />
      </section>
      </div>

      <div className={styles.side}>
      <section id="section-basics" className={`${styles.panel} ${styles.docPanel}`} aria-labelledby="panel-basics">
        <div className={styles.docHead}>
          <div className={styles.docTitle}>
            <span className={styles.panelIcon} data-tone="violet">
              <UserRound size={28} strokeWidth={2} aria-hidden="true" />
            </span>
            <h2 id="panel-basics">ผู้รับเงินและวันที่</h2>
          </div>
          <DateField
            id="expense-date"
            label="วันที่ของรายจ่าย"
            shortcuts={false}
            echo={false}
            inline
            value={form.expenseDate}
            onChange={(value) => update({ expenseDate: value })}
            error={errors.expenseDate}
          />
        </div>
        <div className={styles.docGrid}>
          <BasicsStep {...stepProps} />
        </div>
      </section>

      <aside className={styles.ticket} aria-label="ใบรายการ">
        <div className={styles.ticketBody}>
          <section id="section-lines" aria-labelledby="panel-bill">
            <PanelHead id="panel-bill" icon={Receipt} tone="blue" title="บิลรายจ่าย" aside={`${form.lines.length} รายการ`} />
            <LinesStep {...stepProps} categories={categories} />
          </section>
          <div className={styles.recap}>
            <h3>สรุปก่อนส่ง</h3>
            <dl className={styles.summary}>
              <div className={styles.summaryRow}>
                <dt>ผู้รับเงิน</dt>
                <dd>{form.payee.trim() || "ยังไม่ระบุ"}</dd>
              </div>
              <div className={styles.summaryRow}>
                <dt>วันที่</dt>
                <dd>{form.expenseDate ? thaiDay(form.expenseDate) : "ยังไม่ระบุ"}</dd>
              </div>
              <div className={styles.summaryRow}>
                <dt>จำนวนบรรทัด</dt>
                <dd>{form.lines.length}</dd>
              </div>
            </dl>
            {flags.size > 0 ? (
              <ul className={styles.flagList}>
                {[...flags].map((flag) => (
                  <li key={flag}>{`${FLAG_LABELS[flag]} (${FLAG_HINTS[flag]})`}</li>
                ))}
              </ul>
            ) : null}
            {files.length > 0 ? <p>{`แนบไฟล์ ${files.length} ไฟล์`}</p> : null}
          </div>
          {preview && preview.duplicates.length > 0 ? (
            <div>
              <Banner tone="warning">พบรายจ่ายที่อาจซ้ำกับรายการนี้ กรุณาตรวจสอบก่อนส่ง</Banner>
              {preview.duplicates.map((item) => (
                <div key={item.id} className={styles.duplicate}>
                  <p>
                    <strong>{item.payee ?? "ไม่ระบุผู้รับเงิน"}</strong> {item.expenseDate ? thaiDay(item.expenseDate) : ""} · {money(item.total)} บาท
                    {item.docNumber ? ` · เลขที่ ${item.docNumber}` : ""}
                  </p>
                  <StatusBadge status={item.status} />
                </div>
              ))}
              <TextField
                id="expense-ack"
                label="เหตุผลที่ยืนยันว่าไม่ซ้ำ"
                helper="ต้องกรอกก่อนจึงจะส่งตรวจสอบได้ เช่น ซื้อของคนละครั้ง แต่ร้านออกใบเสร็จเลขเดียวกัน"
                value={form.ackReason}
                onChange={(e) => update({ ackReason: e.target.value })}
                autoComplete="off"
                error={errors.ackReason}
              />
            </div>
          ) : null}
        </div>
        <div className={styles.ticketBar}>
          <p className={styles.ticketTotal} aria-live="polite">
            รวม {total} บาท
          </p>
          <Button variant="secondary" icon={Save} pending={pending} onClick={saveDraft}>
            บันทึกร่าง
          </Button>
          <Button icon={Send} pending={pending || uploading} disabled={blocked || ackMissing} onClick={requestSubmit}>
            ส่งตรวจสอบ
          </Button>
          <p className={styles.note}>ส่งตรวจสอบแล้วแก้ไขรายการนี้ไม่ได้ ผู้ตรวจสอบจะตรวจต่อ</p>
        </div>
      </aside>
      </div>

      {problemsOpen && problems.length > 0 ? (
        <NoticeDialog title="ยังกรอกไม่ครบ" onClose={() => setProblemsOpen(false)}>
          <ul className={styles.problemList}>
            {problems.map((item) => (
              <li key={`${item.id}-${item.message}`}>
                <a href={`#${item.id}`} onClick={(event) => goToField(event, item.id)}>
                  {item.message}
                </a>
              </li>
            ))}
          </ul>
        </NoticeDialog>
      ) : null}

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
