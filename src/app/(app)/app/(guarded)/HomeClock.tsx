"use client";

import { useEffect, useState } from "react";
import { formatDate, translate, type Language } from "@/i18n";
import styles from "./HomeClock.module.css";

const timeFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Bangkok",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** นาฬิกาเวลาไทยบนหน้าแรก เริ่มจากเวลาที่เซิร์ฟเวอร์ส่งมาเพื่อไม่ให้ข้อความไม่ตรงตอนโหลด แล้วอัปเดตทุก 30 วินาที */
export function HomeClock({ nowIso, language }: { nowIso: string; language: Language }) {
  const [now, setNow] = useState(() => new Date(nowIso));

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(id);
  }, []);

  return (
    <div className={styles.clock}>
      <time className={styles.time} dateTime={now.toISOString()}>
        {timeFormat.format(now)}
      </time>
      <p className={styles.date}>{formatDate(language, now)}</p>
      <p className={styles.zone}>{translate(language, "home.clockZone")}</p>
    </div>
  );
}
