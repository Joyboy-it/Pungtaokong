"use client";

import { Building2, Loader2, Save, UserPlus, UserRound, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import type { FormEvent, KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import type { BidderKind } from "@/modules/auction";
import { Banner } from "@/ui/Banner";
import { createBidderAction } from "../actions";
import type { BidderChoice } from "../actions";
import styles from "./sale-counter.module.css";

const FOCUSABLE = "button:not(:disabled), input:not(:disabled), [href], select:not(:disabled), textarea:not(:disabled)";

type Props = {
  /** ชื่อที่พิมพ์ค้างไว้ในช่องค้นหา (ถ้ามี) จะเติมให้ในช่องชื่ออัตโนมัติ */
  initialName?: string;
  onCreated: (bidder: BidderChoice) => void;
  onClose: () => void;
};

/** หน้าต่าง popup สำหรับเพิ่มผู้ประมูลใหม่บนหน้าเคาน์เตอร์ขาย บันทึกแล้วเลือกเข้าบิลทันที */
export function BidderCreateDialog({ initialName = "", onCreated, onClose }: Props) {
  const titleId = useId();
  const nameId = useId();
  const phoneId = useId();
  const addressId = useId();
  const noteId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const busy = useRef(false);
  const completed = useRef(false);

  const [kind, setKind] = useState<BidderKind>("person");
  const [name, setName] = useState(initialName);
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [note, setNote] = useState("");
  const [nameError, setNameError] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    nameRef.current?.focus();
    return () => {
      if (!completed.current) previous?.focus();
    };
  }, []);

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape" && !pending) {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key !== "Tab") return;
    const items = Array.from(dialogRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []);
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

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy.current) return;
    setFailure(null);
    const trimmedName = name.trim();
    if (!trimmedName) {
      setNameError("กรุณากรอกชื่อหรือชื่อร้าน");
      nameRef.current?.focus();
      return;
    }

    busy.current = true;
    setPending(true);
    try {
      const result = await createBidderAction({
        kind,
        name: trimmedName,
        ...(phone.trim() ? { phone: phone.trim() } : {}),
        ...(address.trim() ? { address: address.trim() } : {}),
        ...(note.trim() ? { note: note.trim() } : {}),
      });
      if (!result.ok) {
        setFailure(result.message);
        return;
      }
      completed.current = true;
      onCreated({
        id: result.id,
        code: result.code,
        name: result.name,
        phone: result.phone,
      });
    } catch {
      setFailure("เชื่อมต่อไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง");
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return createPortal(
    <div
      className={styles.modalBackdrop}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !pending) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={styles.modalDialog}
        onKeyDown={onKeyDown}
      >
        <div className={styles.modalHead}>
          <div className={styles.modalTitleGroup}>
            <span className={styles.modalTitleIcon} aria-hidden="true">
              <UserPlus size={20} strokeWidth={2.2} />
            </span>
            <div>
              <h2 id={titleId} className={styles.modalTitle}>
                เพิ่มผู้ประมูลใหม่
              </h2>
              <p className={styles.modalSubtitle}>บันทึกแล้วเลือกเป็นผู้ประมูลในบิลนี้ทันที (ออกรหัส PTY อัตโนมัติ)</p>
            </div>
          </div>
          <button type="button" className={styles.modalClose} onClick={onClose} disabled={pending} aria-label="ปิดหน้าต่าง">
            <X size={18} strokeWidth={2.2} aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={submit} className={styles.modalForm} noValidate>
          {failure ? <Banner tone="error">{failure}</Banner> : null}

          <fieldset className={styles.modalFieldset}>
            <legend className={styles.modalLabel}>ประเภท</legend>
            <div className={styles.kindToggle}>
              <label className={kind === "person" ? styles.kindOptionActive : styles.kindOption}>
                <input
                  type="radio"
                  name="popupBidderKind"
                  value="person"
                  checked={kind === "person"}
                  onChange={() => setKind("person")}
                  disabled={pending}
                />
                <UserRound size={16} strokeWidth={2} aria-hidden="true" />
                <span>บุคคลธรรมดา</span>
              </label>
              <label className={kind === "company" ? styles.kindOptionActive : styles.kindOption}>
                <input
                  type="radio"
                  name="popupBidderKind"
                  value="company"
                  checked={kind === "company"}
                  onChange={() => setKind("company")}
                  disabled={pending}
                />
                <Building2 size={16} strokeWidth={2} aria-hidden="true" />
                <span>บริษัทหรือร้านค้า</span>
              </label>
            </div>
          </fieldset>

          <div className={styles.modalGrid}>
            <div className={styles.modalFieldWide}>
              <label htmlFor={nameId} className={styles.modalLabel}>
                ชื่อหรือบริษัท/ร้านค้า <span className={styles.reqMark}>*</span>
              </label>
              <input
                ref={nameRef}
                id={nameId}
                type="text"
                className={nameError ? styles.modalInputError : styles.modalInput}
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (nameError) setNameError(null);
                }}
                placeholder={kind === "company" ? "เช่น ร้านทองดี หรือ บจก. ตัวอย่าง" : "เช่น คุณสมชาย ใจดี"}
                autoComplete="off"
                disabled={pending}
                aria-invalid={Boolean(nameError)}
                aria-describedby={nameError ? `${nameId}-err` : undefined}
              />
              {nameError ? (
                <p id={`${nameId}-err`} className={styles.modalFieldError} role="alert">
                  {nameError}
                </p>
              ) : null}
            </div>

            <div className={styles.modalField}>
              <label htmlFor={phoneId} className={styles.modalLabel}>
                เบอร์โทรศัพท์
              </label>
              <input
                id={phoneId}
                type="tel"
                inputMode="tel"
                className={styles.modalInput}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="เช่น 081-234-5678"
                autoComplete="off"
                disabled={pending}
              />
            </div>

            <div className={styles.modalField}>
              <label htmlFor={noteId} className={styles.modalLabel}>
                หมายเหตุ
              </label>
              <input
                id={noteId}
                type="text"
                className={styles.modalInput}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="ข้อมูลเพิ่มเติม (ถ้ามี)"
                autoComplete="off"
                disabled={pending}
              />
            </div>

            <div className={styles.modalFieldWide}>
              <label htmlFor={addressId} className={styles.modalLabel}>
                ที่อยู่
              </label>
              <textarea
                id={addressId}
                rows={2}
                className={styles.modalTextarea}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="บ้านเลขที่ ถนน ตำบล อำเภอ จังหวัด"
                disabled={pending}
              />
            </div>
          </div>

          <div className={styles.modalFooter}>
            <button type="button" className={styles.modalCancelBtn} onClick={onClose} disabled={pending}>
              ยกเลิก
            </button>
            <button type="submit" className={styles.modalSubmitBtn} disabled={pending}>
              {pending ? (
                <Loader2 size={16} strokeWidth={2.2} className={styles.spin} aria-hidden="true" />
              ) : (
                <Save size={16} strokeWidth={2.2} aria-hidden="true" />
              )}
              <span>{pending ? "กำลังบันทึก..." : "บันทึกและเลือกผู้ประมูล"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}
