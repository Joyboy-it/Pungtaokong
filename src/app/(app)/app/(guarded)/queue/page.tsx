import { withTransaction } from "@/lib/db";
import type { Tx } from "@/lib/db";
import { approval, canView } from "@/modules/approval";
import type { ApprovalCaseRow, Status } from "@/modules/approval";
import { DonationError, donation } from "@/modules/donations";
import { ExpenseError, expenses } from "@/modules/expenses";
import { can, displayNames } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import { MEMBER_CODE_SALE, MemberError, members } from "@/modules/members";
import { reversals } from "@/modules/reversals";
import { TRANSFER, treasury } from "@/modules/treasury";
import { Banner } from "@/ui/Banner";
import { ListRow } from "@/ui/ListRow";
import { StatusBadge } from "@/ui/StatusBadge";
import { requirePageActor } from "../../guard";
import { money, thaiDateTime } from "../format";
import { auctionTypeLabel, describeAuctionRecord, isAuctionRecord } from "../auction/describe";
import { actedInRound } from "../steps";
import styles from "./queue.module.css";

type Item = {
  key: string;
  href: string;
  title: string;
  /** ยอดที่แสดง ว่าง = ใช้ยอดของเคสอนุมัติ (ยอดขายและรับชำระเก็บยอดจริงไว้ที่รายการ ไม่ใช่ที่เคส) */
  amount?: string | null;
  typeLabel: string;
  row: ApprovalCaseRow;
  /** เวลาของขั้นล่าสุดในรอบนี้ (ส่งตรวจ หรืออนุมัติครั้งก่อน) ใช้เรียง "เก่าสุดก่อน" */
  since: Date;
  makerName: string;
};

const EXPENSE = "expense";
const OPENING = "opening_balance";
const REVERSAL = "reversal";
const DONATION = "donation";

/** ชื่อและหน้ารายละเอียดของรายการต้นทาง (รายจ่ายหรือยอดยกมา) null = ผู้ใช้นี้เปิดดูไม่ได้ */
async function sourceOf(
  tx: Tx,
  actor: Actor,
  type: string,
  id: string,
  accountNames: Map<string, string>,
): Promise<{ href: string; title: string; amount?: string | null } | null> {
  if (isAuctionRecord(type)) return describeAuctionRecord(tx, actor, type, id);
  try {
    if (type === EXPENSE) {
      const detail = await expenses.get(tx, actor, id);
      return { href: `/app/expenses/${id}`, title: detail.payee ?? "ยังไม่ระบุผู้รับเงิน" };
    }
    if (type === OPENING) {
      const detail = await treasury.openingBalances.get(tx, actor, id);
      if (!detail) return null;
      return { href: `/app/treasury/opening/${id}`, title: `ยอดยกมา ${accountNames.get(detail.financialAccountId) ?? "บัญชีเงิน"}` };
    }
    if (type === TRANSFER) {
      const detail = await treasury.transfers.get(tx, actor, id);
      if (!detail) return null;
      const fromName = accountNames.get(detail.fromAccountId) ?? "บัญชีต้นทาง";
      const toName = accountNames.get(detail.toAccountId) ?? "บัญชีปลายทาง";
      return { href: `/app/treasury/transfers/${id}`, title: `โอนเงิน ${fromName} → ${toName}`, amount: detail.amount };
    }
    if (type === DONATION) {
      const detail = await donation.get(tx, actor, id);
      return { href: `/app/auction/donations/${id}`, title: `บริจาค ${detail.donorName}`, amount: detail.amount };
    }
    if (type === MEMBER_CODE_SALE) {
      const detail = await members.sales.get(tx, actor, id);
      return {
        href: `/app/members/${id}`,
        title: `จำหน่ายรหัส ${detail.codeText ?? "-"} ${detail.memberName ?? ""}`.trim(),
        amount: detail.amount,
      };
    }
  } catch (error) {
    if (error instanceof ExpenseError && error.code === "NOT_FOUND") return null;
    if (error instanceof DonationError && error.code === "NOT_FOUND") return null;
    if (error instanceof MemberError && error.code === "NOT_FOUND") return null;
    throw error;
  }
  return null;
}

async function load(tx: Tx, actor: Actor, status: Status): Promise<Item[]> {
  const accounts = await treasury.listFinancialAccounts(tx, actor);
  const accountNames = new Map(accounts.map((a) => [a.id, a.name]));
  const cases = (await approval.listByStatus(tx, status)).filter(
    (row) =>
      (isAuctionRecord(row.recordType) || [EXPENSE, OPENING, TRANSFER, REVERSAL, DONATION, MEMBER_CODE_SALE].includes(row.recordType)) &&
      row.makerId !== actor.id &&
      canView(actor, row),
  );
  const names = await displayNames(tx, cases.map((row) => row.makerId));
  const items: Item[] = [];
  for (const row of cases) {
    const steps = await approval.historyOf(tx, row.recordType, row.recordId);
    // ผู้ตรวจของรอบนี้อนุมัติไม่ได้ และผู้ที่อนุมัติไปแล้วอนุมัติซ้ำไม่ได้ (approval ปฏิเสธอยู่แล้ว จึงไม่แสดงในคิว)
    if (status === "pending_approval" && actedInRound(steps, row.round, actor.id, "review", "approve")) continue;
    const since = steps.filter((s) => s.round === row.round).reduce<Date>((latest, s) => (s.at > latest ? s.at : latest), row.createdAt);
    let found: { href: string; title: string; amount?: string | null } | null = null;
    let typeLabel = isAuctionRecord(row.recordType)
      ? auctionTypeLabel(row.recordType)
      : row.recordType === EXPENSE
        ? "รายจ่าย"
        : row.recordType === DONATION
          ? "บริจาค"
          : row.recordType === MEMBER_CODE_SALE
            ? "จำหน่ายรหัสสมาชิก"
            : row.recordType === TRANSFER
              ? "โอนเงินระหว่างบัญชี"
              : "ยอดยกมา";
    if (row.recordType === REVERSAL) {
      typeLabel = "ยกเลิกรายการ";
      const reversal = await reversals.get(tx, row.recordId);
      const source = reversal ? await sourceOf(tx, actor, reversal.sourceType, reversal.sourceId, accountNames) : null;
      found = source ? { href: source.href, title: `ยกเลิก: ${source.title}` } : null;
    } else {
      found = await sourceOf(tx, actor, row.recordType, row.recordId, accountNames);
    }
    if (found) items.push({ key: row.id, ...found, typeLabel, row, since, makerName: names.get(row.makerId) ?? "ไม่ทราบชื่อ" });
  }
  return items.sort((a, b) => a.since.getTime() - b.since.getTime());
}

function Section({ heading, empty, items }: { heading: string; empty: string; items: Item[] }) {
  return (
    <section className={styles.section}>
      <h2>{`${heading} (${items.length})`}</h2>
      {items.length === 0 ? (
        <p className={styles.empty}>{empty}</p>
      ) : (
        <div className={styles.list}>
          {items.map((item) => (
            <ListRow
              key={item.key}
              href={item.href}
              title={item.title}
              subtitle={`${item.typeLabel} · โดย ${item.makerName} · รอมาตั้งแต่ ${thaiDateTime(item.since)}`}
              amount={money(item.amount ?? item.row.amount)}
              badge={<StatusBadge status={item.row.status} round={item.row.round} />}
            />
          ))}
        </div>
      )}
    </section>
  );
}

export default async function QueuePage() {
  const actor = await requirePageActor();
  if (!can(actor, "record.review")) {
    return (
      <>
        <h1>คิวงาน</h1>
        <Banner tone="error">คุณไม่มีสิทธิ์ตรวจสอบรายการ หากต้องการใช้งาน กรุณาติดต่อผู้ดูแลระบบ</Banner>
      </>
    );
  }

  const review = await withTransaction((tx) => load(tx, actor, "pending_review"));

  return (
    <>
      <h1>คิวงาน</h1>
      <p>รายการที่รอคุณตรวจสอบ เรียงจากเก่าสุดก่อน รายการที่คุณบันทึกเองจะไม่แสดงที่นี่</p>
      <Section heading="รอตรวจสอบ" empty="ไม่มีรายการรอตรวจสอบ" items={review} />
    </>
  );
}
