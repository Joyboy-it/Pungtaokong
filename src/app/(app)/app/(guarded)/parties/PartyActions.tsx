"use client";

import { ActionPanel } from "../ActionPanel";
import type { ActionSpec } from "../ActionPanel";
import { anonymizePartyAction } from "./actions";

const SPEC: ActionSpec<"anonymize"> = {
  action: "anonymize",
  label: "ลบข้อมูลส่วนตัว",
  question: "ลบชื่อ เบอร์โทร ที่อยู่ และหมายเหตุของบุคคลนี้",
  confirmLabel: "ยืนยันลบข้อมูลส่วนตัว",
  done: "ลบข้อมูลส่วนตัวแล้ว",
  reason: true,
  variant: "destructive",
};

export function PartyActions({ id, summary }: { id: string; summary: string }) {
  return <ActionPanel specs={[SPEC]} summary={summary} run={(_action, reason) => anonymizePartyAction({ id, reason: reason ?? "" })} />;
}
