"use client";

import type { KeyboardEvent } from "react";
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
  form?: string;
  compact?: boolean;
  onKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void;
};

/**
 * ช่องกรอกจำนวนเงิน: แป้นตัวเลขทศนิยมบนมือถือ อนุญาตวาง จัดรูปแบบเมื่อออกจากช่อง
 * ค่าที่ไม่ถูกรูปแบบคงตามที่พิมพ์ เพื่อให้ผู้ใช้เห็นและแก้เอง
 */
export function MoneyField({ label, value, onChange, error, helper, id, name, form, compact, onKeyDown }: Props) {
  return (
    <TextField
      id={id}
      name={name}
      form={form}
      label={label}
      helper={helper}
      error={error}
      compact={compact}
      value={value}
      inputMode="decimal"
      autoComplete="off"
      onKeyDown={onKeyDown}
      onChange={(event) => onChange(event.target.value)}
      onBlur={() => {
        const formatted = formatMoneyInput(value);
        if (formatted !== value) onChange(formatted);
      }}
    />
  );
}
