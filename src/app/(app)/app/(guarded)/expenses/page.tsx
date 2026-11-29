import { ArrowLeft, ArrowRight, Banknote, Clock, FilePlus2, List, Pencil, Wallet } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import { withTransaction } from "@/lib/db";
import type { Status } from "@/modules/approval";
import { PAGE_SIZE, expenses } from "@/modules/expenses";
import { can } from "@/modules/identity";
import { Banner } from "@/ui/Banner";
import { LinkButton } from "@/ui/LinkButton";
import { StatusBadge } from "@/ui/StatusBadge";
import { StatusTabs } from "@/ui/StatusTabs";
import { requirePageActor } from "../../guard";
import { PageHead } from "../PageHead";
import { money, thaiDay } from "../format";
import { FilterSheet } from "./FilterSheet";
import { FILTER_STATUSES, FLAG_LABELS } from "./labels";
import styles from "./expenses.module.css";

const TABS: { value: Status; label: string; icon: LucideIcon }[] = [
  { value: "draft", label: "ร่าง", icon: Pencil },
  { value: "pending_review", label: "รอตรวจสอบ", icon: Clock },
  { value: "approved", label: "รอจ่าย", icon: Wallet },
  { value: "posted", label: "จ่ายแล้ว", icon: Banknote },
];

type Query = Record<string, string | string[] | undefined>;
const first = (value: string | string[] | undefined): string => (Array.isArray(value) ? (value[0] ?? "") : (value ?? ""));
const DAY = /^\d{4}-\d{2}-\d{2}$/;

function parseQuery(query: Query): { status: Status | ""; from: string; to: string; page: number } {
  const known = new Set<string>(FILTER_STATUSES.map((item) => item.value));
  const raw = first(query.status);
  const status = known.has(raw) ? (raw as Status) : "";
  const from = DAY.test(first(query.from)) ? first(query.from) : "";
  const to = DAY.test(first(query.to)) ? first(query.to) : "";
  const page = Math.max(1, Math.floor(Number(first(query.page))) || 1);
  return { status, from, to, page };
}

function hrefFor(status: Status | "", from: string, to: string, page = 1): string {
  const params = new URLSearchParams();
  if (status) params.set("status", status);
  if (from) params.set("from", from);
  if (to) params.set("to", to);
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
        <PageHead backHref="/app" title="รายจ่าย" description="รายจ่ายที่บันทึกไว้ ตั้งแต่ร่างจนจ่ายเงิน" />
        <Banner tone="error">คุณไม่มีสิทธิ์ดูรายจ่าย หากต้องการใช้งาน กรุณาติดต่อผู้ดูแลระบบ</Banner>
      </>
    );
  }

  const { status, from, to, page } = parseQuery(await searchParams);
  const { rows, total, counts } = await withTransaction((tx) =>
    expenses.list(tx, actor, { page, ...(status ? { status: [status] } : {}), ...(from ? { from } : {}), ...(to ? { to } : {}) }),
  );
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const filtering = Boolean(status || from || to);

  return (
    <>
      <PageHead
        backHref="/app"
        title="รายจ่าย"
        description="รายจ่ายที่บันทึกไว้ ตั้งแต่ร่างจนจ่ายเงิน"
        action={
          can(actor, "record.create") ? (
            <LinkButton href="/app/expenses/new" icon={FilePlus2}>
              บันทึกรายจ่ายใหม่
            </LinkButton>
          ) : null
        }
      />
      <StatusTabs
        label="กรองตามสถานะ"
        attached
        tabs={[
          { label: "ทั้งหมด", icon: List, href: hrefFor("", from, to), count: counts.all, active: status === "" },
          ...TABS.map((item) => ({
            label: item.label,
            icon: item.icon,
            href: hrefFor(item.value, from, to),
            count: counts[item.value],
            active: status === item.value,
          })),
        ]}
        toolbar={<FilterSheet status={status} from={from} to={to} clearHref={hrefFor(status, "", "")} />}
      />

      {rows.length === 0 ? (
        <p className={styles.empty}>{filtering ? "ไม่พบรายจ่ายตามตัวกรองที่เลือก ลองล้างตัวกรองแล้วดูอีกครั้ง" : "ยังไม่มีรายจ่าย"}</p>
      ) : (
        <div className={styles.scroll}>
          <table className={styles.table}>
            <caption className={styles.visuallyHidden}>รายการรายจ่าย เรียงจากรายการล่าสุด</caption>
            <thead>
              <tr>
                <th scope="col">วันที่</th>
                <th scope="col">ผู้รับเงิน</th>
                <th scope="col" className={styles.moneyHead}>
                  ยอด
                </th>
                <th scope="col">สถานะ</th>
                <th scope="col">เครื่องหมาย</th>
                <th scope="col">เลขที่</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const own = row.makerId === actor.id;
                const href = row.status === "draft" && own ? `/app/expenses/${row.id}/edit` : `/app/expenses/${row.id}`;
                return (
                  <tr key={row.id}>
                    <td>{row.expenseDate ? thaiDay(row.expenseDate) : "ยังไม่ระบุวันที่"}</td>
                    <td>
                      <Link href={href}>{row.payee ?? "ยังไม่ระบุผู้รับเงิน"}</Link>
                      {own ? null : <div className={styles.by}>{`โดย ${row.makerName}`}</div>}
                    </td>
                    <td className={styles.money}>{`${money(row.total)} บาท`}</td>
                    <td>
                      <StatusBadge status={row.status} round={row.round} approvedWord="รอจ่าย" />
                    </td>
                    <td>
                      {row.flags.length === 0 ? (
                        "—"
                      ) : (
                        <span className={styles.flags}>
                          {row.flags.map((flag) => (
                            <span key={flag} className={styles.flag}>
                              {FLAG_LABELS[flag]}
                            </span>
                          ))}
                        </span>
                      )}
                    </td>
                    <td>{row.docNumber ?? "ยังไม่ออกเลข"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {total > PAGE_SIZE ? (
        <nav className={styles.pager} aria-label="เลือกหน้ารายการ">
          {page > 1 ? (
            <LinkButton variant="secondary" icon={ArrowLeft} href={hrefFor(status, from, to, page - 1)}>
              ก่อนหน้า
            </LinkButton>
          ) : null}
          <p className={styles.pageInfo}>{`หน้า ${page} จาก ${pages}`}</p>
          {page < pages ? (
            <LinkButton variant="secondary" icon={ArrowRight} href={hrefFor(status, from, to, page + 1)}>
              ถัดไป
            </LinkButton>
          ) : null}
        </nav>
      ) : null}
    </>
  );
}
