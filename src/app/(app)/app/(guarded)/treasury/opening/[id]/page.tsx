import { CalendarDays, Landmark, Pencil, UserRound } from "lucide-react";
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
import { HistoryList } from "../../../HistoryList";
import { PageHead } from "../../../PageHead";
import { ReversalCard } from "../../../ReversalCard";
import { money, thaiDay } from "../../../format";
import { openingTotal } from "../../labels";
import styles from "../../treasury.module.css";
import detail_ from "../opening-detail.module.css";
import { OpeningActions } from "../OpeningActions";
import { openingActionSpecs } from "../specs";

export default async function OpeningDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const actor = await requirePageActor();

  const data = await withTransaction(async (tx) => {
    const detail = await treasury.openingBalances.get(tx, actor, id);
    if (!detail) return null;
    const [accounts, history] = await Promise.all([
      treasury.listFinancialAccounts(tx, actor),
      approval.historyOf(tx, "opening_balance", id),
    ]);
    const requests = await reversals.list(tx, { sourceType: "opening_balance", sourceId: id });
    const reversal = requests.at(-1) ?? null;
    const reversalSteps = reversal ? await approval.historyOf(tx, "reversal", reversal.id) : [];
    const names = await displayNames(tx, [detail.makerId, ...history.map((h) => h.actorId), ...(reversal ? [reversal.makerId] : [])]);
    return { detail, accounts, history, names, reversal, reversalSteps };
  });
  if (!data) notFound();

  const { detail, accounts, history, names, reversal, reversalSteps } = data;
  const reversalClosed = !reversal || reversal.status === "rejected" || reversal.status === "cancelled";
  const accountName = accounts.find((a) => a.id === detail.financialAccountId)?.name ?? "บัญชีเงิน";
  const total = money(openingTotal(detail.lines));
  const specs = openingActionSpecs(actor, detail, history).filter((s) => s.action !== "reverse" || reversalClosed);
  const editable = detail.status === "draft" && detail.makerId === actor.id && can(actor, "record.create");

  return (
    <>
      <PageHead
        backHref="/app/treasury"
        title={`ยอดยกมา ${accountName}`}
        description="ยอดตั้งต้นของบัญชีนี้ บันทึกบัญชีแล้วจึงรับจ่ายเงินได้"
        action={<StatusBadge status={detail.status} round={detail.round} postedWord="บันทึกแล้ว" />}
      />
      <Card>
        <div className={detail_.hero}>
          <p className={detail_.heroLabel}>ยอดยกมาทั้งหมด</p>
          <p className={detail_.heroAmount}>{total} บาท</p>
          {detail.docNumber ? <p className={detail_.heroDoc}>เลขที่ {detail.docNumber}</p> : null}
        </div>
        <dl className={detail_.facts}>
          <div className={detail_.fact}>
            <dt>
              <Landmark size={22} aria-hidden="true" />
              บัญชีเงิน
            </dt>
            <dd>{accountName}</dd>
          </div>
          <div className={detail_.fact}>
            <dt>
              <CalendarDays size={22} aria-hidden="true" />
              ยอดยกมา ณ วันที่
            </dt>
            <dd>{detail.asOf ? thaiDay(detail.asOf) : "ยังไม่ได้ระบุ"}</dd>
          </div>
          <div className={detail_.fact}>
            <dt>
              <UserRound size={22} aria-hidden="true" />
              ผู้บันทึก
            </dt>
            <dd>{names.get(detail.makerId) ?? "ไม่ทราบชื่อ"}</dd>
          </div>
          <div className={detail_.fact}>
            <dt>
              <Landmark size={22} aria-hidden="true" />
              ยอดยกมา
            </dt>
            <dd>{detail.lines[0] ? `${money(detail.lines[0].amount)} บาท` : "ยังไม่ได้ระบุ"}</dd>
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
