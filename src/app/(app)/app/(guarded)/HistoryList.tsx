import type { Action } from "@/modules/approval";
import { thaiDateTime } from "./format";
import styles from "./history.module.css";

const ACTION_WORDS: Record<Action, string> = {
  submit: "ส่งตรวจสอบ",
  review: "ตรวจสอบแล้ว",
  approve: "อนุมัติ",
  sendBack: "ส่งกลับแก้ไข",
  reject: "ไม่อนุมัติ",
  cancel: "ยกเลิก",
  post: "บันทึกบัญชี",
};

type Entry = { actorName: string; action: Action; at: Date; reason: string | null };

/** ประวัติการดำเนินการเรียงตามเวลา (ใครทำอะไร เมื่อไร เหตุผล) postWord ใช้แทนคำว่า "บันทึกบัญชี" เช่น "จ่ายเงิน" */
export function HistoryList({ entries, postWord }: { entries: Entry[]; postWord?: string }) {
  if (entries.length === 0) return <p className={styles.empty}>ยังไม่มีประวัติการดำเนินการ</p>;
  return (
    <ol className={styles.list}>
      {entries.map((entry, index) => (
        <li key={index} className={styles.item}>
          <p className={styles.line}>
            <strong>{entry.action === "post" && postWord ? postWord : ACTION_WORDS[entry.action]}</strong> โดย {entry.actorName}
          </p>
          <p className={styles.when}>{thaiDateTime(entry.at)}</p>
          {entry.reason ? <p className={styles.reason}>เหตุผล: {entry.reason}</p> : null}
        </li>
      ))}
    </ol>
  );
}
