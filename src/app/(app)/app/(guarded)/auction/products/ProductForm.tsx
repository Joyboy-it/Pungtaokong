"use client";

import Decimal from "decimal.js";
import { Save } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { formatThb, toDb } from "@/lib/money";
import type { ProductStatus } from "@/modules/auction";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { MoneyField } from "@/ui/MoneyField";
import { parseMoneyInput } from "@/ui/money-input";
import { RadioCards } from "@/ui/RadioCards";
import { TextField } from "@/ui/TextField";
import { createProductAction, updateProductAction } from "../actions";
import { ErrorSummary } from "../ErrorSummary";
import type { FieldProblem } from "../ErrorSummary";
import styles from "../auction.module.css";

type Product = {
  id: string;
  code: string;
  name: string;
  location: string | null;
  salePrice: string;
  cost: string;
  stockQty: number;
  unit: string;
  status: ProductStatus;
  note: string | null;
};

const STATUSES: { value: ProductStatus; label: string; hint: string }[] = [
  { value: "active", label: "ใช้งาน", hint: "เลือกใส่ในยอดขายใหม่ได้" },
  { value: "inactive", label: "หยุดใช้งาน", hint: "ของเดิมที่ขายไปแล้วยังอยู่ เลือกในยอดขายใหม่ไม่ได้" },
];

export function ProductForm({ product }: { product?: Product }) {
  const router = useRouter();
  const [code, setCode] = useState(product?.code ?? "");
  const [name, setName] = useState(product?.name ?? "");
  const [location, setLocation] = useState(product?.location ?? "");
  const [salePrice, setSalePrice] = useState(product ? formatThb(new Decimal(product.salePrice)) : "");
  const [cost, setCost] = useState(product ? formatThb(new Decimal(product.cost)) : "0.00");
  const [stock, setStock] = useState(String(product?.stockQty ?? 0));
  const [unit, setUnit] = useState(product?.unit ?? "ชุด");
  const [status, setStatus] = useState<ProductStatus>(product?.status ?? "active");
  const [note, setNote] = useState(product?.note ?? "");
  const [errors, setErrors] = useState<{ code?: string; name?: string; salePrice?: string; cost?: string; stock?: string }>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const summary = useRef<HTMLDivElement>(null);

  const problems: FieldProblem[] = [
    ...(errors.code ? [{ id: "product-code", message: errors.code }] : []),
    ...(errors.name ? [{ id: "product-name", message: errors.name }] : []),
    ...(errors.salePrice ? [{ id: "product-sale-price", message: errors.salePrice }] : []),
    ...(errors.cost ? [{ id: "product-cost", message: errors.cost }] : []),
    ...(errors.stock ? [{ id: "product-stock", message: errors.stock }] : []),
  ];

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy.current) return;
    const next: typeof errors = {};
    if (product && code.trim() === "") next.code = "กรุณากรอกรหัสสินค้า";
    if (name.trim() === "") next.name = "กรุณากรอกชื่อสินค้า";
    const price = parseMoneyInput(salePrice);
    if (salePrice.trim() === "" || price === null || price.lt(0)) next.salePrice = "กรุณากรอกราคาขายเป็นตัวเลขที่ไม่ติดลบ";
    const costValue = parseMoneyInput(cost);
    if (cost.trim() === "" || costValue === null || costValue.lt(0)) next.cost = "กรุณากรอกต้นทุนเป็นตัวเลขที่ไม่ติดลบ";
    if (!/^\d+$/.test(stock.trim())) next.stock = "กรุณากรอกจำนวนในทะเบียนเป็นจำนวนเต็มที่ไม่ติดลบ";
    setErrors(next);
    if (Object.keys(next).length > 0) {
      setTimeout(() => summary.current?.focus(), 0);
      return;
    }

    busy.current = true;
    setPending(true);
    setFailure(null);
    const payload = {
      ...(product ? { code: code.trim() } : {}),
      name: name.trim(),
      location: location.trim(),
      salePrice: toDb(price as Decimal),
      cost: toDb(costValue as Decimal),
      stockQty: Number(stock),
      unit: unit.trim() || "ชุด",
      note: note.trim(),
    };
    try {
      if (product) {
        const result = await updateProductAction({ id: product.id, ...payload, status });
        if (!result.ok) return setFailure(result.message);
        router.push(`/app/auction/products/${product.id}`);
      } else {
        const result = await createProductAction(payload);
        if (!result.ok) return setFailure(result.message);
        router.push(`/app/auction/products/${result.id}`);
      }
      router.refresh();
    } catch {
      setFailure("เชื่อมต่อไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง");
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return (
    <Card>
      <form onSubmit={submit} className={styles.form} noValidate>
        <ErrorSummary problems={problems} summaryRef={summary} />
        {failure ? <Banner tone="error">{failure}</Banner> : null}
        {product ? (
          <TextField id="product-code" label="รหัสสินค้า" helper="ระบบออกให้ตอนเพิ่ม แก้ได้ถ้าต้องการเปลี่ยน" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" error={errors.code} />
        ) : (
          <p>รหัสสินค้าจะออกให้อัตโนมัติเมื่อบันทึก</p>
        )}
        <TextField id="product-name" label="ชื่อสินค้า" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" error={errors.name} />
        <TextField id="product-location" label="สถานที่" helper="ไม่บังคับ" value={location} onChange={(e) => setLocation(e.target.value)} autoComplete="off" />
        <MoneyField id="product-sale-price" label="ราคาขาย (บาท)" value={salePrice} onChange={setSalePrice} error={errors.salePrice} />
        <MoneyField id="product-cost" label="ต้นทุน (บาท)" helper="ใช้ประมาณกำไรตอนขาย ไม่ลดยอดในสมุดรายวัน" value={cost} onChange={setCost} error={errors.cost} />
        <TextField
          id="product-stock"
          label="จำนวนในทะเบียน"
          helper="เป็นข้อมูลอ้างอิงเท่านั้น การขายไม่ตัดจำนวนนี้"
          value={stock}
          onChange={(e) => setStock(e.target.value)}
          inputMode="numeric"
          autoComplete="off"
          error={errors.stock}
        />
        <TextField id="product-unit" label="หน่วย" helper="เช่น ชุด องค์ ชิ้น" value={unit} onChange={(e) => setUnit(e.target.value)} autoComplete="off" />
        {product ? <RadioCards name="productStatus" legend="สถานะ" value={status} options={STATUSES} onChange={setStatus} /> : null}
        <TextField id="product-note" label="หมายเหตุ" helper="ไม่บังคับ" value={note} onChange={(e) => setNote(e.target.value)} autoComplete="off" />
        <Button type="submit" icon={Save} pending={pending}>
          บันทึกสินค้า
        </Button>
      </form>
    </Card>
  );
}
