"use client";

import Decimal from "decimal.js";
import { LayoutGrid, Receipt, Save, Send, Trash2, UserRound } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { MouseEvent } from "react";
import { formatThb } from "@/lib/money";
import { bangkokDate } from "@/lib/time";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { ConfirmDialog } from "@/ui/ConfirmDialog";
import { DateField } from "@/ui/DateField";
import { MoneyField } from "@/ui/MoneyField";
import { NoticeDialog } from "@/ui/NoticeDialog";
import { RadioCards } from "@/ui/RadioCards";
import { SelectField } from "@/ui/SelectField";
import { TextField } from "@/ui/TextField";
import { thaiDay } from "../../format";
import { PageHead } from "../../PageHead";
import { PanelHead } from "../../expenses/[id]/edit/PanelHead";
import { actSaleAction, createSaleDraftAction, saveSaleAction } from "../actions";
import type { BidderChoice, ProductChoice } from "../actions";
import { addDays } from "../dates";
import { DAY } from "../labels";
import { BidderPicker } from "./[id]/edit/BidderPicker";
import { ProductBoard } from "./ProductBoard";
import { DEFAULT_DUE_DAYS, autosavePatch, billTotal, blankForm, canCreate, fullPatch, rowAmount, validateSale } from "./sale-draft";
import type { Problems, Row, SaleForm, SalePatch } from "./sale-draft";
import styles from "./sale-counter.module.css";

type AccountChoice = { id: string; name: string };
type DraftItem = { productId: string | null; description: string; location: string | null; price: string; quantity: number; note: string | null };
type Draft = {
  id: string;
  heldOn: string;
  bidder: BidderChoice;
  items: DraftItem[];
  dueOn: string;
  note: string | null;
  settlement: "cash" | "installment";
  cashAccountId: string | null;
};
type Props = {
  bidders: BidderChoice[];
  products: ProductChoice[];
  cashAccounts: AccountChoice[];
  initialBidder?: BidderChoice;
  draft?: Draft;
  backHref: string;
};

const FAILED = "เชื่อมต่อไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง";

let rowCounter = 0;
const nextKey = () => `row-${++rowCounter}`;

const errorKey: Record<keyof SaleForm, (keyof Problems)[]> = {
  heldOn: ["heldOn", "dueOn"],
  bidderId: ["bidder"],
  rows: ["items", "rows"],
  settlement: ["account"],
  cashAccountId: ["account"],
  dueOn: ["dueOn"],
  note: [],
};

function errorItems(errors: Problems): { id: string; message: string }[] {
  const items: { id: string; message: string }[] = [];
  if (errors.heldOn) items.push({ id: "sale-date", message: errors.heldOn });
  if (errors.bidder) items.push({ id: "sale-bidder", message: errors.bidder });
  if (errors.items) items.push({ id: "section-lines", message: errors.items });
  for (const [key, problem] of Object.entries(errors.rows ?? {})) {
    if (problem.product) items.push({ id: `line-name-${key}`, message: problem.product });
    if (problem.quantity) items.push({ id: `line-qty-${key}`, message: problem.quantity });
    if (problem.price) items.push({ id: `line-price-${key}`, message: problem.price });
  }
  if (errors.account) items.push({ id: "sale-cash-account", message: errors.account });
  if (errors.dueOn) items.push({ id: "sale-due", message: errors.dueOn });
  return items;
}

export function SaleCounter({ bidders, products, cashAccounts, initialBidder, draft, backHref }: Props) {
  const router = useRouter();
  const today = bangkokDate(new Date());
  const [id, setId] = useState<string | null>(draft?.id ?? null);
  const [bidder, setBidder] = useState<BidderChoice | null>(draft?.bidder ?? initialBidder ?? null);
  const [form, setForm] = useState<SaleForm>(() => {
    if (draft) {
      return {
        heldOn: draft.heldOn,
        bidderId: draft.bidder.id,
        rows: draft.items.map((item, index) => ({
          key: `draft-${index}`,
          productId: item.productId ?? "",
          name: item.description,
          location: item.location,
          price: formatThb(new Decimal(item.price)),
          quantity: String(item.quantity),
          note: item.note ?? "",
        })),
        settlement: draft.settlement,
        cashAccountId: draft.cashAccountId ?? "",
        dueOn: draft.dueOn,
        note: draft.note ?? "",
      };
    }
    return { ...blankForm(today), bidderId: initialBidder?.id ?? "" };
  });
  const [errors, setErrors] = useState<Problems>({});
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [touched, setTouched] = useState(false);
  const [pending, setPending] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [problemsOpen, setProblemsOpen] = useState(false);
  const busy = useRef(false);
  const dirty = useRef(false);
  const idRef = useRef<string | null>(draft?.id ?? null);
  const dueEdited = useRef(Boolean(draft));
  const pendingFocus = useRef<string | null>(null);

  const locked = id !== null;

  useEffect(() => {
    const key = pendingFocus.current;
    if (!key) return;
    pendingFocus.current = null;
    document.getElementById(`line-price-${key}`)?.focus();
  }, [form.rows]);

  useEffect(() => {
    if (!dirty.current) return;
    const timer = setTimeout(() => {
      if (!idRef.current && !canCreate(form, today)) return;
      const patch = autosavePatch(form);
      if (patch) void guarded(() => persist(patch));
    }, 800);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form]);

  function update(patch: Partial<SaleForm>) {
    dirty.current = true;
    setTouched(true);
    setSaved(false);
    setForm((current) => ({ ...current, ...patch }));
    setErrors((current) => {
      const next: Problems = { ...current };
      for (const key of Object.keys(patch) as (keyof SaleForm)[]) for (const field of errorKey[key]) delete next[field];
      return next;
    });
  }

  function invalid(next: Problems) {
    setErrors(next);
    setProblemsOpen(true);
  }

  /** ปิดกล่องแจ้งเตือนแล้วพาไปที่ช่องที่ต้องแก้ (ปิดก่อนจึงโฟกัสช่องได้หลังกล่องคืนโฟกัสเดิม) */
  function goToField(clicked: MouseEvent<HTMLAnchorElement>, fieldId: string) {
    clicked.preventDefault();
    setProblemsOpen(false);
    setTimeout(() => {
      const target = document.getElementById(fieldId);
      target?.scrollIntoView?.({ block: "center" });
      target?.focus();
    }, 0);
  }

  /** ทำงานที่คุยกับเซิร์ฟเวอร์ครั้งละหนึ่งงาน ผิดพลาดแสดงเป็นข้อความถาวร */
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

  async function persist(patch: SalePatch): Promise<boolean> {
    let saleId = idRef.current;
    if (!saleId) {
      const created = await createSaleDraftAction({ bidderId: form.bidderId, heldOn: form.heldOn });
      if (!created.ok) {
        setError(created.message);
        return false;
      }
      saleId = created.id;
      idRef.current = saleId;
      setId(saleId);
    }
    const result = await saveSaleAction({ id: saleId, ...patch });
    if (!result.ok) {
      setError(result.message);
      return false;
    }
    setSaved(true);
    return true;
  }

  function addProduct(productId: string) {
    const product = products.find((item) => item.id === productId);
    if (!product) return;
    const price = new Decimal(product.salePrice);
    const row: Row = {
      key: nextKey(),
      productId,
      name: product.name,
      location: product.location,
      price: price.gt(0) ? formatThb(price) : "",
      quantity: "1",
      note: "",
    };
    pendingFocus.current = row.key;
    update({ rows: [...form.rows, row] });
  }

  function changeRow(key: string, patch: Partial<Row>) {
    update({ rows: form.rows.map((row) => (row.key === key ? { ...row, ...patch } : row)) });
  }

  function changeDate(heldOn: string) {
    update({ heldOn, ...(DAY.test(heldOn) && !dueEdited.current ? { dueOn: addDays(heldOn, DEFAULT_DUE_DAYS) } : {}) });
  }

  async function saveDraft() {
    const all = validateSale(form, { today, locked });
    if (!locked && (all.heldOn || all.bidder)) return invalid({ heldOn: all.heldOn, bidder: all.bidder });
    const patch = autosavePatch(form);
    if (!patch) return invalid({ items: all.items, rows: all.rows });
    await guarded(() => persist(patch));
  }

  async function requestSubmit() {
    const next = validateSale(form, { today, locked });
    if (Object.keys(next).length > 0) return invalid(next);
    const ok = await guarded(() => persist(fullPatch(form)));
    if (ok) setConfirming(true);
  }

  async function submit() {
    const saleId = idRef.current as string;
    const ok = await guarded(async () => {
      const result = await actSaleAction({ id: saleId, action: "submit" });
      if (!result.ok) {
        setError(result.message);
        return false;
      }
      return true;
    });
    setConfirming(false);
    if (ok) router.push(`/app/auction/sales/${saleId}`);
  }

  const totalValue = billTotal(form.rows);
  const total = formatThb(totalValue);
  const counts: Record<string, number> = {};
  for (const row of form.rows) counts[row.productId] = (counts[row.productId] ?? 0) + 1;
  const problems = errorItems(errors);
  const statusText = pending ? "กำลังบันทึก" : saved ? "บันทึกร่างแล้ว" : touched ? "มีการแก้ไขที่ยังไม่บันทึก" : null;
  const addHref = `/app/parties/new?return=${encodeURIComponent("/app/auction/sales/new")}`;
  const rowErrors = errors.rows ?? {};

  return (
    <div className={styles.counter}>
      <div className={styles.top}>
        <PageHead
          backHref={backHref}
          title="ขายประมูล"
          action={
            statusText ? (
              <p className={saved && !pending ? styles.savedNote : styles.statusNote} role="status">
                {statusText}
              </p>
            ) : undefined
          }
        />
        {error ? <Banner tone="error">{error}</Banner> : null}
      </div>

      <div className={styles.work}>
        <section className={`${styles.panel} ${styles.pickPanel}`} aria-labelledby="panel-pick">
          <PanelHead id="panel-pick" icon={LayoutGrid} tone="green" title="เลือกสินค้า" hint="กดสินค้าเพื่อเพิ่มลงบิล กดซ้ำเพื่อเพิ่มอีกบรรทัด" />
          <ProductBoard products={products} counts={counts} onAdd={addProduct} />
        </section>
      </div>

      <div className={styles.side}>
        <section id="section-party" className={`${styles.panel} ${styles.partyPanel}`} aria-labelledby="panel-party">
          <PanelHead id="panel-party" icon={UserRound} tone="violet" title="วันที่ประมูลและผู้ชนะ" />
          {locked ? (
            <>
              <dl className={styles.summary}>
                <div className={styles.summaryRow}>
                  <dt>วันที่ประมูล</dt>
                  <dd>{thaiDay(form.heldOn)}</dd>
                </div>
                <div className={styles.summaryRow}>
                  <dt>ผู้ประมูล</dt>
                  <dd>{bidder?.name}</dd>
                </div>
              </dl>
              <p className={styles.statusNote}>เปลี่ยนวันที่ประมูลหรือผู้ประมูลไม่ได้หลังบันทึกร่างแล้ว หากเลือกผิด ให้สร้างยอดขายใหม่</p>
            </>
          ) : (
            <>
              <DateField
                id="sale-date"
                label="วันที่ประมูล"
                helper="ใช้เป็นวันที่รับรู้ยอดขาย เลือกวันในอนาคตไม่ได้"
                shortcuts={false}
                value={form.heldOn}
                onChange={changeDate}
                error={errors.heldOn}
              />
              <BidderPicker
                selected={bidder}
                initial={bidders}
                onSelect={(value) => {
                  setBidder(value);
                  update({ bidderId: value.id });
                }}
                error={errors.bidder}
                addHref={addHref}
              />
            </>
          )}
        </section>

        <aside className={styles.ticket} aria-label="ใบรายการ">
          <div className={styles.ticketBody}>
            <section id="section-lines" aria-labelledby="panel-bill">
              <PanelHead id="panel-bill" icon={Receipt} tone="blue" title="บิลยอดขาย" aside={`${form.rows.length} รายการ`} />
              {errors.items ? <p className={styles.fieldError}>{errors.items}</p> : null}
              {form.rows.length === 0 ? <p className={styles.empty}>ยังไม่มีรายการ กดสินค้าเพื่อเพิ่มลงบิล</p> : null}
              <div className={styles.lineList}>
                {form.rows.length > 0 ? (
                  <div className={styles.lineHead} aria-hidden="true">
                    <span>สินค้า</span>
                    <span>หมายเหตุ</span>
                    <span>จำนวน</span>
                    <span>ราคา</span>
                    <span>ยอดรวม</span>
                    <span />
                  </div>
                ) : null}
                {form.rows.map((row, index) => {
                  const problem = rowErrors[row.key];
                  const amount = rowAmount(row);
                  return (
                    <section key={row.key} className={styles.lineBox} aria-label={`รายการที่ ${index + 1}`}>
                      <h3 id={`line-name-${row.key}`} className={styles.lineName} tabIndex={-1}>
                        {row.name}
                        <span className={styles.lineWhere}>{row.location ?? "ไม่ระบุสถานที่"}</span>
                      </h3>
                      <div className={styles.lineNote}>
                        <TextField label="หมายเหตุ (ไม่บังคับ)" value={row.note} onChange={(e) => changeRow(row.key, { note: e.target.value })} autoComplete="off" />
                      </div>
                      <div className={styles.lineQty}>
                        <TextField
                          id={`line-qty-${row.key}`}
                          label="จำนวน"
                          value={row.quantity}
                          inputMode="numeric"
                          onChange={(e) => changeRow(row.key, { quantity: e.target.value })}
                          autoComplete="off"
                          error={problem?.quantity}
                        />
                      </div>
                      <div className={styles.linePrice}>
                        <MoneyField id={`line-price-${row.key}`} label="ราคา (บาท)" value={row.price} onChange={(value) => changeRow(row.key, { price: value })} error={problem?.price} />
                      </div>
                      <p className={styles.lineTotal}>
                        <span className={styles.lineTotalLabel}>{`ยอดรวมของบรรทัดที่ ${index + 1}`}</span>
                        <span>{amount ? `${formatThb(amount)} บาท` : "–"}</span>
                      </p>
                      <Button
                        variant="secondary"
                        icon={Trash2}
                        className={styles.lineDelete}
                        aria-label={`ลบบรรทัดที่ ${index + 1}`}
                        onClick={() => update({ rows: form.rows.filter((item) => item.key !== row.key) })}
                      >
                        ลบ
                      </Button>
                      {problem?.product ? <p className={styles.fieldError}>{problem.product}</p> : null}
                    </section>
                  );
                })}
              </div>
            </section>

            <RadioCards
              name="settlement"
              legend="วิธีรับเงินตอนขาย"
              value={form.settlement}
              options={[
                { value: "installment", label: "ผ่อนชำระ", hint: "บันทึกยอดขายก่อน แล้วรับเงินทีหลัง" },
                { value: "cash", label: "เงินสดเต็มจำนวน", hint: "ผู้ตรวจบันทึกยอดขายและรับเงินสดพร้อมกัน" },
              ]}
              onChange={(value) => update({ settlement: value })}
            />
            {form.settlement === "cash" ? (
              <SelectField
                id="sale-cash-account"
                label="บัญชีเงินสด"
                value={form.cashAccountId}
                options={[{ value: "", label: "เลือกบัญชีเงินสด" }, ...cashAccounts.map((account) => ({ value: account.id, label: account.name }))]}
                onChange={(e) => update({ cashAccountId: e.target.value })}
                error={errors.account}
              />
            ) : null}
            <DateField
              id="sale-due"
              label="วันครบกำหนดชำระ"
              helper={`เริ่มต้นเป็นวันประมูล + ${DEFAULT_DUE_DAYS} วัน แก้ได้ แต่ไม่ก่อนวันที่ประมูล`}
              shortcuts={false}
              value={form.dueOn}
              onChange={(value) => {
                dueEdited.current = true;
                update({ dueOn: value });
              }}
              error={errors.dueOn}
            />
            <TextField label="หมายเหตุ" helper="ไม่บังคับ" value={form.note} onChange={(e) => update({ note: e.target.value })} autoComplete="off" />
            <div className={styles.recap}>
              <h3>สรุปก่อนส่ง</h3>
              <dl className={styles.summary}>
                <div className={styles.summaryRow}>
                  <dt>ผู้ประมูล</dt>
                  <dd>{bidder?.name ?? "ยังไม่ระบุ"}</dd>
                </div>
                <div className={styles.summaryRow}>
                  <dt>วันที่ประมูล</dt>
                  <dd>{DAY.test(form.heldOn) ? thaiDay(form.heldOn) : "ยังไม่ระบุ"}</dd>
                </div>
                <div className={styles.summaryRow}>
                  <dt>จำนวนบรรทัด</dt>
                  <dd>{form.rows.length}</dd>
                </div>
              </dl>
            </div>
          </div>
          <div className={styles.ticketBar}>
            <p className={styles.ticketTotal} aria-live="polite">
              รวม {total} บาท
            </p>
            <Button variant="secondary" icon={Save} pending={pending} onClick={saveDraft}>
              บันทึกร่าง
            </Button>
            <Button icon={Send} pending={pending} onClick={requestSubmit}>
              ส่งตรวจสอบ
            </Button>
            <p className={styles.note}>ส่งตรวจสอบแล้วแก้ไขยอดขายนี้ไม่ได้ ผู้ตรวจสอบจะตรวจต่อ</p>
          </div>
        </aside>
      </div>

      {problemsOpen && problems.length > 0 ? (
        <NoticeDialog title="ยังกรอกไม่ครบ" onClose={() => setProblemsOpen(false)}>
          <ul className={styles.problemList}>
            {problems.map((item) => (
              <li key={`${item.id}-${item.message}`}>
                <a href={`#${item.id}`} onClick={(clicked) => goToField(clicked, item.id)}>
                  {item.message}
                </a>
              </li>
            ))}
          </ul>
        </NoticeDialog>
      ) : null}

      <ConfirmDialog
        open={confirming}
        title={`ส่งตรวจสอบยอดขายของ ${bidder?.name ?? ""} รวม ${total} บาท`}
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
