"use client";

import Decimal from "decimal.js";
import { PackagePlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { toDb } from "@/lib/money";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { MoneyField } from "@/ui/MoneyField";
import { parseMoneyInput } from "@/ui/money-input";
import { TextField } from "@/ui/TextField";
import { createProductAction } from "../actions";
import { ErrorSummary } from "../ErrorSummary";
import type { FieldProblem } from "../ErrorSummary";
import page from "../auction.module.css";
import list from "./products-table.module.css";

const FORM_ID = "auction-product-add";

/** แถวกรอกใต้หัวตาราง เพิ่มสินค้าได้ต่อเนื่องโดยไม่เปิดหน้าใหม่ */
export function ProductAddRow() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [location, setLocation] = useState("");
  const [salePrice, setSalePrice] = useState("");
  const [cost, setCost] = useState("0.00");
  const [stock, setStock] = useState("0");
  const [unit, setUnit] = useState("ชุด");
  const [errors, setErrors] = useState<{ name?: string; salePrice?: string; cost?: string; stock?: string }>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const summary = useRef<HTMLDivElement>(null);

  const problems: FieldProblem[] = [
    ...(errors.name ? [{ id: "add-name", message: errors.name }] : []),
    ...(errors.salePrice ? [{ id: "add-sale-price", message: errors.salePrice }] : []),
    ...(errors.cost ? [{ id: "add-cost", message: errors.cost }] : []),
    ...(errors.stock ? [{ id: "add-stock", message: errors.stock }] : []),
  ];

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy.current) return;
    const next: typeof errors = {};
    if (name.trim() === "") next.name = "กรุณากรอกชื่อสินค้า";
    const price = parseMoneyInput(salePrice);
    if (salePrice.trim() === "" || price === null || price.lt(0)) next.salePrice = "กรุณากรอกราคาขายเป็นตัวเลขที่ไม่ติดลบ";
    const costValue = parseMoneyInput(cost);
    if (cost.trim() === "" || costValue === null || costValue.lt(0)) next.cost = "กรุณากรอกต้นทุนเป็นตัวเลขที่ไม่ติดลบ";
    if (!/^\d+$/.test(stock.trim())) next.stock = "กรุณากรอกจำนวนในทะเบียนเป็นจำนวนเต็มที่ไม่ติดลบ";
    setErrors(next);
    setSaved(null);
    if (Object.keys(next).length > 0) {
      setTimeout(() => summary.current?.focus(), 0);
      return;
    }

    busy.current = true;
    setPending(true);
    setFailure(null);
    const addedName = name.trim();
    try {
      const result = await createProductAction({
        name: addedName,
        location: location.trim(),
        salePrice: toDb(price as Decimal),
        cost: toDb(costValue as Decimal),
        stockQty: Number(stock),
        unit: unit.trim() || "ชุด",
      });
      if (!result.ok) return setFailure(result.message);
      setName("");
      setLocation("");
      setSaved(`เพิ่ม ${result.code} ${addedName} แล้ว`);
      router.refresh();
      document.getElementById("add-name")?.focus();
    } catch {
      setFailure("เชื่อมต่อไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง");
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return (
    <>
      <tr className={list.addMeta}>
        <td colSpan={6}>
          <form id={FORM_ID} onSubmit={submit} />
          <ErrorSummary problems={problems} summaryRef={summary} />
          {failure ? <Banner tone="error">{failure}</Banner> : null}
          {saved ? <Banner tone="success">{saved}</Banner> : null}
          <p className={list.hint}>รหัสสินค้าออกให้อัตโนมัติ จำนวนในทะเบียนเป็นข้อมูลอ้างอิง การขายไม่ตัดจำนวนนี้ สินค้าใหม่เป็นสถานะใช้งาน</p>
        </td>
      </tr>
      <tr className={list.addRow}>
        <td>
          <div className={list.stack}>
            <TextField id="add-name" form={FORM_ID} label="ชื่อสินค้า" compact value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" error={errors.name} />
          </div>
        </td>
        <td>
          <TextField id="add-location" form={FORM_ID} label="สถานที่" compact value={location} onChange={(e) => setLocation(e.target.value)} autoComplete="off" />
        </td>
        <td>
          <MoneyField id="add-sale-price" form={FORM_ID} label="ราคาขาย (บาท)" compact value={salePrice} onChange={setSalePrice} error={errors.salePrice} />
        </td>
        <td>
          <MoneyField id="add-cost" form={FORM_ID} label="ต้นทุน (บาท)" compact value={cost} onChange={setCost} error={errors.cost} />
        </td>
        <td>
          <div className={list.pair}>
            <TextField
              id="add-stock"
              form={FORM_ID}
              label="จำนวน"
              value={stock}
              onChange={(e) => setStock(e.target.value)}
              inputMode="numeric"
              autoComplete="off"
              error={errors.stock}
            />
            <TextField id="add-unit" form={FORM_ID} label="หน่วย" value={unit} onChange={(e) => setUnit(e.target.value)} autoComplete="off" />
          </div>
        </td>
        <td>
          <span className={page.visuallyHidden}>สินค้าใหม่ตั้งเป็นใช้งาน</span>
          <Button type="submit" form={FORM_ID} icon={PackagePlus} pending={pending} className={list.addButton}>
            เพิ่มสินค้า
          </Button>
        </td>
      </tr>
    </>
  );
}
