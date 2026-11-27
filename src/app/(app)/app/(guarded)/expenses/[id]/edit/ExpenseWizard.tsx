"use client";

import { List, Save, Send } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { formatThb, toDb } from "@/lib/money";
import { bangkokDate } from "@/lib/time";
import type { ExpenseDraftInput, ExpenseFlag, ExpensePreview } from "@/modules/expenses";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { ConfirmDialog } from "@/ui/ConfirmDialog";
import { LinkButton } from "@/ui/LinkButton";
import { StatusBadge } from "@/ui/StatusBadge";
import { TextField } from "@/ui/TextField";
import { formatMoneyInput, parseMoneyInput } from "@/ui/money-input";
import {
  createExpenseDraftAction,
  previewExpenseAction,
  removeExpenseFileAction,
  saveExpenseDraftAction,
  submitExpenseAction,
} from "../../actions";
import { FIELD_LABELS } from "../../../field-labels";
import { money, thaiDay } from "../../../format";
import { FLAG_HINTS, FLAG_LABELS, GENERAL_PURPOSE } from "../../labels";
import styles from "../../expenses.module.css";
import { BasicsStep } from "./steps/BasicsStep";
import { EvidenceStep } from "./steps/EvidenceStep";
import { LinesStep, linesTotal } from "./steps/LinesStep";
import { PurposeStep } from "./steps/PurposeStep";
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

const FAILED = "เชื่อมต่อไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง";

let lineCounter = 0;
/** กุญแจของบรรทัดในฟอร์ม (ใช้ระบุบรรทัดเท่านั้น ไม่ถูกส่งไปเซิร์ฟเวอร์) */
const nextKey = () => `line-${++lineCounter}`;
const newLine = (): Line => ({ key: nextKey(), categoryId: "", description: "", amount: "" });

function lineProblems(line: Line): { categoryId?: string; amount?: string } {
  const problem: { categoryId?: string; amount?: string } = {};
  if (line.categoryId === "") problem.categoryId = "กรุณาเลือกหมวดรายจ่าย";
  const value = parseMoneyInput(line.amount);
  if (line.amount.trim() === "") problem.amount = "กรุณากรอกยอดเงิน";
  else if (value === null) problem.amount = "ยอดเงินไม่ถูกต้อง กรอกเป็นตัวเลข เช่น 1,500.00";
  else if (value.lte(0)) problem.amount = "ยอดเงินต้องมากกว่า 0";
  return problem;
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
    if (problem.categoryId || problem.amount) lineErrors[line.key] = problem;
  }
  if (Object.keys(lineErrors).length > 0) next.lineErrors = lineErrors;
  if (form.purpose === null) next.purpose = "กรุณาเลือกวัตถุประสงค์ของเงิน";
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
    if (problem.amount) items.push({ id: `line-amt-${key}`, message: problem.amount });
  }
  if (errors.purpose) items.push({ id: "expense-purpose", message: errors.purpose });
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
    patch.lines = form.lines.map((line) => ({
      categoryId: line.categoryId,
      description: line.description.trim(),
      amount: toDb(parseMoneyInput(line.amount) as NonNullable<ReturnType<typeof parseMoneyInput>>),
    }));
    any = true;
  }
  if (form.purpose !== null) {
    patch.purposeId = form.purpose === GENERAL ? null : form.purpose;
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
    lines: form.lines.map((line) => ({
      categoryId: line.categoryId,
      description: line.description.trim(),
      amount: toDb(parseMoneyInput(line.amount) as NonNullable<ReturnType<typeof parseMoneyInput>>),
    })),
    purposeId: form.purpose === GENERAL ? null : form.purpose,
    noEvidenceReason: files.length === 0 ? form.noEvidenceReason.trim() : null,
  };
}

export function ExpenseWizard({ categories, purposes, draft }: Props) {
  const [id, setId] = useState<string | null>(draft?.id ?? null);
  const [form, setForm] = useState<Form>(() => ({
    payee: draft?.payee ?? "",
    vendorRef: draft?.vendorRef ?? "",
    expenseDate: draft?.expenseDate ?? "",
    backdatedReason: draft?.backdatedReason ?? "",
    lines:
      draft && draft.lines.length > 0
        ? draft.lines.map((l) => ({ key: nextKey(), categoryId: l.categoryId, description: l.description, amount: formatMoneyInput(l.amount) }))
        : [newLine()],
    purpose: draft?.purposeId ?? null,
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
  const [touched, setTouched] = useState(false);
  const [pending, setPending] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [done, setDone] = useState(false);
  const busy = useRef(false);
  const dirty = useRef(false);
  const idRef = useRef<string | null>(draft?.id ?? null);
  const summaryRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const pendingFocus = useRef<string | null>(null);
  const focusSummary = useRef(false);

  useEffect(() => {
    if (done) headingRef.current?.focus();
  }, [done]);

  useEffect(() => {
    if (!focusSummary.current) return;
    focusSummary.current = false;
    summaryRef.current?.focus();
  }, [errors]);

  useEffect(() => {
    const key = pendingFocus.current;
    if (!key) return;
    pendingFocus.current = null;
    document.getElementById(`line-cat-${key}`)?.focus();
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
    focusSummary.current = true;
    setErrors(next);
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

  function addLine() {
    const line = newLine();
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
      body.set("kind", kind);
      body.set("file", file);
      const response = await fetch(`/app/expenses/${idRef.current}/files`, { method: "POST", body });
      const result = (await response.json().catch(() => null)) as { ok: boolean; documentId?: string; message?: string } | null;
      if (response.ok && result?.ok && result.documentId) {
        dirty.current = true;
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
  const purposeName =
    form.purpose === null ? "ยังไม่เลือก" : form.purpose === GENERAL ? GENERAL_PURPOSE : (purposes.find((p) => p.id === form.purpose)?.name ?? GENERAL_PURPOSE);
  const problems = errorItems(errors);
  const statusText = pending || uploading ? "กำลังบันทึก" : saved ? "บันทึกร่างแล้ว" : touched ? "มีการแก้ไขที่ยังไม่บันทึก" : null;
  const blocked = (preview?.missing.length ?? 0) > 0;
  const ackMissing = (preview?.duplicates.length ?? 0) > 0 && form.ackReason.trim() === "";
  const stepProps = { form, errors, update };

  if (done) {
    return (
      <div className={styles.counter}>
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

  return (
    <div className={styles.counter}>
      <div className={styles.work}>
        <h1>บันทึกรายจ่าย</h1>
        <p className={styles.lead}>กรอกให้ครบในหน้านี้ แล้วส่งให้ผู้ตรวจสอบ หน้านี้ยังไม่จ่ายเงิน</p>
        {problems.length > 0 ? (
          <div ref={summaryRef} id="error-summary" tabIndex={-1} role="alert" className={styles.errorSummary}>
            <p className={styles.errorSummaryTitle}>ยังกรอกไม่ครบ</p>
            <ul>
              {problems.map((item) => (
                <li key={`${item.id}-${item.message}`}>
                  <a href={`#${item.id}`}>{item.message}</a>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {statusText ? (
          <p className={saved && !pending && !uploading ? styles.savedNote : styles.statusNote} role="status">
            {statusText}
          </p>
        ) : null}
        {error ? <Banner tone="error">{error}</Banner> : null}
        {preview && preview.missing.length > 0 ? (
          <Banner tone="error">{`ยังกรอกไม่ครบ: ${preview.missing.map((field) => FIELD_LABELS[field] ?? field).join(", ")} กรุณากลับไปแก้ไข`}</Banner>
        ) : null}

        <section id="section-basics" className={styles.block}>
          <h2>ผู้รับเงินและวันที่</h2>
          <BasicsStep {...stepProps} />
        </section>
        <section id="section-lines" className={styles.block}>
          <h2>รายการและยอดเงิน</h2>
          <p className={styles.lead}>กด Enter ที่ช่องยอดเพื่อเพิ่มบรรทัด หรือกดปุ่มเพิ่มรายการ</p>
          <LinesStep {...stepProps} categories={categories} newLine={newLine} onEnterAmount={addLine} />
        </section>
        <section id="section-purpose" className={styles.block}>
          <h2>วัตถุประสงค์ของเงิน</h2>
          <PurposeStep {...stepProps} purposes={purposes} />
        </section>
        <section id="section-evidence" className={styles.block}>
          <h2>หลักฐาน</h2>
          <EvidenceStep
            {...stepProps}
            expenseId={id ?? ""}
            files={files}
            kind={kind}
            onKind={setKind}
            uploading={uploading}
            uploadError={uploadError}
            onPick={upload}
            onRemove={setRemoving}
          />
        </section>
      </div>

      <aside className={styles.ticket} aria-label="ใบรายการ">
        <div className={styles.ticketBody}>
          <h2>ใบรายการ</h2>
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
              <dt>วัตถุประสงค์</dt>
              <dd>{purposeName}</dd>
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
        <p className={styles.lead}>ส่งตรวจสอบแล้วแก้ไขรายการนี้ไม่ได้ ผู้ตรวจสอบจะตรวจต่อ</p>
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
        </div>
      </aside>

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
