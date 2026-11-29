"use client";

import { FilterX, Search, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import type { Status } from "@/modules/approval";
import { Button } from "@/ui/Button";
import { LinkButton } from "@/ui/LinkButton";
import { TextField } from "@/ui/TextField";
import styles from "./expenses.module.css";

type Props = { status: Status | ""; from: string; to: string; clearHref: string };

/** ปุ่มค้นหาเปิดหน้าต่างเลือกช่วงวันที่ สถานะที่เลือกอยู่ส่งต่อไปในฟอร์ม */
export function FilterSheet({ status, from, to, clearHref }: Props) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const active = from !== "" || to !== "";

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    dialogRef.current?.querySelector<HTMLElement>("input, button")?.focus();
    return () => previous?.focus();
  }, [open]);

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") setOpen(false);
  }

  return (
    <>
      <Button variant="secondary" icon={Search} onClick={() => setOpen(true)}>
        {active ? "ค้นหา (เปิดอยู่)" : "ค้นหา"}
      </Button>
      {open ? (
        <div className={styles.dateBackdrop}>
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            className={styles.dateDialog}
            onKeyDown={onKeyDown}
          >
            <form method="get" action="/app/expenses" className={styles.dateForm}>
              <h2 id={titleId}>กรองตามวันที่</h2>
              {status ? <input type="hidden" name="status" value={status} /> : null}
              <div className={styles.datePair}>
                <TextField label="ตั้งแต่วันที่" type="date" name="from" defaultValue={from} />
                <TextField label="ถึงวันที่" type="date" name="to" defaultValue={to} />
              </div>
              <div className={styles.sheetActions}>
                <Button type="submit" icon={Search}>
                  ค้นหา
                </Button>
                <Button variant="secondary" icon={X} onClick={() => setOpen(false)}>
                  ปิด
                </Button>
                {active ? (
                  <LinkButton variant="secondary" icon={FilterX} href={clearHref}>
                    ล้างตัวกรอง
                  </LinkButton>
                ) : null}
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </>
  );
}
