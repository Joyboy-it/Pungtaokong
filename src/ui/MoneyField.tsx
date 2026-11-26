"use client";

import { TextField } from "./TextField";
import { formatMoneyInput } from "./money-input";

type Props = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  helper?: string;
  id?: string;
  name?: string;
};

/**
 * ช่องกรอกจำนวนเงิน: แป้นตัวเลขทศนิยมบนมือถือ อนุญาตวาง จัดรูปแบบเมื่อออกจากช่อง
 * ค่าที่ไม่ถูกรูปแบบคงตามที่พิมพ์ เพื่อให้ผู้ใช้เห็นและแก้เอง
 */
export function MoneyField({ label, value, onChange, error, helper, id, name }: Props) {
  return (
    <TextField
      id={id}
      name={name}
      label={label}
      helper={helper}
      error={error}
      value={value}
      inputMode="decimal"
      autoComplete="off"
      onChange={(event) => onChange(event.target.value)}
      onBlur={() => {
        const formatted = formatMoneyInput(value);
        if (formatted !== value) onChange(formatted);
      }}
    />
  );
}
