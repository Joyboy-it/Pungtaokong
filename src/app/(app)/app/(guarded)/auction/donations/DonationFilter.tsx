"use client";

import { FilterX, Search, X } from "lucide-react";
import { useId, useRef } from "react";
import type { KeyboardEvent } from "react";
import { Button } from "@/ui/Button";
import { LinkButton } from "@/ui/LinkButton";
import { SelectField } from "@/ui/SelectField";
import { TextField } from "@/ui/TextField";
import styles from "./donation-filter.module.css";

type Option = { id: string; name: string };

type Props = {
  status: string;
  from: string;
  to: string;
  donor: string;
  method: string;
  donors: Option[];
  clearHref: string;
};

const METHODS = [
  { value: "", label: "ทั้งหมด" },
  { value: "cash", label: "เงินสด" },
  { value: "transfer", label: "โอนเงิน" },
];

/** ปุ่มค้นหาเปิดหน้าต่างเลือกช่วงวันที่ ผู้บริจาค และวิธีรับเงิน ส่งเป็น GET */
export function DonationFilter({ status, from, to, donor, method, donors, clearHref }: Props) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const active = Boolean(from || to || donor || method);

  function open() {
    const dialog = dialogRef.current;
    if (!dialog || dialog.open) return;
    dialog.showModal();
    dialog.querySelector<HTMLElement>("input, select")?.focus();
  }

  function close() {
    dialogRef.current?.close();
  }

  function onKeyDown(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      close();
    }
  }

  return (
    <>
      <Button variant="secondary" icon={Search} onClick={open}>
        ค้นหา
      </Button>
      <dialog ref={dialogRef} className={styles.dialog} aria-labelledby={titleId} onKeyDown={onKeyDown} onClick={(event) => {
        if (event.target === dialogRef.current) close();
      }}>
        <form method="get" action="/app/auction/donations" className={styles.form}>
          <h2 id={titleId}>ค้นหารายการบริจาค</h2>
          {status ? <input type="hidden" name="status" value={status} /> : null}
          <div className={styles.dates}>
            <TextField label="วันที่เริ่ม" type="date" name="from" defaultValue={from} />
            <TextField label="ถึงวันที่" type="date" name="to" defaultValue={to} />
          </div>
          <SelectField label="ผู้บริจาค" name="donor" defaultValue={donor} options={[{ value: "", label: "ทั้งหมด" }, ...donors.map((item) => ({ value: item.id, label: item.name }))]} />
          <SelectField label="วิธีรับเงิน" name="method" defaultValue={method} options={METHODS} />
          <div className={styles.actions}>
            <Button type="submit" icon={Search}>
              ค้นหา
            </Button>
            <Button variant="secondary" icon={X} onClick={close}>
              ปิด
            </Button>
            {active ? (
              <LinkButton variant="secondary" icon={FilterX} href={clearHref}>
                ล้างตัวกรอง
              </LinkButton>
            ) : null}
          </div>
        </form>
      </dialog>
    </>
  );
}
