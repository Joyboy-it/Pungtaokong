"use client";

import { Plus, Save, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { formatThb, parseMoney } from "@/lib/money";
import type { LimitRow } from "@/modules/settings";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { ConfirmDialog } from "@/ui/ConfirmDialog";
import { focusFirstInvalidSoon } from "@/ui/focus";
import { TextField } from "@/ui/TextField";
import { saveLimitsAction } from "./actions";
import { buildLimitRows, rangeStart } from "./limits-form";
import type { LimitField, LimitInput } from "./limits-form";
import styles from "./limits.module.css";

type EditableRow = LimitInput & { id: number };
type FieldError = { id: number; field: LimitField; message: string };
type Notice = { tone: "success" | "error"; text: string };

/** รหัสของแถวใช้เป็น key และผูกข้อความผิดพลาดกับแถว (ไม่แสดงบนหน้าจอ) */
let rowCounter = 0;
const newRowId = () => rowCounter++;

const BLANK: LimitInput = { maxAmount: "", minTier: "0", requiredApprovals: "1" };

function fromRows(rows: LimitRow[]): LimitInput[] {
  if (rows.length === 0) return [BLANK];
  return rows.map((row) => ({
    maxAmount: row.maxAmount === null ? "" : formatThb(parseMoney(row.maxAmount)),
    minTier: String(row.minTier),
    requiredApprovals: String(row.requiredApprovals),
  }));
}

const money = (value: string) => formatThb(parseMoney(value));

function describeRow(row: LimitRow): string {
  const range =
    row.maxAmount === null ? `${money(row.minAmount)} บาทขึ้นไป` : `${money(row.minAmount)} – ${money(row.maxAmount)} บาท`;
  const who = row.minTier === 0 ? "ผู้อนุมัติระดับใดก็ได้" : `ผู้อนุมัติระดับ ${row.minTier} ขึ้นไป`;
  return `${range} ต้องมี${who} จำนวน ${row.requiredApprovals} คน`;
}

export function LimitsEditor({ initialRows }: { initialRows: LimitRow[] }) {
  const router = useRouter();
  const [rows, setRows] = useState<EditableRow[]>(() => fromRows(initialRows).map((row) => ({ ...row, id: newRowId() })));
  const [error, setError] = useState<FieldError | null>(null);
  const [pendingRows, setPendingRows] = useState<LimitRow[] | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const containerRef = useRef<HTMLDivElement>(null);

  function update(id: number, patch: Partial<LimitInput>) {
    setRows((current) => current.map((row) => (row.id === id ? { ...row, ...patch } : row)));
    if (error?.id === id) setError(null);
  }

  function formatAmount(id: number, value: string) {
    try {
      const text = value.trim();
      if (text !== "") update(id, { maxAmount: money(text.replaceAll(",", "")) });
    } catch {
      // ค่าที่ยังไม่ถูกรูปแบบปล่อยไว้ให้ตรวจตอนกดบันทึก
    }
  }

  function addRange() {
    setRows((current) => {
      const last = current[current.length - 1];
      const tier = last && /^\d+$/.test(last.minTier.trim()) ? String(Number(last.minTier) + 1) : "1";
      return [...current, { id: newRowId(), maxAmount: "", minTier: tier, requiredApprovals: "1" }];
    });
    setError(null);
  }

  function removeRange(id: number) {
    setRows((current) => (current.length > 1 ? current.filter((row) => row.id !== id) : current));
    setError(null);
  }

  function requestSave() {
    setNotice(null);
    const built = buildLimitRows(rows);
    if (!built.ok) {
      const target = rows[built.index];
      if (target) setError({ id: target.id, field: built.field, message: built.message });
      focusFirstInvalidSoon(containerRef.current);
      return;
    }
    setError(null);
    setPendingRows(built.rows);
  }

  async function save(reason?: string) {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    try {
      const result = await saveLimitsAction({
        rows: rows.map(({ maxAmount, minTier, requiredApprovals }) => ({ maxAmount, minTier, requiredApprovals })),
        reason: reason ?? "",
      });
      setPendingRows(null);
      if (result.ok) {
        setNotice({ tone: "success", text: "บันทึกวงเงินอนุมัติใหม่แล้ว ใช้กับรายการที่สร้างหลังจากนี้" });
        router.refresh();
      } else {
        setNotice({ tone: "error", text: result.message });
      }
    } catch {
      setPendingRows(null);
      setNotice({ tone: "error", text: "เชื่อมต่อไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง" });
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  const fieldError = (id: number, field: LimitField) => (error?.id === id && error.field === field ? error.message : undefined);

  return (
    <div ref={containerRef}>
      {notice ? <Banner tone={notice.tone}>{notice.text}</Banner> : null}
      <div className={styles.ranges}>
        {rows.map((row, index) => {
          const isLast = index === rows.length - 1;
          const start = rangeStart(rows, index);
          return (
            <fieldset key={row.id} className={styles.range}>
              <legend>{`ช่วงที่ ${index + 1}`}</legend>
              <p className={styles.bounds}>
                ตั้งแต่ {start ?? "—"}
                {start === null ? " (กรอกช่วงก่อนหน้าให้ถูกต้องก่อน)" : " บาท"}
                {isLast ? " ขึ้นไป ไม่จำกัด" : ""}
              </p>
              {isLast ? null : (
                <TextField
                  label="ถึง (บาท)"
                  helper="ตัวเลขเท่านั้น เช่น 50,000.00 ช่วงถัดไปจะเริ่มต่อจากนี้ 0.01 บาท"
                  inputMode="decimal"
                  autoComplete="off"
                  value={row.maxAmount}
                  onChange={(e) => update(row.id, { maxAmount: e.target.value })}
                  onBlur={(e) => formatAmount(row.id, e.target.value)}
                  error={fieldError(row.id, "maxAmount")}
                />
              )}
              <TextField
                label="ระดับผู้อนุมัติขั้นต่ำ"
                helper="ผู้อนุมัติต้องมีระดับตั้งแต่เลขนี้ขึ้นไป (0 = ผู้อนุมัติระดับใดก็ได้)"
                inputMode="numeric"
                autoComplete="off"
                value={row.minTier}
                onChange={(e) => update(row.id, { minTier: e.target.value })}
                error={fieldError(row.id, "minTier")}
              />
              <TextField
                label="จำนวนผู้อนุมัติที่ต้องมี"
                helper="ผู้อนุมัติคนเดียวอนุมัติรายการเดียวกันซ้ำไม่ได้"
                inputMode="numeric"
                autoComplete="off"
                value={row.requiredApprovals}
                onChange={(e) => update(row.id, { requiredApprovals: e.target.value })}
                error={fieldError(row.id, "requiredApprovals")}
              />
              {rows.length > 1 ? (
                <div className={styles.remove}>
                  <Button variant="secondary" icon={Trash2} aria-label={`ลบช่วงที่ ${index + 1}`} onClick={() => removeRange(row.id)}>
                    ลบช่วง
                  </Button>
                </div>
              ) : null}
            </fieldset>
          );
        })}
      </div>
      <div className={styles.actions}>
        <Button variant="secondary" icon={Plus} onClick={addRange}>
          เพิ่มช่วง
        </Button>
        <Button icon={Save} onClick={requestSave}>
          บันทึกวงเงินใหม่
        </Button>
      </div>
      <ConfirmDialog
        open={pendingRows !== null}
        title="บันทึกวงเงินอนุมัติใหม่"
        confirmLabel="ยืนยันการบันทึก"
        requireReason
        pending={pending}
        onCancel={() => setPendingRows(null)}
        onConfirm={save}
      >
        <p>วงเงินใหม่ใช้กับรายการที่สร้างหลังจากนี้เท่านั้น รายการที่สร้างไปแล้วยังใช้เวอร์ชันเดิม</p>
        <ul className={styles.summary}>
          {(pendingRows ?? []).map((row, index) => (
            <li key={row.minAmount}>{`ช่วงที่ ${index + 1}: ${describeRow(row)}`}</li>
          ))}
        </ul>
      </ConfirmDialog>
    </div>
  );
}
