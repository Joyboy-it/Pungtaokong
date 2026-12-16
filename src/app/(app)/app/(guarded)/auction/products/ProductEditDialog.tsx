"use client";

import { ArrowLeft, Save } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import type { FormEvent, KeyboardEvent } from "react";
import type { ProductStatus } from "@/modules/auction";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { RadioCards } from "@/ui/RadioCards";
import { TextField } from "@/ui/TextField";
import { updateProductAction } from "../actions";
import { ErrorSummary } from "../ErrorSummary";
import type { FieldProblem } from "../ErrorSummary";
import { ProductDelete } from "./ProductDelete";
import { ProductPhotoField } from "./ProductPhotoField";
import styles from "./product-dialog.module.css";

export type EditableProduct = {
  id: string;
  code: string;
  name: string;
  location: string | null;
  status: ProductStatus;
  note: string | null;
  photoVersion: string | null;
};

const STATUSES: { value: ProductStatus; label: string; hint: string }[] = [
  { value: "active", label: "ใช้งาน", hint: "เลือกใส่ในยอดขายใหม่ได้" },
  { value: "inactive", label: "หยุดใช้งาน", hint: "ของเดิมที่ขายไปแล้วยังอยู่ เลือกในยอดขายใหม่ไม่ได้" },
];
const FOCUSABLE = "button:not(:disabled), input:not(:disabled), [href], select:not(:disabled), textarea:not(:disabled)";

/**
 * กล่องแก้ไขสินค้าบนหน้าตาราง บันทึกแล้วปิดกล่องและโหลดตารางใหม่ ไม่เปลี่ยนหน้า
 * ไม่ปิดเมื่อแตะนอกกล่อง (กันข้อมูลที่กรอกหาย) โฟกัสวนอยู่ในกล่อง
 */
export function ProductEditDialog({ product, locations, onClose }: { product: EditableProduct; locations: string[]; onClose: () => void }) {
  const router = useRouter();
  const titleId = useId();
  const dialog = useRef<HTMLDivElement>(null);
  const [code, setCode] = useState(product.code);
  const [name, setName] = useState(product.name);
  const [location, setLocation] = useState(product.location ?? "");
  const [status, setStatus] = useState<ProductStatus>(product.status);
  const [note, setNote] = useState(product.note ?? "");
  const [photoVersion, setPhotoVersion] = useState(product.photoVersion);
  const [errors, setErrors] = useState<{ code?: string; name?: string }>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const summary = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    dialog.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus();
    return () => previous?.focus();
  }, []);

  const problems: FieldProblem[] = [
    ...(errors.code ? [{ id: `${titleId}-code`, message: errors.code }] : []),
    ...(errors.name ? [{ id: `${titleId}-name`, message: errors.name }] : []),
  ];

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    // กล่องยืนยันลบที่ซ้อนอยู่จัดการปุ่มของตัวเอง
    if ((event.target as HTMLElement).closest('[role="alertdialog"]')) return;
    if (event.key === "Escape" && !pending) {
      onClose();
      return;
    }
    if (event.key !== "Tab") return;
    const items = Array.from(dialog.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []);
    const first = items[0];
    const last = items[items.length - 1];
    if (!first || !last) return;
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function changePhoto(version: string | null) {
    setPhotoVersion(version);
    router.refresh();
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy.current) return;
    const next: typeof errors = {};
    if (code.trim() === "") next.code = "กรุณากรอกรหัสสินค้า";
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
      const result = await updateProductAction({
        id: product.id,
        code: code.trim(),
        name: name.trim(),
        location: location.trim(),
        note: note.trim(),
        status,
      });
      if (!result.ok) return setFailure(result.message);
      router.refresh();
      onClose();
    } catch {
      setFailure("เชื่อมต่อไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง");
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return (
    // การแตะที่พื้นหลังไม่ทำอะไรโดยตั้งใจ
    <div className={styles.backdrop}>
      <div ref={dialog} role="dialog" aria-modal="true" aria-labelledby={titleId} className={styles.dialog} onKeyDown={onKeyDown}>
        <h2 id={titleId}>{`แก้ไขสินค้า ${product.code}`}</h2>
        <form onSubmit={submit} className={styles.form} noValidate>
          <ErrorSummary problems={problems} summaryRef={summary} />
          {failure ? <Banner tone="error">{failure}</Banner> : null}
          <TextField id={`${titleId}-code`} label="รหัสสินค้า" helper="ระบบออกให้ตอนเพิ่ม แก้ได้ถ้าต้องการเปลี่ยน" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" error={errors.code} />
          <TextField id={`${titleId}-name`} label="ชื่อสินค้า" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" error={errors.name} />
          <TextField
            id={`${titleId}-location`}
            label="สำหรับ"
            helper="ไม่บังคับ เช่น ชื่อองค์ที่ถวาย หรือจุดที่วาง เลือกจากที่เคยใช้เพื่อไม่ให้สะกดต่างกัน"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            autoComplete="off"
            list={`${titleId}-location-options`}
          />
          <datalist id={`${titleId}-location-options`}>
            {locations.map((value) => (
              <option key={value} value={value} />
            ))}
          </datalist>
          <RadioCards name={`${titleId}-status`} legend="สถานะ" value={status} options={STATUSES} onChange={setStatus} />
          <TextField id={`${titleId}-note`} label="หมายเหตุ" helper="ไม่บังคับ" value={note} onChange={(e) => setNote(e.target.value)} autoComplete="off" />
          <ProductPhotoField productId={product.id} version={photoVersion} onChanged={changePhoto} />
          <div className={styles.actions}>
            <Button variant="secondary" icon={ArrowLeft} className={styles.action} onClick={onClose} disabled={pending}>
              ยกเลิก
            </Button>
            <Button type="submit" icon={Save} className={styles.action} pending={pending}>
              บันทึกสินค้า
            </Button>
          </div>
        </form>
        <div className={styles.danger}>
          <p className={styles.dangerHint}>ลบได้เฉพาะสินค้าที่ยังไม่ถูกใช้ในยอดขาย</p>
          <ProductDelete
            id={product.id}
            name={product.name}
            onDeleted={() => {
              router.refresh();
              onClose();
            }}
          />
        </div>
      </div>
    </div>
  );
}
