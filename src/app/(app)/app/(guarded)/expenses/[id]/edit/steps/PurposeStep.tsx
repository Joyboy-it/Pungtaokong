"use client";

import { RadioCards } from "@/ui/RadioCards";
import { GENERAL_PURPOSE } from "../../../labels";
import { GENERAL } from "../wizard-types";
import type { Option, StepProps } from "../wizard-types";

export function PurposeStep({ form, errors, update, purposes }: StepProps & { purposes: Option[] }) {
  return (
    <RadioCards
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
