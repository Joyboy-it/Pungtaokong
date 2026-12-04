"use client";

import Decimal from "decimal.js";
import { Package } from "lucide-react";
import { useState } from "react";
import { formatThb } from "@/lib/money";
import { TextField } from "@/ui/TextField";
import type { ProductChoice } from "../actions";
import styles from "./sale-counter.module.css";

const ALL = "ทั้งหมด";

type Props = {
  products: ProductChoice[];
  onAdd: (productId: string) => void;
  /** จำนวนบรรทัดในบิลของแต่ละสินค้า ใช้โชว์ป้าย "ในบิล" บนปุ่ม */
  counts?: Record<string, number>;
};

/** ปุ่มเลือกสินค้า: แถบชื่อสินค้าด้านข้าง ช่องค้นหา และปุ่มสินค้าที่แยกกันด้วยสถานที่ */
export function ProductBoard({ products, onAdd, counts = {} }: Props) {
  const [groupName, setGroupName] = useState(ALL);
  const [query, setQuery] = useState("");
  const names = [...new Set(products.map((product) => product.name))].sort((a, b) => a.localeCompare(b, "th"));
  const nested = names.length > 1;
  const needle = query.trim().toLowerCase();
  const shown = products.filter(
    (product) =>
      (groupName === ALL || product.name === groupName) &&
      (needle === "" || [product.name, product.code, product.location ?? ""].some((text) => text.toLowerCase().includes(needle))),
  );

  return (
    <div className={styles.board}>
      <TextField type="search" label="ค้นหาสินค้า" helper="พิมพ์ชื่อ รหัส หรือสถานที่" value={query} onChange={(e) => setQuery(e.target.value)} autoComplete="off" />
      <div className={nested ? `${styles.boardBody} ${styles.boardNested}` : styles.boardBody}>
        {nested ? (
          <div className={styles.rail} role="group" aria-label="ชื่อสินค้า">
            <RailButton name={ALL} pressed={groupName === ALL} onClick={() => setGroupName(ALL)} />
            {names.map((name) => (
              <RailButton key={name} name={name} pressed={groupName === name} onClick={() => setGroupName(name)} />
            ))}
          </div>
        ) : null}
        <div className={styles.tiles} role="group" aria-label="สินค้า">
          {products.length === 0 ? <p className={styles.lead}>ยังไม่มีสินค้าที่ใช้งาน เพิ่มสินค้าที่หน้าทะเบียนสินค้า</p> : null}
          {products.length > 0 && shown.length === 0 ? <p className={styles.lead}>ไม่พบสินค้าที่ตรงกับคำค้น</p> : null}
          {shown.map((product) => {
            const inBill = counts[product.id] ?? 0;
            return (
              <button key={product.id} type="button" className={styles.tile} onClick={() => onAdd(product.id)}>
                {inBill > 0 ? (
                  <span className={styles.inBill} aria-hidden="true">
                    {`ในบิล ${inBill}`}
                  </span>
                ) : null}
                <span className={styles.tileName}>{product.name}</span>
                <span className={styles.tileGroup}>{product.location ?? "ไม่ระบุสถานที่"}</span>
                <span className={styles.tilePrice}>{`${formatThb(new Decimal(product.salePrice))} บาท`}</span>
                <span className={styles.tileGroup}>{`ในทะเบียน ${product.stockQty} ${product.unit}`}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function RailButton({ name, pressed, onClick }: { name: string; pressed: boolean; onClick: () => void }) {
  return (
    <button type="button" className={pressed ? styles.railOn : styles.railOff} aria-pressed={pressed} onClick={onClick}>
      <Package size={22} strokeWidth={2} aria-hidden="true" />
      <span>{name}</span>
    </button>
  );
}
