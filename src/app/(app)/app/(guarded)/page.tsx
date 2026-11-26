import { headers } from "next/headers";
import { withTransaction } from "@/lib/db";
import { formatThaiDate } from "@/lib/time";
import { approval } from "@/modules/approval";
import { can } from "@/modules/identity";
import { requireSession } from "@/modules/identity/server";
import { Card } from "@/ui/Card";
import { requirePageActor } from "../guard";
import styles from "./home.module.css";

export default async function HomePage() {
  const actor = await requirePageActor();
  const { name } = await requireSession(await headers());

  const counts = await withTransaction(async (tx) => ({
    review: can(actor, "record.review") ? (await approval.listByStatus(tx, "pending_review")).length : null,
    approval: can(actor, "record.approve") ? (await approval.listByStatus(tx, "pending_approval")).length : null,
  }));

  return (
    <>
      <h1>สวัสดี {name}</h1>
      <p>วันนี้ {formatThaiDate(new Date())}</p>
      <Card>
        <h2>งานที่ต้องทำ</h2>
        {counts.review === null && counts.approval === null ? <p>ยังไม่มีงานที่ต้องทำ</p> : null}
        {counts.review !== null ? (
          <p className={styles.task}>
            รอตรวจสอบ <strong className="numeric">{counts.review}</strong> รายการ
          </p>
        ) : null}
        {counts.approval !== null ? (
          <p className={styles.task}>
            รออนุมัติ <strong className="numeric">{counts.approval}</strong> รายการ
          </p>
        ) : null}
      </Card>
    </>
  );
}
