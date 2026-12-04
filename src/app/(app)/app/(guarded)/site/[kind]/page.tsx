import { Archive, CalendarClock, CalendarX, CheckCircle2, ChevronLeft, ChevronRight, FileEdit, Plus } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { withTransaction } from "@/lib/db";
import { formatThaiDate } from "@/lib/time";
import { can, displayNames } from "@/modules/identity";
import { KIND_SPECS, isContentKind, itemStateLabel, siteContent, statusLabel, windowState } from "@/modules/site-content";
import type { ContentStatus } from "@/modules/site-content";
import { LinkButton } from "@/ui/LinkButton";
import { StatusTabs } from "@/ui/StatusTabs";
import { requirePageActor } from "../../../guard";
import { PageHead } from "../../PageHead";
import { CleanupBooksButton } from "../_components/CleanupBooksButton";
import { NoAccess } from "../_components/NoAccess";
import styles from "../site.module.css";

type Query = { status?: string | string[]; page?: string | string[] };
const first = (value: string | string[] | undefined): string => (Array.isArray(value) ? (value[0] ?? "") : (value ?? ""));

const STATUS_ICONS: Record<ContentStatus, LucideIcon> = {
  draft: FileEdit,
  published: CheckCircle2,
  archived: Archive,
};

/** บรรทัดช่วงเวลาแสดง เช่น "แสดงถึง 31 ธ.ค. 2569" ว่างเมื่อไม่ได้กำหนดช่วง */
function windowLine(showFrom: Date | null, showUntil: Date | null): string | null {
  if (showFrom && showUntil) return `แสดงตั้งแต่ ${formatThaiDate(showFrom)} ถึง ${formatThaiDate(showUntil)}`;
  if (showUntil) return `แสดงถึง ${formatThaiDate(showUntil)}`;
  if (showFrom) return `แสดงตั้งแต่ ${formatThaiDate(showFrom)}`;
  return null;
}

const STATUSES: ContentStatus[] = ["draft", "published", "archived"];

export async function generateMetadata({ params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params;
  return { title: isContentKind(kind) ? KIND_SPECS[kind].label : "เนื้อหาเว็บไซต์" };
}

export default async function ContentListPage({
  params,
  searchParams,
}: {
  params: Promise<{ kind: string }>;
  searchParams?: Promise<Query>;
}) {
  const { kind } = await params;
  if (!isContentKind(kind)) notFound();
  const actor = await requirePageActor();
  const spec = KIND_SPECS[kind];
  if (!can(actor, "content.manage") && !can(actor, "content.publish")) return <NoAccess backHref="/app/site" title={spec.label} />;

  const query = (await searchParams) ?? {};
  const requested = STATUSES.find((status) => status === first(query.status));
  const page = Math.max(1, Number.parseInt(first(query.page), 10) || 1);

  const { list, names } = await withTransaction(async (tx) => {
    let list = await siteContent.listItems(tx, actor, kind, { status: requested ?? "draft", page });
    // ไม่ได้เลือกแท็บ: ถ้าไม่มีฉบับร่างค้างอยู่ ให้เปิดแท็บที่แสดงอยู่
    if (!requested && list.counts.draft === 0) list = await siteContent.listItems(tx, actor, kind, { status: "published", page });
    return { list, names: await displayNames(tx, list.items.map((item) => item.authorId)) };
  });
  const active: ContentStatus = requested ?? (list.counts.draft === 0 ? "published" : "draft");
  const lastPage = Math.max(1, Math.ceil(list.total / list.pageSize));
  const now = new Date();
  const href = (status: ContentStatus, pageNumber = 1) =>
    `/app/site/${kind}?status=${status}${pageNumber > 1 ? `&page=${pageNumber}` : ""}`;

  return (
    <>
      <PageHead backHref="/app/site" title={spec.label} description={spec.description} />
      <StatusTabs
        label={`เลือกสถานะของ${spec.label}`}
        tabs={STATUSES.map((status) => ({
          label: statusLabel(status),
          icon: STATUS_ICONS[status],
          href: href(status),
          count: list.counts[status],
          active: active === status,
        }))}
        toolbar={can(actor, "content.manage") ? <LinkButton href={`/app/site/${kind}/new`} icon={Plus}>{spec.createLabel}</LinkButton> : undefined}
      />
      {kind === "books" && can(actor, "content.manage") ? <CleanupBooksButton /> : null}
      {list.items.length === 0 ? (
        <p className={styles.empty}>ยังไม่มี{spec.singular}ในสถานะ “{statusLabel(active)}”</p>
      ) : (
        <ul className={styles.list}>
          {list.items.map((item) => {
            const Icon = STATUS_ICONS[item.status];
            // ช่วงเวลาแสดงเป็นของฉบับที่แสดงอยู่ รายการที่แสดงอยู่แต่อยู่นอกช่วงต้องบอกให้ชัดว่าเว็บไม่ได้แสดงอยู่จริง
            const showing = item.status === "published" ? windowState(now, item.showFrom, item.showUntil) : "active";
            const windowText = windowLine(item.showFrom, item.showUntil);
            return (
              <li key={item.id} className={styles.row}>
                <Link href={`/app/site/${kind}/${item.id}`} className={styles.rowLink}>
                  <strong>{item.title || spec.singular}</strong>
                  <span className={styles.meta}>
                    แก้ไขล่าสุดโดย {names.get(item.authorId) ?? "ไม่ทราบชื่อ"} เมื่อ {formatThaiDate(item.updatedAt)}
                  </span>
                  {windowText ? <span className={styles.meta}>{windowText}</span> : null}
                </Link>
                <span className={styles.badges}>
                  <span className={styles.badge} data-status={item.status}>
                    <Icon size={18} strokeWidth={2} aria-hidden="true" />
                    {itemStateLabel(item.status, item.hasDraft)}
                  </span>
                  {showing === "expired" ? (
                    <span className={styles.badge} data-status="rejected">
                      <CalendarX size={18} strokeWidth={2} aria-hidden="true" />
                      หมดเวลาแสดง
                    </span>
                  ) : null}
                  {showing === "upcoming" ? (
                    <span className={styles.badge} data-status="draft">
                      <CalendarClock size={18} strokeWidth={2} aria-hidden="true" />
                      รอถึงวันเริ่มแสดง
                    </span>
                  ) : null}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {lastPage > 1 ? (
        <nav className={styles.pager} aria-label="เลือกหน้ารายการ">
          {page > 1 ? <LinkButton href={href(active, page - 1)} variant="secondary" icon={ChevronLeft}>หน้าก่อนหน้า</LinkButton> : null}
          <span>
            หน้า {page} จาก {lastPage}
          </span>
          {page < lastPage ? <LinkButton href={href(active, page + 1)} variant="secondary" icon={ChevronRight}>หน้าถัดไป</LinkButton> : null}
        </nav>
      ) : null}
    </>
  );
}
