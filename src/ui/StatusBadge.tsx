import { BadgeCheck, Ban, CheckCircle2, Clock, Hourglass, Pencil, Undo2 } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { Status } from "@/modules/approval";
import { translate, type Language, type MessageKey } from "@/i18n";
import styles from "./StatusBadge.module.css";

type Tone = "neutral" | "pending" | "good" | "bad";

const STATUS: Record<Status, { key: MessageKey; icon: LucideIcon; tone: Tone }> = {
  draft: { key: "status.draft", icon: Pencil, tone: "neutral" },
  pending_review: { key: "status.pending_review", icon: Clock, tone: "pending" },
  pending_approval: { key: "status.pending_approval", icon: Hourglass, tone: "pending" },
  approved: { key: "status.approved", icon: CheckCircle2, tone: "good" },
  posted: { key: "status.posted", icon: BadgeCheck, tone: "good" },
  rejected: { key: "status.rejected", icon: Ban, tone: "bad" },
  cancelled: { key: "status.cancelled", icon: Ban, tone: "bad" },
};

const SENT_BACK = { key: "status.sentBack", icon: Undo2, tone: "pending" } as const;

/** สถานะ = ไอคอน + คำ + สี ไม่ใช้สีอย่างเดียว (ร่างที่ round > 1 คือรายการที่ถูกส่งกลับ) คำที่ผู้ใช้พิมพ์ผ่าน postedWord ไม่ถูกแปล */
export function StatusBadge({
  status,
  round = 1,
  postedWord,
  approvedWord,
  language = "th",
}: {
  status: Status;
  round?: number;
  postedWord?: string;
  /** คำแทน "อนุมัติแล้ว" เฉพาะหน้าที่เรียก เช่น รายจ่ายใช้ "รอจ่าย" */
  approvedWord?: string;
  language?: Language;
}) {
  const { key, icon: Icon, tone } = status === "draft" && round > 1 ? SENT_BACK : STATUS[status];
  const word =
    status === "posted" && postedWord
      ? postedWord
      : status === "approved" && approvedWord
        ? approvedWord
        : translate(language, key);
  return (
    <span className={`${styles.badge} ${styles[tone]}`}>
      <Icon size={20} strokeWidth={2} aria-hidden="true" />
      <span>{word}</span>
    </span>
  );
}
