"use client";

import { ArrowLeft, Undo2 } from "lucide-react";
import { useRef, useState } from "react";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { ConfirmDialog } from "@/ui/ConfirmDialog";
import { LinkButton } from "@/ui/LinkButton";
import { TextField } from "@/ui/TextField";
import { requestExpenseReversalAction } from "../../actions";
import styles from "../../expenses.module.css";

type Props = { expenseId: string; payee: string; /** ยอดรวมที่จัดรูปแล้ว */ total: string };

export function ReverseForm({ expenseId, payee, total }: Props) {
  const [reason, setReason] = useState("");
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);
  const busy = useRef(false);

  function ask() {
    if (reason.trim() === "") return setFieldError("กรุณาบอกเหตุผลที่ขอยกเลิกรายการ");
    setFieldError(undefined);
    setConfirming(true);
  }

  async function send() {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setError(null);
    try {
      const result = await requestExpenseReversalAction({ id: expenseId, reason: reason.trim() });
      if (result.ok) setDone(true);
      else setError(result.message);
    } catch {
      setError("เชื่อมต่อไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง");
    } finally {
      busy.current = false;
      setPending(false);
      setConfirming(false);
    }
  }

  if (done) {
    return (
      <div className={styles.wizard}>
        <h1>ส่งคำขอยกเลิกรายการแล้ว</h1>
        <Banner tone="success">{`ส่งคำขอยกเลิกรายจ่ายให้ ${payee} รวม ${total} บาท ให้ผู้ตรวจสอบแล้ว เงินจะกลับเข้าบัญชีเมื่อคำขอได้รับอนุมัติและบันทึกบัญชีแล้ว`}</Banner>
        <LinkButton href={`/app/expenses/${expenseId}`} icon={ArrowLeft}>
          กลับไปดูรายการ
        </LinkButton>
      </div>
    );
  }

  return (
    <div className={styles.wizard}>
      <h1>ยกเลิกรายการจ่ายเงิน</h1>
      <p>{`รายจ่ายให้ ${payee} รวม ${total} บาท รายการที่จ่ายแล้วลบไม่ได้ ระบบจะสร้างรายการกลับรายการหลังผู้ตรวจสอบและผู้อนุมัติเห็นชอบ`}</p>
      {error ? <Banner tone="error">{error}</Banner> : null}
      <Card>
        <TextField
          label="เหตุผลที่ขอยกเลิกรายการ"
          helper="เช่น จ่ายผิดคน หรือบันทึกยอดผิด"
          value={reason}
          onChange={(e) => {
            setReason(e.target.value);
            setFieldError(undefined);
          }}
          autoComplete="off"
          error={fieldError}
        />
        <div className={styles.stickyBar}>
          <LinkButton href={`/app/expenses/${expenseId}`} icon={ArrowLeft} variant="secondary">
            ไม่ยกเลิก กลับไปดูรายการ
          </LinkButton>
          <Button icon={Undo2} variant="destructive" pending={pending} onClick={ask}>
            ขอยกเลิกรายการ
          </Button>
        </div>
      </Card>
      <ConfirmDialog
        open={confirming}
        title={`ขอยกเลิกรายจ่ายให้ ${payee} รวม ${total} บาท`}
        confirmLabel="ยืนยันขอยกเลิกรายการ"
        pending={pending}
        onCancel={() => setConfirming(false)}
        onConfirm={send}
      >
        <p>{`เหตุผล: ${reason.trim()}`}</p>
      </ConfirmDialog>
    </div>
  );
}
