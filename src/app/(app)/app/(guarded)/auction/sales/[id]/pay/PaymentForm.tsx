"use client";

import Decimal from "decimal.js";
import { Camera, FileUp, Send, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import { formatThb, toDb } from "@/lib/money";
import { bangkokDate } from "@/lib/time";
import { AttachmentGrid } from "@/ui/AttachmentGrid";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { ConfirmDialog } from "@/ui/ConfirmDialog";
import { DateField } from "@/ui/DateField";
import { MoneyField } from "@/ui/MoneyField";
import { parseMoneyInput } from "@/ui/money-input";
import { RadioCards } from "@/ui/RadioCards";
import { TextField } from "@/ui/TextField";
import { actPaymentAction, createPaymentAction, removePaymentProofAction, savePaymentAction } from "../../../actions";
import { ErrorSummary } from "../../../ErrorSummary";
import type { FieldProblem } from "../../../ErrorSummary";
import { PAYMENT_METHODS } from "../../../labels";
import styles from "../../../auction.module.css";

type Method = "cash" | "transfer" | "cheque";
type Account = { id: string; name: string; type: "cash" | "bank" };
type Proof = { id: string; fileName: string; kind: string; size: number };

type Props = {
  sale: { id: string; bidderName: string; outstanding: string; /** วันที่ขาย (ใช้กันวันรับเงินก่อนวันขาย) */ occurredOn: string | null };
  accounts: Account[];
  /** มี = แก้ร่างเดิม (เช่น ถูกส่งกลับ) ไม่มี = รับชำระใหม่ */
  draft?: {
    id: string;
    amount: string | null;
    paidOn: string | null;
    method: Method | null;
    financialAccountId: string | null;
    chequeNo: string | null;
    chequeBank: string | null;
    chequeDate: string | null;
    note: string | null;
    proofs: Proof[];
  };
};

type Errors = Partial<Record<"amount" | "paidOn" | "method" | "account" | "chequeNo" | "chequeBank" | "chequeDate" | "proof", string>>;

const FAILED = "เชื่อมต่อไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง";
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_FILES = 10;

/** ฟอร์มรับชำระหน้าเดียว: เติมยอดค้างให้ ช่องที่เกี่ยวข้องเปลี่ยนตามวิธีรับ แล้วยืนยันก่อนส่งตรวจ */
export function PaymentForm({ sale, accounts, draft }: Props) {
  const router = useRouter();
  const outstanding = new Decimal(sale.outstanding);
  const [amount, setAmount] = useState(formatThb(new Decimal(draft?.amount ?? sale.outstanding)));
  const [paidOn, setPaidOn] = useState(draft?.paidOn ?? bangkokDate(new Date()));
  const [method, setMethod] = useState<Method | null>(draft?.method ?? null);
  const [accountId, setAccountId] = useState<string | null>(draft?.financialAccountId ?? null);
  const [chequeNo, setChequeNo] = useState(draft?.chequeNo ?? "");
  const [chequeBank, setChequeBank] = useState(draft?.chequeBank ?? "");
  const [chequeDate, setChequeDate] = useState(draft?.chequeDate ?? "");
  const [note, setNote] = useState(draft?.note ?? "");
  const [proofs, setProofs] = useState<Proof[]>(draft?.proofs ?? []);
  const [files, setFiles] = useState<File[]>([]);
  const [errors, setErrors] = useState<Errors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [removing, setRemoving] = useState<Proof | null>(null);
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  /** รหัสร่างและไฟล์ที่อัปโหลดแล้วคงไว้ข้ามการลองใหม่ ไม่สร้างร่างซ้ำหรืออัปโหลดไฟล์ซ้ำ */
  const draftId = useRef<string | null>(draft?.id ?? null);
  const uploaded = useRef<Set<File>>(new Set());
  const summary = useRef<HTMLDivElement>(null);

  const needsAccount = method === "cash" || method === "transfer";
  const accountChoices = accounts.filter((a) => a.type === (method === "cash" ? "cash" : "bank"));
  const showsFiles = method === "transfer" || method === "cheque";
  const proofRequired = method === "transfer";
  const methodLabel = PAYMENT_METHODS.find((m) => m.value === method)?.label ?? "";

  const problemFields: [keyof Errors, string][] = [
    ["amount", "payment-amount"],
    ["paidOn", "payment-date"],
    ["method", "payment-method"],
    ["account", "payment-account"],
    ["chequeNo", "payment-cheque-no"],
    ["chequeBank", "payment-cheque-bank"],
    ["chequeDate", "payment-cheque-date"],
    ["proof", "payment-proof"],
  ];
  const problems: FieldProblem[] = problemFields.flatMap(([key, id]) => (errors[key] ? [{ id, message: errors[key] as string }] : []));

  function clear(key: keyof Errors) {
    setErrors((current) => ({ ...current, [key]: undefined }));
  }

  function validate(): Errors {
    const next: Errors = {};
    const value = parseMoneyInput(amount);
    if (amount.trim() === "") next.amount = "กรุณากรอกยอดที่รับ";
    else if (value === null) next.amount = "ยอดไม่ถูกต้อง กรอกเป็นตัวเลข เช่น 1,500.00";
    else if (value.lte(0)) next.amount = "ยอดต้องมากกว่า 0";
    else if (value.gt(outstanding)) next.amount = `ยอดที่รับเกินยอดค้างชำระ (ค้างอยู่ ${formatThb(outstanding)} บาท) กรุณาลดยอด`;

    const today = bangkokDate(new Date());
    if (paidOn === "") next.paidOn = "กรุณาเลือกวันที่รับเงิน";
    else if (paidOn > today) next.paidOn = "วันที่รับเงินต้องไม่เป็นวันในอนาคต";
    else if (sale.occurredOn && paidOn < sale.occurredOn) next.paidOn = "วันที่รับเงินต้องไม่ก่อนวันที่ขาย";

    if (method === null) next.method = "กรุณาเลือกวิธีรับเงิน";
    if (needsAccount && accountId === null) next.account = method === "cash" ? "กรุณาเลือกบัญชีเงินสดที่รับเงิน" : "กรุณาเลือกบัญชีธนาคารที่รับโอน";
    if (method === "cheque") {
      if (chequeNo.trim() === "") next.chequeNo = "กรุณากรอกเลขที่เช็ค";
      if (chequeBank.trim() === "") next.chequeBank = "กรุณากรอกธนาคารที่ออกเช็ค";
      if (chequeDate === "") next.chequeDate = "กรุณาเลือกวันที่บนเช็ค";
      else if (paidOn !== "" && chequeDate < paidOn) next.chequeDate = "วันที่บนเช็คต้องไม่ก่อนวันที่รับเช็ค";
    }
    if (proofRequired && proofs.length + files.length === 0) next.proof = "กรุณาแนบสลิปหรือหลักฐานการโอนก่อนส่ง";
    return next;
  }

  function review(event: FormEvent) {
    event.preventDefault();
    setFailure(null);
    const next = validate();
    setErrors(next);
    if (Object.keys(next).length > 0) {
      setTimeout(() => summary.current?.focus(), 0);
      return;
    }
    setConfirming(true);
  }

  function picked(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setUploadError(null);
    if (file.size > MAX_FILE_BYTES) return setUploadError("ไฟล์ใหญ่เกิน 10 MB กรุณาเลือกไฟล์ที่เล็กกว่านี้");
    if (proofs.length + files.length >= MAX_FILES) return setUploadError(`แนบไฟล์ได้ไม่เกิน ${MAX_FILES} ไฟล์`);
    setFiles((current) => [...current, file]);
    clear("proof");
  }

  async function upload(id: string, file: File): Promise<string | null> {
    const body = new FormData();
    body.set("file", file);
    const response = await fetch(`/app/auction/payments/${id}/proof`, { method: "POST", body });
    const reply = (await response.json().catch(() => null)) as { ok: boolean; documentId?: string; message?: string } | null;
    if (response.ok && reply?.ok && reply.documentId) {
      setProofs((current) => [...current, { id: reply.documentId as string, fileName: file.name, kind: "payment_proof", size: file.size }]);
      return null;
    }
    return reply?.message ?? "อัปโหลดไฟล์ไม่สำเร็จ กรุณาลองอีกครั้ง";
  }

  /** สร้างร่าง (ครั้งเดียว) → บันทึกข้อมูล → อัปโหลดไฟล์ที่ยังไม่ขึ้น → ส่งตรวจ ขั้นไหนพลาดจะหยุดและลองต่อจากขั้นนั้นได้ */
  async function send() {
    if (busy.current || method === null) return;
    busy.current = true;
    setPending(true);
    setFailure(null);
    try {
      if (draftId.current === null) {
        const created = await createPaymentAction({ saleId: sale.id });
        if (!created.ok) return setFailure(created.message);
        draftId.current = created.id;
      }
      const id = draftId.current;
      const value = parseMoneyInput(amount) as Decimal;
      const saved = await savePaymentAction({
        id,
        amount: toDb(value),
        paidOn,
        method,
        ...(needsAccount ? { financialAccountId: accountId as string } : {}),
        ...(method === "cheque" ? { chequeNo: chequeNo.trim(), chequeBank: chequeBank.trim(), chequeDate } : {}),
        note: note.trim(),
      });
      if (!saved.ok) return setFailure(saved.message);

      if (showsFiles) {
        for (const file of files) {
          if (uploaded.current.has(file)) continue;
          const problem = await upload(id, file);
          if (problem) return setFailure(problem);
          uploaded.current.add(file);
        }
        setFiles((current) => current.filter((file) => !uploaded.current.has(file)));
      }

      const sent = await actPaymentAction({ id, action: "submit" });
      if (!sent.ok) return setFailure(sent.message);
      router.push(`/app/auction/payments/${id}`);
    } catch {
      setFailure(FAILED);
    } finally {
      busy.current = false;
      setPending(false);
      setConfirming(false);
    }
  }

  async function removeProof(reason?: string) {
    const target = removing;
    if (!target || draftId.current === null || busy.current) return;
    busy.current = true;
    setPending(true);
    try {
      const result = await removePaymentProofAction({ id: draftId.current, documentId: target.id, reason: reason ?? "" });
      if (result.ok) setProofs((current) => current.filter((p) => p.id !== target.id));
      else setUploadError(result.message);
    } catch {
      setUploadError(FAILED);
    } finally {
      busy.current = false;
      setPending(false);
      setRemoving(null);
    }
  }

  const amountValue = parseMoneyInput(amount);
  const confirmAmount = amountValue ? formatThb(amountValue) : amount;

  return (
    <Card>
      <h1>{draft ? "แก้ไขร่างรับชำระ" : "รับชำระ"}</h1>
      <p>
        ผู้ประมูล {sale.bidderName} · ยอดค้างชำระ {formatThb(outstanding)} บาท
      </p>
      <form onSubmit={review} className={styles.form} noValidate>
        <ErrorSummary problems={problems} summaryRef={summary} />
        {failure ? <Banner tone="error">{failure}</Banner> : null}

        <MoneyField
          id="payment-amount"
          label="ยอดที่รับ (บาท)"
          helper="เติมยอดค้างทั้งหมดให้ รับบางส่วนได้โดยพิมพ์ยอดที่น้อยกว่า แต่รับเกินยอดค้างไม่ได้"
          value={amount}
          onChange={(value) => {
            setAmount(value);
            clear("amount");
          }}
          error={errors.amount}
        />
        <DateField
          id="payment-date"
          label="วันที่รับเงิน"
          value={paidOn}
          onChange={(value) => {
            setPaidOn(value);
            clear("paidOn");
          }}
          error={errors.paidOn}
        />
        <RadioCards
          id="payment-method"
          name="payment-method"
          legend="รับเงินด้วยวิธีไหน"
          value={method}
          options={PAYMENT_METHODS}
          onChange={(value) => {
            setMethod(value);
            const kept = accounts.find((a) => a.id === accountId);
            if (kept && kept.type !== (value === "cash" ? "cash" : "bank")) setAccountId(null);
            clear("method");
            clear("account");
          }}
          error={errors.method}
        />

        {needsAccount ? (
          accountChoices.length === 0 ? (
            <Banner tone="warning">
              {method === "cash" ? "ยังไม่มีบัญชีเงินสดที่เปิดใช้" : "ยังไม่มีบัญชีธนาคารที่เปิดใช้"} กรุณาแจ้งผู้ดูแลการเงินให้เพิ่มบัญชีก่อน
            </Banner>
          ) : (
            <RadioCards
              id="payment-account"
              name="payment-account"
              legend={method === "cash" ? "รับเข้าบัญชีเงินสดไหน" : "รับโอนเข้าบัญชีไหน"}
              value={accountId}
              options={accountChoices.map((a) => ({ value: a.id, label: a.name }))}
              onChange={(value) => {
                setAccountId(value);
                clear("account");
              }}
              error={errors.account}
            />
          )
        ) : null}

        {method === "cheque" ? (
          <>
            <TextField
              id="payment-cheque-no"
              label="เลขที่เช็ค"
              value={chequeNo}
              onChange={(e) => {
                setChequeNo(e.target.value);
                clear("chequeNo");
              }}
              autoComplete="off"
              error={errors.chequeNo}
            />
            <TextField
              id="payment-cheque-bank"
              label="ธนาคารที่ออกเช็ค"
              value={chequeBank}
              onChange={(e) => {
                setChequeBank(e.target.value);
                clear("chequeBank");
              }}
              autoComplete="off"
              error={errors.chequeBank}
            />
            <DateField
              id="payment-cheque-date"
              label="วันที่บนเช็ค"
              value={chequeDate}
              onChange={(value) => {
                setChequeDate(value);
                clear("chequeDate");
              }}
              error={errors.chequeDate}
            />
          </>
        ) : null}

        <TextField label="หมายเหตุ" helper="ไม่บังคับ" value={note} onChange={(e) => setNote(e.target.value)} autoComplete="off" />

        {showsFiles ? (
          <section aria-labelledby="payment-proof-title">
            <h2 id="payment-proof-title">{method === "transfer" ? "สลิปหรือหลักฐานการโอน" : "รูปเช็ค"}</h2>
            <p>{method === "transfer" ? "ต้องแนบก่อนจึงส่งตรวจสอบได้" : "แนบรูปเช็คไว้เป็นหลักฐาน (ไม่บังคับ)"}</p>
            <div className={styles.uploadRow}>
              <label className={styles.fileLabel}>
                <Camera size={28} strokeWidth={2} aria-hidden="true" />
                <span>ถ่ายรูป</span>
                <input type="file" accept="image/*" capture="environment" className={styles.visuallyHidden} onChange={picked} />
              </label>
              <label className={styles.fileLabel}>
                <FileUp size={28} strokeWidth={2} aria-hidden="true" />
                <span>เลือกไฟล์</span>
                <input type="file" accept="image/jpeg,image/png,application/pdf" className={styles.visuallyHidden} onChange={picked} />
              </label>
            </div>
            {uploadError ? <Banner tone="error">{uploadError}</Banner> : null}
            <div id="payment-proof" tabIndex={-1}>
              {errors.proof ? <p role="alert">{errors.proof}</p> : null}
              {proofs.length > 0 ? (
                <AttachmentGrid
                  files={proofs}
                  viewHref={(documentId) => `/app/auction/payments/${draftId.current}/proof/${documentId}`}
                  onRemove={(documentId) => setRemoving(proofs.find((p) => p.id === documentId) ?? null)}
                />
              ) : null}
              {files.length > 0 ? (
                <ul className={styles.rows}>
                  {files.map((file, index) => (
                    <li key={`${file.name}-${index}`} className={styles.rowItem}>
                      <span className={styles.rowMain}>
                        {file.name}
                        <span className={styles.rowSub}>ยังไม่ได้ส่ง จะอัปโหลดตอนกดส่งตรวจสอบ</span>
                      </span>
                      <Button
                        variant="secondary"
                        icon={Trash2}
                        onClick={() => setFiles((current) => current.filter((_, i) => i !== index))}
                        aria-label={`ถอดออก ${file.name}`}
                      >
                        ถอดออก
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          </section>
        ) : null}

        <Button type="submit" icon={Send} pending={pending}>
          ส่งตรวจสอบ
        </Button>
        <p className={styles.statusNote}>เมื่อผู้ตรวจสอบยืนยัน ระบบจะบันทึกบัญชีและออกใบรับเงินให้ทันที</p>
      </form>

      <ConfirmDialog
        open={confirming}
        title={`ส่งตรวจสอบการรับชำระ ${confirmAmount} บาท จาก ${sale.bidderName}`}
        confirmLabel="ยืนยันส่งตรวจสอบ"
        pending={pending}
        onCancel={() => setConfirming(false)}
        onConfirm={send}
      >
        <p>
          รับด้วย{methodLabel}
          {needsAccount ? ` เข้า ${accounts.find((a) => a.id === accountId)?.name ?? ""}` : ""} เมื่อส่งแล้วแก้ไขไม่ได้
          ผู้ตรวจสอบจะเป็นผู้ยืนยันและบันทึกบัญชี
        </p>
      </ConfirmDialog>
      <ConfirmDialog
        key={removing?.id ?? "none"}
        open={removing !== null}
        title={`ถอดไฟล์ ${removing?.fileName ?? ""} ออกจากการรับชำระนี้`}
        confirmLabel="ยืนยันถอดไฟล์"
        requireReason
        pending={pending}
        onCancel={() => setRemoving(null)}
        onConfirm={removeProof}
      />
    </Card>
  );
}
