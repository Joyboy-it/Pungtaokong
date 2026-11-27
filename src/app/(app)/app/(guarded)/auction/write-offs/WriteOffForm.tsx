"use client";

import Decimal from "decimal.js";
import { Save } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { formatThb, toDb } from "@/lib/money";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { MoneyField } from "@/ui/MoneyField";
import { parseMoneyInput } from "@/ui/money-input";
import { TextField } from "@/ui/TextField";
import { createWriteOffAction, saveWriteOffAction } from "../actions";
import { ErrorSummary } from "../ErrorSummary";
import type { FieldProblem } from "../ErrorSummary";
import styles from "../auction.module.css";

type Props = {
  sale: { id: string; bidderName: string; outstanding: string };
  /** มี = แก้ร่างเดิม ไม่มี = ตัดหนี้ใหม่ */
  draft?: { id: string; amount: string; reason: string };
};

type Errors = { amount?: string; reason?: string };

/** ฟอร์มตัดหนี้สูญ: เติมยอดค้างให้แต่ใส่น้อยกว่าได้ (ตัดบางส่วน) เกินยอดค้างไม่ได้ ต้องมีเหตุผล */
export function WriteOffForm({ sale, draft }: Props) {
  const router = useRouter();
  const outstanding = new Decimal(sale.outstanding);
  const [amount, setAmount] = useState(formatThb(new Decimal(draft?.amount ?? sale.outstanding)));
  const [reason, setReason] = useState(draft?.reason ?? "");
  const [errors, setErrors] = useState<Errors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const summary = useRef<HTMLDivElement>(null);

  const problems: FieldProblem[] = [
    ...(errors.amount ? [{ id: "write-off-amount", message: errors.amount }] : []),
    ...(errors.reason ? [{ id: "write-off-reason", message: errors.reason }] : []),
  ];

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy.current) return;
    setFailure(null);
    const value = parseMoneyInput(amount);
    const next: Errors = {};
    if (amount.trim() === "") next.amount = "กรุณากรอกยอดที่ต้องการตัด";
    else if (value === null) next.amount = "ยอดไม่ถูกต้อง กรอกเป็นตัวเลข เช่น 1,500.00";
    else if (value.lte(0)) next.amount = "ยอดต้องมากกว่า 0";
    else if (value.gt(outstanding)) next.amount = `ยอดที่ตัดเกินยอดค้าง (ค้างอยู่ ${formatThb(outstanding)} บาท) กรุณาลดยอด`;
    if (reason.trim() === "") next.reason = "กรุณาบอกเหตุผลที่ตัดหนี้สูญ";
    setErrors(next);
    if (Object.keys(next).length > 0 || value === null) {
      setTimeout(() => summary.current?.focus(), 0);
      return;
    }

    busy.current = true;
    setPending(true);
    try {
      if (draft) {
        const result = await saveWriteOffAction({ id: draft.id, amount: toDb(value), reason: reason.trim() });
        if (!result.ok) return setFailure(result.message);
        router.push(`/app/auction/write-offs/${draft.id}`);
      } else {
        const result = await createWriteOffAction({ saleId: sale.id, amount: toDb(value), reason: reason.trim() });
        if (!result.ok) return setFailure(result.message);
        router.push(`/app/auction/write-offs/${result.id}`);
      }
      router.refresh();
    } catch {
      setFailure("เชื่อมต่อไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง");
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return (
    <Card>
      <h1>{draft ? "แก้ไขร่างตัดหนี้สูญ" : "ตัดหนี้สูญ"}</h1>
      <p>
        ผู้ประมูล {sale.bidderName} · ยอดค้างอยู่ {formatThb(outstanding)} บาท
      </p>
      <form onSubmit={submit} className={styles.form} noValidate>
        <ErrorSummary problems={problems} summaryRef={summary} />
        {failure ? <Banner tone="error">{failure}</Banner> : null}
        <MoneyField
          id="write-off-amount"
          label="ยอดที่ตัดหนี้สูญ (บาท)"
          helper="เติมยอดค้างทั้งหมดให้ ตัดบางส่วนได้โดยพิมพ์ยอดที่น้อยกว่า"
          value={amount}
          onChange={(value) => {
            setAmount(value);
            setErrors((current) => ({ ...current, amount: undefined }));
          }}
          error={errors.amount}
        />
        <TextField
          id="write-off-reason"
          label="เหตุผล"
          helper="เช่น ติดตามหลายครั้งแล้วติดต่อไม่ได้ บันทึกไว้ในประวัติ"
          value={reason}
          onChange={(e) => {
            setReason(e.target.value);
            setErrors((current) => ({ ...current, reason: undefined }));
          }}
          autoComplete="off"
          error={errors.reason}
        />
        <Button type="submit" icon={Save} pending={pending}>
          บันทึกร่าง
        </Button>
        <p className={styles.statusNote}>บันทึกร่างแล้วจึงส่งตรวจสอบได้จากหน้าถัดไป หนี้สูญต้องผ่านผู้ตรวจและผู้อนุมัติ</p>
      </form>
    </Card>
  );
}
