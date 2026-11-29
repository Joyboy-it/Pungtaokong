"use client";

import { FilePlus2, List, X } from "lucide-react";
import { useId, useState } from "react";
import type { ReactNode } from "react";
import { Button } from "@/ui/Button";
import { LinkButton } from "@/ui/LinkButton";
import styles from "./treasury.module.css";

/** ปุ่มยอดยกมาบนแถบแท็บ กดแล้วเปิดรายการในหน้าต่างลอย */
export function OpeningPopup({ canCreate, children }: { canCreate: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const titleId = useId();

  return (
    <>
      <Button type="button" variant="secondary" icon={List} onClick={() => setOpen(true)}>
        ยอดยกมา
      </Button>
      {open ? (
        <div className={styles.backdrop} onClick={() => setOpen(false)}>
          <div role="dialog" aria-modal="true" aria-labelledby={titleId} className={`${styles.dialog} ${styles.openingDialog}`} onClick={(event) => event.stopPropagation()}>
            <div className={styles.dialogForm}>
              <div className={styles.popupHead}>
                <div>
                  <h2 id={titleId}>ยอดยกมา</h2>
                  <p className={styles.detail}>ยอดตั้งต้นของแต่ละบัญชี ต้องบันทึกบัญชีแล้วจึงรับจ่ายเงินได้</p>
                </div>
                <Button type="button" variant="secondary" icon={X} onClick={() => setOpen(false)}>
                  ปิด
                </Button>
              </div>
              {canCreate ? (
                <LinkButton href="/app/treasury/opening/new" icon={FilePlus2}>
                  บันทึกยอดยกมา
                </LinkButton>
              ) : null}
              <div className={styles.popupList}>{children}</div>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
