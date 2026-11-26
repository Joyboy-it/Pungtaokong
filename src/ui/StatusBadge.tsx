import { BadgeCheck, Ban, CheckCircle2, Clock, Hourglass, Pencil, Undo2 } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { Status } from "@/modules/approval";
import styles from "./StatusBadge.module.css";

type Tone = "neutral" | "pending" | "good" | "bad";

const STATUS: Record<Status, { word: string; icon: LucideIcon; tone: Tone }> = {
  draft: { word: "ร่าง", icon: Pencil, tone: "neutral" },
  pending_review: { word: "รอตรวจสอบ", icon: Clock, tone: "pending" },
  pending_approval: { word: "รออนุมัติ", icon: Hourglass, tone: "pending" },
  approved: { word: "อนุมัติแล้ว", icon: CheckCircle2, tone: "good" },
  posted: { word: "จ่ายแล้ว", icon: BadgeCheck, tone: "good" },
  rejected: { word: "ไม่อนุมัติ", icon: Ban, tone: "bad" },
  cancelled: { word: "ยกเลิกแล้ว", icon: Ban, tone: "bad" },
};

const SENT_BACK = { word: "ส่งกลับแก้ไข", icon: Undo2, tone: "pending" } as const;

/** สถานะ = ไอคอน + คำไทย + สี ไม่ใช้สีอย่างเดียว (ร่างที่ round > 1 คือรายการที่ถูกส่งกลับ) */
export function StatusBadge({ status, round = 1, postedWord }: { status: Status; round?: number; postedWord?: string }) {
  const { word: baseWord, icon: Icon, tone } = status === "draft" && round > 1 ? SENT_BACK : STATUS[status];
  const word = status === "posted" && postedWord ? postedWord : baseWord;
  return (
    <span className={`${styles.badge} ${styles[tone]}`}>
      <Icon size={20} strokeWidth={2} aria-hidden="true" />
      <span>{word}</span>
    </span>
  );
}
