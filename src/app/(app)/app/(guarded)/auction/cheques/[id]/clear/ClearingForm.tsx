"use client";

import { Send } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { bangkokDate } from "@/lib/time";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { ConfirmDialog } from "@/ui/ConfirmDialog";
import { DateField } from "@/ui/DateField";
import { RadioCards } from "@/ui/RadioCards";
import { actClearingAction, createClearingAction } from "../../../actions";
import { ErrorSummary } from "../../../ErrorSummary";
import type { FieldProblem } from "../../../ErrorSummary";
import { money } from "../../../../format";
import styles from "../../../auction.module.css";

type Props = {
  cheque: { id: string; chequeNo: string; bank: string; amount: string; bidderName: string };
  accounts: { id: string; name: string }[];
};

type Errors = { account?: string; clearedOn?: string };

const FAILED = "เชื่อมต่อไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง";

/** บันทึกว่าเช็คเรียกเก็บได้แล้ว: เลือกบัญชีธนาคารที่เงินเข้าและวันที่เงินเข้า */
export function ClearingForm({ cheque, accounts }: Props) {
  const router = useRouter();
  const [accountId, setAccountId] = useState<string | null>(null);
  const [clearedOn, setClearedOn] = useState(() => bangkokDate(new Date()));
  const [errors, setErrors] = useState<Errors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  /** ร่างที่สร้างแล้วคงไว้ข้ามการลองใหม่ ไม่สร้างซ้ำ */
  const clearingId = useRef<string | null>(null);
  const summary = useRef<HTMLDivElement>(null);

  const account = accounts.find((a) => a.id === accountId) ?? null;
  const amountText = money(cheque.amount);
  const problems: FieldProblem[] = [
    ...(errors.account ? [{ id: "clearing-account", message: errors.account }] : []),
    ...(errors.clearedOn ? [{ id: "clearing-date", message: errors.clearedOn }] : []),
  ];

  function review(event: FormEvent) {
    event.preventDefault();
    setFailure(null);
    const next: Errors = {};
    if (accountId === null) next.account = "กรุณาเลือกบัญชีธนาคารที่เงินเข้า";
    if (clearedOn === "") next.clearedOn = "กรุณาเลือกวันที่เงินเข้า";
    else if (clearedOn > bangkokDate(new Date())) next.clearedOn = "วันที่เงินเข้าต้องไม่เป็นวันในอนาคต";
    setErrors(next);
    if (Object.keys(next).length > 0) {
      setTimeout(() => summary.current?.focus(), 0);
      return;
    }
    setConfirming(true);
  }

  async function send() {
    if (busy.current || accountId === null) return;
    busy.current = true;
    setPending(true);
    setFailure(null);
    try {
      if (clearingId.current === null) {
        const created = await createClearingAction({ chequeId: cheque.id, financialAccountId: accountId, clearedOn });
        if (!created.ok) return setFailure(created.message);
        clearingId.current = created.id;
      }
      const sent = await actClearingAction({ id: clearingId.current, action: "submit" });
      if (!sent.ok) return setFailure(sent.message);
      router.push(`/app/auction/clearings/${clearingId.current}`);
    } catch {
      setFailure(FAILED);
    } finally {
      busy.current = false;
      setPending(false);
      setConfirming(false);
    }
  }

  return (
    <Card>
      <h1>บันทึกว่าเช็คเรียกเก็บแล้ว</h1>
      <p>
        เช็คเลขที่ {cheque.chequeNo} · {cheque.bank} · {cheque.bidderName} · {amountText} บาท
      </p>
      <form onSubmit={review} className={styles.form} noValidate>
        <ErrorSummary problems={problems} summaryRef={summary} />
        {failure ? <Banner tone="error">{failure}</Banner> : null}
        {accounts.length === 0 ? (
          <Banner tone="warning">ยังไม่มีบัญชีธนาคารที่เปิดใช้ กรุณาแจ้งผู้ดูแลการเงินให้เพิ่มบัญชีก่อน</Banner>
        ) : (
          <RadioCards
            id="clearing-account"
            name="clearing-account"
            legend="เงินเข้าบัญชีธนาคารไหน"
            value={accountId}
            options={accounts.map((a) => ({ value: a.id, label: a.name }))}
            onChange={(value) => {
              setAccountId(value);
              setErrors((current) => ({ ...current, account: undefined }));
            }}
            error={errors.account}
          />
        )}
        <DateField
          id="clearing-date"
          label="วันที่เงินเข้าบัญชี"
          value={clearedOn}
          onChange={(value) => {
            setClearedOn(value);
            setErrors((current) => ({ ...current, clearedOn: undefined }));
          }}
          error={errors.clearedOn}
        />
        <Button type="submit" icon={Send} pending={pending}>
          ส่งตรวจสอบ
        </Button>
        <p className={styles.statusNote}>เมื่อผู้ตรวจสอบยืนยัน ระบบจะย้ายเงินจากบัญชีพักเช็คเข้าบัญชีธนาคารให้ทันที</p>
      </form>
      <ConfirmDialog
        open={confirming}
        title={`ส่งตรวจสอบการเรียกเก็บเช็คเลขที่ ${cheque.chequeNo} ยอด ${amountText} บาท เข้า ${account?.name ?? ""}`}
        confirmLabel="ยืนยันส่งตรวจสอบ"
        pending={pending}
        onCancel={() => setConfirming(false)}
        onConfirm={send}
      >
        <p>เมื่อส่งแล้วแก้ไขไม่ได้ ถ้าเช็คเด้งหลังบันทึกแล้ว ต้องขอยกเลิกการเรียกเก็บ</p>
      </ConfirmDialog>
    </Card>
  );
}
