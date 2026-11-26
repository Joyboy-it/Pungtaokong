"use client";

import { ActionPanel } from "../../ActionPanel";
import { actOnExpenseAction } from "../actions";
import type { ExpenseActionSpec } from "./specs";

type Props = {
  id: string;
  specs: ExpenseActionSpec[];
  /** สรุปที่กล่องยืนยันต้องกล่าวซ้ำ เช่น "ให้ ร้านสมชาย รวม 12,500.00 บาท" */
  summary: string;
};

export function ExpenseActions({ id, specs, summary }: Props) {
  return (
    <ActionPanel
      specs={specs}
      summary={summary}
      run={(action, reason) => actOnExpenseAction({ id, action, ...(reason ? { reason } : {}) })}
    />
  );
}
