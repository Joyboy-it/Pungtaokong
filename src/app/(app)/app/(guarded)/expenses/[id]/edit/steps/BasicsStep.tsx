"use client";

import { bangkokDate } from "@/lib/time";
import { DateField } from "@/ui/DateField";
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
        helper="ชื่อร้านหรือบุคคลที่เราจ่ายเงินให้"
        value={form.payee}
        onChange={(e) => update({ payee: e.target.value })}
        autoComplete="off"
        error={errors.payee}
      />
      <TextField
        label="เลขที่ใบเสร็จ (ไม่บังคับ)"
        helper="เลขที่บนใบเสร็จของร้าน ช่วยตรวจรายการซ้ำ"
        value={form.vendorRef}
        onChange={(e) => update({ vendorRef: e.target.value })}
        autoComplete="off"
      />
      <DateField
        id="expense-date"
        label="วันที่ของรายจ่าย"
        helper="วันที่ที่จ่ายหรือวันที่ในใบเสร็จ ไม่เลือกวันในอนาคต"
        value={form.expenseDate}
        onChange={(value) => update({ expenseDate: value })}
        error={errors.expenseDate}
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
