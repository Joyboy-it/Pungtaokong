"use client";

import Decimal from "decimal.js";
import {
  AlertCircle,
  ArrowLeftRight,
  ArrowRight,
  Banknote,
  CalendarDays,
  CheckCircle2,
  FileText,
  Landmark,
  Loader2,
  Paperclip,
  Save,
  Send,
  ShieldCheck,
  UploadCloud,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { formatThb, toDb } from "@/lib/money";
import { bangkokDate, formatThaiDate } from "@/lib/time";
import { AttachmentGrid } from "@/ui/AttachmentGrid";
import { Banner } from "@/ui/Banner";
import { ConfirmDialog } from "@/ui/ConfirmDialog";
import { focusFirstInvalidSoon } from "@/ui/focus";
import { formatMoneyInput, parseMoneyInput } from "@/ui/money-input";
import {
  actOnTransferAction,
  createTransferDraftAction,
  removeTransferProofAction,
  saveTransferDraftAction,
} from "./actions";
import styles from "./transfer-form.module.css";

export type AccountChoice = {
  id: string;
  name: string;
  type?: "cash" | "bank";
  bankName?: string | null;
  accountNumber?: string | null;
  balance: string | null;
};

export type ExistingProof = {
  id: string;
  fileName: string;
  kind: string;
  size: number;
};

type Draft = {
  id: string;
  fromAccountId: string;
  toAccountId: string;
  amount: string | null;
  transferredOn: string | null;
  note: string | null;
};

type Props = {
  accounts: AccountChoice[];
  draft?: Draft;
  proofs?: ExistingProof[];
};

const NOTE_MAX = 500;
const DAY_MS = 86_400_000;
const FAILED = "เชื่อมต่อไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง";

function accountOptionLabel(account: AccountChoice): string {
  if (account.balance === null) return account.name;
  return `${account.name} (คงเหลือ ${formatThb(new Decimal(account.balance))} บาท)`;
}

function formatBytes(size: number): string {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(2)} MB`;
}

export function TransferForm({ accounts, draft, proofs: initialProofs = [] }: Props) {
  const router = useRouter();
  const fromId = useId();
  const toId = useId();
  const amountId = useId();
  const dateId = useId();
  const noteId = useId();
  const fileInputId = useId();

  const [id, setId] = useState<string | null>(draft?.id ?? null);
  const [fromAccountId, setFromAccountId] = useState(draft?.fromAccountId ?? "");
  const [toAccountId, setToAccountId] = useState(draft?.toAccountId ?? "");
  const [amount, setAmount] = useState(() => (draft?.amount ? formatThb(new Decimal(draft.amount)) : ""));
  const [transferredOn, setTransferredOn] = useState(() => draft?.transferredOn ?? bangkokDate(new Date()));
  const [note, setNote] = useState(draft?.note ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [filePreview, setFilePreview] = useState<string | null>(null);
  const previewRef = useRef<string | null>(null);
  const [fileKey, setFileKey] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [proofs, setProofs] = useState<ExistingProof[]>(initialProofs);
  const [removingDocId, setRemovingDocId] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [errors, setErrors] = useState<{
    fromAccountId?: string;
    toAccountId?: string;
    amount?: string;
    transferredOn?: string;
    note?: string;
  }>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const formRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    return () => {
      if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    };
  }, []);

  function selectFile(next: File | null) {
    if (previewRef.current) {
      URL.revokeObjectURL(previewRef.current);
      previewRef.current = null;
    }
    setFile(next);
    if (next && next.type.startsWith("image/") && typeof URL.createObjectURL === "function") {
      const url = URL.createObjectURL(next);
      previewRef.current = url;
      setFilePreview(url);
    } else {
      setFilePreview(null);
    }
    if (!next) setFileKey((k) => k + 1);
  }

  const fromAccount = accounts.find((a) => a.id === fromAccountId) ?? null;
  const toAccount = accounts.find((a) => a.id === toAccountId) ?? null;
  const parsedAmount = parseMoneyInput(amount);
  const validPositiveAmount = parsedAmount !== null && parsedAmount.gt(0) ? parsedAmount : null;

  const fromBalance = fromAccount?.balance !== null && fromAccount?.balance !== undefined ? new Decimal(fromAccount.balance) : null;
  const toBalance = toAccount?.balance !== null && toAccount?.balance !== undefined ? new Decimal(toAccount.balance) : null;
  const afterFromBalance = fromBalance !== null && validPositiveAmount !== null ? fromBalance.minus(validPositiveAmount) : null;
  const afterToBalance = toBalance !== null && validPositiveAmount !== null ? toBalance.plus(validPositiveAmount) : null;
  const isOverBalance = afterFromBalance !== null && afterFromBalance.isNegative();

  const today = bangkokDate(new Date());
  const formattedDate = /^\d{4}-\d{2}-\d{2}$/.test(transferredOn)
    ? formatThaiDate(new Date(`${transferredOn}T12:00:00+07:00`))
    : transferredOn;

  function swapAccounts() {
    if (pending || (!fromAccountId && !toAccountId)) return;
    setFromAccountId(toAccountId);
    setToAccountId(fromAccountId);
    setErrors((prev) => ({ ...prev, fromAccountId: undefined, toAccountId: undefined, amount: undefined }));
  }

  function applyPercent(ratio: string) {
    if (!fromBalance || fromBalance.lte(0) || pending) return;
    const value = ratio === "1" ? fromBalance : fromBalance.mul(ratio).toDecimalPlaces(2, Decimal.ROUND_DOWN);
    setAmount(formatThb(value));
    setErrors((prev) => ({ ...prev, amount: undefined }));
  }

  function validate(): boolean {
    const next: typeof errors = {};
    if (!fromAccountId) next.fromAccountId = "กรุณาเลือกบัญชีต้นทาง";
    if (!toAccountId) next.toAccountId = "กรุณาเลือกบัญชีปลายทาง";
    else if (fromAccountId && toAccountId === fromAccountId) {
      next.toAccountId = "บัญชีปลายทางต้องไม่ใช่บัญชีเดียวกับบัญชีต้นทาง";
    }
    if (amount.trim() === "") next.amount = "กรุณากรอกจำนวนเงินที่โอน";
    else if (parsedAmount === null || parsedAmount.lte(0)) {
      next.amount = "กรอกจำนวนเงินเป็นตัวเลขที่มากกว่า 0 เช่น 10,000.00";
    } else if (fromBalance !== null && fromBalance.lt(parsedAmount)) {
      next.amount = `ยอดคงเหลือของบัญชีต้นทางไม่พอ (คงเหลือ ${formatThb(fromBalance)} บาท)`;
    }
    if (!transferredOn) next.transferredOn = "กรุณาเลือกวันที่โอน";
    else if (transferredOn > today) next.transferredOn = "วันที่โอนต้องไม่เป็นวันในอนาคต";
    if (note.trim().length > NOTE_MAX) next.note = `หมายเหตุยาวเกิน ${NOTE_MAX} ตัวอักษร`;

    setErrors(next);
    if (Object.keys(next).length > 0) {
      focusFirstInvalidSoon(formRef.current);
      return false;
    }
    return true;
  }

  async function saveAndUpload(): Promise<string | null> {
    let draftId = id;
    if (!draftId) {
      const created = await createTransferDraftAction({ fromAccountId, toAccountId });
      if (!created.ok) {
        setFailure(created.message);
        return null;
      }
      draftId = created.id;
      setId(draftId);
    }

    const saved = await saveTransferDraftAction({
      id: draftId,
      fromAccountId,
      toAccountId,
      amount: toDb(parsedAmount as Decimal),
      transferredOn,
      note: note.trim() || null,
    });
    if (!saved.ok) {
      setFailure(saved.message);
      return null;
    }

    if (file) {
      const formData = new FormData();
      formData.append("file", file);
      const response = await fetch(`/app/treasury/transfers/${draftId}/proof`, {
        method: "POST",
        body: formData,
      });
      const body = (await response.json().catch(() => null)) as
        | { ok: true; documentId: string }
        | { ok: false; message: string }
        | null;
      if (!response.ok || !body?.ok) {
        setFailure(body && !body.ok ? body.message : "อัปโหลดสลิปไม่สำเร็จ กรุณาลองอีกครั้ง");
        return null;
      }
      setProofs((prev) => [
        ...prev,
        { id: body.documentId, fileName: file.name, kind: "payment_proof", size: file.size },
      ]);
      selectFile(null);
    }

    return draftId;
  }

  async function handleSaveDraft() {
    if (busy.current) return;
    setFailure(null);
    if (!validate()) return;
    busy.current = true;
    setPending(true);
    try {
      const draftId = await saveAndUpload();
      if (draftId) {
        router.push(`/app/treasury/transfers/${draftId}`);
        router.refresh();
      }
    } catch {
      setFailure(FAILED);
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  function requestSubmit() {
    if (busy.current) return;
    setFailure(null);
    if (!validate()) return;
    setConfirming(true);
  }

  async function confirmSubmit() {
    if (busy.current) return;
    setConfirming(false);
    setFailure(null);
    busy.current = true;
    setPending(true);
    try {
      const draftId = await saveAndUpload();
      if (!draftId) return;
      const submitted = await actOnTransferAction({ id: draftId, action: "submit" });
      if (!submitted.ok) {
        setFailure(submitted.message);
        return;
      }
      router.push(`/app/treasury/transfers/${draftId}`);
      router.refresh();
    } catch {
      setFailure(FAILED);
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  async function confirmRemoveProof(reason?: string) {
    const docId = removingDocId;
    if (!docId || !id || busy.current) return;
    setRemovingDocId(null);
    setFailure(null);
    busy.current = true;
    setPending(true);
    try {
      const res = await removeTransferProofAction({ id, docId, reason: reason ?? "" });
      if (!res.ok) {
        setFailure(res.message);
        return;
      }
      setProofs((prev) => prev.filter((item) => item.id !== docId));
    } catch {
      setFailure(FAILED);
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  const confirmDetail =
    fromAccount && toAccount && parsedAmount
      ? `โอนเงินจาก "${fromAccount.name}" ไป "${toAccount.name}" จำนวน ${formatThb(parsedAmount)} บาท วันที่ ${formattedDate} ส่งให้ผู้ตรวจสอบคนอื่นยืนยันก่อนลงบัญชี`
      : "";

  const slipSummary =
    file && proofs.length > 0
      ? `แนบแล้ว ${proofs.length} ไฟล์ + ใหม่ 1 ไฟล์`
      : file
        ? `พร้อมอัปโหลด 1 ไฟล์ (${file.name})`
        : proofs.length > 0
          ? `แนบแล้ว ${proofs.length} ไฟล์`
          : "ไม่แนบ (ไม่บังคับ)";

  return (
    <div ref={formRef} className={styles.shell}>
      {failure ? <Banner tone="error">{failure}</Banner> : null}

      <div className={styles.workbench}>
        {/* คอลัมน์ซ้าย: ฟอร์มโอนเงินแบบ 3 กล่อง */}
        <div className={styles.mainCol}>
          {/* 1. เส้นทางการโอน */}
          <section className={styles.panel} aria-label="เส้นทางการโอนเงิน">
            <div className={styles.panelHead}>
              <div className={styles.panelTitleWrap}>
                <span className={styles.stepBadge} aria-hidden="true">1</span>
                <h2 className={styles.panelTitle}>เส้นทางการโอนเงิน</h2>
              </div>
              <p className={styles.panelSub}>เลือกบัญชีต้นทางและบัญชีปลายทาง (กดปุ่มตรงกลางเพื่อสลับได้)</p>
            </div>

            <div className={styles.routeGrid}>
              <div
                className={[
                  styles.accountBox,
                  styles.accountBoxFrom,
                  errors.fromAccountId ? styles.accountBoxInvalid : null,
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                <div className={styles.accountLabelRow}>
                  <label htmlFor={fromId} className={styles.accountLabel}>
                    บัญชีต้นทาง (โอนออก)
                  </label>
                  <span className={styles.pillFrom}>โอนออก</span>
                </div>
                <select
                  id={fromId}
                  className={styles.selectInput}
                  value={fromAccountId}
                  aria-invalid={errors.fromAccountId ? true : undefined}
                  disabled={pending}
                  onChange={(e) => {
                    setFromAccountId(e.target.value);
                    setErrors((prev) => ({ ...prev, fromAccountId: undefined, toAccountId: undefined, amount: undefined }));
                  }}
                >
                  <option value="">— เลือกบัญชีต้นทาง —</option>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {accountOptionLabel(a)}
                    </option>
                  ))}
                </select>
                {fromAccount ? (
                  <div className={styles.accountPreview}>
                    <span className={styles.accountMeta}>
                      {fromAccount.type === "cash" ? (
                        <Banknote size={15} aria-hidden="true" />
                      ) : (
                        <Landmark size={15} aria-hidden="true" />
                      )}
                      <span>{fromAccount.bankName ?? (fromAccount.type === "cash" ? "เงินสด" : "บัญชีธนาคาร")}</span>
                      {fromAccount.accountNumber ? (
                        <span className={styles.accountNum}>{fromAccount.accountNumber}</span>
                      ) : null}
                    </span>
                    {fromBalance !== null ? (
                      <span className={styles.accountBal}>{`คงเหลือ ${formatThb(fromBalance)} บาท`}</span>
                    ) : null}
                  </div>
                ) : null}
                {errors.fromAccountId ? <p className={styles.fieldError}>{errors.fromAccountId}</p> : null}
              </div>

              <div className={styles.swapWrap}>
                <button
                  type="button"
                  className={styles.swapBtn}
                  onClick={swapAccounts}
                  disabled={pending || (!fromAccountId && !toAccountId)}
                  aria-label="สลับบัญชี"
                  title="สลับบัญชีต้นทางและปลายทาง"
                >
                  <ArrowLeftRight size={18} strokeWidth={2.2} aria-hidden="true" />
                </button>
              </div>

              <div
                className={[
                  styles.accountBox,
                  styles.accountBoxTo,
                  errors.toAccountId ? styles.accountBoxInvalid : null,
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                <div className={styles.accountLabelRow}>
                  <label htmlFor={toId} className={styles.accountLabel}>
                    บัญชีปลายทาง (รับโอน)
                  </label>
                  <span className={styles.pillTo}>รับเข้า</span>
                </div>
                <select
                  id={toId}
                  className={styles.selectInput}
                  value={toAccountId}
                  aria-invalid={errors.toAccountId ? true : undefined}
                  disabled={pending}
                  onChange={(e) => {
                    setToAccountId(e.target.value);
                    setErrors((prev) => ({ ...prev, toAccountId: undefined }));
                  }}
                >
                  <option value="">— เลือกบัญชีปลายทาง —</option>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
                {toAccount ? (
                  <div className={styles.accountPreview}>
                    <span className={styles.accountMeta}>
                      {toAccount.type === "cash" ? (
                        <Banknote size={15} aria-hidden="true" />
                      ) : (
                        <Landmark size={15} aria-hidden="true" />
                      )}
                      <span>{toAccount.bankName ?? (toAccount.type === "cash" ? "เงินสด" : "บัญชีธนาคาร")}</span>
                      {toAccount.accountNumber ? (
                        <span className={styles.accountNum}>{toAccount.accountNumber}</span>
                      ) : null}
                    </span>
                    {toBalance !== null ? (
                      <span className={styles.accountBal}>{`คงเหลือ ${formatThb(toBalance)} บาท`}</span>
                    ) : null}
                  </div>
                ) : null}
                {errors.toAccountId ? <p className={styles.fieldError}>{errors.toAccountId}</p> : null}
              </div>
            </div>
          </section>

          {/* 2. จำนวนเงินที่โอน */}
          <section className={styles.panel} aria-label="ยอดเงิน">
            <div className={styles.panelHead}>
              <div className={styles.panelTitleWrap}>
                <span className={styles.stepBadge} aria-hidden="true">2</span>
                <label htmlFor={amountId} className={styles.panelTitle}>
                  จำนวนเงินที่โอน (บาท)
                </label>
              </div>
              <p className={styles.panelSub}>ห้ามเกินยอดคงเหลือของบัญชีต้นทาง</p>
            </div>

            <div className={styles.amountBox}>
              <div
                className={[
                  styles.amountInputWrap,
                  errors.amount || isOverBalance ? styles.amountInputInvalid : null,
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                <span className={styles.currencySymbol} aria-hidden="true">฿</span>
                <input
                  id={amountId}
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="0.00"
                  className={styles.amountInput}
                  value={amount}
                  aria-invalid={errors.amount ? true : undefined}
                  disabled={pending}
                  onChange={(e) => {
                    setAmount(e.target.value);
                    setErrors((prev) => ({ ...prev, amount: undefined }));
                  }}
                  onBlur={() => {
                    const formatted = formatMoneyInput(amount);
                    if (formatted !== amount) setAmount(formatted);
                  }}
                />
                <span className={styles.currencyUnit}>บาท</span>
              </div>

              {fromBalance !== null && fromBalance.gt(0) ? (
                <div className={styles.presetRow}>
                  <div className={styles.chips} role="group" aria-label="เลือกสัดส่วนยอดเงินด่วน">
                    <button type="button" className={styles.chip} disabled={pending} onClick={() => applyPercent("0.25")}>
                      25%
                    </button>
                    <button type="button" className={styles.chip} disabled={pending} onClick={() => applyPercent("0.5")}>
                      50%
                    </button>
                    <button type="button" className={styles.chip} disabled={pending} onClick={() => applyPercent("0.75")}>
                      75%
                    </button>
                    <button type="button" className={styles.chip} disabled={pending} onClick={() => applyPercent("1")}>
                      โอนทั้งหมด
                    </button>
                  </div>

                  {afterFromBalance !== null ? (
                    isOverBalance ? (
                      <span className={styles.balanceFeedbackBad}>
                        <AlertCircle size={15} aria-hidden="true" />
                        {`เกินยอดคงเหลือ ${formatThb(afterFromBalance.abs())} บาท`}
                      </span>
                    ) : (
                      <span className={styles.balanceFeedbackOk}>
                        <CheckCircle2 size={15} aria-hidden="true" />
                        {`ต้นทางคงเหลือหลังโอน ${formatThb(afterFromBalance)} บาท`}
                      </span>
                    )
                  ) : null}
                </div>
              ) : null}

              {errors.amount ? <p className={styles.fieldError}>{errors.amount}</p> : null}
            </div>
          </section>

          {/* 3. วันที่ หมายเหตุ และสลิป */}
          <section className={styles.panel} aria-label="วันที่ หมายเหตุ และหลักฐานการโอน">
            <div className={styles.panelHead}>
              <div className={styles.panelTitleWrap}>
                <span className={styles.stepBadge} aria-hidden="true">3</span>
                <h2 className={styles.panelTitle}>วันที่ รายละเอียด และสลิป</h2>
              </div>
              <p className={styles.panelSub}>สลิปแนบเป็นตัวเลือกเสริม (ไม่บังคับ)</p>
            </div>

            <div className={styles.detailsGrid}>
              <div className={styles.fieldGroup}>
                <label htmlFor={dateId} className={styles.fieldLabel}>
                  วันที่โอน
                </label>
                <div className={styles.dateBar}>
                  <input
                    id={dateId}
                    type="date"
                    max={today}
                    className={styles.dateInput}
                    value={transferredOn}
                    aria-invalid={errors.transferredOn ? true : undefined}
                    disabled={pending}
                    onChange={(e) => {
                      setTransferredOn(e.target.value);
                      setErrors((prev) => ({ ...prev, transferredOn: undefined }));
                    }}
                  />
                  <button
                    type="button"
                    className={styles.chip}
                    disabled={pending}
                    onClick={() => {
                      setTransferredOn(today);
                      setErrors((prev) => ({ ...prev, transferredOn: undefined }));
                    }}
                  >
                    วันนี้
                  </button>
                  <button
                    type="button"
                    className={styles.chip}
                    disabled={pending}
                    onClick={() => {
                      setTransferredOn(bangkokDate(new Date(Date.now() - DAY_MS)));
                      setErrors((prev) => ({ ...prev, transferredOn: undefined }));
                    }}
                  >
                    เมื่อวาน
                  </button>
                  {formattedDate ? <span className={styles.dateEcho}>{formattedDate}</span> : null}
                </div>
                <p className={styles.fieldHint}>ต้องไม่ก่อนวันยอดยกมาของทั้งสองบัญชี และไม่เป็นวันในอนาคต</p>
                {errors.transferredOn ? <p className={styles.fieldError}>{errors.transferredOn}</p> : null}
              </div>

              <div className={styles.fieldGroup}>
                <div className={styles.fieldLabelRow}>
                  <label htmlFor={noteId} className={styles.fieldLabel}>
                    หมายเหตุ / อ้างอิงมติ (ไม่บังคับ)
                  </label>
                  <span className={styles.charCount}>{`${note.length} / ${NOTE_MAX}`}</span>
                </div>
                <textarea
                  id={noteId}
                  rows={3}
                  maxLength={NOTE_MAX}
                  className={styles.textarea}
                  placeholder="เช่น จัดสรรงบซ่อมบำรุงประจำเดือน, โอนงบก่อสร้างอาคาร หรืออ้างอิงมติคณะกรรมการ"
                  value={note}
                  aria-invalid={errors.note ? true : undefined}
                  disabled={pending}
                  onChange={(e) => {
                    setNote(e.target.value);
                    setErrors((prev) => ({ ...prev, note: undefined }));
                  }}
                />
                {errors.note ? <p className={styles.fieldError}>{errors.note}</p> : null}
              </div>

              <div className={styles.fieldGroup}>
                <div
                  className={[styles.dropzone, dragging ? styles.dropzoneActive : null].filter(Boolean).join(" ")}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragging(false);
                    const dropped = e.dataTransfer.files?.[0];
                    if (dropped && !pending) selectFile(dropped);
                  }}
                >
                  <label htmlFor={fileInputId} className={styles.dropLabel}>
                    <span className={styles.dropIcon} aria-hidden="true">
                      <UploadCloud size={20} strokeWidth={2} />
                    </span>
                    <span className={styles.dropText}>
                      <span className={styles.dropTitle}>สลิป / หลักฐานการโอน (ไม่บังคับ)</span>
                      <span className={styles.dropSub}>คลิกเลือกไฟล์ หรือลากมาวางที่นี่ · JPG, PNG, PDF ไม่เกิน 10 MB</span>
                    </span>
                  </label>
                  <input
                    id={fileInputId}
                    key={fileKey}
                    type="file"
                    accept="image/jpeg,image/png,application/pdf"
                    className={styles.hiddenFile}
                    disabled={pending}
                    onChange={(e) => selectFile(e.target.files?.[0] ?? null)}
                  />

                  {file ? (
                    <div className={styles.selectedFile}>
                      <div className={styles.selectedFileLeft}>
                        {filePreview ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={filePreview} alt="" className={styles.selectedThumb} />
                        ) : (
                          <span className={styles.dropIcon} aria-hidden="true">
                            <FileText size={18} />
                          </span>
                        )}
                        <div className={styles.selectedFileMeta}>
                          <span className={styles.selectedFileName}>{file.name}</span>
                          <span className={styles.selectedFileSize}>{formatBytes(file.size)}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        className={styles.clearFileBtn}
                        aria-label="ลบไฟล์ที่เลือก"
                        onClick={() => selectFile(null)}
                      >
                        <X size={16} aria-hidden="true" />
                      </button>
                    </div>
                  ) : null}

                  {proofs.length > 0 && id ? (
                    <AttachmentGrid
                      files={proofs}
                      viewHref={(docId) => `/app/treasury/transfers/${id}/proof/${docId}`}
                      onRemove={(docId) => setRemovingDocId(docId)}
                    />
                  ) : null}
                </div>
              </div>
            </div>
          </section>
        </div>

        {/* คอลัมน์ขวา: การ์ดใบสรุปการโอนเรียลไทม์ + ปุ่มส่งตรวจ */}
        <aside className={styles.summaryCol} aria-label="สรุปรายการโอนเงิน">
          <div className={styles.summaryCard}>
            <div className={styles.summaryHero}>
              <span className={styles.summaryKicker}>
                <ArrowLeftRight size={15} aria-hidden="true" />
                สรุปรายการโอนเงิน
              </span>
              <p className={styles.summaryAmount}>
                {validPositiveAmount ? formatThb(validPositiveAmount) : "0.00"}
                <span className={styles.summaryUnit}>บาท</span>
              </p>
              <div className={styles.summaryRoute}>
                <span className={fromAccount ? undefined : styles.summaryMuted}>
                  {fromAccount ? fromAccount.name : "ยังไม่เลือกต้นทาง"}
                </span>
                <ArrowRight size={15} aria-hidden="true" />
                <span className={toAccount ? undefined : styles.summaryMuted}>
                  {toAccount ? toAccount.name : "ยังไม่เลือกปลายทาง"}
                </span>
              </div>
            </div>

            <div className={styles.summaryBody}>
              <dl className={styles.summaryList}>
                <div className={styles.summaryRow}>
                  <dt>
                    <CalendarDays size={14} style={{ verticalAlign: "-2px", marginRight: 5 }} aria-hidden="true" />
                    วันที่โอน
                  </dt>
                  <dd>{formattedDate || "ยังไม่ระบุ"}</dd>
                </div>
                <div className={styles.summaryRow}>
                  <dt>
                    <Paperclip size={14} style={{ verticalAlign: "-2px", marginRight: 5 }} aria-hidden="true" />
                    หลักฐาน
                  </dt>
                  <dd>{slipSummary}</dd>
                </div>
                {note.trim() ? (
                  <div className={styles.summaryRow}>
                    <dt>หมายเหตุ</dt>
                    <dd>{note.trim()}</dd>
                  </div>
                ) : null}
              </dl>

              {fromAccount && toAccount && validPositiveAmount && afterFromBalance !== null && afterToBalance !== null ? (
                <div className={styles.impactBox}>
                  <p className={styles.impactTitle}>ประมาณการยอดคงเหลือหลังโอน</p>
                  <div className={styles.impactLine}>
                    <span className={styles.impactName}>{fromAccount.name}</span>
                    <span className={[styles.impactNums, isOverBalance ? styles.impactMinus : null].filter(Boolean).join(" ")}>
                      {`${formatThb(afterFromBalance)} บาท`}
                    </span>
                  </div>
                  <div className={styles.impactLine}>
                    <span className={styles.impactName}>{toAccount.name}</span>
                    <span className={`${styles.impactNums} ${styles.impactPlus}`}>
                      {`${formatThb(afterToBalance)} บาท`}
                    </span>
                  </div>
                </div>
              ) : null}

              <div className={styles.summaryNotice}>
                <ShieldCheck size={17} style={{ flex: "none", marginTop: 1 }} aria-hidden="true" />
                <span>ไม่นับเป็นรายรับหรือรายจ่าย และต้องรอผู้ตรวจสอบคนอื่นยืนยันก่อนตัดยอดจริง</span>
              </div>

              <div className={styles.ctaStack}>
                <button type="button" className={styles.primaryBtn} disabled={pending} onClick={requestSubmit}>
                  {pending ? <Loader2 size={18} className={styles.spin} aria-hidden="true" /> : <Send size={18} aria-hidden="true" />}
                  <span>ส่งตรวจสอบ</span>
                </button>
                <button type="button" className={styles.secondaryBtn} disabled={pending} onClick={handleSaveDraft}>
                  <Save size={18} aria-hidden="true" />
                  <span>บันทึกร่าง</span>
                </button>
              </div>
            </div>
          </div>
        </aside>
      </div>

      <ConfirmDialog
        open={confirming}
        title="ยืนยันส่งตรวจสอบรายการโอนเงิน"
        confirmLabel="ยืนยันส่งตรวจสอบ"
        onConfirm={confirmSubmit}
        onCancel={() => setConfirming(false)}
      >
        <p>{confirmDetail}</p>
      </ConfirmDialog>

      <ConfirmDialog
        open={removingDocId !== null}
        title="ถอดไฟล์สลิปออก"
        confirmLabel="ยืนยันถอดไฟล์"
        requireReason
        onConfirm={confirmRemoveProof}
        onCancel={() => setRemovingDocId(null)}
      >
        <p>ไฟล์จะถูกถอดออกจากร่างรายการโอนเงินนี้ (ประวัติการถอดจะถูกบันทึกไว้)</p>
      </ConfirmDialog>
    </div>
  );
}
