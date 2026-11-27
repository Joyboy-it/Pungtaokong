"use client";

import { ActionPanel } from "../ActionPanel";
import type { ActionSpec } from "../ActionPanel";
import { anonymizeBidderAction } from "./actions";

const SPEC: ActionSpec<"anonymize"> = {
  action: "anonymize",
  label: "ลบข้อมูลส่วนตัว",
  question: "ลบชื่อและเบอร์โทรศัพท์ของผู้ประมูล",
  confirmLabel: "ยืนยันลบข้อมูลส่วนตัว",
  done: "ลบข้อมูลส่วนตัวของผู้ประมูลแล้ว",
  reason: true,
  variant: "destructive",
};

/** ปุ่ม "ลบข้อมูลส่วนตัว" (เฉพาะผู้ดูแลการเงิน) ผ่านกล่องยืนยันที่ระบุชื่อและบังคับเหตุผล */
export function BidderActions({ id, summary }: { id: string; summary: string }) {
  return <ActionPanel specs={[SPEC]} summary={summary} run={(_action, reason) => anonymizeBidderAction({ id, reason: reason ?? "" })} />;
}
