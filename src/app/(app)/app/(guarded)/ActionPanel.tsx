"use client";

import { Ban, BookCheck, CheckCheck, CircleCheck, Undo2, UserX, XCircle } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { ConfirmDialog } from "@/ui/ConfirmDialog";
import styles from "./action-panel.module.css";

export type ActionSpec<K extends string> = {
  action: K;
  /** ข้อความบนปุ่ม (คำกริยา) */
  label: string;
  /** ประโยคแรกของกล่องยืนยัน บอกการกระทำเต็ม เช่น "อนุมัติยอดยกมา" */
  question: string;
  confirmLabel: string;
  /** ข้อความแจ้งเมื่อสำเร็จ */
  done: string;
  reason?: boolean;
  variant?: "primary" | "secondary" | "destructive";
};

const ICONS: Record<string, LucideIcon> = {
  review: CheckCheck,
  approve: CircleCheck,
  sendBack: Undo2,
  reject: XCircle,
  cancel: Ban,
  post: BookCheck,
  reverse: Undo2,
  anonymize: UserX,
};

type Props<K extends string> = {
  specs: ActionSpec<K>[];
  /** สรุปที่กล่องยืนยันต้องกล่าวซ้ำ เช่น "ของบัญชี ออมทรัพย์ รวม 12,500.00 บาท" */
  summary: string;
  /** ทำคำสั่งที่เลือก (ฟังก์ชันของฝั่งไคลเอนต์ที่เรียก server action) */
  run: (action: K, reason?: string) => Promise<{ ok: true } | { ok: false; message: string }>;
};

/**
 * ปุ่มดำเนินการตามสถานะ: ทุกปุ่มผ่านกล่องยืนยันที่กล่าวซ้ำการกระทำและยอด ผลลัพธ์เป็นข้อความถาวร (ไม่ใช่ toast)
 * ใช้ร่วมกันระหว่างยอดยกมาและรายจ่าย
 */
export function ActionPanel<K extends string>({ specs, summary, run }: Props<K>) {
  const router = useRouter();
  const [active, setActive] = useState<ActionSpec<K> | null>(null);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  /** ข้อผิดพลาดแสดงในกล่องยืนยันที่ยังเปิดอยู่ เพื่อให้เหตุผลที่พิมพ์ไว้ไม่หาย */
  const [failure, setFailure] = useState<string | null>(null);
  const busy = useRef(false);

  async function confirm(reason?: string) {
    if (!active || busy.current) return;
    busy.current = true;
    setPending(true);
    setFailure(null);
    try {
      const result = await run(active.action, reason);
      if (result.ok) {
        setNotice(active.done);
        setActive(null);
        router.refresh();
      } else {
        setFailure(result.message);
      }
    } catch {
      setFailure("เชื่อมต่อไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง");
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return (
    <>
      {notice ? <Banner tone="success">{notice}</Banner> : null}
      {specs.length > 0 ? (
        <div className={styles.actions}>
          {specs.map((spec) => (
            <Button
              key={spec.action}
              variant={spec.variant ?? "primary"}
              icon={ICONS[spec.action] ?? CircleCheck}
              onClick={() => {
                setNotice(null);
                setFailure(null);
                setActive(spec);
              }}
            >
              {spec.label}
            </Button>
          ))}
        </div>
      ) : null}
      <ConfirmDialog
        key={active?.action ?? "none"}
        open={active !== null}
        title={active ? `${active.question} ${summary}` : ""}
        confirmLabel={active?.confirmLabel ?? ""}
        requireReason={active?.reason ?? false}
        pending={pending}
        onCancel={() => setActive(null)}
        onConfirm={confirm}
      >
        {failure ? <Banner tone="error">{failure}</Banner> : null}
      </ConfirmDialog>
    </>
  );
}
