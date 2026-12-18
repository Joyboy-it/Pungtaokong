"use client";

import { History, Info, Send, WalletCards } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { formatThb, toDb } from "@/lib/money";
import { bangkokDate } from "@/lib/time";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { ConfirmDialog } from "@/ui/ConfirmDialog";
import { DateField } from "@/ui/DateField";
import { MoneyField } from "@/ui/MoneyField";
import { parseMoneyInput } from "@/ui/money-input";
import { TextField } from "@/ui/TextField";
import { thaiDay } from "../../../../format";
import { actSaleAction, createOpeningSaleAction } from "../../../actions";
import type { BidderChoice } from "../../../actions";
import { ErrorSummary } from "../../../ErrorSummary";
import type { FieldProblem } from "../../../ErrorSummary";
import { DAY } from "../../../labels";
import { BidderSearch } from "../../BidderSearch";
import styles from "./opening-sale.module.css";

type Errors = { bidder?: string; amount?: string; asOf?: string };

type Props = { bidders: BidderChoice[]; initialBidder?: BidderChoice };

const FAILED = "เชื่อมต่อไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง";
const ADD_HREF = `/app/parties/new?return=${encodeURIComponent("/app/auction/sales/opening/new")}`;

/** ฟอร์มยอดขายยกมา (ลูกหนี้เดิมก่อนใช้ระบบ) ส่งตรวจแล้วต้องผ่านผู้ตรวจและผู้อนุมัติก่อนบันทึกบัญชี */
export function OpeningSaleForm({ bidders, initialBidder }: Props) {
  const router = useRouter();
  const [bidder, setBidder] = useState<BidderChoice | null>(initialBidder ?? null);
  const [amount, setAmount] = useState("");
  const [asOf, setAsOf] = useState("");
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  /** สร้างร่างแล้วแต่ส่งไม่สำเร็จ: ลองใหม่ต้องส่งต่อ ไม่สร้างซ้ำ */
  const createdId = useRef<string | null>(null);
  const busy = useRef(false);
  const summary = useRef<HTMLDivElement>(null);

  const parsed = parseMoneyInput(amount);
  const today = bangkokDate(new Date());

  const problems: FieldProblem[] = [
    ...(errors.bidder ? [{ id: "sale-bidder", message: errors.bidder }] : []),
    ...(errors.amount ? [{ id: "opening-amount", message: errors.amount }] : []),
    ...(errors.asOf ? [{ id: "opening-as-of", message: errors.asOf }] : []),
  ];

  function review(event: FormEvent) {
    event.preventDefault();
    setFailure(null);
    const next: Errors = {};
    if (!bidder) next.bidder = "กรุณาเลือกผู้ประมูล";
    if (amount.trim() === "") next.amount = "กรุณากรอกยอดค้างยกมา";
    else if (parsed === null) next.amount = "ยอดไม่ถูกต้อง กรอกเป็นตัวเลข เช่น 12,500.00";
    else if (parsed.lte(0)) next.amount = "ยอดต้องมากกว่า 0";
    if (!DAY.test(asOf)) next.asOf = "กรุณาเลือกวันที่ยกมา";
    else if (asOf > today) next.asOf = "วันที่ต้องไม่เป็นวันในอนาคต";
    setErrors(next);
    if (Object.keys(next).length > 0) {
      setTimeout(() => summary.current?.focus(), 0);
      return;
    }
    setConfirming(true);
  }

  async function submit() {
    if (busy.current || !bidder || !parsed) return;
    busy.current = true;
    setPending(true);
    setFailure(null);
    try {
      if (!createdId.current) {
        const created = await createOpeningSaleAction({
          bidderId: bidder.id,
          amount: toDb(parsed),
          asOf,
          ...(note.trim() ? { note: note.trim() } : {}),
        });
        if (!created.ok) {
          setConfirming(false);
          setFailure(created.message);
          return;
        }
        createdId.current = created.id;
      }
      const sent = await actSaleAction({ id: createdId.current, action: "submit" });
      if (!sent.ok) {
        setConfirming(false);
        setFailure(`${sent.message} (บันทึกร่างไว้แล้ว เปิดรายการนี้จากหน้าผู้ประมูลเพื่อดำเนินการต่อ)`);
        return;
      }
      router.push(`/app/auction/sales/${createdId.current}`);
    } catch {
      setConfirming(false);
      setFailure(FAILED);
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return (
    <>
      <form onSubmit={review} className={styles.layout} noValidate>
        <div className={styles.formCol}>
          <ErrorSummary problems={problems} summaryRef={summary} />
          {failure ? <Banner tone="error">{failure}</Banner> : null}

          <BidderSearch
            selected={bidder}
            initial={bidders}
            onSelect={(value) => {
              setBidder(value);
              setErrors((current) => ({ ...current, bidder: undefined }));
            }}
            error={errors.bidder}
            addHref={ADD_HREF}
          />

          <section className={styles.card} aria-labelledby="opening-detail-heading">
            <div className={styles.cardHead}>
              <span className={`${styles.cardIcon} ${styles.iconAmber}`} aria-hidden="true">
                <WalletCards size={17} strokeWidth={2.2} />
              </span>
              <h2 id="opening-detail-heading" className={styles.cardTitle}>
                รายละเอียดยอดค้างยกมา
              </h2>
            </div>

            <div className={styles.cardBody}>
              <MoneyField
                id="opening-amount"
                label="ยอดค้างยกมา (บาท)"
                value={amount}
                onChange={(value) => {
                  setAmount(value);
                  setErrors((current) => ({ ...current, amount: undefined }));
                }}
                error={errors.amount}
              />

              <DateField
                id="opening-as-of"
                label="ยกมา ณ วันที่"
                helper="วันที่ที่ยอดค้างนี้เป็นจริง ไม่เลือกวันในอนาคต"
                value={asOf}
                onChange={(value) => {
                  setAsOf(value);
                  setErrors((current) => ({ ...current, asOf: undefined }));
                }}
                error={errors.asOf}
              />

              <TextField
                label="หมายเหตุ"
                helper="เช่น อ้างอิงรอบประมูลเดิมหรือเลขที่เอกสารเก่า (ไม่บังคับ)"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                autoComplete="off"
              />
            </div>
          </section>
        </div>

        <aside className={styles.ticket} aria-label="สรุปยอดขายยกมา">
          <div className={styles.ticketHead}>
            <History size={18} strokeWidth={2.2} aria-hidden="true" />
            <h2 className={styles.ticketTitle}>สรุปยอดขายยกมา</h2>
          </div>

          <div className={styles.ticketBody}>
            <div className={styles.amountPreview}>
              <span className={styles.amountLabel}>ยอดค้างที่บันทึกยกมา</span>
              <strong className={styles.amountValue}>{`${parsed && parsed.gt(0) ? formatThb(parsed) : "0.00"} บาท`}</strong>
            </div>

            <dl className={styles.summaryList}>
              <div className={styles.summaryRow}>
                <dt>ผู้ประมูล</dt>
                <dd>{bidder ? `${bidder.name} (${bidder.code})` : <span className={styles.muted}>ยังไม่ได้เลือก</span>}</dd>
              </div>
              <div className={styles.summaryRow}>
                <dt>ยกมา ณ วันที่</dt>
                <dd>{DAY.test(asOf) ? thaiDay(asOf) : <span className={styles.muted}>ยังไม่ระบุ</span>}</dd>
              </div>
            </dl>

            <div className={styles.noticeBox}>
              <Info size={16} strokeWidth={2.2} className={styles.noticeIcon} aria-hidden="true" />
              <span>ใช้บันทึกยอดค้างของผู้ประมูลที่มีอยู่ก่อนเริ่มใช้ระบบ ยอดยกมาต้องผ่านผู้ตรวจและผู้อนุมัติ</span>
            </div>

            <div className={styles.submitWrap}>
              <Button type="submit" icon={Send} pending={pending}>
                ส่งตรวจสอบ
              </Button>
            </div>
          </div>
        </aside>
      </form>

      <ConfirmDialog
        open={confirming}
        title={`ส่งตรวจสอบยอดขายยกมาของ ${bidder?.name ?? ""} ยอด ${parsed ? formatThb(parsed) : ""} บาท`}
        confirmLabel="ยืนยันส่งตรวจสอบ"
        pending={pending}
        onCancel={() => setConfirming(false)}
        onConfirm={submit}
      >
        <p>เมื่อส่งแล้ว คุณแก้ไขรายการนี้ไม่ได้อีก ผู้ตรวจสอบและผู้อนุมัติจะดำเนินการต่อ</p>
      </ConfirmDialog>
    </>
  );
}
