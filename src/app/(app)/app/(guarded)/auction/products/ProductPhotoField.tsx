"use client";

import { ImagePlus, Package, Trash2 } from "lucide-react";
import { useId, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import page from "../auction.module.css";
import { productPhotoEndpoint, productPhotoUrl } from "./photo-url";
import styles from "./product-dialog.module.css";

const MAX_BYTES = 10 * 1024 * 1024;
const TYPES = ["image/jpeg", "image/png"];
const NETWORK = "เชื่อมต่อไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง";

type Reply = { ok: boolean; photoVersion?: string; message?: string } | null;

/** ส่วนรูปสินค้าในกล่องแก้ไข: เลือกรูปแล้วบันทึกทันที (ไม่ต้องกดบันทึกสินค้า) ลบรูปได้ รูปเดียวต่อสินค้า */
export function ProductPhotoField({ productId, version, onChanged }: { productId: string; version: string | null; onChanged: (version: string | null) => void }) {
  const inputId = useId();
  const busy = useRef(false);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const url = productPhotoUrl(productId, version);

  async function call(init: RequestInit): Promise<Reply> {
    const response = await fetch(productPhotoEndpoint(productId), init);
    const reply = (await response.json().catch(() => null)) as Reply;
    return response.ok && reply?.ok ? reply : { ok: false, message: reply?.message ?? "จัดการรูปไม่สำเร็จ กรุณาลองอีกครั้ง" };
  }

  async function run(work: () => Promise<void>) {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setFailure(null);
    try {
      await work();
    } catch {
      setFailure(NETWORK);
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setFailure(null);
    if (!TYPES.includes(file.type)) return setFailure("รับเฉพาะรูป JPEG หรือ PNG");
    if (file.size > MAX_BYTES) return setFailure("รูปใหญ่เกิน 10 MB กรุณาเลือกรูปที่เล็กกว่านี้");
    await run(async () => {
      const body = new FormData();
      body.set("file", file);
      const reply = await call({ method: "POST", body });
      if (reply?.ok && reply.photoVersion) onChanged(reply.photoVersion);
      else setFailure(reply?.message ?? "อัปโหลดรูปไม่สำเร็จ กรุณาลองอีกครั้ง");
    });
  }

  async function remove() {
    await run(async () => {
      const reply = await call({ method: "DELETE" });
      if (reply?.ok) onChanged(null);
      else setFailure(reply?.message ?? "ลบรูปไม่สำเร็จ กรุณาลองอีกครั้ง");
    });
  }

  return (
    <fieldset className={styles.photo}>
      <legend>รูปสินค้า</legend>
      <div className={styles.photoBody}>
        <div className={styles.preview}>
          {url ? (
            // eslint-disable-next-line @next/next/no-img-element -- รูปมาจากเส้นทางที่ตรวจสิทธิ์เอง ไม่ผ่านตัวปรับขนาดภาพของ Next
            <img src={url} alt="รูปสินค้าตอนนี้" />
          ) : (
            <Package size={40} strokeWidth={1.75} aria-hidden="true" data-no-photo />
          )}
        </div>
        <div className={styles.photoControls}>
          <label htmlFor={inputId} className={`${styles.pick} ${pending ? styles.pickBusy : ""}`}>
            <ImagePlus size={28} strokeWidth={2} aria-hidden="true" />
            <span>{url ? "เปลี่ยนรูปสินค้า" : "เลือกรูปสินค้า"}</span>
            <input
              id={inputId}
              type="file"
              accept="image/jpeg,image/png"
              className={page.visuallyHidden}
              disabled={pending}
              onChange={choose}
            />
          </label>
          {url ? (
            <Button variant="secondary" icon={Trash2} onClick={remove} pending={pending}>
              ลบรูป
            </Button>
          ) : null}
          <p className={styles.hint}>รูป JPEG หรือ PNG ไม่เกิน 10 MB รูปบันทึกทันทีที่เลือก ไม่ต้องกดบันทึกสินค้า</p>
          {failure ? <Banner tone="error">{failure}</Banner> : null}
        </div>
      </div>
    </fieldset>
  );
}
