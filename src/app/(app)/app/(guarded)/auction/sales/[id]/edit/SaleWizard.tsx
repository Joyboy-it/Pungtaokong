"use client";

import Decimal from "decimal.js";
import { ArrowLeft, ArrowRight, Plus, Search, Send, Trash2 } from "lucide-react";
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
import { RadioCards } from "@/ui/RadioCards";
import { SelectField } from "@/ui/SelectField";
import { StepProgress } from "@/ui/StepProgress";
import { TextField } from "@/ui/TextField";
import { actSaleAction, createSaleDraftAction, saveSaleAction, searchProductsAction } from "../../../actions";
import type { BidderChoice, ProductChoice } from "../../../actions";
import { addDays } from "../../../dates";
import { DAY } from "../../../labels";
import styles from "../../../auction.module.css";
import { BidderPicker } from "./BidderPicker";

type EventOption = { id: string; name: string; heldOn: string };
type AccountChoice = { id: string; name: string };
type DraftItem = { productId: string | null; description: string; price: string; quantity: number; note: string | null };
type Draft = {
  id: string;
  event: EventOption;
  bidder: BidderChoice;
  items: DraftItem[];
  dueOn: string;
  note: string | null;
  settlement: "cash" | "installment";
  cashAccountId: string | null;
};
type Props = {
  events: EventOption[];
  bidders: BidderChoice[];
  products: ProductChoice[];
  cashAccounts: AccountChoice[];
  initialEventId?: string;
  initialBidder?: BidderChoice;
  draft?: Draft;
};

const STEP_LABELS = ["เลือกรอบประมูลและผู้ประมูล", "ระบุรายการสินค้า", "วันครบกำหนดชำระ", "ตรวจสอบก่อนยืนยัน"];
const FAILED = "เชื่อมต่อไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง";
/** ค่าเริ่มต้นวันครบกำหนด = วันประมูล + 14 วัน (ตรงกับฝั่งเซิร์ฟเวอร์) */
const DEFAULT_DUE_DAYS = 14;

type Row = { productId: string; name: string; price: string; quantity: string; note: string };
type Errors = {
  event?: string;
  bidder?: string;
  items?: string;
  rows?: Record<number, { product?: string; price?: string; quantity?: string }>;
  dueOn?: string;
  account?: string;
};

const blankRow = (): Row => ({ productId: "", name: "", price: "", quantity: "1", note: "" });

function rowAmount(row: Row): Decimal | null {
  const price = parseMoneyInput(row.price);
  const quantity = Number(row.quantity);
  if (!price || price.lte(0) || !Number.isInteger(quantity) || quantity < 1) return null;
  return price.mul(quantity);
}

export function SaleWizard({ events, bidders, products, cashAccounts, initialEventId, initialBidder, draft }: Props) {
  const router = useRouter();
  const [step, setStep] = useState(draft ? 2 : 1);
  const [id, setId] = useState<string | null>(draft?.id ?? null);
  const [eventId, setEventId] = useState(draft?.event.id ?? initialEventId ?? "");
  const [bidder, setBidder] = useState<BidderChoice | null>(draft?.bidder ?? initialBidder ?? null);
  const [catalog, setCatalog] = useState<ProductChoice[]>(products);
  const [query, setQuery] = useState("");
  const [rows, setRows] = useState<Row[]>(() =>
    draft && draft.items.length > 0
      ? draft.items.map((item) => ({
          productId: item.productId ?? "",
          name: item.description,
          price: formatThb(new Decimal(item.price)),
          quantity: String(item.quantity),
          note: item.note ?? "",
        }))
      : [blankRow()],
  );
  const [settlement, setSettlement] = useState<"cash" | "installment">(draft?.settlement ?? "installment");
  const [cashAccountId, setCashAccountId] = useState(draft?.cashAccountId ?? "");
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
  const total = sumMoney(rows.flatMap((row) => { const amount = rowAmount(row); return amount ? [amount] : []; }));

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
    const nextErrors: Errors = {};
    if (settlement === "cash" && cashAccountId === "") nextErrors.account = "กรุณาเลือกบัญชีเงินสด";
    rows.forEach((row, index) => {
      const problems: { product?: string; price?: string; quantity?: string } = {};
      if (row.productId === "") problems.product = "กรุณาเลือกสินค้า";
      const value = parseMoneyInput(row.price);
      if (row.price.trim() === "") problems.price = "กรุณากรอกราคา";
      else if (value === null) problems.price = "ราคาไม่ถูกต้อง กรอกเป็นตัวเลข เช่น 12,500.00";
      else if (value.lte(0)) problems.price = "ราคาต้องมากกว่า 0";
      if (!/^\d+$/.test(row.quantity.trim()) || Number(row.quantity) < 1) problems.quantity = "กรุณากรอกจำนวนอย่างน้อย 1";
      if (problems.product || problems.price || problems.quantity) rowErrors[index] = problems;
    });
    const hasRowErrors = Object.keys(rowErrors).length > 0;
    setErrors({ ...nextErrors, rows: rowErrors });
    if (hasRowErrors || nextErrors.account) {
      focusFirstInvalidSoon(bodyRef.current);
      return;
    }
    const ok = await guarded(async () => {
      const result = await saveSaleAction({
        id: id as string,
        settlement,
        ...(settlement === "cash" ? { cashAccountId } : {}),
        items: rows.map((row) => ({
          productId: row.productId,
          price: toDb(parseMoneyInput(row.price) as Decimal),
          quantity: Number(row.quantity),
          ...(row.note.trim() ? { note: row.note.trim() } : {}),
        })),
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

  async function searchCatalog() {
    const result = await searchProductsAction({ q: query });
    if (result.ok) setCatalog(result.rows);
  }

  function chooseProduct(index: number, productId: string) {
    const product = catalog.find((item) => item.id === productId) ?? products.find((item) => item.id === productId);
    setRow(index, {
      productId,
      name: product?.name ?? "",
      ...(product ? { price: formatThb(new Decimal(product.salePrice)) } : {}),
    });
  }

  function setRow(index: number, patch: Partial<Row>) {
    setRows((current) => current.map((row, i) => (i === index ? { ...row, ...patch } : row)));
    setErrors((current) => ({ ...current, rows: { ...current.rows, [index]: {} } }));
  }

  const rowErrors = errors.rows ?? {};
  const choices = [
    ...catalog,
    ...products.filter((product) => rows.some((row) => row.productId === product.id) && !catalog.some((item) => item.id === product.id)),
  ];
  const addHref = `/app/parties/new?return=${encodeURIComponent(`/app/auction/sales/new${eventId ? `?event=${eventId}` : ""}`)}`;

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
          <div className={styles.search}>
            <TextField label="ค้นหาสินค้า" helper="พิมพ์ชื่อ รหัส หรือสถานที่ แล้วกดค้นหา" value={query} onChange={(e) => setQuery(e.target.value)} autoComplete="off" />
            <Button type="button" variant="secondary" icon={Search} onClick={searchCatalog}>
              ค้นหา
            </Button>
          </div>
          <RadioCards
            name="settlement"
            legend="วิธีรับเงินตอนขาย"
            value={settlement}
            options={[
              { value: "installment", label: "ผ่อนชำระ", hint: "บันทึกยอดขายก่อน แล้วรับเงินทีหลัง" },
              { value: "cash", label: "เงินสดเต็มจำนวน", hint: "ผู้ตรวจบันทึกยอดขายและรับเงินสดพร้อมกัน" },
            ]}
            onChange={setSettlement}
          />
          {settlement === "cash" ? (
            <SelectField
              id="sale-cash-account"
              label="บัญชีเงินสด"
              value={cashAccountId}
              options={[{ value: "", label: "เลือกบัญชีเงินสด" }, ...cashAccounts.map((account) => ({ value: account.id, label: account.name }))]}
              onChange={(e) => {
                setCashAccountId(e.target.value);
                setErrors((current) => ({ ...current, account: undefined }));
              }}
              error={errors.account}
            />
          ) : null}
          {rows.map((row, index) => (
            <fieldset key={index} className={styles.lineBox}>
              <h3>{`รายการที่ ${index + 1}`}</h3>
              <SelectField
                id={`item-${index}-product`}
                label="สินค้า"
                value={row.productId}
                options={[{ value: "", label: "เลือกสินค้า" }, ...choices.map((product) => ({ value: product.id, label: `${product.name} (${product.code})` }))]}
                onChange={(e) => chooseProduct(index, e.target.value)}
                error={rowErrors[index]?.product}
              />
              {row.productId ? (
                <p className={styles.statusNote}>
                  {choices.find((product) => product.id === row.productId)?.location ?? "ไม่ระบุสถานที่"} · จำนวนในทะเบียน{" "}
                  {choices.find((product) => product.id === row.productId)?.stockQty ?? "—"} {choices.find((product) => product.id === row.productId)?.unit ?? ""}
                </p>
              ) : null}
              <TextField
                id={`item-${index}-quantity`}
                label="จำนวน"
                value={row.quantity}
                onChange={(e) => setRow(index, { quantity: e.target.value })}
                inputMode="numeric"
                autoComplete="off"
                error={rowErrors[index]?.quantity}
              />
              <MoneyField
                id={`item-${index}-price`}
                label="ราคา (บาท)"
                helper="แก้ราคาประมูลได้ ราคาเริ่มต้นมาจากทะเบียน"
                value={row.price}
                onChange={(value) => setRow(index, { price: value })}
                error={rowErrors[index]?.price}
              />
              <TextField id={`item-${index}-note`} label="หมายเหตุของรายการ" helper="ไม่บังคับ" value={row.note} onChange={(e) => setRow(index, { note: e.target.value })} autoComplete="off" />
              {rows.length > 1 ? (
                <Button variant="secondary" icon={Trash2} onClick={() => setRows((current) => current.filter((_, i) => i !== index))}>
                  ลบรายการ
                </Button>
              ) : null}
            </fieldset>
          ))}
          <Button variant="secondary" icon={Plus} onClick={() => setRows((current) => [...current, blankRow()])}>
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
            <div className={styles.summaryRow}>
              <dt>วิธีรับเงิน</dt>
              <dd>{settlement === "cash" ? "เงินสดเต็มจำนวน" : "ผ่อนชำระ"}</dd>
            </div>
            {rows.map((row, index) => (
              <div key={index} className={styles.summaryRow}>
                <dt>
                  {row.name.trim() || "สินค้า"} × {row.quantity}
                  {row.note.trim() ? ` (${row.note.trim()})` : ""}
                </dt>
                <dd className={styles.amount}>{formatThb(rowAmount(row) ?? new Decimal(0))} บาท</dd>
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
