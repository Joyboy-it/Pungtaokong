"use client";

import { Search } from "lucide-react";
import { Button } from "@/ui/Button";
import { TextField } from "@/ui/TextField";
import styles from "./auction.module.css";

/** ค้นหาบุคคลภายนอกด้วยชื่อ รหัส หรือเบอร์โทร เป็นฟอร์ม GET จึงใช้ได้แม้สคริปต์ยังโหลดไม่เสร็จ */
export function BidderSearch({ q }: { q: string }) {
  return (
    <form method="get" action="/app/parties" role="search" className={styles.search}>
      <TextField name="q" label="ค้นหาบุคคลภายนอก" helper="พิมพ์ชื่อ รหัส หรือเบอร์โทร" defaultValue={q} autoComplete="off" />
      <Button type="submit" icon={Search}>
        ค้นหา
      </Button>
    </form>
  );
}
