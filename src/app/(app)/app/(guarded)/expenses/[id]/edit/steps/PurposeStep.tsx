"use client";

import { RadioCards } from "@/ui/RadioCards";
import { SelectField } from "@/ui/SelectField";
import { GENERAL_PURPOSE } from "../../../labels";
import { GENERAL } from "../wizard-types";
import type { Option, StepProps } from "../wizard-types";

/** ตัวเลือกไม่เกิน 6 ใบใช้ปุ่มใหญ่ มากกว่านั้นใช้รายการเลือก เพื่อไม่ให้ต้องไล่ดูทีละใบ */
const RADIO_LIMIT = 5;

export function PurposeStep({ form, errors, update, purposes }: StepProps & { purposes: Option[] }) {
  if (purposes.length > RADIO_LIMIT) {
    return (
      <SelectField
        id="expense-purpose"
        label="จ่ายจากเงินของอะไร"
        helper="เงินทั่วไปคือเงินที่ไม่ได้ระบุวัตถุประสงค์"
        value={form.purpose ?? ""}
        options={[
          { value: "", label: "เลือกวัตถุประสงค์" },
          { value: GENERAL, label: GENERAL_PURPOSE },
          ...purposes.map((p) => ({ value: p.id, label: p.name })),
        ]}
        onChange={(event) => update({ purpose: event.target.value === "" ? null : event.target.value })}
        error={errors.purpose}
      />
    );
  }

  return (
    <RadioCards
      id="expense-purpose"
      name="purpose"
      legend="จ่ายจากเงินของอะไร"
      value={form.purpose}
      options={[
        { value: GENERAL, label: GENERAL_PURPOSE, hint: "เงินที่ไม่ได้ระบุวัตถุประสงค์" },
        ...purposes.map((p) => ({ value: p.id, label: p.name })),
      ]}
      onChange={(value) => update({ purpose: value })}
      error={errors.purpose}
    />
  );
}
