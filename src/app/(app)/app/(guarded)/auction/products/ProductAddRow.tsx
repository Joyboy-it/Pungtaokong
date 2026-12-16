"use client";

import { PackagePlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { TextField } from "@/ui/TextField";
import { createProductAction } from "../actions";
import { ErrorSummary } from "../ErrorSummary";
import type { FieldProblem } from "../ErrorSummary";
import page from "../auction.module.css";
import list from "./products-table.module.css";

const FORM_ID = "auction-product-add";

/** แถวกรอกใต้หัวตาราง เพิ่มสินค้าได้ต่อเนื่องโดยไม่เปิดหน้าใหม่ */
export function ProductAddRow({ locations = [] }: { locations?: string[] }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [location, setLocation] = useState("");
  const [errors, setErrors] = useState<{ name?: string }>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const summary = useRef<HTMLDivElement>(null);

  const problems: FieldProblem[] = [
    ...(errors.name ? [{ id: "add-name", message: errors.name }] : []),
  ];

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy.current) return;
    const next: typeof errors = {};
    if (name.trim() === "") next.name = "กรุณากรอกชื่อสินค้า";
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
        salePrice: "0.00",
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
          <p className={list.hint}>รหัสสินค้าออกให้อัตโนมัติ สินค้าใหม่เป็นสถานะใช้งาน หมายเหตุและรูปใส่ทีหลังที่ปุ่มแก้ไข</p>
        </td>
      </tr>
      <tr className={list.addRow}>
        <td className={list.addSkip}>
          <span className={list.hint}>ออกให้อัตโนมัติ</span>
        </td>
        <td>
          <div className={list.stack}>
            <TextField id="add-name" form={FORM_ID} label="ชื่อสินค้า" compact value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" error={errors.name} />
          </div>
        </td>
        <td>
          <TextField id="add-location" form={FORM_ID} label="สำหรับ" compact value={location} onChange={(e) => setLocation(e.target.value)} autoComplete="off" list="add-location-options" />
          <datalist id="add-location-options">
            {locations.map((value) => (
              <option key={value} value={value} />
            ))}
          </datalist>
        </td>
        <td colSpan={2} className={list.addSkip}>
          <span className={page.visuallyHidden}>สินค้าใหม่ตั้งเป็นใช้งาน</span>
        </td>
        <td>
          <Button type="submit" form={FORM_ID} icon={PackagePlus} pending={pending} className={list.addButton}>
            เพิ่มสินค้า
          </Button>
        </td>
      </tr>
    </>
  );
}
