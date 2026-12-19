"use client";

import { Eraser } from "lucide-react";
import { useState } from "react";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { cleanupBookUploadsAction } from "../actions";
import styles from "../site.module.css";

/** ปุ่มล้างงานอัปโหลดหนังสือที่ค้าง ยกเลิก หรือถูกแทนที่เกินเวลาเก็บรักษา (แสดงเฉพาะผู้มีสิทธิ์ content.manage) */
export function CleanupBooksButton() {
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  async function run() {
    setPending(true);
    setNotice(null);
    try {
      const result = await cleanupBookUploadsAction();
      setNotice(
        result.ok
          ? { tone: "success", text: `ล้างงานค้างแล้ว ${result.purged} งาน${result.skipped > 0 ? ` ข้าม ${result.skipped} งานที่ยังมีเนื้อหาอ้างถึงภาพ` : ""}` }
          : { tone: "error", text: result.message },
      );
    } catch {
      setNotice({ tone: "error", text: "เชื่อมต่อไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง" });
    } finally {
      setPending(false);
    }
  }

  return (
    <div className={styles.banner}>
      <div className={styles.utilityBar}>
        <div className={styles.utilityCopy}>
          <span className={styles.utilityTitle}>ดูแลพื้นที่จัดเก็บไฟล์ PDF</span>
          <span className={styles.utilityHint}>ล้างงานอัปโหลดที่ค้าง ยกเลิก หรือถูกแทนที่เกินเวลาเก็บรักษา</span>
        </div>
        <Button variant="secondary" icon={Eraser} pending={pending} onClick={() => void run()}>
          ล้างงานอัปโหลดค้าง
        </Button>
      </div>
      {notice ? <Banner tone={notice.tone}>{notice.text}</Banner> : null}
    </div>
  );
}
