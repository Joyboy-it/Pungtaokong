import Link from "next/link";
import { withTransaction } from "@/lib/db";
import { approval } from "@/modules/approval";
import type { Action } from "@/modules/approval";
import { auction } from "@/modules/auction";
import { displayNames } from "@/modules/identity";
import { reversals } from "@/modules/reversals";
import { treasury } from "@/modules/treasury";
import { Banner } from "@/ui/Banner";
import { Card } from "@/ui/Card";
import { StatusBadge } from "@/ui/StatusBadge";
import { requirePageActor } from "../../../../guard";
import { BackLink } from "../../../BackLink";
import { HistoryList } from "../../../HistoryList";
import { ReversalCard } from "../../../ReversalCard";
import { money, thaiDay } from "../../../format";
import { orNotFound, requireId } from "../../access";
import { auctionActionSpecs } from "../../specs";
import styles from "../../auction.module.css";
import { ClearingActions } from "./ClearingActions";

const CLEARING = "cheque_clearing";

export default async function ClearingDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  requireId(id);
  const actor = await requirePageActor();

  const data = await orNotFound(() =>
    withTransaction(async (tx) => {
      const detail = await auction.cheques.getClearing(tx, actor, id);
      const steps = await approval.historyOf(tx, CLEARING, id);
      const requests = await reversals.list(tx, { sourceType: CLEARING, sourceId: id });
      const reversal = requests.at(-1) ?? null;
      const reversalSteps = reversal ? await approval.historyOf(tx, "reversal", reversal.id) : [];
      const names = await displayNames(tx, reversal ? [reversal.makerId] : []);
      const accounts = await treasury.listFinancialAccounts(tx, actor);
      return { detail, steps, reversal, reversalSteps, names, accounts };
    }),
  );
  const { detail, steps, reversal, reversalSteps, names, accounts } = data;

  const reversalClosed = !reversal || reversal.status === "rejected" || reversal.status === "cancelled";
  const specs = auctionActionSpecs({
    noun: "การเรียกเก็บเช็ค",
    path: "A",
    actor,
    record: detail,
    steps,
    canSubmit: true,
    canReverse: detail.status === "posted" && !detail.reversed && reversalClosed,
  });
  const accountName = accounts.find((a) => a.id === detail.financialAccountId)?.name ?? "ไม่ทราบบัญชี";
  const amountText = `${money(detail.amount)} บาท`;

  return (
    <>
      <BackLink href="/app/auction/cheques" />
      <h1>เรียกเก็บเช็คเลขที่ {detail.chequeNo}</h1>
      <p>
        <StatusBadge status={detail.status} round={detail.round} postedWord="เรียกเก็บแล้ว" />
      </p>
      {detail.reversed ? <Banner tone="warning">การเรียกเก็บนี้ถูกยกเลิกแล้ว เช็คกลับไปเป็นเช็คที่รอเรียกเก็บ</Banner> : null}

      <Card>
        <dl className={styles.summary}>
          <div className={styles.summaryRow}>
            <dt>เช็คเลขที่</dt>
            <dd>
              {detail.chequeNo} · {detail.bank}
            </dd>
          </div>
          <div className={styles.summaryRow}>
            <dt>การรับชำระ</dt>
            <dd>
              <Link href={`/app/auction/payments/${detail.paymentId}`}>ดูการรับชำระ</Link>
            </dd>
          </div>
          <div className={styles.summaryRow}>
            <dt>เงินเข้าบัญชี</dt>
            <dd>{accountName}</dd>
          </div>
          <div className={styles.summaryRow}>
            <dt>วันที่เงินเข้า</dt>
            <dd>{thaiDay(detail.clearedOn)}</dd>
          </div>
          <div className={styles.summaryRow}>
            <dt>ผู้บันทึก</dt>
            <dd>{detail.makerName}</dd>
          </div>
          <div className={styles.summaryRow}>
            <dt>ยอดเช็ค</dt>
            <dd className={styles.money}>{amountText}</dd>
          </div>
        </dl>
      </Card>

      <ClearingActions id={id} specs={specs} summary={`เช็คเลขที่ ${detail.chequeNo} ยอด ${amountText}`} />

      {reversal ? (
        <section className={styles.group}>
          <ReversalCard
            reversal={reversal}
            actor={actor}
            subject={`ของการเรียกเก็บเช็คเลขที่ ${detail.chequeNo}`}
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
