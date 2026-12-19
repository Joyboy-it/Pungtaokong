"use client";

import Decimal from "decimal.js";
import { ArrowLeft, Banknote, CheckCircle2, LayoutGrid, Printer, Receipt, Save, ShoppingBag } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { MouseEvent } from "react";
import { formatThb } from "@/lib/money";
import { bangkokDate } from "@/lib/time";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { ConfirmDialog } from "@/ui/ConfirmDialog";
import { NoticeDialog } from "@/ui/NoticeDialog";
import { SelectField } from "@/ui/SelectField";
import { TextField } from "@/ui/TextField";
import { createSaleDraftAction, postSaleDirectAction, saveSaleAction } from "../actions";
import type { BidderChoice, ProductChoice } from "../actions";
import { addDays } from "../dates";
import { DAY } from "../labels";
import { BillLine } from "./BillLine";
import { PartyBar } from "./PartyBar";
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
  /** รหัสสินค้าที่ขายบ่อย (มากไปน้อย) ใช้กับปุ่มกรองขายบ่อยในแผงเลือกสินค้า */
  frequentIds?: string[];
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

export function SaleCounter({ bidders, products, cashAccounts, initialBidder, draft, backHref, frequentIds }: Props) {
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

  function goToField(clicked: MouseEvent<HTMLAnchorElement>, fieldId: string) {
    clicked.preventDefault();
    setProblemsOpen(false);
    setTimeout(() => {
      const target = document.getElementById(fieldId);
      target?.scrollIntoView?.({ block: "center" });
      target?.focus();
    }, 0);
  }

  function jumpTo(sectionId: string) {
    document.getElementById(sectionId)?.scrollIntoView?.({ block: "start" });
  }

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
    dirty.current = false;
    setSaved(true);
    return true;
  }

  function addProduct(productId: string) {
    const product = products.find((item) => item.id === productId);
    if (!product) return;
    const row: Row = {
      key: nextKey(),
      productId,
      name: product.name,
      location: product.location,
      price: "",
      quantity: "1",
      note: "",
    };
    pendingFocus.current = row.key;
    update({ rows: [...form.rows, row] });
  }

  function changeRow(key: string, patch: Partial<Row>) {
    update({ rows: form.rows.map((row) => (row.key === key ? { ...row, ...patch } : row)) });
  }

  function focusNextPrice(currentIndex: number) {
    const after = form.rows.slice(currentIndex + 1).find((row) => row.price.trim() === "");
    const before = form.rows.slice(0, currentIndex).find((row) => row.price.trim() === "");
    const next = after ?? before;
    if (next) {
      document.getElementById(`line-price-${next.key}`)?.focus();
    } else {
      document.getElementById("product-search")?.focus();
    }
  }

  function changeDate(heldOn: string) {
    update({ heldOn, ...(DAY.test(heldOn) ? { dueOn: addDays(heldOn, DEFAULT_DUE_DAYS) } : {}) });
  }

  async function saveDraft() {
    const all = validateSale(form, { today, locked });
    if (!locked && (all.heldOn || all.bidder)) return invalid({ heldOn: all.heldOn, bidder: all.bidder });
    const patch = autosavePatch(form);
    if (!patch) return invalid({ items: all.items, rows: all.rows });
    await guarded(() => persist(patch));
  }

  async function requestPost() {
    const all = validateSale(form, { today, locked });
    if (Object.keys(all).length > 0) return invalid(all);
    const ok = await guarded(() => persist(fullPatch(form)));
    if (ok) setConfirming(true);
  }

  async function confirmPost() {
    const saleId = idRef.current as string;
    const ok = await guarded(async () => {
      const result = await postSaleDirectAction({ id: saleId });
      if (!result.ok) {
        setError(result.message);
        return false;
      }
      return true;
    });
    setConfirming(false);
    if (ok) router.push(`/app/auction/sales/${saleId}/bill`);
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
      <header className={styles.topShell}>
        <div className={styles.topHead}>
          <div className={styles.topBrand}>
            <Link href={backHref} className={styles.backBtn}>
              <ArrowLeft size={17} strokeWidth={2.2} className={styles.backIcon} aria-hidden="true" />
              <span>ย้อนกลับ</span>
            </Link>
            <span className={styles.brandDivider} aria-hidden="true" />
            <h1 className={styles.pageTitle}>ขายประมูล</h1>
          </div>

          <div className={styles.topParty}>
            <PartyBar
              locked={locked}
              heldOn={form.heldOn}
              bidder={bidder}
              bidders={bidders}
              errors={errors}
              addHref={addHref}
              onDateChange={changeDate}
              onBidderSelect={(value) => {
                setBidder(value);
                update({ bidderId: value.id });
              }}
            />
          </div>

          {statusText ? (
            <p className={saved && !pending ? styles.savedNote : styles.statusNote} role="status">
              {saved && !pending ? <CheckCircle2 size={15} strokeWidth={2.4} aria-hidden="true" /> : null}
              <span>{statusText}</span>
            </p>
          ) : null}
        </div>

        {error ? <Banner tone="error">{error}</Banner> : null}
      </header>

      <section id="section-pick" className={styles.pickPane} aria-labelledby="panel-pick">
        <div className={styles.paneHead}>
          <div className={styles.paneTitleGroup}>
            <ShoppingBag size={18} strokeWidth={2.2} aria-hidden="true" />
            <h2 id="panel-pick" className={styles.paneTitle}>
              เลือกสินค้า
            </h2>
          </div>
          <span className={styles.paneCount}>{`${products.length} รายการ`}</span>
        </div>
        <div className={styles.paneBody}>
          <ProductBoard products={products} counts={counts} onAdd={addProduct} {...(frequentIds ? { frequentIds } : {})} />
        </div>
      </section>

      <aside className={styles.ticket} aria-label="ใบรายการ">
        <section id="section-lines" className={styles.billSection} aria-labelledby="panel-bill">
          <div className={styles.billHead}>
            <div className={styles.paneTitleGroup}>
              <Receipt size={18} strokeWidth={2.2} aria-hidden="true" />
              <h2 id="panel-bill" className={styles.paneTitle}>
                บิลยอดขาย
              </h2>
            </div>
            <span className={styles.billCount}>{`${form.rows.length} รายการ`}</span>
          </div>

          <div className={styles.billBody}>
            <Button variant="secondary" icon={LayoutGrid} className={styles.toPick} onClick={() => jumpTo("section-pick")}>
              กลับไปเลือกสินค้า
            </Button>
            {errors.items ? <p className={styles.fieldError}>{errors.items}</p> : null}
            {form.rows.length === 0 ? (
              <div className={styles.emptyBill}>
                <p className={styles.empty}>ยังไม่มีรายการ</p>
                <p className={styles.emptyHint}>แตะสินค้าด้านซ้ายเพื่อเพิ่มลงบิล</p>
              </div>
            ) : (
              <div className={styles.lineList}>
                {form.rows.map((row, index) => (
                  <BillLine
                    key={row.key}
                    index={index}
                    row={row}
                    problem={rowErrors[row.key]}
                    amount={rowAmount(row)}
                    onChange={(patch) => changeRow(row.key, patch)}
                    onRemove={() => update({ rows: form.rows.filter((item) => item.key !== row.key) })}
                    onPriceEnter={() => focusNextPrice(index)}
                  />
                ))}
              </div>
            )}
          </div>
        </section>

        <section id="section-payment" className={styles.paySection} aria-labelledby="panel-payment">
          <div className={styles.payHead}>
            <Banknote size={16} strokeWidth={2.2} aria-hidden="true" />
            <h2 id="panel-payment" className={styles.payTitle}>
              การรับเงิน
            </h2>
          </div>

          <div className={styles.payBody}>
            <fieldset className={styles.segmentFieldset}>
              <legend className={styles.srOnly}>วิธีรับเงินตอนขาย</legend>
              <div className={styles.segmentGroup}>
                <label className={`${styles.segmentOption} ${form.settlement === "installment" ? styles.segmentActive : ""}`}>
                  <input
                    type="radio"
                    name="settlement"
                    value="installment"
                    checked={form.settlement === "installment"}
                    onChange={() => update({ settlement: "installment" })}
                  />
                  <span>ผ่อนชำระ</span>
                </label>
                <label className={`${styles.segmentOption} ${form.settlement === "cash" ? styles.segmentActive : ""}`}>
                  <input
                    type="radio"
                    name="settlement"
                    value="cash"
                    checked={form.settlement === "cash"}
                    onChange={() => update({ settlement: "cash" })}
                  />
                  <span>เงินสดเต็มจำนวน</span>
                </label>
              </div>
            </fieldset>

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

            <TextField
              label="หมายเหตุ"
              placeholder="หมายเหตุของทั้งบิล (ไม่บังคับ)"
              compact
              value={form.note}
              onChange={(e) => update({ note: e.target.value })}
              autoComplete="off"
            />
          </div>
        </section>

        <div className={styles.bar}>
          <div className={styles.totalRow}>
            <p id="sale-total" className={styles.ticketTotal} aria-live="polite">
              <span className={styles.totalLabel}>รวมทั้งสิ้น</span>{" "}
              <span className={styles.totalValue}>{`${total} บาท`}</span>
            </p>
            {form.rows.length > 0 ? (
              <Button variant="secondary" icon={Receipt} className={styles.toBill} onClick={() => jumpTo("section-lines")}>
                {`ดูบิล (${form.rows.length})`}
              </Button>
            ) : null}
          </div>
          <div className={styles.barActions}>
            <Button variant="secondary" icon={Save} pending={pending} onClick={saveDraft}>
              บันทึกร่าง
            </Button>
            <Button icon={Printer} pending={pending} onClick={requestPost}>
              บันทึกและพิมพ์บิล
            </Button>
          </div>
        </div>
      </aside>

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
        title={`บันทึกยอดขายของ ${bidder?.name ?? ""} รวม ${total} บาท`}
        confirmLabel="ยืนยันและพิมพ์บิล"
        pending={pending}
        onCancel={() => setConfirming(false)}
        onConfirm={confirmPost}
      >
        <p>เมื่อยืนยันแล้ว ระบบจะออกเลขที่เอกสารและลงบัญชีทันที แก้ไขไม่ได้ (หากผิดพลาดต้องยกเลิกรายการ)</p>
      </ConfirmDialog>
    </div>
  );
}
