import { Pencil, ReceiptText } from "lucide-react";
import Link from "next/link";
import { withTransaction } from "@/lib/db";
import { approval } from "@/modules/approval";
import type { Action } from "@/modules/approval";
import { auction } from "@/modules/auction";
import { can, displayNames } from "@/modules/identity";
import { reversals } from "@/modules/reversals";
import { treasury } from "@/modules/treasury";
import { AttachmentGrid } from "@/ui/AttachmentGrid";
import { Banner } from "@/ui/Banner";
import { Card } from "@/ui/Card";
import { LinkButton } from "@/ui/LinkButton";
import { StatusBadge } from "@/ui/StatusBadge";
import { requirePageActor } from "../../../../guard";
import { BackLink } from "../../../BackLink";
import { HistoryList } from "../../../HistoryList";
import { ReversalCard } from "../../../ReversalCard";
import { money, thaiDay } from "../../../format";
import { orNotFound, requireId } from "../../access";
import { PAYMENT_METHOD_LABEL } from "../../labels";
import { auctionActionSpecs } from "../../specs";
import styles from "../../auction.module.css";
import { PaymentActions } from "./PaymentActions";

const PAYMENT = "auction_payment";

export default async function PaymentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  requireId(id);
  const actor = await requirePageActor();

  const data = await orNotFound(() =>
    withTransaction(async (tx) => {
      const detail = await auction.payments.get(tx, actor, id);
      const steps = await approval.historyOf(tx, PAYMENT, id);
      const requests = await reversals.list(tx, { sourceType: PAYMENT, sourceId: id });
      const reversal = requests.at(-1) ?? null;
      const reversalSteps = reversal ? await approval.historyOf(tx, "reversal", reversal.id) : [];
      const names = await displayNames(tx, reversal ? [reversal.makerId] : []);
      const accounts = detail.financialAccountId ? await treasury.listFinancialAccounts(tx, actor) : [];
      return { detail, steps, reversal, reversalSteps, names, accounts };
    }),
  );
  const { detail, steps, reversal, reversalSteps, names, accounts } = data;

  const reversalClosed = !reversal || reversal.status === "rejected" || reversal.status === "cancelled";
  const posted = detail.status === "posted";
  const specs = auctionActionSpecs({
    noun: "การรับชำระ",
    path: "A",
    actor,
    record: detail,
    steps,
    canSubmit: true,
    canReverse: posted && !detail.reversed && reversalClosed,
  });
  const own = detail.makerId === actor.id;
  const accountName = accounts.find((a) => a.id === detail.financialAccountId)?.name ?? null;
  const amountText = detail.amount ? `${money(detail.amount)} บาท` : "ยังไม่ระบุ";
  const files = detail.files.map((f) => ({ id: f.id, fileName: f.fileName, kind: f.kind, size: f.size, removed: f.removedAt !== null }));

  return (
    <>
      <BackLink href={`/app/auction/sales/${detail.saleId}`} />
      <h1>รับชำระ {detail.bidderName}</h1>
      <p>
        <StatusBadge status={detail.status} round={detail.round} postedWord="รับเงินแล้ว" />
      </p>
      {detail.reversed ? <Banner tone="warning">การรับชำระนี้ถูกยกเลิกแล้ว ยอดกลับมาเป็นหนี้ค้างชำระตามเดิม และใบรับเงินใช้ไม่ได้</Banner> : null}

      <Card>
        <dl className={styles.summary}>
          {detail.docNumber ? (
            <div className={styles.summaryRow}>
              <dt>เลขที่ใบรับเงิน</dt>
              <dd>{detail.docNumber}</dd>
            </div>
          ) : null}
          <div className={styles.summaryRow}>
            <dt>ยอดขาย</dt>
            <dd>
              <Link href={`/app/auction/sales/${detail.saleId}`}>{detail.saleDocNumber ?? "ดูยอดขาย"}</Link>
            </dd>
          </div>
          <div className={styles.summaryRow}>
            <dt>ผู้ประมูล</dt>
            <dd>{detail.bidderName}</dd>
          </div>
          <div className={styles.summaryRow}>
            <dt>วันที่รับเงิน</dt>
            <dd>{detail.paidOn ? thaiDay(detail.paidOn) : "ยังไม่ระบุ"}</dd>
          </div>
          <div className={styles.summaryRow}>
            <dt>วิธีรับเงิน</dt>
            <dd>{detail.method ? PAYMENT_METHOD_LABEL[detail.method] : "ยังไม่ระบุ"}</dd>
          </div>
          {accountName ? (
            <div className={styles.summaryRow}>
              <dt>บัญชีที่รับเงิน</dt>
              <dd>{accountName}</dd>
            </div>
          ) : null}
          {detail.method === "cheque" ? (
            <>
              <div className={styles.summaryRow}>
                <dt>เลขที่เช็ค</dt>
                <dd>{detail.chequeNo ?? "ยังไม่ระบุ"}</dd>
              </div>
              <div className={styles.summaryRow}>
                <dt>ธนาคารที่ออกเช็ค</dt>
                <dd>{detail.chequeBank ?? "ยังไม่ระบุ"}</dd>
              </div>
              <div className={styles.summaryRow}>
                <dt>วันที่บนเช็ค</dt>
                <dd>{detail.chequeDate ? thaiDay(detail.chequeDate) : "ยังไม่ระบุ"}</dd>
              </div>
            </>
          ) : null}
          {detail.note ? (
            <div className={styles.summaryRow}>
              <dt>หมายเหตุ</dt>
              <dd>{detail.note}</dd>
            </div>
          ) : null}
          <div className={styles.summaryRow}>
            <dt>ผู้บันทึก</dt>
            <dd>{detail.makerName}</dd>
          </div>
          <div className={styles.summaryRow}>
            <dt>ยอดที่รับ</dt>
            <dd className={styles.money}>{amountText}</dd>
          </div>
        </dl>
      </Card>

      {files.length > 0 ? (
        <section className={styles.group}>
          <h2>หลักฐานการรับเงิน</h2>
          <AttachmentGrid files={files} viewHref={(documentId) => `/app/auction/payments/${id}/proof/${documentId}`} />
        </section>
      ) : null}

      <div className={styles.actions}>
        {detail.status === "draft" && own && can(actor, "record.create") ? (
          <LinkButton href={`/app/auction/payments/${id}/edit`} icon={Pencil} variant="secondary">
            แก้ไขร่าง
          </LinkButton>
        ) : null}
        {posted && !detail.reversed ? (
          <LinkButton href={`/app/auction/receipts/${id}`} icon={ReceiptText}>
            ดูใบรับเงิน
          </LinkButton>
        ) : null}
      </div>
      <PaymentActions id={id} specs={specs} summary={`ของ ${detail.bidderName} ยอด ${amountText}`} />

      {reversal ? (
        <section className={styles.group}>
          <ReversalCard
            reversal={reversal}
            actor={actor}
            subject={`ของการรับชำระ ${detail.bidderName}`}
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
