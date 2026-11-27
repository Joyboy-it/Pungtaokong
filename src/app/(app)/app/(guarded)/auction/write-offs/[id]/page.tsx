import { Pencil } from "lucide-react";
import Link from "next/link";
import { withTransaction } from "@/lib/db";
import { approval } from "@/modules/approval";
import type { Action } from "@/modules/approval";
import { auction } from "@/modules/auction";
import { can, displayNames } from "@/modules/identity";
import { reversals } from "@/modules/reversals";
import { Banner } from "@/ui/Banner";
import { Card } from "@/ui/Card";
import { LinkButton } from "@/ui/LinkButton";
import { StatusBadge } from "@/ui/StatusBadge";
import { requirePageActor } from "../../../../guard";
import { BackLink } from "../../../BackLink";
import { HistoryList } from "../../../HistoryList";
import { ReversalCard } from "../../../ReversalCard";
import { money } from "../../../format";
import { orNotFound, requireId } from "../../access";
import { auctionActionSpecs } from "../../specs";
import styles from "../../auction.module.css";
import { WriteOffActions } from "./WriteOffActions";

const WRITE_OFF = "auction_write_off";

export default async function WriteOffDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  requireId(id);
  const actor = await requirePageActor();

  const data = await orNotFound(() =>
    withTransaction(async (tx) => {
      const detail = await auction.writeOffs.get(tx, actor, id);
      const steps = await approval.historyOf(tx, WRITE_OFF, id);
      const requests = await reversals.list(tx, { sourceType: WRITE_OFF, sourceId: id });
      const reversal = requests.at(-1) ?? null;
      const reversalSteps = reversal ? await approval.historyOf(tx, "reversal", reversal.id) : [];
      const names = await displayNames(tx, reversal ? [reversal.makerId] : []);
      return { detail, steps, reversal, reversalSteps, names };
    }),
  );
  const { detail, steps, reversal, reversalSteps, names } = data;

  const reversalClosed = !reversal || reversal.status === "rejected" || reversal.status === "cancelled";
  const specs = auctionActionSpecs({
    noun: "การตัดหนี้สูญ",
    path: "B",
    actor,
    record: detail,
    steps,
    canSubmit: true,
    canReverse: detail.status === "posted" && !detail.reversed && reversalClosed,
  });
  const own = detail.makerId === actor.id;

  return (
    <>
      <BackLink href={`/app/auction/sales/${detail.saleId}`} />
      <h1>ตัดหนี้สูญ {detail.bidderName}</h1>
      <p>
        <StatusBadge status={detail.status} round={detail.round} postedWord="ตัดหนี้แล้ว" />
      </p>
      {detail.reversed ? <Banner tone="warning">การตัดหนี้สูญนี้ถูกยกเลิกแล้ว ยอดกลับมาเป็นลูกหนี้ตามเดิม</Banner> : null}

      <Card>
        <dl className={styles.summary}>
          {detail.docNumber ? (
            <div className={styles.summaryRow}>
              <dt>เลขที่เอกสาร</dt>
              <dd>{detail.docNumber}</dd>
            </div>
          ) : null}
          <div className={styles.summaryRow}>
            <dt>ยอดขายที่ตัดหนี้</dt>
            <dd>
              <Link href={`/app/auction/sales/${detail.saleId}`}>{detail.saleDocNumber ?? "ดูยอดขาย"}</Link>
            </dd>
          </div>
          <div className={styles.summaryRow}>
            <dt>ผู้ประมูล</dt>
            <dd>{detail.bidderName}</dd>
          </div>
          <div className={styles.summaryRow}>
            <dt>เหตุผล</dt>
            <dd>{detail.reason}</dd>
          </div>
          <div className={styles.summaryRow}>
            <dt>ผู้บันทึก</dt>
            <dd>{detail.makerName}</dd>
          </div>
          <div className={styles.summaryRow}>
            <dt>ยอดที่ตัด</dt>
            <dd className={styles.money}>{money(detail.amount)} บาท</dd>
          </div>
        </dl>
      </Card>

      {detail.status === "draft" && own && can(actor, "record.create") ? (
        <div className={styles.actions}>
          <LinkButton href={`/app/auction/write-offs/${id}/edit`} icon={Pencil} variant="secondary">
            แก้ไขร่าง
          </LinkButton>
        </div>
      ) : null}
      <WriteOffActions id={id} specs={specs} summary={`ของ ${detail.bidderName} ยอด ${money(detail.amount)} บาท`} />

      {reversal ? (
        <section className={styles.group}>
          <ReversalCard
            reversal={reversal}
            actor={actor}
            subject={`ของการตัดหนี้สูญ ${detail.bidderName}`}
            makerName={names.get(reversal.makerId) ?? "ไม่ทราบชื่อ"}
            steps={reversalSteps}
          />
        </section>
      ) : null}

      <section className={styles.group}>
        <h2>ประวัติการดำเนินการ</h2>
        <HistoryList
          entries={detail.history.map((h) => ({ actorName: h.actorName, action: h.action as Action, at: h.at, reason: h.reason }))}
        />
      </section>
    </>
  );
}
