"use client";

import { Plus, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import type { FormEvent } from "react";
import type { CategoryKind } from "@/modules/settings";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { focusFirstInvalidSoon } from "@/ui/focus";
import { SelectField } from "@/ui/SelectField";
import { TextField } from "@/ui/TextField";
import { createCategoryAction } from "./actions";
import { KINDS } from "./labels";
import styles from "./categories.module.css";

export type FormAccount = { key: string; code: string; name: string; type: string };
export type FormRoot = { id: string; kind: CategoryKind; name: string };

const ACCOUNT_TYPE_BY_KIND: Record<CategoryKind, string> = { income: "revenue", expense: "expense" };
const NO_PARENT = "";

type Notice = { tone: "success" | "error"; text: string };

export function CategoryForm({
  roots,
  accounts,
  canManageChart,
  initialKind = "expense",
}: {
  /** หมวดหลักที่ใช้งานอยู่ (ใช้เลือกเป็นหมวดแม่) */
  roots: FormRoot[];
  /** บัญชีที่ใช้งานอยู่ */
  accounts: FormAccount[];
  canManageChart: boolean;
  /** ชนิดเริ่มต้นตามแท็บที่เปิดอยู่ */
  initialKind?: CategoryKind;
}) {
  const router = useRouter();
  const [kind, setKind] = useState<CategoryKind>(initialKind);
  const [name, setName] = useState("");
  const [parentChoice, setParentChoice] = useState(NO_PARENT);
  const [accountChoice, setAccountChoice] = useState("");
  const [nameError, setNameError] = useState<string | undefined>();
  const [notice, setNotice] = useState<Notice | null>(null);
  const [pending, setPending] = useState(false);
  const [open, setOpen] = useState(false);
  const busy = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);
  const closeTimer = useRef<number | null>(null);
  const titleId = useId();

  useEffect(() => () => {
    if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
  }, []);

  const kindLabel = KINDS.find((k) => k.value === kind)?.label ?? kind;
  const accountOptions = accounts
    .filter((account) => account.type === ACCOUNT_TYPE_BY_KIND[kind])
    .sort((a, b) => a.code.localeCompare(b.code));
  const parentOptions = roots.filter((root) => root.kind === kind);
  // ตัวเลือกที่ค้างจากชนิดเดิมถือว่าไม่ได้เลือก
  const parentId = parentOptions.some((p) => p.id === parentChoice) ? parentChoice : NO_PARENT;
  const accountKey = accountOptions.some((a) => a.key === accountChoice) ? accountChoice : (accountOptions[0]?.key ?? "");

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy.current) return;
    setNotice(null);
    const trimmed = name.trim();
    if (trimmed.length === 0) {
      setNameError("กรุณากรอกชื่อหมวดหมู่");
      focusFirstInvalidSoon(formRef.current);
      return;
    }
    setNameError(undefined);
    if (accountKey === "") {
      setNotice({ tone: "error", text: "ยังไม่มีบัญชีให้ผูกกับหมวดนี้ จึงเพิ่มหมวดหมู่ไม่ได้" });
      return;
    }

    busy.current = true;
    setPending(true);
    try {
      const result = await createCategoryAction({
        kind,
        name: trimmed,
        parentId: parentId === NO_PARENT ? null : parentId,
        accountKey,
      });
      if (result.ok) {
        setNotice({ tone: "success", text: `เพิ่มหมวดหมู่ ${trimmed} แล้ว` });
        setName("");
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
      <Button type="button" icon={Plus} onClick={() => setOpen(true)}>
        เพิ่มหมวดหมู่
      </Button>
      {open ? (
        <div className={styles.backdrop} onClick={() => setOpen(false)}>
          <div role="dialog" aria-modal="true" aria-labelledby={titleId} className={styles.dialog} onClick={(event) => event.stopPropagation()}>
            <form ref={formRef} onSubmit={submit} className={styles.dialogForm} noValidate>
              <h2 id={titleId}>เพิ่มหมวดหมู่</h2>
              {notice ? <Banner tone={notice.tone}>{notice.text}</Banner> : null}
              <SelectField label="ชนิด" options={KINDS.map((k) => ({ value: k.value, label: k.label }))} value={kind} onChange={(e) => setKind(e.target.value as CategoryKind)} />
              <TextField
                label="ชื่อหมวดหมู่"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setNameError(undefined);
                }}
                autoComplete="off"
                error={nameError}
              />
              <SelectField
                label="หมวดหลัก"
                helper="เลือกเมื่อต้องการให้เป็นหมวดย่อย ซ้อนได้สองระดับ"
                options={[
                  { value: NO_PARENT, label: "ไม่มี (เป็นหมวดหลัก)" },
                  ...parentOptions.map((root) => ({ value: root.id, label: root.name })),
                ]}
                value={parentId}
                onChange={(e) => setParentChoice(e.target.value)}
              />
              {accountOptions.length === 0 ? (
                <Banner tone="warning">
                  ยังไม่มีบัญชี{kind === "income" ? "ประเภทรายได้" : "ประเภทค่าใช้จ่าย"}ที่ใช้งานอยู่สำหรับหมวด{kindLabel}{" "}
                  {canManageChart ? (
                    <Link href="/app/settings/accounts">ไปเพิ่มบัญชีที่ผังบัญชี</Link>
                  ) : (
                    "กรุณาติดต่อผู้ดูแลการเงินให้เพิ่มบัญชีในผังบัญชีก่อน"
                  )}
                </Banner>
              ) : (
                <SelectField
                  label="บัญชีที่ผูก"
                  helper={`แสดงเฉพาะบัญชี${kind === "income" ? "ประเภทรายได้" : "ประเภทค่าใช้จ่าย"}ที่ใช้งานอยู่`}
                  options={accountOptions.map((a) => ({ value: a.key, label: `${a.code} ${a.name}` }))}
                  value={accountKey}
                  onChange={(e) => setAccountChoice(e.target.value)}
                />
              )}
              <div className={styles.actions}>
                <Button type="submit" icon={Plus} pending={pending}>
                  บันทึกหมวดหมู่
                </Button>
                <Button type="button" variant="secondary" icon={X} onClick={() => setOpen(false)}>
                  ปิด
                </Button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </>
  );
}
