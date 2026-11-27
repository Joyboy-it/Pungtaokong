"use client";

import { Check, FilterX, ListFilter, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import type { Status } from "@/modules/approval";
import { Button } from "@/ui/Button";
import { LinkButton } from "@/ui/LinkButton";
import { TextField } from "@/ui/TextField";
import { FILTER_STATUSES } from "./labels";
import styles from "./expenses.module.css";

type Props = { status: Status[]; from: string; to: string };

/**
 * ตัวกรองแบบเต็มจอ (ส่งเป็น GET ธรรมดา จึงใช้ได้แม้สคริปต์ยังโหลดไม่เสร็จ และผลกรองอยู่ใน URL)
 */
function FilterFields({ status, from, to }: Props) {
  return (
    <>
      <fieldset className={styles.group}>
        <legend>สถานะ</legend>
        {FILTER_STATUSES.map((item) => (
          <label key={item.value} className={styles.check}>
            <input type="checkbox" name="status" value={item.value} defaultChecked={status.includes(item.value)} />
            <span>{item.label}</span>
          </label>
        ))}
      </fieldset>
      <TextField label="ตั้งแต่วันที่" type="date" name="from" defaultValue={from} />
      <TextField label="ถึงวันที่" type="date" name="to" defaultValue={to} />
    </>
  );
}

/**
 * บนคอมตัวกรองอยู่แถบเครื่องมือ บนมือถือเปิดเป็นชีตเต็มจอ
 * ส่งเป็น GET ธรรมดา จึงใช้ได้แม้สคริปต์ยังโหลดไม่เสร็จ และผลกรองอยู่ใน URL
 */
export function FilterSheet({ status, from, to }: Props) {
  const [open, setOpen] = useState(false);
  const [wide, setWide] = useState(false);
  const titleId = useId();
  const sheetRef = useRef<HTMLDivElement>(null);
  const active = status.length > 0 || from !== "" || to !== "";

  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const query = window.matchMedia("(min-width: 1024px)");
    const apply = () => setWide(query.matches);
    apply();
    query.addEventListener("change", apply);
    return () => query.removeEventListener("change", apply);
  }, []);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    sheetRef.current?.querySelector<HTMLElement>("input, button")?.focus();
    return () => previous?.focus();
  }, [open]);

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") setOpen(false);
  }

  if (wide) {
    return (
      <form method="get" action="/app/expenses" className={styles.inlineFilter} aria-label="กรองรายการ">
        <FilterFields status={status} from={from} to={to} />
        <div className={styles.sheetActions}>
          <Button type="submit" icon={Check}>
            ใช้ตัวกรอง
          </Button>
          {active ? (
            <LinkButton variant="secondary" icon={FilterX} href="/app/expenses">
              ล้างตัวกรอง
            </LinkButton>
          ) : null}
        </div>
      </form>
    );
  }

  return (
    <>
      <Button variant="secondary" icon={ListFilter} onClick={() => setOpen(true)}>
        {active ? "กรองรายการ (เปิดอยู่)" : "กรองรายการ"}
      </Button>
      {open ? (
        <div ref={sheetRef} role="dialog" aria-modal="true" aria-labelledby={titleId} className={styles.sheet} onKeyDown={onKeyDown}>
          <h2 id={titleId}>กรองรายการ</h2>
          <form method="get" action="/app/expenses">
            <FilterFields status={status} from={from} to={to} />
            <div className={styles.sheetActions}>
              <Button type="submit" icon={Check}>
                ใช้ตัวกรอง
              </Button>
              <Button variant="secondary" icon={X} onClick={() => setOpen(false)}>
                ปิดโดยไม่กรอง
              </Button>
              {active ? (
                <LinkButton variant="secondary" icon={FilterX} href="/app/expenses">
                  ล้างตัวกรอง
                </LinkButton>
              ) : null}
            </div>
          </form>
        </div>
      ) : null}
    </>
  );
}
