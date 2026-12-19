import { ArrowRight, CalendarDays, FileText, Pencil, UserRound } from "lucide-react";
import { notFound } from "next/navigation";
import { z } from "zod";
import { withTransaction } from "@/lib/db";
import { approval } from "@/modules/approval";
import { can, displayNames } from "@/modules/identity";
import { reversals } from "@/modules/reversals";
import { TRANSFER, treasury } from "@/modules/treasury";
import { AttachmentGrid } from "@/ui/AttachmentGrid";
import { Card } from "@/ui/Card";
import { LinkButton } from "@/ui/LinkButton";
import { StatusBadge } from "@/ui/StatusBadge";
import { requirePageActor } from "../../../../guard";
import { HistoryList } from "../../../HistoryList";
import { PageHead } from "../../../PageHead";
import { ReversalCard } from "../../../ReversalCard";
import { money, thaiDay } from "../../../format";
import { TransferActions } from "../TransferActions";
import { transferActionSpecs } from "../specs";
import styles from "../transfers.module.css";

export default async function TransferDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const actor = await requirePageActor();

  const data = await withTransaction(async (tx) => {
    const detail = await treasury.transfers.get(tx, actor, id);
    if (!detail) return null;
    const [accounts, history, proofs, requests] = await Promise.all([
      treasury.listFinancialAccounts(tx, actor),
      approval.historyOf(tx, TRANSFER, id),
      treasury.transfers.listProofs(tx, actor, id, true),
      reversals.list(tx, { sourceType: TRANSFER, sourceId: id }),
    ]);
    const reversal = requests.at(-1) ?? null;
    const reversalSteps = reversal ? await approval.historyOf(tx, "reversal", reversal.id) : [];
    const names = await displayNames(tx, [
      detail.makerId,
      ...history.map((h) => h.actorId),
      ...(reversal ? [reversal.makerId] : []),
    ]);
    return { detail, accounts, history, proofs, names, reversal, reversalSteps };
  });
  if (!data) notFound();

  const { detail, accounts, history, proofs, names, reversal, reversalSteps } = data;
  const reversalClosed = !reversal || reversal.status === "rejected" || reversal.status === "cancelled";
  const fromName = accounts.find((a) => a.id === detail.fromAccountId)?.name ?? "บัญชีต้นทาง";
  const toName = accounts.find((a) => a.id === detail.toAccountId)?.name ?? "บัญชีปลายทาง";
  const amountText = detail.amount ? `${money(detail.amount)} บาท` : "ยังไม่ได้ระบุ";
  const specs = transferActionSpecs(actor, detail).filter((s) => s.action !== "reverse" || reversalClosed);
  const editable = detail.status === "draft" && detail.makerId === actor.id && can(actor, "record.create");

  return (
    <div className={styles.stack}>
      <PageHead
        backHref="/app/treasury"
        title={`โอนเงิน ${fromName} → ${toName}`}
        description="การย้ายเงินระหว่างบัญชีเงินของมูลนิธิ ไม่นับเป็นรายรับหรือรายจ่าย"
        action={<StatusBadge status={detail.status} round={detail.round} postedWord="โอนแล้ว" />}
      />

      <Card>
        <div className={styles.hero}>
          <p className={styles.heroLabel}>จำนวนเงินที่โอน</p>
          <p className={styles.heroAmount}>{amountText}</p>
          {detail.docNumber ? <p className={styles.heroDoc}>เลขที่เอกสาร {detail.docNumber}</p> : null}
        </div>

        <div className={styles.routeStrip} aria-label="เส้นทางการโอนเงิน">
          <div className={styles.routeNode}>
            <span className={styles.routeTag}>บัญชีต้นทาง (โอนออก)</span>
            <span className={styles.routeName}>{fromName}</span>
          </div>
          <span className={styles.routeArrow} aria-hidden="true">
            <ArrowRight size={18} strokeWidth={2} />
          </span>
          <div className={styles.routeNode}>
            <span className={styles.routeTag}>บัญชีปลายทาง (รับโอน)</span>
            <span className={styles.routeName}>{toName}</span>
          </div>
        </div>

        <dl className={styles.facts}>
          <div className={styles.fact}>
            <dt>
              <CalendarDays size={20} aria-hidden="true" />
              วันที่โอน
            </dt>
            <dd>{detail.transferredOn ? thaiDay(detail.transferredOn) : "ยังไม่ได้ระบุ"}</dd>
          </div>
          <div className={styles.fact}>
            <dt>
              <UserRound size={20} aria-hidden="true" />
              ผู้บันทึก
            </dt>
            <dd>{names.get(detail.makerId) ?? "ไม่ทราบชื่อ"}</dd>
          </div>
          {detail.note ? (
            <div className={styles.fact}>
              <dt>
                <FileText size={20} aria-hidden="true" />
                หมายเหตุ / อ้างอิงมติ
              </dt>
              <dd>{detail.note}</dd>
            </div>
          ) : null}
        </dl>
      </Card>

      <Card>
        <h2 className={styles.sectionTitle}>สลิป / หลักฐานการโอน</h2>
        <AttachmentGrid
          files={proofs.map((p) => ({
            id: p.id,
            fileName: p.fileName,
            kind: p.kind,
            size: p.size,
            removed: p.removedAt !== null,
          }))}
          viewHref={(docId) => `/app/treasury/transfers/${id}/proof/${docId}`}
        />
      </Card>

      {editable ? (
        <div className={styles.formActions}>
          <LinkButton href={`/app/treasury/transfers/${id}/edit`} icon={Pencil}>
            แก้ไขร่าง / แนบสลิป
          </LinkButton>
        </div>
      ) : null}

      <TransferActions
        id={id}
        specs={specs}
        summary={`จากบัญชี ${fromName} ไป ${toName} จำนวน ${amountText}`}
      />

      {reversal ? (
        <section>
          <ReversalCard
            reversal={reversal}
            actor={actor}
            subject={`รายการโอนเงิน ${fromName} → ${toName}`}
            makerName={names.get(reversal.makerId) ?? "ไม่ทราบชื่อ"}
            steps={reversalSteps}
          />
        </section>
      ) : null}

      <section>
        <h2 className={styles.sectionTitle}>ประวัติการดำเนินการ</h2>
        <HistoryList
          entries={history.map((h) => ({
            actorName: names.get(h.actorId) ?? "ไม่ทราบชื่อ",
            action: h.action,
            at: h.at,
            reason: h.reason,
          }))}
        />
      </section>
    </div>
  );
}
