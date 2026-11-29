"use client";

import { bangkokDate } from "@/lib/time";
import { TextField } from "@/ui/TextField";
import { BACKDATE_LIMIT_DAYS, daysBack } from "../wizard-types";
import type { StepProps } from "../wizard-types";

export function BasicsStep({ form, errors, update }: StepProps) {
  const backdated = form.expenseDate !== "" && daysBack(bangkokDate(new Date()), form.expenseDate) > BACKDATE_LIMIT_DAYS;
  return (
    <>
      <TextField
        id="expense-payee"
        label="ผู้รับเงิน"
        value={form.payee}
        onChange={(e) => update({ payee: e.target.value })}
        autoComplete="off"
        error={errors.payee}
      />
      <TextField
        label="หมายเหตุ"
        value={form.vendorRef}
        onChange={(e) => update({ vendorRef: e.target.value })}
        autoComplete="off"
      />
      {backdated ? (
        <TextField
          id="expense-backdated"
          label="เหตุผลที่บันทึกย้อนหลัง"
          helper={`วันที่ห่างจากวันนี้เกิน ${BACKDATE_LIMIT_DAYS} วัน กรุณาบอกว่าทำไมจึงบันทึกช้า`}
          value={form.backdatedReason}
          onChange={(e) => update({ backdatedReason: e.target.value })}
          autoComplete="off"
          error={errors.backdatedReason}
        />
      ) : null}
    </>
  );
}
