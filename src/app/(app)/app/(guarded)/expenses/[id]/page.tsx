import { CalendarDays, CreditCard, Pencil, Receipt, Undo2, UserRound } from "lucide-react";
import { notFound } from "next/navigation";
import { z } from "zod";
import { withTransaction } from "@/lib/db";
import { approval } from "@/modules/approval";
import type { Action } from "@/modules/approval";
import { ExpenseError, expenses } from "@/modules/expenses";
import type { ExpenseDetail } from "@/modules/expenses";
import { displayNames } from "@/modules/identity";
import { reversals } from "@/modules/reversals";
import { treasury } from "@/modules/treasury";
import { Banner } from "@/ui/Banner";
import { Card } from "@/ui/Card";
import { LinkButton } from "@/ui/LinkButton";
import { StatusBadge } from "@/ui/StatusBadge";
import { requirePageActor } from "../../../guard";
import { money, thaiDay } from "../../format";
import { PageHead } from "../../PageHead";
import { HistoryList } from "../../HistoryList";
import { ReversalCard } from "../../ReversalCard";
import { FLAG_HINTS, FLAG_LABELS, PAYMENT_METHODS } from "../labels";
import styles from "../expenses.module.css";
import look from "./detail.module.css";
import { ExpenseActions } from "./ExpenseActions";
import { ExpenseFiles } from "./ExpenseFiles";
import { expenseView } from "./specs";

const REASON_OF: Record<"backdated" | "no_evidence" | "duplicate", (d: ExpenseDetail) => string | null> = {
  backdated: (d) => d.backdatedReason,
  no_evidence: (d) => d.noEvidenceReason,
  duplicate: (d) => d.duplicateAckReason,
};

export default async function ExpenseDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const actor = await requirePageActor();

  let data;
  try {
    data = await withTransaction(async (tx) => {
      const detail = await expenses.get(tx, actor, id);
      const [accounts, reversal] = await Promise.all([
        treasury.listFinancialAccounts(tx, actor),
        detail.reversal ? reversals.get(tx, detail.reversal.id) : Promise.resolve(null),
      ]);
      const names = await displayNames(tx, reversal ? [reversal.makerId] : []);
      const reversalSteps = reversal ? await approval.historyOf(tx, "reversal", reversal.id) : [];
      return {
        detail,
        accounts,
        reversal,
        reversalSteps,
        reverserName: reversal ? (names.get(reversal.makerId) ?? "ไม่ทราบชื่อ") : "",
      };
    });
  } catch (error) {
    if (error instanceof ExpenseError && error.code === "NOT_FOUND") notFound();
    throw error;
  }

  const { detail, accounts, reversal, reversalSteps, reverserName } = data;
  const view = expenseView(actor, detail);
  const total = money(detail.total);
  const payee = detail.payee ?? "ยังไม่ระบุผู้รับเงิน";
  const summary = `ให้ ${payee} รวม ${total} บาท`;
  const payment = detail.payment;
  const accountName = payment ? (accounts.find((a) => a.id === payment.financialAccountId)?.name ?? "บัญชีเงิน") : "";

  return (
    <>
      <PageHead
        backHref="/app/expenses"
        title={payee}
        description={detail.docNumber ? `เลขที่ ${detail.docNumber}` : "รายจ่าย"}
        action={<StatusBadge status={detail.status} round={detail.round} approvedWord="รอจ่าย" />}
      />

      {detail.flags.length > 0 ? (
        <Banner tone="warning">
          รายการนี้มีเครื่องหมายที่ควรตรวจสอบ:
          <ul className={styles.flagList}>
            {detail.flags.map((flag) => {
              const reason = REASON_OF[flag](detail);
              return (
                <li key={flag}>
                  <strong>{FLAG_LABELS[flag]}</strong> {FLAG_HINTS[flag]}
                  {reason ? ` เหตุผลที่ผู้บันทึกให้ไว้: ${reason}` : ""}
                </li>
              );
            })}
          </ul>
        </Banner>
      ) : null}

      <Card>
        <div className={look.hero}>
          <p className={look.heroLabel}>ยอดรายจ่าย</p>
          <p className={look.heroAmount}>{`รวม ${total} บาท`}</p>
        </div>
        <dl className={look.facts}>
          <div className={look.fact}>
            <dt>
              <UserRound size={22} aria-hidden="true" />
              ผู้รับเงิน
            </dt>
            <dd>{payee}</dd>
          </div>
          <div className={look.fact}>
            <dt>
              <CalendarDays size={22} aria-hidden="true" />
              วันที่
            </dt>
            <dd>{detail.expenseDate ? thaiDay(detail.expenseDate) : "ยังไม่ระบุ"}</dd>
          </div>
          <div className={look.fact}>
            <dt>
              <UserRound size={22} aria-hidden="true" />
              ผู้บันทึก
            </dt>
            <dd>{detail.makerName}</dd>
          </div>
          {detail.vendorRef ? (
            <div className={look.fact}>
              <dt>
                <Receipt size={22} aria-hidden="true" />
                หมายเหตุ
              </dt>
              <dd>{detail.vendorRef}</dd>
            </div>
          ) : null}
        </dl>
        <h2>รายการ</h2>
        <dl className={look.lines}>
          {detail.lines.map((line) => (
            <div key={line.id} className={look.line}>
              <dt>
                {[line.categoryName, line.description].filter(Boolean).join(" · ")}
                {line.quantity !== "1" ? <span className={look.lineUnit}>{`${line.quantity} × ${money(line.unitPrice)} บาท`}</span> : null}
              </dt>
              <dd>{money(line.amount)} บาท</dd>
            </div>
          ))}
        </dl>
      </Card>

      {payment ? (
        <Card>
          <h2>การจ่ายเงิน</h2>
          <dl className={styles.summary}>
            <div className={styles.summaryRow}>
              <dt>วันที่จ่าย</dt>
              <dd>{thaiDay(payment.paidOn)}</dd>
            </div>
            <div className={styles.summaryRow}>
              <dt>วิธีจ่าย</dt>
              <dd>{PAYMENT_METHODS.find((m) => m.value === payment.method)?.label ?? payment.method}</dd>
            </div>
            <div className={styles.summaryRow}>
              <dt>จากบัญชี</dt>
              <dd>{accountName}</dd>
            </div>
            {payment.chequeNo ? (
              <div className={styles.summaryRow}>
                <dt>เลขที่เช็ค</dt>
                <dd>{payment.chequeNo}</dd>
              </div>
            ) : null}
            {payment.chequeDate ? (
              <div className={styles.summaryRow}>
                <dt>วันที่บนเช็ค</dt>
                <dd>{thaiDay(payment.chequeDate)}</dd>
              </div>
            ) : null}
          </dl>
        </Card>
      ) : null}

      <Card>
        <div className={look.block}>
        <h2>ไฟล์แนบ</h2>
        <ExpenseFiles expenseId={id} files={detail.files.map((f) => ({ id: f.id, fileName: f.fileName, kind: f.kind, size: f.size, removed: f.removedAt !== null }))} />
        {detail.noEvidenceReason && detail.files.length === 0 ? <p>{`ไม่มีหลักฐาน: ${detail.noEvidenceReason}`}</p> : null}
        </div>
      </Card>

      <div className={styles.toolbar}>
        {view.canEdit ? (
          <LinkButton href={`/app/expenses/${id}/edit`} icon={Pencil}>
            แก้ไขร่าง
          </LinkButton>
        ) : null}
        {view.canPay ? (
          <LinkButton href={`/app/expenses/${id}/pay`} icon={CreditCard}>
            จ่ายเงิน
          </LinkButton>
        ) : null}
        {view.canReverse ? (
          <LinkButton href={`/app/expenses/${id}/reverse`} icon={Undo2} variant="secondary">
            ยกเลิกรายการนี้
          </LinkButton>
        ) : null}
      </div>
      <ExpenseActions id={id} specs={view.specs} summary={summary} />

      {reversal ? (
        <section className={styles.section}>
          <ReversalCard reversal={reversal} actor={actor} subject={`ของรายจ่ายให้ ${payee}`} makerName={reverserName} steps={reversalSteps} />
        </section>
      ) : null}

      <Card>
        <section className={look.block}>
        <h2>ประวัติการดำเนินการ</h2>
        <HistoryList entries={detail.history.map((h) => ({ actorName: h.actorName, action: h.action as Action, at: h.at, reason: h.reason }))} postWord="จ่ายเงิน" />
        </section>
      </Card>
    </>
  );
}
