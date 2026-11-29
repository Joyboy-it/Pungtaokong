"use client";

import { Archive, Ban, Send } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { ContentStatus } from "@/modules/site-content/kinds";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { ConfirmDialog } from "@/ui/ConfirmDialog";
import { archiveItemAction, publishItemAction, rejectAnnouncementAction } from "../actions";
import styles from "../site.module.css";

type Dialog = "archive" | "reject" | null;

/** ปุ่มเผยแพร่ เลิกแสดง และไม่อนุมัติ ของผู้เผยแพร่ ผู้แก้ล่าสุดเผยแพร่เองไม่ได้ (ระบบตรวจซ้ำฝั่งเซิร์ฟเวอร์และฐานข้อมูล) */
export function ReviewPanel({
  kind,
  id,
  status,
  isLastEditor,
  reviewQueue,
  title,
}: {
  kind: string;
  id: string;
  status: ContentStatus;
  isLastEditor: boolean;
  reviewQueue: boolean;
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

  const canShow = status === "draft" || status === "archived";
  const publishLabel = reviewQueue && status === "draft" ? "อนุมัติและเผยแพร่" : status === "archived" ? "แสดงอีกครั้ง" : "เผยแพร่";

  return (
    <section className={styles.panel} aria-labelledby="review-heading">
      <h2 id="review-heading">การเผยแพร่</h2>
      {status === "published" ? <p>รายการนี้แสดงอยู่บนเว็บสาธารณะ ถ้าแก้ไขเนื้อหา รายการจะกลับเป็นฉบับร่างและหยุดแสดงจนกว่าจะเผยแพร่ใหม่</p> : null}
      {canShow && isLastEditor ? (
        <Banner tone="warning">คุณเป็นผู้แก้ไขล่าสุดของรายการนี้ จึงเผยแพร่เองไม่ได้ กรุณาให้ผู้เผยแพร่อีกคนตรวจและเผยแพร่</Banner>
      ) : null}
      {status === "rejected" ? <p>รายการนี้ไม่ได้รับอนุมัติ ผู้เขียนแก้ไขแล้วบันทึกเพื่อส่งตรวจใหม่ได้</p> : null}
      {error ? <Banner tone="error">{error}</Banner> : null}
      <div className={styles.actions}>
        {canShow ? (
          <Button icon={Send} pending={pending} disabled={isLastEditor} onClick={() => run(() => publishItemAction({ kind, id }))}>
            {publishLabel}
          </Button>
        ) : null}
        {reviewQueue && status === "draft" ? (
          <Button variant="secondary" icon={Ban} disabled={pending || isLastEditor} onClick={() => setDialog("reject")}>
            ไม่อนุมัติ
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
        <p>รายการจะหายจากหน้าเว็บทันที ข้อมูลและประวัติยังอยู่ครบ และเผยแพร่ใหม่ได้ภายหลัง</p>
      </ConfirmDialog>
      <ConfirmDialog
        open={dialog === "reject"}
        title={`ไม่อนุมัติ ${title}`}
        confirmLabel="ยืนยันการไม่อนุมัติ"
        requireReason
        pending={pending}
        onCancel={() => setDialog(null)}
        onConfirm={(reason) => run(() => rejectAnnouncementAction({ id, reason: reason ?? "" }))}
      >
        <p>เหตุผลจะแสดงให้ผู้เขียนเห็น เพื่อแก้ไขแล้วส่งตรวจใหม่</p>
      </ConfirmDialog>
    </section>
  );
}
