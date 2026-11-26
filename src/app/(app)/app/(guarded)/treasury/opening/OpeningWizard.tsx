"use client";

import Decimal from "decimal.js";
import { ArrowLeft, ArrowRight, Send } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { formatThb, sumMoney, toDb } from "@/lib/money";
import { bangkokDate, formatThaiDate } from "@/lib/time";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { ConfirmDialog } from "@/ui/ConfirmDialog";
import { DateField } from "@/ui/DateField";
import { focusFirstInvalidSoon } from "@/ui/focus";
import { MoneyField } from "@/ui/MoneyField";
import { parseMoneyInput } from "@/ui/money-input";
import { SelectField } from "@/ui/SelectField";
import { StepProgress } from "@/ui/StepProgress";
import { createOpeningDraftAction, actOnOpeningAction, saveOpeningDraftAction } from "./actions";
import { GENERAL_FUND } from "../labels";
import styles from "../treasury.module.css";

type Option = { id: string; name: string };
type Draft = {
  id: string;
  financialAccountId: string;
  asOf: string | null;
  lines: { purposeId: string | null; amount: string }[];
};
type Props = { accounts: Option[]; purposes: Option[]; draft?: Draft };

const STEP_LABELS = ["เลือกบัญชีและวันที่", "ระบุยอดแต่ละวัตถุประสงค์", "ตรวจสอบก่อนยืนยัน"];
const GENERAL = "general";
const FAILED = "เชื่อมต่อไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง";

const keyOf = (purposeId: string | null) => purposeId ?? GENERAL;

export function OpeningWizard({ accounts, purposes, draft }: Props) {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [id, setId] = useState<string | null>(draft?.id ?? null);
  const [accountId, setAccountId] = useState(draft?.financialAccountId ?? "");
  const [asOf, setAsOf] = useState(draft?.asOf ?? "");
  const [amounts, setAmounts] = useState<Record<string, string>>(() =>
    Object.fromEntries((draft?.lines ?? []).map((line) => [keyOf(line.purposeId), formatThb(new Decimal(line.amount))])),
  );
  const [errors, setErrors] = useState<{ accountId?: string; asOf?: string; amounts?: Record<string, string>; lines?: string }>({});
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, setPending] = useState(false);
  const [confirming, setConfirming] = useState(false);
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
  }, [step]);

  const fields = [{ key: GENERAL, name: GENERAL_FUND }, ...purposes.map((p) => ({ key: p.id, name: p.name }))];
  const accountName = accounts.find((a) => a.id === accountId)?.name ?? "";

  function filledLines(): { purposeId: string | null; amount: Decimal; name: string }[] {
    return fields.flatMap((field) => {
      const value = parseMoneyInput(amounts[field.key] ?? "");
      return value && value.gt(0) ? [{ purposeId: field.key === GENERAL ? null : field.key, amount: value, name: field.name }] : [];
    });
  }
  const total = sumMoney(filledLines().map((line) => line.amount));

  /** ทำงานที่คุยกับเซิร์ฟเวอร์ครั้งเดียวต่อครั้ง ผิดพลาดแสดงเป็นข้อความถาวรและอยู่ขั้นเดิม */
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

  async function nextFromStep1() {
    const next: typeof errors = {};
    if (!accountId) next.accountId = "กรุณาเลือกบัญชีเงิน";
    if (!asOf) next.asOf = "กรุณาเลือกวันที่ของยอดยกมา";
    else if (asOf > bangkokDate(new Date())) next.asOf = "วันที่ต้องไม่เป็นวันในอนาคต";
    setErrors(next);
    if (Object.keys(next).length > 0) {
      focusFirstInvalidSoon(bodyRef.current);
      return;
    }
    const ok = await guarded(async () => {
      let draftId = id;
      if (!draftId) {
        const created = await createOpeningDraftAction({ financialAccountId: accountId });
        if (!created.ok) {
          setError(created.message);
          return false;
        }
        draftId = created.id;
        setId(draftId);
      }
      const result = await saveOpeningDraftAction({ id: draftId, asOf });
      if (!result.ok) {
        setError(result.message);
        return false;
      }
      return true;
    });
    if (ok) {
      setSaved(true);
      setStep(2);
    }
  }

  async function nextFromStep2() {
    const next: Record<string, string> = {};
    for (const field of fields) {
      const text = (amounts[field.key] ?? "").trim();
      if (text === "") continue;
      const value = parseMoneyInput(text);
      if (value === null) next[field.key] = "จำนวนเงินไม่ถูกต้อง กรอกเป็นตัวเลข เช่น 12,500.00";
      else if (value.lte(0)) next[field.key] = "จำนวนเงินต้องมากกว่า 0 หรือเว้นว่างไว้";
    }
    const lines = filledLines();
    const missing = Object.keys(next).length === 0 && lines.length === 0;
    setErrors({ amounts: next, lines: missing ? "กรุณากรอกยอดอย่างน้อย 1 รายการ" : undefined });
    if (Object.keys(next).length > 0 || missing) {
      focusFirstInvalidSoon(bodyRef.current);
      return;
    }
    const ok = await guarded(async () => {
      const result = await saveOpeningDraftAction({
        id: id as string,
        lines: lines.map((line) => ({ purposeId: line.purposeId, amount: toDb(line.amount) })),
      });
      if (!result.ok) {
        setError(result.message);
        return false;
      }
      return true;
    });
    if (ok) {
      setSaved(true);
      setStep(3);
    }
  }

  async function submit() {
    const ok = await guarded(async () => {
      const result = await actOnOpeningAction({ id: id as string, action: "submit" });
      if (!result.ok) {
        setConfirming(false);
        setError(result.message);
        return false;
      }
      return true;
    });
    if (ok) router.push(`/app/treasury/opening/${id}`);
  }

  const fieldErrors = errors.amounts ?? {};

  return (
    <div ref={bodyRef} className={styles.form}>
      <StepProgress current={step} total={3} labels={STEP_LABELS} />
      <h1 ref={headingRef} tabIndex={-1}>
        {STEP_LABELS[step - 1]}
      </h1>
      {saved ? (
        <p className={styles.draftSaved} role="status">
          บันทึกร่างแล้ว
        </p>
      ) : null}
      {error ? <Banner tone="error">{error}</Banner> : null}

      {step === 1 ? (
        <Card>
          <SelectField
            label="บัญชีเงิน"
            value={accountId}
            disabled={id !== null}
            helper={id ? "เปลี่ยนบัญชีไม่ได้หลังบันทึกร่างแล้ว หากเลือกผิด ให้ยกเลิกร่างนี้แล้วเริ่มใหม่" : undefined}
            options={[{ value: "", label: "เลือกบัญชีเงิน" }, ...accounts.map((a) => ({ value: a.id, label: a.name }))]}
            onChange={(e) => {
              setAccountId(e.target.value);
              setErrors((current) => ({ ...current, accountId: undefined }));
            }}
            error={errors.accountId}
          />
          <DateField
            label="ยอดยกมา ณ วันที่"
            helper="วันที่ที่ยอดเงินนี้เป็นจริง ไม่เลือกวันในอนาคต"
            value={asOf}
            onChange={(value) => {
              setAsOf(value);
              setErrors((current) => ({ ...current, asOf: undefined }));
            }}
            error={errors.asOf}
          />
          <Button icon={ArrowRight} pending={pending} onClick={nextFromStep1}>
            ถัดไป
          </Button>
        </Card>
      ) : null}

      {step === 2 ? (
        <Card>
          <p>กรอกยอดเงินที่มีอยู่แยกตามวัตถุประสงค์ ช่องที่ไม่มียอดเว้นว่างไว้ได้</p>
          {errors.lines ? <Banner tone="error">{errors.lines}</Banner> : null}
          {fields.map((field) => (
            <MoneyField
              key={field.key}
              label={field.name}
              value={amounts[field.key] ?? ""}
              onChange={(value) => {
                setAmounts((current) => ({ ...current, [field.key]: value }));
                setErrors((current) => ({ ...current, lines: undefined, amounts: { ...current.amounts, [field.key]: "" } }));
              }}
              error={fieldErrors[field.key] || undefined}
            />
          ))}
          <p className={styles.money}>รวม {formatThb(total)} บาท</p>
          <div className={styles.stickyBar}>
            <Button variant="secondary" icon={ArrowLeft} onClick={() => setStep(1)} disabled={pending}>
              ย้อนกลับ
            </Button>
            <Button icon={ArrowRight} pending={pending} onClick={nextFromStep2}>
              ถัดไป
            </Button>
          </div>
        </Card>
      ) : null}

      {step === 3 ? (
        <Card>
          <dl className={styles.summary}>
            <div className={styles.summaryRow}>
              <dt>บัญชีเงิน</dt>
              <dd>{accountName}</dd>
            </div>
            <div className={styles.summaryRow}>
              <dt>ยอดยกมา ณ วันที่</dt>
              <dd>{formatThaiDate(new Date(`${asOf}T12:00:00+07:00`))}</dd>
            </div>
            {filledLines().map((line) => (
              <div key={keyOf(line.purposeId)} className={styles.summaryRow}>
                <dt>{line.name}</dt>
                <dd className={styles.amount}>{formatThb(line.amount)} บาท</dd>
              </div>
            ))}
            <div className={styles.summaryRow}>
              <dt>รวมทั้งหมด</dt>
              <dd className={styles.money}>{formatThb(total)} บาท</dd>
            </div>
          </dl>
          <div className={styles.stickyBar}>
            <Button variant="secondary" icon={ArrowLeft} onClick={() => setStep(2)} disabled={pending}>
              กลับไปแก้ไข
            </Button>
            <Button icon={Send} onClick={() => setConfirming(true)} disabled={pending}>
              ส่งตรวจสอบ
            </Button>
          </div>
        </Card>
      ) : null}

      <ConfirmDialog
        open={confirming}
        title={`ส่งตรวจสอบยอดยกมาของบัญชี ${accountName} รวม ${formatThb(total)} บาท`}
        confirmLabel="ยืนยันส่งตรวจสอบ"
        pending={pending}
        onCancel={() => setConfirming(false)}
        onConfirm={submit}
      >
        <p>เมื่อส่งแล้ว คุณแก้ไขร่างนี้ไม่ได้อีก ผู้ตรวจสอบจะเป็นผู้ตรวจต่อ</p>
      </ConfirmDialog>
    </div>
  );
}
