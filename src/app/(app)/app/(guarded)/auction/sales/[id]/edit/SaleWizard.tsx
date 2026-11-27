"use client";

import Decimal from "decimal.js";
import { ArrowLeft, ArrowRight, Plus, Send, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { formatThb, sumMoney, toDb } from "@/lib/money";
import { formatThaiDate } from "@/lib/time";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { ConfirmDialog } from "@/ui/ConfirmDialog";
import { DateField } from "@/ui/DateField";
import { focusFirstInvalidSoon } from "@/ui/focus";
import { MoneyField } from "@/ui/MoneyField";
import { parseMoneyInput } from "@/ui/money-input";
import { SelectField } from "@/ui/SelectField";
import { StepProgress } from "@/ui/StepProgress";
import { TextField } from "@/ui/TextField";
import { actSaleAction, createSaleDraftAction, saveSaleAction } from "../../../actions";
import type { BidderChoice } from "../../../actions";
import { addDays } from "../../../dates";
import { DAY } from "../../../labels";
import styles from "../../../auction.module.css";
import { BidderPicker } from "./BidderPicker";

type EventOption = { id: string; name: string; heldOn: string };
type Draft = {
  id: string;
  event: EventOption;
  bidder: BidderChoice;
  items: { description: string; price: string }[];
  dueOn: string;
  note: string | null;
};
type Props = {
  events: EventOption[];
  bidders: BidderChoice[];
  initialEventId?: string;
  initialBidder?: BidderChoice;
  draft?: Draft;
};

const STEP_LABELS = ["เลือกรอบประมูลและผู้ประมูล", "ระบุรายการสินค้า", "วันครบกำหนดชำระ", "ตรวจสอบก่อนยืนยัน"];
const FAILED = "เชื่อมต่อไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง";
/** ค่าเริ่มต้นวันครบกำหนด = วันประมูล + 14 วัน (ตรงกับฝั่งเซิร์ฟเวอร์) */
const DEFAULT_DUE_DAYS = 14;

type Row = { description: string; price: string };
type Errors = {
  event?: string;
  bidder?: string;
  items?: string;
  rows?: Record<number, { description?: string; price?: string }>;
  dueOn?: string;
};

export function SaleWizard({ events, bidders, initialEventId, initialBidder, draft }: Props) {
  const router = useRouter();
  const [step, setStep] = useState(draft ? 2 : 1);
  const [id, setId] = useState<string | null>(draft?.id ?? null);
  const [eventId, setEventId] = useState(draft?.event.id ?? initialEventId ?? "");
  const [bidder, setBidder] = useState<BidderChoice | null>(draft?.bidder ?? initialBidder ?? null);
  const [rows, setRows] = useState<Row[]>(() =>
    draft && draft.items.length > 0
      ? draft.items.map((item) => ({ description: item.description, price: formatThb(new Decimal(item.price)) }))
      : [{ description: "", price: "" }],
  );
  const [dueOn, setDueOn] = useState(draft?.dueOn ?? "");
  const [note, setNote] = useState(draft?.note ?? "");
  const [errors, setErrors] = useState<Errors>({});
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, setPending] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const busy = useRef(false);
  const bodyRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    headingRef.current?.focus();
  }, [step]);

  const event = draft?.event ?? events.find((e) => e.id === eventId) ?? null;
  const locked = id !== null;
  const prices = rows.flatMap((row) => {
    const value = parseMoneyInput(row.price);
    return value && value.gt(0) ? [value] : [];
  });
  const total = sumMoney(prices);

  async function guarded(work: () => Promise<boolean>): Promise<boolean> {
    if (busy.current) return false;
    busy.current = true;
    setPending(true);
    setError(null);
    try {
      return await work();
    } catch {
      setError(FAILED);
      return false;
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  async function nextFromStep1() {
    const next: Errors = {};
    if (!locked) {
      if (!event) next.event = "กรุณาเลือกรอบประมูล";
      if (!bidder) next.bidder = "กรุณาเลือกผู้ประมูล";
    }
    setErrors(next);
    if (Object.keys(next).length > 0) {
      focusFirstInvalidSoon(bodyRef.current);
      return;
    }
    if (locked) {
      setStep(2);
      return;
    }
    const ok = await guarded(async () => {
      const created = await createSaleDraftAction({ eventId, bidderId: (bidder as BidderChoice).id });
      if (!created.ok) {
        setError(created.message);
        return false;
      }
      setId(created.id);
      return true;
    });
    if (ok) {
      setSaved(true);
      setStep(2);
    }
  }

  async function nextFromStep2() {
    const rowErrors: NonNullable<Errors["rows"]> = {};
    rows.forEach((row, index) => {
      const problems: { description?: string; price?: string } = {};
      if (row.description.trim() === "") problems.description = "กรุณากรอกชื่อรายการสินค้า";
      const value = parseMoneyInput(row.price);
      if (row.price.trim() === "") problems.price = "กรุณากรอกราคา";
      else if (value === null) problems.price = "ราคาไม่ถูกต้อง กรอกเป็นตัวเลข เช่น 12,500.00";
      else if (value.lte(0)) problems.price = "ราคาต้องมากกว่า 0";
      if (problems.description || problems.price) rowErrors[index] = problems;
    });
    const hasRowErrors = Object.keys(rowErrors).length > 0;
    setErrors({ rows: rowErrors });
    if (hasRowErrors) {
      focusFirstInvalidSoon(bodyRef.current);
      return;
    }
    const ok = await guarded(async () => {
      const result = await saveSaleAction({
        id: id as string,
        items: rows.map((row) => ({ description: row.description.trim(), price: toDb(parseMoneyInput(row.price) as Decimal) })),
      });
      if (!result.ok) {
        setError(result.message);
        return false;
      }
      return true;
    });
    if (ok) {
      if (!dueOn && event) setDueOn(addDays(event.heldOn, DEFAULT_DUE_DAYS));
      setSaved(true);
      setStep(3);
    }
  }

  async function nextFromStep3() {
    const next: Errors = {};
    if (!DAY.test(dueOn)) next.dueOn = "กรุณาเลือกวันครบกำหนดชำระ";
    else if (event && dueOn < event.heldOn) next.dueOn = "วันครบกำหนดต้องไม่ก่อนวันที่ประมูล";
    setErrors(next);
    if (Object.keys(next).length > 0) {
      focusFirstInvalidSoon(bodyRef.current);
      return;
    }
    const ok = await guarded(async () => {
      const result = await saveSaleAction({ id: id as string, dueOn, note: note.trim() });
      if (!result.ok) {
        setError(result.message);
        return false;
      }
      return true;
    });
    if (ok) {
      setSaved(true);
      setStep(4);
    }
  }

  async function submit() {
    const ok = await guarded(async () => {
      const result = await actSaleAction({ id: id as string, action: "submit" });
      if (!result.ok) {
        setConfirming(false);
        setError(result.message);
        return false;
      }
      return true;
    });
    if (ok) router.push(`/app/auction/sales/${id}`);
  }

  function setRow(index: number, patch: Partial<Row>) {
    setRows((current) => current.map((row, i) => (i === index ? { ...row, ...patch } : row)));
    setErrors((current) => ({ ...current, rows: { ...current.rows, [index]: {} } }));
  }

  const rowErrors = errors.rows ?? {};
  const addHref = `/app/auction/bidders/new?return=${encodeURIComponent(`/app/auction/sales/new${eventId ? `?event=${eventId}` : ""}`)}`;

  return (
    <div ref={bodyRef} className={styles.form}>
      <StepProgress current={step} total={4} labels={STEP_LABELS} />
      <h1 ref={headingRef} tabIndex={-1}>
        {STEP_LABELS[step - 1]}
      </h1>
      {saved ? (
        <p className={styles.draftSaved} role="status">
          บันทึกร่างแล้ว
        </p>
      ) : null}
      {error ? <Banner tone="error">{error}</Banner> : null}

      {step === 1 ? (
        <Card>
          {locked ? (
            <>
              <dl className={styles.summary}>
                <div className={styles.summaryRow}>
                  <dt>รอบประมูล</dt>
                  <dd>{event?.name}</dd>
                </div>
                <div className={styles.summaryRow}>
                  <dt>ผู้ประมูล</dt>
                  <dd>{bidder?.name}</dd>
                </div>
              </dl>
              <p className={styles.statusNote}>เปลี่ยนรอบประมูลหรือผู้ประมูลไม่ได้หลังบันทึกร่างแล้ว หากเลือกผิด ให้สร้างยอดขายใหม่</p>
            </>
          ) : (
            <>
              <SelectField
                id="sale-event"
                label="รอบประมูล"
                value={eventId}
                options={[{ value: "", label: "เลือกรอบประมูล" }, ...events.map((e) => ({ value: e.id, label: `${e.name} · ${formatThaiDate(new Date(`${e.heldOn}T12:00:00+07:00`))}` }))]}
                onChange={(e) => {
                  setEventId(e.target.value);
                  setErrors((current) => ({ ...current, event: undefined }));
                }}
                error={errors.event}
              />
              <BidderPicker
                selected={bidder}
                initial={bidders}
                onSelect={(value) => {
                  setBidder(value);
                  setErrors((current) => ({ ...current, bidder: undefined }));
                }}
                error={errors.bidder}
                addHref={addHref}
              />
            </>
          )}
          <Button icon={ArrowRight} pending={pending} onClick={nextFromStep1}>
            ถัดไป
          </Button>
        </Card>
      ) : null}

      {step === 2 ? (
        <div>
          <p>
            ผู้ประมูล {bidder?.name} · {event?.name}
          </p>
          {rows.map((row, index) => (
            <fieldset key={index} className={styles.lineBox}>
              <h3>{`รายการที่ ${index + 1}`}</h3>
              <TextField
                id={`item-${index}-description`}
                label="ชื่อรายการสินค้า"
                value={row.description}
                onChange={(e) => setRow(index, { description: e.target.value })}
                autoComplete="off"
                error={rowErrors[index]?.description}
              />
              <MoneyField
                id={`item-${index}-price`}
                label="ราคา (บาท)"
                value={row.price}
                onChange={(value) => setRow(index, { price: value })}
                error={rowErrors[index]?.price}
              />
              {rows.length > 1 ? (
                <Button variant="secondary" icon={Trash2} onClick={() => setRows((current) => current.filter((_, i) => i !== index))}>
                  ลบรายการ
                </Button>
              ) : null}
            </fieldset>
          ))}
          <Button variant="secondary" icon={Plus} onClick={() => setRows((current) => [...current, { description: "", price: "" }])}>
            เพิ่มรายการ
          </Button>
          <p className={styles.total}>รวม {formatThb(total)} บาท</p>
          <div className={styles.stickyBar}>
            <Button variant="secondary" icon={ArrowLeft} onClick={() => setStep(1)} disabled={pending}>
              ย้อนกลับ
            </Button>
            <Button icon={ArrowRight} pending={pending} onClick={nextFromStep2}>
              ถัดไป
            </Button>
          </div>
        </div>
      ) : null}

      {step === 3 ? (
        <Card>
          <DateField
            id="sale-due"
            label="วันครบกำหนดชำระ"
            helper={event ? `เริ่มต้นเป็นวันประมูล + ${DEFAULT_DUE_DAYS} วัน แก้ได้ แต่ไม่ก่อนวันที่ประมูล` : undefined}
            value={dueOn}
            onChange={(value) => {
              setDueOn(value);
              setErrors((current) => ({ ...current, dueOn: undefined }));
            }}
            error={errors.dueOn}
          />
          <TextField label="หมายเหตุ" helper="ไม่บังคับ" value={note} onChange={(e) => setNote(e.target.value)} autoComplete="off" />
          <div className={styles.stickyBar}>
            <Button variant="secondary" icon={ArrowLeft} onClick={() => setStep(2)} disabled={pending}>
              ย้อนกลับ
            </Button>
            <Button icon={ArrowRight} pending={pending} onClick={nextFromStep3}>
              ถัดไป
            </Button>
          </div>
        </Card>
      ) : null}

      {step === 4 ? (
        <Card>
          <dl className={styles.summary}>
            <div className={styles.summaryRow}>
              <dt>ผู้ประมูล</dt>
              <dd>{bidder?.name}</dd>
            </div>
            <div className={styles.summaryRow}>
              <dt>รอบประมูล</dt>
              <dd>{event?.name}</dd>
            </div>
            {rows.map((row, index) => (
              <div key={index} className={styles.summaryRow}>
                <dt>{row.description.trim()}</dt>
                <dd className={styles.amount}>{formatThb(parseMoneyInput(row.price) ?? new Decimal(0))} บาท</dd>
              </div>
            ))}
            <div className={styles.summaryRow}>
              <dt>วันครบกำหนดชำระ</dt>
              <dd>{DAY.test(dueOn) ? formatThaiDate(new Date(`${dueOn}T12:00:00+07:00`)) : ""}</dd>
            </div>
            <div className={styles.summaryRow}>
              <dt>ยอดรวม</dt>
              <dd className={styles.money}>{formatThb(total)} บาท</dd>
            </div>
          </dl>
          <div className={styles.stickyBar}>
            <Button variant="secondary" icon={ArrowLeft} onClick={() => setStep(3)} disabled={pending}>
              กลับไปแก้ไข
            </Button>
            <Button icon={Send} onClick={() => setConfirming(true)} disabled={pending}>
              ส่งตรวจสอบ
            </Button>
          </div>
        </Card>
      ) : null}

      <ConfirmDialog
        open={confirming}
        title={`ส่งตรวจสอบยอดขายของ ${bidder?.name ?? ""} รวม ${formatThb(total)} บาท`}
        confirmLabel="ยืนยันส่งตรวจสอบ"
        pending={pending}
        onCancel={() => setConfirming(false)}
        onConfirm={submit}
      >
        <p>เมื่อส่งแล้ว คุณแก้ไขยอดขายนี้ไม่ได้อีก ผู้ตรวจสอบจะเป็นผู้ตรวจต่อ</p>
      </ConfirmDialog>
    </div>
  );
}
