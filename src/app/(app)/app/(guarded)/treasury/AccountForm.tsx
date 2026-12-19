"use client";

import { Banknote, Landmark, Loader2, Plus, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import type { FormEvent, KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { Banner } from "@/ui/Banner";
import { focusFirstInvalidSoon } from "@/ui/focus";
import { createFinancialAccountAction } from "./actions";
import styles from "./treasury-overview.module.css";

type Notice = { tone: "success" | "error"; text: string };
type Errors = { name?: string; bankName?: string };

export function AccountForm() {
  const router = useRouter();
  const [type, setType] = useState<"cash" | "bank">("cash");
  const [name, setName] = useState("");
  const [bankName, setBankName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [notice, setNotice] = useState<Notice | null>(null);
  const [pending, setPending] = useState(false);
  const [open, setOpen] = useState(false);
  const busy = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);
  const closeTimer = useRef<number | null>(null);
  const titleId = useId();
  const nameId = useId();
  const bankId = useId();
  const numberId = useId();

  useEffect(() => () => {
    if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
  }, []);

  function close() {
    if (pending) return;
    if (closeTimer.current !== null) {
      window.clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
    setOpen(false);
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape" && !pending) close();
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy.current) return;
    setNotice(null);
    const trimmedName = name.trim();
    const trimmedBank = bankName.trim();
    const next: Errors = {};
    if (trimmedName.length === 0) next.name = "กรุณากรอกชื่อบัญชี";
    if (type === "bank" && trimmedBank.length === 0) next.bankName = "กรุณากรอกชื่อธนาคาร";
    setErrors(next);
    if (Object.keys(next).length > 0) {
      focusFirstInvalidSoon(formRef.current);
      return;
    }

    busy.current = true;
    setPending(true);
    try {
      const number = accountNumber.trim();
      const result = await createFinancialAccountAction(
        type === "bank"
          ? { name: trimmedName, type, bankName: trimmedBank, ...(number ? { accountNumber: number } : {}) }
          : { name: trimmedName, type },
      );
      if (result.ok) {
        setNotice({ tone: "success", text: `เพิ่มบัญชี ${trimmedName} แล้ว` });
        setName("");
        setBankName("");
        setAccountNumber("");
        setType("cash");
        router.refresh();
        closeTimer.current = window.setTimeout(() => setOpen(false), 900);
      } else {
        setNotice({ tone: "error", text: result.message });
      }
    } catch {
      setNotice({ tone: "error", text: "เชื่อมต่อไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง" });
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return (
    <>
      <button
        type="button"
        className={styles.addBtn}
        onClick={() => {
          setNotice(null);
          setErrors({});
          setOpen(true);
        }}
      >
        <Plus size={18} strokeWidth={2.2} aria-hidden="true" />
        <span>เพิ่มบัญชีเงิน</span>
      </button>
      {open
        ? createPortal(
            <div
              className={styles.modalBackdrop}
              onMouseDown={(e) => {
                if (e.target === e.currentTarget) close();
              }}
            >
              <div
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
                className={styles.modalDialog}
                onKeyDown={onKeyDown}
              >
                <div className={styles.modalHead}>
                  <div className={styles.modalTitleGroup}>
                    <span className={styles.modalIconGreen} aria-hidden="true">
                      <Plus size={20} strokeWidth={2.2} />
                    </span>
                    <div>
                      <h2 id={titleId} className={styles.modalTitle}>
                        เพิ่มบัญชีเงิน
                      </h2>
                      <p className={styles.modalSubtitle}>เพิ่มบัญชีเงินสดหรือบัญชีธนาคารใหม่เข้าสู่ระบบ</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    className={styles.modalCloseIcon}
                    onClick={close}
                    disabled={pending}
                    aria-label="ปิดหน้าต่าง"
                  >
                    <X size={18} strokeWidth={2.2} aria-hidden="true" />
                  </button>
                </div>

                <form ref={formRef} onSubmit={submit} className={styles.modalBody} noValidate>
                  {notice ? <Banner tone={notice.tone}>{notice.text}</Banner> : null}

                  <fieldset className={styles.modalFieldset}>
                    <legend className={styles.modalLabel}>ประเภทบัญชี</legend>
                    <div className={styles.typeToggle}>
                      <label className={type === "cash" ? styles.typeOptionActive : styles.typeOption}>
                        <input
                          type="radio"
                          name="accountType"
                          value="cash"
                          checked={type === "cash"}
                          onChange={() => {
                            setType("cash");
                            setErrors((cur) => ({ ...cur, bankName: undefined }));
                          }}
                          disabled={pending}
                        />
                        <Banknote size={17} strokeWidth={2} aria-hidden="true" />
                        <span>เงินสด</span>
                      </label>
                      <label className={type === "bank" ? styles.typeOptionActive : styles.typeOption}>
                        <input
                          type="radio"
                          name="accountType"
                          value="bank"
                          checked={type === "bank"}
                          onChange={() => setType("bank")}
                          disabled={pending}
                        />
                        <Landmark size={17} strokeWidth={2} aria-hidden="true" />
                        <span>ธนาคาร</span>
                      </label>
                    </div>
                  </fieldset>

                  <div className={styles.modalField}>
                    <label htmlFor={nameId} className={styles.modalLabel}>
                      ชื่อบัญชี <span className={styles.reqMark}>*</span>
                    </label>
                    <input
                      id={nameId}
                      type="text"
                      className={errors.name ? styles.modalInputError : styles.modalInput}
                      value={name}
                      onChange={(e) => {
                        setName(e.target.value);
                        setErrors((current) => ({ ...current, name: undefined }));
                      }}
                      placeholder={type === "bank" ? "เช่น ออมทรัพย์กองทุนกลาง" : "เช่น เงินสดย่อยสำนักงาน"}
                      autoComplete="off"
                      disabled={pending}
                      aria-invalid={Boolean(errors.name)}
                    />
                    {errors.name ? (
                      <p className={styles.modalFieldError} role="alert">
                        {errors.name}
                      </p>
                    ) : null}
                  </div>

                  {type === "bank" ? (
                    <>
                      <div className={styles.modalField}>
                        <label htmlFor={bankId} className={styles.modalLabel}>
                          ชื่อธนาคาร <span className={styles.reqMark}>*</span>
                        </label>
                        <input
                          id={bankId}
                          type="text"
                          className={errors.bankName ? styles.modalInputError : styles.modalInput}
                          value={bankName}
                          onChange={(e) => {
                            setBankName(e.target.value);
                            setErrors((current) => ({ ...current, bankName: undefined }));
                          }}
                          placeholder="เช่น ธนาคารกสิกรไทย"
                          autoComplete="off"
                          disabled={pending}
                          aria-invalid={Boolean(errors.bankName)}
                        />
                        {errors.bankName ? (
                          <p className={styles.modalFieldError} role="alert">
                            {errors.bankName}
                          </p>
                        ) : null}
                      </div>

                      <div className={styles.modalField}>
                        <label htmlFor={numberId} className={styles.modalLabel}>
                          เลขที่บัญชี
                        </label>
                        <input
                          id={numberId}
                          type="text"
                          inputMode="numeric"
                          className={styles.modalInput}
                          value={accountNumber}
                          onChange={(e) => setAccountNumber(e.target.value)}
                          placeholder="เช่น 123-4-56789-0"
                          autoComplete="off"
                          disabled={pending}
                        />
                        <p className={styles.modalHelper}>ไม่บังคับ ผู้ที่ไม่ใช่ผู้ดูแลการเงินจะเห็นเฉพาะ 4 ตัวท้าย</p>
                      </div>
                    </>
                  ) : null}

                  <div className={styles.modalFooter}>
                    <button type="button" className={styles.modalCancelBtn} onClick={close} disabled={pending}>
                      ปิด
                    </button>
                    <button type="submit" className={styles.modalSubmitBtn} disabled={pending}>
                      {pending ? (
                        <Loader2 size={16} strokeWidth={2.2} className={styles.spin} aria-hidden="true" />
                      ) : (
                        <Plus size={16} strokeWidth={2.2} aria-hidden="true" />
                      )}
                      <span>{pending ? "กำลังบันทึก..." : "บันทึกบัญชีเงิน"}</span>
                    </button>
                  </div>
                </form>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
