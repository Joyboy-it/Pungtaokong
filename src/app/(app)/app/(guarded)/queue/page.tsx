import { withTransaction } from "@/lib/db";
import { approval, canView } from "@/modules/approval";
import type { ApprovalCaseRow, Status } from "@/modules/approval";
import { ExpenseError, expenses } from "@/modules/expenses";
import { can, displayNames } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import { reversals } from "@/modules/reversals";
import { treasury } from "@/modules/treasury";
import { Banner } from "@/ui/Banner";
import { ListRow } from "@/ui/ListRow";
import { StatusBadge } from "@/ui/StatusBadge";
import { requirePageActor } from "../../guard";
import { money, thaiDateTime } from "../format";
import styles from "./queue.module.css";

type Tx = Parameters<Parameters<typeof withTransaction>[0]>[0];
type Item = { key: string; href: string; title: string; typeLabel: string; row: ApprovalCaseRow; makerName: string };

const EXPENSE = "expense";
const OPENING = "opening_balance";
const REVERSAL = "reversal";

/** ชื่อและหน้ารายละเอียดของรายการต้นทาง (รายจ่ายหรือยอดยกมา) null = ผู้ใช้นี้เปิดดูไม่ได้ */
async function sourceOf(
  tx: Tx,
  actor: Actor,
  type: string,
  id: string,
  accountNames: Map<string, string>,
): Promise<{ href: string; title: string } | null> {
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
  } catch (error) {
    if (error instanceof ExpenseError && error.code === "NOT_FOUND") return null;
    throw error;
  }
  return null;
}

async function load(tx: Tx, actor: Actor, status: Status): Promise<Item[]> {
  const accounts = await treasury.listFinancialAccounts(tx, actor);
  const accountNames = new Map(accounts.map((a) => [a.id, a.name]));
  const cases = (await approval.listByStatus(tx, status)).filter(
    (row) => [EXPENSE, OPENING, REVERSAL].includes(row.recordType) && row.makerId !== actor.id && canView(actor, row),
  );
  const names = await displayNames(tx, cases.map((row) => row.makerId));
  const items: Item[] = [];
  for (const row of cases) {
    let found: { href: string; title: string } | null = null;
    let typeLabel = row.recordType === EXPENSE ? "รายจ่าย" : "ยอดยกมา";
    if (row.recordType === REVERSAL) {
      typeLabel = "ยกเลิกรายการ";
      const reversal = await reversals.get(tx, row.recordId);
      const source = reversal ? await sourceOf(tx, actor, reversal.sourceType, reversal.sourceId, accountNames) : null;
      found = source ? { href: source.href, title: `ยกเลิก: ${source.title}` } : null;
    } else {
      found = await sourceOf(tx, actor, row.recordType, row.recordId, accountNames);
    }
    if (found) items.push({ key: row.id, ...found, typeLabel, row, makerName: names.get(row.makerId) ?? "ไม่ทราบชื่อ" });
  }
  return items;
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
              subtitle={`${item.typeLabel} · โดย ${item.makerName} · ส่งเมื่อ ${thaiDateTime(item.row.createdAt)}`}
              amount={money(item.row.amount)}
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
  const reviewer = can(actor, "record.review");
  const approver = can(actor, "record.approve");
  if (!reviewer && !approver) {
    return (
      <>
        <h1>คิวงาน</h1>
        <Banner tone="error">คุณไม่มีสิทธิ์ตรวจสอบหรืออนุมัติรายการ หากต้องการใช้งาน กรุณาติดต่อผู้ดูแลระบบ</Banner>
      </>
    );
  }

  const { review, approve } = await withTransaction(async (tx) => ({
    review: reviewer ? await load(tx, actor, "pending_review") : [],
    approve: approver ? await load(tx, actor, "pending_approval") : [],
  }));

  return (
    <>
      <h1>คิวงาน</h1>
      <p>รายการที่รอคุณดำเนินการ เรียงจากเก่าสุดก่อน รายการที่คุณบันทึกเองจะไม่แสดงที่นี่</p>
      {reviewer ? <Section heading="รอตรวจสอบ" empty="ไม่มีรายการรอตรวจสอบ" items={review} /> : null}
      {approver ? <Section heading="รออนุมัติ" empty="ไม่มีรายการรออนุมัติ" items={approve} /> : null}
    </>
  );
}
