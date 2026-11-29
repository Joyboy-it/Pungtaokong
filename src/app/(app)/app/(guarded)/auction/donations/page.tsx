import { ArrowLeft, ArrowRight, BadgeCheck, CircleX, Clock, Gift, List, Pencil } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import { withTransaction } from "@/lib/db";
import { bangkokDate } from "@/lib/time";
import type { Status } from "@/modules/approval";
import { PAGE_SIZE, donation } from "@/modules/donations";
import type { DonationMethod, DonationRow } from "@/modules/donations";
import { can } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import { Banner } from "@/ui/Banner";
import { LinkButton } from "@/ui/LinkButton";
import { StatusBadge } from "@/ui/StatusBadge";
import { StatusTabs } from "@/ui/StatusTabs";
import { requirePageActor } from "../../../guard";
import { PageHead } from "../../PageHead";
import { money, thaiDay } from "../../format";
import { canSeeIncome } from "../access";
import styles from "../auction.module.css";
import { DonationFilter } from "./DonationFilter";
import list from "./donations-table.module.css";

const METHOD_LABEL: Record<DonationMethod, string> = { cash: "เงินสด", transfer: "โอนเงิน", cheque: "เช็ค" };
const TABS: { status: Status | ""; label: string; icon: LucideIcon }[] = [
  { status: "", label: "ทั้งหมด", icon: List },
  { status: "pending_review", label: "รอตรวจสอบ", icon: Clock },
  { status: "posted", label: "รับเงินแล้ว", icon: BadgeCheck },
  { status: "cancelled", label: "ยกเลิกแล้ว", icon: CircleX },
];
type Query = {
  page?: string | string[];
  status?: string | string[];
  from?: string | string[];
  to?: string | string[];
  donor?: string | string[];
  method?: string | string[];
};
type Filters = { from: string; to: string; donor: string; method: string };
const first = (value: string | string[] | undefined): string => (Array.isArray(value) ? (value[0] ?? "") : (value ?? ""));
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const dayOf = (value: string): string => (DAY.test(value) ? value : "");

function picked(value: string, blank: string): string | null | undefined {
  if (!value) return undefined;
  if (value === blank) return null;
  return UUID.test(value) ? value : undefined;
}

function tabStatus(value: string): Status | undefined {
  const tab = TABS.find((item) => item.status === value);
  return tab && tab.status !== "" ? tab.status : undefined;
}

function listHref(status: string, filters: Filters, page = 1): string {
  const params = new URLSearchParams();
  if (status) params.set("status", status);
  if (filters.from) params.set("from", filters.from);
  if (filters.to) params.set("to", filters.to);
  if (filters.donor) params.set("donor", filters.donor);
  if (filters.method) params.set("method", filters.method);
  if (page > 1) params.set("page", String(page));
  const search = params.toString();
  return search ? `/app/auction/donations?${search}` : "/app/auction/donations";
}

function canCorrect(actor: Actor, row: DonationRow): boolean {
  if (row.status !== "draft" || row.postedAt) return false;
  return (can(actor, "record.create") && row.makerId === actor.id) || can(actor, "treasury.manage");
}

function nextStep(actor: Actor, row: DonationRow): { href: string; label: string } | null {
  if (canCorrect(actor, row)) return { href: `/app/auction/donations/${row.id}/edit`, label: "แก้ไข" };
  if (row.status === "pending_review" && row.makerId === actor.id && can(actor, "record.create")) {
    return { href: `/app/auction/donations/${row.id}`, label: "ดึงกลับมาแก้ไข" };
  }
  if (row.status === "pending_review" && row.makerId !== actor.id && can(actor, "record.review")) {
    return { href: `/app/auction/donations/${row.id}`, label: "ส่งกลับแก้ไข" };
  }
  return null;
}

export default async function DonationsPage({ searchParams }: { searchParams: Promise<Query> }) {
  const actor = await requirePageActor();
  if (!canSeeIncome(actor)) {
    return (
      <>
        <PageHead backHref="/app/auction" title="บริจาค" description="รายการบริจาคที่บันทึกไว้ ผ่านผู้ตรวจก่อนจึงจะลงบัญชี" />
        <Banner tone="error">คุณไม่มีสิทธิ์ดูรายการบริจาค หากต้องการใช้งาน กรุณาติดต่อผู้ดูแลระบบ</Banner>
      </>
    );
  }
  const query = await searchParams;
  const page = Math.max(1, Math.floor(Number(first(query.page))) || 1);
  const status = tabStatus(first(query.status));
  const methodRaw = first(query.method);
  const filters: Filters = {
    from: dayOf(first(query.from)),
    to: dayOf(first(query.to)),
    donor: first(query.donor),
    method: methodRaw === "cash" || methodRaw === "transfer" ? methodRaw : "",
  };
  const rows = await withTransaction((tx) =>
    donation.list(tx, actor, {
      page,
      status,
      from: filters.from || undefined,
      to: filters.to || undefined,
      donorId: picked(filters.donor, "none"),
      method: filters.method ? (filters.method as DonationMethod) : undefined,
    }),
  );
  const pages = Math.max(1, Math.ceil(rows.total / PAGE_SIZE));
  const filtering = Boolean(status || filters.from || filters.to || filters.donor || filters.method);

  return (
    <>
      <PageHead
        backHref="/app/auction"
        title="บริจาค"
        description="รายการบริจาคที่บันทึกไว้ ผ่านผู้ตรวจก่อนจึงจะลงบัญชี"
        action={
          can(actor, "record.create") ? (
            <LinkButton href="/app/auction/donations/new" icon={Gift}>
              บันทึกบริจาค
            </LinkButton>
          ) : null
        }
      />
      <StatusTabs
        label="กรองตามสถานะ"
        tabs={TABS.map((tab) => ({
          label: tab.label,
          icon: tab.icon,
          href: listHref(tab.status, filters),
          count: tab.status ? rows.counts[tab.status] : rows.counts.all,
          active: (status ?? "") === tab.status,
        }))}
        toolbar={
          <DonationFilter
            status={status ?? ""}
            from={filters.from || bangkokDate(new Date())}
            to={filters.to}
            donor={filters.donor}
            method={filters.method}
            donors={rows.donors}
            clearHref={listHref(status ?? "", { from: "", to: "", donor: "", method: "" })}
          />
        }
        attached
      />
      {rows.rows.length === 0 ? (
        <p className={styles.empty}>{filtering ? "ไม่พบรายการตามสถานะหรือคำค้นนี้" : "ยังไม่มีรายการบริจาค"}</p>
      ) : (
        <div className={list.scroll}>
        <table className={list.table}>
          <caption className={styles.visuallyHidden}>รายการบริจาค เรียงจากรายการล่าสุด</caption>
          <thead>
            <tr>
              <th scope="col">วันที่</th>
              <th scope="col">ผู้บริจาค</th>
              <th scope="col">วิธีรับเงิน</th>
              <th scope="col" className={list.moneyHead}>
                จำนวนเงิน
              </th>
              <th scope="col">สถานะ</th>
              <th scope="col">เลขที่</th>
              <th scope="col">แก้ไข</th>
            </tr>
          </thead>
          <tbody>
            {rows.rows.map((row) => (
              <tr key={row.id}>
                <td>{row.receivedOn ? thaiDay(row.receivedOn) : "ยังไม่ระบุ"}</td>
                <td>
                  <Link href={`/app/auction/donations/${row.id}`}>{row.donorName}</Link>
                </td>
                <td>{row.method ? METHOD_LABEL[row.method] : "ยังไม่ระบุ"}</td>
                <td className={list.money}>{row.amount ? `${money(row.amount)} บาท` : "ยังไม่ระบุ"}</td>
                <td>
                  <StatusBadge status={row.status} round={row.round} postedWord="รับเงินแล้ว" />
                </td>
                <td>{row.docNumber ?? "ยังไม่ออกเลข"}</td>
                <td>
                  {(() => {
                    const step = nextStep(actor, row);
                    return step ? (
                      <Link className={list.edit} href={step.href}>
                        <Pencil size={18} aria-hidden="true" />
                        {step.label}
                      </Link>
                    ) : (
                      row.status === "posted" ? "ลงบัญชีแล้ว" : "แก้ไม่ได้"
                    );
                  })()}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className={list.foot}>
              <th scope="row" colSpan={4}>{`สรุปยอด ${rows.total} รายการ`}</th>
              <td className={list.money}>{`${money(rows.totalAmount)} บาท`}</td>
              <td colSpan={3} />
            </tr>
          </tfoot>
        </table>
        </div>
      )}
      {rows.total > PAGE_SIZE ? (
        <nav className={styles.pager} aria-label="เลือกหน้ารายการ">
          {page > 1 ? (
            <LinkButton variant="secondary" icon={ArrowLeft} href={listHref(status ?? "", filters, page - 1)}>
              ก่อนหน้า
            </LinkButton>
          ) : null}
          <p className={styles.pageInfo}>{`หน้า ${page} จาก ${pages}`}</p>
          {page < pages ? (
            <LinkButton variant="secondary" icon={ArrowRight} href={listHref(status ?? "", filters, page + 1)}>
              ถัดไป
            </LinkButton>
          ) : null}
        </nav>
      ) : null}
    </>
  );
}
