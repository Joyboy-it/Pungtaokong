"use client";

import { ArrowLeft, ArrowRight, Banknote, Camera, FileUp, List } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import { parseMoney } from "@/lib/money";
import { bangkokDate } from "@/lib/time";
import type { ExpenseWarning, PaymentMethod } from "@/modules/expenses";
import { AttachmentGrid } from "@/ui/AttachmentGrid";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { ConfirmDialog } from "@/ui/ConfirmDialog";
import { DateField } from "@/ui/DateField";
import { focusFirstInvalidSoon } from "@/ui/focus";
import { LinkButton } from "@/ui/LinkButton";
import { RadioCards } from "@/ui/RadioCards";
import { StepProgress } from "@/ui/StepProgress";
import { TextField } from "@/ui/TextField";
import { money, thaiDay } from "../../../format";
import { payExpenseAction } from "../../actions";
import styles from "../../expenses.module.css";
import { PAYMENT_METHODS } from "../../labels";
import { MAX_FILE_BYTES } from "../edit/wizard-types";

type Account = { id: string; name: string; /** null = ผู้ใช้นี้ไม่มีสิทธิ์ดูยอดคงเหลือ */ balance: string | null };
type Proof = { id: string; fileName: string; kind: string; size: number };

type Props = {
  expenseId: string;
  payee: string;
  /** ยอดรวม (ทศนิยม 2 ตำแหน่ง) */
  total: string;
  expenseDate: string | null;
  accounts: Account[];
  proofs: Proof[];
};

type Errors = Partial<Record<"method" | "account" | "paidOn" | "chequeNo" | "chequeDate", string>>;

const STEP_LABELS = ["วิธีจ่ายและบัญชี", "ตรวจสอบก่อนยืนยัน"];
const FAILED = "เชื่อมต่อไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง";

function lowBalance(balance: string | null, total: string): boolean {
  return balance !== null && parseMoney(balance).lt(parseMoney(total));
}

export function PayWizard({ expenseId, payee, total, expenseDate, accounts, proofs: initialProofs }: Props) {
  const [step, setStep] = useState(1);
  const [method, setMethod] = useState<PaymentMethod | null>(null);
  const [accountId, setAccountId] = useState<string | null>(null);
  const [paidOn, setPaidOn] = useState(() => bangkokDate(new Date()));
  const [chequeNo, setChequeNo] = useState("");
  const [chequeDate, setChequeDate] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [proofs, setProofs] = useState<Proof[]>(initialProofs);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<{ warnings: ExpenseWarning[] } | null>(null);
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
  }, [step, result]);

  const account = accounts.find((a) => a.id === accountId) ?? null;
  const needsProof = method === "transfer" || method === "cheque";
  const totalText = money(total);
  const methodLabel = PAYMENT_METHODS.find((m) => m.value === method)?.label ?? "";

  function nextFromPayment() {
    const next: Errors = {};
    const today = bangkokDate(new Date());
    if (method === null) next.method = "กรุณาเลือกวิธีจ่ายเงิน";
    if (accountId === null) next.account = "กรุณาเลือกบัญชีที่จะจ่ายเงินออก";
    if (paidOn === "") next.paidOn = "กรุณาเลือกวันที่จ่ายเงิน";
    else if (paidOn > today) next.paidOn = "วันที่จ่ายต้องไม่เป็นวันในอนาคต";
    else if (expenseDate && paidOn < expenseDate) next.paidOn = "วันที่จ่ายต้องไม่ก่อนวันที่ของรายจ่าย";
    if (method === "cheque" && chequeNo.trim() === "") next.chequeNo = "กรุณากรอกเลขที่เช็ค";
    if (Object.keys(next).length > 0) {
      setErrors(next);
      if (next.method || next.account) {
        setTimeout(() => bodyRef.current?.querySelector<HTMLElement>('input[type="radio"]')?.focus(), 0);
      } else {
        focusFirstInvalidSoon(bodyRef.current);
      }
      return;
    }
    setErrors({});
    setStep(2);
  }

  async function upload(file: File) {
    if (uploading) return;
    setUploadError(null);
    if (file.size > MAX_FILE_BYTES) return setUploadError("ไฟล์ใหญ่เกิน 10 MB กรุณาเลือกไฟล์ที่เล็กกว่านี้");
    setUploading(true);
    try {
      const body = new FormData();
      body.set("kind", "payment_proof");
      body.set("file", file);
      const response = await fetch(`/app/expenses/${expenseId}/files`, { method: "POST", body });
      const reply = (await response.json().catch(() => null)) as { ok: boolean; documentId?: string; message?: string } | null;
      if (response.ok && reply?.ok && reply.documentId) {
        setProofs((current) => [
          ...current,
          { id: reply.documentId as string, fileName: file.name, kind: "payment_proof", size: file.size },
        ]);
      } else {
        setUploadError(reply?.message ?? "อัปโหลดไฟล์ไม่สำเร็จ กรุณาลองอีกครั้ง");
      }
    } catch {
      setUploadError(FAILED);
    } finally {
      setUploading(false);
    }
  }

  function picked(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) void upload(file);
  }

  async function pay() {
    if (busy.current || method === null || accountId === null) return;
    busy.current = true;
    setPending(true);
    setError(null);
    try {
      const outcome = await payExpenseAction({
        id: expenseId,
        payment: {
          paidOn,
          financialAccountId: accountId,
          method,
          ...(method === "cheque" ? { chequeNo: chequeNo.trim(), ...(chequeDate ? { chequeDate } : {}) } : {}),
        },
      });
      if (outcome.ok) setResult({ warnings: outcome.warnings });
      else setError(outcome.message);
    } catch {
      setError(FAILED);
    } finally {
      busy.current = false;
      setPending(false);
      setConfirming(false);
    }
  }

  if (result) {
    return (
      <div className={styles.wizard}>
        <h1 ref={headingRef} tabIndex={-1}>
          จ่ายเงินเรียบร้อยแล้ว
        </h1>
        <Banner tone="success">{`จ่ายเงิน ${totalText} บาท ให้ ${payee} จากบัญชี ${account?.name ?? ""} แล้ว`}</Banner>
        {result.warnings.includes("ACCOUNT_BALANCE_LOW") ? (
          <Banner tone="warning">เงินทั่วไปในบัญชีนี้เหลือน้อยกว่ายอดที่จ่าย กรุณาแจ้งผู้ดูแลการเงินให้ตรวจสอบยอดคงเหลือ</Banner>
        ) : null}
        <div className={styles.toolbar}>
          <LinkButton href={`/app/expenses/${expenseId}`} icon={List}>
            ดูรายการนี้
          </LinkButton>
          <LinkButton href="/app/expenses" icon={List} variant="secondary">
            ไปที่รายการรายจ่าย
          </LinkButton>
        </div>
      </div>
    );
  }

  return (
    <div ref={bodyRef} className={styles.wizard}>
      <StepProgress current={step} total={2} labels={STEP_LABELS} />
      <h1 ref={headingRef} tabIndex={-1}>
        {STEP_LABELS[step - 1]}
      </h1>
      {error ? <Banner tone="error">{error}</Banner> : null}

      <Card>
        {step === 1 ? (
          <>
            <RadioCards
              name="method"
              legend="จ่ายเงินด้วยวิธีไหน"
              value={method}
              options={PAYMENT_METHODS}
              onChange={(value) => {
                setMethod(value);
                setErrors((current) => ({ ...current, method: undefined }));
              }}
              error={errors.method}
            />
            <RadioCards
              name="account"
              legend="จ่ายออกจากบัญชีไหน"
              value={accountId}
              options={accounts.map((a) => ({
                value: a.id,
                label: a.name,
                hint:
                  a.balance === null
                    ? undefined
                    : `เงินคงเหลือ ${money(a.balance)} บาท${lowBalance(a.balance, total) ? " (น้อยกว่ายอดที่จะจ่าย)" : ""}`,
              }))}
              onChange={(value) => {
                setAccountId(value);
                setErrors((current) => ({ ...current, account: undefined }));
              }}
              error={errors.account}
            />
            <DateField
              label="วันที่จ่ายเงิน"
              value={paidOn}
              onChange={(value) => {
                setPaidOn(value);
                setErrors((current) => ({ ...current, paidOn: undefined }));
              }}
              error={errors.paidOn}
            />
            {method === "cheque" ? (
              <>
                <TextField
                  label="เลขที่เช็ค"
                  value={chequeNo}
                  onChange={(e) => {
                    setChequeNo(e.target.value);
                    setErrors((current) => ({ ...current, chequeNo: undefined }));
                  }}
                  autoComplete="off"
                  error={errors.chequeNo}
                />
                <DateField label="วันที่บนเช็ค (ถ้ามี)" value={chequeDate} onChange={setChequeDate} />
              </>
            ) : null}
          </>
        ) : (
          <>
            <dl className={styles.summary}>
              <div className={styles.summaryRow}>
                <dt>ผู้รับเงิน</dt>
                <dd>{payee}</dd>
              </div>
              <div className={styles.summaryRow}>
                <dt>วิธีจ่าย</dt>
                <dd>{methodLabel}</dd>
              </div>
              <div className={styles.summaryRow}>
                <dt>จากบัญชี</dt>
                <dd>{account?.name}</dd>
              </div>
              <div className={styles.summaryRow}>
                <dt>วันที่จ่าย</dt>
                <dd>{thaiDay(paidOn)}</dd>
              </div>
              {method === "cheque" ? (
                <div className={styles.summaryRow}>
                  <dt>เลขที่เช็ค</dt>
                  <dd>{chequeNo.trim()}</dd>
                </div>
              ) : null}
              {method === "cheque" && chequeDate ? (
                <div className={styles.summaryRow}>
                  <dt>วันที่บนเช็ค</dt>
                  <dd>{thaiDay(chequeDate)}</dd>
                </div>
              ) : null}
            </dl>
            <p className={styles.total}>{`จ่าย ${totalText} บาท`}</p>

            {needsProof ? (
              <>
                <h2>หลักฐานการจ่ายเงิน</h2>
                <p>{method === "cheque" ? "แนบรูปเช็คหรือหลักฐานการจ่ายเช็ค" : "แนบสลิปหรือหลักฐานการโอนเงิน"} ต้องแนบก่อนจึงจะจ่ายเงินได้</p>
                <div className={styles.uploadRow}>
                  <label className={styles.fileLabel}>
                    <Camera size={28} strokeWidth={2} aria-hidden="true" />
                    <span>ถ่ายรูปหลักฐาน</span>
                    <input type="file" accept="image/*" capture="environment" className={styles.visuallyHidden} onChange={picked} disabled={uploading} />
                  </label>
                  <label className={styles.fileLabel}>
                    <FileUp size={28} strokeWidth={2} aria-hidden="true" />
                    <span>เลือกไฟล์หลักฐาน</span>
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
                <AttachmentGrid files={proofs} viewHref={(documentId) => `/app/expenses/${expenseId}/files/${documentId}`} />
              </>
            ) : null}
          </>
        )}

        <div className={styles.stickyBar}>
          {step === 2 ? (
            <Button variant="secondary" icon={ArrowLeft} onClick={() => setStep(1)} disabled={pending}>
              กลับไปแก้ไข
            </Button>
          ) : null}
          {step === 1 ? (
            <Button icon={ArrowRight} onClick={nextFromPayment}>
              ถัดไป
            </Button>
          ) : (
            <Button icon={Banknote} pending={pending} disabled={uploading || (needsProof && proofs.length === 0)} onClick={() => setConfirming(true)}>
              จ่ายเงิน
            </Button>
          )}
        </div>
      </Card>

      <ConfirmDialog
        open={confirming}
        title={`จ่ายเงิน ${totalText} บาท ให้ ${payee} จากบัญชี ${account?.name ?? ""}`}
        confirmLabel="ยืนยันจ่ายเงิน"
        pending={pending}
        onCancel={() => setConfirming(false)}
        onConfirm={pay}
      >
        <p>เมื่อจ่ายแล้ว ระบบจะบันทึกบัญชีทันที แก้ไขหรือลบไม่ได้ หากจ่ายผิดต้องขอยกเลิกรายการแล้วบันทึกใหม่</p>
      </ConfirmDialog>
    </div>
  );
}
