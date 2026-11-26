import { Pencil } from "lucide-react";
import { notFound } from "next/navigation";
import { z } from "zod";
import { withTransaction } from "@/lib/db";
import { approval } from "@/modules/approval";
import { can, displayNames } from "@/modules/identity";
import { reversals } from "@/modules/reversals";
import { treasury } from "@/modules/treasury";
import { Card } from "@/ui/Card";
import { LinkButton } from "@/ui/LinkButton";
import { StatusBadge } from "@/ui/StatusBadge";
import { requirePageActor } from "../../../../guard";
import { BackLink } from "../../../BackLink";
import { HistoryList } from "../../../HistoryList";
import { ReversalCard } from "../../../ReversalCard";
import { money, thaiDay } from "../../../format";
import { GENERAL_FUND, openingTotal } from "../../labels";
import styles from "../../treasury.module.css";
import { OpeningActions } from "../OpeningActions";
import { openingActionSpecs } from "../specs";

export default async function OpeningDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const actor = await requirePageActor();

  const data = await withTransaction(async (tx) => {
    const detail = await treasury.openingBalances.get(tx, actor, id);
    if (!detail) return null;
    const [accounts, purposes, history] = await Promise.all([
      treasury.listFinancialAccounts(tx, actor),
      treasury.listPurposes(tx, actor),
      approval.historyOf(tx, "opening_balance", id),
    ]);
    const requests = await reversals.list(tx, { sourceType: "opening_balance", sourceId: id });
    const reversal = requests.at(-1) ?? null;
    const reversalSteps = reversal ? await approval.historyOf(tx, "reversal", reversal.id) : [];
    const names = await displayNames(tx, [detail.makerId, ...history.map((h) => h.actorId), ...(reversal ? [reversal.makerId] : [])]);
    return { detail, accounts, purposes, history, names, reversal, reversalSteps };
  });
  if (!data) notFound();

  const { detail, accounts, purposes, history, names, reversal, reversalSteps } = data;
  const reversalClosed = !reversal || reversal.status === "rejected" || reversal.status === "cancelled";
  const accountName = accounts.find((a) => a.id === detail.financialAccountId)?.name ?? "บัญชีเงิน";
  const purposeNames = new Map(purposes.map((p) => [p.id, p.name]));
  const total = money(openingTotal(detail.lines));
  const specs = openingActionSpecs(actor, detail, history).filter((s) => s.action !== "reverse" || reversalClosed);
  const editable = detail.status === "draft" && detail.makerId === actor.id && can(actor, "record.create");

  return (
    <>
      <BackLink href="/app/treasury" />
      <h1>ยอดยกมา {accountName}</h1>
      <p>
        <StatusBadge status={detail.status} round={detail.round} postedWord="บันทึกแล้ว" />
      </p>
      <Card>
        <dl className={styles.summary}>
          <div className={styles.summaryRow}>
            <dt>บัญชีเงิน</dt>
            <dd>{accountName}</dd>
          </div>
          <div className={styles.summaryRow}>
            <dt>ยอดยกมา ณ วันที่</dt>
            <dd>{detail.asOf ? thaiDay(detail.asOf) : "ยังไม่ได้ระบุ"}</dd>
          </div>
          {detail.docNumber ? (
            <div className={styles.summaryRow}>
              <dt>เลขที่เอกสาร</dt>
              <dd>{detail.docNumber}</dd>
            </div>
          ) : null}
          <div className={styles.summaryRow}>
            <dt>ผู้บันทึก</dt>
            <dd>{names.get(detail.makerId) ?? "ไม่ทราบชื่อ"}</dd>
          </div>
          {detail.lines.map((line) => (
            <div key={line.purposeId ?? "general"} className={styles.summaryRow}>
              <dt>{line.purposeId ? (purposeNames.get(line.purposeId) ?? "วัตถุประสงค์") : GENERAL_FUND}</dt>
              <dd className={styles.amount}>{money(line.amount)} บาท</dd>
            </div>
          ))}
          <div className={styles.summaryRow}>
            <dt>รวมทั้งหมด</dt>
            <dd className={styles.money}>{total} บาท</dd>
          </div>
        </dl>
      </Card>

      {editable ? (
        <div className={styles.actions}>
          <LinkButton href={`/app/treasury/opening/${id}/edit`} icon={Pencil}>
            แก้ไขร่าง
          </LinkButton>
        </div>
      ) : null}
      <OpeningActions id={id} specs={specs} summary={`ของบัญชี ${accountName} รวม ${total} บาท`} />

      {reversal ? (
        <section className={styles.group}>
          <ReversalCard
            reversal={reversal}
            actor={actor}
            subject={`ของยอดยกมาบัญชี ${accountName}`}
            makerName={names.get(reversal.makerId) ?? "ไม่ทราบชื่อ"}
            steps={reversalSteps}
          />
        </section>
      ) : null}

      <section className={styles.group}>
        <h2>ประวัติการดำเนินการ</h2>
        <HistoryList
          entries={history.map((h) => ({
            actorName: names.get(h.actorId) ?? "ไม่ทราบชื่อ",
            action: h.action,
            at: h.at,
            reason: h.reason,
          }))}
        />
      </section>
    </>
  );
}
