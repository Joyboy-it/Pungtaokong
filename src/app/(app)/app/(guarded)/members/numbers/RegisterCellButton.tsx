"use client";

import { ArrowUpRight, CheckCircle2 } from "lucide-react";
import { useState } from "react";
import type { ReactNode } from "react";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { LinkButton } from "@/ui/LinkButton";
import { SaleForm } from "../SaleForm";
import { FormDialog } from "./FormDialog";
import styles from "./numbers.module.css";

type AccountOption = { id: string; name: string; type: "cash" | "bank" };

export function RegisterCellButton({
  code,
  accounts,
  children,
}: {
  code: string;
  accounts: AccountOption[];
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [doneId, setDoneId] = useState<string | null>(null);

  function openDialog() {
    setDoneId(null);
    setOpen(true);
  }

  function closeDialog() {
    if (pending) return;
    setOpen(false);
    setDoneId(null);
  }

  return (
    <>
      <button type="button" className={styles.cell} data-status="available" onClick={openDialog}>
        {children}
      </button>
      {open ? (
        <FormDialog
          open={open}
          title={`ลงทะเบียนและจำหน่ายรหัส ${code}`}
          pending={pending}
          onClose={closeDialog}
        >
          <div className={styles.popupBody}>
            {doneId ? (
              <div className={styles.popupDone}>
                <Banner tone="success">{`ส่งตรวจสอบรายการรหัสสมาชิก ${code} เรียบร้อยแล้ว`}</Banner>
                <div className={styles.popupDoneActions}>
                  <LinkButton href={`/app/members/${doneId}`} icon={ArrowUpRight}>
                    ดูรายละเอียดรายการ
                  </LinkButton>
                  <Button variant="secondary" icon={CheckCircle2} onClick={closeDialog}>
                    ปิดหน้าต่าง
                  </Button>
                </div>
              </div>
            ) : (
              <SaleForm
                presetCode={code}
                accounts={accounts}
                embedded
                onPendingChange={setPending}
                onSubmitted={(saleId) => setDoneId(saleId)}
              />
            )}
          </div>
        </FormDialog>
      ) : null}
    </>
  );
}
