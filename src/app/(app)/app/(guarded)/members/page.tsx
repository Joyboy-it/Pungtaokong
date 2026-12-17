import { ArrowLeft, ArrowRight, BadgeCheck, CircleX, Clock, Hash, List, Lock, UserPlus } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { withTransaction } from "@/lib/db";
import type { Status } from "@/modules/approval";
import { can } from "@/modules/identity";
import { PAGE_SIZE, members } from "@/modules/members";
import type { CodeStatus } from "@/modules/members";
import { Banner } from "@/ui/Banner";
import { LinkButton } from "@/ui/LinkButton";
import { StatusBadge } from "@/ui/StatusBadge";
import { StatusTabs } from "@/ui/StatusTabs";
import { requirePageActor } from "../../guard";
import { PageHead } from "../PageHead";
import { money, thaiDay } from "../format";
import { canSeeIncome } from "../auction/access";
import styles from "../auction/auction.module.css";
import list from "../auction/donations/donations-table.module.css";
import { CodeAddForm } from "./CodeAddForm";
import { CodeLockButton } from "./CodeLockButton";

type Tab = { key: string; label: string; icon: LucideIcon; sale?: Status; code?: Exclude<CodeStatus, "sold"> };
const TABS: Tab[] = [
  { key: "", label: "ทั้งหมด", icon: List },
  { key: "pending_review", label: "รอตรวจสอบ", icon: Clock, sale: "pending_review" },
  { key: "posted", label: "รับเงินแล้ว", icon: BadgeCheck, sale: "posted" },
  { key: "cancelled", label: "ยกเลิกแล้ว", icon: CircleX, sale: "cancelled" },
  { key: "available", label: "รหัสว่าง", icon: Hash, code: "available" },
  { key: "locked", label: "ล็อกไว้ประมูล", icon: Lock, code: "locked" },
];
const METHOD_LABEL = { cash: "เงินสด", transfer: "โอนเงิน" } as const;
const CODE_LABEL: Record<CodeStatus, string> = { available: "ว่างรอจำหน่าย", locked: "ล็อกไว้ประมูล", sold: "จำหน่ายแล้ว" };

type Query = { q?: string | string[]; page?: string | string[]; status?: string | string[] };
const first = (value: string | string[] | undefined): string => (Array.isArray(value) ? (value[0] ?? "") : (value ?? ""));

export default async function MembersPage({ searchParams }: { searchParams: Promise<Query> }) {
  const actor = await requirePageActor();
  const head = (action: ReactNode = null) => (
    <PageHead backHref="/app/income" title="สมาชิก" description="ทะเบียนสมาชิกและการจำหน่ายรหัสสมาชิก ผ่านผู้ตรวจก่อนจึงจะลงบัญชี" action={action} />
  );
  if (!canSeeIncome(actor)) {
    return (
      <>
        {head()}
        <Banner tone="error">คุณไม่มีสิทธิ์ดูทะเบียนสมาชิก หากต้องการใช้งาน กรุณาติดต่อผู้ดูแลระบบ</Banner>
      </>
    );
  }

  const query = await searchParams;
  const q = first(query.q).trim().slice(0, 100);
  const pageNo = Math.max(1, Math.floor(Number(first(query.page))) || 1);
  const tab = TABS.find((item) => item.key !== "" && item.key === first(query.status)) ?? TABS[0]!;
  // ดึงทั้งสองรายการเสมอ เพราะตัวเลขบนแท็บต้องนับทั้งรายการขายและรหัส
  const data = await withTransaction(async (tx) => {
    const [sales, codes] = await Promise.all([
      members.sales.list(tx, actor, { page: tab.code ? 1 : pageNo, ...(q ? { q } : {}), ...(tab.sale ? { status: tab.sale } : {}) }),
      members.codes.list(tx, actor, { page: tab.code ? pageNo : 1, ...(q ? { q } : {}), ...(tab.code ? { status: tab.code } : {}) }),
    ]);
    return { sales, codes };
  });
  const salesCounts = data.sales.counts;
  const total = tab.code ? data.codes.total : data.sales.total;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const hrefFor = (key: string, target = 1) => {
    const params = new URLSearchParams();
    if (key) params.set("status", key);
    if (q) params.set("q", q);
    if (target > 1) params.set("page", String(target));
    const text = params.toString();
    return text ? `/app/members?${text}` : "/app/members";
  };
  const countOf = (item: Tab): number => {
    if (item.code) return data.codes.counts[item.code];
    return item.sale ? salesCounts[item.sale] : salesCounts.all;
  };
  const admin = can(actor, "treasury.manage");

  return (
    <>
      {head(
        can(actor, "record.create") ? (
          <LinkButton href="/app/members/new" icon={UserPlus}>
            ลงทะเบียนและจำหน่ายรหัส
          </LinkButton>
        ) : null,
      )}
      {tab.code && can(actor, "record.create") ? <CodeAddForm /> : null}
      <StatusTabs
        label="กรองตามสถานะ"
        tabs={TABS.map((item) => ({ label: item.label, icon: item.icon, href: hrefFor(item.key), count: countOf(item), active: item.key === tab.key }))}
        search={{ action: "/app/members", label: "ค้นหาชื่อ รหัส หรือเบอร์โทร", q, hidden: tab.key ? { status: tab.key } : {} }}
      />
      {tab.code ? (
        data.codes.rows.length === 0 ? (
          <p className={styles.empty}>{q ? "ไม่พบรหัสตามคำค้นนี้" : "ยังไม่มีรหัสในหมวดนี้"}</p>
        ) : (
          <ul className={styles.rows}>
            {data.codes.rows.map((row) => (
              <li key={row.id} className={styles.rowItem}>
                <span className={styles.rowMain}>
                  <strong>{row.code}</strong>
                  <span className={styles.rowSub}>
                    {CODE_LABEL[row.status]}
                    {row.status === "locked" && row.lockNote ? ` · ${row.lockNote}` : ""}
                  </span>
                </span>
                {admin ? <CodeLockButton id={row.id} code={row.code} locked={row.status === "locked"} /> : null}
              </li>
            ))}
          </ul>
        )
      ) : data.sales.rows.length > 0 ? (
        <div className={list.scroll}>
          <table className={list.table}>
            <caption className={styles.visuallyHidden}>รายชื่อสมาชิกและการจำหน่ายรหัส เรียงจากรายการล่าสุด</caption>
            <thead>
              <tr>
                <th scope="col">วันที่</th>
                <th scope="col">สมาชิก</th>
                <th scope="col">รหัส</th>
                <th scope="col">วิธีรับเงิน</th>
                <th scope="col" className={list.moneyHead}>
                  จำนวนเงิน
                </th>
                <th scope="col">สถานะ</th>
                <th scope="col">เลขที่</th>
              </tr>
            </thead>
            <tbody>
              {data.sales.rows.map((row) => (
                <tr key={row.id}>
                  <td>{row.receivedOn ? thaiDay(row.receivedOn) : "ยังไม่ระบุ"}</td>
                  <td>
                    <Link href={`/app/members/${row.id}`}>{row.memberName ?? "ยังไม่ระบุสมาชิก"}</Link>
                  </td>
                  <td>{row.codeText ?? "ยังไม่ระบุ"}</td>
                  <td>{row.method ? METHOD_LABEL[row.method] : "ยังไม่ระบุ"}</td>
                  <td className={list.money}>{row.amount ? `${money(row.amount)} บาท` : "ยังไม่ระบุ"}</td>
                  <td>
                    <StatusBadge status={row.status} round={row.round} postedWord="รับเงินแล้ว" />
                  </td>
                  <td>{row.docNumber ?? "ยังไม่ออกเลข"}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className={list.foot}>
                <th scope="row" colSpan={4}>{`สรุปยอด ${data.sales.total} รายการ`}</th>
                <td className={list.money}>{`${money(data.sales.totalAmount)} บาท`}</td>
                <td colSpan={2} />
              </tr>
            </tfoot>
          </table>
        </div>
      ) : (
        <p className={styles.empty}>{q || tab.sale ? "ไม่พบรายการตามเงื่อนไขนี้" : "ยังไม่มีสมาชิก"}</p>
      )}
      {total > PAGE_SIZE ? (
        <nav className={styles.pager} aria-label="เลือกหน้ารายการ">
          {pageNo > 1 ? (
            <LinkButton variant="secondary" icon={ArrowLeft} href={hrefFor(tab.key, pageNo - 1)}>
              ก่อนหน้า
            </LinkButton>
          ) : null}
          <p className={styles.pageInfo}>{`หน้า ${pageNo} จาก ${pages}`}</p>
          {pageNo < pages ? (
            <LinkButton variant="secondary" icon={ArrowRight} href={hrefFor(tab.key, pageNo + 1)}>
              ถัดไป
            </LinkButton>
          ) : null}
        </nav>
      ) : null}
    </>
  );
}
