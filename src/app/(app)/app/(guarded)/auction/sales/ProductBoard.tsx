"use client";

import { Check, Package, RotateCcw, Star, Tag } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import type { KeyboardEvent } from "react";
import { Button } from "@/ui/Button";
import { SelectField } from "@/ui/SelectField";
import { TextField } from "@/ui/TextField";
import type { ProductChoice } from "../actions";
import styles from "./sale-counter.module.css";

/** ค่าภายในของกลุ่ม "ทั้งหมด" (ไม่ใช่ข้อความที่ผู้ใช้เห็น กันชนกับชื่อสินค้า) */
const ALL = "__all__";
/** กลุ่มของสินค้าที่ไม่มีค่า "สำหรับ" ในมุมมองจัดตามสำหรับ */
const GENERAL = "ทั่วไป";
const VIEW_KEY = "auction.sale.board.view";
const MAX_FREQUENT = 8;

type View = "name" | "for";

type Props = {
  products: ProductChoice[];
  onAdd: (productId: string) => void;
  /** จำนวนบรรทัดในบิลของแต่ละสินค้า ใช้โชว์ป้าย "ในบิล" บนปุ่ม */
  counts?: Record<string, number>;
  /** รหัสสินค้าที่ขายบ่อย (มากไปน้อย) ใช้กับปุ่มกรอง "ขายบ่อย" */
  frequentIds?: string[];
};

const byThai = (a: string, b: string) => a.localeCompare(b, "th");

/** ผลลัพธ์ของมุมมอง: ชื่อกลุ่มที่สินค้านี้อยู่ */
function groupOf(product: ProductChoice, view: View): string {
  return view === "name" ? product.name : (product.location ?? GENERAL);
}

/** ค่าที่จำไว้ไม่เปลี่ยนจากภายนอกระหว่างใช้งาน จึงไม่ต้องสมัครรับการเปลี่ยนแปลง */
const noSubscription = () => () => {};

function savedView(): View {
  try {
    return window.localStorage.getItem(VIEW_KEY) === "for" ? "for" : "name";
  } catch {
    return "name";
  }
}

/** แผงเลือกสินค้า: ค้นหา สวิตช์จัดกลุ่ม ปุ่มกรอง "ขายบ่อย" แถบกลุ่ม (คอมพิวเตอร์) หรือช่องเลือกกลุ่ม (มือถือ) และปุ่มสินค้า */
export function ProductBoard({ products, onAdd, counts = {}, frequentIds = [] }: Props) {
  // ค่าที่จำไว้อ่านหลังโหลดหน้าเท่านั้น (ฝั่งเซิร์ฟเวอร์ใช้ "name") เพื่อไม่ให้ HTML ไม่ตรงกับฝั่งเบราว์เซอร์
  const stored = useSyncExternalStore(noSubscription, savedView, () => "name" as View);
  const [chosen, setChosen] = useState<View | null>(null);
  const view = chosen ?? stored;
  const [group, setGroup] = useState(ALL);
  const [query, setQuery] = useState("");
  const [lastAdded, setLastAdded] = useState<string | null>(null);
  const [onlyFrequent, setOnlyFrequent] = useState(false);

  const hasFor = products.some((product) => product.location);
  const current: View = hasFor ? view : "name";
  const needle = query.trim().toLowerCase();
  const byId = new Map(products.map((product) => [product.id, product]));
  const frequent = frequentIds.slice(0, MAX_FREQUENT).flatMap((id) => (byId.has(id) ? [byId.get(id) as ProductChoice] : []));
  const frequentRank = new Map(frequent.map((product, index) => [product.id, index]));
  const matched = products.filter(
    (product) => (!onlyFrequent || frequentRank.has(product.id)) && (needle === "" || [product.name, product.code, product.location ?? ""].some((text) => text.toLowerCase().includes(needle))),
  );
  const groupCounts = new Map<string, number>();
  for (const product of matched) groupCounts.set(groupOf(product, current), (groupCounts.get(groupOf(product, current)) ?? 0) + 1);
  const groupNames = [...new Set(products.map((product) => groupOf(product, current)))].sort((a, b) => (a === GENERAL ? 1 : b === GENERAL ? -1 : byThai(a, b)));
  const nested = groupNames.length > 1;
  const activeGroup = group !== ALL && groupNames.includes(group) ? group : ALL;
  const shown = matched.filter((product) => activeGroup === ALL || groupOf(product, current) === activeGroup);
  if (onlyFrequent) shown.sort((a, b) => (frequentRank.get(a.id) ?? 0) - (frequentRank.get(b.id) ?? 0));
  const filtering = needle !== "" || activeGroup !== ALL || onlyFrequent;

  const added = lastAdded ? byId.get(lastAdded) : undefined;
  const addedCount = lastAdded ? (counts[lastAdded] ?? 0) : 0;
  const message = added && addedCount > 0 ? `เพิ่ม ${added.name}${added.location ? ` สำหรับ ${added.location}` : ""} ลงบิลแล้ว (ในบิล ${addedCount} บรรทัด)` : "";

  function add(product: ProductChoice) {
    setLastAdded(product.id);
    onAdd(product.id);
  }

  function chooseView(next: View) {
    setChosen(next);
    setGroup(ALL);
    try {
      window.localStorage.setItem(VIEW_KEY, next);
    } catch {
      // จำค่าไม่ได้ก็ใช้งานต่อได้ ไม่ใช่ข้อผิดพลาดของการขาย
    }
  }

  function searchKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    if (shown.length !== 1) return;
    add(shown[0] as ProductChoice);
    setQuery("");
  }

  const groupOptions = [{ value: ALL, label: `ทั้งหมด (${matched.length})` }, ...groupNames.map((name) => ({ value: name, label: `${name} (${groupCounts.get(name) ?? 0})` }))];

  return (
    <div className={styles.board}>
      <div className={styles.boardControls}>
        <TextField
          type="search"
          label="ค้นหาสินค้า"
          helper="พิมพ์ชื่อ รหัส หรือสำหรับ ถ้าเหลือรายการเดียว กด Enter เพื่อเพิ่มลงบิล"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={searchKey}
          autoComplete="off"
        />
        {hasFor || frequent.length > 0 ? (
          <div className={styles.boardTools}>
            {hasFor ? (
              <div className={styles.viewSwitch} role="group" aria-label="จัดกลุ่มสินค้า">
                <span className={styles.viewLabel}>จัดกลุ่ม</span>
                <ViewButton icon={Package} label="ตามสินค้า" pressed={current === "name"} onClick={() => chooseView("name")} />
                <ViewButton icon={Tag} label="ตามสำหรับ" pressed={current === "for"} onClick={() => chooseView("for")} />
              </div>
            ) : null}
            {frequent.length > 0 ? <ViewButton icon={Star} label="ขายบ่อย" pressed={onlyFrequent} onClick={() => setOnlyFrequent((value) => !value)} className={styles.frequentButton} /> : null}
          </div>
        ) : null}
      </div>
      <p className={styles.addedNote} aria-live="polite">
        {message}
      </p>

      {nested ? (
        <div className={styles.groupSelect}>
          <SelectField label="กลุ่ม" value={activeGroup} options={groupOptions} onChange={(e) => setGroup(e.target.value)} />
        </div>
      ) : null}

      <div className={nested ? `${styles.boardBody} ${styles.boardNested}` : styles.boardBody}>
        {nested ? (
          <div className={styles.rail} role="group" aria-label="กลุ่มสินค้า">
            <RailButton name="ทั้งหมด" count={matched.length} pressed={activeGroup === ALL} onClick={() => setGroup(ALL)} icon={current === "name" ? Package : Tag} />
            {groupNames.map((name) => (
              <RailButton
                key={name}
                name={name}
                count={groupCounts.get(name) ?? 0}
                pressed={activeGroup === name}
                onClick={() => setGroup(name)}
                icon={current === "name" ? Package : Tag}
              />
            ))}
          </div>
        ) : null}
        <div className={styles.results}>
          {filtering && shown.length > 0 ? (
            <div className={styles.resultsBar}>
              <p className={styles.resultsCount}>{`แสดง ${shown.length} จาก ${products.length} รายการ`}</p>
              <Button
                variant="secondary"
                icon={RotateCcw}
                onClick={() => {
                  setQuery("");
                  setGroup(ALL);
                  setOnlyFrequent(false);
                }}
              >
                ล้างตัวกรอง
              </Button>
            </div>
          ) : null}
          <div className={styles.tiles} role="group" aria-label="สินค้า">
            {products.length === 0 ? <p className={styles.lead}>ยังไม่มีสินค้าที่ใช้งาน เพิ่มสินค้าที่หน้าทะเบียนสินค้า</p> : null}
            {products.length > 0 && shown.length === 0 ? (
              <div className={styles.emptyBox}>
                <p className={styles.lead}>{needle ? `ไม่พบสินค้าที่ตรงกับ “${query.trim()}”` : onlyFrequent ? "ไม่พบสินค้าขายบ่อยในกลุ่มนี้" : "ไม่พบสินค้าในกลุ่มนี้"}</p>
                <div className={styles.emptyActions}>
                  {needle ? (
                    <Button variant="secondary" icon={RotateCcw} onClick={() => setQuery("")}>
                      ล้างคำค้น
                    </Button>
                  ) : null}
                  {activeGroup !== ALL ? (
                    <Button variant="secondary" icon={Package} onClick={() => setGroup(ALL)}>
                      ดูทุกกลุ่ม
                    </Button>
                  ) : null}
                  {onlyFrequent ? (
                    <Button variant="secondary" icon={Star} onClick={() => setOnlyFrequent(false)}>
                      ดูสินค้าทั้งหมด
                    </Button>
                  ) : null}
                </div>
              </div>
            ) : null}
            {shown.map((product) => (
              <Tile key={product.id} product={product} inBill={counts[product.id] ?? 0} showFor={activeGroup === ALL || current === "name"} onAdd={() => add(product)} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function Tile({ product, inBill, showFor, onAdd }: { product: ProductChoice; inBill: number; showFor: boolean; onAdd: () => void }) {
  return (
    <button type="button" className={styles.tile} onClick={onAdd}>
      <span className={styles.tilePhoto} data-photo-slot aria-hidden="true">
        {product.photoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- รูปมาจากเส้นทางที่ตรวจสิทธิ์เอง ไม่ผ่านตัวปรับขนาดภาพของ Next
          <img className={styles.tileImage} src={product.photoUrl} alt="" loading="lazy" decoding="async" />
        ) : (
          <Package size={34} strokeWidth={1.75} aria-hidden="true" />
        )}
      </span>
      {inBill > 0 ? (
        <span className={styles.inBill}>
          <Check size={16} strokeWidth={3} aria-hidden="true" />
          {`ในบิล ${inBill}`}
        </span>
      ) : null}
      <span className={styles.tileName}>{product.name}</span>
      {showFor && product.location ? <span className={styles.tileGroup}>{`สำหรับ ${product.location}`}</span> : null}
    </button>
  );
}

function RailButton({ name, count, pressed, onClick, icon: Icon }: { name: string; count: number; pressed: boolean; onClick: () => void; icon: typeof Package }) {
  return (
    <button type="button" className={pressed ? styles.railOn : styles.railOff} aria-pressed={pressed} disabled={count === 0 && !pressed} onClick={onClick}>
      <Icon size={22} strokeWidth={2} aria-hidden="true" />
      <span className={styles.railName}>{name}</span>{" "}
      <span className={styles.railCount}>{count}</span>
    </button>
  );
}

function ViewButton({ label, pressed, onClick, icon: Icon, className }: { label: string; pressed: boolean; onClick: () => void; icon: typeof Package; className?: string }) {
  return (
    <button type="button" className={[pressed ? styles.viewOn : styles.viewOff, className].filter(Boolean).join(" ")} aria-pressed={pressed} onClick={onClick}>
      <Icon size={22} strokeWidth={2} aria-hidden="true" />
      <span>{label}</span>
    </button>
  );
}
