import { ArrowLeft, ArrowRight, FilePlus2 } from "lucide-react";
import { withTransaction } from "@/lib/db";
import type { Status } from "@/modules/approval";
import { expenses } from "@/modules/expenses";
import { can } from "@/modules/identity";
import { Banner } from "@/ui/Banner";
import { LinkButton } from "@/ui/LinkButton";
import { ListRow } from "@/ui/ListRow";
import { StatusBadge } from "@/ui/StatusBadge";
import { requirePageActor } from "../../guard";
import { money, thaiDay } from "../format";
import { FilterSheet } from "./FilterSheet";
import { FILTER_STATUSES, FLAG_LABELS } from "./labels";
import styles from "./expenses.module.css";

const PAGE_SIZE = 10;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
type Query = Record<string, string | string[] | undefined>;

const first = (value: string | string[] | undefined): string => (Array.isArray(value) ? (value[0] ?? "") : (value ?? ""));

function parseQuery(query: Query) {
  const known = new Set<string>(FILTER_STATUSES.map((s) => s.value));
  const raw = query.status === undefined ? [] : Array.isArray(query.status) ? query.status : [query.status];
  const status = raw.filter((value): value is Status => known.has(value));
  const from = DAY.test(first(query.from)) ? first(query.from) : "";
  const to = DAY.test(first(query.to)) ? first(query.to) : "";
  const page = Math.max(1, Math.floor(Number(first(query.page))) || 1);
  return { status, from, to, page };
}

function hrefFor(filter: { status: Status[]; from: string; to: string }, page: number): string {
  const params = new URLSearchParams();
  for (const value of filter.status) params.append("status", value);
  if (filter.from) params.set("from", filter.from);
  if (filter.to) params.set("to", filter.to);
  if (page > 1) params.set("page", String(page));
  const text = params.toString();
  return text ? `/app/expenses?${text}` : "/app/expenses";
}

export default async function ExpensesPage({ searchParams }: { searchParams: Promise<Query> }) {
  const actor = await requirePageActor();
  const allowed = ["record.create", "record.review", "record.approve", "record.post", "report.view", "audit.view"] as const;
  if (!allowed.some((permission) => can(actor, permission))) {
    return (
      <>
        <h1>รายจ่าย</h1>
        <Banner tone="error">คุณไม่มีสิทธิ์ดูรายจ่าย หากต้องการใช้งาน กรุณาติดต่อผู้ดูแลระบบ</Banner>
      </>
    );
  }

  const { status, from, to, page } = parseQuery(await searchParams);
  const { rows, total } = await withTransaction((tx) =>
    expenses.list(tx, actor, { page, ...(status.length > 0 ? { status } : {}), ...(from ? { from } : {}), ...(to ? { to } : {}) }),
  );
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const filter = { status, from, to };

  return (
    <>
      <h1>รายจ่าย</h1>
      <div className={styles.toolbar}>
        {can(actor, "record.create") ? (
          <LinkButton href="/app/expenses/new" icon={FilePlus2}>
            บันทึกรายจ่ายใหม่
          </LinkButton>
        ) : null}
        <FilterSheet status={status} from={from} to={to} />
      </div>

      {rows.length === 0 ? (
        <p className={styles.empty}>
          {status.length > 0 || from || to ? "ไม่พบรายจ่ายตามตัวกรองที่เลือก ลองล้างตัวกรองแล้วดูอีกครั้ง" : "ยังไม่มีรายจ่าย"}
        </p>
      ) : (
        <div className={styles.list}>
          <div className={styles.tableHead} aria-hidden="true">
            <span>วันที่</span>
            <span>ผู้รับเงิน</span>
            <span>ยอด</span>
            <span>สถานะ</span>
            <span />
          </div>
          {rows.map((row) => {
            const own = row.makerId === actor.id;
            const editing = row.status === "draft" && own;
            const date = row.expenseDate ? thaiDay(row.expenseDate) : "ยังไม่ระบุวันที่";
            return (
              <ListRow
                key={row.id}
                href={editing ? `/app/expenses/${row.id}/edit` : `/app/expenses/${row.id}`}
                title={row.payee ?? "ยังไม่ระบุผู้รับเงิน"}
                subtitle={own ? date : `${date} · โดย ${row.makerName}`}
                amount={row.total === "0.00" ? undefined : money(row.total)}
                badge={<StatusBadge status={row.status} round={row.round} />}
                flags={row.flags.map((flag) => FLAG_LABELS[flag])}
              />
            );
          })}
        </div>
      )}

      {total > PAGE_SIZE ? (
        <nav className={styles.pager} aria-label="เลือกหน้ารายการ">
          {page > 1 ? (
            <LinkButton variant="secondary" icon={ArrowLeft} href={hrefFor(filter, page - 1)}>
              ก่อนหน้า
            </LinkButton>
          ) : null}
          <p className={styles.pageInfo}>{`หน้า ${page} จาก ${pages}`}</p>
          {page < pages ? (
            <LinkButton variant="secondary" icon={ArrowRight} href={hrefFor(filter, page + 1)}>
              ถัดไป
            </LinkButton>
          ) : null}
        </nav>
      ) : null}
    </>
  );
}
