"use client";

import { Ban, BookCheck, CheckCheck, CircleCheck, Undo2, XCircle } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { ConfirmDialog } from "@/ui/ConfirmDialog";
import { actOnOpeningAction, requestOpeningReversalAction } from "./actions";
import styles from "../treasury.module.css";

export type OpeningActionKind = "review" | "approve" | "sendBack" | "reject" | "cancel" | "post" | "reverse";

export type OpeningActionSpec = {
  action: OpeningActionKind;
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

const ICONS: Record<OpeningActionKind, LucideIcon> = {
  review: CheckCheck,
  approve: CircleCheck,
  sendBack: Undo2,
  reject: XCircle,
  cancel: Ban,
  post: BookCheck,
  reverse: Undo2,
};

type Props = {
  id: string;
  specs: OpeningActionSpec[];
  /** สรุปที่กล่องยืนยันต้องกล่าวซ้ำ เช่น "ของบัญชี ออมทรัพย์ รวม 12,500.00 บาท" */
  summary: string;
};

export function OpeningActions({ id, specs, summary }: Props) {
  const router = useRouter();
  const [active, setActive] = useState<OpeningActionSpec | null>(null);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const busy = useRef(false);

  async function confirm(reason?: string) {
    if (!active || busy.current) return;
    busy.current = true;
    setPending(true);
    try {
      const result =
        active.action === "reverse"
          ? await requestOpeningReversalAction({ id, reason: reason ?? "" })
          : await actOnOpeningAction({ id, action: active.action, ...(reason ? { reason } : {}) });
      const done = active.done;
      setActive(null);
      if (result.ok) {
        setNotice({ tone: "success", text: done });
        router.refresh();
      } else {
        setNotice({ tone: "error", text: result.message });
      }
    } catch {
      setActive(null);
      setNotice({ tone: "error", text: "เชื่อมต่อไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง" });
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return (
    <>
      {notice ? <Banner tone={notice.tone}>{notice.text}</Banner> : null}
      <div className={styles.actions}>
        {specs.map((spec) => (
          <Button
            key={spec.action}
            variant={spec.variant ?? "primary"}
            icon={ICONS[spec.action]}
            onClick={() => {
              setNotice(null);
              setActive(spec);
            }}
          >
            {spec.label}
          </Button>
        ))}
      </div>
      <ConfirmDialog
        key={active?.action ?? "none"}
        open={active !== null}
        title={active ? `${active.question} ${summary}` : ""}
        confirmLabel={active?.confirmLabel ?? ""}
        requireReason={active?.reason ?? false}
        pending={pending}
        onCancel={() => setActive(null)}
        onConfirm={confirm}
      />
    </>
  );
}
