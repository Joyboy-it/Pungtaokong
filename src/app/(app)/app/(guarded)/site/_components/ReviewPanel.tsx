"use client";

import { Archive, Send, ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { ContentStatus } from "@/modules/site-content/kinds";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { ConfirmDialog } from "@/ui/ConfirmDialog";
import { archiveItemAction, publishItemAction } from "../actions";
import styles from "../site.module.css";

type Dialog = "archive" | null;

/** ปุ่มเผยแพร่และเลิกแสดงของผู้เผยแพร่ ผู้แก้ล่าสุดเผยแพร่เองไม่ได้ (ระบบตรวจซ้ำฝั่งเซิร์ฟเวอร์และฐานข้อมูล) */
export function ReviewPanel({
  kind,
  id,
  status,
  hasDraft = false,
  isLastEditor,
  title,
}: {
  kind: string;
  id: string;
  status: ContentStatus;
  /** รายการที่แสดงอยู่มีฉบับแก้ไขรอเผยแพร่ */
  hasDraft?: boolean;
  /** ผู้แก้ล่าสุด (ของฉบับแก้ไขถ้ามี) คือผู้ใช้นี้ */
  isLastEditor: boolean;
  title: string;
}) {
  const router = useRouter();
  const [dialog, setDialog] = useState<Dialog>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);

  async function run(work: () => Promise<{ ok: true } | { ok: false; message: string }>) {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setError(null);
    try {
      const result = await work();
      setDialog(null);
      if (result.ok) router.refresh();
      else setError(result.message);
    } catch {
      setDialog(null);
      setError("เชื่อมต่อไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง");
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  const pendingEdit = status === "published" && hasDraft;
  const canShow = status === "draft" || status === "archived" || pendingEdit;
  const publishLabel = pendingEdit
    ? "เผยแพร่ฉบับแก้ไข"
    : status === "archived"
      ? "แสดงอีกครั้ง"
      : "เผยแพร่";

  return (
    <section className={styles.panel} aria-labelledby="review-heading">
      <div className={styles.panelHeader}>
        <h2 id="review-heading">
          <ShieldCheck size={18} strokeWidth={2} aria-hidden="true" />
          การเผยแพร่
        </h2>
        <span className={styles.badge} data-status={pendingEdit ? "draft" : status}>
          {pendingEdit ? "มีฉบับแก้ไข" : status === "published" ? "ออนไลน์" : status === "archived" ? "ปิดการแสดง" : "ฉบับร่าง"}
        </span>
      </div>
      {status === "published" ? (
        <p>
          {hasDraft
            ? "รายการนี้แสดงอยู่บนเว็บสาธารณะ และมีฉบับแก้ไขรอเผยแพร่ เว็บยังแสดงฉบับเดิมจนกว่าจะเผยแพร่ฉบับแก้ไข"
            : "รายการนี้แสดงอยู่บนเว็บสาธารณะ การแก้ไขเนื้อหาจะบันทึกเป็นฉบับแก้ไขที่ต้องให้ผู้เผยแพร่อีกคนเผยแพร่"}
        </p>
      ) : null}
      {canShow && isLastEditor ? (
        <Banner tone="warning">
          {pendingEdit
            ? "คุณเป็นผู้แก้ไขล่าสุดของฉบับแก้ไขนี้ จึงเผยแพร่เองไม่ได้ กรุณาให้ผู้เผยแพร่อีกคนตรวจและเผยแพร่"
            : "คุณเป็นผู้แก้ไขล่าสุดของรายการนี้ จึงเผยแพร่เองไม่ได้ กรุณาให้ผู้เผยแพร่อีกคนตรวจและเผยแพร่"}
        </Banner>
      ) : null}
      {error ? <Banner tone="error">{error}</Banner> : null}
      <div className={styles.actions}>
        {canShow ? (
          <Button icon={Send} pending={pending} disabled={isLastEditor} onClick={() => run(() => publishItemAction({ kind, id }))}>
            {publishLabel}
          </Button>
        ) : null}
        {status === "published" ? (
          <Button variant="secondary" icon={Archive} disabled={pending} onClick={() => setDialog("archive")}>
            เลิกแสดง
          </Button>
        ) : null}
      </div>
      <ConfirmDialog
        open={dialog === "archive"}
        title={`เลิกแสดง ${title} จากเว็บสาธารณะ`}
        confirmLabel="ยืนยันการเลิกแสดง"
        pending={pending}
        onCancel={() => setDialog(null)}
        onConfirm={() => run(() => archiveItemAction({ kind, id }))}
      >
        <p>
          รายการจะหายจากหน้าเว็บทันที ข้อมูลและประวัติยังอยู่ครบ และเผยแพร่ใหม่ได้ภายหลัง
          {hasDraft ? " ฉบับแก้ไขที่รอเผยแพร่จะถูกเก็บไว้กับรายการ และผู้เผยแพร่ต้องเป็นคนอื่นที่ไม่ใช่ผู้แก้ฉบับแก้ไขนั้น" : ""}
        </p>
      </ConfirmDialog>
    </section>
  );
}
