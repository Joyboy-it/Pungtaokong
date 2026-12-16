"use client";

import { Save } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { TextField } from "@/ui/TextField";
import { createProductAction } from "../actions";
import { ErrorSummary } from "../ErrorSummary";
import type { FieldProblem } from "../ErrorSummary";
import styles from "../auction.module.css";

export function ProductForm({ locations = [] }: { locations?: string[] }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [location, setLocation] = useState("");
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<{ name?: string }>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const summary = useRef<HTMLDivElement>(null);

  const problems: FieldProblem[] = [...(errors.name ? [{ id: "product-name", message: errors.name }] : [])];

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy.current) return;
    const next: typeof errors = {};
    if (name.trim() === "") next.name = "กรุณากรอกชื่อสินค้า";
    setErrors(next);
    if (Object.keys(next).length > 0) {
      setTimeout(() => summary.current?.focus(), 0);
      return;
    }

    busy.current = true;
    setPending(true);
    setFailure(null);
    try {
      const result = await createProductAction({ name: name.trim(), location: location.trim(), note: note.trim(), salePrice: "0.00" });
      if (!result.ok) return setFailure(result.message);
      router.push("/app/auction/products");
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
        <p>รหัสสินค้าจะออกให้อัตโนมัติเมื่อบันทึก</p>
        <TextField id="product-name" label="ชื่อสินค้า" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" error={errors.name} />
        <TextField
          id="product-location"
          label="สำหรับ"
          helper="ไม่บังคับ เช่น ชื่อองค์ที่ถวาย หรือจุดที่วาง เลือกจากที่เคยใช้เพื่อไม่ให้สะกดต่างกัน"
          value={location}
          onChange={(e) => setLocation(e.target.value)}
          autoComplete="off"
          list="product-location-options"
        />
        <datalist id="product-location-options">
          {locations.map((value) => (
            <option key={value} value={value} />
          ))}
        </datalist>
        <TextField id="product-note" label="หมายเหตุ" helper="ไม่บังคับ" value={note} onChange={(e) => setNote(e.target.value)} autoComplete="off" />
        <Button type="submit" icon={Save} pending={pending}>
          บันทึกสินค้า
        </Button>
      </form>
    </Card>
  );
}
